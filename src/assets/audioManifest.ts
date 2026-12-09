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
  'sfx.chest': { volume: 0.8 },
  'sfx.levelup': { volume: 0.8 },
  'sfx.heroDeath': { volume: 0.8 },
  'sfx.hurt': { volume: 0.55 },
  'sfx.dodge': { volume: 0.4 },
  ...Object.fromEntries(['poison', 'bleed', 'burn', 'chill', 'stun', 'shield'].map((k) => [`sfx.st.${k}`, { volume: 0.45 }])),
  'sfx.sword': { volume: 0.35 },
  'sfx.dagger': { volume: 0.35 },
  ...Object.fromEntries(['arcane', 'fire', 'ice', 'poison', 'blood'].map((k) => [`sfx.shot.${k}`, { volume: 0.6 }])),
  // especiais de chefão (receitas em ui/audio.ts)
  ...Object.fromEntries(['slam', 'quake', 'summon', 'drain', 'plague', 'inferno', 'frostNova', 'enrage',
    'iceRain', 'meteor', 'acidRain', 'lightning'].map((k) => [`sfx.sp.${k}`, { volume: 0.85 }])),
};