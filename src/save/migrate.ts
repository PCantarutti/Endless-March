// ─────────────────────────────────────────────────────────────────────────────
// Migração de saves entre versões. Cada versão nova adiciona uma entrada em
// `migrations`: (save da versão N) → save da versão N+1. A cadeia roda até
// chegar em SAVE_VERSION. Saves de versão FUTURA são recusados (não dá para
// descer de versão sem regra).
// ─────────────────────────────────────────────────────────────────────────────

import { validateSave, type SaveData } from './schema';

export const SAVE_VERSION = 3;

export type Migration = (save: Record<string, unknown>) => Record<string, unknown>;

/**
 * Registro de migrações: migrations[N] leva um save da versão N para a N+1.
 * A cadeia roda até SAVE_VERSION; saves de versão futura são recusados.
 */
export const migrations: Record<number, Migration> = {
  /** v1 → v2 (Etapa 4): mapa infinito — recorde em progress.endlessBest. */
  1: (s) => {
    const state = s.state as Record<string, unknown>;
    const progress = state.progress as Record<string, unknown>;
    return {
      ...s,
      version: 2,
      state: { ...state, progress: { ...progress, endlessBest: 0 } },
    };
  },
  /** v2 → v3 (Etapa 5): prestígio — controla as fases já contadas em tokens. */
  2: (s) => {
    const state = s.state as Record<string, unknown>;
    const economy = state.economy as Record<string, unknown>;
    return {
      ...s,
      version: 3,
      state: { ...state, economy: { ...economy, prestigeClaimed: 0 } },
    };
  },
};

export type MigrateResult = { ok: true; data: SaveData } | { ok: false; error: string };

export function migrateSave(raw: unknown): MigrateResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'save não é um objeto' };
  }
  let data = raw as Record<string, unknown>;
  if (typeof data.version !== 'number') {
    return { ok: false, error: 'save sem campo version' };
  }
  if (data.version > SAVE_VERSION) {
    return { ok: false, error: `save da versão ${data.version} (jogo suporta até ${SAVE_VERSION})` };
  }
  // sobe na cadeia de migração (relê data.version a cada volta: o step muda o version)
  while (typeof data.version === 'number' && data.version < SAVE_VERSION) {
    const step = migrations[data.version];
    if (!step) {
      return { ok: false, error: `não há migração da versão ${data.version} para a ${data.version + 1}` };
    }
    data = step(data);
  }
  try {
    return { ok: true, data: validateSave(data) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}