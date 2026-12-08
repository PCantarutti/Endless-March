// Cada tipo de item tem um papel: armas atacam, armaduras defendem/resistem,
// amuletos dão movimento/crítico, anéis dão utilidade.
import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { generateItem } from '../core/items';
import type { Slot, StatKey } from '../core/types';
import { computeHeroStats } from '../core/formulas';
import { BALANCE } from '../config/balance';

const ROLE: Record<string, StatKey[]> = {
  weapon: ['damage', 'damagePct', 'attackSpeed', 'lifeSteal', 'critChance', 'critMult'],
  armor: ['hp', 'armor', 'dodge', 'poisonRes', 'burnRes', 'chillRes', 'bleedRes', 'stunRes'],
  amulet: ['moveSpeed', 'critChance', 'critMult', 'xpGain', 'lifeSteal'],
  ring: ['goldFind', 'chestChance', 'luck', 'xpGain', 'moveSpeed'],
  boots: ['hp', 'armor', 'dodge', 'poisonRes', 'burnRes', 'chillRes', 'bleedRes', 'stunRes', 'moveSpeed'],
};
const roleOf = (slot: Slot): string =>
  slot === 'weapon' ? 'weapon' : slot === 'amulet' ? 'amulet' : slot.startsWith('ring') ? 'ring' : slot === 'boots' ? 'boots' : 'armor';

describe('Papel de cada tipo de item', () => {
  it('atributo principal e afixos respeitam o papel do slot', () => {
    const rng = new Rng('roles');
    for (const slot of ['weapon', 'helm', 'chest', 'gloves', 'boots', 'ring1', 'amulet'] as Slot[]) {
      for (let i = 0; i < 300; i++) {
        const item = generateItem(rng, { ilvl: 1 + (i % 100), rarity: 'legendary', slot });
        const allowed = ROLE[roleOf(slot)];
        for (const s of [item.mainStat, ...item.affixes]) expect(allowed, `${slot}: ${s.stat}`).toContain(s.stat);
      }
    }
  });

  it('só armaduras dão defesa e resistência; movimento só em amuleto, anéis e botas', () => {
    const rng = new Rng('roles-2');
    for (let i = 0; i < 2000; i++) {
      const item = generateItem(rng, { ilvl: 50, rarity: 'legendary' });
      const role = roleOf(item.slot);
      for (const s of [item.mainStat, ...item.affixes]) {
        if (ROLE.armor.includes(s.stat)) expect(['armor', 'boots']).toContain(role);
        if (s.stat === 'moveSpeed') expect(['amulet', 'ring', 'boots']).toContain(role);
      }
    }
  });
});

describe('Atributo único por item', () => {
  it('nenhum item repete atributo (principal ou afixo)', () => {
    const rng = new Rng('unique');
    for (let i = 0; i < 3000; i++) {
      const it = generateItem(rng, { ilvl: 1 + (i % 100), rarity: 'legendary', affixBonus: 1 });
      const stats = [it.mainStat, ...it.affixes].map((s) => s.stat);
      expect(new Set(stats).size, stats.join(',')).toBe(stats.length);
    }
  });
});

describe('Velocidade de movimento: teto e amuletos', () => {
  const moveOf = (it: ReturnType<typeof generateItem>): number =>
    [it.mainStat, ...it.affixes].filter((s) => s.stat === 'moveSpeed').reduce((a, s) => a + s.value, 0);
  const best = (rarity: 'legendary' | 'epic' | 'common', slot: Slot): number => {
    const rng = new Rng(`move-${rarity}-${slot}`);
    let max = 0;
    for (let i = 0; i < 8000; i++) max = Math.max(max, moveOf(generateItem(rng, { ilvl: 100, rarity, slot })));
    return max;
  };

  it('lendário nível 100: amuleto 80 + botas 60 + 2 anéis 30 = no máximo 200%', () => {
    const am = best('legendary', 'amulet'), bo = best('legendary', 'boots'), ri = best('legendary', 'ring1');
    expect(am).toBeLessThanOrEqual(80);
    expect(bo).toBeLessThanOrEqual(60);
    expect(ri).toBeLessThanOrEqual(30);
    expect(am + bo + 2 * ri).toBeLessThanOrEqual(200);
    expect(am + bo + 2 * ri).toBeGreaterThanOrEqual(194);
  });

  it('raridades menores ficam abaixo do lendário', () => {
    expect(best('epic', 'amulet')).toBeLessThanOrEqual(72);
    expect(best('common', 'amulet')).toBeLessThanOrEqual(48); // comum: só o principal (80 × 60%)
  });

  it('bônus total de movimento tem teto de +300%', () => {
    const attrs = { forca: 0, agilidade: 50, vitalidade: 0, sorte: 0 };
    const capped = computeHeroStats(attrs, 1, { speed: 50 }, { moveSpeed: 500 }).moveSpeed;
    const at300 = computeHeroStats({ ...attrs, agilidade: 0 }, 1, {}, { moveSpeed: 300 }).moveSpeed;
    expect(capped).toBeCloseTo(at300);
    expect(at300).toBeCloseTo(BALANCE.hero.moveSpeed * Math.pow(4, BALANCE.hero.moveSpeedCurve));
  });
});
