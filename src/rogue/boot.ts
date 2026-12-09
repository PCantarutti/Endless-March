// ─────────────────────────────────────────────────────────────────────────────
// Entrada do modo Roguelike. Usa um GameCore próprio (estado descartável, nunca
// gravado no save do idle) com os ganchos da sessão; a run vai em EM_run e o
// pó/estatísticas do modo em EM_rogue.
// ─────────────────────────────────────────────────────────────────────────────

import { GameCore, createNewGame } from '../core/GameCore';
import { createGame } from '../game/Game';
import { setMuted, applyVolumes } from '../ui/audio';
import type { GameState } from '../core/types';
import { RogueSession } from './session';
import { RogueUi } from './ui';
import { newRun, loadRun, saveRun, loadMeta } from './run';
import { lockedNow } from './meta';

export async function bootRogue(settings: GameState['settings'] | null, onMenu: () => void): Promise<void> {
  const core = new GameCore(createNewGame('rogue'));
  if (settings) core.state.settings = { ...settings };
  setMuted(core.state.settings.muted);
  applyVolumes(core.state.settings.volumes);
  document.body.classList.add('rogue');

  const saved = loadRun();
  const session = new RogueSession(core, saved ?? newRun());
  const ui = new RogueUi(session, onMenu, () => { saveRun(null); location.reload(); });
  session.ui = ui;

  // combate parado enquanto há tela por cima (mapa, escolha, fim)
  const tick = core.tick.bind(core);
  core.tick = (dt: number) => {
    const ev = session.frozen() ? [] : tick(dt);
    session.tick(dt, ev);
    return ev;
  };

  await Promise.all([
    document.fonts.load('10px "Press Start 2P"'),
    document.fonts.load('20px "VT323"'),
  ]).catch(() => undefined);
  createGame('game-container', core);

  if (saved) session.afterNode(); // run salva: escolhas pendentes e o mapa (a luta do meio recomeça)
  else ui.showStart((seal) => {
    // run nova com o que a meta liberou: selo escolhido, conteúdo bloqueado, opções de início
    const m = loadMeta();
    session.setRun(newRun(`${Date.now()}`, { seal, locked: lockedNow(m), opts: m.active }));
    saveRun(session.run);
    session.afterNode();
  });

  if (import.meta.env.DEV) {
    const { toggleShopPreview } = await import('./art/scenePreview');
    Object.assign(window as unknown as Record<string, unknown>, { core, rogue: session, shopArt: () => toggleShopPreview(session) });
  }
}
