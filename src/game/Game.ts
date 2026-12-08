// ─────────────────────────────────────────────────────────────────────────────
// Cria o Phaser.Game com render pixel-art friendly (pixelArt/roundPixels).
// Zoom inteiro em pixels do monitor (fitZoom): esticar 960px p/ 1004px repetia
// colunas de pixel aqui e ali e a arte parecia torta/borrada.
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { gameRef, fitZoom, GAME_WIDTH, GAME_HEIGHT } from './gameRef';
import type { GameCore } from '../core/GameCore';

export { GAME_WIDTH, GAME_HEIGHT } from './gameRef';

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
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BattleScene],
  });
  const parent = document.getElementById(container)!;
  const fit = () => game.scale.setZoom(fitZoom(parent.clientWidth, parent.clientHeight, devicePixelRatio));
  new ResizeObserver(fit).observe(parent);
  // dev: inspeção pelo console (como window.core)
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).game = game;
  return game;
}
