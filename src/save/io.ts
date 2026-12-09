// ─────────────────────────────────────────────────────────────────────────────
// Exportar/importar save como arquivo .json.
// Importar: lê o arquivo, migra + valida, e devolve os dados pro modal mostrar
// um PREVIEW (fase, nível, data) antes de sobrescrever o progresso atual.
// ─────────────────────────────────────────────────────────────────────────────

import { migrateSave } from './migrate';
import type { SaveData } from './schema';

export function saveFileName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `endless-march-save-${stamp}.json`;
}

/** Dispara o download do save atual (SaveManager.serialize: sem as opções). */
export function downloadSave(data: object): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = saveFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export type ImportResult = { ok: true; data: SaveData } | { ok: false; error: string };

/** Lê um arquivo .json de save e valida (sem aplicar nada). */
export async function readSaveFile(file: File): Promise<ImportResult> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'não foi possível ler o arquivo' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'arquivo não é um JSON válido' };
  }
  const res = migrateSave(parsed);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, data: res.data };
}

/** Resumo pra preview no modal de importação. */
export function summarizeSave(
  data: { savedAt: number; state: Pick<SaveData['state'], 'progress' | 'hero' | 'economy' | 'meta'> },
): { stage: number; level: number; gold: number; savedAt: string; kills: number } {
  return {
    stage: data.state.progress.stage,
    level: data.state.hero.level,
    gold: data.state.economy.gold,
    savedAt: new Date(data.savedAt).toLocaleString('pt-BR'),
    kills: data.state.meta.totalKills,
  };
}