// ─────────────────────────────────────────────────────────────────────────────
// Modal de boas-vindas: resumo do progresso offline (o que o herói fez enquanto
// a aba estava fechada/em segundo plano) ou aviso de save corrompido.
// ─────────────────────────────────────────────────────────────────────────────

import { formatNum } from './hud';
import type { OfflineSummary } from '../core/offline';
import { icon, chestIcon } from './pixelIcons';
import { closeOverlay } from './modalFx';

export interface WelcomeInfo {
  corruptMsg?: string | null;
  /** save de versão antiga: o jogo recomeçou do zero */
  resetMsg?: string | null;
  offline?: OfflineSummary | null;
  title?: string;
}

let overlay: HTMLElement | null = null;

function fmtDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}min`;
  if (m > 0) return `${m}min`;
  return `${Math.floor(sec)}s`;
}

export function showWelcomeModal(info: WelcomeInfo): void {
  hideWelcomeModal();
  const s = info.offline ?? null;
  overlay = document.createElement('div');
  overlay.className = 'modal-overlay welcome';
  overlay.innerHTML = `
    <div class="modal-panel welcome-panel">
      <h2 class="welcome-title">${icon('hourglass', 36)}<br>${info.title ?? 'Bem-vindo de volta!'}</h2>
      ${info.corruptMsg ? `
        <div class="welcome-corrupt">
          ${icon('skull', 24)} ${info.corruptMsg}<br>
          Começando do zero — o conteúdo corrompido foi preservado em <code>EM_save_corrupt</code> no localStorage.
        </div>` : ''}
      ${info.resetMsg ? `
        <div class="welcome-corrupt">
          ${icon('star', 24)} ${info.resetMsg}<br>
          Sua aventura recomeça do zero. O save antigo foi guardado em <code>EM_save_old</code> no localStorage.
        </div>` : ''}
      ${s ? `
        <div class="welcome-sub">Enquanto você esteve fora (${fmtDuration(s.seconds)}), o herói:</div>
        <div class="welcome-grid">
          <div>${icon('sword', 24)}<span><b>${formatNum(s.kills)}</b> abates</span></div>
          <div>${icon('flag', 24)}<span><b>${s.stagesCleared}</b> fases</span></div>
          <div>${icon('coin', 24)}<span><b>${formatNum(s.goldGained)}</b> ouro</span></div>
          <div>${icon('star', 24)}<span><b>${formatNum(s.xpGained)}</b> XP</span></div>
          <div>${icon('up', 24)}<span><b>${s.levelsGained > 0 ? '+' + s.levelsGained : s.levelsGained}</b> níveis</span></div>
          <div>${chestIcon('common', 24)}<span><b>${s.chestsCommon + s.chestsRare + (s.chestsLegendary ?? 0)}</b> baús (${s.chestsRare} raros${s.chestsLegendary ? `, ${s.chestsLegendary} lendários` : ''})</span></div>
          <div>${icon('skull', 24)}<span><b>${s.deaths}</b> mortes</span></div>
          <div>${icon('flag', 24)}<span>fase <b>${s.finalStage}</b></span></div>
        </div>
        ${s.seconds >= 43_000 ? '<div class="welcome-note">Teto de simulação offline atingido.</div>' : ''}
      ` : ''}
      <button data-act="welcome-continue" class="welcome-continue primary">Continuar</button>
    </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('[data-act="welcome-continue"]')!.addEventListener('click', hideWelcomeModal);
}

export function hideWelcomeModal(): void {
  const el = overlay;
  overlay = null;
  if (el) closeOverlay(el, () => el.remove());
}