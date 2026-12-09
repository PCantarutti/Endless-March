// ─────────────────────────────────────────────────────────────────────────────
// SaveManager: grava/carrega o save no localStorage com backup rotativo.
// Chaves: EM_save (atual), EM_save_b1..b3 (backups), EM_save_corrupt (órfão),
// EM_save_old (save de versão antiga, guardado quando o jogo recomeça do zero).
// As OPÇÕES ficam à parte, em EM_settings: o save (e o arquivo exportado) não
// as leva, e reset/import/save corrompido não mexem nelas.
// Até a v4 o prefixo era th_: um th_save encontrado conta como save antigo.
// O storage é injetável para os testes rodarem em node puro.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import type { SettingsState } from '../core/types';
import { SAVE_VERSION, migrateSave } from './migrate';
import { SettingsSchema } from './schema';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function browserStorage(): StorageLike {
  return window.localStorage;
}

export type LoadResult =
  | { ok: true; data: import('./schema').SaveData }
  | { ok: false; reason: 'empty' | 'corrupt' | 'outdated'; error?: string };

/** Chaves do prefixo antigo (th_), removidas quando o save antigo é aposentado. */
const LEGACY_KEYS = [
  'th_save', 'th_save_b1', 'th_save_b2', 'th_save_b3', 'th_save_corrupt', 'th_save_old',
  'th_ui_inv_sort', 'th_ui_inv_pos', 'th_ui_inv_cards',
];

export class SaveManager {
  constructor(
    private storage: StorageLike = browserStorage(),
    private key = 'EM_save',
    private backupCount = 3,
    private settingsKey = 'EM_settings',
  ) {}

  /** Serializa o progresso no formato de save (sem as opções: elas têm chave própria). */
  static serialize(core: GameCore) {
    const { settings: _opts, ...state } = core.serialize();
    return {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      state,
    };
  }

  /** Opções salvas (EM_settings); null se ainda não existem (save antigo). */
  loadSettings(): SettingsState | null {
    const raw = this.storage.getItem(this.settingsKey);
    if (!raw) return null;
    try { return SettingsSchema.parse(JSON.parse(raw)); } catch { return null; }
  }

  saveSettings(settings: SettingsState): void {
    this.storage.setItem(this.settingsKey, JSON.stringify(settings));
  }

  /** Grava o save atual, girando o anterior para o backup rotativo
   *  (novo b1 ← atual; b2 ← b1; b3 ← b2). */
  save(core: GameCore): void {
    const current = this.storage.getItem(this.key);
    if (current) {
      for (let i = this.backupCount; i >= 1; i--) {
        const src = i === 1 ? current : this.storage.getItem(`${this.key}_b${i - 1}`);
        if (src) this.storage.setItem(`${this.key}_b${i}`, src);
        else this.storage.removeItem(`${this.key}_b${i}`);
      }
    }
    this.storage.setItem(this.key, JSON.stringify(SaveManager.serialize(core)));
    this.saveSettings(core.state.settings);
  }

  /** Carrega + migra + valida. Corrompido → órfão EM_save_corrupt (não apaga). */
  load(): LoadResult {
    const raw = this.storage.getItem(this.key);
    if (raw === null || raw === '') {
      // save do prefixo antigo (th_, até a v4): aposenta e recomeça
      const legacy = this.storage.getItem('th_save');
      if (legacy) {
        this.storage.setItem(`${this.key}_old`, legacy);
        for (const k of LEGACY_KEYS) this.storage.removeItem(k);
        return { ok: false, reason: 'outdated', error: 'save da versão antiga (th_save)' };
      }
      return { ok: false, reason: 'empty' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return this.corrupt(raw, 'JSON inválido');
    }
    const res = migrateSave(parsed);
    if (!res.ok && res.outdated) {
      // versão antiga demais: guarda o save velho e recomeça do zero (o próximo
      // autosave grava o jogo novo; os backups antigos saem para não voltarem)
      this.storage.setItem(`${this.key}_old`, raw);
      this.storage.removeItem(this.key);
      for (let i = 1; i <= this.backupCount; i++) this.storage.removeItem(`${this.key}_b${i}`);
      return { ok: false, reason: 'outdated', error: res.error };
    }
    if (!res.ok) return this.corrupt(raw, res.error);
    // opções vêm da chave própria; save antigo (sem EM_settings) usa as de dentro dele
    res.data.state.settings = this.loadSettings() ?? res.data.state.settings;
    return { ok: true, data: res.data };
  }

  private corrupt(raw: string, error: string): LoadResult {
    // preserva o conteúdo ruins num órfão nomeado, sem destruir o atual
    this.storage.setItem(`${this.key}_corrupt`, raw);
    return { ok: false, reason: 'corrupt', error };
  }

  /** Apaga o save atual (mantém backups). Usado no reset com confirmação. */
  clear(): void {
    this.storage.removeItem(this.key);
  }

  lastSavedAt(): number | null {
    const raw = this.storage.getItem(this.key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { savedAt?: number };
      return typeof parsed.savedAt === 'number' ? parsed.savedAt : null;
    } catch {
      return null;
    }
  }
}