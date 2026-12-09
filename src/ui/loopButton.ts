// ─────────────────────────────────────────────────────────────────────────────
// Botão de loop (farm) no canto de cima à direita DENTRO da janela de combate:
// ligado, ao concluir a fase o herói recomeça a mesma em vez de avançar.
// Só aparece em fase já concluída (core.canLoop).
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { icon } from './pixelIcons';

export function mountLoopButton(core: GameCore): void {
  const btn = document.createElement('button');
  btn.className = 'loop-btn';
  btn.innerHTML = icon('loop', 24); // arte 24x24 em 1x (pixel inteiro)
  btn.addEventListener('click', () => { core.setLoop(!core.state.progress.loop); sync(); });
  document.body.appendChild(btn);

  const sync = (): void => {
    const on = core.loopActive();
    // na transição de vitória a fase acabou de virar "concluída": o botão só
    // aparece ao entrar de novo nela (ou se o loop já está ligado, aí ela recomeça)
    const can = core.canLoop() && (core.world.phase !== 'stage_pause' || on);
    btn.hidden = !can;
    btn.classList.toggle('on', on);
    btn.dataset.tip = on ? 'Loop LIGADO: a fase recomeça ao terminar (clique pra desligar)' : 'Repetir esta fase em loop (farm)';
    btn.setAttribute('aria-pressed', String(on));
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    if (!game || !can) return;
    const r = game.getBoundingClientRect();
    btn.style.left = `${Math.round(r.right - 6 - btn.offsetWidth)}px`;
    btn.style.top = `${Math.round(r.top + 6)}px`;
  };
  sync();
  setInterval(sync, 250); // fase muda com o jogo rodando; barato
  window.addEventListener('resize', sync);
}
