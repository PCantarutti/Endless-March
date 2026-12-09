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
  /** ruído em vez de onda: f0→f1 vira o corte do filtro. 'brown' = ruído grave
   *  (estrondo, trovão, explosão); true = branco (chiado, vento, estalo) */
  noise?: boolean | 'brown';
  filter?: BiquadFilterType;
  /** ressonância do filtro */
  q?: number;
  /** filtro passa-baixa fixo numa onda (tira o agudo "chiptune" do sawtooth/square) */
  lp?: number;
  /** distorção 0..1 (sujeira/peso em explosão, rugido, estalo de raio) */
  drive?: number;
  /** subida do volume em segundos (padrão 8ms; maior = entra crescendo) */
  attack?: number;
  /** segundos em que a nota quase se sustenta (cai só até 40%) antes de sumir no resto de dur */
  hold?: number;
}

/** n toques curtos espalhados em `span` segundos (pitch e atraso pseudo-aleatórios fixos) */
function scatter(n: number, span: number, f: [number, number], base: Omit<Note, 'f0' | 'delay'>): Note[] {
  return Array.from({ length: n }, (_, i) => {
    const r = ((i * 7919) % 97) / 97, q = ((i * 104729) % 89) / 89;
    return { ...base, f0: f[0] + (f[1] - f[0]) * r, delay: span * ((i + q * 0.8) / n) };
  });
}

/** Receitas por id do audioManifest: sequência de notas (square/saw = chiptune). */
export const RECIPES: Record<string, Note[]> = {
  // ── golpes normais: secos e graves (antes eram bips "fofos") ──
  // golpe que acerta um monstro: corte + baque
  'sfx.hit': [
    { noise: true, filter: 'bandpass', f0: 1800, f1: 600, dur: 0.05, vol: 0.7, q: 1.2 },
    { noise: 'brown', filter: 'lowpass', f0: 700, f1: 140, dur: 0.13, vol: 1.6, drive: 0.4 },
    { f0: 120, f1: 55, dur: 0.1, type: 'sine', vol: 1 },
  ],
  // crítico: pancada mais pesada, estalo e sub-grave
  'sfx.crit': [
    { noise: true, filter: 'highpass', f0: 2200, f1: 900, dur: 0.06, vol: 1, drive: 0.6 },
    { noise: 'brown', filter: 'lowpass', f0: 1300, f1: 90, dur: 0.28, vol: 2.2, drive: 0.6 },
    { f0: 95, f1: 35, dur: 0.24, type: 'sine', vol: 1.6 },
  ],
  // herói apanha: baque surdo no escudo/armadura
  'sfx.hurt': [
    { noise: 'brown', filter: 'lowpass', f0: 500, f1: 100, dur: 0.16, vol: 1.8, drive: 0.5 },
    { noise: true, filter: 'bandpass', f0: 900, f1: 400, dur: 0.06, vol: 0.6, q: 2 },
    { f0: 90, f1: 45, dur: 0.12, type: 'sine', vol: 1.1 },
  ],
  // Espada: baseada na referência "Sword Sound Effect" (raspar de metal subindo e
  // anel com os parciais medidos 3701/4402/4763/3317/4059 Hz), mas curta (~0,45s):
  // o cavaleiro ataca ~1x/s e o efeito longo cansava.
  'sfx.sword': [
    { noise: true, filter: 'bandpass', f0: 3200, f1: 5200, dur: 0.17, vol: 3, q: 3, attack: 0.12 },
    ...[0, 0.05, 0.1].map((d, i) => ({ noise: true as const, filter: 'bandpass' as const, f0: 3900 + i * 350, dur: 0.05, vol: 1.4 + i * 0.6, q: 5, delay: d })),
    ...([[3701, 1, 0.32], [4402, 0.69, 0.26], [4763, 0.62, 0.24], [3317, 0.55, 0.28], [4059, 0.38, 0.22]] as const)
      .map(([f, v, d]) => ({ f0: f, f1: f * 0.997, dur: d, type: 'sine' as const, vol: v * 0.42, delay: 0.13, attack: 0.004 })),
  ],
  // Adaga: baseada em "Katana Swing Cut", mas é CORTE, não sino: zunido rápido
  // passando (sopro que sobe e desce) + estalo de ruído do corte; o brilho
  // metálico (2604 Hz) fica só como um toque curto e baixo. ~0,3s.
  'sfx.dagger': [
    { noise: true, filter: 'bandpass', f0: 500, f1: 3200, dur: 0.1, vol: 2, q: 1.4, attack: 0.07 },
    { noise: true, filter: 'bandpass', f0: 3200, f1: 900, dur: 0.12, vol: 1.6, q: 1.4, delay: 0.08, attack: 0.01 },
    { noise: true, filter: 'bandpass', f0: 2300, f1: 4500, dur: 0.07, vol: 4, q: 1.2, delay: 0.08, attack: 0.004 },
    { noise: 'brown', filter: 'lowpass', f0: 500, f1: 150, dur: 0.08, vol: 0.9, delay: 0.09 },
    { f0: 2604, dur: 0.12, type: 'sine', vol: 0.05, delay: 0.09 },
  ],
  // disparos do ataque de longe, um por elemento do projétil
  'sfx.shot.arcane': [
    { noise: true, filter: 'bandpass', f0: 400, f1: 1300, dur: 0.22, vol: 2.2, q: 2, attack: 0.02 },
    { f0: 140, f1: 300, dur: 0.2, type: 'sawtooth', vol: 1, lp: 700 },
  ],
  'sfx.shot.fire': [
    { noise: 'brown', filter: 'lowpass', f0: 600, f1: 1500, dur: 0.25, vol: 1.4, attack: 0.03, drive: 0.5 },
    { noise: true, filter: 'bandpass', f0: 800, f1: 400, dur: 0.2, vol: 0.5, q: 1 },
  ],
  'sfx.shot.ice': [
    { noise: true, filter: 'bandpass', f0: 2400, f1: 900, dur: 0.2, vol: 2.4, q: 2.5, attack: 0.02 },
    { noise: 'brown', filter: 'lowpass', f0: 500, f1: 200, dur: 0.12, vol: 1.4 },
  ],
  'sfx.shot.poison': [
    { noise: true, filter: 'bandpass', f0: 700, f1: 350, dur: 0.2, vol: 2.2, q: 3, attack: 0.02 },
    { f0: 110, f1: 180, dur: 0.12, type: 'sine', vol: 1.4 },
  ],
  'sfx.shot.blood': [
    { noise: true, filter: 'bandpass', f0: 1100, f1: 300, dur: 0.18, vol: 2.2, q: 2.5, attack: 0.02 },
    { f0: 95, f1: 60, dur: 0.12, type: 'sine', vol: 1.4 },
  ],
  // esquiva: lâmina passando no vazio
  'sfx.dodge': [{ noise: true, filter: 'bandpass', f0: 400, f1: 1600, dur: 0.15, vol: 2.8, q: 1.2, attack: 0.05 }],

  // ── status aplicados (o "estalo" quando o efeito pega; a aura fica muda) ──
  // veneno: chiado úmido com bolhas
  'sfx.st.poison': [
    { noise: true, filter: 'bandpass', f0: 900, f1: 450, dur: 0.26, vol: 1, q: 2, attack: 0.02 },
    ...[0, 0.08, 0.15].map((d, i) => ({ f0: 150 + i * 30, f1: 260 + i * 30, dur: 0.06, type: 'sine' as const, vol: 0.45, delay: d })),
  ],
  // sangramento: talho molhado e respingo
  'sfx.st.bleed': [
    { noise: 'brown', filter: 'lowpass', f0: 900, f1: 200, dur: 0.15, vol: 1.5, drive: 0.3 },
    { noise: true, filter: 'bandpass', f0: 1500, f1: 600, dur: 0.08, vol: 0.8, q: 2 },
    { f0: 520, f1: 260, dur: 0.05, type: 'sine', vol: 0.5, delay: 0.11 },
  ],
  // queimadura: labareda acendendo e estalos
  'sfx.st.burn': [
    { noise: true, filter: 'bandpass', f0: 400, f1: 1800, dur: 0.26, vol: 1.4, q: 1, attack: 0.03 },
    { noise: 'brown', filter: 'lowpass', f0: 500, f1: 200, dur: 0.22, vol: 1.1, drive: 0.4 },
    ...[0.06, 0.13, 0.19].map((d) => ({ noise: true as const, filter: 'bandpass' as const, f0: 1500, dur: 0.03, vol: 0.9, q: 4, delay: d })),
  ],
  // congelar: gelo estalando e se fechando
  'sfx.st.chill': [
    { noise: true, filter: 'highpass', f0: 2500, f1: 1400, dur: 0.22, vol: 0.8, attack: 0.02 },
    ...[0, 0.05, 0.1, 0.16].map((d, i) => ({ noise: true as const, filter: 'bandpass' as const, f0: 1800 + i * 220, dur: 0.035, vol: 1, q: 5, delay: d })),
    { noise: 'brown', filter: 'lowpass', f0: 400, f1: 150, dur: 0.1, vol: 0.9 },
  ],
  // atordoar: pancada na cabeça e zumbido grave balançando
  'sfx.st.stun': [
    { noise: 'brown', filter: 'lowpass', f0: 800, f1: 120, dur: 0.13, vol: 1.7, drive: 0.4 },
    { f0: 160, f1: 95, dur: 0.32, type: 'sawtooth', vol: 0.7, lp: 500 },
    { f0: 230, f1: 150, dur: 0.28, type: 'sine', vol: 0.5, delay: 0.06 },
  ],
  // escudo: bloqueio metálico grave
  'sfx.st.shield': [
    { noise: true, filter: 'bandpass', f0: 1200, f1: 700, dur: 0.1, vol: 2.6, q: 3 },
    { f0: 410, dur: 0.2, type: 'sine', vol: 0.6 },
    { f0: 615, dur: 0.14, type: 'sine', vol: 0.35 },
    { noise: 'brown', filter: 'lowpass', f0: 500, f1: 150, dur: 0.1, vol: 1 },
  ],

  // monstro morre: baque caindo e ronco descendo
  'sfx.death': [
    { noise: 'brown', filter: 'lowpass', f0: 600, f1: 90, dur: 0.35, vol: 1.6, drive: 0.4 },
    { f0: 150, f1: 40, dur: 0.32, type: 'sawtooth', vol: 0.8, lp: 500 },
  ],
  // explosão ao morrer (deathExplode)
  'sfx.explode': [
    { noise: 'brown', filter: 'lowpass', f0: 1600, f1: 50, dur: 0.9, vol: 2.6, drive: 0.7 },
    { f0: 70, f1: 25, dur: 0.7, type: 'sine', vol: 1.8 },
    { noise: true, filter: 'lowpass', f0: 2500, f1: 400, dur: 0.18, vol: 0.8, drive: 0.5 },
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
  // herói cai: baque pesado e acorde grave descendo
  'sfx.heroDeath': [
    { noise: 'brown', filter: 'lowpass', f0: 900, f1: 60, dur: 0.9, vol: 2.2, drive: 0.5 },
    { f0: 130, f1: 33, dur: 1.0, type: 'sawtooth', vol: 1, lp: 450 },
    { f0: 98, f1: 25, dur: 1.0, type: 'sawtooth', vol: 0.7, lp: 400 },
  ],
  // ── especiais de chefão: um som por golpe, tocado no quadro de impacto ──
  // Graves e pesados: ruído marrom (estrondo), ondas com passa-baixa e distorção.
  // Golpe Esmagador: pancada surda no chão
  'sfx.sp.slam': [
    { noise: 'brown', filter: 'lowpass', f0: 700, f1: 60, dur: 0.6, vol: 2.4, drive: 0.5 },
    { f0: 85, f1: 28, dur: 0.45, type: 'sine', vol: 1.8 },
    { noise: true, filter: 'bandpass', f0: 900, f1: 300, dur: 0.12, vol: 0.6, drive: 0.4 },
  ],
  // Terremoto: ronco longo do chão com trancos
  'sfx.sp.quake': [
    { noise: 'brown', filter: 'lowpass', f0: 240, f1: 60, dur: 1.6, vol: 2.6, attack: 0.15, drive: 0.4 },
    { f0: 42, f1: 28, dur: 1.4, type: 'sine', vol: 1.6, attack: 0.1 },
    ...[0.15, 0.45, 0.75, 1.0].map((d) => ({ noise: 'brown' as const, filter: 'lowpass' as const, f0: 400, f1: 80, dur: 0.3, vol: 1.6, delay: d, drive: 0.5 })),
  ],
  // Invocação: zumbido sombrio subindo (quinta grave) + sopro
  'sfx.sp.summon': [
    { f0: 55, f1: 82, dur: 1.0, type: 'sawtooth', vol: 1.2, lp: 500, attack: 0.25 },
    { f0: 82, f1: 123, dur: 1.0, type: 'sawtooth', vol: 0.8, lp: 600, attack: 0.25 },
    { noise: true, filter: 'bandpass', f0: 250, f1: 900, dur: 0.9, vol: 0.9, q: 2, attack: 0.3 },
  ],
  // Dreno Vital: sucção grave
  'sfx.sp.drain': [
    { noise: true, filter: 'bandpass', f0: 1400, f1: 200, dur: 0.7, vol: 1.2, q: 3, attack: 0.05 },
    { f0: 180, f1: 55, dur: 0.7, type: 'sawtooth', vol: 1, lp: 700 },
    { f0: 60, f1: 90, dur: 0.35, type: 'sine', vol: 1.2, delay: 0.45 },
  ],
  // Praga: borbulho grave e úmido
  'sfx.sp.plague': [
    { noise: 'brown', filter: 'lowpass', f0: 500, f1: 250, dur: 0.8, vol: 1.2, attack: 0.08 },
    ...scatter(6, 0.6, [90, 170], { f1: 240, dur: 0.09, type: 'sine', vol: 1.4 }),
  ],
  // Chuva de Fogo: rugido de chamas + estalos
  'sfx.sp.inferno': [
    { noise: 'brown', filter: 'lowpass', f0: 1200, f1: 350, dur: 1.2, vol: 2.2, attack: 0.08, drive: 0.6 },
    { noise: true, filter: 'bandpass', f0: 600, f1: 1100, dur: 1.0, vol: 0.7, q: 1.5, attack: 0.1 },
    { f0: 70, f1: 45, dur: 1.0, type: 'sawtooth', vol: 0.8, lp: 250 },
    ...scatter(7, 0.9, [700, 1300], { noise: true, filter: 'bandpass', f1: 500, dur: 0.04, vol: 0.9, q: 4 }),
  ],
  // Nevasca: rajada gelada pesada e gelo rachando
  'sfx.sp.frostNova': [
    { noise: true, filter: 'bandpass', f0: 2200, f1: 350, dur: 0.9, vol: 1.6, q: 1.2, attack: 0.03 },
    { noise: 'brown', filter: 'lowpass', f0: 900, f1: 120, dur: 0.5, vol: 1.8, drive: 0.6 },
    { f0: 65, f1: 35, dur: 0.6, type: 'sine', vol: 1.5 },
    ...scatter(5, 0.4, [900, 1600], { noise: true, filter: 'bandpass', f1: 400, dur: 0.05, vol: 0.9, q: 5, drive: 0.5 }),
  ],
  // Fúria: rugido rouco
  'sfx.sp.enrage': [
    { f0: 120, f1: 60, dur: 0.9, type: 'sawtooth', vol: 1.8, lp: 800, drive: 0.7, attack: 0.06 },
    { f0: 61, f1: 40, dur: 0.9, type: 'square', vol: 1, lp: 400 },
    { noise: 'brown', filter: 'bandpass', f0: 500, f1: 250, dur: 0.8, vol: 1.6, q: 1.5, drive: 0.5 },
  ],
  // Chuva de Gelo: cacos pesados quebrando
  'sfx.sp.iceRain': [
    ...scatter(9, 0.8, [800, 1500], { noise: true, filter: 'bandpass', f1: 350, dur: 0.08, vol: 1.2, q: 4, drive: 0.4 }),
    ...scatter(5, 0.8, [70, 110], { noise: 'brown', filter: 'lowpass', f1: 60, dur: 0.15, vol: 1.3 }),
  ],
  // Meteoro: aproximação rugindo e explosão grave com cauda longa
  'sfx.sp.meteor': [
    { noise: 'brown', filter: 'lowpass', f0: 200, f1: 900, dur: 0.42, vol: 1.6, attack: 0.35 },
    { f0: 260, f1: 70, dur: 0.42, type: 'sawtooth', vol: 0.6, lp: 600, attack: 0.3 },
    { noise: 'brown', filter: 'lowpass', f0: 1500, f1: 50, dur: 1.6, vol: 3, drive: 0.7, delay: 0.4 },
    { f0: 70, f1: 24, dur: 1.1, type: 'sine', vol: 2, delay: 0.4 },
    { noise: true, filter: 'lowpass', f0: 2500, f1: 300, dur: 0.25, vol: 1, drive: 0.5, delay: 0.4 },
  ],
  // Chuva Ácida: chiado corrosivo e borbulho grave
  'sfx.sp.acidRain': [
    { noise: true, filter: 'bandpass', f0: 1800, f1: 900, dur: 1.0, vol: 0.9, q: 0.8, attack: 0.15 },
    ...scatter(6, 0.8, [1200, 2000], { noise: true, filter: 'bandpass', f1: 700, dur: 0.1, vol: 0.8, q: 2 }),
    ...scatter(5, 0.8, [80, 140], { f1: 200, dur: 0.1, type: 'sine', vol: 1.3 }),
  ],
  // Relâmpago: estalo seco e trovão rolando (grave, longo, em ondas)
  'sfx.sp.lightning': [
    { noise: true, filter: 'highpass', f0: 1800, f1: 600, dur: 0.12, vol: 2.2, drive: 0.8 },
    { noise: 'brown', filter: 'lowpass', f0: 2000, f1: 200, dur: 0.3, vol: 2.4, drive: 0.7 },
    { noise: 'brown', filter: 'lowpass', f0: 350, f1: 60, dur: 2.0, vol: 2.8, delay: 0.12, attack: 0.1, drive: 0.3 },
    { noise: 'brown', filter: 'lowpass', f0: 250, f1: 50, dur: 1.4, vol: 2, delay: 0.7, attack: 0.2 },
    { f0: 55, f1: 30, dur: 1.5, type: 'sine', vol: 1.4, delay: 0.12 },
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

/** canal de cada receita; omitido = combate (e combate SEMPRE tem pitch randomization:
 *  regra do projeto, ver CLAUDE.md). Só avisos musicais entram aqui. */
export const SFX_CHANNEL: Partial<Record<string, AudioChannel>> = {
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
const MIN_GAP_MS: Record<string, number> = {
  'sfx.hit': 70, 'sfx.crit': 60, 'sfx.death': 90, 'sfx.hurt': 80, 'sfx.sword': 70, 'sfx.dagger': 70,
  'sfx.shot.arcane': 70, 'sfx.shot.fire': 70, 'sfx.shot.ice': 70, 'sfx.shot.poison': 70, 'sfx.shot.blood': 70,
  // status reaplicados em sequência não viram metralhadora
  'sfx.dodge': 90, 'sfx.st.poison': 200, 'sfx.st.bleed': 200, 'sfx.st.burn': 200, 'sfx.st.chill': 200, 'sfx.st.stun': 200, 'sfx.st.shield': 200,
};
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
  // variação aleatória (pitch randomization): o mesmo golpe repetido não soa idêntico.
  // Só no combate; avisos (baú, nível) são musicais e ficam sempre iguais.
  const { pitch, vol } = SFX_CHANNEL[id] ? { pitch: 1, vol: 1 } : randomVariation();
  scheduleSfx(ac, id, ac.currentTime, base * vol, pitch);
}

/** quanto o tom varia por toque (±): 0,06 ≈ ±1 semitom; o volume varia ±PITCH_VOL */
export const PITCH_VAR = 0.06;
export const PITCH_VOL = 0.1;

/** sorteio da variação de um toque (rnd injetável p/ teste) */
export function randomVariation(rnd: () => number = Math.random): { pitch: number; vol: number } {
  return { pitch: 1 + (rnd() * 2 - 1) * PITCH_VAR, vol: 1 + (rnd() * 2 - 1) * PITCH_VOL };
}

/** Agenda uma receita num contexto (também serve p/ renderizar offline e medir).
 *  pitch multiplica todas as frequências (ondas e cortes dos filtros de ruído). */
export function scheduleSfx(ac: BaseAudioContext, id: string, t0: number, base: number, pitch = 1): void {
  for (const n of RECIPES[id] ?? []) voice(ac, n, t0 + (n.delay ?? 0), Math.max(0.001, base * (n.vol ?? 1)), pitch);
}

const shapers = new Map<number, Float32Array<ArrayBuffer>>();
/** curva de distorção (tanh), guardada por intensidade */
function driveCurve(k: number): Float32Array<ArrayBuffer> {
  let c = shapers.get(k);
  if (!c) {
    c = new Float32Array(1024);
    const g = 1 + k * 30;
    for (let i = 0; i < c.length; i++) { const x = (i / (c.length - 1)) * 2 - 1; c[i] = Math.tanh(g * x) / Math.tanh(g); }
    shapers.set(k, c);
  }
  return c;
}

let bus: { ac: BaseAudioContext; node: AudioNode } | null = null;
/** saída das receitas com limitador: especiais graves somam várias vozes e estouravam */
function sfxBus(ac: BaseAudioContext): AudioNode {
  if (bus?.ac !== ac) {
    const c = ac.createDynamicsCompressor();
    c.threshold.value = -10; c.knee.value = 6; c.ratio.value = 12; c.attack.value = 0.003; c.release.value = 0.25;
    c.connect(ac.destination);
    // corta o chiado acima de 14 kHz (ruído sintetizado ia até 22 kHz; soava áspero)
    const top = ac.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = 14000;
    top.connect(c);
    bus = { ac, node: top };
  }
  return bus.node;
}

/** Uma nota das receitas: onda ou ruído → filtro → distorção → envelope. */
function voice(ac: BaseAudioContext, n: Note, t: number, vol: number, pitch = 1): void {
  let src: AudioScheduledSourceNode;
  let out: AudioNode;
  if (n.noise) {
    const len = Math.max(1, Math.floor(ac.sampleRate * n.dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      // ruído marrom: integra o branco (bem mais grave) e compensa o volume
      ch[i] = n.noise === 'brown' ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w;
    }
    const b = ac.createBufferSource();
    b.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = n.filter ?? 'lowpass';
    f.Q.value = n.q ?? 0.8;
    f.frequency.setValueAtTime(n.f0 * pitch, t);
    if (n.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, n.f1 * pitch), t + n.dur);
    src = b;
    out = b.connect(f);
  } else {
    const o = ac.createOscillator();
    o.type = n.type ?? 'square';
    o.frequency.setValueAtTime(n.f0 * pitch, t);
    if (n.f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, n.f1 * pitch), t + n.dur);
    src = o;
    out = o;
    if (n.lp) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = n.lp;
      out = out.connect(f);
    }
  }
  if (n.drive) {
    const ws = ac.createWaveShaper();
    ws.curve = driveCurve(n.drive);
    out = out.connect(ws);
  }
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  const peakAt = t + (n.attack ?? 0.008);
  gain.gain.exponentialRampToValueAtTime(vol, peakAt);
  if (n.hold) gain.gain.linearRampToValueAtTime(vol * 0.4, peakAt + n.hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
  out.connect(gain).connect(sfxBus(ac));
  src.start(t);
  src.stop(t + n.dur + 0.03);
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
