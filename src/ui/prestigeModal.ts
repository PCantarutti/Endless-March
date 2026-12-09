// ─────────────────────────────────────────────────────────────────────────────
// Modal de Prestígio: renascer com tokens (1 a cada 10 fases alcançadas) que
// dão bônus permanente (+5%/token de dano, vida, ouro e XP). Confirmação em
// dois cliques, no padrão do reset das configurações. Aba de estatísticas da
// conta (meta.stats + o que o save já guarda), atualizada a cada 1s.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { BALANCE } from '../config/balance';
import { icon } from './pixelIcons';
import { formatNum } from './hud';
import { RARITY_ORDER } from '../core/types';
import { ITEM_BASES } from '../data/items';
import { STANDARD_TOTAL, stageLabel } from '../core/stageGen';
import { openOverlay, closeOverlay } from './modalFx';

const RARITY_PT: Record<string, string> = {
  common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário',
};

/** 3725s → "1h 02m" */
function fmtTime(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

export class PrestigeModal {
  private overlay: HTMLElement;
  private open = false;
  private pending = false;
  private timer: number | null = null;
  private tab: 'prestige' | 'stats' = 'prestige';
  private refresh: number | null = null;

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
    openOverlay(this.overlay);
    this.render();
    // estatísticas mudam com o jogo rodando atrás do modal
    this.refresh = window.setInterval(() => { if (this.tab === 'stats') this.render(); }, 1000);
  }

  close(): void {
    this.open = false;
    closeOverlay(this.overlay);
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.refresh) { clearInterval(this.refresh); this.refresh = null; }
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

    const scroll = panel.scrollTop; // a atualização de 1s não pode pular a rolagem
    const tabBtn = (t: 'prestige' | 'stats', ic: string, tip: string): string =>
      `<button data-act="tab" data-value="${t}" class="tab-btn ${this.tab === t ? 'active' : ''}" data-tip="${tip}" aria-label="${tip}">${icon(ic, 20)}</button>`;
    const head = `
      <header class="inv-head">
        <h2>${icon(this.tab === 'stats' ? 'star' : 'skull', 24)} ${this.tab === 'stats' ? 'Estatísticas' : 'Prestígio'}</h2>
        <div class="inv-tabs">${tabBtn('prestige', 'skull', 'Prestígio')}${tabBtn('stats', 'star', 'Estatísticas')}</div>
        <button data-act="close" class="inv-close" title="Fechar (Esc)">X</button>
      </header>`;
    if (this.tab === 'stats') {
      panel.innerHTML = `${head}<div class="prest-body">${this.renderStats()}</div>`;
      panel.scrollTop = scroll;
      return;
    }

    panel.innerHTML = `${head}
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

  private renderStats(): string {
    const s = this.core.state, st = s.meta.stats, n = (k: string): number => st[k] ?? 0;
    const row = (label: string, value: string, cls = ''): string => `<div><span>${label}</span><b class="${cls}">${value}</b></div>`;
    const sec = (title: string, rows: string[]): string =>
      `<section class="set-section"><h3>${title}</h3><div class="prest-stats stats-grid">${rows.join('')}</div></section>`;
    const kinds: [string, string][] = [['common', 'Comuns'], ['rare', 'Raros'], ['legendary', 'Lendários']];
    const opened = kinds.reduce((t, [k]) => t + n(`chestsOpened_${k}`), 0);
    const since = new Date(s.meta.createdAt).toLocaleDateString('pt-BR');
    return [
      sec('Geral', [
        row('Tempo de jogo', fmtTime(n('playTime'))),
        row('Jogando desde', since),
        row('Nível do herói', String(s.hero.level)),
        row('Fase mais alta', stageLabel(s.progress.highestStage)),
        row('Recorde ∞', s.progress.endlessBest ? `∞-${s.progress.endlessBest}` : '—'),
        row('Fases concluídas', formatNum(n('stagesCleared'))),
        row('Mapas padrão', `${Math.min(s.progress.highestStage, STANDARD_TOTAL)}/${STANDARD_TOTAL}`),
        row('Prestígios', String(s.economy.prestigeLevel)),
      ]),
      sec('Combate', [
        row('Abates', formatNum(s.meta.totalKills)),
        row('Chefões derrotados', formatNum(n('bossesKilled'))),
        row('Mini-chefes derrotados', formatNum(n('elitesKilled'))),
        row('Mortes', formatNum(s.meta.deaths), 'bad'),
        row('Dano causado', formatNum(n('damageDealt'))),
        row('Maior golpe', formatNum(n('highestHit'))),
        row('Críticos', formatNum(n('crits'))),
        row('Dano recebido', formatNum(n('damageTaken')), 'bad'),
        row('Golpes esquivados', formatNum(n('dodged'))),
        row('Vida recuperada', formatNum(n('healed'))),
        row('Ataques especiais sofridos', formatNum(n('bossSpecials'))),
      ]),
      sec('Economia', [
        row('Ouro ganho', formatNum(n('goldEarned'))),
        row('Ouro gasto', formatNum(n('goldSpent'))),
        row('Ouro atual', formatNum(s.economy.gold)),
        row('Itens vendidos', formatNum(n('itemsSold'))),
        row('Itens desmanchados', formatNum(n('itemsDismantled'))),
        row('Pó ganho', formatNum(n('dustEarned'))),
        row('Pó atual', formatNum(s.economy.dust)),
      ]),
      sec('Baús', [
        row('Baús ganhos', formatNum(kinds.reduce((t, [k]) => t + n(`chestsDropped_${k}`), 0))),
        row('Baús abertos', formatNum(opened)),
        ...kinds.map(([k, label]) => row(`· ${label}`, formatNum(n(`chestsOpened_${k}`)))),
        row('Baús fechados agora', formatNum(s.closedChests.length)),
      ]),
      sec('Itens', [
        row('Itens encontrados', formatNum(n('itemsFound'))),
        ...RARITY_ORDER.map((r) => row(`· ${RARITY_PT[r]}`, formatNum(n(`itemsFound_${r}`)), `t-${r}`)),
        row('Coleção', `${s.collection.length}/${ITEM_BASES.length * RARITY_ORDER.length}`),
      ]),
    ].join('');
  }

  private onClick(e: Event): void {
    const target = e.target as HTMLElement;
    const actEl = target.closest('[data-act]') as HTMLElement | null;
    if (!actEl) return;
    switch (actEl.dataset.act) {
      case 'close': this.close(); break;
      case 'tab': this.tab = actEl.dataset.value as 'prestige' | 'stats'; this.render(); break;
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