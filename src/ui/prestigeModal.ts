// ─────────────────────────────────────────────────────────────────────────────
// Modal de Prestígio: renascer com tokens (1 a cada 10 fases alcançadas) que
// dão bônus permanente (+5%/token de dano, vida, ouro e XP). Confirmação em
// dois cliques, no padrão do reset das configurações.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { BALANCE } from '../config/balance';
import { icon } from './pixelIcons';
import { formatNum } from './hud';

export class PrestigeModal {
  private overlay: HTMLElement;
  private open = false;
  private pending = false;
  private timer: number | null = null;

  constructor(private core: GameCore) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = '<div class="modal-panel prest"></div>';
    document.body.appendChild(this.overlay);
    this.overlay.addEventListener('click', (e) => this.onClick(e));
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    this.open = true;
    this.pending = false;
    this.overlay.hidden = false;
    this.render();
  }

  close(): void {
    this.open = false;
    this.overlay.hidden = true;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.pending = false;
  }

  isOpen(): boolean {
    return this.open;
  }

  private render(): void {
    const panel = this.overlay.querySelector('.modal-panel')!;
    const eco = this.core.state.economy;
    const gain = this.core.prestigeGain();
    const pct = BALANCE.prestige.perTokenPct;
    const can = this.core.canPrestige();
    const need = Math.max(0, BALANCE.prestige.minStage - this.core.state.progress.highestStage);

    panel.innerHTML = `
      <header class="inv-head">
        <h2>${icon('skull', 24)} Prestígio</h2>
        <div class="inv-tabs"></div>
        <button data-act="close" class="inv-close" title="Fechar (Esc)">X</button>
      </header>
      <div class="prest-body">
        <section class="set-section">
          <h3>Sua herança</h3>
          <div class="prest-stats">
            <div><span>Nível de prestígio</span><b>${eco.prestigeLevel}</b></div>
            <div><span>Tokens</span><b>${formatNum(eco.prestigeTokens)}</b></div>
            <div><span>Bônus atual</span><b>+${eco.prestigeTokens * pct}%</b></div>
          </div>
          <div class="set-note">
            Cada token dá <b>+${pct}%</b> de dano, vida, ouro e XP — para sempre,
            em todas as vidas. (Dano, vida e XP; ouro com o mesmo percentual.)
          </div>
        </section>

        <section class="set-section">
          <h3>Renascer agora</h3>
          ${gain >= 1 ? `
            <div class="prest-gain">${icon('skull', 32)} Você ganha <b>+${gain} token${gain > 1 ? 's' : ''}</b> ao renascer</div>`
          : `
            <div class="prest-locked">${icon('lock', 24)} Alcançe a fase <b>${BALANCE.prestige.minStage}</b> para ganhar o
            1º token${need > 0 ? ` (faltam ${need} fases)` : ''}. Depois, 1 token a cada 10 fases.</div>`}
          <div class="prest-reset">
            <div><span class="ok">Fica:</span> tokens, nível de prestígio, recorde ∞, automação e opções.</div>
            <div><span class="bad">Zera:</span> herói (nível 1, atributos base), ouro, upgrades, inventário, equipamento e fases.</div>
          </div>
          <button data-act="prestige" class="danger ${this.pending ? 'armed' : ''}" ${can ? '' : 'disabled'}>
            ${icon('skull', 12)} ${this.pending ? 'Certeza? Vai perder tudo' : 'Renascer'}
          </button>
        </section>
      </div>`;
  }

  private onClick(e: Event): void {
    const target = e.target as HTMLElement;
    const actEl = target.closest('[data-act]') as HTMLElement | null;
    if (!actEl) return;
    switch (actEl.dataset.act) {
      case 'close': this.close(); break;
      case 'prestige':
        if (!this.pending) {
          this.pending = true;
          this.render();
          this.timer = window.setTimeout(() => { this.pending = false; this.render(); }, 4000);
        } else {
          if (this.timer) clearTimeout(this.timer);
          this.pending = false;
          if (this.core.doPrestige()) this.close();
        }
        break;
      default: break;
    }
  }
}