// ─────────────────────────────────────────────────────────────────────────────
// Loot de baús: raridade por tabela + ilvl da fase + geração dos itens.
// Determinístico: mesmo rng (fork do id do baú) → mesmo loot, sempre.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rng } from './rng';
import type { BossSpecial, ItemInstance, ResistKind, StatKey } from './types';
import { LOOT, chestIlvlRange } from '../config/loot';
import { generateItem, rollRarity } from './items';
import { RES_STAT } from './formulas';
import { getStageDef } from './stageGen';
import { biomeById } from '../data/biomes';
import { enemyById } from '../data/enemies';

/** efeito negativo de cada ataque/especial (o que dá pra resistir) */
const ATTACK_EFFECT: Partial<Record<string, ResistKind[]>> = {
  poison: ['poison'], bleed: ['bleed'], stun: ['stun'], burn: ['burn'], chill: ['chill'],
};
const SPECIAL_EFFECT: Partial<Record<BossSpecial, ResistKind[]>> = {
  plague: ['poison', 'bleed'], quake: ['stun'], inferno: ['burn'], frostNova: ['chill'],
  iceRain: ['chill'], meteor: ['burn'], acidRain: ['poison'], lightning: ['stun'],
};

/** Resistências contra os efeitos que os inimigos do bioma da fase aplicam. */
export function resistsForStage(stage: number): Set<StatKey> {
  const biome = biomeById(getStageDef(stage).biomeId);
  const out = new Set<StatKey>();
  for (const id of [...biome.enemyPool, biome.bossId]) {
    const def = enemyById(id);
    const kinds = [...(ATTACK_EFFECT[def.attack] ?? []), ...(def.specials ?? []).flatMap((s) => SPECIAL_EFFECT[s] ?? [])];
    for (const k of kinds) out.add(RES_STAT[k]);
  }
  return out;
}

export function rollChestLoot(rng: Rng, kind: 'common' | 'rare', stage: number): ItemInstance[] {
  const table = LOOT.chest[kind];
  // faixa por fase: teto em rampa linear até nível 100 na fase 115, piso 10
  // níveis abaixo (config/loot.ts); cada item sorteia o seu
  const [ilvlMin, ilvlMax] = chestIlvlRange(stage);
  const items: ItemInstance[] = [];
  const favored = resistsForStage(stage);
  for (let i = 0; i < table.items; i++) {
    const rarity = rollRarity(rng, table.rarityWeights as never, table.minRarity);
    items.push(generateItem(rng, {
      ilvl: rng.int(ilvlMin, ilvlMax),
      rarity,
      affixBonus: table.affixBonus,
      favored,
    }));
  }
  return items;
}