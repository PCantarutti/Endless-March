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
      // centralizar é do flex do #game-container (style.css); o autoCenter do
      // Phaser põe margem no canvas e as duas somavam (janela fora do centro)
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    scene: [BattleScene],
  });
  const parent = document.getElementById(container)!;
  // modo compacto: a janela de combate ocupa o máximo possível (zoom fracionário);
  // fora dele, zoom inteiro em pixels do monitor (arte mais nítida)
  const fit = () => {
    const w = parent.clientWidth, h = parent.clientHeight;
    game.scale.setZoom(document.body.classList.contains('compact')
      ? Math.min((w - 8) / GAME_WIDTH, (h - 8) / GAME_HEIGHT) // 8 = moldura de 4px dos dois lados
      : fitZoom(w, h, devicePixelRatio));
  };
  new ResizeObserver(fit).observe(parent);
  // ligar/desligar o compacto troca a classe do body sem mudar o tamanho do container
  new MutationObserver(fit).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // dev: inspeção pelo console (como window.core)
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).game = game;
  return game;
}
