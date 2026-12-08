// ─────────────────────────────────────────────────────────────────────────────
// Migração de saves entre versões. Cada versão nova adiciona uma entrada em
// `migrations`: (save da versão N) → save da versão N+1. A cadeia roda até
// chegar em SAVE_VERSION. Saves de versão FUTURA são recusados (não dá para
// descer de versão sem regra). Saves abaixo de MIN_SAVE_VERSION são de antes
// de uma mudança que exige recomeçar (ex.: v5, sets de itens) e são recusados
// como `outdated`: o jogo começa do zero.
// ─────────────────────────────────────────────────────────────────────────────

import { validateSave, type SaveData } from './schema';

export const SAVE_VERSION = 5;

/** v5: sets de itens + atributos novos. Saves anteriores não são aproveitados. */
export const MIN_SAVE_VERSION = 5;

export type Migration = (save: Record<string, unknown>) => Record<string, unknown>;

/**
 * Registro de migrações: migrations[N] leva um save da versão N para a N+1.
 * A cadeia roda até SAVE_VERSION; saves de versão futura são recusados.
 * (vazio desde a v5: as anteriores foram descartadas com o reinício)
 */
export const migrations: Record<number, Migration> = {};

export type MigrateResult =
  | { ok: true; data: SaveData }
  | { ok: false; error: string; outdated?: true };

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
  if (data.version < MIN_SAVE_VERSION) {
    return {
      ok: false,
      outdated: true,
      error: `save da versão ${data.version}, de antes do novo sistema de itens (precisa ser da versão ${MIN_SAVE_VERSION} ou mais nova)`,
    };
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
