// ─────────────────────────────────────────────────────────────────────────────
// Geração de itens: base + ilvl → atributo principal; raridade → nº de
// afixos (0-4) sorteados sem repetição de stat. Determinística via Rng.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rng } from './rng';
import type { ItemInstance, Rarity, Slot, StatKey } from './types';
import { RARITY_ORDER } from './types';
import { ITEM_BASES, basesForSlot, type ItemBaseDef } from '../data/items';
import { AFFIXES, type AffixDef } from '../data/affixes';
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

/** Velocidade de movimento escala com a raridade: só lendários nível 100 com
 *  sorteio máximo somam +200% (amuleto 80% + botas 60% + anéis 30% + 30%). */
export const MOVE_RARITY: Record<Rarity, number> = { common: 0.6, uncommon: 0.7, rare: 0.8, epic: 0.9, legendary: 1 };

function rollAffixValue(def: AffixDef, ilvl: number, rng: Rng, rarity: Rarity = 'legendary'): number {
  const base = def.min + def.perIlvl * ilvl;
  const value = (base + rng.next() * def.max) * (def.stat === 'moveSpeed' ? MOVE_RARITY[rarity] : 1);
  // arredonda conforme a magnitude do stat (crítico 1 casa decimal, dano inteiro)
  return def.stat === 'critChance' || def.stat === 'dodge' || def.stat === 'lifeSteal' || def.stat === 'chestChance'
    ? Math.round(value * 10) / 10
    : Math.round(value);
}

function affixesFor(def: AffixDef): boolean {
  void def;
  return true;
}

/** Sorteia os afixos de um item (sem stat repetido; respeita slots da base). */
/** quanto um afixo "favorecido" (resistência do bioma) pesa a mais no sorteio */
export const FAVORED_WEIGHT = 6;

export function rollAffixes(
  rng: Rng, base: ItemBaseDef, ilvl: number, count: number, favored: ReadonlySet<StatKey> = new Set(),
  rarity: Rarity = 'legendary',
): { stat: StatKey; value: number }[] {
  const slotKey: Slot | 'ring' = base.slot;
  const pool = AFFIXES.filter((a) => {
    if (!affixesFor(a)) return false;
    if (!a.slots) return true;
    return a.slots.some((s) => s === slotKey || (s === 'ring' && slotKey.startsWith('ring')));
  });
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

export interface GenerateOpts {
  ilvl: number;
  rarity: Rarity;
  /** restringe o slot (ex.: o baú promete um tipo); null = qualquer */
  slot?: Slot | null;
  /** afixos extras além do padrão da raridade (bônus de baú raro) */
  affixBonus?: number;
  /** stats com mais chance de sair como afixo (resistências do bioma) */
  favored?: ReadonlySet<StatKey>;
}

export function generateItem(rng: Rng, opts: GenerateOpts): ItemInstance {
  const bases: ItemBaseDef[] = opts.slot
    ? basesForSlot(opts.slot)
    : ITEM_BASES;
  const base = rng.pick(bases.length ? bases : ITEM_BASES);

  const mainValue =
    base.mainStat === 'critChance' || base.mainStat === 'dodge' || base.mainStat === 'lifeSteal' || base.mainStat === 'chestChance'
      ? Math.round((base.base + base.perIlvl * opts.ilvl) * 10) / 10
      : Math.round((base.base + base.perIlvl * opts.ilvl) * (base.mainStat === 'moveSpeed' ? MOVE_RARITY[opts.rarity] : 1));

  const affixCount = Math.min(4, LOOT.affixesByRarity[opts.rarity] + (opts.affixBonus ?? 0));
  const affixes = rollAffixes(rng, base, opts.ilvl, affixCount, opts.favored, opts.rarity);

  // id derivado do próprio rng (determinístico por baú/sessão, sem contador global)
  const id = `itm_${Math.floor(rng.next() * 1e9).toString(36)}${Math.floor(rng.next() * 1e9).toString(36)}`;

  return {
    id,
    base: base.id,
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
  return base ? base.name : item.base;
}