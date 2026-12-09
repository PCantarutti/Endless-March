// ─────────────────────────────────────────────────────────────────────────────
// Som procedural (WebAudio, sem arquivos): bips chiptune sintetizados por
// evento do jogo. O mudo vem de settings.muted; o contexto só toca depois da
// primeira interação (política de autoplay dos navegadores). Throttle por id
// evita tempestade de som em DoT/multi-alvo.
// ─────────────────────────────────────────────────────────────────────────────

import { audioManifest } from '../assets/audioManifest';

interface Note {
  f0: number;
  /** frequência final (varredura); omitir = nota fixa */
  f1?: number;
  /** duração em segundos */
  dur: number;
  type?: OscillatorType;
  /** multiplicador de volume da nota */
  vol?: number;
  /** atraso em segundos a partir do início */
  delay?: number;
}

/** Receitas por id do audioManifest: sequência de notas (square/saw = chiptune). */
export const RECIPES: Record<string, Note[]> = {
  'sfx.hit': [{ f0: 320, f1: 120, dur: 0.06, type: 'square' }],
  'sfx.crit': [
    { f0: 560, f1: 180, dur: 0.11, type: 'square' },
    { f0: 980, f1: 320, dur: 0.09, type: 'sawtooth', vol: 0.5 },
  ],
  'sfx.death': [{ f0: 220, f1: 45, dur: 0.24, type: 'sawtooth' }],
  'sfx.explode': [
    { f0: 120, f1: 30, dur: 0.35, type: 'sawtooth', vol: 1.2 },
    { f0: 60, f1: 25, dur: 0.4, type: 'square', vol: 0.8 },
  ],
  'sfx.chest': [
    { f0: 392, dur: 0.07, type: 'square' },
    { f0: 523, dur: 0.07, delay: 0.07, type: 'square' },
    { f0: 659, dur: 0.11, delay: 0.14, type: 'square' },
  ],
  'sfx.levelup': [
    { f0: 523, dur: 0.08, type: 'square' },
    { f0: 659, dur: 0.08, delay: 0.08, type: 'square' },
    { f0: 784, dur: 0.08, delay: 0.16, type: 'square' },
    { f0: 1046, dur: 0.16, delay: 0.24, type: 'triangle' },
  ],
  'sfx.heroDeath': [{ f0: 170, f1: 28, dur: 0.6, type: 'sawtooth', vol: 1.1 }],
  'sfx.boss': [
    { f0: 80, f1: 45, dur: 0.5, type: 'sawtooth', vol: 1.3 },
    { f0: 200, f1: 90, dur: 0.4, type: 'square', vol: 0.6, delay: 0.05 },
  ],
};

/** Canais de volume (slider próprio nas Opções). Efeito novo = um canal aqui
 *  (e o id dele em SFX_CHANNEL, ou `ch` nas funções de síntese). */
export const AUDIO_CHANNELS = [
  { id: 'combat', label: 'Combate' },
  { id: 'chests', label: 'Baús' },
  { id: 'notify', label: 'Notificações' },
] as const;
export type AudioChannel = (typeof AUDIO_CHANNELS)[number]['id'];

/** canal de cada receita; omitido = combate */
const SFX_CHANNEL: Partial<Record<string, AudioChannel>> = {
  // avisos: subiu de nível, caiu baú
  'sfx.levelup': 'notify',
  'sfx.chest': 'notify',
};

const volumes: Partial<Record<string, number>> = {};
/** Volume de um canal (0..1); sem valor salvo = 1. */
export function getVolume(ch: string): number { return volumes[ch] ?? 1; }
export function setVolume(ch: string, v: number): void { volumes[ch] = Math.max(0, Math.min(1, v)); }
/** Aplica os volumes salvos (settings.volumes). */
export function applyVolumes(v: Record<string, number>): void {
  for (const { id } of AUDIO_CHANNELS) setVolume(id, v[id] ?? 1);
}

/** Intervalo mínimo entre toques do MESMO id (ms): anti-spam de DoT/fila. */
const MIN_GAP_MS: Record<string, number> = { 'sfx.hit': 70, 'sfx.crit': 60, 'sfx.death': 90 };
const MASTER = 0.22;

let ctx: AudioContext | null = null;
let muted = false;
const lastPlay = new Map<string, number>();

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
  }
  if (ctx.state === 'suspended' && !muted) void ctx.resume();
  return ctx;
}

export function setMuted(m: boolean): void {
  muted = m;
  if (m && ctx && ctx.state === 'running') void ctx.suspend();
  else if (!m && ctx) void ctx.resume();
}

export function isMuted(): boolean {
  return muted;
}

/** Política de autoplay: o AudioContext só nasce após a primeira interação. */
export function attachAudioUnlock(): void {
  const unlock = (): void => {
    ensureCtx();
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  };
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
}

/** Aba oculta → suspende o áudio (idle game não precisa de som na ausência). */
export function attachAudioVisibility(): void {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (!muted) void ctx.resume();
  });
}

export function playSfx(id: string): void {
  if (muted) return;
  const notes = RECIPES[id];
  if (!notes) return;
  const now = performance.now();
  const gap = MIN_GAP_MS[id] ?? 120;
  if (now - (lastPlay.get(id) ?? -Infinity) < gap) return;
  lastPlay.set(id, now);
  const chVol = getVolume(SFX_CHANNEL[id] ?? 'combat');
  if (chVol <= 0) return;
  const ac = ensureCtx();
  if (!ac || ac.state !== 'running') return;
  const base = (audioManifest[id]?.volume ?? 0.6) * MASTER * chVol;
  const t0 = ac.currentTime;
  for (const n of notes) {
    const t = t0 + (n.delay ?? 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const vol = Math.max(0.001, base * (n.vol ?? 1));
    osc.type = n.type ?? 'square';
    osc.frequency.setValueAtTime(n.f0, t);
    if (n.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, n.f1), t + n.dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + n.dur + 0.03);
  }
}
// ── síntese direta p/ a abertura de baús ─────────────────────────────────────
// Volumes já são absolutos (≈0.05) e saem no canal "chests".
let lastTick = 0;
const CHEST_VOL = (): number => getVolume('chests');

function live(): AudioContext | null {
  if (muted || CHEST_VOL() <= 0) return null;
  const ac = ensureCtx();
  return ac && ac.state === 'running' ? ac : null;
}

/** Nota simples; slide = Hz somados até o fim (varredura). */
export function tone(freq: number, dur = 0.08, type: OscillatorType = 'square', vol = 0.05, slide = 0, delay = 0): void {
  const ac = live();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(Math.max(0.0001, vol * CHEST_VOL()), t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

/** Ruído branco decaindo, com lowpass (explosões, impactos). */
export function noise(dur = 0.2, vol = 0.08, cutoff = 1200): void {
  const ac = live();
  if (!ac) return;
  const n = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ac.createBufferSource();
  const lp = ac.createBiquadFilter();
  const g = ac.createGain();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  g.gain.value = vol * CHEST_VOL();
  src.buffer = buf;
  src.connect(lp).connect(g).connect(ac.destination);
  src.start();
}

/** Arpejo: uma nota a cada `gap` segundos. */
export function arp(notes: number[], gap: number, vol = 0.045): void {
  notes.forEach((f, i) => tone(f, 0.14, 'square', vol, 0, i * gap));
}

/** Clique curto da roleta (throttle 20ms: rolagem rápida não vira chiado). */
export function tick(freq: number): void {
  const ac = live();
  if (!ac || ac.currentTime - lastTick < 0.02) return;
  lastTick = ac.currentTime;
  tone(freq, 0.018, 'square', 0.022);
  tone(freq * 2, 0.008, 'square', 0.01);
}

/** Zumbido contínuo subindo de f0 a f1 (sawtooth + lowpass). Devolve quem para. */
export function hum(f0: number, f1: number, dur: number, vol = 0.05): () => void {
  const ac = live();
  if (!ac) return () => undefined;
  const t0 = ac.currentTime;
  const osc = ac.createOscillator();
  const lp = ac.createBiquadFilter();
  const g = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f0, t0);
  osc.frequency.linearRampToValueAtTime(f1, t0 + dur);
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * CHEST_VOL()), t0 + Math.max(0.05, dur * 0.8));
  osc.connect(lp).connect(g).connect(ac.destination);
  osc.start(t0);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const now = ac.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.stop(now + 0.12);
  };
}
