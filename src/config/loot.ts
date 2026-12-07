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

  /** ilvl do item = fase + bônus (sorteado por baú) */
  ilvlBonusMax: 2,

  /** venda: fração do "valor" do item (valor = ilvl * raridade) */
  sellFraction: 0.5,
  /** desmanche: devolve um pouco mais que a venda (material) */
  dismantleFraction: 0.7,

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

/** Valor base de um item (usado pra venda/desmanche/comparação rápida). */
export function itemValue(ilvl: number, rarity: Rarity): number {
  const rarityIdx = ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(rarity);
  return Math.round((ilvl + 5) * (1 + rarityIdx * 0.8));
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