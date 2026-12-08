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

/** Total de fases dos mapas padrão (todos os biomas, primeira volta). */
export const STANDARD_TOTAL = BIOMES.length * STAGES_PER_BIOME;

/** Pool universal do mapa infinito: todo inimigo comum de todos os biomas. */
const ALL_ENEMIES: string[] = [...new Set(BIOMES.flatMap((b) => b.enemyPool))];

/** Fase além dos mapas padrão = mapa infinito (∞). */
export function isEndless(stage: number): boolean {
  return stage > STANDARD_TOTAL;
}

/** Posição dentro do infinito (1 = ∞-1). */
export function endlessIndex(stage: number): number {
  return stage - STANDARD_TOTAL;
}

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

/**
 * Fase do mapa infinito: pool universal (todo inimigo do jogo), escala com o
 * índice ∞, mini-chefe no fim de toda fase e chefão de bioma a cada 10 fases.
 * Bioma/parallax cicla a cada 10 fases. Determinística pela fase.
 */
function getEndlessStageDef(stage: number): StageDef {
  const idx = endlessIndex(stage);
  const rng = new Rng(`stage-${stage}-v2-endless`);
  const s = BALANCE.stages;
  const biome = BIOMES[Math.floor((idx - 1) / 10) % BIOMES.length];

  const waveCount = Math.min(s.maxWaves, 4 + Math.ceil(idx / 4));
  const perWave = Math.min(s.maxPerWave, 3 + Math.floor(idx / 6));
  const waves: WaveDef[] = [];
  for (let w = 0; w < waveCount; w++) {
    const enemies: WaveDef['enemies'] = [];
    const count = perWave + (w === waveCount - 1 ? 1 : 0);
    for (let i = 0; i < count; i++) enemies.push({ typeId: rng.pick(ALL_ENEMIES) });
    waves.push({ enemies });
  }
  const bossStage = idx % 10 === 0;
  if (bossStage) {
    waves.push({ enemies: [{ typeId: biome.bossId, isBoss: true }] });
  } else {
    waves[waves.length - 1].enemies.push({ typeId: rng.pick(ALL_ENEMIES), elite: true });
  }
  return {
    stage,
    biomeId: biome.id,
    local: ((idx - 1) % 10) + 1,
    waves,
    isBoss: bossStage,
    isElite: !bossStage,
    endless: true,
  };
}

export function getStageDef(stage: number): StageDef {
  if (isEndless(stage)) return getEndlessStageDef(stage);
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

/** Rótulo "bioma-fase" (ex.: 3-7) ou "∞-N" no mapa infinito. */
export function stageLabel(stage: number): string {
  if (isEndless(stage)) return `∞-${endlessIndex(stage)}`;
  const { biomeIndex, local } = stageInfo(stage);
  return `${biomeIndex + 1}-${local}`;
}

/** Nome do bioma de uma fase (útil pra UI). */
export function stageBiomeName(stage: number): string {
  return biomeById(getStageDef(stage).biomeId).name;
}
