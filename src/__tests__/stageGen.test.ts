import { describe, it, expect } from 'vitest';
import { getStageDef, stageInfo, stageLabel, STAGES_PER_BIOME, waveCountFor } from '../core/stageGen';
import { BIOMES } from '../data/biomes';
import { ENEMIES } from '../data/enemies';

const TOTAL = STAGES_PER_BIOME * BIOMES.length;

describe('Geração de fases', () => {
  it('fase é determinística (mesma fase → mesmo layout)', () => {
    expect(getStageDef(42)).toEqual(getStageDef(42));
  });

  it('fases diferentes são diferentes', () => {
    expect(JSON.stringify(getStageDef(11))).not.toBe(JSON.stringify(getStageDef(12)));
  });

  it('15 fases por bioma, em ordem, e o ciclo recomeça', () => {
    BIOMES.forEach((b, i) => {
      expect(getStageDef(i * 15 + 1).biomeId).toBe(b.id);
      expect(getStageDef(i * 15 + 15).biomeId).toBe(b.id);
    });
    expect(getStageDef(TOTAL + 1).biomeId).toBe(BIOMES[0].id);
    expect(stageInfo(TOTAL + 1)).toEqual({ biomeIndex: 0, local: 1, loop: 1 });
    expect(stageLabel(17)).toBe('2-2');
  });

  it('todo chefão de bioma aparece na 15ª fase do bioma, sozinho na última onda', () => {
    BIOMES.forEach((b, i) => {
      const def = getStageDef(i * 15 + 15);
      expect(def.isBoss).toBe(true);
      const last = def.waves[def.waves.length - 1];
      expect(last.enemies).toEqual([{ typeId: b.bossId, isBoss: true }]);
      expect(ENEMIES[b.bossId].boss).toBe(true);
    });
  });

  it('fases normais terminam com exatamente um mini-chefe (e sem chefão)', () => {
    for (let stage = 1; stage <= TOTAL; stage++) {
      const def = getStageDef(stage);
      if (def.isBoss) continue;
      const all = def.waves.flatMap((w) => w.enemies);
      expect(all.filter((e) => e.elite)).toHaveLength(1);
      expect(def.waves[def.waves.length - 1].enemies.at(-1)!.elite).toBe(true);
      expect(all.some((e) => e.isBoss)).toBe(false);
    }
  });

  it('ondas aumentam ao longo do bioma', () => {
    for (let l = 2; l <= 15; l++) expect(waveCountFor(l, 0)).toBeGreaterThanOrEqual(waveCountFor(l - 1, 0));
    expect(waveCountFor(14, 0)).toBeGreaterThan(waveCountFor(1, 0));
    expect(getStageDef(14).waves.length).toBeGreaterThan(getStageDef(1).waves.length);
  });

  it('todo typeId usado nas fases existe em ENEMIES', () => {
    for (let stage = 1; stage <= TOTAL; stage++) {
      const def = getStageDef(stage);
      for (const wave of def.waves) {
        for (const e of wave.enemies) {
          expect(ENEMIES[e.typeId], `fase ${stage}: ${e.typeId}`).toBeDefined();
        }
      }
    }
  });

  it('inimigos das fases procedurais vêm do pool do bioma (ou são o chefe)', () => {
    for (let stage = 1; stage <= TOTAL; stage++) {
      const def = getStageDef(stage);
      const biome = BIOMES.find((b) => b.id === def.biomeId)!;
      for (const wave of def.waves) {
        for (const e of wave.enemies) {
          const ok = biome.enemyPool.includes(e.typeId) || e.typeId === biome.bossId;
          expect(ok, `fase ${stage}: ${e.typeId} fora do pool de ${biome.id}`).toBe(true);
        }
      }
    }
  });

  it('tem ao menos 15 inimigos não-chefe nos dados', () => {
    const nonBoss = Object.values(ENEMIES).filter((e) => !e.boss);
    expect(nonBoss.length).toBeGreaterThanOrEqual(15);
  });
});