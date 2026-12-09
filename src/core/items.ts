// ─────────────────────────────────────────────────────────────────────────────
// Geração de itens: base + ilvl → atributo principal; raridade → nº de
// afixos (0-4) sorteados sem repetição de stat. Determinística via Rng.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rng } from './rng';
import type { ItemInstance, Rarity, Slot, StatKey } from './types';
import { RARITY_ORDER } from './types';
import { ITEM_BASES, ITEM_NAMES, basesForSlot, levelMult, common1Of, isPctStat, rarityScale, type ItemBaseDef } from '../data/items';
import { AFFIXES, type AffixDef } from '../data/affixes';
import { SETS, setById, setsForRarity, type SetDef } from '../data/sets';
import { LOOT } from '../config/loot';
import { itemScore } from './formulas';

export function rollRarity(rng: Rng, weights: Record<Rarity, number>, minRarity: Rarity | null): Rarity {
  const order = RARITY_ORDER;
  const items = order.map((r) => r);
  const w = order.map((r) => weights[r] ?? 0);
  let picked = rng.weighted(items, w);
  if (minRarity) {
    const minIdx = order.indexOf(minRarity);
    const pickedIdx = order.indexOf(picked);
    if (pickedIdx < minIdx) picked = minRarity;
  }
  return picked;
}

/** Afixos escalam com a raridade: o lendário tem o valor cheio (teto), as
 *  outras uma fração. O atributo principal usa MAIN_SCALE (data/itemData.json,
 *  relativo ao comum). Ex.: movimento só soma +200% com 4 lendários nível 100
 *  no sorteio máximo (amuleto 80% + botas 60% + anéis 30% + 30%). */
export const RARITY_MULT: Record<Rarity, number> = { common: 0.4, uncommon: 0.55, rare: 0.7, epic: 0.85, legendary: 1 };

/** arredonda conforme a magnitude do stat (crítico 1 casa decimal, dano inteiro) */
export function roundStat(stat: StatKey, value: number): number {
  return stat === 'critChance' || stat === 'dodge' || stat === 'lifeSteal' || stat === 'chestChance'
    ? Math.round(value * 10) / 10
    : Math.round(value);
}

function rollAffixValue(def: AffixDef, ilvl: number, rng: Rng, rarity: Rarity = 'legendary'): number {
  const base = def.min + def.perIlvl * ilvl;
  return roundStat(def.stat, (base + rng.next() * def.max) * RARITY_MULT[rarity]);
}

function affixesFor(def: AffixDef): boolean {
  void def;
  return true;
}

/** Afixos que podem sair nesta base (respeita os slots de cada afixo). */
export function affixPoolFor(base: ItemBaseDef): AffixDef[] {
  const slotKey: Slot | 'ring' = base.slot;
  return AFFIXES.filter((a) => {
    if (!affixesFor(a)) return false;
    if (!a.slots) return true;
    return a.slots.some((s) => s === slotKey || (s === 'ring' && slotKey.startsWith('ring')));
  });
}

/** Faixa [mín, máx] que o afixo pode sortear neste nível e raridade (coleção). */
export function affixRange(def: AffixDef, ilvl: number, rarity: Rarity): [number, number] {
  const base = def.min + def.perIlvl * ilvl;
  return [roundStat(def.stat, base * RARITY_MULT[rarity]), roundStat(def.stat, (base + def.max) * RARITY_MULT[rarity])];
}

/** Sorteia os afixos de um item (sem stat repetido; respeita slots da base). */
/** quanto um afixo "favorecido" (resistência do bioma) pesa a mais no sorteio */
export const FAVORED_WEIGHT = 6;

export function rollAffixes(
  rng: Rng, base: ItemBaseDef, ilvl: number, count: number, favored: ReadonlySet<StatKey> = new Set(),
  rarity: Rarity = 'legendary',
): { stat: StatKey; value: number }[] {
  const pool = affixPoolFor(base);
  const out: { stat: StatKey; value: number }[] = [];
  // nenhum atributo repete no item: nem entre afixos, nem com o principal
  const usedStats = new Set<StatKey>([base.mainStat]);
  let guard = 0;
  while (out.length < count && guard < 100) {
    guard++;
    const def = rng.weighted(pool, pool.map((a) => a.weight * (favored.has(a.stat) ? FAVORED_WEIGHT : 1)));
    if (usedStats.has(def.stat)) continue;
    usedStats.add(def.stat);
    out.push({ stat: def.stat, value: rollAffixValue(def, ilvl, rng, rarity) });
  }
  return out;
}

/** Atributo principal: comum Nv1 do item (set × tipo) × curva de nível × escala da raridade.
 *  Dano/vida/armadura usam level100 + mainScale; % e sorte usam pctLevel100 + pctScale. */
export function mainStatValue(base: ItemBaseDef, ilvl: number, rarity: Rarity, set: string): number {
  const pct = isPctStat(base.mainStat);
  return roundStat(base.mainStat, common1Of(base, set) * levelMult(ilvl, pct) * rarityScale(base.mainStat, rarity));
}

export interface GenerateOpts {
  ilvl: number;
  rarity: Rarity;
  /** restringe o slot (ex.: o baú promete um tipo); null = qualquer */
  slot?: Slot | null;
  /** bases que NÃO podem sair (bônus da trinca nunca repete as 3 da trinca) */
  excludeBases?: readonly string[];
  /** afixos extras além do padrão da raridade (bônus de baú raro) */
  affixBonus?: number;
  /** stats com mais chance de sair como afixo (resistências do bioma) */
  favored?: ReadonlySet<StatKey>;
  /** set do item; omitido = sorteia um entre `sets` (ou entre todos) */
  set?: string;
  /** sets possíveis (os liberados na fase) */
  sets?: readonly SetDef[];
  /** peso de cada set no sorteio (id → peso); omitido = todos iguais */
  setWeights?: Readonly<Record<string, number>>;
}

export function generateItem(rng: Rng, opts: GenerateOpts): ItemInstance {
  const bases: ItemBaseDef[] = (opts.slot ? basesForSlot(opts.slot) : ITEM_BASES)
    .filter((b) => !opts.excludeBases?.includes(b.id));
  const base = rng.pick(bases.length ? bases : ITEM_BASES);

  const affixCount = Math.min(4, LOOT.affixesByRarity[opts.rarity] + (opts.affixBonus ?? 0));
  const affixes = rollAffixes(rng, base, opts.ilvl, affixCount, opts.favored, opts.rarity);

  // id derivado do próprio rng (determinístico por baú/sessão, sem contador global)
  const pool = setsForRarity(opts.rarity, opts.sets?.length ? opts.sets : SETS);
  const set = opts.set ?? rng.weighted(pool, pool.map((s) => opts.setWeights?.[s.id] ?? 1)).id;

  const mainValue = mainStatValue(base, opts.ilvl, opts.rarity, set);

  const id = `itm_${Math.floor(rng.next() * 1e9).toString(36)}${Math.floor(rng.next() * 1e9).toString(36)}`;

  return {
    id,
    base: base.id,
    set,
    slot: base.slot === 'ring' ? 'ring1' : base.slot, // ring1/ring2 resolvido ao equipar
    ilvl: opts.ilvl,
    rarity: opts.rarity,
    mainStat: { stat: base.mainStat, value: mainValue },
    affixes,
    locked: false,
  };
}

/** "Poder" do item pra comparação/auto-equip. */
export function itemPower(item: ItemInstance): number {
  const values = [item.mainStat, ...item.affixes];
  return itemScore(values);
}

/** Slots que aceitam a base de um item ('ring' → ring1/ring2). */
export function acceptableSlots(item: ItemInstance): Slot[] {
  const base = ITEM_BASES.find((b) => b.id === item.base);
  if (!base) return [];
  if (base.slot === 'ring') return ['ring1', 'ring2'];
  return [base.slot];
}

export function itemName(item: ItemInstance): string {
  const base = ITEM_BASES.find((b) => b.id === item.base);
  return ITEM_NAMES[`${item.set}_${base?.art ?? item.base}`] ?? `${base ? base.name : item.base} ${setById(item.set).name}`;
}
/** Chave em meta.stats do sprite já obtido (set + arte do tipo): coleção do menu. */
export function foundKey(item: { base: string; set: string }): string {
  const art = ITEM_BASES.find((b) => b.id === item.base)?.art ?? item.base;
  return `found_${item.set}_${art}`;
}

/** Chave em meta.stats com o nº de abates do monstro: coleção do menu. */
export function killKey(enemyId: string): string {
  return `kill_${enemyId}`;
}
