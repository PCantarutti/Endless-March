// ─────────────────────────────────────────────────────────────────────────────
// Cliente do Web Worker de simulação offline. Se o Worker falhar (ambiente
// sem suporte), cai no fallback síncrono — o jogo continua, só trava um pouco.
// ─────────────────────────────────────────────────────────────────────────────

import { simulateOffline, type OfflineResult } from '../core/offline';
import type { SaveData } from './schema';

export function runOfflineSim(save: SaveData, seconds: number): Promise<OfflineResult> {
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/offline.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      // sem Worker: simulação síncrona no fallback
      resolve(simulateOffline(save.state, seconds));
      return;
    }
    const done = (res: OfflineResult) => { worker?.terminate(); resolve(res); };
    worker.onmessage = (e: MessageEvent<{ ok: boolean } & Partial<OfflineResult> & { error?: string }>) => {
      if (e.data.ok && e.data.state) done({ state: e.data.state, summary: e.data.summary! });
      else resolve(simulateOffline(save.state, seconds)); // fallback em erro
    };
    worker.onerror = () => resolve(simulateOffline(save.state, seconds));
    worker.postMessage({ save, seconds });
  });
}