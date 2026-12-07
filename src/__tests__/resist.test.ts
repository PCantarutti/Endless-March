import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { resistsForStage } from '../core/loot';
import { firstStageOfBiome } from '../core/stageGen';
import { generateItem } from '../core/items';
import { computeHeroStats } from '../core/formulas';
import { Rng } from '../core/rng';
import { BIOMES } from '../data/biomes';
import { ENEMIES } from '../data/enemies';
import type { StatKey } from '../core/types';

const stageOf = (id: string): number => firstStageOfBiome(BIOMES.findIndex((b) => b.id === id));

describe('Efeitos negativos e resistências', () => {
  it('resistência favorecida segue os efeitos dos inimigos do bioma', () => {
    for (const early of ['forest', 'cave', 'desert']) expect([...resistsForStage(stageOf(early))], early).toEqual([]);
    expect([...resistsForStage(stageOf('ice'))]).toEqual(['chillRes']);
    expect(resistsForStage(stageOf('volcano')).has('burnRes')).toBe(true);
    expect(resistsForStage(stageOf('swamp')).has('poisonRes')).toBe(true);
    expect(resistsForStage(stageOf('graveyard')).has('bleedRes')).toBe(true);
    const abyss = resistsForStage(stageOf('abyss'));
    for (const k of ['poisonRes', 'bleedRes', 'stunRes']) expect(abyss.has(k as StatKey), k).toBe(true);
  });

  it('Floresta, Caverna e Deserto não têm inimigos que aplicam efeitos', () => {
    const bad = new Set(['poison', 'bleed', 'stun', 'burn', 'chill']);
    for (const id of ['forest', 'cave', 'desert']) {
      const b = BIOMES.find((x) => x.id === id)!;
      for (const e of [...b.enemyPool, b.bossId]) {
        expect(bad.has(ENEMIES[e].attack), `${e}: ${ENEMIES[e].attack}`).toBe(false);
        expect(ENEMIES[e].specials ?? [], e).not.toContain('plague');
        expect(ENEMIES[e].specials ?? [], e).not.toContain('quake');
      }
    }
  });

  it('afixo favorecido sai bem mais vezes', () => {
    const count = (favored: Set<StatKey>): number => {
      const rng = new Rng('favorecido');
      let n = 0;
      for (let i = 0; i < 600; i++) {
        const it = generateItem(rng, { ilvl: 20, rarity: 'epic', favored });
        if (it.affixes.some((a) => a.stat === 'chillRes')) n++;
      }
      return n;
    };
    const base = count(new Set());
    const fav = count(new Set<StatKey>(['chillRes']));
    expect(fav).toBeGreaterThan(base * 2.5);
  });

  it('resistência reduz veneno e congelamento; congelamento deixa o ataque mais lento', () => {
    const core = new GameCore(createNewGame('resist'));
    const rate = core.heroAttackRate();
    core['stats'].res.poison = 0.5;
    core['stats'].res.chill = 0.5;
    core['applyHeroStatus']('poison', 10, 4, 1, []);
    core['applyHeroStatus']('chill', 30, 3, 99, []);
    const fx = core.heroEffects();
    expect(fx.find((s) => s.type === 'poison')!.power).toBe(5);
    expect(fx.find((s) => s.type === 'chill')!.remaining).toBeCloseTo(1.5);
    expect(core.heroAttackRate()).toBeCloseTo(rate * 0.85); // 30% * (1 - 0.5) = 15% mais lento
  });

  it('resistência tem teto de 75%', () => {
    const st = computeHeroStats({ forca: 0, agilidade: 0, vitalidade: 0, sorte: 0 }, 1, {}, { poisonRes: 200, burnRes: 10 });
    expect(st.res.poison).toBe(0.75);
    expect(st.res.burn).toBeCloseTo(0.1);
    expect(st.res.stun).toBe(0);
  });
});
