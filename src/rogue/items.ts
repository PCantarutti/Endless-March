// ─────────────────────────────────────────────────────────────────────────────
// Equipamento do Roguelike: cai na run e some no fim dela. Reaproveita as
// BASES, CONJUNTOS e SPRITES do idle (data/items.ts, data/sets.ts), mas os
// valores são próprios do modo (porcentagens pequenas, balanceadas em
// config/rogue.ts). Gemas encaixam nos itens: cada gema sorteia, ao cair, um
// substatus por tipo de item (ataque na arma, defesa na armadura, utilidade
// nas joias) e dá o do tipo onde for encaixada. Conjuntos dão bônus de
// MECÂNICA com 2/4/6 peças (interpretados em session.ts).
// ─────────────────────────────────────────────────────────────────────────────

import { Rng } from '../core/rng';
import type { Rarity, Slot } from '../core/types';
import { RARITY_ORDER, SLOTS } from '../core/types';
import { basesForSlot, baseById } from '../data/items';
import { SETS, setById } from '../data/sets';
import { ROGUE } from '../config/rogue';
import type { SkillTag } from './content';

/** Atributos que equipamento e gemas dão na run. */
export type RogueStat =
  | 'damagePct' | 'critChance' | 'critMult' | 'atkSpeedPct' | 'lifeSteal'
  | 'hpPct' | 'armor' | 'dodge'
  | 'energyRegenPct' | 'goldPct'
  | 'burnChance' | 'chillChance' | 'poisonChance' | 'bleedChance';

export interface Substat { stat: RogueStat; value: number }

export type ItemCat = 'weapon' | 'armor' | 'jewel';

export interface RunGem {
  uid: string;
  kind: string;
  /** substatus sorteado pra cada tipo de item */
  rolls: Record<ItemCat, Substat>;
}

export interface RunItem {
  uid: string;
  slot: Slot;
  base: string;
  set: string;
  rarity: Rarity;
  main: Substat;
  affixes: Substat[];
  /** encaixes de gema (null = vazio) */
  gems: (RunGem | null)[];
  /** melhorias da Forja (cada uma: +valor em todos os atributos) */
  plus: number;
  /** edição rara por cima (Balatro): brilhante, amaldiçoado ou espelhado */
  edition?: Edition;
  /** travado (Alt+clique): não vende nem descarta */
  locked?: boolean;
}

/** Edições raras: valem pra itens e habilidades. */
export type Edition = 'shiny' | 'cursed' | 'mirror';

export const EDITIONS: Record<Edition, { name: string; item: string; skill: string; color: string }> = {
  shiny: { name: 'Brilhante', item: '+50% no atributo principal.', skill: '+50% de força.', color: '#8fe9ff' },
  cursed: { name: 'Amaldiçoado', item: 'Todos os atributos ×1,8, mas −15% de vida máxima.', skill: '×2 de força, mas fere o herói em 4% da vida a cada uso.', color: '#b55dd8' },
  mirror: { name: 'Espelhado', item: 'Conta como 2 peças pro conjunto.', skill: 'A tag conta 2× nas sinergias (Prisma).', color: '#d0d0e8' },
};

/** Sorteia uma edição (ou nenhuma) com a chance dada. */
export function rollEdition(rng: Rng, chance: number): Edition | undefined {
  if (rng.next() >= chance) return undefined;
  return rng.pick(['shiny', 'cursed', 'mirror'] as Edition[]);
}

export const STAT_LABEL: Record<RogueStat, string> = {
  damagePct: 'dano', critChance: 'chance de crítico', critMult: 'dano crítico', atkSpeedPct: 'vel. de ataque',
  lifeSteal: 'roubo de vida', hpPct: 'vida máxima', armor: 'armadura', dodge: 'esquiva',
  energyRegenPct: 'regeneração de energia', goldPct: 'ouro',
  burnChance: 'chance de queimar', chillChance: 'chance de deixar lento', poisonChance: 'chance de envenenar', bleedChance: 'chance de sangrar',
};

/** Texto de um substatus ("+12% dano", "+4 armadura", "+3% roubo de vida"). */
export function statText(s: Substat): string {
  if (s.stat === 'armor') return `+${Math.round(s.value)} ${STAT_LABEL.armor}`;
  if (s.stat === 'lifeSteal') return `+${Math.round(s.value)}% ${STAT_LABEL.lifeSteal}`;
  return `+${Math.round(s.value * 100)}% ${STAT_LABEL[s.stat]}`;
}

export function catOf(slot: Slot): ItemCat {
  if (slot === 'weapon') return 'weapon';
  if (slot === 'ring1' || slot === 'ring2' || slot === 'amulet' || slot === 'bracelet') return 'jewel';
  return 'armor';
}

/** Valor de cada atributo num item RARO (as outras raridades escalam por ROGUE.items.rarity). */
const BASE_VALUE: Record<RogueStat, number> = {
  damagePct: 0.1, critChance: 0.05, critMult: 0.25, atkSpeedPct: 0.08, lifeSteal: 3,
  hpPct: 0.1, armor: 4, dodge: 0.03, energyRegenPct: 0.12, goldPct: 0.2,
  burnChance: 0.15, chillChance: 0.15, poisonChance: 0.15, bleedChance: 0.15,
};

/** Atributos possíveis por tipo de item. */
const POOL: Record<ItemCat, RogueStat[]> = {
  weapon: ['damagePct', 'critChance', 'critMult', 'atkSpeedPct', 'lifeSteal'],
  armor: ['hpPct', 'armor', 'dodge'],
  jewel: ['energyRegenPct', 'goldPct', 'critChance', 'critMult', 'lifeSteal'],
};

/** Atributo principal do item a partir do principal da base do idle. */
function mainFor(slot: Slot, idleMain: string): RogueStat {
  const map: Record<string, RogueStat> = {
    damage: 'damagePct', hp: 'hpPct', armor: 'armor', critChance: 'critChance', critDamage: 'critMult',
    attackSpeed: 'atkSpeedPct', lifeSteal: 'lifeSteal', dodge: 'dodge', goldFind: 'goldPct',
  };
  const m = map[idleMain];
  if (m && POOL[catOf(slot)].includes(m)) return m;
  return POOL[catOf(slot)][0];
}

const value = (stat: RogueStat, rarity: Rarity, mult = 1): number => {
  const v = BASE_VALUE[stat] * ROGUE.items.rarity[rarity] * mult;
  return stat === 'armor' || stat === 'lifeSteal' ? Math.max(1, Math.round(v)) : Math.round(v * 1000) / 1000;
};

/** Sorteia a raridade (pesos por origem: luta, elite, loja). */
export function rollItemRarity(rng: Rng, weights: Record<Rarity, number>): Rarity {
  const total = RARITY_ORDER.reduce((n, r) => n + (weights[r] ?? 0), 0);
  let x = rng.next() * total;
  for (const r of RARITY_ORDER) { x -= weights[r] ?? 0; if (x < 0) return r; }
  return 'common';
}

/** Conjuntos que caem no bioma da run (ao menos 2). */
export function setsFor(biomeId: string): string[] {
  const own = SETS.filter((s) => s.biome === biomeId).map((s) => s.id);
  return own.length >= 2 ? own : [...own, ...SETS.filter((s) => !own.includes(s.id)).slice(0, 2 - own.length).map((s) => s.id)];
}

let uidSeq = 0;
const newUid = (rng: Rng, p: string): string => `${p}${rng.int(1, 1e9).toString(36)}${(uidSeq++).toString(36)}`;

export function genItem(rng: Rng, biomeId: string, rarity: Rarity): RunItem {
  const slot = rng.pick(SLOTS);
  const base = rng.pick(basesForSlot(slot));
  return genItemOf(rng, slot, base.id, rng.pick(setsFor(biomeId)), rarity);
}

// ── Gemas ────────────────────────────────────────────────────────────────────

export interface GemKind {
  id: string;
  name: string;
  color: string;
  /** tag que a gema encaixada soma na barra (sinergias como o Prisma) */
  tag: SkillTag | 'Crítico' | 'Raio';
  /** na arma: atributos possíveis (as de status têm a chance do status delas) */
  weapon: RogueStat[];
  armor: RogueStat[];
  jewel: RogueStat[];
}

export const GEM_KINDS: Record<string, GemKind> = {
  ruby: { id: 'ruby', name: 'Rubi', color: '#ff5a3d', tag: 'Fogo', weapon: ['burnChance', 'damagePct'], armor: ['hpPct', 'armor'], jewel: ['critMult', 'energyRegenPct'] },
  sapphire: { id: 'sapphire', name: 'Safira', color: '#5ab4ff', tag: 'Gelo', weapon: ['chillChance', 'atkSpeedPct'], armor: ['armor', 'dodge'], jewel: ['energyRegenPct', 'critChance'] },
  emerald: { id: 'emerald', name: 'Esmeralda', color: '#63c74d', tag: 'Veneno', weapon: ['poisonChance', 'damagePct'], armor: ['hpPct', 'dodge'], jewel: ['goldPct', 'lifeSteal'] },
  garnet: { id: 'garnet', name: 'Granada', color: '#c0304a', tag: 'Sangue', weapon: ['bleedChance', 'lifeSteal'], armor: ['hpPct', 'armor'], jewel: ['lifeSteal', 'critMult'] },
  onyx: { id: 'onyx', name: 'Ônix', color: '#8a8a9a', tag: 'Crítico', weapon: ['critChance', 'critMult'], armor: ['dodge', 'armor'], jewel: ['critChance', 'critMult'] },
  topaz: { id: 'topaz', name: 'Topázio', color: '#ffd23f', tag: 'Raio', weapon: ['atkSpeedPct', 'critChance'], armor: ['dodge', 'hpPct'], jewel: ['energyRegenPct', 'goldPct'] },
};

/** `allowed`: tipos de gema liberados (os bloqueados não caem). */
export function genGem(rng: Rng, kind?: string, allowed?: string[]): RunGem {
  const pool = allowed?.length ? allowed : Object.keys(GEM_KINDS);
  const k = GEM_KINDS[kind ?? rng.pick(pool)];
  const roll = (cat: ItemCat): Substat => {
    const stat = rng.pick(k[cat]);
    return { stat, value: value(stat, 'rare', ROGUE.items.gemMult) };
  };
  return { uid: newUid(rng, 'g'), kind: k.id, rolls: { weapon: roll('weapon'), armor: roll('armor'), jewel: roll('jewel') } };
}

// ── Valores e nomes ──────────────────────────────────────────────────────────

/** Todos os substatus que um item dá agora (principal, afixos, Forja e gemas). */
export function itemStats(it: RunItem): Substat[] {
  const k = (1 + ROGUE.items.plusMult * it.plus) * (it.edition === 'cursed' ? 1.8 : 1);
  const own = [it.main, ...it.affixes].map((s, i) => ({ stat: s.stat, value: s.value * k * (i === 0 && it.edition === 'shiny' ? 1.5 : 1) }));
  if (it.edition === 'cursed') own.push({ stat: 'hpPct', value: -0.15 });
  const cat = catOf(it.slot);
  for (const g of it.gems) if (g) own.push(g.rolls[cat]);
  return own;
}

/** Poder de um item pra comparar (cada atributo vale 10 por "valor de raro"). */
export function itemPower(it: RunItem): number {
  return itemStats(it).reduce((n, s) => n + (s.value / BASE_VALUE[s.stat]) * 10, 0);
}

export function itemName(it: RunItem): string {
  return `${baseById(it.base).name} ${setById(it.set).name}${it.plus ? ` +${it.plus}` : ''}${it.edition ? ` (${EDITIONS[it.edition].name})` : ''}`;
}

export function nextRarity(r: Rarity): Rarity | null {
  const i = RARITY_ORDER.indexOf(r);
  return i >= 0 && i < RARITY_ORDER.length - 1 ? RARITY_ORDER[i + 1] : null;
}

/** Funde dois itens iguais (mesma base e raridade): um item da raridade seguinte. */
export function fuseItems(rng: Rng, a: RunItem, b: RunItem): RunItem | null {
  const up = a.base === b.base && a.rarity === b.rarity ? nextRarity(a.rarity) : null;
  if (!up) return null;
  const it = genItemOf(rng, a.slot, a.base, a.set, up);
  // gemas dos dois voltam encaixadas (até caber)
  const gems = [...a.gems, ...b.gems].filter((g): g is RunGem => !!g);
  it.gems = it.gems.map((_, i) => gems[i] ?? null);
  it.plus = Math.max(a.plus, b.plus);
  it.edition = a.edition ?? b.edition;
  return it;
}

function genItemOf(rng: Rng, slot: Slot, baseId: string, set: string, rarity: Rarity): RunItem {
  const base = baseById(baseId);
  const main: Substat = { stat: mainFor(slot, base.mainStat), value: 0 };
  main.value = value(main.stat, rarity, ROGUE.items.mainMult);
  const pool = POOL[catOf(slot)].filter((s) => s !== main.stat);
  const affixes: Substat[] = [];
  for (let i = 0; i < ROGUE.items.affixes[rarity] && pool.length; i++) {
    const stat = pool.splice(rng.int(0, pool.length - 1), 1)[0];
    affixes.push({ stat, value: value(stat, rarity) });
  }
  return { uid: newUid(rng, 'i'), slot, base: baseId, set, rarity, main, affixes, gems: Array(ROGUE.items.sockets[rarity]).fill(null), plus: 0 };
}

// ── Conjuntos: bônus de mecânica ─────────────────────────────────────────────

export type SetEffect =
  | { k: 'stat'; stat: RogueStat; v: number }
  | { k: 'killEnergy'; v: number }
  | { k: 'killHeal'; v: number }
  | { k: 'mult'; when: 'poisoned' | 'chilled' | 'burning' | 'lowHp' | 'eliteBoss' | 'crit' | 'raio'; v: number }
  | { k: 'thorns'; v: number }
  | { k: 'chainStart' }
  | { k: 'chainGuard' }
  | { k: 'interestMax'; v: number }
  | { k: 'goldDmg'; v: number }
  | { k: 'ricochet'; v: number }
  | { k: 'meltMult'; v: number };

export interface SetBonusDef { pieces: 2 | 4 | 6; desc: string; fx: SetEffect }

/** Bônus de conjunto do roguelike (por id de conjunto do idle). */
export const SET_BONUSES: Record<string, SetBonusDef[]> = {
  andarilho: [
    { pieces: 2, desc: '+10% de velocidade de ataque', fx: { k: 'stat', stat: 'atkSpeedPct', v: 0.1 } },
    { pieces: 4, desc: 'Matar dá +1 de energia', fx: { k: 'killEnergy', v: 1 } },
    { pieces: 6, desc: 'A Corrente começa em ×1,5', fx: { k: 'chainStart' } },
  ],
  silvestre: [
    { pieces: 2, desc: '+15% de vida máxima', fx: { k: 'stat', stat: 'hpPct', v: 0.15 } },
    { pieces: 4, desc: 'Matar cura 4% da vida', fx: { k: 'killHeal', v: 0.04 } },
    { pieces: 6, desc: '×1,4 de dano em alvo envenenado', fx: { k: 'mult', when: 'poisoned', v: 1.4 } },
  ],
  ferro: [
    { pieces: 2, desc: '+8 de armadura', fx: { k: 'stat', stat: 'armor', v: 8 } },
    { pieces: 4, desc: 'Espinhos: devolve 30% do dano recebido', fx: { k: 'thorns', v: 0.3 } },
    { pieces: 6, desc: 'Golpes recebidos não quebram a Corrente', fx: { k: 'chainGuard' } },
  ],
  real: [
    { pieces: 2, desc: '+20% de ouro', fx: { k: 'stat', stat: 'goldPct', v: 0.2 } },
    { pieces: 4, desc: 'Juros podem chegar a +8', fx: { k: 'interestMax', v: 3 } },
    { pieces: 6, desc: '+2% de dano a cada 10 de ouro guardado', fx: { k: 'goldDmg', v: 0.02 } },
  ],
  solar: [
    { pieces: 2, desc: '+8% de chance de crítico', fx: { k: 'stat', stat: 'critChance', v: 0.08 } },
    { pieces: 4, desc: '+20% de chance de queimar', fx: { k: 'stat', stat: 'burnChance', v: 0.2 } },
    { pieces: 6, desc: 'Críticos causam ×1,5', fx: { k: 'mult', when: 'crit', v: 1.5 } },
  ],
  osso: [
    { pieces: 2, desc: '+15% de dano', fx: { k: 'stat', stat: 'damagePct', v: 0.15 } },
    { pieces: 4, desc: '×1,5 de dano em alvo abaixo de 30% da vida', fx: { k: 'mult', when: 'lowHp', v: 1.5 } },
    { pieces: 6, desc: 'Matar dá +2 de energia', fx: { k: 'killEnergy', v: 2 } },
  ],
  glacial: [
    { pieces: 2, desc: '+15% de chance de deixar lento', fx: { k: 'stat', stat: 'chillChance', v: 0.15 } },
    { pieces: 4, desc: 'Golpes em alvo lento ricocheteiam (50% num outro)', fx: { k: 'ricochet', v: 0.5 } },
    { pieces: 6, desc: 'Derreter explode com o dobro de força', fx: { k: 'meltMult', v: 2 } },
  ],
  // ato 3 (vulcão / pântano)
  bronze: [
    { pieces: 2, desc: '+10% de velocidade de ataque', fx: { k: 'stat', stat: 'atkSpeedPct', v: 0.1 } },
    { pieces: 4, desc: 'Habilidades de Raio causam ×1,5', fx: { k: 'mult', when: 'raio', v: 1.5 } },
    { pieces: 6, desc: '×1,3 de dano contra elites e chefes', fx: { k: 'mult', when: 'eliteBoss', v: 1.3 } },
  ],
  magma: [
    { pieces: 2, desc: '+15% de chance de queimar', fx: { k: 'stat', stat: 'burnChance', v: 0.15 } },
    { pieces: 4, desc: '×1,4 de dano em alvo queimando', fx: { k: 'mult', when: 'burning', v: 1.4 } },
    { pieces: 6, desc: 'Derreter explode com o dobro de força', fx: { k: 'meltMult', v: 2 } },
  ],
  peste: [
    { pieces: 2, desc: '+15% de chance de envenenar', fx: { k: 'stat', stat: 'poisonChance', v: 0.15 } },
    { pieces: 4, desc: '×1,4 de dano em alvo envenenado', fx: { k: 'mult', when: 'poisoned', v: 1.4 } },
    { pieces: 6, desc: 'Matar cura 5% da vida', fx: { k: 'killHeal', v: 0.05 } },
  ],
  coral: [
    { pieces: 2, desc: '+15% de vida máxima', fx: { k: 'stat', stat: 'hpPct', v: 0.15 } },
    { pieces: 4, desc: '+20% de chance de deixar lento', fx: { k: 'stat', stat: 'chillChance', v: 0.2 } },
    { pieces: 6, desc: 'Golpes em alvo lento ricocheteiam (50% num outro)', fx: { k: 'ricochet', v: 0.5 } },
  ],
};

/** Bônus genérico pra conjuntos sem efeito próprio (os de biomas fora da run). */
const GENERIC: SetBonusDef[] = [
  { pieces: 2, desc: '+10% de dano', fx: { k: 'stat', stat: 'damagePct', v: 0.1 } },
  { pieces: 4, desc: '+15% de vida máxima', fx: { k: 'stat', stat: 'hpPct', v: 0.15 } },
  { pieces: 6, desc: '×1,3 de dano contra elites e chefes', fx: { k: 'mult', when: 'eliteBoss', v: 1.3 } },
];

export function setBonuses(setId: string): SetBonusDef[] {
  return SET_BONUSES[setId] ?? GENERIC;
}

/** Peças equipadas por conjunto. */
export function setCounts(equipment: Partial<Record<Slot, RunItem>>): Map<string, number> {
  const m = new Map<string, number>();
  // Espelhado conta como 2 peças
  for (const it of Object.values(equipment)) if (it) m.set(it.set, (m.get(it.set) ?? 0) + (it.edition === 'mirror' ? 2 : 1));
  return m;
}

/** Bônus de conjunto ativos agora. */
export function activeSetEffects(equipment: Partial<Record<Slot, RunItem>>): SetEffect[] {
  const out: SetEffect[] = [];
  for (const [set, n] of setCounts(equipment)) for (const b of setBonuses(set)) if (n >= b.pieces) out.push(b.fx);
  return out;
}
