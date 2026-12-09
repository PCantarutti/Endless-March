// ─────────────────────────────────────────────────────────────────────────────
// Menu inicial: escolhe o modo de jogo e abre as Opções. A tela atual fica em
// localStorage (EM_screen): 'menu' ou o id do modo. Recarregar a página volta
// para a mesma tela; o botão "Menu" do HUD grava 'menu' e recarrega.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { STANDARD_TOTAL, isEndless, stageLabel } from '../core/stageGen';
import { icon } from './pixelIcons';
import { mountMenuScene } from './menuScene';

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
      <div class="mm-modes modal-panel" hidden>
        <header class="inv-head center"><h2>Modos de jogo</h2></header>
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
    </div>
    <div class="mm-bar">
      <div class="mm-box mm-current">
        <span>Modo</span>
        <b data-cur></b>
      </div>
      <div class="mm-tray">
        <button class="mm-btn mm-play" data-act="play">Jogar</button>
        <button class="mm-btn mm-modes-btn" data-act="modes">Modos</button>
        <button class="mm-btn mm-coll" data-act="collection">Coleção</button>
        <button class="mm-btn mm-opts" data-act="settings">Opções</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const stopScene = mountMenuScene(root);

  const modesPanel = root.querySelector<HTMLElement>('.mm-modes')!;
  const showCurrent = (): void => {
    root.querySelector('[data-cur]')!.textContent = current!.name;
    root.querySelector('.mm-play')!.setAttribute('title', `${current!.name}${progress(current!) ? ' · ' + progress(current!) : ''}`);
  };
  showCurrent();

  const play = (mode: GameMode): void => {
    localStorage.setItem(LAST_MODE_KEY, mode.id);
    stopScene();
    root.remove();
    onPlay(mode);
  };

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mode], [data-act]');
    if (!el) { modesPanel.hidden = true; return; }
    const act = el.dataset.act;
    if (act === 'settings') onSettings();
    else if (act === 'collection') onCollection();
    else if (act === 'modes') modesPanel.hidden = !modesPanel.hidden;
    else if (act === 'play') play(current!);
    else {
      const mode = MODES.find((m) => m.id === el.dataset.mode);
      if (usable(mode)) play(mode);
    }
  });
}
