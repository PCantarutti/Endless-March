// ─────────────────────────────────────────────────────────────────────────────
// Etapa 6 — balanceamento do loot:
// 1. item de baú nunca sai acima do iLevel da fase onde o baú caiu;
// 2. valor de venda/desmanche escala forte com a raridade (curva íngreme).
// ─────────────────────────────────────────────────────────────────────────────

import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { rollChestLoot } from '../core/loot';
import { LOOT, itemValue, sellValue, dismantleValue, chestIlvlCap, chestIlvlRange } from '../config/loot';
import { RARITY_ORDER } from '../core/types';
import type { Rarity } from '../core/types';

describe('Teto de ilvl por fase do baú (rampa até 100 na fase 115)', () => {
  it('a rampa cresce com a fase e tetos em 100 a partir da fase 115', () => {
    expect(chestIlvlCap(1)).toBe(1);
    expect(chestIlvlCap(12)).toBe(10);
    expect(chestIlvlCap(57)).toBe(50); // meio da rampa
    expect(chestIlvlCap(114)).toBe(99);
    expect(chestIlvlCap(115)).toBe(100);
    expect(chestIlvlCap(500)).toBe(100); // ∞ sempre no teto
    // monotonicidade: nunca diminui, nunca passa do teto
    let prev = 0;
    for (let s = 1; s <= 300; s++) {
      const cap = chestIlvlCap(s);
      expect(cap).toBeGreaterThanOrEqual(prev);
      expect(cap).toBeLessThanOrEqual(100);
      prev = cap;
    }
  });

  it('itens saem na faixa [teto - 10, teto] da sua fase, cobrindo a faixa', () => {
    expect(chestIlvlRange(120)).toEqual([90, 100]);
    expect(chestIlvlRange(5)).toEqual([1, 4]);
    const rng = new Rng('teto-ilvl');
    for (const stage of [1, 5, 17, 42, 115, 120, 250]) {
      const [lo, hi] = chestIlvlRange(stage);
      const seen = new Set<number>();
      for (const kind of ['common', 'rare'] as const) {
        for (let i = 0; i < 200; i++) {
          for (const item of rollChestLoot(rng, kind, stage)) {
            expect(item.ilvl).toBeGreaterThanOrEqual(lo);
            expect(item.ilvl).toBeLessThanOrEqual(hi);
            seen.add(item.ilvl);
          }
        }
      }
      expect(seen.has(lo) && seen.has(hi)).toBe(true);
    }
  });

  it('knobs da rampa no config (decisão de balanceamento)', () => {
    expect(LOOT.ilvlCap.max).toBe(100);
    expect(LOOT.ilvlCap.fullStage).toBe(115);
  });
});

describe('Valor de venda/desmanche por raridade', () => {
  it('curva íngreme: cada raridade vale claramente mais que a anterior', () => {
    for (let i = 1; i < RARITY_ORDER.length; i++) {
      const low = sellValue(50, RARITY_ORDER[i - 1] as Rarity);
      const high = sellValue(50, RARITY_ORDER[i] as Rarity);
      // salto mínimo entre raridades vizinhas: ≥ 60% a mais
      expect(high).toBeGreaterThanOrEqual(low * 1.6);
    }
  });

  it('lendário vale ~11x o comum no mesmo ilvl (antes eram só 4,2x)', () => {
    const common = itemValue(100, 'common');
    const legendary = itemValue(100, 'legendary');
    expect(legendary / common).toBeGreaterThan(10);
  });

  it('raridades altas ganharam mais que as baixas vs. a curva antiga', () => {
    const oldMult = (r: Rarity): number => 1 + RARITY_ORDER.indexOf(r) * 0.8;
    for (const r of RARITY_ORDER) {
      const novo = itemValue(20, r as Rarity) / (20 + 6);
      const antigo = oldMult(r as Rarity);
      // comum/incomum parecidos ou melhores; as altas bem melhores
      expect(novo).toBeGreaterThanOrEqual(antigo * (RARITY_ORDER.indexOf(r) >= 2 ? 1.3 : 0.9));
    }
  });

  it('venda e desmanche subiram em relação às frações antigas (0.5/0.7)', () => {
    expect(LOOT.sellFraction).toBeGreaterThan(0.5);
    expect(LOOT.dismantleFraction).toBeGreaterThan(0.7);
    // desmanche sempre paga mais que a venda
    for (const r of RARITY_ORDER) {
      expect(dismantleValue(33, r as Rarity)).toBeGreaterThan(sellValue(33, r as Rarity));
    }
  });

  it('preço do lendário: nível 1 = 2.000, nível 100 = 120.000, sobe a cada nível', () => {
    expect(sellValue(1, 'legendary')).toBe(2000);
    expect(sellValue(100, 'legendary')).toBe(120000);
    for (const r of RARITY_ORDER) {
      for (let l = 2; l <= 100; l++) expect(sellValue(l, r as Rarity)).toBeGreaterThan(sellValue(l - 1, r as Rarity));
    }
  });

  it('valor mínimo de venda segue positivo em qualquer item', () => {
    for (const r of RARITY_ORDER) {
      expect(sellValue(1, r as Rarity)).toBeGreaterThanOrEqual(1);
    }
  });
});