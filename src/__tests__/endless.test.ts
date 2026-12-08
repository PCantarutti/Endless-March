import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import type { CoreEvent } from '../core/events';
import {
  getStageDef, isEndless, endlessIndex, stageLabel,
  STANDARD_TOTAL, STAGES_PER_BIOME,
} from '../core/stageGen';
import { BIOMES } from '../data/biomes';
import { ENEMIES } from '../data/enemies';
import { migrateSave, SAVE_VERSION } from '../save/migrate';

describe('mapa infinito (etapa 4)', () => {
  it('STANDARD_TOTAL = biomas × 15 e a divisão ∞ é correta', () => {
    expect(STANDARD_TOTAL).toBe(BIOMES.length * STAGES_PER_BIOME);
    expect(isEndless(STANDARD_TOTAL)).toBe(false);
    expect(isEndless(STANDARD_TOTAL + 1)).toBe(true);
    expect(endlessIndex(STANDARD_TOTAL + 1)).toBe(1);
    expect(stageLabel(STANDARD_TOTAL + 1)).toBe('∞-1');
    expect(stageLabel(STANDARD_TOTAL + 23)).toBe('∞-23');
    // padrão continua rotulado como bioma-fase
    expect(stageLabel(1)).toMatch(/^\d+-\d+$/);
  });

  it('pool universal: todo inimigo comum aparece nas 400 primeiras fases ∞', () => {
    const seen = new Set<string>();
    for (let i = 1; i <= 400; i++) {
      const def = getStageDef(STANDARD_TOTAL + i);
      expect(def.endless).toBe(true);
      for (const w of def.waves) {
        for (const e of w.enemies) if (!e.isBoss) seen.add(e.typeId);
      }
    }
    const allCommon = Object.values(ENEMIES).filter((e) => !e.boss).map((e) => e.id);
    expect(allCommon.length).toBeGreaterThanOrEqual(15);
    for (const id of allCommon) expect(seen.has(id), `falta ${id} no pool`).toBe(true);
  });

  it('mini-chefe em toda fase ∞ e chefão de bioma a cada 10 fases', () => {
    for (let i = 1; i <= 30; i++) {
      const def = getStageDef(STANDARD_TOTAL + i);
      const last = def.waves[def.waves.length - 1];
      if (i % 10 === 0) {
        expect(def.isBoss, `∞-${i}`).toBe(true);
        expect(last.enemies).toHaveLength(1);
        expect(last.enemies[0].isBoss).toBe(true);
        expect(ENEMIES[last.enemies[0].typeId].boss).toBe(true);
      } else {
        expect(def.isBoss, `∞-${i}`).toBe(false);
        expect(last.enemies.some((e) => e.elite), `∞-${i} sem mini-chefe`).toBe(true);
      }
    }
  });

  it('é determinística: a mesma fase ∞ gera as mesmas ondas', () => {
    expect(getStageDef(STANDARD_TOTAL + 7)).toEqual(getStageDef(STANDARD_TOTAL + 7));
  });

  it('desbloqueio: entrar no ∞ exige os mapas padrão concluídos', () => {
    const core = new GameCore(createNewGame('seed-endless'));
    expect(core.endlessUnlocked()).toBe(false);
    expect(core.travelToStage(STANDARD_TOTAL + 1)).toBe(false);

    core.state.progress.highestStage = STANDARD_TOTAL;
    expect(core.endlessUnlocked()).toBe(true);
    expect(core.travelToStage(STANDARD_TOTAL + 1)).toBe(true);
    expect(core.state.progress.stage).toBe(STANDARD_TOTAL + 1);
    // viagem ∞ sempre recomeça a corrida do ∞-1
    core.state.progress.stage = STANDARD_TOTAL + 9;
    expect(core.travelToStage(STANDARD_TOTAL + 9)).toBe(true);
    expect(core.state.progress.stage).toBe(STANDARD_TOTAL + 1);
  });

  it('recorde: salvo em toda morte e nunca regrediu', () => {
    const core = new GameCore(createNewGame('seed-endless-record'));
    core.state.progress.highestStage = STANDARD_TOTAL;
    core.travelToStage(STANDARD_TOTAL + 1);
    expect(core.state.progress.endlessBest).toBe(0);

    // morte no ∞-1
    const ev: CoreEvent[] = [];
    (core as unknown as { damageHero(a: number, k: string, e: CoreEvent[]): void })
      .damageHero(999_999, 'hit', ev);
    expect(core.state.progress.endlessBest).toBe(1);

    // morre mais fundo → recorde sobe
    core.state.progress.stage = STANDARD_TOTAL + 12;
    core.updateEndlessRecord();
    expect(core.state.progress.endlessBest).toBe(12);

    // morte rasa não regrede o recorde
    core.state.progress.stage = STANDARD_TOTAL + 3;
    core.updateEndlessRecord();
    expect(core.state.progress.endlessBest).toBe(12);
  });

  it('save v1 migra para v2 ganhando endlessBest = 0', () => {
    const core = new GameCore(createNewGame('seed-v1-migration'));
    // envelope de save v1 (sem endlessBest), como gravava a Etapa 3
    const raw = {
      version: 1,
      savedAt: Date.now(),
      state: core.serialize(),
    } as unknown as Record<string, any>;
    delete raw.state.progress.endlessBest;

    const res = migrateSave(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.version).toBe(SAVE_VERSION);
    expect(res.data.state.progress.endlessBest).toBe(0);
    expect(res.data.state.seed).toBe('seed-v1-migration');
  });
});