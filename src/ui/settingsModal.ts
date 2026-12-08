// ─────────────────────────────────────────────────────────────────────────────
// Modal de Configurações: exportar save (.json com data/hora no nome),
// importar save (upload → validação → preview → confirmação), limite de
// offline e reset de progresso com confirmação DUPLA.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import type { SaveManager } from '../save/save';
import { SaveManager as SM } from '../save/save';
import { downloadSave, readSaveFile, summarizeSave } from '../save/io';
import type { SaveData } from '../save/schema';
import { icon } from './pixelIcons';
import { setMuted } from './audio';

export interface SettingsCallbacks {
  onImport(data: SaveData): void;
  onReset(): void;
}

const CAP_OPTIONS = [4, 8, 12, 24, 48];

export class SettingsModal {
  private overlay: HTMLElement;
  private open = false;
  private pendingImport: SaveData | null = null;
  private pendingReset = false;
  private resetTimer: number | null = null;

  constructor(
    private core: GameCore,
    private sm: SaveManager,
    private cb: SettingsCallbacks,
  ) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = '<div class="modal-panel set"></div>';
    document.body.appendChild(this.overlay);
    this.overlay.addEventListener('click', (e) => this.onClick(e));
    this.overlay.addEventListener('change', (e) => this.onChange(e));
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    this.open = true;
    this.pendingImport = null;
    this.overlay.hidden = false;
    this.render();
  }

  close(): void {
    this.open = false;
    this.overlay.hidden = true;
  }

  isOpen(): boolean {
    return this.open;
  }

  private render(): void {
    const panel = this.overlay.querySelector('.modal-panel')!;
    const last = this.sm.lastSavedAt();
    const preview = this.pendingImport ? summarizeSave(this.pendingImport) : null;

    panel.innerHTML = `
      <header class="inv-head">
        <h2>${icon('gear', 24)} Opções</h2>
        <div class="inv-tabs"></div>
        <button data-act="close" class="inv-close" title="Fechar (Esc)">X</button>
      </header>
      <div class="set-body">
        <section class="set-section">
          <h3>Save</h3>
          <div class="set-row">
            <button data-act="export">${icon('download', 12)} Exportar</button>
            <button data-act="import-pick">${icon('upload', 12)} Importar</button>
            <input type="file" accept=".json,application/json" data-act="import-file" hidden>
          </div>
          ${preview ? `
            <div class="set-preview">
              <div class="set-preview-title">Importar este save?</div>
              <div>Fase <b>${preview.stage}</b> · Nível <b>${preview.level}</b> · Ouro <b>${preview.gold}</b> · ${preview.kills} kills</div>
              <div class="set-preview-date">Salvo em ${preview.savedAt}</div>
              <div class="set-row">
                <button data-act="import-confirm" class="danger">Sobrescrever</button>
                <button data-act="import-cancel">Cancelar</button>
              </div>
            </div>` : ''}
          <div class="set-note">${last ? `Último save: ${new Date(last).toLocaleString('pt-BR')}` : 'Nenhum save ainda.'}</div>
        </section>

        <section class="set-section">
          <h3>Exibição</h3>
          <div class="set-row">
            <label>Modo compacto (taskbar)</label>
            <button data-act="compact" class="${this.core.state.settings.compact ? 'active' : ''}">
              ${this.core.state.settings.compact ? 'Ligado' : 'Desligado'}
            </button>
          </div>
          <div class="set-row">
            <label>Sons (bips de combate)</label>
            <button data-act="sound" class="${this.core.state.settings.muted ? '' : 'active'}" data-tip="${this.core.state.settings.muted ? 'Som desligado' : 'Som ligado'}">
              ${icon(this.core.state.settings.muted ? 'mute' : 'sound', 12)} ${this.core.state.settings.muted ? 'Desligado' : 'Ligado'}
            </button>
          </div>
          <div class="set-note">Espreme o HUD e faz o jogo preencher a janela inteira — bom para janela estreita ou segunda tela. O som sintetiza bips chiptune (sem arquivos) e silencia com a aba oculta.</div>
        </section>

        <section class="set-section">
          <h3>Progresso offline</h3>
          <div class="set-row">
            <label>Teto de tempo simulado:
              <select data-act="cap">
                ${CAP_OPTIONS.map((h) => `<option value="${h}" ${this.core.state.settings.offlineCapHours === h ? 'selected' : ''}>${h}h</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="set-note">O tempo além do teto não é simulado (evita progresso infinito fora do ar).</div>
        </section>

        <section class="set-section danger">
          <h3>Zona de perigo</h3>
          <button data-act="reset" class="danger ${this.pendingReset ? 'armed' : ''}">
            ${icon('trash', 12)} ${this.pendingReset ? 'Certeza? Clique de novo' : 'Resetar progresso'}
          </button>
          <div class="set-note">O save atual vai para o backup rotativo antes de apagar.</div>
        </section>
      </div>`;
  }

  private async onClick(e: Event): Promise<void> {
    const target = e.target as HTMLElement;
    const actEl = target.closest('[data-act]') as HTMLElement | null;
    if (!actEl) return;
    const act = actEl.dataset.act!;

    switch (act) {
      case 'close': this.close(); break;
      case 'export': downloadSave(SM.serialize(this.core)); break;
      case 'import-pick': (this.overlay.querySelector('[data-act="import-file"]') as HTMLInputElement).click(); break;
      case 'import-cancel': this.pendingImport = null; this.render(); break;
      case 'import-confirm':
        if (this.pendingImport) {
          this.cb.onImport(this.pendingImport);
          this.pendingImport = null;
          this.close();
        }
        break;
      case 'sound': {
        this.core.state.settings.muted = !this.core.state.settings.muted;
        setMuted(this.core.state.settings.muted);
        this.sm.save(this.core); // salva já (a opção é do save)
        this.render();
        break;
      }
      case 'compact': {
        this.core.state.settings.compact = !this.core.state.settings.compact;
        document.body.classList.toggle('compact', this.core.state.settings.compact);
        this.sm.save(this.core); // salva já (a opção é do save)
        this.render();
        break;
      }
      case 'reset':
        if (!this.pendingReset) {
          this.pendingReset = true;
          this.render();
          this.resetTimer = window.setTimeout(() => { this.pendingReset = false; this.render(); }, 4000);
        } else {
          if (this.resetTimer) clearTimeout(this.resetTimer);
          this.pendingReset = false;
          this.cb.onReset();
          this.close();
        }
        break;
      default: break;
    }
  }

  private async onChange(e: Event): Promise<void> {
    const target = e.target as HTMLElement;
    const act = target.dataset.act;
    if (act === 'cap') {
      this.core.state.settings.offlineCapHours = Number((target as HTMLSelectElement).value);
      this.render();
    } else if (act === 'import-file') {
      const input = target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      const res = await readSaveFile(file);
      if (res.ok) {
        this.pendingImport = res.data;
      } else {
        this.pendingImport = null;
        const note = this.overlay.querySelector('.set-note');
        if (note) note.textContent = `Arquivo rejeitado: ${res.error}`;
      }
      this.render();
      input.value = '';
    }
  }
}