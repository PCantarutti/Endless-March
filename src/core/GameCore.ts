// ─────────────────────────────────────────────────────────────────────────────
// GameCore: orquestrador da lógica do jogo.
// - tick(dt) avança a simulação de forma determinística e devolve eventos.
// - Views (Phaser/HUD) ASSINAM os eventos e nunca alteram o estado.
// - Zero dependência de DOM/Phaser: roda em node (testes) e em Web Worker.
// ─────────────────────────────────────────────────────────────────────────────

import { BALANCE } from '../config/balance';
import { Rng } from './rng';
import { resolveDamage } from './combat';
import {
  computeHeroStats, xpToNext, goldForKill, equipmentBonus,
  proceduralEnemyHp, proceduralEnemyDamage, bossMultiplier,
} from './formulas';
import { RARITY_ORDER } from './types';
import { LOOT, sellValue, dismantleValue, expandCost } from '../config/loot';
import { UPGRADES, UPGRADE_BY_ID, upgradeCost } from '../config/upgrades';
import { rollChestLoot } from './loot';
import { itemPower, acceptableSlots } from './items';
import { getStageDef, isEndless, endlessIndex, STANDARD_TOTAL, type StageDef } from './stageGen';
import { VFX_LAB_STAGE, VFX_LAB_ROSTER } from './vfxLab';
import { biomeById } from '../data/biomes';
import { enemyById } from '../data/enemies';
import { ABILITIES } from '../data/abilities';
import type { CoreEvent, DamageKind } from './events';
import type { BossSpecial, ResistKind } from './types';
import type {
  GameState, WorldState, WorldEnemy, HeroStats, StatusEffect, ChestInstance, Slot, ItemInstance,
} from './types';

/** Cria um GameState novo (jogo zerado). */
export function createNewGame(seed?: string): GameState {
  return {
    seed: seed ?? String(Date.now() % 1_000_000),
    rngState: [1, 2, 3, 4],
    hero: {
      level: 1, xp: 0, hp: BALANCE.hero.baseHp,
      attributes: { forca: 5, agilidade: 5, vitalidade: 5, sorte: 5 },
      statPoints: 0,
      abilities: ['power_strike', 'whirlwind', 'execute'],
    },
    progress: { stage: 1, wave: 0, highestStage: 1, retryFromStart: false, endlessBest: 0 },
    economy: { gold: 0, prestigeTokens: 0, prestigeLevel: 0, prestigeClaimed: 0 },
    equipment: { weapon: null, helm: null, chest: null, gloves: null, boots: null, ring1: null, ring2: null, amulet: null },
    inventory: { capacity: 24, items: [] },
    closedChests: [],
    upgrades: {},
    automation: { autoEquip: false, autoSellBelow: 'none', autoOpenChests: false },
    settings: { speed: 1, muted: false, compact: false, offlineCapHours: BALANCE.save.offlineCapHours },
    meta: { createdAt: Date.now(), totalKills: 0, deaths: 0 },
  };
}

export class GameCore {
  state: GameState;
  world: WorldState;
  private rng: Rng;
  private stats: HeroStats;
  private stageDef: StageDef;

  constructor(state?: GameState) {
    this.state = state ?? createNewGame();
    this.rng = new Rng(this.state.seed);
    if (state) {
      // restaura a posição do rng salva (determinismo entre sessões)
      try { this.rng = Rng.restore(this.state.seed, this.state.rngState); } catch { /* usa seed nova */ }
    }
    this.stats = this.recomputeStats();
    this.stageDef = getStageDef(this.state.progress.stage);
    this.world = this.buildWorld();
    this.state.hero.hp = Math.min(this.state.hero.hp, this.stats.maxHp);
    if (this.state.hero.hp <= 0) this.state.hero.hp = this.stats.maxHp;
  }

  getStats(): HeroStats {
    return this.stats;
  }

  getStageDef(): StageDef {
    return this.stageDef;
  }

  // ── Loop principal ────────────────────────────────────────────────────────

  /**
   * Avança a simulação `dt` segundos (já multiplicado pela velocidade do jogo
   * pelo chamador). Devolve os eventos gerados neste tick.
   */
  tick(rawDt: number): CoreEvent[] {
    // eventos de comandos do jogador (abrir baú, equipar...) fluem pelo mesmo
    // caminho dos eventos de tick: despejados no início do próximo tick
    const ev: CoreEvent[] = this.cmdEvents.splice(0, this.cmdEvents.length);
    // clamp: evita "spiral of death" se a aba ficou travada
    const dt = Math.min(rawDt, 0.25);

    // veneno/sangramento continuam andando ou na pausa (antes congelavam até a próxima luta)
    if (this.world.phase !== 'respawning') this.tickHeroEffects(dt, ev);
    this.tickAutoOpen(dt);

    switch (this.world.phase) {
      case 'walking': this.tickWalking(dt, ev); break;
      case 'fighting': this.tickFighting(dt, ev); break;
      case 'wave_pause':
      case 'stage_pause':
      case 'respawning': this.tickPause(dt, ev); break;
      case 'chest': this.world.phaseTimer -= dt; if (this.world.phaseTimer <= 0) this.world.phase = 'walking'; break;
    }

    // regen fora de combate (acumula e emite em boladas de 1hp)
    this.world.sinceHit += dt;
    if (this.world.phase !== 'fighting' && this.world.sinceHit >= BALANCE.hero.regenDelay) {
      const heal = this.stats.maxHp * BALANCE.hero.outOfCombatRegen * dt;
      const before = this.state.hero.hp;
      this.state.hero.hp = Math.min(this.stats.maxHp, this.state.hero.hp + heal);
      this.healAccum += this.state.hero.hp - before;
      if (this.healAccum >= 1) {
        const whole = Math.floor(this.healAccum);
        this.healAccum -= whole;
        ev.push({ type: 'damage.dealt', source: 'hero', target: 'hero', amount: whole, kind: 'heal' });
      }
    }

    this.state.rngState = this.rng.snapshot();
    return ev;
  }

  // ── Fases do mundo ────────────────────────────────────────────────────────

  private buildWorld(): WorldState {
    const waves = this.stageDef.waves;
    const world: WorldState = {
      phase: 'walking',
      phaseTimer: 0,
      heroX: 0,
      walked: 0,
      wave: 0,
      totalWaves: waves.length,
      spawnQueue: waves[0].enemies.map((e) => ({ typeId: e.typeId, isBoss: !!e.isBoss, isElite: !!e.elite })),
      spawnTimer: 0.6,
      enemies: [],
      abilityTimers: {},
      sinceHit: 99,
      nextUid: 1,
    };
    // laboratório de VFX (dev): uma onda com o roster fixo, nomes visíveis
    if (this.state.progress.stage === VFX_LAB_STAGE) {
      world.totalWaves = 1;
      world.spawnQueue = VFX_LAB_ROSTER.map((id) => ({ typeId: id, isBoss: id.startsWith('boss_'), isElite: true }));
      world.spawnTimer = 0.4;
    }
    return world;
  }

  private startWave(wave: number, ev: CoreEvent[]): void {
    this.world.wave = wave;
    this.world.spawnQueue = this.stageDef.waves[wave].enemies.map((e) => ({ typeId: e.typeId, isBoss: !!e.isBoss, isElite: !!e.elite }));
    this.world.spawnTimer = 0.6;
    this.state.progress.wave = wave;
    void ev;
  }

  private tickWalking(dt: number, ev: CoreEvent[]): void {
    const h = BALANCE.hero;
    this.world.heroX += this.stats.moveSpeed * dt;
    this.world.walked += this.stats.moveSpeed * dt;
    ev.push({ type: 'hero.walk', dt });

    this.trySpawn(dt, ev);

    // inimigos já nascidos vêm ao encontro do herói (nascem fora da tela);
    // ranged param de se aproximar em enemyRangedRange e ESPERAM atrás da fila melee
    for (const e of this.world.enemies) {
      if (e.effects.some((s) => s.type === 'stun')) continue;
      const def = enemyById(e.typeId);
      const stopAt = def.ranged ? h.enemyRangedRange * 0.95 : 0;
      const d = e.x - this.world.heroX;
      if (Math.abs(d) > stopAt) e.x -= Math.sign(d) * def.speed * dt;
    }

    // inimigo por perto? para de andar e luta (ranged engajam do próprio alcance)
    const target = this.nearestEnemy();
    if (target) {
      const reach = enemyById(target.typeId).ranged ? h.enemyRangedRange : h.attackRange + 14;
      if (Math.abs(target.x - this.world.heroX) <= reach + 14) {
        this.world.phase = 'fighting';
      }
    }
  }

  private tickFighting(dt: number, ev: CoreEvent[]): void {
    // spawns continuam durante a luta (ondas com vários inimigos)
    this.trySpawn(dt, ev);

    // inimigos se aproximam e atacam
    for (const e of this.world.enemies) {
      this.tickEnemy(e, dt, ev);
    }
    // habilidades do herói (cooldown zerou e há alvo?)
    this.tickAbilities(dt, ev);

    // ataque básico do herói: só dentro do alcance corpo a corpo; alvo longe
    // (ex.: próximo inimigo da onda ainda chegando) → o herói avança até ele
    this.world.abilityTimers.__basic = (this.world.abilityTimers.__basic ?? 0) - dt;
    const target = this.nearestEnemy();
    const inReach = !!target && Math.abs(target.x - this.world.heroX) <= BALANCE.hero.attackRange + 14;
    if (target && !inReach && !this.isHeroStunnedCheck()) {
      this.world.heroX += Math.sign(target.x - this.world.heroX) * this.stats.moveSpeed * dt;
      ev.push({ type: 'hero.walk', dt });
    }
    if (target && inReach && this.world.abilityTimers.__basic <= 0 && !this.isHeroStunnedCheck()) {
      this.world.abilityTimers.__basic = 1 / this.heroAttackRate();
      this.heroAttack(target, this.stats.damage, undefined, ev);
    }

    // limpa mortos (mortos viram "corpo" por um instante — a view decide)
    this.world.enemies = this.world.enemies.filter((e) => e.hp > 0);

    // fim da onda?
    if (this.world.enemies.length === 0 && this.world.spawnQueue.length === 0) {
      if (this.world.wave < this.world.totalWaves - 1) {
        ev.push({ type: 'wave.cleared', wave: this.world.wave + 1, totalWaves: this.world.totalWaves });
        this.world.phase = 'wave_pause';
        this.world.phaseTimer = BALANCE.hero.wavePause;
      } else {
        this.completeStage(ev);
      }
    }
  }

  private tickPause(dt: number, ev: CoreEvent[]): void {
    this.world.phaseTimer -= dt;
    if (this.world.phaseTimer > 0) return;

    if (this.world.phase === 'wave_pause') {
      this.startWave(this.world.wave + 1, ev);
      this.world.phase = 'walking';
    } else if (this.world.phase === 'stage_pause') {
      this.state.progress.stage += 1;
      this.state.progress.highestStage = Math.max(this.state.progress.highestStage, this.state.progress.stage);
      this.updateEndlessRecord();
      this.stageDef = getStageDef(this.state.progress.stage);
      this.world = this.buildWorld();
      ev.push({ type: 'stage.started', stage: this.state.progress.stage });
      ev.push({ type: 'state.dirty' });
    } else if (this.world.phase === 'respawning') {
      this.state.hero.hp = this.stats.maxHp;
      this.stageDef = getStageDef(this.state.progress.stage);
      this.world = this.buildWorld();
      this.world.phase = 'walking';
      ev.push({ type: 'stage.started', stage: this.state.progress.stage });
    }
  }

  private completeStage(ev: CoreEvent[]): void {
    ev.push({ type: 'stage.completed', stage: this.state.progress.stage });
    // nenhum efeito (veneno, sangramento, atordoamento, buffs) passa para a próxima fase
    this.heroStatuses = [];
    // baú raro GARANTIDO no fim de cada fase
    this.dropChest('rare', ev);
    this.world.phase = 'stage_pause';
    this.world.phaseTimer = BALANCE.hero.stagePause;
    ev.push({ type: 'state.dirty' });
  }

  // ── Spawns ────────────────────────────────────────────────────────────────

  private trySpawn(dt: number, ev: CoreEvent[]): void {
    if (this.world.spawnQueue.length === 0) return;
    const maxConcurrent = Math.min(4, 2 + Math.floor(this.state.progress.stage / 10));
    if (this.world.enemies.length >= maxConcurrent) return;

    this.world.spawnTimer -= dt;
    if (this.world.spawnTimer > 0) return;
    this.world.spawnTimer = 0.9;

    const next = this.world.spawnQueue.shift()!;
    const def = enemyById(next.typeId);
    const stage = this.state.progress.stage;
    const mult = bossMultiplier(!!next.isBoss, next.isElite);
    // escala exponencial pela fase global + multiplicador de chefe/mini-chefe
    // (laboratório de VFX: HP alto fixo — dá tempo de ver cada VFX — e SEM
    //  escala pela fase 900; o dano fica no base do def, o herói sobrevive)
    const lab = stage === VFX_LAB_STAGE;
    const hp = lab ? def.hp * 150 : Math.round(proceduralEnemyHp(def.hp, stage) * mult.hp);
    const dmg = lab ? def.damage : Math.round(proceduralEnemyDamage(def.damage, stage) * mult.dmg);

    const enemy: WorldEnemy = {
      uid: this.world.nextUid++,
      typeId: def.id,
      // ranged nascem MAIS atrás (fundo da fila) — estratégia de posicionamento
      x: this.world.heroX + BALANCE.hero.spawnAhead
        + (def.ranged ? BALANCE.hero.rangedSpawnBack : 0)
        + this.rng.float(0, BALANCE.hero.enemySpacing),
      hp, maxHp: hp,
      damage: dmg,
      attackTimer: this.rng.float(0.3, def.attackInterval),
      attackInterval: def.attackInterval,
      ranged: def.ranged,
      isBoss: !!next.isBoss,
      isElite: next.isElite,
      effects: [],
      specialTimer: BALANCE.stages.specialEvery,
    };
    this.world.enemies.push(enemy);
    ev.push({ type: 'enemy.spawned', enemy });
  }

  // ── Combate ───────────────────────────────────────────────────────────────

  private nearestEnemy(): WorldEnemy | null {
    let best: WorldEnemy | null = null;
    let bestDist = Infinity;
    for (const e of this.world.enemies) {
      const d = Math.abs(e.x - this.world.heroX);
      if (d < bestDist) { bestDist = d; best = e; }
    }
    return best;
  }

  private heroStatuses: StatusEffect[] = [];
  private healAccum = 0;

  private heroAttack(target: WorldEnemy, damage: number, abilityId: string | undefined, ev: CoreEvent[]): void {
    ev.push({ type: 'combat.started', actor: 'hero', actorId: 'hero.knight', abilityId });
    const def = enemyById(target.typeId);
    const res = resolveDamage(this.rng, {
      baseDamage: damage,
      critChance: this.stats.critChance,
      critMult: this.stats.critMult,
      dodgeChance: def.dodge,
      armor: def.armor,
    });
    if (res.kind === 'dodge') {
      ev.push({ type: 'damage.dealt', source: 'hero', target: `enemy:${target.uid}`, amount: 0, kind: 'dodge' });
      return;
    }
    this.damageEnemy(target, res.amount, res.kind, ev);
    if (this.stats.lifeSteal > 0) {
      const heal = Math.round(res.amount * this.stats.lifeSteal / 100);
      if (heal > 0) {
        this.state.hero.hp = Math.min(this.stats.maxHp, this.state.hero.hp + heal);
        ev.push({ type: 'damage.dealt', source: 'hero', target: 'hero', amount: heal, kind: 'heal' });
      }
    }
  }

  private damageEnemy(e: WorldEnemy, amount: number, kind: DamageKind, ev: CoreEvent[]): void {
    // escudo do inimigo absorve primeiro
    const shield = e.effects.find((s) => s.type === 'shield');
    if (shield) {
      const absorbed = Math.min(shield.power, amount);
      shield.power -= absorbed;
      amount -= absorbed;
      if (shield.power <= 0) e.effects = e.effects.filter((s) => s !== shield);
      if (amount <= 0) {
        ev.push({ type: 'damage.dealt', source: 'hero', target: `enemy:${e.uid}`, amount: absorbed, kind: 'shield' });
        return;
      }
    }
    e.hp -= amount;
    ev.push({ type: 'damage.dealt', source: 'hero', target: `enemy:${e.uid}`, amount, kind });
    ev.push({ type: 'enemy.damaged', enemy: e });
    if (e.hp <= 0) this.killEnemy(e, ev);
  }

  private killEnemy(e: WorldEnemy, ev: CoreEvent[]): void {
    const def = enemyById(e.typeId);
    this.state.meta.totalKills += 1;

    // ouro
    const rank = e.isBoss ? 6 : e.isElite ? 3 : 1;
    const gold = goldForKill(this.state.progress.stage, this.rng.next(), this.stats.goldFind) * rank;
    this.state.economy.gold += gold;
    ev.push({ type: 'gold.gained', amount: gold });

    // XP
    const xp = Math.round((6 + this.state.progress.stage * 3) * rank * (1 + e.maxHp / 150));
    this.grantXp(xp, ev);

    // baú comum com chance pequena
    const chestChance = BALANCE.chestDropChance + this.stats.chestChance / 100;
    if (this.rng.chance(chestChance)) this.dropChest('common', ev);

    // explosão ao morrer
    const explodes = def.attack === 'deathExplode' ? Math.round(e.damage * 1.5) : undefined;
    if (explodes) {
      const dist = Math.abs(e.x - this.world.heroX);
      if (dist <= 70) this.damageHero(explodes, 'hit', ev);
    }

    ev.push({ type: 'unit.died', target: `enemy:${e.uid}`, isEnemy: true, explodes });
    e.hp = 0;
  }

  private grantXp(amount: number, ev: CoreEvent[]): void {
    const gained = Math.round(amount * this.stats.xpGain);
    this.state.hero.xp += gained;
    ev.push({ type: 'xp.gained', amount: gained });
    while (this.state.hero.xp >= xpToNext(this.state.hero.level)) {
      this.state.hero.xp -= xpToNext(this.state.hero.level);
      this.state.hero.level += 1;
      this.state.hero.statPoints += 3;
      this.recomputeStats();
      // sobe de nível = cura total (recompensa clássica de idle)
      this.state.hero.hp = this.stats.maxHp;
      ev.push({ type: 'hero.leveledUp', level: this.state.hero.level, pointsGained: 3 });
      ev.push({ type: 'state.dirty' });
    }
  }

  private dropChest(kind: 'common' | 'rare', ev: CoreEvent[]): void {
    const chest: ChestInstance = {
      id: `chest_${this.rng.int(1, 999_999_999)}_${this.state.progress.stage}_${kind}`,
      kind,
      stage: this.state.progress.stage,
    };
    this.state.closedChests.push(chest);
    ev.push({ type: 'chest.dropped', kind, stage: chest.stage });
    ev.push({ type: 'state.dirty' });
  }

  private tickEnemy(e: WorldEnemy, dt: number, ev: CoreEvent[]): void {
    const def = enemyById(e.typeId);
    const dist = Math.abs(e.x - this.world.heroX);

    // efeitos de status do inimigo (DoT, stun, escudo expirando)
    this.tickEffects(e, dt, ev, `enemy:${e.uid}`);
    if (e.hp <= 0) return;
    const stunned = e.effects.some((s) => s.type === 'stun');

    // chefão: fúria abaixo de 50% de HP + ataque especial periódico
    if (e.isBoss && def.specials && !stunned) {
      if (!e.enraged && def.specials.includes('enrage') && e.hp < e.maxHp * 0.5) {
        e.enraged = true;
        e.attackInterval *= 0.7;
        this.applyStatus(e.effects, { type: 'buffDamage', power: Math.round(e.damage * 0.5), duration: 9999, remaining: 9999, tick: 99, timer: 0 }, `enemy:${e.uid}`, ev);
        ev.push({ type: 'boss.special', uid: e.uid, name: 'Fúria' });
      }
      e.specialTimer -= dt;
      const active = def.specials.filter((x) => x !== 'enrage');
      if (e.specialTimer <= 0 && active.length && dist <= BALANCE.hero.enemyRangedRange) {
        e.specialTimer = BALANCE.stages.specialEvery;
        this.bossSpecial(e, this.rng.pick(active), ev);
        return;
      }
    }

    // movimento: aproxima até o alcance de ataque. ranged param no alcance e
    // SEGURAM a posição (decisão do Pedro: nunca recuam — quem avança é o herói)
    const reach = e.ranged ? BALANCE.hero.enemyRangedRange * 0.85 : BALANCE.hero.attackRange + 8;
    if (!stunned && dist > reach) {
      e.x += Math.sign(this.world.heroX - e.x) * def.speed * dt;
    }

    // ataque
    e.attackTimer -= dt;
    if (stunned || e.attackTimer > 0) return;
    if (dist > reach + 10) return;
    e.attackTimer = e.attackInterval;
    const buff = e.effects.find((s) => s.type === 'buffDamage')?.power ?? 0;
    const dmg = e.damage + buff;
    // escudo/buff já ativo → ataca normalmente (antes o golem só se protegia e nunca batia)
    let attack = def.attack;
    if ((attack === 'shield' && e.effects.some((s) => s.type === 'shield')) || (attack === 'buff' && buff > 0)) attack = 'melee';

    switch (attack) {
      case 'melee':
      case 'ranged': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid });
        const res = resolveDamage(this.rng, {
          baseDamage: dmg,
          critChance: def.critChance,
          critMult: 1.8,
          dodgeChance: this.stats.dodge,
          armor: this.stats.armor,
        });
        if (res.kind === 'dodge') {
          ev.push({ type: 'damage.dealt', source: `enemy:${e.uid}`, target: 'hero', amount: 0, kind: 'dodge' });
        } else {
          this.damageHero(res.amount, res.kind, ev);
        }
        break;
      }
      case 'aoe': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'aoe' });
        const res = resolveDamage(this.rng, {
          baseDamage: Math.round(dmg * 1.3),
          critChance: def.critChance,
          critMult: 1.8,
          dodgeChance: this.stats.dodge * 0.5,
          armor: this.stats.armor,
        });
        if (res.kind !== 'dodge') this.damageHero(res.amount, res.kind, ev);
        break;
      }
      case 'poison': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'poison' });
        // veneno: 0.25x dano/s por 4s = ~1 golpe ao todo
        this.applyHeroStatus('poison', Math.max(1, Math.round(dmg * 0.25)), 4, 1, ev);
        break;
      }
      case 'bleed': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'bleed' });
        // sangramento: 0.3x dano a cada 0.8s por 3.2s = ~1.2 golpe
        this.applyHeroStatus('bleed', Math.max(1, Math.round(dmg * 0.3)), 3.2, 0.8, ev);
        break;
      }
      case 'burn':
      case 'chill': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: attack });
        const res = resolveDamage(this.rng, {
          baseDamage: dmg, critChance: def.critChance, critMult: 1.8,
          dodgeChance: this.stats.dodge, armor: this.stats.armor,
        });
        if (res.kind === 'dodge') {
          ev.push({ type: 'damage.dealt', source: `enemy:${e.uid}`, target: 'hero', amount: 0, kind: 'dodge' });
          break;
        }
        this.damageHero(res.amount, res.kind, ev);
        // queimadura: 0.2x dano a cada 0.5s por 2s (~0.8 golpe); congelamento: -30% vel. de ataque por 3s
        if (attack === 'burn') this.applyHeroStatus('burn', Math.max(1, Math.round(dmg * 0.2)), 2, 0.5, ev);
        else this.applyHeroStatus('chill', 30, 3, 99, ev);
        break;
      }
      case 'stun': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'stun' });
        const res = resolveDamage(this.rng, {
          baseDamage: Math.round(dmg * 0.6), critChance: 0, critMult: 1,
          dodgeChance: this.stats.dodge, armor: this.stats.armor,
        });
        if (res.kind !== 'dodge') this.damageHero(res.amount, 'hit', ev);
        if (this.rng.chance(0.35)) {
          this.applyHeroStatus('stun', 0, 1.2, 99, ev);
        }
        break;
      }
      case 'shield': {
        // golem se protege em vez de atacar
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'shield' });
        this.applyStatus(e.effects, { type: 'shield', power: Math.round(dmg * 3), duration: 6, remaining: 6, tick: 99, timer: 0 }, `enemy:${e.uid}`, ev);
        break;
      }
      case 'deathExplode': {
        // inimigo "carrega": ataca como melee; a explosão acontece na morte
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid });
        const res = resolveDamage(this.rng, {
          baseDamage: dmg, critChance: def.critChance, critMult: 1.8,
          dodgeChance: this.stats.dodge, armor: this.stats.armor,
        });
        if (res.kind !== 'dodge') this.damageHero(res.amount, res.kind, ev);
        break;
      }
      case 'buff': {
        // MVP: chefe se buffa (dano +20% por 8s)
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'buff' });
        this.applyStatus(e.effects, { type: 'buffDamage', power: Math.round(e.damage * 0.2), duration: 8, remaining: 8, tick: 99, timer: 0 }, `enemy:${e.uid}`, ev);
        break;
      }
    }
  }

  /** Ataques especiais do chefão (ver BossSpecial em types.ts). */
  private bossSpecial(e: WorldEnemy, kind: BossSpecial, ev: CoreEvent[]): void {
    const def = enemyById(e.typeId);
    const buff = e.effects.find((s) => s.type === 'buffDamage')?.power ?? 0;
    const dmg = e.damage + buff;
    const names: Record<BossSpecial, string> = {
      slam: 'Golpe Esmagador', quake: 'Terremoto', summon: 'Invocação', drain: 'Dreno Vital',
      plague: 'Praga', inferno: 'Chuva de Fogo', frostNova: 'Nevasca', enrage: 'Fúria',
    };
    ev.push({ type: 'boss.special', uid: e.uid, name: names[kind] });
    ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: kind });
    const hit = (mult: number, dodgeMult = 1): number => {
      const res = resolveDamage(this.rng, {
        baseDamage: Math.round(dmg * mult), critChance: 0, critMult: 1,
        dodgeChance: this.stats.dodge * dodgeMult, armor: this.stats.armor,
      });
      if (res.kind === 'dodge') return 0;
      this.damageHero(res.amount, 'crit', ev);
      return res.amount;
    };
    switch (kind) {
      case 'slam': hit(2.5, 0.3); break;
      case 'quake':
        hit(1.2, 0);
        this.applyHeroStatus('stun', 0, 2, 99, ev);
        break;
      case 'summon': {
        const pool = biomeById(this.stageDef.biomeId).enemyPool;
        for (let i = 0; i < 2; i++) this.world.spawnQueue.unshift({ typeId: this.rng.pick(pool), isBoss: false, isElite: false });
        this.world.spawnTimer = 0;
        break;
      }
      case 'drain': {
        const dealt = hit(1.5);
        e.hp = Math.min(e.maxHp, e.hp + dealt * 2);
        break;
      }
      case 'plague':
        // praga do chefão: veneno + sangramento fortes, mas com fim (~2.5 + 1.4 golpes)
        this.applyHeroStatus('poison', Math.max(1, Math.round(dmg * 0.5)), 5, 1, ev);
        this.applyHeroStatus('bleed', Math.max(1, Math.round(dmg * 0.35)), 3.2, 0.8, ev);
        break;
      case 'inferno':
        for (let i = 0; i < 3; i++) hit(0.9, 0.5);
        this.applyHeroStatus('burn', Math.max(1, Math.round(dmg * 0.3)), 3, 0.5, ev);
        break;
      case 'frostNova':
        hit(1.3, 0.3);
        this.applyHeroStatus('chill', 50, 4, 99, ev);
        break;
      case 'enrage': break;
    }
  }

  private tickEffects(target: { effects: StatusEffect[] }, dt: number, ev: CoreEvent[], label: string): void {
    for (const s of target.effects) {
      s.remaining -= dt;
      if (s.type === 'poison' || s.type === 'bleed' || s.type === 'burn') {
        s.timer += dt;
        if (s.timer >= s.tick) {
          s.timer -= s.tick;
          const dmg = s.power;
          if (label === 'hero') this.damageHero(dmg, 'dot', ev);
          else this.damageEnemyRaw(target as unknown as WorldEnemy, dmg, ev, label);
        }
      }
    }
    target.effects = target.effects.filter((s) => s.remaining > 0);
  }

  private damageEnemyRaw(e: WorldEnemy, amount: number, ev: CoreEvent[], _label: string): void {
    e.hp -= amount;
    ev.push({ type: 'damage.dealt', source: 'dot', target: `enemy:${e.uid}`, amount, kind: 'dot' });
    if (e.hp <= 0) this.killEnemy(e, ev);
  }

  private damageHero(amount: number, kind: DamageKind, ev: CoreEvent[]): void {
    if (this.state.hero.hp <= 0) return;
    this.state.hero.hp -= amount;
    this.world.sinceHit = 0;
    ev.push({ type: 'damage.dealt', source: 'enemy', target: 'hero', amount, kind });
    if (this.state.hero.hp <= 0) {
      this.state.hero.hp = 0;
      this.state.meta.deaths += 1;
      this.updateEndlessRecord(); // recorde do infinito salvo em TODA morte
      this.heroStatuses = [];
      ev.push({ type: 'unit.died', target: 'hero', isEnemy: false });
      ev.push({ type: 'hero.died', stage: this.state.progress.stage });
      this.world.phase = 'respawning';
      this.world.phaseTimer = BALANCE.hero.respawnPause;
      ev.push({ type: 'state.dirty' });
    }
  }

  private applyStatus(list: StatusEffect[], s: StatusEffect, target: string, ev: CoreEvent[]): void {
    // um efeito por tipo. Reaplicar NÃO renova a duração (senão vários inimigos
    // de veneno o mantinham para sempre); só um efeito mais forte substitui o atual.
    const existing = list.find((x) => x.type === s.type);
    if (existing) {
      if (s.power > existing.power) Object.assign(existing, { power: s.power, remaining: s.duration, duration: s.duration });
    } else {
      list.push(s);
    }
    ev.push({ type: 'status.applied', target, effect: s.type });
  }

  /**
   * Efeito negativo no herói, reduzido pela resistência do equipamento:
   * DoT e congelamento perdem força; atordoamento e congelamento duram menos.
   */
  private applyHeroStatus(type: ResistKind, power: number, duration: number, tick: number, ev: CoreEvent[]): void {
    const keep = 1 - this.stats.res[type];
    const p = type === 'stun' ? 0 : Math.max(1, Math.round(power * keep));
    const d = type === 'stun' || type === 'chill' ? duration * keep : duration;
    if (d < 0.1) return;
    this.applyStatus(this.heroStatuses, { type, power: p, duration: d, remaining: d, tick, timer: 0 }, 'hero', ev);
  }

  /** Ataques/s do herói agora (congelamento reduz em power%). */
  heroAttackRate(): number {
    const chill = this.heroStatuses.find((s) => s.type === 'chill')?.power ?? 0;
    return this.stats.attackSpeed * (1 - Math.min(80, chill) / 100);
  }

  /** Efeitos ativos no herói (só leitura, p/ UI). */
  heroEffects(): readonly StatusEffect[] {
    return this.heroStatuses;
  }

  private tickHeroEffects(dt: number, ev: CoreEvent[]): void {
    this.tickEffects({ effects: this.heroStatuses }, dt, ev, 'hero');
  }

  private isHeroStunnedCheck(): boolean {
    return this.heroStatuses.some((s) => s.type === 'stun');
  }

  // ── Habilidades ───────────────────────────────────────────────────────────

  private tickAbilities(dt: number, ev: CoreEvent[]): void {
    const target = this.nearestEnemy();
    if (!target) return;

    for (const id of this.state.hero.abilities) {
      const ab = ABILITIES[id];
      if (!ab || ab.unlockLevel > this.state.hero.level) continue;

      this.world.abilityTimers[id] = (this.world.abilityTimers[id] ?? ab.cooldown * 0.5) - dt;
      if (this.world.abilityTimers[id] > 0) continue;
      if (this.isHeroStunnedCheck()) continue;

      const dist = Math.abs(target.x - this.world.heroX);
      if (ab.kind === 'aoe') {
        if (!this.world.enemies.some((e) => Math.abs(e.x - this.world.heroX) <= 90)) continue;
        this.world.abilityTimers[id] = ab.cooldown;
        ev.push({ type: 'combat.started', actor: 'hero', actorId: 'hero.knight', abilityId: id });
        for (const e of this.world.enemies) {
          if (Math.abs(e.x - this.world.heroX) <= 90) {
            this.heroAttack(e, Math.round(this.stats.damage * ab.multiplier), id, ev);
          }
        }
      } else if (dist <= BALANCE.hero.attackRange + 14) {
        this.world.abilityTimers[id] = ab.cooldown;
        this.heroAttack(target, Math.round(this.stats.damage * ab.multiplier), id, ev);
        if (ab.stun) {
          this.applyStatus(target.effects, { type: 'stun', power: 0, duration: ab.stun, remaining: ab.stun, tick: 99, timer: 0 }, `enemy:${target.uid}`, ev);
        }
      }
    }
  }

  // ── Stats / comandos ──────────────────────────────────────────────────────

  private recomputeStats(): HeroStats {
    this.stats = computeHeroStats(
      this.state.hero.attributes,
      this.state.hero.level,
      this.state.upgrades,
      equipmentBonus(this.state.equipment),
      this.state.economy.prestigeTokens,
    );
    return this.stats;
  }

  // ── Upgrades (Etapa 5) ─────────────────────────────────────────────────────

  upgradeDefs(): readonly (typeof UPGRADES)[number][] {
    return UPGRADES;
  }

  upgradeLevel(id: string): number {
    return this.state.upgrades[id] ?? 0;
  }

  /** Custo do próximo nível de um upgrade (0 se não existe ou está no teto). */
  upgradeCostFor(id: string): number {
    const def = UPGRADE_BY_ID[id];
    if (!def) return 0;
    const lvl = this.upgradeLevel(id);
    if (def.maxLevel !== undefined && lvl >= def.maxLevel) return 0;
    return upgradeCost(def, lvl);
  }

  isUpgradeMaxed(id: string): boolean {
    const def = UPGRADE_BY_ID[id];
    return !!def && def.maxLevel !== undefined && this.upgradeLevel(id) >= def.maxLevel;
  }

  /** Compra 1 nível de upgrade com ouro. Retorna false se não pode pagar. */
  buyUpgrade(id: string): boolean {
    const def = UPGRADE_BY_ID[id];
    if (!def || this.isUpgradeMaxed(id)) return false;
    const cost = this.upgradeCostFor(id);
    if (this.state.economy.gold < cost) return false;
    const level = this.upgradeLevel(id) + 1;
    this.state.economy.gold -= cost;
    this.state.upgrades[id] = level;
    this.refreshStats();
    this.cmdEvents.push(
      { type: 'upgrade.bought', upgrade: id, level, cost },
      { type: 'state.dirty' },
    );
    return true;
  }

  // ── Prestígio (Etapa 5) ────────────────────────────────────────────────────

  /**
   * Tokens que o prestígio atual renderia: 1 a cada 10 fases alcançadas,
   * descontando o que já foi contado (prestigeClaimed — não se farme a mesma fase).
   * Abaixo da fase mínima (BALANCE.prestige.minStage) não rende nada.
   */
  prestigeGain(): number {
    if (this.state.progress.highestStage < BALANCE.prestige.minStage) return 0;
    const per10 = Math.floor(this.state.progress.highestStage / 10);
    const claimed = Math.floor(this.state.economy.prestigeClaimed / 10);
    return Math.max(0, per10 - claimed);
  }

  /** Dá para renascer agora? (>= 1 token a receber) */
  canPrestige(): boolean {
    return this.prestigeGain() >= 1;
  }

  /**
   * Renascer: ganha tokens, sobe o nível de prestígio e zera herói/ouro/
   * upgrades/inventário/equipamento/fases. Mantém: tokens, nível de prestígio,
   * recorde do infinito, automação, opções e estatísticas da conta.
   * O bônus permanente vem dos tokens em computeHeroStats (+5%/token).
   */
  doPrestige(): boolean {
    const gain = this.prestigeGain();
    if (gain < 1) return false;
    const s = this.state;
    const prevBest = s.progress.highestStage;

    // economia/meta
    s.economy.prestigeTokens += gain;
    s.economy.prestigeLevel += 1;
    s.economy.prestigeClaimed = prevBest;
    s.economy.gold = 0;

    // herói zerado
    s.hero = {
      level: 1, xp: 0, hp: BALANCE.hero.baseHp,
      attributes: { forca: 5, agilidade: 5, vitalidade: 5, sorte: 5 },
      statPoints: 0,
      abilities: ['power_strike', 'whirlwind', 'execute'],
    };
    // progresso zerado (recorde ∞ sobrevive — é troféu)
    s.progress = { stage: 1, wave: 0, highestStage: 1, retryFromStart: false, endlessBest: s.progress.endlessBest };
    // pertences zerados
    s.upgrades = {};
    s.equipment = { weapon: null, helm: null, chest: null, gloves: null, boots: null, ring1: null, ring2: null, amulet: null };
    s.inventory = { capacity: LOOT.inventory.startCapacity, items: [] };
    s.closedChests = [];

    // reconstrói mundo/stats (mesmo caminho do replaceState)
    this.stats = this.recomputeStats();
    this.stageDef = getStageDef(s.progress.stage);
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.healAccum = 0;
    this.cmdEvents.push(
      { type: 'prestige.done', tokens: gain, level: s.economy.prestigeLevel },
      { type: 'stage.started', stage: s.progress.stage },
      { type: 'state.dirty' },
    );
    return true;
  }

  /** Recalcula stats (chamado depois de equipar/comprar upgrade). */
  refreshStats(): void {
    this.recomputeStats();
    this.state.hero.hp = Math.min(this.state.hero.hp, this.stats.maxHp);
  }

  // ── Inventário / equipamento / baús (Etapa 2) ─────────────────────────────

  freeSlots(): number {
    return Math.max(0, this.state.inventory.capacity - this.state.inventory.items.length);
  }

  private autoSellRarity(rarity: ItemInstance['rarity']): boolean {
    const threshold = this.state.automation.autoSellBelow;
    if (threshold === 'none') return false;
    return RARITY_ORDER.indexOf(rarity) < RARITY_ORDER.indexOf(threshold);
  }

  /** Peça trocada pelo auto-equipar vai pra auto-venda? (travada nunca é vendida) */
  private autoSellsOld(old: ItemInstance): boolean {
    return !old.locked && this.autoSellRarity(old.rarity);
  }

  /** Melhor slot para o item considering automation, ou null se não equiparia. */
  private autoEquipSlot(item: ItemInstance): Slot | null {
    if (!this.state.automation.autoEquip) return null;
    const slots = acceptableSlots(item);
    const slot = slots.length > 1 ? this.ringSlotFor() : slots[0];
    if (!slot) return null;
    const equipped = this.state.equipment[slot];
    return !equipped || itemPower(item) > itemPower(equipped) ? slot : null;
  }

  /**
   * Abre um baú fechado. Determinístico: o loot deriva de rng.fork(chest.id),
   * então o mesmo baú sempre solta os mesmos itens. Automação (auto-equipar /
   * auto-vender) é aplicada item a item; se o inventário não comportar, o baú
   * NÃO abre (nada é perdido).
   */
  openChest(chestId: string): { ok: true; items: ItemInstance[] } | { ok: false; reason: 'not_found' | 'full' } {
    const idx = this.state.closedChests.findIndex((c) => c.id === chestId);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const chest = this.state.closedChests[idx];

    // loot derivado de (seed do jogo, id do baú): o MESMO baú solta sempre os
    // mesmos itens, em qualquer sessão — independente do estado do rng global.
    const lootRng = new Rng(`${this.state.seed}|${chest.id}`);
    const items = rollChestLoot(lootRng, chest.kind, chest.stage);

    // simula a colocação antes de aplicar (transacional)
    // auto-equipar tem prioridade: item melhor que o equipado é equipado mesmo
    // que a raridade dele esteja na auto-venda (o antigo segue a regra normal)
    let free = this.freeSlots();
    for (const item of items) {
      const slot = this.autoEquipSlot(item);
      if (!slot && this.autoSellRarity(item.rarity)) continue; // vendido: não ocupa slot
      if (slot) {
        // o item antigo (se existia) vai pro inventário — ou é vendido, se cair na auto-venda
        const old = this.state.equipment[slot];
        if (old && !this.autoSellsOld(old)) {
          free -= 1;
          if (free < 0) return { ok: false, reason: 'full' };
        }
      } else {
        free -= 1;
        if (free < 0) return { ok: false, reason: 'full' };
      }
    }

    // aplica
    this.state.closedChests.splice(idx, 1);
    const ev: CoreEvent[] = [];
    for (const item of items) {
      const slot = this.autoEquipSlot(item);
      if (!slot && this.autoSellRarity(item.rarity)) {
        const gold = sellValue(item.ilvl, item.rarity);
        this.state.economy.gold += gold;
        ev.push({ type: 'item.sold', item, gold, reason: 'auto' });
        continue;
      }
      if (slot) {
        const old = this.state.equipment[slot];
        this.state.equipment[slot] = item;
        if (old) {
          ev.push({ type: 'item.unequipped', item: old, slot });
          if (this.autoSellsOld(old)) {
            const gold = sellValue(old.ilvl, old.rarity);
            this.state.economy.gold += gold;
            ev.push({ type: 'item.sold', item: old, gold, reason: 'auto' });
          } else {
            this.state.inventory.items.push(old);
          }
        }
        ev.push({ type: 'item.equipped', item, slot });
      } else {
        this.state.inventory.items.push(item);
        ev.push({ type: 'item.gained', item });
      }
    }
    ev.push({ type: 'chest.opened', chestId: chest.id, kind: chest.kind, items });
    ev.push({ type: 'state.dirty' });
    this.refreshStats();
    this.cmdEvents.push(...ev);
    return { ok: true, items };
  }

  /** Fila de eventos dos comandos do jogador (despejada no próximo tick). */
  private cmdEvents: CoreEvent[] = [];

  equipItem(itemId: string): boolean {
    const idx = this.state.inventory.items.findIndex((i) => i.id === itemId);
    if (idx < 0) return false;
    const item = this.state.inventory.items[idx];
    const slots = acceptableSlots(item);
    if (slots.length === 0) return false;
    // anel: prefere slot vazio; senão substitui ring1
    let slot: Slot = slots[0];
    if (slots.length > 1) {
      slot = this.ringSlotFor();
    }
    const old = this.state.equipment[slot];
    this.state.inventory.items.splice(idx, 1);
    this.state.equipment[slot] = item;
    if (old) this.state.inventory.items.push(old);
    const ev: CoreEvent[] = [];
    if (old) ev.push({ type: 'item.unequipped', item: old, slot });
    ev.push({ type: 'item.equipped', item, slot });
    ev.push({ type: 'state.dirty' });
    this.refreshStats();
    this.cmdEvents.push(...ev);
    return true;
  }

  /** Slot de anel alvo: vazio primeiro; senão o de menor poder. */
  ringSlotFor(): Slot {
    const { ring1, ring2 } = this.state.equipment;
    if (!ring1) return 'ring1';
    if (!ring2) return 'ring2';
    return itemPower(ring2) < itemPower(ring1) ? 'ring2' : 'ring1';
  }

  /** Gasta 1 ponto de atributo (ganha 3 por nível). */
  spendStatPoint(attr: keyof GameState['hero']['attributes']): boolean {
    if (this.state.hero.statPoints <= 0) return false;
    this.state.hero.statPoints -= 1;
    this.state.hero.attributes[attr] += 1;
    const oldMax = this.stats.maxHp;
    this.refreshStats();
    // vitalidade nova já vem "cheia"
    this.state.hero.hp = Math.min(this.stats.maxHp, this.state.hero.hp + Math.max(0, this.stats.maxHp - oldMax));
    this.cmdEvents.push({ type: 'state.dirty' });
    return true;
  }

  /** Abre 1 baú por segundo quando a automação está ligada (para se o inventário encher). */
  private autoOpenTimer = 0;
  private tickAutoOpen(dt: number): void {
    if (!this.state.automation.autoOpenChests || this.state.closedChests.length === 0) return;
    this.autoOpenTimer -= dt;
    if (this.autoOpenTimer > 0) return;
    this.autoOpenTimer = 1;
    this.openChest(this.state.closedChests[0].id);
  }

  setAutoOpenChests(on: boolean): void {
    this.state.automation.autoOpenChests = on;
    this.cmdEvents.push({ type: 'state.dirty' });
  }

  unequipItem(slot: Slot): boolean {
    const item = this.state.equipment[slot];
    if (!item) return false;
    if (this.freeSlots() <= 0) return false;
    this.state.equipment[slot] = null;
    this.state.inventory.items.push(item);
    const ev: CoreEvent[] = [{ type: 'item.unequipped', item, slot }, { type: 'state.dirty' }];
    this.refreshStats();
    this.cmdEvents.push(...ev);
    return true;
  }

  private findInventoryItem(itemId: string): ItemInstance | undefined {
    return this.state.inventory.items.find((i) => i.id === itemId);
  }

  sellItem(itemId: string): number {
    const item = this.findInventoryItem(itemId);
    if (!item || item.locked) return 0;
    const gold = sellValue(item.ilvl, item.rarity);
    this.state.inventory.items = this.state.inventory.items.filter((i) => i.id !== itemId);
    this.state.economy.gold += gold;
    this.cmdEvents.push(
      { type: 'item.sold', item, gold, reason: 'manual' },
      { type: 'state.dirty' },
    );
    return gold;
  }

  dismantleItem(itemId: string): number {
    const item = this.findInventoryItem(itemId);
    if (!item || item.locked) return 0;
    const gold = dismantleValue(item.ilvl, item.rarity);
    this.state.inventory.items = this.state.inventory.items.filter((i) => i.id !== itemId);
    this.state.economy.gold += gold;
    this.cmdEvents.push(
      { type: 'item.dismantled', item, gold },
      { type: 'state.dirty' },
    );
    return gold;
  }

  toggleLock(itemId: string): void {
    const item = this.findInventoryItem(itemId);
    if (!item) return;
    item.locked = !item.locked;
    this.cmdEvents.push({ type: 'item.locked', item, locked: item.locked });
  }

  /** Vende em massa todos os itens destravados de uma raridade. */
  sellByRarity(rarity: ItemInstance['rarity']): number {
    let total = 0;
    const keep: ItemInstance[] = [];
    for (const item of this.state.inventory.items) {
      if (item.rarity === rarity && !item.locked) {
        total += sellValue(item.ilvl, item.rarity);
      } else {
        keep.push(item);
      }
    }
    if (total > 0) {
      this.state.inventory.items = keep;
      this.state.economy.gold += total;
      this.cmdEvents.push({ type: 'state.dirty' });
    }
    return total;
  }

  expandInventoryCost(): number {
    return expandCost(this.state.upgrades.inventorySlots ?? 0);
  }

  expandInventory(): boolean {
    const cost = this.expandInventoryCost();
    if (this.state.economy.gold < cost) return false;
    this.state.economy.gold -= cost;
    this.state.upgrades.inventorySlots = (this.state.upgrades.inventorySlots ?? 0) + 1;
    this.state.inventory.capacity += LOOT.inventory.perPurchase;
    this.cmdEvents.push(
      { type: 'inventory.expanded', capacity: this.state.inventory.capacity },
      { type: 'state.dirty' },
    );
    return true;
  }

  setAutoEquip(on: boolean): void {
    this.state.automation.autoEquip = on;
    this.cmdEvents.push({ type: 'state.dirty' }); // salva já (não espera o autosave)
  }

  /** O mapa infinito está liberado? (todos os mapas padrão concluídos) */
  endlessUnlocked(): boolean {
    return this.state.progress.highestStage >= STANDARD_TOTAL;
  }

  /** Recorde do infinito: melhor fase ∞ alcançada (morte ou clear).
   *  O laboratório de VFX (fase 900) não conta como progresso. */
  updateEndlessRecord(): void {
    if (this.state.progress.stage === VFX_LAB_STAGE) return;
    if (!isEndless(this.state.progress.stage)) return;
    const idx = endlessIndex(this.state.progress.stage);
    if (idx > this.state.progress.endlessBest) this.state.progress.endlessBest = idx;
  }

  // ── Laboratório de VFX (ferramenta de dev; não persiste a saída) ──────────
  private devLabPrev = 0;

  /** Abre a fase-laboratório (um inimigo de cada golpe). Dev only via UI. */
  enterDevLab(): boolean {
    if (this.state.progress.stage === VFX_LAB_STAGE) return false;
    if (!this.devLabPrev) this.devLabPrev = this.state.progress.stage;
    this.state.progress.stage = VFX_LAB_STAGE;
    this.stageDef = getStageDef(VFX_LAB_STAGE);
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.state.hero.hp = this.stats.maxHp;
    this.cmdEvents.push({ type: 'stage.started', stage: VFX_LAB_STAGE }, { type: 'state.dirty' });
    return true;
  }

  /** Volta à fase em que o laboratório foi aberto. */
  exitDevLab(): boolean {
    if (this.state.progress.stage !== VFX_LAB_STAGE) return false;
    const back = this.devLabPrev || this.state.progress.highestStage;
    this.devLabPrev = 0;
    this.state.progress.stage = back;
    this.stageDef = getStageDef(back);
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.state.hero.hp = this.stats.maxHp;
    this.cmdEvents.push({ type: 'stage.started', stage: back }, { type: 'state.dirty' });
    return true;
  }

  /** Viaja para uma fase já alcançada (tela do mapa). Recomeça a fase do início.
   *  Fase ∞: exige desbloqueio e sempre começa corrida nova do ∞-1. */
  travelToStage(stage: number): boolean {
    if (!Number.isInteger(stage) || stage < 1) return false;
    if (isEndless(stage)) {
      if (!this.endlessUnlocked()) return false;
      stage = STANDARD_TOTAL + 1;
    } else if (stage > this.state.progress.highestStage) {
      return false;
    }
    this.state.progress.stage = stage;
    this.stageDef = getStageDef(stage);
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.state.hero.hp = this.stats.maxHp;
    this.cmdEvents.push({ type: 'stage.started', stage }, { type: 'state.dirty' });
    return true;
  }

  setAutoSellBelow(rarity: ItemInstance['rarity'] | 'none'): void {
    this.state.automation.autoSellBelow = rarity;
    this.cmdEvents.push({ type: 'state.dirty' });
  }

  serialize(): GameState {
    this.state.rngState = this.rng.snapshot();
    return this.state;
  }

  /**
   * Troca o estado inteiro em uso (import de save, simulação offline).
   * Reconstrói rng/stats/fase/mundo e emite stage.started pra cena se
   * reconstruir (o herói é recriado no evento, como no respawn).
   */
  replaceState(state: GameState): void {
    this.state = state;
    this.rng = new Rng(this.state.seed);
    try { this.rng = Rng.restore(this.state.seed, this.state.rngState); } catch { /* seed nova */ }
    this.stats = this.recomputeStats();
    this.stageDef = getStageDef(this.state.progress.stage);
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.healAccum = 0;
    this.cmdEvents.push({ type: 'stage.started', stage: this.state.progress.stage });
  }
}

// reexporta tipos úteis pra UI
export type { Slot, ItemInstance };