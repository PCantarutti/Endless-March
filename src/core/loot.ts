// ─────────────────────────────────────────────────────────────────────────────
// Loot de baús: raridade por tabela + ilvl da fase + geração dos itens.
// Determinístico: mesmo rng (fork do id do baú) → mesmo loot, sempre.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rng } from './rng';
import type { BossSpecial, ChestKind, ItemInstance, Rarity, ResistKind, StatKey } from './types';
import { RARITY_ORDER } from './types';
import { LOOT, chestIlvlRange } from '../config/loot';
import { generateItem, rollRarity } from './items';
import { RES_STAT } from './formulas';
import { getStageDef } from './stageGen';
import { biomeById } from '../data/biomes';
import { enemyById } from '../data/enemies';
import { setPool, type SetDef } from '../data/sets';
import { BIOMES } from '../data/biomes';
import { isEndless, stageInfo } from './stageGen';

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

/** Sets liberados numa fase (bioma dela e anteriores no mapa; no ∞, todos) e
 *  o peso de cada um (os do bioma da fase pesam mais). */
export function setsForStage(stage: number): { sets: SetDef[]; setWeights: Record<string, number> } {
  const order = BIOMES.map((b) => b.id);
  const reached = isEndless(stage) ? order.length - 1 : stageInfo(stage).biomeIndex;
  const pool = setPool(order, reached, getStageDef(stage).biomeId);
  return { sets: pool.map((p) => p.set), setWeights: Object.fromEntries(pool.map((p) => [p.set.id, p.weight])) };
}

/**
 * Raridade do item do baú, só entre as que algum set liberado aceita (assim
 * nunca sai, por ex., item Lendário de um set que só cai Comum). Usa os pesos
 * do baú; a raridade mínima do baú vale se algum set aceitar, senão fica a
 * maior raridade aceita.
 */
export function rollChestRarity(
  rng: Rng, weights: Record<Rarity, number>, minRarity: Rarity | null, sets: readonly SetDef[],
  /** pesos zeram todas as aceitas: a mais ALTA (faixa garantida do lendário) em vez da mais baixa */
  fallbackHighest = false,
): Rarity {
  const accepted = new Set(sets.flatMap((s) => s.rarities));
  if (!accepted.size) return rollRarity(rng, weights, minRarity); // nenhum set restringe nada
  const min = minRarity ? RARITY_ORDER.indexOf(minRarity) : 0;
  let cands = RARITY_ORDER.filter((r, i) => accepted.has(r) && i >= min);
  if (!cands.length) cands = [RARITY_ORDER.filter((r) => accepted.has(r)).pop()!];
  const w = cands.map((r) => weights[r] ?? 0);
  // os pesos do baú zeram todas as aceitas (ex.: baú raro numa fase só de comuns): a mais baixa
  if (!w.some((x) => x > 0)) return fallbackHighest ? cands[cands.length - 1] : cands[0];
  return rng.weighted(cands, w);
}

/** Pesos de raridade com a sorte aplicada (cada nível de raridade pesa mais). */
export function luckWeights(weights: Record<Rarity, number>, luck: number): Record<Rarity, number> {
  if (!(luck > 0)) return weights;
  const f = 1 + luck * LOOT.luck.rarityPerPoint;
  return Object.fromEntries(RARITY_ORDER.map((r, i) => [r, (weights[r] ?? 0) * Math.pow(f, i)])) as Record<Rarity, number>;
}

/** Chance de uma faixa do baú lendário repetir a cor da faixa anterior (com teto). */
export function trincaRepeatChance(luck: number): number {
  return Math.min(LOOT.luck.trincaRepeatCap, Math.max(0, luck) * LOOT.luck.trincaRepeatPerPoint);
}

/** Trinca: as 3 faixas do lendário com a mesma raridade (o 4º item é o bônus). */
export function isTrinca(items: readonly ItemInstance[]): boolean {
  return items.length >= 3 && items[0].rarity === items[1].rarity && items[1].rarity === items[2].rarity;
}

/** force: só dev — as 3 faixas do lendário nesta raridade (testar a trinca). */
export function rollChestLoot(rng: Rng, kind: ChestKind, stage: number, force?: Rarity, luck = 0): ItemInstance[] {
  // faixa por fase: teto em rampa linear até nível 100 na fase 115, piso 10
  // níveis abaixo (config/loot.ts); cada item sorteia o seu
  const [ilvlMin, ilvlMax] = chestIlvlRange(stage);
  const items: ItemInstance[] = [];
  const favored = resistsForStage(stage);
  const { sets, setWeights } = setsForStage(stage);
  if (kind === 'legendary') {
    // 1 item por faixa (armas / armaduras / relíquias), na ordem das faixas
    const L = LOOT.legendary;
    const accepted = new Set(sets.flatMap((s) => s.rarities));
    let prev: Rarity | null = null;
    for (const reel of L.reels) {
      // sorte de trinca: chance de repetir a cor da faixa anterior, se esta faixa
      // aceita essa raridade (a faixa 3 só repete épico/lendário). Sorteio extra só
      // com sorte > 0 (sem sorte, a sequência do rng é a mesma de sempre).
      const canRepeat: boolean = !force && prev !== null && luck > 0 && (reel.rarityWeights[prev] ?? 0) > 0
        && (!accepted.size || accepted.has(prev));
      const repeat: boolean = canRepeat && rng.next() < trincaRepeatChance(luck);
      const rarity: Rarity = force ?? (repeat && prev ? prev : rollChestRarity(rng, luckWeights(reel.rarityWeights, luck), null, sets, true));
      prev = rarity;
      items.push(generateItem(rng, {
        ilvl: rng.int(ilvlMin, ilvlMax), rarity, slot: reel.slots.length ? rng.pick(reel.slots) : null,
        affixBonus: L.affixBonus, favored, sets, setWeights,
      }));
    }
    // trinca → bônus: mesma raridade, nível máximo, nunca uma das 3 bases da trinca
    if (L.trincaBonus && isTrinca(items)) {
      items.push(generateItem(rng, {
        ilvl: ilvlMax, rarity: items[0].rarity, excludeBases: items.map((i) => i.base),
        affixBonus: L.affixBonus, favored, sets, setWeights,
      }));
    }
    return items;
  }
  const table = LOOT.chest[kind];
  for (let i = 0; i < table.items; i++) {
    const rarity = rollChestRarity(rng, luckWeights(table.rarityWeights, luck), table.minRarity, sets);
    items.push(generateItem(rng, {
      ilvl: rng.int(ilvlMin, ilvlMax),
      rarity,
      affixBonus: table.affixBonus,
      favored,
      sets,
      setWeights,
    }));
  }
  return items;
}