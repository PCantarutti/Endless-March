// Papel dos itens: o atributo PRINCIPAL de cada tipo é escolhido na tela de dev
// (data/itemData.json); os AFIXOS seguem o papel do slot (data/affixes.ts):
// armas atacam, armaduras/arma secundária defendem/resistem, amuleto e
// bracelete dão crítico, anéis dão utilidade.
import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { generateItem } from '../core/items';
import type { Slot, StatKey } from '../core/types';
import { computeHeroStats } from '../core/formulas';
import { BALANCE } from '../config/balance';
import { baseById } from '../data/items';
import { AFFIXES } from '../data/affixes';

/** stats que um afixo pode ter no slot da base ('ring' vale para os dois anéis) */
const affixStatsFor = (slot: Slot | 'ring'): StatKey[] =>
  AFFIXES.filter((a) => !a.slots || a.slots.includes(slot)).map((a) => a.stat);

const DEFENSE: StatKey[] = ['hp', 'armor', 'dodge', 'poisonRes', 'burnRes', 'chillRes', 'bleedRes', 'stunRes'];

describe('Papel de cada tipo de item', () => {
  it('principal é o do tipo (dados) e afixos respeitam o papel do slot', () => {
    const rng = new Rng('roles');
    const slots: Slot[] = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'ring1', 'amulet', 'bracelet'];
    for (const slot of slots) {
      for (let i = 0; i < 300; i++) {
        const item = generateItem(rng, { ilvl: 1 + (i % 100), rarity: 'legendary', slot });
        const base = baseById(item.base);
        expect(item.mainStat.stat).toBe(base.mainStat);
        const allowed = affixStatsFor(base.slot);
        for (const s of item.affixes) expect(allowed, `${slot}: ${s.stat}`).toContain(s.stat);
      }
    }
  });

  it('afixos: defesa/resistência só em armaduras e arma secundária; movimento só em amuleto, anéis e botas', () => {
    const rng = new Rng('roles-2');
    for (let i = 0; i < 2000; i++) {
      const item = generateItem(rng, { ilvl: 50, rarity: 'legendary' });
      for (const s of item.affixes) {
        if (DEFENSE.includes(s.stat)) expect(['helm', 'chest', 'gloves', 'boots', 'offhand']).toContain(item.slot);
        if (s.stat === 'moveSpeed') expect(['amulet', 'ring1', 'boots']).toContain(item.slot);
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

  it('lendário nível 100: movimento dos itens nunca passa de amuleto 80 + botas 60 + 2 anéis 30 = 200%', () => {
    // teto de design; os valores exatos vêm da tela de dev (podem ficar abaixo)
    const am = best('legendary', 'amulet'), bo = best('legendary', 'boots'), ri = best('legendary', 'ring1');
    expect(am).toBeLessThanOrEqual(80);
    expect(bo).toBeLessThanOrEqual(60);
    expect(ri).toBeLessThanOrEqual(30);
    expect(am + bo + 2 * ri).toBeLessThanOrEqual(200);
    expect(am + bo + 2 * ri).toBeGreaterThan(0);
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
