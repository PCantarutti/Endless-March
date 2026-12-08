import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { generateItem, RARITY_MULT } from '../core/items';
import { baseById } from '../data/items';
import { RARITY_ORDER } from '../core/types';

describe('raridade escala os atributos', () => {
  it('principal = (base + porNível × ilvl) × multiplicador da raridade; lendário = teto', () => {
    const rng = new Rng('rarity-scaling');
    for (const rarity of RARITY_ORDER) {
      for (let i = 0; i < 60; i++) {
        const item = generateItem(rng, { ilvl: 100, rarity });
        const b = baseById(item.base);
        const full = b.base + b.perIlvl * 100;
        expect(Math.abs(item.mainStat.value - full * RARITY_MULT[rarity])).toBeLessThanOrEqual(0.5); // arredondamento
      }
    }
    expect(RARITY_MULT.legendary).toBe(1);
    // multiplicador sobe com a raridade
    const m = RARITY_ORDER.map((r) => RARITY_MULT[r]);
    expect([...m].sort((a, b) => a - b)).toEqual(m);
  });
});
