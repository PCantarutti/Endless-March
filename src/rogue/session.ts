// ─────────────────────────────────────────────────────────────────────────────
// Sessão do Roguelike: liga a run (run.ts) ao combate do GameCore pelos ganchos.
// Cuida do que é da luta: energia, Corrente, cooldowns, uso manual das
// habilidades, relíquias/equipamento/reações golpe a golpe; e do fluxo entre
// nós (mapa → luta → saque/escolhas → mapa). A UI (ui.ts) só desenha.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore, CastDef } from '../core/GameCore';
import type { CoreEvent, DamageKind } from '../core/events';
import type { WorldEnemy, StatusEffect, Slot } from '../core/types';
import type { StageDef } from '../data/stages';
import { BIOMES } from '../data/biomes';
import { enemyById } from '../data/enemies';
import { Rng } from '../core/rng';
import { ROGUE } from '../config/rogue';
import { SKILLS, RELICS, REACTIONS, EVENTS, KNIGHT_SHIELD_HEAL, evolutionOf, type RelicWhen, type EventDef, type SkillDef } from './content';
import {
  type RunState, type MapNode, type Pick, type ShopOffer,
  heroStats, addXp, maxHp, levelUpOptions, relicOptions, restOptions, applyPick,
  completeNode, loseNode, reachable, relicValue, nodeById, hasRule,
  skillCost, skillSlots, interest, shopOffers, relicPrice, itemSellPrice, gear, syncHearts, difficultyOf, nextAct,
  addToBag, addGem, bagUsed, equipItem, unequipItem, socketGem, allItems, moveInBag,
  saveRun, loadMeta, saveMeta, dustTotal, gemKinds, priceOf,
} from './run';
import { completeChallenge, markSeen } from './meta';
import { autoCast } from './autoplay';
import { BALANCE } from '../config/balance';
import {
  type RunItem, type RunGem, type SetEffect, type Edition, GEM_KINDS,
  genItem, genGem, rollItemRarity, rollEdition, activeSetEffects, fuseItems, catOf,
} from './items';
import { bossRarities } from './chestPlayer';
import type { PendingChest } from './run';
export type { PendingChest };

export interface RogueUI {
  refresh(): void;
  showMap(): void;
  showPicks(title: string, picks: Pick[], onPick: (p: Pick) => void): void;
  /** descanso como cena (fogueira = picks[0], pergaminhos = o resto): `apply` na escolha, `done` quando a cena sai.
   *  ponytail: opcional — sem ele (testes) o descanso usa as cartas */
  showRest?(picks: Pick[], apply: (p: Pick) => void, done: () => void): void;
  /** replay: toca a entrada de novo mesmo se a loja já estiver na tela (dev) */
  showShop(replay?: boolean): void;
  showEvent(ev: EventDef, onChoose: (i: number) => void): void;
  showLoot(items: RunItem[], gems: RunGem[], onDone: () => void): void;
  /** toca a abertura do baú (animação do idle) e chama onDone no fim */
  playChest(tier: PendingChest['tier'], items: RunItem[], onDone: () => void): void;
  showEvolution(from: SkillDef, to: SkillDef, onDone: () => void): void;
  /** venceu o ato 3: continuar no sem fim ou encerrar */
  showActChoice(onEndless: () => void, onEnd: () => void): void;
  showForge(onDone: () => void): void;
  showEnd(run: RunState, dust: number): void;
  toast(msg: string): void;
}

export const NODE_NAMES: Record<MapNode['kind'], string> = {
  fight: 'Luta', elite: 'Elite', rest: 'Descanso', shop: 'Loja', forge: 'Forja', event: 'Evento',
  sanctuary: 'Santuário', boss: 'Chefão',
};

/** status que uma chance de equipamento aplica (fração do golpe por tick) */
const PROC: Record<'burnChance' | 'chillChance' | 'poisonChance' | 'bleedChance', { type: 'burn' | 'chill' | 'poison' | 'bleed'; pct: number; duration: number; tick: number }> = {
  burnChance: { type: 'burn', pct: 0.15, duration: 3, tick: 0.5 },
  chillChance: { type: 'chill', pct: 30, duration: 3, tick: 99 },
  poisonChance: { type: 'poison', pct: 0.2, duration: 5, tick: 1 },
  bleedChance: { type: 'bleed', pct: 0.25, duration: 3.2, tick: 0.8 },
};

export class RogueSession {
  ui!: RogueUI;
  /** tela por cima (mapa/escolha/fim/equipamento): o combate fica parado */
  paused = true;
  /** pausa tática (Espaço) no meio da luta */
  tactical = false;
  /** dev: usa as habilidades sozinho (autoplay.ts) */
  auto = false;
  node: MapNode | null = null;
  energy: number = ROGUE.energy.start;
  /** Corrente: tamanho, custo do último golpe e tempo desde ele */
  chain = { len: 0, cost: 0, since: 99 };
  cooldowns: Record<string, number> = {};
  /** relíquia → quando disparou por último (Date.now), pra UI piscar */
  relicFlash: Record<string, number> = {};
  /** reações já anunciadas por inimigo (Hemorragia/Colapso aparecem uma vez) */
  private announced = new Set<string>();
  /** quem bateu no herói por último (causa da morte) */
  private lastHitBy = '';
  /** bioma do ato atual */
  get biome(): (typeof BIOMES)[number] {
    return BIOMES.find((b) => b.id === this.run.biomes[this.run.act - 1]) ?? BIOMES[0];
  }
  /** bônus de conjunto ativos (recalculados quando o equipamento muda) */
  private fx: SetEffect[] = [];
  /** habilidade sendo usada agora (os golpes dela passam por heroHit) */
  private casting: SkillDef | null = null;
  /** Martelo Sísmico: o próximo golpe é crítico garantido */
  private nextCrit = false;
  /** modificador de cada elite em campo (uid → modificador) */
  private mods = new Map<number, ('shield' | 'regen' | 'explode')[]>();

  constructor(public core: GameCore, public run: RunState) {
    core.setHooks({
      stats: () => heroStats(this.run),
      onKill: (e) => this.onKill(e),
      onStageCleared: () => this.onCleared(),
      onHeroDied: () => this.onDied(),
      card: () => this.card(),
      enemyMult: (boss, elite) => {
        const m = boss ? ROGUE.enemy.boss : elite ? ROGUE.enemy.elite : ROGUE.enemy.normal;
        // Selo 1: +25% de vida; Selo 8: +25% de dano
        return { hp: m.hp * (this.run.seal >= 1 ? 1.25 : 1), dmg: m.dmg * (this.run.seal >= 8 ? 1.25 : 1) };
      },
      // Selo 4: chefes usam especiais com o dobro da frequência
      specialEvery: () => BALANCE.stages.specialEvery / (this.run.seal >= 4 ? 2 : 1),
      heroHit: (e, amount, kind, abilityId, ev) => this.heroHit(e, amount, kind, abilityId, ev),
      dotMult: (e, type) => this.dotMult(e, type),
      onEnemyStatus: (e, ev) => this.reactions(e, ev),
      onHeroDamaged: (amount, kind, ev) => this.onHeroDamaged(amount, kind, ev),
      onEnemySpawn: (e, ev) => this.onSpawn(e, ev),
      enemyTick: (e, dt) => { if (this.mods.get(e.uid)?.includes('regen')) core.healEnemy(e, e.maxHp * ROGUE.eliteMods.regen * dt); },
    });
    core.state.settings.speed = 1; // habilidades manuais: sem 2x/4x (0,5× é opção)
    core.state.hero.hp = run.hp;
    this.gearChanged();
  }

  /** Troca a run (nova run com as escolhas da tela inicial). */
  setRun(run: RunState): void {
    this.run = run;
    this.node = null;
    this.core.state.hero.hp = run.hp;
    this.gearChanged();
  }

  /** combate congelado (tela por cima ou pausa tática) */
  frozen(): boolean { return this.paused || this.tactical; }

  /** Desafio concluído (1ª vez): avisa o que liberou. */
  private challenge(id: string): void {
    const c = completeChallenge(id);
    if (c) this.ui.toast(`Desafio: ${c.name}! ${c.reward}`);
  }

  /** Compêndio: marca como visto (grava na meta ao fim de cada nó). */
  private seen(key: string): void {
    if (!this.run.seen.includes(key)) this.run.seen.push(key);
  }

  /** Equipamento/relíquias mudaram: bônus de conjunto e atributos. */
  gearChanged(): void {
    this.fx = activeSetEffects(this.run.equipment);
    this.core.refreshStats();
  }

  private hasFx(k: SetEffect['k']): boolean { return this.fx.some((f) => f.k === k); }
  private sumFx(k: 'killEnergy' | 'killHeal' | 'thorns' | 'goldDmg' | 'ricochet' | 'meltMult'): number {
    return this.fx.reduce((n, f) => n + (f.k === k ? f.v : 0), 0);
  }

  // ── Luta ───────────────────────────────────────────────────────────────────

  energyMax(): number { return ROGUE.energy.max + relicValue(this.run, 'energyMax'); }
  chainWindow(): number {
    return Math.max(ROGUE.chain.window, ...this.run.relics.map((id) => RELICS[id]?.chainWindow ?? 0));
  }
  /** Estandarte (contra chefe) e Andarilho 6 peças: a Corrente começa um degrau acima */
  private chainBonus(): number {
    const boss = this.node?.kind === 'boss' && this.run.relics.some((id) => RELICS[id]?.chainBoss);
    return boss || this.hasFx('chainStart') ? 1 : 0;
  }
  chainMult(len = this.chain.len): number {
    const i = Math.min(len + (len > 0 ? this.chainBonus() : 0), ROGUE.chain.mult.length) - 1;
    return ROGUE.chain.mult[i] ?? 1;
  }
  private chainGuarded(): boolean {
    return this.run.relics.some((id) => RELICS[id]?.chainGuard) || this.hasFx('chainGuard');
  }

  /** Avança energia, cooldowns e a janela da Corrente (chamado a cada tick do core). */
  tick(dt: number, events: readonly CoreEvent[]): void {
    for (const e of events) {
      if (e.type === 'combat.started' && e.actor === 'enemy') {
        const who = this.core.world.enemies.find((x) => x.uid === e.actorUid);
        if (who) this.lastHitBy = enemyById(who.typeId).name;
      }
      else if (e.type === 'boss.special') this.lastHitBy = e.name;
      else if (e.type === 'damage.dealt' && e.target === 'hero' && e.kind === 'dot') this.lastHitBy = 'dano contínuo (veneno, fogo, sangramento)';
      else if (e.type === 'damage.dealt' && e.source === 'dot' && e.target.startsWith('enemy:')) {
        const who = this.core.world.enemies.find((x) => `enemy:${x.uid}` === e.target);
        if (who && this.hemorrhage(who)) {
          this.run.stats.hemoDmg += e.amount;
          if (this.run.stats.hemoDmg >= 10000) this.challenge('hemorrhage10k');
        }
      }
    }
    if (this.frozen()) return;
    const phase = this.core.world.phase;
    if (phase !== 'fighting' && phase !== 'walking' && phase !== 'wave_pause') return;
    const regen = ROGUE.energy.regen * (1 + relicValue(this.run, 'energyRegenPct') + (gear(this.run).energyRegenPct ?? 0));
    let gain = regen * dt;
    for (const e of events) if (e.type === 'combat.started' && e.actor === 'hero' && !e.abilityId) gain += ROGUE.energy.perBasicHit;
    this.energy = Math.min(this.energyMax(), this.energy + gain);
    for (const id of Object.keys(this.cooldowns)) this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
    this.chain.since += dt;
    if (this.chain.len && this.chain.since > this.chainWindow()) this.chain.len = 0;
    if (this.auto) autoCast(this);
  }

  /** custo que a habilidade tem agora (Curinga segue a Corrente) */
  private costNow(i: number): number {
    const live = this.chain.len > 0 && this.chain.since <= this.chainWindow() ? this.chain.cost : 0;
    return skillCost(this.run.skills[i], live);
  }

  /** Estado de um espaço da barra (pra UI). */
  slot(i: number): { id: string; name: string; cost: number; wild: boolean; cd: number; cdMax: number; ready: boolean; next: boolean } | null {
    const owned = this.run.skills[i];
    if (!owned) return null;
    const def = SKILLS[owned.id];
    const cost = this.costNow(i);
    const cdMax = this.cooldownOf(owned.id, owned.lvl);
    const cd = this.cooldowns[owned.id] ?? 0;
    return {
      id: def.id, name: def.name, cost, wild: !!def.wild, cd, cdMax,
      ready: cd <= 0 && this.energy >= cost,
      // continua a Corrente (custo exatamente +1)?
      next: this.chain.len > 0 && cost === this.chain.cost + 1,
    };
  }

  private cooldownOf(id: string, lvl: number): number {
    return SKILLS[id].cooldown * Math.max(0.5, 1 - ROGUE.skillLevel.cooldown * (lvl - 1));
  }

  /** Usa a habilidade do espaço i (tecla 1–5 / clique). */
  /** quiet: sem aviso de "sem energia/alvo" (o automático tenta toda hora) */
  cast(i: number, quiet = false): boolean {
    if (this.frozen() || i >= skillSlots(this.run)) return false;
    const owned = this.run.skills[i];
    if (!owned) return false;
    const def = SKILLS[owned.id];
    const cost = this.costNow(i);
    if ((this.cooldowns[def.id] ?? 0) > 0) return false;
    if (this.energy < cost) { if (!quiet) this.ui.toast('Sem energia'); return false; }
    // Corrente: custo exatamente +1 dentro da janela sobe; qualquer outro recomeça
    const continues = this.chain.len > 0 && cost === this.chain.cost + 1 && this.chain.since <= this.chainWindow();
    const len = continues ? this.chain.len + 1 : 1;
    const ed = owned.edition;
    const mult = def.mult * (def.kind === 'heal' ? 1 : 1 + ROGUE.skillLevel.mult * (owned.lvl - 1)) * this.chainMult(len)
      * (ed === 'shiny' ? 1.5 : ed === 'cursed' ? 2 : 1);
    const cast: CastDef = {
      id: def.id, kind: def.kind, mult, targets: def.targets, crit: def.crit, stun: def.stun, status: def.status, vfx: def.vfx,
      // afinidade do Cavaleiro: habilidade de Escudo também cura; Ceifa cura
      healPct: (def.tag === 'Escudo' && def.kind !== 'heal' ? KNIGHT_SHIELD_HEAL : 0) + (def.heal ?? 0) || undefined,
    };
    if (def.tag === 'Escudo' && def.kind === 'heal') cast.mult += KNIGHT_SHIELD_HEAL;
    this.casting = def;
    const ok = this.core.castSkill(cast);
    this.casting = null;
    if (!ok) { if (!quiet) this.ui.toast('Sem alvo ao alcance'); return false; }
    if (def.nextCrit) this.nextCrit = true;
    // Amaldiçoada: o dobro de força, mas fere o herói
    if (ed === 'cursed') this.core.hurtHero(this.core.getStats().maxHp * 0.04, []);
    this.energy -= cost;
    this.cooldowns[def.id] = this.cooldownOf(def.id, owned.lvl);
    this.chain = { len, cost, since: 0 };
    this.run.stats.bestChain = Math.max(this.run.stats.bestChain, len);
    if (len >= 4) this.challenge('chain4');
    if (len >= ROGUE.chain.mult.length - 1 && cost >= 4) {
      const refund = relicValue(this.run, 'chainRefund');
      if (refund) this.energy = Math.min(this.energyMax(), this.energy + refund);
    }
    this.ui.refresh();
    return true;
  }

  /** Golpe forte (≥10% da vida máxima) quebra a Corrente; espinhos devolvem dano. */
  private onHeroDamaged(amount: number, kind: DamageKind, ev: CoreEvent[]): void {
    if (kind === 'dot') return;
    const thorns = this.sumFx('thorns');
    if (thorns) this.core.thorns(amount * thorns, ev);
    if (this.chain.len && amount >= this.core.getStats().maxHp * ROGUE.chainBreakHit && !this.chainGuarded()) {
      this.chain.len = 0;
      this.ui.toast('Corrente quebrada!');
    }
  }

  // ── Sinergias: relíquias, equipamento e reações, golpe a golpe ─────────────

  private has(e: WorldEnemy, type: StatusEffect['type']): boolean {
    return e.effects.some((s) => s.type === type && s.remaining > 0);
  }

  /** efeitos diferentes no inimigo (contam pro Olho do Carrasco e Colapso) */
  statusCount(e: WorldEnemy): number {
    return (['burn', 'chill', 'poison', 'bleed', 'stun'] as const).filter((t) => this.has(e, t)).length;
  }

  private hemorrhage(e: WorldEnemy): boolean {
    const poison = this.has(e, 'poison');
    return poison && (this.has(e, 'bleed') || hasRule(this.run, 'poisonIsBleed'));
  }

  private when(w: RelicWhen | undefined, e: WorldEnemy, abilityId: string | undefined): boolean {
    switch (w ?? 'always') {
      case 'always': return true;
      case 'skill': return !!this.casting || !!abilityId;
      case 'burning': return this.has(e, 'burn');
      case 'poisoned': return this.has(e, 'poison');
      case 'twoStatus': return this.statusCount(e) >= 2;
      case 'chilled': return this.has(e, 'chill');
      case 'lowHp': return e.hp < e.maxHp * 0.3;
      case 'lastHeart': return this.run.hearts === 1;
      case 'boss': return e.isBoss;
    }
  }

  /** Tags diferentes na barra e nas gemas encaixadas (Prisma). */
  tagCount(): number {
    const tags = new Set<string>(this.run.skills.map((s) => SKILLS[s.id].tag));
    for (const it of Object.values(this.run.equipment)) for (const g of it?.gems ?? []) if (g) tags.add(GEM_KINDS[g.kind].tag);
    // Espelhada: a tag dela conta 2×
    return tags.size + this.run.skills.filter((s) => s.edition === 'mirror').length;
  }

  /**
   * Dano final de um golpe: relíquias da esquerda pra direita (soma adiciona,
   * multiplica multiplica o que já somou), bônus de conjunto e reações.
   */
  heroHit(e: WorldEnemy, amount: number, kind: DamageKind, abilityId: string | undefined, ev: CoreEvent[]): number {
    let d = amount;
    const now = Date.now();
    for (const id of this.run.relics) {
      const r = RELICS[id];
      if (!r || r.family === 'regra' || !this.when(r.when, e, abilityId)) continue;
      if (r.family === 'soma') d += (r.add ?? 0) * (r.perTag ? this.tagCount() : r.perElite ? this.run.stats.elites : 1);
      else d *= (r.mult ?? 1) + (r.perFight ?? 0) * this.run.stats.fights;
      this.relicFlash[id] = now;
    }
    for (const f of this.fx) {
      if (f.k !== 'mult') continue;
      const ok = f.when === 'crit' ? kind === 'crit' : f.when === 'eliteBoss' ? e.isBoss || e.isElite
        : f.when === 'raio' ? !!abilityId && SKILLS[abilityId]?.tag === 'Raio'
          : f.when === 'poisoned' ? this.has(e, 'poison') : f.when === 'chilled' ? this.has(e, 'chill')
            : f.when === 'burning' ? this.has(e, 'burn') : e.hp < e.maxHp * 0.3;
      if (ok) d *= f.v;
    }
    const goldDmg = this.sumFx('goldDmg');
    if (goldDmg) d *= 1 + goldDmg * Math.floor(this.run.gold / 10);
    // Martelo Sísmico: o golpe seguinte vira crítico
    if (this.nextCrit && !this.casting?.nextCrit && kind !== 'crit') {
      this.nextCrit = false;
      d *= this.core.getStats().critMult;
      kind = 'crit';
    }
    const R = ROGUE.reaction;
    if (kind === 'crit' && this.has(e, 'stun')) {
      d *= R.crush;
      ev.push({ type: 'reaction', uid: e.uid, name: REACTIONS.crush.name, color: REACTIONS.crush.color });
      this.seen('reaction:crush');
    }
    if (this.statusCount(e) >= 3) d *= R.collapse;
    if (kind === 'crit' && hasRule(this.run, 'critBurn')) {
      this.relicFlash.duel_lighter = now;
      this.core.addEnemyStatus(e, 'burn', Math.max(1, Math.round(d * R.critBurn)), 3, 0.5, ev);
    }
    // chances de status do equipamento (gemas na arma, conjuntos)
    const g = gear(this.run);
    for (const k of Object.keys(PROC) as (keyof typeof PROC)[]) {
      if (!g[k] || Math.random() >= g[k]) continue;
      const p = PROC[k];
      this.core.addEnemyStatus(e, p.type, p.type === 'chill' ? p.pct : Math.max(1, Math.round(d * p.pct)), p.duration, p.tick, ev);
    }
    // Zero Absoluto: golpe em alvo congelado (lento + atordoado) estilhaça em área
    if (this.run.skills.some((s) => SKILLS[s.id].shatter) && this.has(e, 'chill') && this.has(e, 'stun') && this.casting?.id !== 'absolute_zero') {
      ev.push({ type: 'reaction', uid: e.uid, name: 'ESTILHAÇAR', color: 0x8fd3ff });
      this.core.burst(e, d * 0.5, ROGUE.reaction.meltRadius, ev);
    }
    // Ceifa: executa abaixo de 20% da vida
    if (this.casting?.executeBelow && e.hp - d < e.maxHp * this.casting.executeBelow) d = Math.max(d, e.hp);
    // Glacial 4 peças: golpe em alvo lento ricocheteia
    const rico = this.sumFx('ricochet');
    if (rico && this.has(e, 'chill')) this.core.splash(e, d * rico, ev);
    this.run.stats.maxHit = Math.max(this.run.stats.maxHit, Math.round(d));
    return d;
  }

  dotMult(e: WorldEnemy, type: StatusEffect['type']): number {
    let m = 1;
    if ((type === 'poison' || type === 'bleed') && this.hemorrhage(e)) m *= ROGUE.reaction.hemorrhage;
    if (this.statusCount(e) >= 3) m *= ROGUE.reaction.collapse;
    return m;
  }

  /** Um status entrou no inimigo: confere as reações. */
  reactions(e: WorldEnemy, ev: CoreEvent[]): void {
    const R = ROGUE.reaction;
    const say = (r: { name: string; color: number }): void => { ev.push({ type: 'reaction', uid: e.uid, name: r.name, color: r.color }); };
    if (this.has(e, 'burn') && this.has(e, 'chill')) {
      this.core.removeEnemyStatus(e, ['burn', 'chill']);
      say(REACTIONS.melt);
      this.seen('reaction:melt');
      if (++this.run.stats.melts >= 20) this.challenge('melt20');
      this.core.burst(e, this.core.getStats().damage * R.melt * Math.max(1, this.sumFx('meltMult')), R.meltRadius, ev);
      return;
    }
    const once = (key: string, r: { name: string; color: number }): void => {
      const k = `${e.uid}:${key}`;
      if (this.announced.has(k)) return;
      this.announced.add(k);
      say(r);
    };
    if (this.hemorrhage(e)) { once('hemorrhage', REACTIONS.hemorrhage); this.seen('reaction:hemorrhage'); }
    if (this.statusCount(e) >= 3) { once('collapse', REACTIONS.collapse); this.seen('reaction:collapse'); }
  }

  private gainGold(n: number): number {
    // Selo 6: −25% de ouro
    const v = Math.round(n * (1 + (gear(this.run).goldPct ?? 0)) * (this.run.seal >= 6 ? 0.75 : 1));
    this.run.gold += v;
    return v;
  }

  /** Elite nasce com um modificador (escudo, regenera, explode ao morrer). */
  private onSpawn(e: WorldEnemy, ev: CoreEvent[]): void {
    if (!e.isElite || e.isBoss) return;
    // Selo 5: 2 modificadores
    const all = ['shield', 'regen', 'explode'] as const;
    const rng = this.rng('mod');
    const first = rng.pick(all);
    const mods = this.run.seal >= 5 ? [first, rng.pick(all.filter((m) => m !== first))] : [first];
    const label = { shield: ['ESCUDO', 0x8fd3ff], regen: ['REGENERA', 0x63c74d], explode: ['EXPLOSIVO', 0xff5a3d] } as const;
    for (const mod of mods) {
      this.mods.set(e.uid, [...(this.mods.get(e.uid) ?? []), mod]);
      if (mod === 'shield') this.core.shieldEnemy(e, e.maxHp * ROGUE.eliteMods.shield, ev);
      ev.push({ type: 'reaction', uid: e.uid, name: label[mod][0], color: label[mod][1] });
    }
  }

  private onKill(e: WorldEnemy): void {
    if (this.mods.get(e.uid)?.includes('explode')) {
      const M = ROGUE.eliteMods;
      if (Math.abs(e.x - this.core.world.heroX) <= M.explodeRadius) this.core.hurtHero(this.core.getStats().maxHp * M.explode, []);
    }
    this.mods.delete(e.uid);
    this.run.stats.kills += 1;
    const g = ROGUE.gold.kill;
    this.gainGold(e.isBoss ? g.boss : e.isElite ? g.elite : g.normal);
    const ke = this.sumFx('killEnergy');
    if (ke) this.energy = Math.min(this.energyMax(), this.energy + ke);
    const kh = this.sumFx('killHeal');
    if (kh) this.core.state.hero.hp = Math.min(this.core.getStats().maxHp, this.core.state.hero.hp + this.core.getStats().maxHp * kh);
    const x = ROGUE.xpPerKill;
    const per = e.isBoss ? x.boss : e.isElite ? x.elite : x.normal;
    const oldMax = maxHp(this.run);
    const ups = addXp(this.run, Math.round(per * Math.sqrt(this.core.state.progress.stage)));
    if (ups) {
      // vida máxima subiu no meio da luta: a diferença entra na vida atual
      this.core.refreshStats();
      this.core.state.hero.hp += Math.max(0, maxHp(this.run) - oldMax);
      this.ui.toast(`Nível ${this.run.level}!`);
    }
  }

  private card(): { title: string; sub: string } {
    const n = this.node;
    const act = this.run.act > 3 ? `Sem fim ${this.run.act - 3}` : `Ato ${this.run.act}`;
    return { title: this.biome.name, sub: n ? `${act} · ${n.kind === 'boss' ? 'CHEFÃO' : `Andar ${n.layer + 1} · ${NODE_NAMES[n.kind]}`}` : act };
  }

  // ── Equipamento (painel; parado fora da luta ou com a luta pausada) ────────

  private rng(tag: string): Rng {
    this.run.rolls += 1;
    return new Rng(`rogue-${tag}-${this.run.seed}-${this.run.rolls}`);
  }

  equip(uid: string): void { equipItem(this.run, uid); this.afterGear(); }
  unequip(slot: Slot): void {
    if (!unequipItem(this.run, slot)) this.ui.toast('Bolsa cheia');
    this.afterGear();
  }
  discardItem(uid: string): void {
    const it = this.run.bag.find((x) => x.uid === uid);
    if (it?.locked) { this.ui.toast('Item travado (Alt+clique destrava)'); return; }
    this.run.bag = this.run.bag.filter((x) => x.uid !== uid);
    this.run.gemBag = this.run.gemBag.filter((x) => x.uid !== uid); // gema também pode ser descartada
    this.afterGear();
  }
  socket(gemUid: string, itemUid: string): void {
    if (!socketGem(this.run, gemUid, itemUid)) this.ui.toast('Esse item não tem encaixe livre');
    this.afterGear();
  }
  private afterGear(): void {
    // na luta a vida atual é a do core; fora dela, a da run
    if (!this.paused) this.run.hp = this.core.state.hero.hp;
    this.gearChanged();
    this.core.state.hero.hp = Math.min(this.run.hp, this.core.getStats().maxHp);
    if (this.paused) this.core.state.hero.hp = this.run.hp;
    saveRun(this.run);
    this.ui.refresh();
  }

  // ── Fluxo entre nós ────────────────────────────────────────────────────────

  /** Jogador escolheu um nó no mapa. */
  choose(id: string): void {
    const node = reachable(this.run).find((n) => n.id === id);
    if (!node) return;
    this.node = node;
    switch (node.kind) {
      case 'rest':
        if (this.ui.showRest) this.ui.showRest(restOptions(this.run), (p) => applyPick(this.run, p), () => this.leaveNode(node));
        else this.ui.showPicks('Descanso', restOptions(this.run), (p) => { applyPick(this.run, p); this.leaveNode(node); });
        return;
      case 'shop':
        // opção de início "Troca grátis": a 1ª troca de cada loja não custa
        this.shop = { offers: shopOffers(this.run, this.biome.id), reroll: ROGUE.shop.rerollBase, potion: false, free: this.run.opts.includes('opt_reroll') ? 1 : 0 };
        this.ui.showShop();
        return;
      case 'forge':
        this.ui.showForge(() => this.leaveNode(node));
        return;
      case 'sanctuary':
        this.sanctuary(node);
        return;
      case 'event': {
        const pool = EVENTS.filter((e) => !(e.id === 'altar' && this.run.hearts <= 1));
        const ev = pool[this.rng('event').int(0, pool.length - 1)];
        this.ui.showEvent(ev, (i) => this.resolveEvent(ev, i, node));
        return;
      }
      default: this.startFight(node);
    }
  }

  /** Nó sem luta resolvido: marca, salva e segue (escolhas pendentes, mapa). */
  private leaveNode(node: MapNode): void {
    completeNode(this.run, node, this.run.hp);
    saveRun(this.run);
    this.afterNode();
  }

  // ── Forja ──────────────────────────────────────────────────────────────────

  /** Forja: melhora um item (+25% em tudo, até +3). */
  forgeUpgrade(uid: string): boolean {
    const it = allItems(this.run).find((x) => x.uid === uid);
    if (!it || it.plus >= ROGUE.items.plusMax) return false;
    it.plus += 1;
    this.afterGear();
    return true;
  }

  /** Forja: abre um encaixe de gema novo num item (até 2). */
  forgeSocket(uid: string): boolean {
    const it = allItems(this.run).find((x) => x.uid === uid);
    if (!it || it.gems.length >= 2) return false;
    it.gems.push(null);
    this.afterGear();
    return true;
  }

  /** Forja: funde 2 itens iguais (mesma base e raridade) num da raridade seguinte. */
  forgeFuse(a: string, b: string): boolean {
    const A = this.run.bag.find((x) => x.uid === a), B = this.run.bag.find((x) => x.uid === b);
    if (!A || !B || A === B) return false;
    const it = fuseItems(this.rng('fuse'), A, B);
    if (!it) return false;
    this.run.bag = this.run.bag.filter((x) => x !== A && x !== B);
    this.run.bag.push(it);
    this.afterGear();
    return true;
  }

  /** Pares que dá pra fundir (na bolsa). */
  fusePairs(): [RunItem, RunItem][] {
    const out: [RunItem, RunItem][] = [];
    const bag = this.run.bag;
    for (let i = 0; i < bag.length; i++) for (let j = i + 1; j < bag.length; j++) {
      if (bag[i].base === bag[j].base && bag[i].rarity === bag[j].rarity && bag[i].rarity !== 'legendary') out.push([bag[i], bag[j]]);
    }
    return out;
  }

  // ── Santuário ──────────────────────────────────────────────────────────────

  private sanctuary(node: MapNode): void {
    const price = priceOf(this.run, ROGUE.sanctuaryHeartPrice);
    const canBuy = this.run.hearts < this.run.maxHearts;
    const ev: EventDef = {
      id: 'sanctuary', title: 'Santuário',
      text: 'Velas acesas em volta de uma estátua sem rosto. Aqui se troca ouro por vida, e vida por poder.',
      options: [
        { label: `Pagar ${price} de ouro`, desc: canBuy ? '+1 ❤ (até o máximo).' : 'Seus corações já estão cheios.', effect: 'buyHeart', cost: price, off: !canBuy },
        { label: 'Oferecer um coração', desc: this.run.hearts > 1 ? '−1 ❤. Escolha 1 de 3 amuletos raros ou lendários.' : 'Você só tem um coração.', effect: 'offerHeart', off: this.run.hearts <= 1 },
        { label: 'Seguir', desc: 'Nada acontece.', effect: 'none' },
      ],
    };
    this.ui.showEvent(ev, (i) => this.resolveEvent(ev, i, node));
  }

  // ── Loja ───────────────────────────────────────────────────────────────────

  shop: { offers: ShopOffer[]; reroll: number; potion: boolean; free?: number } | null = null;

  buy(i: number): void {
    const o = this.shop?.offers[i];
    if (!o || o.sold || this.run.gold < o.price) return;
    if (o.pick?.kind === 'relic' && this.run.relics.length >= ROGUE.relicSlots) { this.ui.toast('Espaços de amuleto cheios: venda um'); return; }
    if ((o.item || o.gem) && bagUsed(this.run) >= ROGUE.items.bagSize) { this.ui.toast('Bolsa cheia'); return; }
    this.run.gold -= o.price;
    o.sold = true;
    if (o.pick) applyPick(this.run, o.pick);
    if (o.item) addToBag(this.run, o.item);
    if (o.gem) { addGem(this.run, o.gem); this.seen(`gem:${o.gem.kind}`); }
    this.afterGear();
    this.ui.showShop();
  }

  /** Vende um item da bolsa ao vendedor (arrastar até ele). */
  sellItem(uid: string): number {
    const worn = (Object.entries(this.run.equipment) as [Slot, RunItem | undefined][]).find(([, x]) => x?.uid === uid);
    const it = worn?.[1] ?? this.run.bag.find((x) => x.uid === uid);
    if (!it) return 0;
    if (it.locked) { this.ui.toast('Item travado (Alt+clique destrava)'); return 0; }
    const gold = itemSellPrice(it);
    if (worn) delete this.run.equipment[worn[0]]; else this.run.bag = this.run.bag.filter((x) => x !== it);
    this.run.gold += gold;
    this.afterGear();
    return gold;
  }

  /** Vende uma gema solta ao vendedor. */
  sellGem(uid: string): number {
    if (!this.run.gemBag.some((x) => x.uid === uid)) return 0;
    this.run.gemBag = this.run.gemBag.filter((x) => x.uid !== uid);
    const gold = Math.max(1, Math.floor(ROGUE.shop.gem * ROGUE.items.sellFrac));
    this.run.gold += gold;
    this.afterGear();
    return gold;
  }

  /** Alt+clique: trava/destrava (não vende nem descarta). */
  toggleLock(uid: string): void {
    const it = allItems(this.run).find((x) => x.uid === uid);
    if (it) { it.locked = !it.locked; saveRun(this.run); }
  }

  /** Arrastar na bolsa: põe o item/gema na célula (ocupada: troca). */
  moveBag(uid: string, cell: number): void {
    moveInBag(this.run, uid, cell);
    saveRun(this.run);
  }

  /** Tira o item vestido direto pra uma célula da bolsa. */
  unequipTo(slot: Slot, cell: number): void {
    const uid = this.run.equipment[slot]?.uid;
    if (!uid || !unequipItem(this.run, slot)) { this.ui.toast('Bolsa cheia'); return; }
    moveInBag(this.run, uid, cell);
    this.afterGear();
  }

  /** Arrastar na bolsa: troca a posição de dois itens. */
  swapBag(a: string, b: string): void {
    const bag = this.run.bag, i = bag.findIndex((x) => x.uid === a), j = bag.findIndex((x) => x.uid === b);
    if (i < 0 || j < 0) return;
    [bag[i], bag[j]] = [bag[j], bag[i]];
    saveRun(this.run);
  }

  /** Vende uma relíquia por metade do preço. */
  sellRelic(id: string): void {
    const i = this.run.relics.indexOf(id);
    if (i < 0) return;
    this.run.relics.splice(i, 1);
    this.run.gold += Math.floor(relicPrice(id) / 2);
    syncHearts(this.run);
    this.afterGear();
    if (this.shop) this.ui.showShop();
  }

  buyPotion(): void {
    if (!this.shop || this.shop.potion || this.run.gold < this.potionPrice()) return;
    this.run.gold -= this.potionPrice();
    this.shop.potion = true;
    this.run.hp = Math.min(maxHp(this.run), this.run.hp + Math.round(maxHp(this.run) * ROGUE.shop.potionHeal));
    this.ui.showShop();
  }

  /** preço da próxima troca de ofertas (0 se a troca grátis ainda vale) */
  rerollPrice(): number {
    return this.shop?.free ? 0 : priceOf(this.run, this.shop?.reroll ?? 0);
  }

  potionPrice(): number { return priceOf(this.run, ROGUE.shop.potion); }

  reroll(): void {
    if (!this.shop || this.run.gold < this.rerollPrice()) return;
    this.run.gold -= this.rerollPrice();
    if (this.shop.free) this.shop.free -= 1; else this.shop.reroll += 1;
    this.shop.offers = shopOffers(this.run, this.biome.id);
    this.ui.showShop();
  }

  leaveShop(): void {
    this.shop = null;
    if (this.devShopFrom) {
      // loja de dev: volta pra onde estava (luta continua; fora dela, mapa/escolhas)
      const from = this.devShopFrom;
      this.devShopFrom = null;
      if (from === 'fight') { this.paused = false; this.ui.refresh(); } else this.afterNode();
      return;
    }
    this.leaveNode(this.node!);
  }

  /** DEV: abre uma loja agora (com +60 de ouro), sem gastar um nó do mapa. */
  private devShopFrom: 'fight' | 'map' | null = null;
  devShop(): void {
    if (this.shop) {
      // já aberta: ofertas novas e a entrada de novo (pra ver a animação)
      this.shop.offers = shopOffers(this.run, this.biome.id);
      this.ui.showShop(true);
      return;
    }
    this.devShopFrom = this.paused ? 'map' : 'fight';
    this.paused = true;
    this.run.gold += 60;
    this.shop = { offers: shopOffers(this.run, this.biome.id), reroll: ROGUE.shop.rerollBase, potion: false, free: this.run.opts.includes('opt_reroll') ? 1 : 0 };
    this.ui.showShop();
  }

  // ── Eventos ────────────────────────────────────────────────────────────────

  private resolveEvent(ev: EventDef, i: number, node: MapNode): void {
    const opt = ev.options[i];
    const done = (): void => this.leaveNode(node);
    if (opt.cost) {
      if (this.run.gold < opt.cost) { this.ui.toast('Ouro insuficiente'); this.ui.showEvent(ev, (j) => this.resolveEvent(ev, j, node)); return; }
      this.run.gold -= opt.cost;
    }
    const luck = this.rng('luck').next();
    const max = maxHp(this.run);
    switch (opt.effect) {
      case 'potion':
        if (luck < 0.5) {
          this.run.bonus.hp += 0.2;
          this.run.hp += maxHp(this.run) - max; // o ganho entra na vida atual
          this.ui.toast('+20% de vida máxima!');
        } else { this.run.hp = Math.max(1, this.run.hp - Math.round(max * 0.3)); this.ui.toast('Argh! −30% de vida'); }
        break;
      case 'altar':
        this.run.hearts -= 1;
        this.run.pendingRelic = 'elite';
        break;
      case 'merchant': {
        this.gemChoice = Array.from({ length: 3 }, () => genGem(this.rng('gem'), undefined, gemKinds(this.run)));
        this.ui.showPicks('Gema à escolha', this.gemChoice.map((g) => ({ kind: 'gemPick' as const, uid: g.uid })), (p) => {
          const g = p.kind === 'gemPick' ? this.gemChoice.find((x) => x.uid === p.uid) : undefined;
          if (g && !addGem(this.run, g)) { this.gemChoice = []; this.bagFull([g], done); return; }
          this.gemChoice = [];
          done();
        });
        return;
      }
      case 'chest':
        if (luck < 0.6) { this.gainGold(25); this.ui.toast('+25 de ouro'); } else { this.run.hp = Math.max(1, this.run.hp - Math.round(max * 0.2)); this.ui.toast('Armadilha! −20% de vida'); }
        break;
      case 'spring': this.run.hp = Math.min(max, this.run.hp + Math.round(max * 0.4)); break;
      case 'canteen': this.gainGold(12); break;
      case 'trainer': {
        const ups: Pick[] = this.run.skills.filter((s) => s.lvl < ROGUE.skillLevel.max).map((s) => ({ kind: 'upgrade', id: s.id }));
        if (ups.length) { this.ui.showPicks('Velho mestre', ups, (p) => { applyPick(this.run, p); done(); }); return; }
        this.run.gold += opt.cost ?? 0;
        break;
      }
      case 'buyHeart': this.run.hearts = Math.min(this.run.maxHearts, this.run.hearts + 1); break;
      case 'offerHeart': this.run.hearts -= 1; this.run.pendingRelic = 'sanctuary'; break;
      default: break;
    }
    done();
  }

  // ── Lutas ──────────────────────────────────────────────────────────────────

  private startFight(node: MapNode): void {
    this.node = node;
    this.energy = ROGUE.energy.start;
    this.chain = { len: 0, cost: 0, since: 99 };
    this.cooldowns = {};
    this.announced.clear();
    this.tactical = false;
    this.nextCrit = false;
    this.mods.clear();
    const diff = difficultyOf(this.run, node);
    this.gearChanged();
    this.core.loadStage(this.stageFor(node, diff), diff, this.run.hp);
    saveRun(this.run);
    this.paused = false;
    this.ui.refresh();
  }

  private stageFor(node: MapNode, diff: number): StageDef {
    const rng = new Rng(`rogue-stage-${this.run.seed}-${node.id}`);
    const pool = this.biome.enemyPool;
    const w = ROGUE.waves;
    const waves: StageDef['waves'] = [];
    const count = node.kind === 'boss' ? 1 : node.kind === 'elite' ? w.elite : w.normal;
    for (let i = 0; i < count; i++) {
      waves.push({ enemies: Array.from({ length: w.perWave + Math.floor(node.layer / 3) }, () => ({ typeId: rng.pick(pool) })) });
    }
    if (node.kind === 'boss') waves.push({ enemies: [{ typeId: this.biome.bossId, isBoss: true }] });
    if (node.kind === 'elite') waves[waves.length - 1].enemies.push({ typeId: rng.pick(pool), elite: true });
    return { stage: diff, biomeId: this.biome.id, local: node.layer + 1, waves, isBoss: node.kind === 'boss', isElite: node.kind === 'elite' };
  }

  /** Evolução pronta: habilidade no nível máximo + a relíquia dela. */
  private evolutionReady(): { from: string; to: string } | undefined {
    for (const sk of this.run.skills) {
      const evo = evolutionOf(sk.id);
      if (evo && sk.lvl >= ROGUE.skillLevel.max && evo.evolveRelic && this.run.relics.includes(evo.evolveRelic)) return { from: sk.id, to: evo.id };
    }
    return undefined;
  }

  private newItem(rng: Rng, weights: Record<string, number>, editionChance: number): RunItem {
    const it = genItem(rng, this.biome.id, rollItemRarity(rng, weights as never));
    const ed = rollEdition(rng, editionChance);
    if (ed) it.edition = ed;
    return it;
  }

  /** Baús de uma vitória: luta às vezes comum; elite raro (escolha mista); chefe lendário (ou evolução). */
  private rollChests(node: MapNode): void {
    const I = ROGUE.items, E = ROGUE.editionChance.item;
    const rng = this.rng('chest');
    if (node.kind === 'fight') {
      if (rng.next() < ROGUE.chests.fightChance) this.run.pendingChests.push({ tier: 'common', items: [this.newItem(rng, I.weights.fight, E.fight)] });
      if (rng.next() < I.gemChance.fight) this.run.pendingGems.push(genGem(rng, undefined, gemKinds(this.run)));
      return;
    }
    if (node.kind === 'elite') {
      const evolve = this.evolutionReady();
      const relic = relicOptions(this.run, 'elite')[0];
      this.run.pendingChests.push({
        tier: 'rare', items: [this.newItem(rng, I.weights.elite, E.elite)], evolve,
        relic: relic?.kind === 'relic' ? relic.id : undefined, gem: genGem(rng, undefined, gemKinds(this.run)),
      });
      return;
    }
    if (node.kind === 'boss') {
      const evolve = this.evolutionReady();
      const trinca = rng.next() < ROGUE.chests.bossTrinca;
      const items = bossRarities(() => rng.next(), I.weights.boss, trinca).map((r) => {
        const it = genItem(rng, this.biome.id, r);
        const ed = rollEdition(rng, E.boss);
        if (ed) it.edition = ed;
        return it;
      });
      this.run.pendingChests.push({ tier: 'legendary', items, trinca, evolve });
    }
  }

  /** itens da escolha do baú aberto (pra UI achar pelo uid) */
  chestChoice: RunItem[] = [];

  /** Abre o próximo baú da fila: animação, depois evolução ou escolha. */
  private openChest(c: PendingChest, then: () => void): void {
    const worn = (it: RunItem): RunItem | undefined => this.run.equipment[it.slot];
    this.ui.playChest(c.tier, c.items, () => {
      if (c.evolve) {
        const owned = this.run.skills.find((s) => s.id === c.evolve!.from);
        if (owned) {
          owned.id = c.evolve.to;
          this.seen(`evo:${c.evolve.to}`);
          this.challenge('evolve');
          this.ui.showEvolution(SKILLS[c.evolve.from], SKILLS[c.evolve.to], () => { saveRun(this.run); then(); });
          return;
        }
      }
      if (c.tier === 'common') {
        const it = c.items[0];
        if (addToBag(this.run, it)) { saveRun(this.run); then(); }
        else this.bagFull([it], then);
        return;
      }
      // escolha: rara = item + relíquia + gema; lendária = os itens (trinca: o escolhido ganha edição)
      this.chestChoice = c.items;
      const picks: Pick[] = c.items.map((it) => ({ kind: 'chestItem' as const, uid: it.uid }));
      if (c.relic) picks.push({ kind: 'relic', id: c.relic });
      if (c.gem) { this.gemChoice = [c.gem]; picks.push({ kind: 'gemPick', uid: c.gem.uid }); }
      const title = c.trinca ? 'TRINCA! Escolha 1 (ganha edição rara)' : c.tier === 'legendary' ? 'Baú do chefe: escolha 1' : 'Baú raro: escolha 1';
      this.ui.showPicks(title, picks, (p) => {
        if (p.kind === 'chestItem') {
          const it = c.items.find((x) => x.uid === p.uid)!;
          if (c.trinca && !it.edition) it.edition = this.rng('ed').pick(['shiny', 'cursed', 'mirror'] as Edition[]);
          this.chestChoice = [];
          if (!addToBag(this.run, it)) { this.bagFull([it], then); return; }
        } else if (p.kind === 'relic') {
          if (this.run.relics.length >= ROGUE.relicSlots) { this.run.pendingRelicId = p.id; }
          else applyPick(this.run, p);
        } else if (p.kind === 'gemPick' && c.gem) {
          this.seen(`gem:${c.gem.kind}`);
          if (!addGem(this.run, c.gem)) { this.chestChoice = []; this.gemChoice = []; this.bagFull([c.gem], then); return; }
        }
        this.chestChoice = [];
        this.gemChoice = [];
        this.afterGear();
        then();
      });
    });
  }

  private onCleared(): void {
    this.paused = true;
    const node = this.node!;
    if (node.kind !== 'boss') {
      const earned = this.gainGold((node.kind === 'elite' ? ROGUE.gold.win.elite : ROGUE.gold.win.fight) + interest(this.run));
      this.ui.toast(`+${earned} de ouro (juros ${interest(this.run)})`);
    }
    this.rollChests(node);
    const hearts = this.run.hearts;
    // Selo 7: vencer não cura
    completeNode(this.run, node, this.core.state.hero.hp + (this.run.seal >= 7 ? 0 : this.core.getStats().maxHp * ROGUE.healAfterWin));
    if (node.kind === 'boss' && this.run.act === 1) this.challenge('act1');
    if (node.kind === 'boss' && this.run.act === 3) this.challenge('win');
    if (node.kind === 'boss' && this.run.hearts > hearts) this.ui.toast('Chefe vencido sem perder coração: +1 ❤');
    if (node.kind === 'boss') this.run.actDone = true;
    saveRun(this.run);
    setTimeout(() => this.afterNode(), 1200);
  }

  private onDied(): void {
    this.paused = true;
    const node = this.node!;
    this.run.deathCause = this.lastHitBy || undefined;
    const res = loseNode(this.run, node);
    setTimeout(() => {
      if (res === 'dead') { this.finish(); return; }
      saveRun(this.run);
      if (res === 'retry') {
        this.ui.toast('−1 ❤ · o chefe só se vence de frente');
        this.startFight(node);
        return;
      }
      this.ui.toast('−1 ❤ · seguindo com pouca vida');
      this.afterNode();
    }, 1800);
  }

  /** Depois de um nó: saque, recompensas pendentes (relíquia, níveis) e o mapa. */
  afterNode(): void {
    this.paused = true;
    this.tactical = false;
    const chest = this.run.pendingChests.shift();
    if (chest) { saveRun(this.run); this.openChest(chest, () => this.afterNode()); return; }
    // relíquia do baú com espaços cheios: escolher qual vender
    if (this.run.pendingRelicId) {
      const id = this.run.pendingRelicId;
      this.run.pendingRelicId = undefined;
      const swap: Pick[] = [...this.run.relics.map((r) => ({ kind: 'discard' as const, id: r, take: id })), { kind: 'keep' }];
      this.ui.showPicks(`Trocar por ${RELICS[id].name}?`, swap, (q) => {
        if (q.kind === 'discard') this.run.gold += Math.floor(relicPrice(q.id) / 2);
        applyPick(this.run, q);
        this.afterGear();
        this.afterNode();
      });
      return;
    }
    if (this.run.pendingItems.length || this.run.pendingGems.length) {
      const items = this.run.pendingItems.splice(0), gems = this.run.pendingGems.splice(0);
      const over: (RunItem | RunGem)[] = [];
      for (const g of gems) { this.seen(`gem:${g.kind}`); if (!addGem(this.run, g)) over.push(g); }
      for (const it of items) if (!addToBag(this.run, it)) over.push(it);
      saveRun(this.run);
      this.ui.showLoot(items, gems, () => {
        if (over.length) this.bagFull(over, () => this.afterNode());
        else this.afterNode();
      });
      return;
    }
    if (this.run.pendingRelic) {
      const from = this.run.pendingRelic;
      this.run.pendingRelic = false;
      this.ui.showPicks('Amuleto', relicOptions(this.run, from), (p) => {
        // espaços cheios: escolher qual vender (metade do preço) ou ficar com as atuais
        if (p.kind === 'relic' && this.run.relics.length >= ROGUE.relicSlots) {
          const swap: Pick[] = [...this.run.relics.map((id) => ({ kind: 'discard' as const, id, take: p.id })), { kind: 'keep' }];
          this.ui.showPicks(`Trocar por ${RELICS[p.id].name}?`, swap, (q) => {
            if (q.kind === 'discard') this.run.gold += Math.floor(relicPrice(q.id) / 2);
            applyPick(this.run, q);
            this.afterGear();
            this.afterNode();
          });
          return;
        }
        applyPick(this.run, p);
        this.afterGear();
        this.afterNode();
      });
      return;
    }
    if (this.run.pendingLevels > 0) {
      this.run.pendingLevels -= 1;
      this.ui.showPicks(`Nível ${this.run.level - this.run.pendingLevels}`, levelUpOptions(this.run), (p) => {
        applyPick(this.run, p);
        this.afterGear();
        this.afterNode();
      });
      return;
    }
    // fim do ato: próximo ato, ou (ato 3) vitória com a opção de continuar sem fim
    if (this.run.actDone) {
      this.run.actDone = false;
      if (this.run.act === 3 && !this.run.endless) {
        saveRun(this.run);
        this.ui.showActChoice(() => { this.run.endless = true; this.advanceAct(); }, () => { this.run.over = 'won'; this.finish(); });
        return;
      }
      this.advanceAct();
      return;
    }
    markSeen(this.run.seen);
    this.gearChanged();
    this.ui.refresh();
    this.ui.showMap();
  }

  private advanceAct(): void {
    nextAct(this.run);
    if (this.run.act >= 5) this.challenge('endless2');
    this.node = null;
    saveRun(this.run);
    this.ui.toast(this.run.act > 3 ? `Sem fim ${this.run.act - 3}: tudo mais forte` : `Ato ${this.run.act}: ${this.biome.name}`);
    this.afterNode();
  }

  /** Bolsa cheia: escolher o que fica (um por vez). */
  private bagFull(over: (RunItem | RunGem)[], then: () => void): void {
    const it = over.shift();
    if (!it) { then(); return; }
    const isGem = (x: RunItem | RunGem): x is RunGem => 'rolls' in x;
    const all = [...this.run.bag, ...this.run.gemBag, it];
    const picks: Pick[] = all.filter((x) => isGem(x) || !x.locked).map((x) => ({ kind: 'dropItem' as const, uid: x.uid }));
    this.pendingDrop = all.filter((x): x is RunItem => !isGem(x));
    this.pendingGemDrop = all.filter(isGem);
    this.ui.showPicks('Bolsa cheia: descartar qual?', picks, (p) => {
      if (p.kind === 'dropItem') {
        this.run.bag = this.run.bag.filter((x) => x.uid !== p.uid);
        this.run.gemBag = this.run.gemBag.filter((x) => x.uid !== p.uid);
        if (p.uid !== it.uid) { if (isGem(it)) this.run.gemBag.push(it); else this.run.bag.push(it); }
      }
      this.pendingDrop = [];
      this.pendingGemDrop = [];
      saveRun(this.run);
      this.bagFull(over, then);
    });
  }

  /** gemas que a tela de "bolsa cheia" está mostrando */
  pendingGemDrop: RunGem[] = [];

  /** Gema por uid (bolsa, escolha do mercador/baú, bolsa cheia). */
  findGem(uid: string): RunGem | undefined {
    return this.run.gemBag.find((x) => x.uid === uid) ?? this.gemChoice.find((x) => x.uid === uid) ?? this.pendingGemDrop.find((x) => x.uid === uid);
  }

  /** itens que a tela de "bolsa cheia" está mostrando (pra UI achar pelo uid) */
  pendingDrop: RunItem[] = [];
  /** gemas da escolha do Mercador */
  gemChoice: RunGem[] = [];

  /** Item por uid (vestido, na bolsa ou na escolha de descarte). */
  findItem(uid: string): RunItem | undefined {
    return allItems(this.run).find((x) => x.uid === uid) ?? this.pendingDrop.find((x) => x.uid === uid) ?? this.chestChoice.find((x) => x.uid === uid);
  }

  private finish(): void {
    this.paused = true;
    const dust = dustTotal(this.run);
    const meta = loadMeta();
    // vencer com o selo N libera o N+1
    if (this.run.wonAct3) meta.maxSeal = Math.min(8, Math.max(meta.maxSeal, this.run.seal + 1));
    for (const k of this.run.seen) if (!meta.seen.includes(k)) meta.seen.push(k);
    meta.dust += dust;
    meta.runs += 1;
    if (this.run.over === 'won') meta.wins += 1;
    const layer = (this.run.act - 1) * (ROGUE.map.layers + 1) + (this.run.at ? (nodeById(this.run, this.run.at)?.layer ?? 0) + 1 : 0);
    meta.bestLayer = Math.max(meta.bestLayer, layer);
    if (this.run.act > 3) meta.bestEndlessAct = Math.max(meta.bestEndlessAct, this.run.act - 3);
    if (this.run.wonAct3 && this.run.over !== 'won') this.run.over = 'won'; // venceu o ato 3 e caiu no sem fim: ainda é vitória
    saveMeta(meta);
    saveRun(null);
    setTimeout(() => this.ui.showEnd(this.run, dust), 300);
  }
}

export { catOf };
