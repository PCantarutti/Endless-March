// ─────────────────────────────────────────────────────────────────────────────
// Tabela de loot: pesos de raridade por tipo de baú, afixos por raridade,
// valores de venda/desmanche e custo de expandir inventário.
// Tudo balanceável aqui, sem tocar no código.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rarity } from '../core/types';

export interface ChestTable {
  /** quantos itens o baú solta */
  items: number;
  /** pesos de raridade (0 = impossível) */
  rarityWeights: Record<Rarity, number>;
  /** raridade mínima garantida (itens abaixo são promovidos) */
  minRarity: Rarity | null;
  /** afixos extras além do padrão da raridade */
  affixBonus: number;
}

export const LOOT = {
  chest: {
    /** baú comum (3% por kill): favorece comum/incomum, chance mínima de épico */
    common: {
      items: 1,
      rarityWeights: { common: 58, uncommon: 30, rare: 9, epic: 2.5, legendary: 0.5 },
      minRarity: null,
      affixBonus: 0,
    } satisfies ChestTable,
    /** baú raro (garantido no fim da fase): mínimo incomum, épico real, lendário pequeno */
    rare: {
      items: 2,
      rarityWeights: { common: 0, uncommon: 52, rare: 30, epic: 13, legendary: 5 },
      minRarity: 'uncommon',
      affixBonus: 1,
    } satisfies ChestTable,
  },

  /** afixos por raridade (0 a 4) */
  affixesByRarity: {
    common: 0,
    uncommon: 1,
    rare: 2,
    epic: 3,
    legendary: 4,
  } as Record<Rarity, number>,

  /** teto do iLevel dos itens de baú: cresce com a fase até o máximo.
   *  Rampa linear: fase 1 → nível 1, fase `fullStage` (115) → nível `max` (100);
   *  a partir daí (incluindo o ∞) todo baú solta o teto. Ver `chestIlvlCap`. */
  ilvlCap: { max: 100, fullStage: 115 },

  /** multiplicador de valor por raridade — curva íngreme de propósito:
   *  comum 1x → lendário 11x (antes era linear até 4,2x, e o lendário
   *  valia pouco mais que o épico na hora de vender) */
  rarityValueMult: {
    common: 1, uncommon: 2, rare: 3.6, epic: 6.5, legendary: 11,
  } as Record<Rarity, number>,

  /** venda: fração do "valor" do item (valor = base * raridade) */
  sellFraction: 0.55,
  /** desmanche: devolve um pouco mais que a venda (material) */
  dismantleFraction: 0.75,

  /** expansão de inventário */
  inventory: {
    startCapacity: 24,
    perPurchase: 4,
    baseCost: 150,
    costGrowth: 1.55,
  },

  /** prestígio (Etapa 5) — reservado */
  prestige: { minStage: 30 },
} as const;

/** Valor base de um item (usado pra venda/desmanche/comparação rápida).
 *  Base cresce com o ilvl; a raridade multiplica pela curva íngreme
 *  (rarityValueMult) — raridades altas valem muito mais na venda. */
export function itemValue(ilvl: number, rarity: Rarity): number {
  return Math.round((ilvl + 6) * LOOT.rarityValueMult[rarity]);
}

export function sellValue(ilvl: number, rarity: Rarity): number {
  return Math.max(1, Math.round(itemValue(ilvl, rarity) * LOOT.sellFraction));
}

export function dismantleValue(ilvl: number, rarity: Rarity): number {
  return Math.max(1, Math.round(itemValue(ilvl, rarity) * LOOT.dismantleFraction));
}

/** Custo da próxima expansão do inventário dado quantas já foram compradas. */
export function expandCost(purchases: number): number {
  return Math.round(LOOT.inventory.baseCost * Math.pow(LOOT.inventory.costGrowth, purchases));
}

/**
 * Nível máximo dos itens que um baú da fase `stage` pode soltar.
 * Rampa linear fase→nível: min(1, fase × max/fullStage), teto `max`.
 * Fase 115 (e tudo depois, incluindo o ∞) já solta nível 100.
 */
export function chestIlvlCap(stage: number): number {
  const { max, fullStage } = LOOT.ilvlCap;
  return Math.max(1, Math.min(max, Math.round((stage * max) / fullStage)));
}