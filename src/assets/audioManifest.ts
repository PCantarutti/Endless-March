// ─────────────────────────────────────────────────────────────────────────────
// Manifesto de áudio (opcional). ids → arquivos; botão de mudo silencia tudo.
// No MVP não há arquivos: os ids existem para a UI já nascer pronta.
// ─────────────────────────────────────────────────────────────────────────────

export interface AudioDef {
  /** caminho relativo em public/assets/audio/ (vazio = som sintetizado depois) */
  file?: string;
  volume?: number;
}

export const audioManifest: Record<string, AudioDef> = {
  'sfx.hit': { volume: 0.5 },
  'sfx.crit': { volume: 0.7 },
  'sfx.death': { volume: 0.6 },
  'sfx.explode': { volume: 0.8 },
  'sfx.boss': { volume: 0.9 },
  'sfx.chest': { volume: 0.8 },
  'sfx.levelup': { volume: 0.8 },
  'sfx.heroDeath': { volume: 0.8 },
};