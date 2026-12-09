// ─────────────────────────────────────────────────────────────────────────────
// Referência global ao core para a cena Phaser acessar.
// (Phaser não-passa data para a primeira cena; o core vive aqui.)
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';

/** paused: a abertura de um baú raro+ segura a simulação (o idle para). */
export const gameRef: { core: GameCore | null; paused: boolean } = { core: null, paused: false };
export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 360;

/** Maior zoom que cabe no container e dá número inteiro de pixels do monitor por pixel do jogo.
 *  Janela menor que o jogo: encolhe sem arredondar (não dá p/ ter inteiro < 1). */
export function fitZoom(w: number, h: number, dpr: number): number {
  const k = Math.min(w / GAME_WIDTH, h / GAME_HEIGHT);
  return k * dpr >= 1 ? Math.floor(k * dpr) / dpr : k;
}
