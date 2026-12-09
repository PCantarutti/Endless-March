import { describe, it, expect } from 'vitest';
import { ITEM_BASES } from '../data/items';
import { foundKey, killKey } from '../core/items';

describe('coleção do menu', () => {
  it('bases que dividem a mesma arte contam como um item só', () => {
    const shared = ITEM_BASES.find((b) => ITEM_BASES.some((o) => o !== b && o.art === b.art));
    if (!shared) return; // sem arte compartilhada hoje: nada a checar
    const other = ITEM_BASES.find((o) => o !== shared && o.art === shared.art)!;
    expect(foundKey({ base: shared.id, set: 'ferro' })).toBe(foundKey({ base: other.id, set: 'ferro' }));
  });

  it('chaves ficam no formato que a tela lê', () => {
    expect(foundKey({ base: ITEM_BASES[0].id, set: 'ferro' })).toBe(`found_ferro_${ITEM_BASES[0].art}`);
    expect(killKey('slime_green')).toBe('kill_slime_green');
  });
});

describe('faixa dos atributos aleatórios', () => {
  it('mín ≤ máx e cresce com o nível', async () => {
    const { AFFIXES } = await import('../data/affixes');
    const { affixRange } = await import('../core/items');
    for (const a of AFFIXES) {
      const [lo1, hi1] = affixRange(a, 1, 'legendary');
      const [lo100] = affixRange(a, 100, 'legendary');
      expect(lo1).toBeLessThanOrEqual(hi1);
      expect(lo100).toBeGreaterThanOrEqual(lo1);
    }
  });
});

describe('atributo principal dos itens', () => {
  it('nenhum item sai com atributo principal 0 (nível 1, raridades do set)', async () => {
    const { SETS } = await import('../data/sets');
    const { mainStatValue } = await import('../core/items');
    const zero: string[] = [];
    for (const set of SETS) for (const b of ITEM_BASES) for (const r of set.rarities) {
      if (mainStatValue(b, 1, r, set.id) <= 0) zero.push(`${set.id}_${b.id} ${r}`);
    }
    expect(zero).toEqual([]);
  });
});
