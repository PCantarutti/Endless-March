import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { generateItem, RARITY_MULT } from '../core/items';
import { baseById, MAIN_SCALE, PCT_SCALE, ITEM_BASES, ITEM_STATS, common1Of, levelMult, isPctStat, rarityScale } from '../data/items';
import { SETS } from '../data/sets';
import { RARITY_ORDER } from '../core/types';

describe('raridade escala os atributos', () => {
  it('principal = comum nível 1 × curva de nível × escala da raridade', () => {
    const rng = new Rng('rarity-scaling');
    for (const rarity of RARITY_ORDER) {
      for (let i = 0; i < 60; i++) {
        const item = generateItem(rng, { ilvl: 100, rarity });
        const b = baseById(item.base);
        const common = common1Of(b, item.set) * levelMult(100, isPctStat(b.mainStat));
        expect(Math.abs(item.mainStat.value - common * rarityScale(b.mainStat, rarity))).toBeLessThanOrEqual(0.5); // arredondamento
      }
    }
    // comum é a referência e a escala sobe com a raridade
    for (const scale of [MAIN_SCALE, PCT_SCALE]) {
      expect(scale.common).toBe(1);
      const s = RARITY_ORDER.map((r) => scale[r]);
      expect([...s].sort((a, b) => a - b)).toEqual(s);
    }
    // % escala mais devagar que dano/vida/armadura
    expect(PCT_SCALE.legendary).toBeLessThanOrEqual(MAIN_SCALE.legendary);
    expect(levelMult(100, true)).toBeLessThanOrEqual(levelMult(100));
  });

  it('curva de nível: nível 1 = 1×, linear até o nível 100', () => {
    expect(levelMult(1)).toBe(1);
    expect(levelMult(50) - levelMult(49)).toBeCloseTo(levelMult(100) - levelMult(99));
  });

  it('todo item (set × tipo) tem valor e ele vale só para aquele set', () => {
    for (const st of SETS) for (const b of ITEM_BASES) expect(ITEM_STATS[`${st.id}_${b.id}`], `${st.id}_${b.id}`).toBeGreaterThan(0);
    const saved = ITEM_STATS.glacial_espada;
    ITEM_STATS.glacial_espada = 3;
    try {
      const espada = baseById('espada');
      expect(common1Of(espada, 'glacial')).toBe(3);
      expect(common1Of(espada, 'osso')).toBe(ITEM_STATS.osso_espada);
    } finally {
      ITEM_STATS.glacial_espada = saved;
    }
  });

  it('afixos: lendário = teto, raridades menores são frações', () => {
    expect(RARITY_MULT.legendary).toBe(1);
    const m = RARITY_ORDER.map((r) => RARITY_MULT[r]);
    expect([...m].sort((a, b) => a - b)).toEqual(m);
  });
});
