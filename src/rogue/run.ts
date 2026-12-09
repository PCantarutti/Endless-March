// ─────────────────────────────────────────────────────────────────────────────
// Estado e regras de uma run do Roguelike (puro: sem DOM, sem Phaser).
// A luta em si roda no GameCore (ganchos em session.ts); aqui fica o que é
// da run: mapa, corações, vida entre lutas, nível, habilidades, relíquias,
// escolhas pendentes e o pó do fim.
// ─────────────────────────────────────────────────────────────────────────────

import { Rng } from '../core/rng';
import type { HeroStats, ResistKind, Slot } from '../core/types';
import { ROGUE } from '../config/rogue';
import { SKILLS, RELICS, KNIGHT_START } from './content';
import { type RunItem, type RunGem, type RogueStat, type Edition, GEM_KINDS, itemStats, activeSetEffects, genItem, genGem, rollItemRarity, rollEdition } from './items';
import { BIOMES } from '../data/biomes';

export type NodeKind = 'fight' | 'elite' | 'rest' | 'shop' | 'forge' | 'event' | 'sanctuary' | 'boss';

export interface MapNode {
  id: string;
  layer: number;
  /** posição horizontal na camada (0..1), só para desenhar */
  x: number;
  kind: NodeKind;
  next: string[];
}

export interface OwnedSkill { id: string; lvl: number; edition?: Edition }

/** Uma opção de escolha (subir de nível, relíquia, descanso). */
export type Pick =
  | { kind: 'skill'; id: string; edition?: Edition }
  | { kind: 'upgrade'; id: string }
  | { kind: 'stat'; stat: 'damage' | 'hp' | 'speed' | 'crit' }
  | { kind: 'relic'; id: string }
  /** espaços de relíquia cheios: descartar esta pra ficar com a nova */
  | { kind: 'discard'; id: string; take: string }
  | { kind: 'keep' }
  /** subir de nível: pular a escolha e levar ouro */
  | { kind: 'skipGold' }
  /** bolsa cheia: este item sai */
  | { kind: 'dropItem'; uid: string }
  /** escolher uma gema entre as mostradas */
  | { kind: 'gemPick'; uid: string }
  /** escolher um item do baú */
  | { kind: 'chestItem'; uid: string }
  | { kind: 'heal' };

/** Baú ganho numa vitória, esperando abrir (animação + escolha). */
export interface PendingChest {
  tier: 'common' | 'rare' | 'legendary';
  items: RunItem[];
  /** baú raro da elite: escolha mista (item, relíquia, gema) */
  relic?: string;
  gem?: RunGem;
  /** chefe: as 3 faixas iguais (+ a 4ª): o escolhido ganha edição rara */
  trinca?: boolean;
  /** evolução pronta: o baú evolui a habilidade (em vez da escolha) */
  evolve?: { from: string; to: string };
}

export interface RunState {
  v: 1;
  seed: string;
  /** ato atual (1..3; acima de 3 = modo sem fim) */
  act: number;
  /** selo de dificuldade (0..8, acumulativo) */
  seal: number;
  /** conteúdo bloqueado nesta run (não aparece em escolhas, loja, baús) */
  locked: string[];
  /** opções de início ativas (loja de pó): opt_reroll, opt_relic, opt_gem */
  opts: string[];
  /** compêndio: o que foi visto nesta run (gravado na meta no fim) */
  seen: string[];
  /** bioma de cada ato já sorteado (índice = ato − 1) */
  biomes: string[];
  /** venceu o ato 3 (conta como vitória mesmo se continuar no sem fim) */
  wonAct3: boolean;
  /** escolheu continuar depois do ato 3 */
  endless: boolean;
  /** perdeu coração na luta do chefe deste ato (sem isso, vencer devolve 1) */
  bossHeartLost: boolean;
  nodes: MapNode[];
  /** último nó concluído (null = largada) */
  at: string | null;
  visited: string[];
  hearts: number;
  /** corações máximos (3; Coração de Pedra +1) */
  maxHearts: number;
  /** equipamento vestido, bolsa de itens e bolsa de gemas (tudo some no fim da run) */
  equipment: Partial<Record<Slot, RunItem>>;
  bag: RunItem[];
  gemBag: RunGem[];
  /** posição livre na bolsa (uid → célula), como a ordem manual do inventário do idle */
  bagPos?: Record<string, number>;
  /** ouro da run (loja, eventos); zera no fim */
  gold: number;
  /** vida atual (persiste entre lutas) */
  hp: number;
  level: number;
  xp: number;
  skills: OwnedSkill[];
  relics: string[];
  /** bônus permanentes da run vindos das escolhas de atributo */
  bonus: { damage: number; hp: number; speed: number; crit: number };
  /** escolhas a mostrar: níveis ganhos e recompensa de relíquia */
  pendingLevels: number;
  /** relíquia a escolher e de onde (pesos de raridade) */
  pendingRelic: false | 'elite' | 'shop' | 'sanctuary' | 'start';
  /** saque da última vitória, ainda não mostrado */
  pendingItems: RunItem[];
  pendingGems: RunGem[];
  /** baús ganhos esperando abrir (animação + escolha) */
  pendingChests: PendingChest[];
  /** relíquia escolhida num baú com os espaços cheios (falta escolher qual vender) */
  pendingRelicId?: string;
  /** o chefe do ato caiu: depois das escolhas, passa de ato */
  actDone: boolean;
  /** contador de sorteios (cada escolha usa uma semente nova e estável) */
  rolls: number;
  stats: { fights: number; elites: number; bosses: number; kills: number; bestChain: number; maxHit: number; melts: number; hemoDmg: number };
  /** o que derrubou o herói pela última vez (tela de fim) */
  deathCause?: string;
  over: null | 'won' | 'lost';
}

// ── Mapa ─────────────────────────────────────────────────────────────────────

export function genMap(seed: string, act = 1): MapNode[] {
  const rng = new Rng(act === 1 ? `rogue-map-${seed}` : `rogue-map-${seed}-act${act}`);
  const { layers, minNodes, maxNodes } = ROGUE.map;
  const rows: MapNode[][] = [];
  for (let l = 0; l < layers; l++) {
    const n = rng.int(minNodes, maxNodes);
    const row: MapNode[] = [];
    for (let i = 0; i < n; i++) {
      let kind: NodeKind = 'fight';
      // 1ª camada só luta; penúltima tem descanso garantido antes do chefe
      if (l === layers - 1) kind = 'rest';
      else if (l === ROGUE.shopLayer && i === 0) kind = 'shop';
      else if (l >= 1) {
        // sorteio pelas chances (elite e descanso só a partir da 3ª camada)
        let r = rng.next();
        for (const [k, p] of Object.entries(ROGUE.nodeOdds) as [NodeKind, number][]) {
          if ((k === 'elite' || k === 'rest') && l < 2) continue;
          if (r < p) { kind = k; break; }
          r -= p;
        }
      }
      row.push({ id: `n${l}_${i}`, layer: l, x: (i + 1) / (n + 1), kind, next: [] });
    }
    rows.push(row);
  }
  const boss: MapNode = { id: 'boss', layer: layers, x: 0.5, kind: 'boss', next: [] };
  // ligações: cada nó liga ao vizinho mais próximo da camada seguinte (+ às vezes
  // a um segundo); depois garante que todo nó da camada seguinte tem quem chegue
  for (let l = 0; l < layers - 1; l++) {
    const a = rows[l], b = rows[l + 1];
    for (const node of a) {
      const sorted = [...b].sort((p, q) => Math.abs(p.x - node.x) - Math.abs(q.x - node.x));
      node.next.push(sorted[0].id);
      if (sorted[1] && rng.chance(0.45)) node.next.push(sorted[1].id);
    }
    for (const target of b) {
      if (a.some((n) => n.next.includes(target.id))) continue;
      const near = [...a].sort((p, q) => Math.abs(p.x - target.x) - Math.abs(q.x - target.x))[0];
      near.next.push(target.id);
    }
  }
  for (const node of rows[layers - 1]) node.next.push(boss.id);
  return [...rows.flat(), boss];
}

export function nodeById(run: RunState, id: string): MapNode | undefined {
  return run.nodes.find((n) => n.id === id);
}

/** Nós que o jogador pode escolher agora. */
export function reachable(run: RunState): MapNode[] {
  if (run.over) return [];
  if (!run.at) return run.nodes.filter((n) => n.layer === 0);
  const cur = nodeById(run, run.at);
  return (cur?.next ?? []).map((id) => nodeById(run, id)!).filter(Boolean);
}

// ── Run nova ─────────────────────────────────────────────────────────────────

/** Bioma de um ato: ato 1 floresta/caverna, 2 deserto/gelo, 3 vulcão/pântano; sem fim: qualquer um. */
export function biomeFor(seed: string, act: number): string {
  const pools = ROGUE.actBiomes;
  const pool: readonly string[] = act <= pools.length ? pools[act - 1] : BIOMES.map((b) => b.id);
  return new Rng(`rogue-biome-${seed}-${act}`).pick([...pool]);
}

/** Força dos inimigos de um nó (fase do idle usada na curva). */
export function difficultyOf(run: RunState, node: MapNode): number {
  const step = ROGUE.actStep * (run.act - 1);
  return (node.kind === 'boss' ? ROGUE.bossDifficulty : ROGUE.difficulty[node.layer] ?? ROGUE.bossDifficulty) + step;
}

/** Passa pro próximo ato: mapa novo, bioma novo. */
export function nextAct(run: RunState): void {
  run.act += 1;
  run.nodes = genMap(run.seed, run.act);
  run.at = null;
  run.visited = [];
  run.bossHeartLost = false;
  run.biomes[run.act - 1] = biomeFor(run.seed, run.act);
}

export interface RunOpts { seal?: number; locked?: string[]; opts?: string[] }

export function newRun(seed = `${Date.now()}`, o: RunOpts = {}): RunState {
  const seal = o.seal ?? 0;
  const run: RunState = {
    v: 1, seed, act: 1, seal, locked: o.locked ?? [], opts: o.opts ?? [], seen: [],
    biomes: [biomeFor(seed, 1)], wonAct3: false, endless: false, bossHeartLost: false,
    nodes: genMap(seed), at: null, visited: [],
    hearts: ROGUE.hearts, maxHearts: ROGUE.hearts, equipment: {}, bag: [], gemBag: [], gold: 0, hp: 0, level: 1, xp: 0,
    skills: KNIGHT_START.map((id) => ({ id, lvl: 1 })), relics: [],
    bonus: { damage: 0, hp: 0, speed: 0, crit: 0 },
    pendingLevels: 0, pendingRelic: false, pendingItems: [], pendingGems: [], pendingChests: [], actDone: false, rolls: 0,
    stats: { fights: 0, elites: 0, bosses: 0, kills: 0, bestChain: 0, maxHit: 0, melts: 0, hemoDmg: 0 },
    over: null,
  };
  run.hp = maxHp(run);
  if (seal >= 2) run.hearts = 2; // Selo 2: começa com 2 corações
  if (run.opts.includes('opt_gem')) run.gemBag.push(genGem(new Rng(`rogue-startgem-${seed}`), undefined, gemKinds(run)));
  if (run.opts.includes('opt_relic')) run.pendingRelic = 'start';
  for (const s of run.skills) run.seen.push(`skill:${s.id}`);
  return run;
}

/** Disponível nesta run (não bloqueado). */
export function avail(run: RunState, id: string): boolean {
  return !run.locked.includes(id);
}

/** Tipos de gema liberados nesta run. */
export function gemKinds(run: RunState): string[] {
  return Object.keys(GEM_KINDS).filter((k) => avail(run, k));
}

/** Selo 3: loja mais cara. */
export function priceOf(run: RunState, base: number): number {
  return Math.round(base * (run.seal >= 3 ? 1.25 : 1));
}

// ── Atributos ────────────────────────────────────────────────────────────────

const relicSum = (run: RunState, key: 'hpPct' | 'atkSpeedPct' | 'crit' | 'lifeSteal' | 'energyMax' | 'energyRegenPct' | 'chainRefund' | 'hearts' | 'skillSlots'): number =>
  run.relics.reduce((n, id) => n + (RELICS[id]?.[key] ?? 0), 0);

export function relicValue(run: RunState, key: Parameters<typeof relicSum>[1]): number {
  return relicSum(run, key);
}

/** Soma dos atributos do equipamento (itens, Forja, gemas e bônus de conjunto). */
export function gear(run: RunState): Record<RogueStat, number> {
  const g = {} as Record<RogueStat, number>;
  const add = (stat: RogueStat, v: number): void => { g[stat] = (g[stat] ?? 0) + v; };
  for (const it of Object.values(run.equipment)) if (it) for (const s of itemStats(it)) add(s.stat, s.value);
  for (const fx of activeSetEffects(run.equipment)) if (fx.k === 'stat') add(fx.stat, fx.v);
  return g;
}

export function maxHp(run: RunState): number {
  const h = ROGUE.hero;
  return Math.max(1, Math.round(h.maxHp * (1 + ROGUE.perLevel.maxHp * (run.level - 1))
    * Math.max(0.2, 1 + run.bonus.hp + relicSum(run, 'hpPct') + (gear(run).hpPct ?? 0))));
}

/** Espaços de habilidade (4; Bainha Extra +1). */
export function skillSlots(run: RunState): number {
  return ROGUE.maxSkills + relicSum(run, 'skillSlots');
}

/** Multiplicador de dano base da run (nível e escolhas). Relíquias de soma e
 *  multiplica entram golpe a golpe, na ordem (session.ts). */
export function damageMult(run: RunState): number {
  return (1 + ROGUE.perLevel.damage * (run.level - 1)) * (1 + run.bonus.damage + (gear(run).damagePct ?? 0));
}

export function hasRule(run: RunState, rule: NonNullable<(typeof RELICS)[string]['rule']>): boolean {
  return run.relics.some((id) => RELICS[id]?.rule === rule);
}

export function heroStats(run: RunState): HeroStats {
  const h = ROGUE.hero;
  const res: Record<ResistKind, number> = { poison: 0, burn: 0, chill: 0, bleed: 0, stun: 0 };
  const g = gear(run);
  return {
    maxHp: maxHp(run),
    damage: Math.round(h.damage * damageMult(run)),
    armor: h.armor + (g.armor ?? 0),
    critChance: Math.min(0.75, h.critChance + run.bonus.crit + relicSum(run, 'crit') + (g.critChance ?? 0)),
    critMult: h.critMult + (g.critMult ?? 0),
    dodge: Math.min(0.5, h.dodge + (g.dodge ?? 0)),
    attackSpeed: h.attackSpeed * (1 + run.bonus.speed + relicSum(run, 'atkSpeedPct') + (g.atkSpeedPct ?? 0)),
    lifeSteal: relicSum(run, 'lifeSteal') + (g.lifeSteal ?? 0),
    goldFind: 0, chestChance: 0, luck: 0,
    moveSpeed: h.moveSpeed,
    xpGain: 1,
    res,
  };
}

export function xpToNext(level: number): number {
  return Math.round(ROGUE.xp.base * Math.pow(level, ROGUE.xp.exp));
}

export function addXp(run: RunState, amount: number): number {
  run.xp += amount;
  let ups = 0;
  while (run.xp >= xpToNext(run.level)) {
    run.xp -= xpToNext(run.level);
    run.level += 1;
    run.pendingLevels += 1;
    ups += 1;
  }
  return ups;
}

// ── Escolhas ─────────────────────────────────────────────────────────────────

const STAT_PICKS: Pick[] = [
  { kind: 'stat', stat: 'damage' }, { kind: 'stat', stat: 'hp' },
  { kind: 'stat', stat: 'speed' }, { kind: 'stat', stat: 'crit' },
];
export const STAT_BONUS = { damage: 0.12, hp: 0.15, speed: 0.1, crit: 0.05 };

function rollRng(run: RunState): Rng {
  run.rolls += 1;
  return new Rng(`rogue-pick-${run.seed}-${run.rolls}`);
}

/** 3 opções ao subir de nível: habilidade nova, melhorar uma, ou atributo. */
export function levelUpOptions(run: RunState): Pick[] {
  const rng = rollRng(run);
  const pool: Pick[] = [];
  if (run.skills.length < skillSlots(run)) {
    // Curinga é rara: só na loja
    for (const id of Object.keys(SKILLS)) {
      if (SKILLS[id].wild || SKILLS[id].evolvedFrom || !avail(run, id) || run.skills.some((s) => s.id === id || SKILLS[s.id].evolvedFrom === id)) continue;
      pool.push({ kind: 'skill', id, edition: rollEdition(rng, ROGUE.editionChance.skill) });
    }
  }
  for (const s of run.skills) if (s.lvl < ROGUE.skillLevel.max) pool.push({ kind: 'upgrade', id: s.id });
  pool.push(...STAT_PICKS);
  // pular a escolha rende ouro (build já fechada)
  return [...draw(rng, pool, 3), { kind: 'skipGold' }];
}

/** 3 relíquias sorteadas pela raridade (pesos de ROGUE.relicWeights[origem]). */
export function relicOptions(run: RunState, from: keyof typeof ROGUE.relicWeights = 'elite'): Pick[] {
  const rng = rollRng(run);
  const left = Object.keys(RELICS).filter((id) => !run.relics.includes(id) && avail(run, id)
    && (from !== 'start' || RELICS[id].rarity === 'common'));
  const w = ROGUE.relicWeights[from];
  const out: Pick[] = [];
  while (out.length < 3 && left.length) {
    const total = left.reduce((n, id) => n + w[RELICS[id].rarity], 0);
    if (total <= 0) break;
    let x = rng.next() * total;
    const i = left.findIndex((id) => (x -= w[RELICS[id].rarity]) < 0);
    out.push({ kind: 'relic', id: left.splice(Math.max(0, i), 1)[0] });
  }
  return out.length ? out : draw(rng, STAT_PICKS, 3);
}

/** Preço de uma relíquia na loja; vender devolve metade. */
export function relicPrice(id: string): number {
  return ROGUE.shop.relic[RELICS[id]?.rarity ?? 'common'];
}

/** Custo de energia de uma habilidade (Curinga: o que a Corrente pede, ou 1). */
export function skillCost(s: OwnedSkill, chainCost = 0): number {
  const def = SKILLS[s.id];
  if (def.wild) return chainCost > 0 && chainCost < 4 ? chainCost + 1 : 1;
  return def.cost;
}

/** Juros ao vencer uma luta: +1 a cada `interestPer` guardados (com teto). */
export function interest(run: RunState): number {
  const extra = activeSetEffects(run.equipment).reduce((n, fx) => n + (fx.k === 'interestMax' ? fx.v : 0), 0);
  return Math.min(ROGUE.gold.interestMax + extra, Math.floor(run.gold / ROGUE.gold.interestPer));
}

/** Item da loja: uma escolha (habilidade, relíquia, melhoria), um item ou uma gema. */
export interface ShopOffer { pick?: Pick; item?: RunItem; gem?: RunGem; potion?: boolean; price: number; sold?: boolean }

/**
 * Prateleira: 4 ofertas (a poção fica fixa no 1º pedestal, fora daqui).
 * Sempre um item de equipamento + 3 sorteadas entre habilidade, amuleto, gema e melhoria.
 */
export function shopOffers(run: RunState, biomeId: string): ShopOffer[] {
  const rng = rollRng(run);
  const P = ROGUE.shop;
  const item = genItem(rng, biomeId, rollItemRarity(rng, ROGUE.items.weights.shop));
  const others: ShopOffer[] = [];
  const newSkills = Object.keys(SKILLS).filter((id) => avail(run, id) && !SKILLS[id].evolvedFrom && !run.skills.some((s) => s.id === id || SKILLS[s.id].evolvedFrom === id));
  if (run.skills.length < skillSlots(run) && newSkills.length) {
    const id = rng.pick(newSkills);
    const edition = rollEdition(rng, ROGUE.editionChance.shopSkill);
    others.push({ pick: { kind: 'skill', id, ...(edition ? { edition } : {}) }, price: priceOf(run, SKILLS[id].wild ? P.wildSkill : P.skill) });
  }
  const relic = relicOptions(run, 'shop')[0];
  if (relic?.kind === 'relic') others.push({ pick: relic, price: priceOf(run, relicPrice(relic.id)) });
  others.push({ gem: genGem(rng, undefined, gemKinds(run)), price: priceOf(run, P.gem) });
  const ups = run.skills.filter((s) => s.lvl < ROGUE.skillLevel.max);
  if (ups.length) others.push({ pick: { kind: 'upgrade', id: rng.pick(ups).id }, price: priceOf(run, P.upgrade) });
  // sorteia 3 das outras
  const chosen: ShopOffer[] = [];
  while (chosen.length < 3 && others.length) chosen.push(others.splice(rng.int(0, others.length - 1), 1)[0]);
  return [{ item, price: priceOf(run, ROGUE.items.price[item.rarity]) }, ...chosen];
}

/** Quanto o vendedor paga por um item (fração do preço de loja). */
export function itemSellPrice(it: RunItem): number {
  return Math.max(1, Math.floor(ROGUE.items.price[it.rarity] * ROGUE.items.sellFrac));
}

/** Espaços usados na bolsa: itens E gemas dividem os mesmos espaços. */
export function bagUsed(run: RunState): number {
  return run.bag.length + run.gemBag.length;
}

/** Item novo vai pra bolsa; cheia, devolve false (a UI pergunta o que descartar). */
export function addToBag(run: RunState, it: RunItem): boolean {
  if (bagUsed(run) >= ROGUE.items.bagSize) return false;
  run.bag.push(it);
  return true;
}

/** Células da bolsa: cada item/gema na sua posição (a livre mais próxima se a dele estiver ocupada). */
export function bagLayout(run: RunState): (RunItem | RunGem | null)[] {
  const n = ROGUE.items.bagSize, cells: (RunItem | RunGem | null)[] = Array(n).fill(null);
  const pos = (run.bagPos ??= {});
  const all: (RunItem | RunGem)[] = [...run.bag, ...run.gemBag];
  const later: (RunItem | RunGem)[] = [];
  for (const x of all) {
    const p = pos[x.uid];
    if (p !== undefined && p >= 0 && p < n && !cells[p]) cells[p] = x; else later.push(x);
  }
  const alive = new Set(all.map((x) => x.uid));
  for (const k of Object.keys(pos)) if (!alive.has(k)) delete pos[k]; // saiu da bolsa: esquece o lugar
  for (const x of later) {
    const free = cells.indexOf(null);
    if (free < 0) break;
    cells[free] = x;
    pos[x.uid] = free;
  }
  return cells;
}

/** Move um item/gema pra uma célula da bolsa (ocupada: troca os dois de lugar). */
export function moveInBag(run: RunState, uid: string, cell: number): void {
  const layout = bagLayout(run), pos = run.bagPos!;
  const from = layout.findIndex((x) => x?.uid === uid);
  const other = layout[cell];
  if (other && other.uid !== uid && from >= 0) pos[other.uid] = from;
  pos[uid] = cell;
}

/** Gema nova vai pra bolsa (ocupa um espaço). */
export function addGem(run: RunState, g: RunGem): boolean {
  if (bagUsed(run) >= ROGUE.items.bagSize) return false;
  run.gemBag.push(g);
  return true;
}

/** Veste um item da bolsa (o que estava no lugar volta pra bolsa). Anel vai no 1º anel livre. */
export function equipItem(run: RunState, uid: string): void {
  const i = run.bag.findIndex((x) => x.uid === uid);
  if (i < 0) return;
  const it = run.bag[i];
  let slot = it.slot;
  if (slot === 'ring1' || slot === 'ring2') slot = !run.equipment.ring1 ? 'ring1' : !run.equipment.ring2 ? 'ring2' : 'ring1';
  const before = maxHp(run);
  const old = run.equipment[slot];
  run.bag.splice(i, 1);
  if (old) run.bag.push(old);
  run.equipment[slot] = { ...it, slot };
  keepHp(run, before);
}

export function unequipItem(run: RunState, slot: Slot): boolean {
  const it = run.equipment[slot];
  if (!it || bagUsed(run) >= ROGUE.items.bagSize) return false;
  const before = maxHp(run);
  delete run.equipment[slot];
  run.bag.push(it);
  keepHp(run, before);
  return true;
}

/** Vida máxima mudou (equipamento, relíquia): ganho entra na vida atual; perda só limita. */
function keepHp(run: RunState, before: number): void {
  const after = maxHp(run);
  if (after > before) run.hp += after - before;
  run.hp = Math.max(1, Math.min(run.hp, after));
}

/** Todos os itens da run (vestidos e na bolsa). */
export function allItems(run: RunState): RunItem[] {
  return [...Object.values(run.equipment).filter((x): x is RunItem => !!x), ...run.bag];
}

/** Encaixa uma gema da bolsa num encaixe vazio do item (ou troca a do encaixe `at`). */
export function socketGem(run: RunState, gemUid: string, itemUid: string, at?: number): boolean {
  const gi = run.gemBag.findIndex((g) => g.uid === gemUid);
  const it = allItems(run).find((x) => x.uid === itemUid);
  if (gi < 0 || !it || !it.gems.length) return false;
  const slot = at ?? it.gems.findIndex((g) => !g);
  if (slot < 0 || slot >= it.gems.length) return false;
  const before = maxHp(run);
  it.gems[slot] = run.gemBag.splice(gi, 1)[0]; // a gema antiga (se havia) se perde
  keepHp(run, before);
  return true;
}

/** Corações máximos seguem as relíquias (Coração de Pedra): ganho entra na hora. */
export function syncHearts(run: RunState): void {
  const max = ROGUE.hearts + relicSum(run, 'hearts');
  if (max > run.maxHearts) run.hearts += max - run.maxHearts;
  run.maxHearts = max;
  run.hearts = Math.min(run.hearts, max);
}

/** Descanso: cura ou melhora uma habilidade (até 2 opções de melhoria). */
export function restOptions(run: RunState): Pick[] {
  const rng = rollRng(run);
  const ups: Pick[] = run.skills.filter((s) => s.lvl < ROGUE.skillLevel.max).map((s) => ({ kind: 'upgrade', id: s.id }));
  return [{ kind: 'heal' }, ...draw(rng, ups, 2)];
}

function draw(rng: Rng, pool: Pick[], n: number): Pick[] {
  const left = [...pool], out: Pick[] = [];
  while (out.length < n && left.length) out.push(left.splice(rng.int(0, left.length - 1), 1)[0]);
  return out;
}

export function applyPick(run: RunState, p: Pick): void {
  const before = maxHp(run);
  switch (p.kind) {
    case 'skill': if (run.skills.length < skillSlots(run)) { run.skills.push({ id: p.id, lvl: 1, ...(p.edition ? { edition: p.edition } : {}) }); run.seen.push(`skill:${p.id}`); } break;
    case 'upgrade': { const s = run.skills.find((x) => x.id === p.id); if (s) s.lvl = Math.min(ROGUE.skillLevel.max, s.lvl + 1); break; }
    case 'stat': run.bonus[p.stat] += STAT_BONUS[p.stat]; break;
    case 'relic': if (!run.relics.includes(p.id) && run.relics.length < ROGUE.relicSlots) { run.relics.push(p.id); run.seen.push(`relic:${p.id}`); } break;
    case 'discard': {
      const i = run.relics.indexOf(p.id);
      if (i >= 0 && !run.relics.includes(p.take)) run.relics[i] = p.take; // a nova fica no lugar da antiga
      break;
    }
    case 'keep': case 'dropItem': case 'gemPick': case 'chestItem': break; // tratados na sessão
    case 'skipGold': run.gold += ROGUE.levelSkipGold; break;
    case 'heal': run.hp = Math.min(maxHp(run), run.hp + Math.round(maxHp(run) * ROGUE.restHeal)); break;
  }
  if (p.kind === 'relic' || p.kind === 'discard') syncHearts(run);
  keepHp(run, before);
}

/** Nível ganho também sobe a vida máxima: a diferença entra na vida atual. */
export function applyLevelHp(run: RunState, oldMax: number): void {
  run.hp = Math.min(maxHp(run), run.hp + Math.max(0, maxHp(run) - oldMax));
}

// ── Resultado dos nós ────────────────────────────────────────────────────────

/** Venceu o nó (luta/elite/chefe) ou passou pelo descanso. */
export function completeNode(run: RunState, node: MapNode, hpLeft: number): void {
  run.at = node.id;
  run.visited.push(node.id);
  run.hp = Math.max(1, Math.min(maxHp(run), Math.round(hpLeft)));
  if (node.kind === 'fight') run.stats.fights += 1;
  if (node.kind === 'elite') run.stats.elites += 1; // a relíquia vem no baú raro (escolha mista)
  // chefe: o ato acabou (a sessão decide: próximo ato, vitória ou sem fim)
  if (node.kind === 'boss') {
    run.stats.bosses += 1;
    if (!run.bossHeartLost) run.hearts = Math.min(run.maxHearts, run.hearts + 1);
    if (run.act === 3) run.wonAct3 = true;
  }
}

/**
 * Perdeu a luta: −1 coração. Fora do chefe: sem recompensa, segue para o
 * próximo nó com pouca vida. No chefe: só recomeçar (devolve 'retry').
 */
export function loseNode(run: RunState, node: MapNode): 'next' | 'retry' | 'dead' {
  run.hearts -= 1;
  if (run.hearts <= 0) { run.hearts = 0; run.over = 'lost'; return 'dead'; }
  if (node.kind === 'boss') { run.bossHeartLost = true; run.hp = Math.round(maxHp(run) * ROGUE.bossRetryHp); return 'retry'; }
  run.at = node.id;
  run.visited.push(node.id);
  run.hp = Math.max(1, Math.round(maxHp(run) * ROGUE.lowHpAfterLoss));
  return 'next';
}

/** Pó ganho no fim da run (moeda permanente do roguelike). */
export function dustFor(run: RunState): number {
  const d = ROGUE.dust;
  return run.stats.fights * d.perFight + run.stats.elites * d.perElite + run.stats.bosses * d.perBoss
    + (run.level - 1) * d.perLevel + (run.wonAct3 ? d.victory : 0) + Math.max(0, run.act - 3) * d.perEndlessAct;
}

/** Pó com o bônus do selo (+10% por selo). */
export function dustTotal(run: RunState): number {
  return Math.round(dustFor(run) * (1 + 0.1 * run.seal));
}

// ── Persistência ─────────────────────────────────────────────────────────────

export const RUN_KEY = 'EM_run';
export const META_KEY = 'EM_rogue';

/**
 * Progresso permanente do roguelike (EM_rogue), separado do idle.
 * bestLayer: andar mais alto alcançado contando os atos.
 */
export interface RogueMeta {
  dust: number; runs: number; wins: number; bestLayer: number; bestEndlessAct: number;
  /** conteúdo bloqueado que já foi liberado (pó ou desafio) */
  unlocked: string[];
  /** desafios concluídos */
  done: string[];
  /** compras da loja de pó (opções de início, cosméticos, personagens) */
  owned: string[];
  /** opções de início ligadas (das compradas) */
  active: string[];
  /** cosméticos em uso */
  chainColor: string;
  chestTint: string;
  /** selo mais alto liberado (0 = só o normal) */
  maxSeal: number;
  /** compêndio: o que já foi visto ('skill:id', 'relic:id', 'gem:id', 'evo:id', 'reaction:id') */
  seen: string[];
}

const META_DEFAULT: RogueMeta = {
  dust: 0, runs: 0, wins: 0, bestLayer: 0, bestEndlessAct: 0, unlocked: [], done: [], owned: [], active: [],
  chainColor: 'gold', chestTint: 'classic', maxSeal: 0, seen: [],
};

export function loadMeta(): RogueMeta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null');
    if (m && typeof m.dust === 'number') return { ...META_DEFAULT, ...m };
  } catch { /* meta corrompida: começa do zero */ }
  return structuredClone(META_DEFAULT);
}

export function saveMeta(m: RogueMeta): void { localStorage.setItem(META_KEY, JSON.stringify(m)); }

export function loadRun(): RunState | null {
  try {
    const r = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null') as RunState | null;
    if (r && r.v === 1 && Array.isArray(r.nodes) && !r.over) {
      // runs salvas antes do equipamento: campos novos com padrão
      r.gold ??= 0;
      r.maxHearts ??= ROGUE.hearts;
      r.equipment ??= {};
      r.bag ??= [];
      r.gemBag ??= [];
      r.stats.maxHit ??= 0;
      r.stats.melts ??= 0;
      r.stats.hemoDmg ??= 0;
      r.pendingItems ??= [];
      r.act ??= 1;
      r.bagPos ??= {};
      r.seal ??= 0;
      r.locked ??= [];
      r.opts ??= [];
      r.seen ??= [];
      r.pendingChests ??= [];
      r.actDone ??= false;
      r.biomes ??= [biomeFor(r.seed, 1)];
      r.wonAct3 ??= false;
      r.endless ??= false;
      r.bossHeartLost ??= false;
      r.pendingGems ??= [];
      if ((r.pendingRelic as unknown) === true) r.pendingRelic = 'elite';
      for (const s of r.skills as (OwnedSkill & { gem?: string })[]) delete s.gem; // gemas saíram das habilidades
      return r;
    }
  } catch { /* run corrompida: descarta */ }
  return null;
}

export function saveRun(run: RunState | null): void {
  if (run && !run.over) localStorage.setItem(RUN_KEY, JSON.stringify(run));
  else localStorage.removeItem(RUN_KEY);
}
