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
  computeHeroStats, xpToNext, goldForKill, equipmentBonus, pointsForLevel, clampStatPoints,
  proceduralEnemyHp, proceduralEnemyDamage, bossMultiplier,
} from './formulas';
import { RARITY_ORDER, emptyEquipment } from './types';
import { LOOT, sellValue, dismantleValue, expandCost } from '../config/loot';
import { UPGRADES, UPGRADE_BY_ID, upgradeCost } from '../config/upgrades';
import { rollChestLoot } from './loot';
import { DUST_BY_RARITY } from '../config/chests';
import { itemPower, acceptableSlots, foundKey, killKey } from './items';
import { getStageDef, isEndless, endlessIndex, STANDARD_TOTAL, type StageDef } from './stageGen';
import { VFX_LAB_STAGE, VFX_LAB_ROSTER } from './vfxLab';
import { biomeById } from '../data/biomes';
import { enemyById, ENEMIES } from '../data/enemies';
import { MONSTER_DATA, SUMMON_DEFAULT } from '../data/monsterData';
import { specialCfg, specialMult } from '../data/specials';
import { ABILITIES } from '../data/abilities';
import type { CoreEvent, DamageKind } from './events';
import type { BossSpecial, ResistKind } from './types';
import type {
  GameState, WorldState, WorldEnemy, HeroStats, StatusEffect, ChestInstance, Slot, ItemInstance, ChestItemInfo, ChestKind,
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
    economy: { gold: 0, prestigeTokens: 0, prestigeLevel: 0, prestigeClaimed: 0, dust: 0 },
    equipment: emptyEquipment(),
    inventory: { capacity: 24, items: [] },
    closedChests: [],
    pendingLoot: [],
    collection: [],
    upgrades: {},
    automation: { autoEquip: false, autoSellBelow: 'none', autoOpenChests: false },
    settings: { speed: 1, muted: false, compact: false, offlineCapHours: BALANCE.save.offlineCapHours, volumes: {}, chestsOnScreen: 0, flashIntensity: 1 },
    meta: { createdAt: Date.now(), totalKills: 0, deaths: 0, stats: {} },
  };
}

/**
 * Ganchos de um modo de jogo que reaproveita o combate (Roguelike). Sem ganchos,
 * o GameCore é o modo idle de sempre. Com ganchos: atributos vêm do modo, as
 * habilidades são manuais (castSkill), abates/fim de fase/morte são do modo, e
 * não há regeneração fora de combate nem baús.
 */
export interface CoreHooks {
  stats(): HeroStats;
  onKill(e: WorldEnemy, ev: CoreEvent[]): void;
  onStageCleared(ev: CoreEvent[]): void;
  onHeroDied(ev: CoreEvent[]): void;
  /** letreiro da fase (título e subtítulo) no lugar de "bioma · 1-3" */
  card(): { title: string; sub: string };
  /** força dos inimigos no modo (× vida e × dano por papel) */
  enemyMult(isBoss: boolean, isElite: boolean): { hp: number; dmg: number };
  /** dano final de um golpe do herói (já com crítico/armadura): relíquias, reações */
  heroHit?(e: WorldEnemy, amount: number, kind: DamageKind, abilityId: string | undefined, ev: CoreEvent[]): number;
  /** multiplicador do dano por tick de um status num inimigo */
  dotMult?(e: WorldEnemy, type: StatusEffect['type']): number;
  /** um golpe do modo aplicou status num inimigo (reações) */
  onEnemyStatus?(e: WorldEnemy, ev: CoreEvent[]): void;
  /** o herói levou dano (Corrente quebra, espinhos) */
  onHeroDamaged?(amount: number, kind: DamageKind, ev: CoreEvent[]): void;
  /** um inimigo nasceu (modificadores de elite) */
  onEnemySpawn?(e: WorldEnemy, ev: CoreEvent[]): void;
  /** a cada tick de um inimigo vivo (regeneração) */
  enemyTick?(e: WorldEnemy, dt: number, ev: CoreEvent[]): void;
  /** intervalo entre golpes especiais de chefe (s) */
  specialEvery?(): number;
}

/** Uma habilidade usada pelo modo (já com o multiplicador final). */
export interface CastDef {
  id: string;
  kind: 'damage' | 'aoe' | 'multi' | 'heal';
  /** multi: quantos alvos (os mais próximos) */
  targets?: number;
  /** crítico garantido */
  crit?: boolean;
  mult: number;
  stun?: number;
  status?: { type: 'burn' | 'chill' | 'poison' | 'bleed'; pct: number; duration: number; tick: number };
  vfx?: string;
  /** cura extra do herói ao usar (fração da vida máxima) */
  healPct?: number;
  /** segundo status (gema encaixada) */
  status2?: CastDef['status'];
}

export class GameCore {
  state: GameState;
  world: WorldState;
  hooks?: CoreHooks;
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
    // saves antigos (3–4 pts/nível sem teto) podiam ter pontos sem onde gastar
    this.state.hero.statPoints = clampStatPoints(this.state.hero.statPoints, this.state.hero.attributes);
    this.sanitizeInventory();
    this.stats = this.recomputeStats();
    this.stageDef = getStageDef(this.state.progress.stage);
    this.world = this.buildWorld();
    // página fechou no meio da animação de um baú: entrega o que ficou pendente
    if (this.state.pendingLoot?.length) this.claimLoot();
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
    if (this.world.phase !== 'stage_pause' && this.world.phase !== 'respawning') this.world.stageTime += dt;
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
    if (!this.hooks && this.world.phase !== 'fighting' && this.world.sinceHit >= BALANCE.hero.regenDelay) {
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

    if (!this.inLab()) {
      this.bump('playTime', dt / this.state.settings.speed); // tempo real, não o acelerado
      this.countStats(ev);
    }
    this.state.rngState = this.rng.snapshot();
    return ev;
  }

  /** Soma n num contador da tela de estatísticas (meta.stats). */
  bump(key: string, n = 1): void {
    const st = this.state.meta.stats;
    st[key] = (st[key] ?? 0) + n;
  }

  /** Estatísticas que saem direto dos eventos do tick (jogo ao vivo e offline). */
  private countStats(ev: CoreEvent[]): void {
    const st = this.state.meta.stats;
    for (const e of ev) {
      switch (e.type) {
        case 'damage.dealt':
          if (e.kind === 'heal') { if (e.target === 'hero') this.bump('healed', e.amount); break; }
          if (e.kind === 'dodge') { if (e.target === 'hero') this.bump('dodged'); break; }
          if (e.source === 'hero' && e.target !== 'hero') {
            this.bump('damageDealt', e.amount);
            if (e.kind === 'crit') this.bump('crits');
            if (e.amount > (st.highestHit ?? 0)) st.highestHit = e.amount;
          } else if (e.target === 'hero') this.bump('damageTaken', e.amount);
          break;
        case 'gold.gained': this.bump('goldEarned', e.amount); break;
        case 'item.sold': this.bump('itemsSold'); this.bump('goldEarned', e.gold); break;
        case 'item.dismantled': this.bump('itemsDismantled'); this.bump('goldEarned', e.gold); break;
        case 'upgrade.bought': this.bump('goldSpent', e.cost); break;
        case 'chest.dropped': this.bump(`chestsDropped_${e.kind}`); break;
        case 'chest.opened':
          this.bump(`chestsOpened_${e.kind}`);
          for (const it of e.items) {
            this.bump('itemsFound');
            this.bump(`itemsFound_${it.rarity}`);
            this.bump(foundKey(it)); // coleção do menu: cada sprite (set + tipo)
          }
          break;
        case 'stage.completed': this.bump('stagesCleared'); break;
        case 'boss.special': this.bump('bossSpecials'); break;
        default: break;
      }
    }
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
      stageTime: 0,
    };
    // laboratório de VFX (dev): começa vazio; inimigos vêm do painel (labSpawn)
    if (this.state.progress.stage === VFX_LAB_STAGE) {
      world.totalWaves = 1;
      world.spawnQueue = [];
      world.spawnTimer = 0;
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
    // laboratório: herói fica parado (alvo fixo p/ ver os golpes), a não ser
    // que o painel peça para ele andar (teste de velocidade de movimento)
    if (!this.inLab() || this.labOpts.heroWalks) {
      // passo limitado: com velocidade alta o herói não atravessa o inimigo
      // (para na distância de luta do inimigo mais próximo à frente)
      let step = this.stats.moveSpeed * dt;
      for (const e of this.world.enemies) {
        const d = e.x - this.world.heroX;
        if (d < 0) continue;
        const reach = enemyById(e.typeId).ranged ? h.enemyRangedRange : h.attackRange + 14;
        step = Math.min(step, Math.max(0, d - reach));
      }
      this.world.heroX += step;
      this.world.walked += step;
      ev.push({ type: 'hero.walk', dt });
    }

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

    const lab = this.inLab();
    const heroActs = !lab || this.labOpts.heroAttacks;
    // inimigos se aproximam e atacam (lab: dá pra congelar)
    if (!lab || this.labOpts.enemiesAttack) {
      for (const e of this.world.enemies) {
        this.tickEnemy(e, dt, ev);
      }
    } else {
      // treino com inimigos parados: os efeitos neles continuam correndo
      for (const e of this.world.enemies) this.tickEffects(e, dt, ev, `enemy:${e.uid}`);
    }
    // herói morreu neste instante: nada de golpe/roubo de vida póstumo e nada de
    // "fim de onda" sobrescrevendo a fase de renascer (ele seguia andando e atacando)
    if (this.world.phase !== 'fighting') return;
    // habilidades do herói (cooldown zerou e há alvo?)
    if (heroActs && !this.hooks) this.tickAbilities(dt, ev);

    // ataque básico do herói: só dentro do alcance corpo a corpo; alvo longe
    // (ex.: próximo inimigo da onda ainda chegando) → o herói avança até ele
    this.world.abilityTimers.__basic = (this.world.abilityTimers.__basic ?? 0) - dt;
    const target = this.nearestEnemy();
    const inReach = !!target && Math.abs(target.x - this.world.heroX) <= BALANCE.hero.attackRange + 14;
    if (heroActs && target && !inReach && !this.isHeroStunnedCheck()) {
      const gap = Math.abs(target.x - this.world.heroX) - BALANCE.hero.attackRange;
      this.world.heroX += Math.sign(target.x - this.world.heroX) * Math.min(this.stats.moveSpeed * dt, Math.max(0, gap));
      ev.push({ type: 'hero.walk', dt });
    }
    if (heroActs && target && inReach && this.world.abilityTimers.__basic <= 0 && !this.isHeroStunnedCheck()) {
      this.world.abilityTimers.__basic = 1 / this.heroAttackRate();
      this.heroAttack(target, this.stats.damage, undefined, ev);
    }

    // limpa mortos (mortos viram "corpo" por um instante — a view decide)
    this.world.enemies = this.world.enemies.filter((e) => e.hp > 0);

    // fim da onda?
    if (this.world.enemies.length === 0 && this.world.spawnQueue.length === 0) {
      if (lab) {
        this.world.phase = 'walking'; // lab nunca termina: espera o próximo spawn
      } else if (this.world.wave < this.world.totalWaves - 1) {
        ev.push({ type: 'wave.cleared', wave: this.world.wave + 1, totalWaves: this.world.totalWaves });
        this.world.phase = 'wave_pause';
        this.world.phaseTimer = BALANCE.hero.wavePause;
      } else {
        this.completeStage(ev);
      }
    }
  }

  private tickPause(dt: number, ev: CoreEvent[]): void {
    // modo com ganchos: fim de fase e morte esperam o modo chamar loadStage
    if (this.hooks && this.world.phase !== 'wave_pause') return;
    this.world.phaseTimer -= dt;
    if (this.world.phaseTimer > 0) return;

    if (this.world.phase === 'wave_pause') {
      this.startWave(this.world.wave + 1, ev);
      this.world.phase = 'walking';
    } else if (this.world.phase === 'stage_pause') {
      // loop (farm): fase concluída recomeça em vez de avançar
      if (!this.inLab() && this.loopActive()) {
        this.stageDef = getStageDef(this.state.progress.stage);
        this.world = this.buildWorld();
        ev.push({ type: 'stage.started', stage: this.state.progress.stage });
        ev.push({ type: 'state.dirty' });
        return;
      }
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

  /** Fase já concluída (abaixo da mais alta alcançada, ou com tempo registrado). */
  isStageCompleted(stage: number): boolean {
    return stage < this.state.progress.highestStage || this.bestTime(stage) !== undefined;
  }

  /** Dá pra pôr a fase atual em loop? (só fase concluída, fora do treino) */
  canLoop(): boolean {
    return !this.inLab() && this.isStageCompleted(this.state.progress.stage);
  }

  /** Loop ligado E valendo na fase atual. */
  loopActive(): boolean {
    return !!this.state.progress.loop && this.canLoop();
  }

  /** Liga/desliga o loop da fase atual (ligar só em fase concluída). */
  setLoop(on: boolean): boolean {
    if (on && !this.canLoop()) return false;
    this.state.progress.loop = on;
    this.cmdEvents.push({ type: 'state.dirty' });
    return true;
  }

  /** Melhor tempo (s de jogo) já feito na fase, se houver. */
  bestTime(stage: number): number | undefined {
    return this.state.progress.bestTimes?.[stage];
  }

  private completeStage(ev: CoreEvent[]): void {
    if (this.hooks) {
      ev.push({ type: 'stage.completed', stage: this.state.progress.stage, time: this.world.stageTime, record: false });
      this.heroStatuses = [];
      this.world.phase = 'stage_pause';
      this.world.phaseTimer = Infinity; // o modo decide o que vem depois (loadStage)
      this.hooks.onStageCleared(ev);
      return;
    }
    const stage = this.state.progress.stage, time = this.world.stageTime;
    const best = this.bestTime(stage);
    const record = best === undefined || time < best;
    if (record) (this.state.progress.bestTimes ??= {})[stage] = time;
    ev.push({ type: 'stage.completed', stage, time, record });
    // nenhum efeito (veneno, sangramento, atordoamento, buffs) passa para a próxima fase
    this.heroStatuses = [];
    // baú raro GARANTIDO no fim de cada fase
    this.dropChest('rare', ev);
    // fase de chefão: + baú lendário
    if (this.stageDef.isBoss) this.dropChest('legendary', ev);
    this.world.phase = 'stage_pause';
    this.world.phaseTimer = BALANCE.hero.stagePause;
    ev.push({ type: 'state.dirty' });
  }

  // ── Spawns ────────────────────────────────────────────────────────────────

  private trySpawn(dt: number, ev: CoreEvent[]): void {
    if (this.world.spawnQueue.length === 0) return;
    const lab = this.inLab();
    const maxConcurrent = lab ? 99 : Math.min(4, 2 + Math.floor(this.state.progress.stage / 10));
    if (this.world.enemies.length >= maxConcurrent) return;

    this.world.spawnTimer -= dt;
    if (this.world.spawnTimer > 0) return;
    this.world.spawnTimer = lab ? 0.15 : 0.9;

    const next = this.world.spawnQueue.shift()!;
    const def = enemyById(next.typeId);
    const stage = this.state.progress.stage;
    const mult = bossMultiplier(!!next.isBoss, next.isElite);
    // escala exponencial pela fase global + multiplicador de chefe/mini-chefe
    // (laboratório de VFX: HP alto fixo — dá tempo de ver cada VFX — e SEM
    //  escala pela fase 900; o dano fica no base do def, o herói sobrevive)
    const mode = this.hooks?.enemyMult(!!next.isBoss, !!next.isElite) ?? { hp: 1, dmg: 1 };
    const hp = lab ? def.hp * 150 : Math.round(proceduralEnemyHp(def.hp, stage) * mult.hp * mode.hp);
    const dmg = lab ? def.damage : Math.round(proceduralEnemyDamage(def.damage, stage) * mult.dmg * mode.dmg);

    const enemy: WorldEnemy = {
      uid: this.world.nextUid++,
      typeId: def.id,
      // ranged nascem MAIS atrás (fundo da fila) — estratégia de posicionamento
      // (treino: nasce perto, logo após a borda da tela — não precisa esperar)
      x: next.summonX ?? this.world.heroX + (lab ? 330 : BALANCE.hero.spawnAhead)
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
      specialTimer: this.hooks?.specialEvery?.() ?? BALANCE.stages.specialEvery,
      ...(next.summonX !== undefined ? { summoned: true, summonHold: BALANCE.stages.summonHold } : {}),
    };
    this.world.enemies.push(enemy);
    ev.push({ type: 'enemy.spawned', enemy });
    this.hooks?.onEnemySpawn?.(enemy, ev);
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

  private heroAttack(target: WorldEnemy, damage: number, abilityId: string | undefined, ev: CoreEvent[], forceCrit = false): void {
    ev.push({ type: 'combat.started', actor: 'hero', actorId: 'hero.knight', abilityId });
    const def = enemyById(target.typeId);
    const res = resolveDamage(this.rng, {
      baseDamage: damage,
      critChance: forceCrit ? 1 : this.stats.critChance,
      critMult: this.stats.critMult,
      dodgeChance: def.dodge,
      armor: def.armor,
    });
    if (res.kind === 'dodge') {
      ev.push({ type: 'damage.dealt', source: 'hero', target: `enemy:${target.uid}`, amount: 0, kind: 'dodge' });
      return;
    }
    const amount = this.hooks?.heroHit ? Math.max(1, Math.round(this.hooks.heroHit(target, res.amount, res.kind, abilityId, ev))) : res.amount;
    this.damageEnemy(target, amount, res.kind, ev);
    if (this.stats.lifeSteal > 0 && this.state.hero.hp > 0) {
      const heal = Math.round(amount * this.stats.lifeSteal / 100);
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
    // campo de treino: sem recompensa nenhuma (ouro, XP, baú, contagem)
    if (!this.inLab()) this.grantKillRewards(e, ev);

    // explosão ao morrer
    // explosão ao morrer: golpe de 1x o dano do inimigo que passa por armadura e
    // esquiva como qualquer outro (antes 1,5x sem defesa: dois slimes juntos
    // matavam o herói de 48 mil de vida em toda tentativa na fase 8-15)
    const explodes = def.attack === 'deathExplode' ? Math.round(e.damage) : undefined;
    if (explodes && this.state.hero.hp > 0) {
      const dist = Math.abs(e.x - this.world.heroX);
      if (dist <= 70) {
        const res = resolveDamage(this.rng, {
          baseDamage: explodes, critChance: 0, critMult: 1,
          dodgeChance: this.stats.dodge, armor: this.stats.armor,
        });
        if (res.kind !== 'dodge') this.damageHero(res.amount, 'hit', ev);
      }
    }

    ev.push({ type: 'unit.died', target: `enemy:${e.uid}`, isEnemy: true, explodes });
    e.hp = 0;
  }

  private grantKillRewards(e: WorldEnemy, ev: CoreEvent[]): void {
    if (this.hooks) { this.hooks.onKill(e, ev); return; }
    this.state.meta.totalKills += 1;
    if (!this.inLab()) {
      if (e.isBoss) this.bump('bossesKilled'); else if (e.isElite) this.bump('elitesKilled');
      this.bump(killKey(e.typeId)); // coleção do menu: abates por monstro
    }

    // ouro
    const rank = e.isBoss ? 6 : e.isElite ? 3 : 1;
    const gold = goldForKill(this.state.progress.stage, this.rng.next(), this.stats.goldFind) * rank;
    this.state.economy.gold += gold;
    ev.push({ type: 'gold.gained', amount: gold });

    // XP: escala com a fase, mas só até a última fase do mapa padrão. No ∞ a vida
    // dos inimigos segue crescendo e o XP explodia (nível 100 em 3 dias ou 7+
    // dependendo da sorte); assim o fim do jogo sobe de nível por tempo jogado.
    const xpStage = Math.min(this.state.progress.stage, STANDARD_TOTAL);
    const refHp = proceduralEnemyHp(enemyById(e.typeId).hp, xpStage) * bossMultiplier(e.isBoss, e.isElite).hp;
    const xp = Math.round((6 + xpStage * 3) * rank * (1 + refHp / 150));
    this.grantXp(xp, ev);

    // baú comum com chance pequena
    const chestChance = BALANCE.chestDropChance + this.stats.chestChance / 100;
    if (this.rng.chance(chestChance)) this.dropChest('common', ev);
  }

  private grantXp(amount: number, ev: CoreEvent[]): void {
    const gained = Math.round(amount * this.stats.xpGain);
    this.state.hero.xp += gained;
    ev.push({ type: 'xp.gained', amount: gained });
    const { maxLevel } = BALANCE.xp;
    while (this.state.hero.level < maxLevel && this.state.hero.xp >= xpToNext(this.state.hero.level)) {
      this.state.hero.xp -= xpToNext(this.state.hero.level);
      this.state.hero.level += 1;
      const pointsPerLevel = pointsForLevel(this.state.hero.level);
      this.state.hero.statPoints += pointsPerLevel;
      this.recomputeStats();
      // sobe de nível = cura total (recompensa clássica de idle)
      this.state.hero.hp = this.stats.maxHp;
      ev.push({ type: 'hero.leveledUp', level: this.state.hero.level, pointsGained: pointsPerLevel });
      ev.push({ type: 'state.dirty' });
    }
    // nível máximo: XP para de acumular (barra cheia)
    if (this.state.hero.level >= maxLevel) this.state.hero.xp = 0;
  }

  private dropChest(kind: ChestKind, ev: CoreEvent[]): void {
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
    this.hooks?.enemyTick?.(e, dt, ev);
    const stunned = e.effects.some((s) => s.type === 'stun');

    // chefão: fúria abaixo de 50% de HP + ataque especial periódico
    if (e.isBoss && def.specials && !stunned) {
      const rage = specialCfg('enrage');
      if (!e.enraged && def.specials.includes('enrage') && e.hp < e.maxHp * (rage.hpBelow ?? 0.5)) {
        e.enraged = true;
        e.attackInterval *= rage.speedMult ?? 0.7;
        const power = Math.round(e.damage * (rage.buffPct ?? 0.5) * specialMult(e.typeId, 'enrage'));
        this.applyStatus(e.effects, { type: 'buffDamage', power, duration: 9999, remaining: 9999, tick: 99, timer: 0 }, `enemy:${e.uid}`, ev);
        ev.push({ type: 'boss.special', uid: e.uid, name: 'Fúria' });
      }
      e.specialTimer -= dt;
      const active = def.specials.filter((x) => x !== 'enrage');
      if (e.specialTimer <= 0 && active.length && dist <= BALANCE.hero.enemyRangedRange) {
        e.specialTimer = this.hooks?.specialEvery?.() ?? BALANCE.stages.specialEvery;
        this.bossSpecial(e, this.rng.pick(active), ev);
        return;
      }
    }

    // lacaio recém-invocado: fica parado em cima do círculo até ele terminar
    if (e.summonHold) {
      e.summonHold = Math.max(0, e.summonHold - dt);
      if (e.summonHold > 0) return;
    }

    // movimento: aproxima até o alcance de ataque. ranged param no alcance e
    // SEGURAM a posição (decisão do Pedro: nunca recuam — quem avança é o herói)
    const reach = e.ranged ? BALANCE.hero.enemyRangedRange * 0.85 : BALANCE.hero.attackRange + 8;
    if (!stunned && dist > reach) {
      e.x += Math.sign(this.world.heroX - e.x) * def.speed * dt;
    }

    // ataque
    // lento (gelo): ataca mais devagar
    const chill = e.effects.find((s) => s.type === 'chill')?.power ?? 0;
    e.attackTimer -= dt * (1 - Math.min(80, chill) / 100);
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
        // DoT dos inimigos: ~60% do golpe ao longo da duração (era 100%/120%; virava parede no fim)
        this.applyHeroStatus('poison', Math.max(1, Math.round(dmg * 0.15)), 4, 1, ev);
        break;
      }
      case 'bleed': {
        ev.push({ type: 'combat.started', actor: 'enemy', actorId: def.spriteId, actorUid: e.uid, abilityId: 'bleed' });
        // sangramento: 0.3x dano a cada 0.8s por 3.2s = ~1.2 golpe
        this.applyHeroStatus('bleed', Math.max(1, Math.round(dmg * 0.15)), 3.2, 0.8, ev);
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
      iceRain: 'Chuva de Gelo', meteor: 'Meteoro', acidRain: 'Chuva Ácida', lightning: 'Relâmpago',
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
    if (kind === 'summon') { this.summonMinions(e); return; }
    if (kind === 'enrage') return; // fúria passiva: ver o começo de updateEnemy (abaixo de hpBelow)
    // dano/status vêm de data/specials.ts (+ aba Especiais da tela de dev);
    // o multiplicador do monstro escala o dano e a força dos status por dano
    const cfg = specialCfg(kind);
    const m = specialMult(e.typeId, kind);
    let dealt = 0;
    for (let i = 0; i < cfg.hits; i++) dealt += hit(cfg.hit * m, cfg.dodge);
    if (cfg.heal) e.hp = Math.min(e.maxHp, e.hp + Math.round(dealt * cfg.heal));
    for (const st of cfg.status) {
      const power = st.pct !== undefined ? Math.max(1, Math.round(dmg * st.pct * m)) : st.power ?? 0;
      this.applyHeroStatus(st.type, power, st.duration, st.tick, ev);
    }
  }

  /** Invocação: lacaios nascem atrás de quem invocou (quem/quantos/limite: monsterData.summon). */
  private summonMinions(e: WorldEnemy): void {
    // treino: só nasce o que o painel pediu (a prévia da tela de dev liga labOpts.summons)
    if (this.inLab() && !this.labOpts.summons) return;
    // quem/quantos/limite vêm da tela de dev (monsterData.summon); padrão 2 por vez,
    // no máximo 2 lacaios vivos: sem limite enterrava o herói em sangramento/veneno
    const rule = MONSTER_DATA.summon[e.typeId] ?? {};
    const max = rule.max ?? SUMMON_DEFAULT.max;
    const alive = this.world.enemies.filter((x) => !x.isBoss && x.hp > 0).length + this.world.spawnQueue.length;
    if (alive >= max) return;
    const ids = (rule.ids ?? []).filter((id) => ENEMIES[id]);
    const pool = ids.length ? ids : biomeById(this.stageDef.biomeId).enemyPool;
    const n = rule.count ?? SUMMON_DEFAULT.count; // limite só decide SE invoca (igual ao jogo antes)
    // nascem um pouco atrás do corpo de quem invocou, um ao lado do outro
    // (x lógico = frente do monstro; o corpo dele ocupa x..x+largura, longe do herói)
    const picks = Array.from({ length: n }, () => this.rng.pick(pool));
    let x = e.x + this.bodyWidth(e) + BALANCE.stages.summonGap;
    const queued = picks.map((typeId) => {
      const at = x;
      x += this.typeWidth(typeId) + 8;
      return { typeId, isBoss: false, isElite: false, summonX: at };
    });
    this.world.spawnQueue.unshift(...queued);
    this.world.spawnTimer = 0;
  }

  private tickEffects(target: { effects: StatusEffect[] }, dt: number, ev: CoreEvent[], label: string): void {
    for (const s of target.effects) {
      s.remaining -= dt;
      if (s.type === 'poison' || s.type === 'bleed' || s.type === 'burn') {
        s.timer += dt;
        if (s.timer >= s.tick) {
          s.timer -= s.tick;
          const dmg = label === 'hero' || !this.hooks?.dotMult ? s.power
            : Math.max(1, Math.round(s.power * this.hooks.dotMult(target as unknown as WorldEnemy, s.type)));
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
    // laboratório com vida infinita: o golpe acontece (evento/VFX), a vida não cai
    if (!(this.inLab() && this.labOpts.infiniteHp)) this.state.hero.hp -= amount;
    this.world.sinceHit = 0;
    ev.push({ type: 'damage.dealt', source: 'enemy', target: 'hero', amount, kind });
    if (this.state.hero.hp > 0) this.hooks?.onHeroDamaged?.(amount, kind, ev);
    if (this.state.hero.hp <= 0) {
      this.state.hero.hp = 0;
      if (!this.inLab()) this.state.meta.deaths += 1;
      this.updateEndlessRecord(); // recorde do infinito salvo em TODA morte
      this.heroStatuses = [];
      ev.push({ type: 'unit.died', target: 'hero', isEnemy: false });
      ev.push({ type: 'hero.died', stage: this.state.progress.stage });
      this.world.phase = 'respawning';
      this.world.phaseTimer = BALANCE.hero.respawnPause;
      ev.push({ type: 'state.dirty' });
      this.hooks?.onHeroDied(ev);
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
    // tickEffects troca a LISTA (filter) do objeto recebido: devolve para o herói,
    // senão os efeitos vencidos nunca saíam (fogo/veneno até o fim da fase)
    const box = { effects: this.heroStatuses };
    this.tickEffects(box, dt, ev, 'hero');
    this.heroStatuses = box.effects;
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

  // ── Modo com ganchos (Roguelike) ──────────────────────────────────────────

  /** Liga o modo: atributos passam a vir de hooks.stats(). */
  setHooks(hooks: CoreHooks): void {
    this.hooks = hooks;
    this.refreshStats();
  }

  /** Começa uma luta do modo. `difficulty` é a fase usada pra força dos inimigos. */
  loadStage(def: StageDef, difficulty: number, hp: number): void {
    this.state.progress.stage = difficulty;
    this.stageDef = def;
    this.refreshStats();
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.state.hero.hp = Math.max(1, Math.min(this.stats.maxHp, Math.round(hp)));
    this.cmdEvents.push({ type: 'stage.started', stage: difficulty });
  }

  /** Inimigo vivo mais perto (alvo das habilidades). */
  hasTarget(kind: CastDef['kind']): boolean {
    if (this.world.phase !== 'fighting' && this.world.phase !== 'walking') return false;
    if (kind === 'heal') return this.state.hero.hp > 0;
    const t = this.nearestEnemy();
    if (!t || this.isHeroStunnedCheck()) return false;
    if (kind === 'aoe') return this.world.enemies.some((e) => Math.abs(e.x - this.world.heroX) <= 90);
    if (kind === 'multi') return Math.abs(t.x - this.world.heroX) <= BALANCE.hero.enemyRangedRange;
    return Math.abs(t.x - this.world.heroX) <= BALANCE.hero.attackRange + 14;
  }

  /** Usa uma habilidade agora (modo manual). Falso se não há alvo ao alcance. */
  castSkill(def: CastDef): boolean {
    if (!this.hasTarget(def.kind)) return false;
    const ev = this.cmdEvents;
    if (def.healPct) {
      const heal = Math.round(this.stats.maxHp * def.healPct);
      this.state.hero.hp = Math.min(this.stats.maxHp, this.state.hero.hp + heal);
      ev.push({ type: 'damage.dealt', source: 'hero', target: 'hero', amount: heal, kind: 'heal' });
    }
    if (def.kind === 'heal') {
      const heal = Math.round(this.stats.maxHp * def.mult);
      this.state.hero.hp = Math.min(this.stats.maxHp, this.state.hero.hp + heal);
      ev.push({ type: 'damage.dealt', source: 'hero', target: 'hero', amount: heal, kind: 'heal' });
      return true;
    }
    const dmg = Math.round(this.stats.damage * def.mult);
    const near = (e: WorldEnemy): number => Math.abs(e.x - this.world.heroX);
    const targets = def.kind === 'aoe'
      ? this.world.enemies.filter((e) => e.hp > 0 && near(e) <= 90)
      : def.kind === 'multi'
        ? this.world.enemies.filter((e) => e.hp > 0).sort((a, b) => near(a) - near(b)).slice(0, def.targets ?? 3)
        : [this.nearestEnemy()!];
    const group = def.kind === 'aoe' || def.kind === 'multi';
    if (group) ev.push({ type: 'combat.started', actor: 'hero', actorId: 'hero.knight', abilityId: def.vfx ?? def.id });
    for (const t of targets) {
      if (group) this.heroAttackSilent(t, dmg, ev, def.crit);
      else this.heroAttack(t, dmg, def.vfx ?? def.id, ev, def.crit);
      if (t.hp <= 0) continue;
      if (def.stun) this.applyStatus(t.effects, { type: 'stun', power: 0, duration: def.stun, remaining: def.stun, tick: 99, timer: 0 }, `enemy:${t.uid}`, ev);
      for (const s of [def.status, def.status2]) {
        if (!s) continue;
        const power = s.type === 'chill' ? s.pct : Math.max(1, Math.round(dmg * s.pct));
        this.applyStatus(t.effects, { type: s.type, power, duration: s.duration, remaining: s.duration, tick: s.tick, timer: 0 }, `enemy:${t.uid}`, ev);
      }
      if (def.stun || def.status || def.status2) this.hooks?.onEnemyStatus?.(t, ev);
    }
    return true;
  }

  /** Modo: põe um status num inimigo (relíquias que aplicam efeito). */
  addEnemyStatus(e: WorldEnemy, type: 'burn' | 'chill' | 'poison' | 'bleed' | 'stun', power: number, duration: number, tick: number, ev: CoreEvent[]): void {
    if (e.hp <= 0) return;
    this.applyStatus(e.effects, { type, power, duration, remaining: duration, tick, timer: 0 }, `enemy:${e.uid}`, ev);
    this.hooks?.onEnemyStatus?.(e, ev);
  }

  /** Modo: golpe extra num outro inimigo vivo (ricochete), sem passar pelos ganchos. */
  splash(from: WorldEnemy, amount: number, ev: CoreEvent[]): void {
    const other = this.world.enemies.filter((e) => e !== from && e.hp > 0)
      .sort((a, b) => Math.abs(a.x - from.x) - Math.abs(b.x - from.x))[0];
    if (other) this.damageEnemy(other, Math.max(1, Math.round(amount)), 'hit', ev);
  }

  /** Modo: espinhos — dano direto no inimigo mais próximo. */
  thorns(amount: number, ev: CoreEvent[]): void {
    const t = this.nearestEnemy();
    if (t && t.hp > 0) this.damageEnemy(t, Math.max(1, Math.round(amount)), 'hit', ev);
  }

  /** Modo: escudo num inimigo (absorve dano antes da vida). */
  shieldEnemy(e: WorldEnemy, amount: number, ev: CoreEvent[]): void {
    this.applyStatus(e.effects, { type: 'shield', power: Math.round(amount), duration: 9999, remaining: 9999, tick: 99, timer: 0 }, `enemy:${e.uid}`, ev);
  }

  /** Modo: dano direto no herói (explosão de elite, habilidade amaldiçoada). */
  hurtHero(amount: number, ev: CoreEvent[]): void {
    this.damageHero(Math.max(1, Math.round(amount)), 'hit', ev);
  }

  /** Modo: cura o inimigo (regeneração de elite). */
  healEnemy(e: WorldEnemy, amount: number): void {
    e.hp = Math.min(e.maxHp, e.hp + amount);
  }

  /** Modo: tira status de um inimigo (reação que consome os efeitos). */
  removeEnemyStatus(e: WorldEnemy, types: readonly string[]): void {
    e.effects = e.effects.filter((s) => !types.includes(s.type));
  }

  /** Modo: explosão de dano em volta de um inimigo (reação). */
  burst(center: WorldEnemy, amount: number, radius: number, ev: CoreEvent[]): void {
    for (const e of this.world.enemies) {
      if (e.hp > 0 && Math.abs(e.x - center.x) <= radius) this.damageEnemy(e, Math.max(1, Math.round(amount)), 'crit', ev);
    }
  }

  /** Golpe sem o evento de animação (a área já mandou um só pra todos). */
  private heroAttackSilent(target: WorldEnemy, damage: number, ev: CoreEvent[], forceCrit = false): void {
    const tmp: CoreEvent[] = [];
    this.heroAttack(target, damage, undefined, tmp, forceCrit);
    for (const e of tmp) if (e.type !== 'combat.started') ev.push(e);
  }

  // ── Stats / comandos ──────────────────────────────────────────────────────

  private recomputeStats(): HeroStats {
    if (this.hooks) { this.stats = this.hooks.stats(); return this.stats; }
    const bonus = equipmentBonus(this.state.equipment);
    if (this.inLab() && this.labOpts?.moveBonus) bonus.moveSpeed = (bonus.moveSpeed ?? 0) + this.labOpts.moveBonus;
    this.stats = computeHeroStats(
      this.state.hero.attributes,
      this.state.hero.level,
      this.state.upgrades,
      bonus,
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
    s.progress = { stage: 1, wave: 0, highestStage: 1, retryFromStart: false, endlessBest: s.progress.endlessBest, bestTimes: s.progress.bestTimes };
    // pertences zerados
    s.upgrades = {};
    s.equipment = emptyEquipment();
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
    // itens ainda na animação do baú reservam espaço
    const reserved = this.state.pendingLoot?.length ?? 0;
    return Math.max(0, this.state.inventory.capacity - this.state.inventory.items.length - reserved);
  }

  private autoSellRarity(rarity: ItemInstance['rarity']): boolean {
    const threshold = this.state.automation.autoSellBelow;
    if (threshold === 'none') return false;
    if (threshold === 'all') return true;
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
   * Cada item ganha um `info` (coleção/pó/comparação) ANTES de equipar — a
   * animação só apresenta o que já foi decidido. deferDust: a UI credita o pó
   * quando o item chega na mochila (claimDust); sem ele, o pó entra na hora.
   */
  openChest(chestId: string, opts: { deferDust?: boolean; deferItems?: boolean } = {}):
    { ok: true; items: ItemInstance[]; info: ChestItemInfo[] } | { ok: false; reason: 'not_found' | 'full' } {
    const idx = this.state.closedChests.findIndex((c) => c.id === chestId);
    if (idx < 0) return { ok: false, reason: 'not_found' };
    const chest = this.state.closedChests[idx];

    // loot derivado de (seed do jogo, id do baú): o MESMO baú solta sempre os
    // mesmos itens, em qualquer sessão — independente do estado do rng global.
    const lootRng = new Rng(`${this.state.seed}|${chest.id}`);
    const items = rollChestLoot(lootRng, chest.kind, chest.stage, chest.force, this.stats.luck);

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
    const seen = new Set(this.state.collection);
    const info = items.map((item) => this.commitChestItem(item, seen));
    if (!opts.deferDust) this.claimDust(info.reduce((s, i) => s + i.po, 0));
    const ev: CoreEvent[] = [];
    if (opts.deferItems) {
      // tela de baús: os itens só entram quando a animação os entrega (claimLoot)
      (this.state.pendingLoot ??= []).push(...items);
    } else {
      for (const item of items) this.placeChestItem(item, ev);
      ev.push({ type: 'loot.arrived', items });
    }
    ev.push({ type: 'chest.opened', chestId: chest.id, kind: chest.kind, items, info });
    ev.push({ type: 'state.dirty' });
    this.refreshStats();
    this.cmdEvents.push(...ev);
    return { ok: true, items, info };
  }

  /** Entrega itens de baú que estavam na animação (todos, se ids omitido). */
  claimLoot(ids?: readonly string[]): void {
    const pending = this.state.pendingLoot ?? [];
    if (!pending.length) return;
    const want = ids ? new Set(ids) : null;
    const items = want ? pending.filter((i) => want.has(i.id)) : pending.slice();
    if (!items.length) return;
    this.state.pendingLoot = want ? pending.filter((i) => !want.has(i.id)) : [];
    const ev: CoreEvent[] = [];
    for (const item of items) this.placeChestItem(item, ev);
    ev.push({ type: 'loot.arrived', items }, { type: 'state.dirty' });
    this.refreshStats();
    this.cmdEvents.push(...ev);
  }

  /** Coloca um item de baú: auto-equipa, auto-vende ou vai pro inventário. */
  private placeChestItem(item: ItemInstance, ev: CoreEvent[]): void {
    {
      const slot = this.autoEquipSlot(item);
      if (!slot && this.autoSellRarity(item.rarity)) {
        const gold = sellValue(item.ilvl, item.rarity);
        this.state.economy.gold += gold;
        ev.push({ type: 'item.sold', item, gold, reason: 'auto' });
        return;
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
  }

  /** Coleção (base|raridade) + comparação com o equipado no mesmo slot. */
  private commitChestItem(item: ItemInstance, seen: Set<string>): ChestItemInfo {
    const key = `${item.base}|${item.rarity}`;
    const novo = !seen.has(key);
    if (novo) { seen.add(key); this.state.collection.push(key); }
    const po = novo ? 0 : DUST_BY_RARITY[RARITY_ORDER.indexOf(item.rarity)];
    const slots = acceptableSlots(item);
    const eq = slots.length ? this.state.equipment[slots.length > 1 ? this.ringSlotFor() : slots[0]] : null;
    const same = !eq || eq.mainStat.stat === item.mainStat.stat;
    const raw = same ? item.mainStat.value - (eq?.mainStat.value ?? 0) : itemPower(item) - itemPower(eq!);
    const delta = Math.round(raw * 100) / 100;
    return { novo, po, stat: same ? item.mainStat.stat : 'power', delta, melhor: delta > 0 };
  }

  /** DEV: baú lendário com trinca garantida (70% Épica, 30% Lendária, ver
   *  LOOT.legendary.debugTrincaEpic). Fase alta: os sets precisam aceitar a raridade. */
  devTrincaChest(): void {
    const force = this.rng.next() < LOOT.legendary.debugTrincaEpic ? 'epic' : 'legendary';
    const stage = Math.max(this.state.progress.stage, LOOT.ilvlCap.fullStage);
    this.state.closedChests.push({ id: `dev_trinca_${this.rng.int(1, 999_999_999)}`, kind: 'legendary', stage, force });
    this.cmdEvents.push({ type: 'chest.dropped', kind: 'legendary', stage });
  }

  /** Capacidade do inventário vem das expansões compradas; valor inflado (teste
   *  de dev, bug) desenhava milhares de células e travava o modal. Nunca fica
   *  abaixo da quantidade de itens que já estão lá. */
  private sanitizeInventory(): void {
    const inv = this.state.inventory, I = LOOT.inventory;
    const cap = I.startCapacity + I.perPurchase * (this.state.upgrades.inventorySlots ?? 0);
    if (inv.capacity > cap) inv.capacity = Math.max(cap, inv.items.length);
  }

  /** Credita o pó adiado (o item chegou na mochila). */
  claimDust(amount: number): void {
    if (amount <= 0) return;
    this.state.economy.dust += amount;
    this.bump('dustEarned', amount);
    this.cmdEvents.push({ type: 'state.dirty' });
  }

  /** Fila de eventos dos comandos do jogador (despejada no próximo tick). */
  private cmdEvents: CoreEvent[] = [];

  /** Equipa um item do inventário. target: slot escolhido (arrastar até o
   *  slot); sem ele, anel prefere slot vazio / o mais fraco. */
  equipItem(itemId: string, target?: Slot): boolean {
    const idx = this.state.inventory.items.findIndex((i) => i.id === itemId);
    if (idx < 0) return false;
    const item = this.state.inventory.items[idx];
    const slots = acceptableSlots(item);
    if (slots.length === 0) return false;
    if (target && !slots.includes(target)) return false;
    const slot: Slot = target ?? (slots.length > 1 ? this.ringSlotFor() : slots[0]);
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
    if (this.state.hero.attributes[attr] >= BALANCE.xp.maxAttribute) return false;
    this.state.hero.statPoints -= 1;
    this.state.hero.attributes[attr] += 1;
    const oldMax = this.stats.maxHp;
    this.refreshStats();
    // vitalidade nova já vem "cheia"
    this.state.hero.hp = Math.min(this.stats.maxHp, this.state.hero.hp + Math.max(0, this.stats.maxHp - oldMax));
    this.cmdEvents.push({ type: 'state.dirty' });
    return true;
  }

  /** true enquanto a UI (palco dos baús, aba visível) faz a abertura
   *  automática com animação; aqui só abre direto em segundo plano/offline. */
  uiChestOpen = false;

  /** Abre 1 baú por segundo quando a automação está ligada (para se o inventário encher). */
  private autoOpenTimer = 0;
  private tickAutoOpen(dt: number): void {
    if (this.uiChestOpen) return;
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
      this.bump('itemsSold', this.state.inventory.items.length - keep.length);
      this.bump('goldEarned', total);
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
    this.bump('goldSpent', cost);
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
    this.recomputeStats();
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.state.hero.hp = this.stats.maxHp;
    this.cmdEvents.push({ type: 'stage.started', stage: VFX_LAB_STAGE }, { type: 'state.dirty' });
    return true;
  }

  /** Largura do corpo de um inimigo em campo, em px de tela. O core não conhece
   *  sprites: a BattleScene troca isto pela largura real da view (usada p/ o
   *  lacaio invocado nascer ATRÁS do corpo de quem invocou). Padrão: tamanho do
   *  EnemyDef × 2 (escala dos sprites), p/ testes/simulação offline. */
  bodyWidth: (e: WorldEnemy) => number = (e) => enemyById(e.typeId).size.w * 2;
  /** idem, de um tipo que ainda não nasceu (espaçar os lacaios entre si) */
  typeWidth: (typeId: string) => number = (typeId) => enemyById(typeId).size.w * 2;

  /** Opções do laboratório (painel dev). Não persistem. */
  labOpts = { infiniteHp: true, heroAttacks: false, enemiesAttack: true, heroWalks: false, moveBonus: 0, summons: false };

  /** Treino: bônus de velocidade de movimento (%) para testar o andar. */
  labSetMoveBonus(pct: number): void {
    this.labOpts.moveBonus = pct;
    this.recomputeStats();
  }

  inLab(): boolean {
    return this.state.progress.stage === VFX_LAB_STAGE;
  }

  /** Lab: enfileira um inimigo (nasce à direita e vem atacar).
   *  role: sem nada = mini-chefe (chefão também marca elite, como antes); com role = do jeito da onda. */
  labSpawn(typeId: string, role?: 'normal' | 'elite' | 'boss'): boolean {
    if (!this.inLab()) return false;
    const def = enemyById(typeId);
    const isBoss = role ? role === 'boss' : !!def.boss;
    this.world.spawnQueue.push({ typeId, isBoss, isElite: role ? role === 'elite' : true });
    return true;
  }

  /** Lab (tela de dev): aplica um efeito no herói (ou o escudo no 1º monstro em
   *  campo) e simula uma esquiva, pra ver e ouvir cada efeito sob demanda. */
  labHeroEffect(kind: ResistKind | 'shield' | 'heroShield' | 'dodge'): boolean {
    if (!this.inLab()) return false;
    const foe = this.world.enemies.find((e) => e.hp > 0);
    if (kind === 'dodge') {
      this.cmdEvents.push({ type: 'damage.dealt', source: foe ? `enemy:${foe.uid}` : 'enemy:0', target: 'hero', amount: 0, kind: 'dodge' });
      return true;
    }
    if (kind === 'heroShield') {
      // só visual na prévia: o escudo é efeito de monstro, o herói não absorve dano com ele
      this.applyStatus(this.heroStatuses, { type: 'shield', power: 0, duration: 4, remaining: 4, tick: 99, timer: 0 }, 'hero', this.cmdEvents);
      return true;
    }
    if (kind === 'shield') {
      if (!foe) return false;
      this.applyStatus(foe.effects, { type: 'shield', power: Math.round(foe.maxHp * 0.1), duration: 4, remaining: 4, tick: 99, timer: 0 }, `enemy:${foe.uid}`, this.cmdEvents);
      return true;
    }
    const dmg = Math.max(1, foe?.damage ?? 10);
    const cfg: Record<ResistKind, [power: number, duration: number, tick: number]> = {
      poison: [dmg * 0.2, 4, 1], bleed: [dmg * 0.15, 3.2, 0.8], burn: [dmg * 0.2, 3, 0.5], chill: [40, 3, 99], stun: [0, 1.5, 99],
    };
    const [power, duration, tick] = cfg[kind];
    this.applyHeroStatus(kind, power, duration, tick, this.cmdEvents);
    return true;
  }

  /** Lab: some com todos os inimigos (sem morte/explosão) — prévia da tela de dev. */
  labClear(): void {
    if (!this.inLab()) return;
    this.world.enemies = [];
    this.world.spawnQueue = [];
  }

  /** Lab: faz nascer já tudo da fila e põe cada um onde pararia pra lutar
   *  (prévia instantânea da tela de dev, sem esperar a caminhada). */
  labSnap(): void {
    if (!this.inLab()) return;
    while (this.world.spawnQueue.length) {
      this.world.spawnTimer = 0;
      this.trySpawn(0, this.cmdEvents);
    }
    const h = BALANCE.hero;
    for (const e of this.world.enemies) e.x = this.world.heroX + (e.ranged ? h.enemyRangedRange * 0.85 : h.attackRange + 8);
  }

  /** Lab: troca o fundo (bioma) do campo de treino. */
  labSetBiome(biomeId: string): void {
    if (this.inLab()) this.stageDef = { ...this.stageDef, biomeId };
  }

  /** Lab: o roster de referência (um de cada golpe). */
  labSpawnRoster(): void {
    for (const id of VFX_LAB_ROSTER) this.labSpawn(id);
  }

  /** Lab: força um golpe especial no 1º chefão em campo (fúria: aplica o buff). */
  labSpecial(kind: BossSpecial): boolean {
    if (!this.inLab()) return false;
    const boss = this.world.enemies.find((e) => e.isBoss && e.hp > 0);
    if (!boss) return false;
    if (kind === 'enrage') {
      this.cmdEvents.push({ type: 'boss.special', uid: boss.uid, name: 'Fúria' });
      this.applyStatus(boss.effects, { type: 'buffDamage', power: Math.round(boss.damage * (specialCfg('enrage').buffPct ?? 0.5) * specialMult(boss.typeId, 'enrage')), duration: 8, remaining: 8, tick: 99, timer: 0 }, `enemy:${boss.uid}`, this.cmdEvents);
      return true;
    }
    this.bossSpecial(boss, kind, this.cmdEvents);
    return true;
  }

  /** Lab: mata todos (com eventos de morte → explosões aparecem). */
  labKillAll(): void {
    if (!this.inLab()) return;
    this.world.spawnQueue = [];
    for (const e of this.world.enemies) if (e.hp > 0) this.killEnemy(e, this.cmdEvents);
    this.world.enemies = [];
  }

  /** Volta à fase em que o laboratório foi aberto. */
  exitDevLab(): boolean {
    if (this.state.progress.stage !== VFX_LAB_STAGE) return false;
    const back = this.devLabPrev || this.state.progress.highestStage;
    this.devLabPrev = 0;
    this.state.progress.stage = back;
    this.stageDef = getStageDef(back);
    this.recomputeStats(); // tira o bônus de teste do treino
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
    this.devLabPrev = 0; // saiu do treino pelo mapa
    this.state.progress.stage = stage;
    this.stageDef = getStageDef(stage);
    this.world = this.buildWorld();
    this.heroStatuses = [];
    this.state.hero.hp = this.stats.maxHp;
    this.cmdEvents.push({ type: 'stage.started', stage }, { type: 'state.dirty' });
    return true;
  }

  setAutoSellBelow(rarity: ItemInstance['rarity'] | 'none' | 'all'): void {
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
    this.state.hero.statPoints = clampStatPoints(this.state.hero.statPoints, this.state.hero.attributes);
    this.sanitizeInventory();
    this.stats = this.recomputeStats();
    this.stageDef = getStageDef(this.state.progress.stage);
    this.world = this.buildWorld();
    // página fechou no meio da animação de um baú: entrega o que ficou pendente
    if (this.state.pendingLoot?.length) this.claimLoot();
    this.heroStatuses = [];
    this.healAccum = 0;
    this.cmdEvents.push({ type: 'stage.started', stage: this.state.progress.stage });
  }
}

// reexporta tipos úteis pra UI
export type { Slot, ItemInstance };