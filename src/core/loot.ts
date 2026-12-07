// ─────────────────────────────────────────────────────────────────────────────
// Loot de baús: raridade por tabela + ilvl da fase + geração dos itens.
// Determinístico: mesmo rng (fork do id do baú) → mesmo loot, sempre.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rng } from './rng';
import type { ItemInstance } from './types';
import { LOOT } from '../config/loot';
import { generateItem, rollRarity } from './items';

export function rollChestLoot(rng: Rng, kind: 'common' | 'rare', stage: number): ItemInstance[] {
  const table = LOOT.chest[kind];
  const ilvlBase = stage + rng.int(0, LOOT.ilvlBonusMax);
  const items: ItemInstance[] = [];
  for (let i = 0; i < table.items; i++) {
    const rarity = rollRarity(rng, table.rarityWeights as never, table.minRarity);
    items.push(generateItem(rng, {
      ilvl: ilvlBase,
      rarity,
      affixBonus: table.affixBonus,
    }));
  }
  return items;
}