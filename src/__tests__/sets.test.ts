import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { generateItem, itemName } from '../core/items';
import { ITEM_BASES, ITEM_NAMES } from '../data/items';
import { equipmentBonus } from '../core/formulas';
import { emptyEquipment, type ItemInstance, type Slot } from '../core/types';
import { setById, setBonuses, homeBiomeWeight, SETS } from '../data/sets';
import { rollChestLoot, setsForStage } from '../core/loot';
import { BIOMES } from '../data/biomes';
import { firstStageOfBiome } from '../core/stageGen';

describe('Sets de itens', () => {
  it('bônus liga com 2/4/6 peças do mesmo set', () => {
    const rng = new Rng('sets');
    const eq: Record<Slot, ItemInstance | null> = emptyEquipment();
    const slots: Slot[] = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots'];
    const glacial = setById('glacial');
    const bonusOf = (stat: string) => (equipmentBonus(eq) as Record<string, number>)[stat] ?? 0;
    slots.forEach((slot, i) => {
      const it = generateItem(rng, { ilvl: 1, rarity: i % 2 ? 'epic' : 'legendary', slot, set: 'glacial' });
      eq[slot] = { ...it, mainStat: { stat: 'damage', value: 0 }, affixes: [] };
      const n = i + 1;
      for (const b of glacial.bonuses) {
        const expected = glacial.bonuses.filter((x) => x.stat === b.stat && n >= x.pieces).reduce((a, x) => a + x.value, 0);
        expect(bonusOf(b.stat), `${n} peças, ${b.stat}`).toBe(expected);
      }
    });
  });

  it('peças abaixo de épico não contam no bônus de set', () => {
    const rng = new Rng('sets-raridade');
    const eq: Record<Slot, ItemInstance | null> = emptyEquipment();
    const slots: Slot[] = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots'];
    for (const slot of slots) {
      const it = generateItem(rng, { ilvl: 1, rarity: 'rare', slot, set: 'glacial' });
      eq[slot] = { ...it, mainStat: { stat: 'damage', value: 0 }, affixes: [] };
    }
    expect(setBonuses(Object.values(eq))).toEqual([]);
    eq.weapon = { ...eq.weapon!, rarity: 'epic' };
    eq.helm = { ...eq.helm!, rarity: 'legendary' };
    expect(setBonuses(Object.values(eq))).toEqual([setById('glacial').bonuses[0]]);
  });

  it('baú só solta sets do bioma da fase e de biomas anteriores; o da fase pesa mais', () => {
    const order = BIOMES.map((x) => x.id);
    const swamp = order.indexOf('swamp');
    const stage = firstStageOfBiome(swamp);
    const { sets, setWeights } = setsForStage(stage);
    // liberados: bioma ≤ pântano no mapa
    for (const st of SETS) {
      const unlocked = order.indexOf(st.biome) <= swamp;
      expect(sets.some((x) => x.id === st.id), st.id).toBe(unlocked);
      if (unlocked) expect(setWeights[st.id]).toBe(st.biome === 'swamp' ? homeBiomeWeight() : 1);
    }
    // baús: nunca set de bioma à frente; os do pântano saem mais que a média
    const rng = new Rng('bioma');
    const count = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      for (const it of rollChestLoot(rng, 'common', stage)) {
        expect(order.indexOf(setById(it.set).biome), it.set).toBeLessThanOrEqual(swamp);
        count.set(it.set, (count.get(it.set) ?? 0) + 1);
      }
    }
    const home = SETS.filter((x) => x.biome === 'swamp').map((x) => count.get(x.id) ?? 0);
    const others = sets.filter((x) => x.biome !== 'swamp').map((x) => count.get(x.id) ?? 0);
    const avg = (xs: number[]): number => xs.reduce((a, x) => a + x, 0) / xs.length;
    if (homeBiomeWeight() > 1) expect(avg(home)).toBeGreaterThan(avg(others));
    // primeira fase: só os sets da floresta
    for (const st of setsForStage(1).sets) expect(st.biome).toBe('forest');
  });

  it('baú nunca solta raridade que o set não aceita (sorteia só raridades dos sets liberados)', () => {
    const rng = new Rng('raridade-bau');
    for (const stage of [1, 20, 50, 80, 110, 130]) {
      const accepted = new Set(setsForStage(stage).sets.flatMap((x) => x.rarities));
      for (let i = 0; i < 300; i++) {
        for (const kind of ['common', 'rare'] as const) {
          for (const it of rollChestLoot(rng, kind, stage)) {
            expect(setById(it.set).rarities, `fase ${stage} ${it.set}`).toContain(it.rarity);
            expect(accepted.has(it.rarity)).toBe(true);
          }
        }
      }
    }
  });

  it('todo item (tipo × set) tem nome próprio', () => {
    for (const s of SETS) for (const b of ITEM_BASES) expect(ITEM_NAMES[`${s.id}_${b.art}`], `${s.id}_${b.art}`).toBeTruthy();
    const it = generateItem(new Rng('nome'), { ilvl: 1, rarity: 'common', slot: 'chest', set: 'andarilho' });
    expect(itemName({ ...it, base: 'cota' })).toBe('Cota Enferrujada');
  });

  it('set só cai nas raridades permitidas', () => {
    const forest = SETS.filter((s) => s.biome === 'forest');
    const saved = forest.map((s) => s.rarities);
    forest[0].rarities = ['legendary'];
    try {
      const rng = new Rng('raridade-set');
      for (let i = 0; i < 300; i++) {
        const it = generateItem(rng, { ilvl: 5, rarity: 'common', sets: forest });
        expect(it.set).toBe(forest[1].id);
        const leg = generateItem(rng, { ilvl: 5, rarity: 'legendary', sets: [forest[0]] });
        expect(leg.set).toBe(forest[0].id);
      }
    } finally {
      forest.forEach((s, i) => { s.rarities = saved[i]; });
    }
  });


});
