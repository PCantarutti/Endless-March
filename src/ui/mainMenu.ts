// ─────────────────────────────────────────────────────────────────────────────
// Menu inicial: escolhe o modo de jogo e abre as Opções. A tela atual fica em
// localStorage (EM_screen): 'menu' ou o id do modo. Recarregar a página volta
// para a mesma tela; o botão "Menu" do HUD grava 'menu' e recarrega.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { STANDARD_TOTAL, isEndless, stageLabel } from '../core/stageGen';
import { icon } from './pixelIcons';
import { mountMenuScene } from './menuScene';
import { loadMeta, loadRun } from '../rogue/run';
import { openOverlay, closeOverlay } from './modalFx';

const SCREEN_KEY = 'EM_screen';

export interface GameMode {
  id: string;
  name: string;
  desc: string;
  icon: string;
  /** motivo do bloqueio, ou null se pode jogar */
  locked(core: GameCore): string | null;
  /** chamado só quando o jogador escolhe o modo no menu (não a cada reload) */
  enter(core: GameCore): void;
}

export const MODES: GameMode[] = [
  {
    id: 'campaign',
    name: 'Campanha',
    desc: 'A marcha pelos biomas, fase a fase, até o fim dos mapas.',
    icon: 'flag',
    locked: () => null,
    enter: (core) => {
      const { stage, highestStage } = core.state.progress;
      if (isEndless(stage) || core.inLab()) core.travelToStage(Math.min(highestStage, STANDARD_TOTAL));
    },
  },
  {
    id: 'endless',
    name: 'Infinito',
    desc: 'Ondas sem fim que só ficam mais fortes. Bata seu recorde.',
    icon: 'skull',
    locked: (core) => (core.endlessUnlocked() ? null : 'Conclua os mapas da campanha'),
    enter: (core) => { if (!isEndless(core.state.progress.stage)) core.travelToStage(STANDARD_TOTAL + 1); },
  },
  {
    id: 'rogue',
    name: 'Roguelike',
    desc: '3 corações, mapa e habilidades na mão. Perdeu os 3, volta do zero.',
    icon: 'heart',
    locked: () => null,
    enter: () => {},
  },
  ...(import.meta.env.DEV ? [{
    id: 'lab',
    name: 'Campo de treino',
    desc: 'Ferramenta de dev: qualquer inimigo, golpes e VFX.',
    icon: 'sword',
    locked: () => null,
    enter: (core: GameCore) => { core.enterDevLab(); },
  }] : []),
];

/** Modo salvo, ou null quando a tela é o menu (ou nunca escolheu). */
export function savedMode(): GameMode | null {
  const id = localStorage.getItem(SCREEN_KEY);
  return MODES.find((m) => m.id === id) ?? null;
}

export function setScreen(id: string): void {
  localStorage.setItem(SCREEN_KEY, id);
}

/** Volta para o menu: grava a tela e recarrega (o beforeunload salva o jogo). */
export function backToMenu(): void {
  setScreen('menu');
  location.reload();
}

const LAST_MODE_KEY = 'EM_mode';

/** Menu de título: logo grande no topo, barra de botões
 *  grandes embaixo; fundo animado em menuScene.ts (Jogar / Modos / Opções) e caixa do modo atual no canto. */
export function showMainMenu(
  core: GameCore, onPlay: (mode: GameMode) => void, onSettings: () => void, onCollection: () => void,
): void {
  const { stage, highestStage, endlessBest } = core.state.progress;
  const progress = (m: GameMode): string => {
    if (m.id === 'campaign') return `Fase ${stageLabel(isEndless(stage) || core.inLab() ? Math.min(highestStage, STANDARD_TOTAL) : stage)} · NV ${core.state.hero.level}`;
    if (m.id === 'endless') return endlessBest > 0 ? `Recorde ∞-${endlessBest}` : 'Sem recorde';
    if (m.id === 'rogue') return `${loadRun() ? 'Run em andamento · ' : ''}Pó ${loadMeta().dust}`;
    return '';
  };
  const usable = (m: GameMode | undefined): m is GameMode => !!m && !m.locked(core);
  let current = MODES.find((m) => m.id === localStorage.getItem(LAST_MODE_KEY));
  if (!usable(current)) current = MODES[0];

  const letters = (w: string, from: number): string =>
    [...w].map((c, i) => `<span style="animation-delay:${(from + i) * -0.12}s">${c}</span>`).join('');

  const root = document.createElement('div');
  root.className = 'main-menu';
  root.innerHTML = `
    <div class="mm-center">
      <h1 class="mm-logo" aria-label="Endless March">
        <span class="mm-word">${letters('ENDLESS', 0)}</span>
        <span class="mm-word">${letters('MARCH', 7)}</span>
      </h1>
    </div>
    <div class="mm-bar">
      <div class="mm-tray">
        <div class="mm-box mm-current">
          <span>Modo</span>
          <b data-cur></b>
        </div>
        <button class="mm-btn mm-play" data-act="play">Jogar</button>
        <button class="mm-btn mm-modes-btn" data-act="modes">Modos</button>
        <button class="mm-btn mm-coll" data-act="collection">Coleção</button>
        <button class="mm-btn mm-opts" data-act="settings">Opções</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const stopScene = mountMenuScene(root);

  // modos: modal centralizado na tela (mesma animação dos outros modais)
  const modes = document.createElement('div');
  modes.className = 'modal-overlay';
  modes.hidden = true;
  modes.innerHTML = `
      <div class="modal-panel mm-modes">
        <header class="inv-head"><h2>Modos de jogo</h2><div class="inv-tabs"></div><button data-act="close" class="inv-close" title="Fechar (Esc)">X</button></header>
        ${MODES.map((m) => {
          const lock = m.locked(core);
          return `<button class="menu-mode" data-mode="${m.id}" ${lock ? 'disabled' : ''}>
            ${icon(lock ? 'lock' : m.icon, 36)}
            <span class="menu-mode-txt">
              <b>${m.name}</b>
              <span>${lock ?? m.desc}</span>
              ${!lock && progress(m) ? `<em>${progress(m)}</em>` : ''}
            </span>
          </button>`;
        }).join('')}
      </div>
`;
  document.body.appendChild(modes);
  const closeModes = (): void => closeOverlay(modes);
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') closeModes(); };
  addEventListener('keydown', onKey);
  modes.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el === modes || el.closest('[data-act="close"]')) { closeModes(); return; }
    const mode = MODES.find((m) => m.id === el.closest<HTMLElement>('[data-mode]')?.dataset.mode);
    if (usable(mode)) play(mode);
  });
  const showCurrent = (): void => {
    root.querySelector('[data-cur]')!.textContent = current!.name;
    root.querySelector('.mm-play')!.setAttribute('title', `${current!.name}${progress(current!) ? ' · ' + progress(current!) : ''}`);
  };
  showCurrent();

  const play = (mode: GameMode): void => {
    localStorage.setItem(LAST_MODE_KEY, mode.id);
    stopScene();
    removeEventListener('keydown', onKey);
    modes.remove();
    root.remove();
    onPlay(mode);
  };

  root.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'settings') onSettings();
    else if (act === 'collection') onCollection();
    else if (act === 'modes') openOverlay(modes);
    else if (act === 'play') play(current!);
  });
}
