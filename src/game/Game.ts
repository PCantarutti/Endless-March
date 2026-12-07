// ─────────────────────────────────────────────────────────────────────────────
// Cria o Phaser.Game com render pixel-art friendly (pixelArt/roundPixels),
// sem travar resolução (Scale.FIT aceita arte maior no futuro).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { gameRef } from './gameRef';
import type { GameCore } from '../core/GameCore';

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 360;

export function createGame(container: string, core: GameCore): Phaser.Game {
  gameRef.core = core;
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: container,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: '#0d0b14',
    pixelArt: true,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BattleScene],
  });
  // dev: inspeção pelo console (como window.core)
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).game = game;
  return game;
}