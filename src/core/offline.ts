// ─────────────────────────────────────────────────────────────────────────────
// Simulação offline: roda o MESMO core do jogo em passos grandes (0.25s) sem
// renderização, pra estimar o que o herói faria enquanto a aba estava fechada.
// Puro (roda em node nos testes e dentro do Web Worker no browser).
// ─────────────────────────────────────────────────────────────────────────────

import { GameCore } from './GameCore';
import type { GameState } from './types';

export interface OfflineSummary {
  /** segundos simulados (já com teto aplicado) */
  seconds: number;
  kills: number;
  deaths: number;
  goldGained: number;
  xpGained: number;
  levelsGained: number;
  stagesCleared: number;
  chestsCommon: number;
  chestsRare: number;
  chestsLegendary?: number;
  finalStage: number;
}

export interface OfflineResult {
  state: GameState;
  summary: OfflineSummary;
}

const STEP = 0.25;
/** teto de passos: 24h em passos de 0.25s = 345.600 (segurança contra loops) */
const MAX_STEPS = 400_000;

export function simulateOffline(state: GameState, seconds: number): OfflineResult {
  const core = new GameCore(structuredClone(state));
  const before = {
    gold: core.state.economy.gold,
    level: core.state.hero.level,
    stage: core.state.progress.stage,
  };

  const summary: OfflineSummary = {
    seconds: 0, kills: 0, deaths: 0, goldGained: 0, xpGained: 0,
    levelsGained: 0, stagesCleared: 0, chestsCommon: 0, chestsRare: 0,
    finalStage: before.stage,
  };

  const steps = Math.min(MAX_STEPS, Math.floor(seconds / STEP));
  for (let i = 0; i < steps; i++) {
    const events = core.tick(STEP);
    summary.seconds += STEP;
    for (const ev of events) {
      switch (ev.type) {
        case 'unit.died': if (ev.isEnemy) summary.kills++; break;
        case 'hero.died': summary.deaths++; break;
        case 'gold.gained': summary.goldGained += ev.amount; break;
        case 'xp.gained': summary.xpGained += ev.amount; break;
        case 'hero.leveledUp': summary.levelsGained++; break;
        case 'stage.completed': summary.stagesCleared++; break;
        case 'chest.dropped':
          if (ev.kind === 'common') summary.chestsCommon++;
          else if (ev.kind === 'rare') summary.chestsRare++;
          else summary.chestsLegendary = (summary.chestsLegendary ?? 0) + 1;
          break;
        default: break;
      }
    }
  }

  summary.goldGained = core.state.economy.gold - before.gold;
  summary.levelsGained = core.state.hero.level - before.level;
  summary.finalStage = core.state.progress.stage;

  return { state: core.serialize(), summary };
}