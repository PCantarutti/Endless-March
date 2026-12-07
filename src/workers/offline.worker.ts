// ─────────────────────────────────────────────────────────────────────────────
// Web Worker da simulação offline: roda simulateOffline fora da thread da UI
// pra não travar o jogo durante o resumo de boas-vindas.
// ─────────────────────────────────────────────────────────────────────────────

import { simulateOffline } from '../core/offline';
import type { SaveData } from '../save/schema';

self.onmessage = (e: MessageEvent<{ save: SaveData; seconds: number }>) => {
  const { save, seconds } = e.data;
  try {
    const result = simulateOffline(save.state, seconds);
    (self as unknown as Worker).postMessage({ ok: true, ...result });
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};