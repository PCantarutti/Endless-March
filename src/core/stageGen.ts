// ─────────────────────────────────────────────────────────────────────────────
// Geração de fases determinística (seed = número da fase).
// Cada bioma tem 15 fases: 1–14 terminam com um mini-chefe (inimigo do bioma
// fortalecido), a 15ª termina com o chefão do bioma. Depois do último bioma o
// ciclo recomeça (inimigos continuam escalando pela fase global).
// A cada fase do bioma aparecem mais ondas; o nº de inimigos por onda cresce
// com a fase global.
// ─────────────────────────────────────────────────────────────────────────────

import type { StageDef, WaveDef } from '../data/stages';
import { BIOMES, biomeById } from '../data/biomes';
import { BALANCE } from '../config/balance';
import { Rng } from './rng';

export { type StageDef, type WaveDef };

export const STAGES_PER_BIOME = 15;

/** Posição da fase: bioma, índice dentro do bioma (1..15) e volta do ciclo. */
export function stageInfo(stage: number): { biomeIndex: number; local: number; loop: number } {
  const i = Math.max(0, stage - 1);
  return {
    biomeIndex: Math.floor(i / STAGES_PER_BIOME) % BIOMES.length,
    local: (i % STAGES_PER_BIOME) + 1,
    loop: Math.floor(i / (STAGES_PER_BIOME * BIOMES.length)),
  };
}

/** Primeira fase global de um bioma no ciclo `loop`. */
export function firstStageOfBiome(biomeIndex: number, loop = 0): number {
  return (loop * BIOMES.length + biomeIndex) * STAGES_PER_BIOME + 1;
}

/** Nº de ondas normais: cresce a cada 2 fases do bioma (+1 por volta do ciclo). */
export function waveCountFor(local: number, loop: number): number {
  const s = BALANCE.stages;
  return Math.min(s.maxWaves, s.baseWaves + Math.ceil(local / 2) + loop);
}

export function getStageDef(stage: number): StageDef {
  const { biomeIndex, local, loop } = stageInfo(stage);
  const biome = BIOMES[biomeIndex];
  const isBoss = local === STAGES_PER_BIOME;
  const rng = new Rng(`stage-${stage}-v2`);
  const s = BALANCE.stages;

  const waveCount = waveCountFor(local, loop);
  const perWave = Math.min(s.maxPerWave, 2 + Math.floor(local / 4) + loop);
  const waves: WaveDef[] = [];
  for (let w = 0; w < waveCount; w++) {
    const enemies: WaveDef['enemies'] = [];
    const count = perWave + (w === waveCount - 1 ? 1 : 0);
    for (let i = 0; i < count; i++) enemies.push({ typeId: rng.pick(biome.enemyPool) });
    waves.push({ enemies });
  }

  if (isBoss) {
    waves.push({ enemies: [{ typeId: biome.bossId, isBoss: true }] });
  } else {
    // mini-chefe fecha a última onda
    waves[waves.length - 1].enemies.push({ typeId: rng.pick(biome.enemyPool), elite: true });
  }

  return { stage, biomeId: biome.id, local, waves, isBoss, isElite: !isBoss };
}

/** Rótulo "bioma-fase" (ex.: 3-7). */
export function stageLabel(stage: number): string {
  const { biomeIndex, local } = stageInfo(stage);
  return `${biomeIndex + 1}-${local}`;
}

/** Nome do bioma de uma fase (útil pra UI). */
export function stageBiomeName(stage: number): string {
  return biomeById(getStageDef(stage).biomeId).name;
}
