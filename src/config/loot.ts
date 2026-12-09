// ─────────────────────────────────────────────────────────────────────────────
// Tabela de loot: pesos de raridade por tipo de baú, afixos por raridade,
// valores de venda/desmanche e custo de expandir inventário.
// Tudo balanceável aqui, sem tocar no código.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rarity, Slot } from '../core/types';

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
      items: 1, // baú raro: 1 item, mas raridade melhor
      // fim de fase garantido: sorte constante (menos depende de baú aleatório)
      rarityWeights: { common: 0, uncommon: 35, rare: 35, epic: 20, legendary: 10 },
      minRarity: 'uncommon',
      affixBonus: 1,
    } satisfies ChestTable,
  },

  /** baú lendário (fim de fase de chefão): 3 faixas, 1 item cada, de QUALQUER
   *  base (slots: [] = todas). A faixa 3 garante Épico+ (se algum set aceitar). */
  legendary: {
    affixBonus: 1,
    reels: [
      { slots: [] as Slot[], rarityWeights: { common: 0, uncommon: 15, rare: 45, epic: 30, legendary: 10 } },
      { slots: [] as Slot[], rarityWeights: { common: 0, uncommon: 15, rare: 45, epic: 30, legendary: 10 } },
      { slots: [] as Slot[], rarityWeights: { common: 0, uncommon: 0, rare: 0, epic: 62, legendary: 38 } },
    ] satisfies { slots: Slot[]; rarityWeights: Record<Rarity, number> }[],
    /** TRINCA: as 3 faixas com a mesma raridade → 4º item bônus, da mesma raridade,
     *  de qualquer base menos as 3 da trinca, no nível MÁXIMO que o baú da fase permite */
    trincaBonus: true,
    /** dev ("Trinca (teste)"): chance de a trinca forçada ser Épica (o resto, Lendária) */
    debugTrincaEpic: 0.7,
  },

  /** SORTE (atributo + afixos/anéis): só muda as CHANCES, decididas ao abrir o baú.
   *  - raridade: em toda faixa/baú, cada nível de raridade acima de comum tem o peso
   *    multiplicado por (1 + sorte × rarityPerPoint)^nível (incomum ^1 … lendário ^4);
   *  - trinca ("sorte sobre sorte"): no baú lendário, cada faixa depois da 1ª tem
   *    chance sorte × trincaRepeatPerPoint (teto trincaRepeatCap) de repetir a cor da
   *    faixa anterior; senão sorteia normalmente (o teto deixa espaço pra diferirem). */
  luck: { rarityPerPoint: 0.003, trincaRepeatPerPoint: 0.003, trincaRepeatCap: 0.45 },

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
  /** cada item sorteia o nível em [teto - ilvlSpread, teto] (mínimo 1):
   *  baú da fase 120 → itens nível 90 a 100 */
  ilvlSpread: 10,

  /** preço de VENDA no nível 1 por raridade. Mantém a curva íngreme
   *  (comum → lendário ≈ 11x; cada raridade ≈ 1,7–2x a anterior).
   *  Lendário: 2.000 no nível 1 → 120.000 no nível 100. */
  sellBase: {
    common: 180, uncommon: 360, rare: 650, epic: 1200, legendary: 2000,
  } as Record<Rarity, number>,
  /** preço de venda do LENDÁRIO no nível 100: define o crescimento por nível
   *  (exponencial: ×(120000/2000)^(1/99) ≈ ×1,0422 a cada nível, igual p/ todas) */
  legendarySellAt100: 120_000,

  /** venda: fração do "valor" do item (valor = base * raridade) */
  sellFraction: 0.55,
  /** desmanche: devolve um pouco mais que a venda (material) */
  dismantleFraction: 0.75,

  /** expansão de inventário */
  inventory: {
    startCapacity: 24,
    perPurchase: 4,
    baseCost: 2_000,
    costGrowth: 1.55,
  },

  /** prestígio (Etapa 5) — reservado */
  prestige: { minStage: 30 },
} as const;

/** Multiplicador de preço por nível acima do 1 (≈ 1,0422). */
export const SELL_GROWTH = Math.pow(LOOT.legendarySellAt100 / LOOT.sellBase.legendary, 1 / 99);

/** Preço de venda: base da raridade × crescimento exponencial por nível.
 *  Lendário: nível 1 = 2.000, nível 100 = 120.000. */
export function sellValue(ilvl: number, rarity: Rarity): number {
  const lvl = Math.max(1, ilvl);
  return Math.max(1, Math.round(LOOT.sellBase[rarity] * Math.pow(SELL_GROWTH, lvl - 1)));
}

/** Valor "cheio" do item (a venda paga `sellFraction` dele). */
export function itemValue(ilvl: number, rarity: Rarity): number {
  return Math.round(sellValue(ilvl, rarity) / LOOT.sellFraction);
}

/** Desmanche paga um pouco mais que a venda (mesma proporção de antes). */
export function dismantleValue(ilvl: number, rarity: Rarity): number {
  return Math.max(1, Math.round(sellValue(ilvl, rarity) * (LOOT.dismantleFraction / LOOT.sellFraction)));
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
export function chestIlvlRange(stage: number): [number, number] {
  const cap = chestIlvlCap(stage);
  return [Math.max(1, cap - LOOT.ilvlSpread), cap];
}

export function chestIlvlCap(stage: number): number {
  const { max, fullStage } = LOOT.ilvlCap;
  return Math.max(1, Math.min(max, Math.round((stage * max) / fullStage)));
}