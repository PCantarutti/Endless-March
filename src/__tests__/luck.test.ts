// Sorte: raridade melhor nos baús e chance extra de trinca no lendário (moderada).
import { describe, it, expect } from 'vitest';
import { LOOT } from '../config/loot';
import { luckWeights, rollChestLoot, isTrinca, trincaRepeatChance } from '../core/loot';
import { RARITY_ORDER, type Rarity } from '../core/types';
import { Rng } from '../core/rng';
import { computeHeroStats } from '../core/formulas';

const share = (w: Record<Rarity, number>, r: Rarity): number =>
  (w[r] ?? 0) / RARITY_ORDER.reduce((a, k) => a + (w[k] ?? 0), 0);

describe('Sorte nos baús', () => {
  it('sem sorte nada muda; com sorte o lendário sobe, mas sem explodir', () => {
    const base = LOOT.chest.rare.rarityWeights;
    expect(luckWeights(base, 0)).toBe(base);
    const l0 = share(base, 'legendary'), l100 = share(luckWeights(base, 100), 'legendary');
    expect(l100).toBeGreaterThan(l0 * 1.2);
    expect(l100).toBeLessThan(l0 * 1.8);
  });

  it('trinca: faixa seguinte repete a cor da anterior, com teto (faixas ainda podem diferir)', () => {
    expect(trincaRepeatChance(0)).toBe(0);
    expect(trincaRepeatChance(100)).toBeCloseTo(100 * LOOT.luck.trincaRepeatPerPoint);
    expect(trincaRepeatChance(100_000)).toBe(LOOT.luck.trincaRepeatCap);
    expect(LOOT.luck.trincaRepeatCap).toBeLessThan(0.6);
    const stats = (luck: number): { trinca: number; diff: number } => {
      let t = 0, d = 0;
      for (let i = 0; i < 4000; i++) {
        const items = rollChestLoot(new Rng(`t${luck}_${i}`), 'legendary', 120, undefined, luck);
        if (isTrinca(items)) t++;
        if (items[0].rarity !== items[1].rarity) d++;
      }
      return { trinca: t / 4000, diff: d / 4000 };
    };
    const s0 = stats(0), s150 = stats(150), smax = stats(200); // 200 ≈ sorte máxima real (repetição no teto)
    expect(s150.trinca).toBeGreaterThan(s0.trinca + 0.05);
    expect(smax.diff).toBeGreaterThan(0.3); // mesmo no teto, faixas 1 e 2 ainda diferem bastante
  });
});

describe('Agilidade', () => {
  it('dá velocidade de ataque mesmo com o teto de 60% já batido', () => {
    const attrs = { forca: 5, agilidade: 5, vitalidade: 5, sorte: 5 };
    const capped = { attackSpeed: 30 } as Record<string, number>;
    const low = computeHeroStats(attrs, 1, capped).attackSpeed;
    const high = computeHeroStats({ ...attrs, agilidade: 100 }, 1, capped).attackSpeed;
    expect(high / low).toBeCloseTo((1 + 100 * 0.002) / (1 + 5 * 0.002));
  });
});
