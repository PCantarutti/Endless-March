// ─────────────────────────────────────────────────────────────────────────────
// Cenário pixel art gerado em código (camadas de parallax + chão de cada bioma).
// Mesmo estilo de PIXEL_ART.md: cada objeto é uma RECEITA de formas (as mesmas
// de itemArt.ts) rasterizada em texto, com contorno 1px `k`, luz em cima à
// esquerda e sombra embaixo à direita, 3 tons por material. Morros/montanhas
// são "cristas" (função periódica) sombreadas pela inclinação.
//
// Cores: `L m M` vêm da cor da camada (palette.far/mid/near/ground do bioma,
// m = cor, M = 40% mais escura, L = 35% mais clara, como nos sprites); `T N E`
// idem a partir de palette.near (material 'alt'); o resto é a PALETTE dos ícones.
// Camadas distantes recebem névoa (mistura com o céu), exceto o que brilha
// (lava, sol, lua, cristais).
//
// Tile: 320 colunas x 3px = 960px (uma tela), emenda sem costura (tudo dá a
// volta horizontalmente).
// ─────────────────────────────────────────────────────────────────────────────

import { PALETTE } from '../ui/pixelIcons';
import { and, capsule, ellipse, not, or, poly, rect, type Shape } from '../ui/itemArt';
import { BIOMES, type BiomeDef } from '../data/biomes';
import { shade } from './pixelSprites';

/** 1 pixel da arte = S px de tela (perto do herói, que usa 1,5px) */
export const S = 2;
/** as receitas são escritas numa grade "lógica" de W colunas e rasterizadas
 *  R vezes mais fina: formas contínuas, então mais resolução = mais detalhe */
const R = 1.5;
/** largura lógica do tile (as receitas usam esta escala) */
const W = 320;
/** largura real do tile em pixels de arte (W·R·S = 960px = uma tela) */
export const FW = W * R;

const MATS = {
  land: ['L', 'm', 'M'], alt: ['T', 'N', 'E'],
  wood: ['l', 'b', 'B'], dark: ['g', 'd', 'D'], stone: ['s', 'g', 'd'],
  snow: ['w', '1', 's'], ice: ['c', 'u', 'U'], lava: ['y', 'o', 'r'],
  bone: ['w', 'a', 'A'], sun: ['2', 'y', 'o'], leaf: ['h', 'G', 'H'],
  crystal: ['v', 'p', 'P'], red: ['q', 'r', 'R'],
} as const;
type Mat = keyof typeof MATS;
/** rampa única p/ desenhos do mapa: 0 = luz, 1 = base, 2 = sombra */
const SEPIA_RAMP = ['0', '1', '2'] as const;
type Tone = 0 | 1 | 2;
/** chars que brilham sozinhos (não recebem névoa) */
const GLOW_CH = new Set(['y', 'o', '2']);

interface Piece { s: Shape; mat: Mat; flat?: Tone }
/** Objeto = receita w x h (formas em coordenadas locais, 0..w / 0..h). */
interface Obj { w: number; h: number; parts: Piece[]; details?: [number, number, string][]; glow?: boolean }

/** rows/glow: grade fina (FW colunas); h: altura lógica (usada pelas receitas) */
export interface SceneryGrid { rows: string[][]; glow: boolean[][]; h: number }

const mod = (x: number, n: number): number => ((x % n) + n) % n;

// ── rasterização ─────────────────────────────────────────────────────────────

/** Receita → grade (w+2)x(h+2) com contorno (mesmas regras dos itens, 3 tons). */
function rasterObj(o: Obj, sepia = false): string[][] {
  const gw = Math.ceil(o.w * R) + 2, gh = Math.ceil(o.h * R) + 2;
  const id: number[][] = Array.from({ length: gh }, () => Array(gw).fill(-1));
  // centro do pixel fino → coordenada lógica (as formas somam +0,5)
  const lx = (x: number): number => (x - 0.5) / R - 0.5;
  o.parts.forEach((p, i) => {
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (p.s(lx(x), lx(y))) id[y][x] = i;
  });
  const run = (x: number, y: number, dx: number, dy: number, i: number): number => {
    let d = 0;
    while (id[y + dy * (d + 1)]?.[x + dx * (d + 1)] === i) d++;
    return d + 1;
  };
  const out = id.map((r) => r.map(() => '.'));
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = id[y][x];
    if (i < 0) continue;
    const p = o.parts[i];
    const ramp = sepia ? SEPIA_RAMP : MATS[p.mat];
    if (p.flat !== undefined) { out[y][x] = ramp[p.flat]; continue; }
    const tl = Math.min(run(x, y, 0, -1, i), run(x, y, -1, 0, i));
    const br = Math.min(run(x, y, 0, 1, i), run(x, y, 1, 0, i));
    const t: Tone = br === 1 ? 2 : tl === 1 ? 0 : br === 2 && tl + br >= 7 ? 2 : 1;
    out[y][x] = ramp[t];
  }
  const filled = (x: number, y: number): boolean => { const c = out[y]?.[x]; return c !== undefined && c !== '.' && c !== '#'; };
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    if (out[y][x] === '.' && (filled(x, y - 1) || filled(x, y + 1) || filled(x - 1, y) || filled(x + 1, y))) out[y][x] = '#';
  }
  for (const r of out) for (let x = 0; x < gw; x++) if (r[x] === '#') r[x] = 'k';
  for (const [dx, dy, ch] of o.details ?? []) {
    const x = Math.round(dx * R) + 1, y = Math.round(dy * R) + 1;
    if (out[y]?.[x] !== undefined && out[y][x] !== '.') out[y][x] = ch;
  }
  return out;
}

function newGrid(fineRows: number): SceneryGrid {
  return {
    h: fineRows / R,
    rows: Array.from({ length: fineRows }, () => Array(FW).fill('.')),
    glow: Array.from({ length: fineRows }, () => Array(FW).fill(false)),
  };
}

/** Carimba o objeto com o canto esquerdo em x e a última linha em `bottom`. */
function stamp(g: SceneryGrid, o: Obj, x: number, bottom: number): void {
  const r = rasterObj(o);
  const x0 = Math.round(x * R) - 1, y0 = Math.round((bottom + 1) * R) - 1 - (r.length - 2);
  r.forEach((row, y) => row.forEach((ch, dx) => {
    const gy = y0 + y;
    if (ch === '.' || gy < 0 || gy >= g.rows.length) return;
    const gx = mod(x0 + dx, FW);
    g.rows[gy][gx] = ch;
    g.glow[gy][gx] = !!o.glow;
  }));
}

/** Pixel solto (estrela, brasa): brilha sem névoa. */
function dot(g: SceneryGrid, x: number, y: number, ch: string): void {
  const fx = mod(Math.round(x * R), FW), fy = Math.round(y * R);
  if (fy < 0 || fy >= g.rows.length) return;
  g.rows[fy][fx] = ch;
  g.glow[fy][fx] = true;
}

interface RidgeOpts { shadeDepth?: number; cap?: { y: number; mat: Mat }; ceiling?: boolean; litTop?: boolean }

/**
 * Crista de largura total: `top(x)` = linha da superfície (periódica em W).
 * Chão: preenche abaixo; teto (ceiling): preenche acima. Encosta virada pra
 * esquerda ganha luz, virada pra direita ganha sombra.
 */
function ridge(g: SceneryGrid, top: (x: number) => number, mat: Mat, o: RidgeOpts = {}): void {
  const T = Array.from({ length: FW }, (_, x) => Math.round(top((x + 0.5) / R) * R));
  const at = (x: number): number => T[mod(x, FW)];
  const fill = (x: number, y: number): boolean => (o.ceiling ? y < at(x) : y > at(x));
  const H = g.rows.length, depth = (o.shadeDepth ?? 3) * R, capY = (o.cap?.y ?? 0) * R;
  for (let y = 0; y < H; y++) for (let x = 0; x < FW; x++) {
    if (fill(x, y)) {
      const slope = at(x + 3) - at(x - 3); // janela larga: encosta, não degrau
      const d = o.ceiling ? at(x) - y : y - at(x);
      const m = o.cap && y < capY + Math.round(1.5 * Math.sin(x * 0.4) + Math.sin(x * 0.11) * 2) ? o.cap.mat : mat;
      let t: Tone;
      if (o.ceiling) t = o.litTop && y === 0 ? 0 : d === 1 ? 2 : 1;
      else if (d === 1) t = slope > 0 ? 2 : 0;
      else t = slope > 0 && d <= depth ? 2 : 1;
      g.rows[y][x] = MATS[m][t];
      g.glow[y][x] = false;
    } else if (fill(x - 1, y) || fill(x + 1, y) || (y > 0 && fill(x, y - 1)) || (y < H - 1 && fill(x, y + 1))) {
      g.rows[y][x] = 'k';
      g.glow[y][x] = false;
    }
  }
}

// ── funções de crista (todas periódicas em W) ────────────────────────────────

const TAU = Math.PI * 2;
type Fn = (x: number) => number;
const wave = (p: number, a: number, ph = 0): Fn => (x) => a * Math.sin((TAU * x) / p + ph);
/** onda triangular (picos): +a no pico */
const tri = (p: number, a: number, ph = 0): Fn => (x) => {
  const t = x / p + ph;
  return a * (1 - 4 * Math.abs(t - Math.floor(t) - 0.5));
};
/** linha base menos a soma das ondas (onda positiva = mais alto) */
const surf = (base: number, ...fs: Fn[]): Fn => (x) => base - fs.reduce((s, f) => s + f(x), 0);
const pdist = (a: number, b: number): number => Math.abs(mod(a - b + W / 2, W) - W / 2);
/** picos triangulares [centro, meia-largura, altura] (estalactites, cones) */
const peaks = (list: [number, number, number][], flatTop = 0): Fn => (x) =>
  Math.max(0, ...list.map(([c, hw, len]) => Math.min(len - flatTop, len * Math.max(0, 1 - pdist(x, c) / hw))));

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rnd = () => number;
const between = (r: Rnd, a: number, b: number): number => Math.round(a + r() * (b - a));

/** n objetos espalhados (espaçamento regular + jitter) */
function scatter(g: SceneryGrid, r: Rnd, n: number, make: (r: Rnd) => Obj, bottom: (x: number, o: Obj) => number, offset = 0): void {
  for (let i = 0; i < n; i++) {
    const o = make(r);
    const x = ((i + 0.15 + r() * 0.7) * W) / n + offset - o.w / 2;
    stamp(g, o, x, bottom(x + o.w / 2, o));
  }
}

// ── receitas ─────────────────────────────────────────────────────────────────

function tree(h: number, r: number, mat: Mat = 'land'): Obj {
  const w = Math.ceil(r * 2) + 2, cx = w / 2, cy = r + 0.5;
  const crown = or(ellipse(cx, cy, r, r * 0.85), ellipse(cx - r * 0.55, cy + r * 0.35, r * 0.6), ellipse(cx + r * 0.55, cy + r * 0.35, r * 0.6));
  return {
    w, h, parts: [
      { s: or(rect(cx - 1.5, cy, 3, h), capsule([cx, h * 0.8], [cx + 3, h * 0.66], 0.8)), mat: 'wood' },
      { s: crown, mat },
      { s: and(crown, ellipse(cx - r * 0.35, cy - r * 0.35, r * 0.38)), mat, flat: 0 },
      { s: and(crown, ellipse(cx + r * 0.5, cy + r * 0.55, r * 0.42)), mat, flat: 2 },
    ],
  };
}

function pine(h: number, w: number, snow = false, mat: Mat = 'land'): Obj {
  const cx = w / 2, trunk = Math.max(2, Math.round(h * 0.12)), body = h - trunk;
  const parts: Piece[] = [{ s: rect(cx - 1, body - 1, 2, trunk + 1), mat: 'wood' }];
  for (let i = 0; i < 3; i++) {
    const t = body * i * 0.28, b = Math.min(body, t + body * 0.45), half = (w / 2 - 0.5) * (0.55 + 0.225 * i);
    const tier = poly([cx, t], [cx + half, b], [cx - half, b]);
    parts.push({ s: tier, mat });
    if (snow) parts.push({ s: and(tier, not(poly([cx - half, b], [cx, t + (b - t) * 0.55], [cx + half, b]))), mat: 'snow' });
  }
  return { w, h, parts };
}

function rock(w: number, h: number, mat: Mat = 'dark', crack: Mat | null = null, snow = false): Obj {
  const s = poly([0, h], [0.4, h * 0.55], [w * 0.28, 0.3], [w * 0.68, h * 0.12], [w - 0.4, h * 0.6], [w, h]);
  const parts: Piece[] = [{ s, mat }];
  if (snow) parts.push({ s: and(s, rect(0, 0, w, h * 0.32)), mat: 'snow' });
  if (crack) parts.push({ s: and(s, or(capsule([w * 0.45, h * 0.25], [w * 0.55, h * 0.6], 0.5), capsule([w * 0.55, h * 0.6], [w * 0.4, h], 0.5))), mat: crack, flat: 1 });
  return { w, h, parts };
}

function bush(w: number, h: number, mat: Mat = 'land'): Obj {
  const s = and(rect(0, 0, w, h), or(ellipse(w * 0.3, h * 0.7, w * 0.3, h * 0.45), ellipse(w * 0.58, h * 0.55, w * 0.33, h * 0.55), ellipse(w * 0.83, h * 0.78, w * 0.17, h * 0.32)));
  return { w, h, parts: [{ s, mat }, { s: and(s, ellipse(w * 0.5, h * 0.25, w * 0.15, h * 0.18)), mat, flat: 0 }] };
}

function grass(h: number, mat: Mat = 'land'): Obj {
  const s = or(capsule([2, h], [0.8, h * 0.3], 0.7), capsule([3.5, h], [3.6, 0.6], 0.7), capsule([5, h], [6.3, h * 0.4], 0.7));
  return { w: 7, h, parts: [{ s, mat, flat: 1 }] };
}

function mushroom(h: number): Obj {
  const ch = h * 0.5;
  return {
    w: 8, h, parts: [
      { s: rect(3, ch - 1, 2, h), mat: 'bone' },
      { s: and(ellipse(4, ch, 4, ch), rect(0, 0, 8, ch)), mat: 'red' },
    ],
    details: [[2, Math.floor(ch * 0.5), 'w'], [5, Math.floor(ch * 0.7), 'w']],
  };
}

/** cristal: 3 lascas (centro + 2 inclinadas) */
function crystal(h: number, mat: Mat = 'crystal'): Obj {
  const w = Math.ceil(h * 0.8);
  const shard = (cx: number, top: number, hw: number, lean: number): Shape =>
    poly([cx + lean, top], [cx + hw + lean * 0.6, top + hw * 1.4], [cx + hw, h], [cx - hw, h], [cx - hw + lean * 0.6, top + hw * 1.4]);
  return {
    w, h, glow: mat !== 'dark', parts: [
      { s: shard(w * 0.27, h * 0.4, w * 0.13, -w * 0.12), mat },
      { s: shard(w * 0.74, h * 0.5, w * 0.12, w * 0.12), mat },
      { s: shard(w * 0.5, 0, w * 0.17, 0), mat },
    ],
  };
}

/** estalagmite (ou estalactite com down = true) */
function spike(w: number, h: number, down = false, mat: Mat = 'land'): Obj {
  const pts: [number, number][] = [[0, h], [w * 0.3, h * 0.45], [w * 0.47, 0], [w * 0.62, h * 0.4], [w, h]];
  return { w, h, parts: [{ s: poly(...pts.map(([x, y]): [number, number] => [x, down ? h - y : y])), mat }] };
}

function pillar(w: number, h: number, mat: Mat = 'land'): Obj {
  const s = or(rect(w * 0.25, 0, w * 0.5, h), poly([0, h], [w * 0.25, h * 0.7], [w * 0.75, h * 0.7], [w, h]), poly([0, 0], [w, 0], [w * 0.75, h * 0.25], [w * 0.25, h * 0.25]));
  return { w, h, parts: [{ s, mat }, { s: and(s, rect(w * 0.55, h * 0.3, 1, h * 0.35)), mat, flat: 2 }] };
}

function cactus(h: number): Obj {
  const ly = h * 0.55, ry = h * 0.42;
  const s = or(
    capsule([5.5, h + 2], [5.5, 2.2], 2),
    capsule([5.5, ly], [1.8, ly], 1.3), capsule([1.8, ly], [1.8, ly - h * 0.25], 1.3),
    capsule([5.5, ry], [9.2, ry], 1.3), capsule([9.2, ry], [9.2, ry - h * 0.28], 1.3),
  );
  return { w: 11, h, parts: [{ s, mat: 'leaf' }, { s: and(s, rect(6, 3, 1, h)), mat: 'leaf', flat: 2 }] };
}

function skull(): Obj {
  return {
    w: 8, h: 6, parts: [{ s: or(ellipse(4, 2.8, 3.6, 2.8), rect(2, 3, 4, 3)), mat: 'bone' }],
    details: [[2, 3, 'k'], [5, 3, 'k'], [3, 5, 'A'], [4, 5, 'A']],
  };
}

function bones(w: number): Obj {
  return { w, h: 4, parts: [{ s: or(capsule([1, 3], [w - 1, 1.5], 0.8), ellipse(1, 3, 1.1), ellipse(w - 1, 1.5, 1.1)), mat: 'bone' }] };
}

function pyramid(w: number): Obj {
  const h = Math.round(w * 0.55);
  return {
    w, h, parts: [
      { s: poly([w / 2, 0], [w / 2, h], [0, h]), mat: 'land' },
      { s: poly([w / 2, 0], [w, h], [w / 2, h]), mat: 'land', flat: 2 },
      { s: poly([w / 2 - 2, h * 0.45], [w / 2, h * 0.45 - 2], [w / 2, h * 0.45 + 2]), mat: 'land', flat: 2 },
    ],
  };
}

function deadTree(h: number, mat: Mat = 'dark'): Obj {
  const s = or(
    capsule([7, h + 1], [7, h * 0.3], 1.4),
    capsule([7, h * 0.6], [1.5, h * 0.28], 0.8), capsule([7, h * 0.48], [12.5, h * 0.18], 0.8),
    capsule([7, h * 0.3], [8.5, 0.8], 0.7), capsule([3.5, h * 0.4], [2, h * 0.12], 0.6),
  );
  return { w: 14, h, parts: [{ s, mat }] };
}

/** rocha pontuda alta, com fendas de lava opcionais */
function spire(w: number, h: number, lava: boolean): Obj {
  const s = poly([0, h], [w * 0.18, h * 0.5], [w * 0.34, h * 0.55], [w * 0.5, 0], [w * 0.68, h * 0.42], [w * 0.84, h * 0.38], [w, h]);
  const parts: Piece[] = [{ s, mat: 'land' }];
  if (lava) parts.push({ s: and(s, or(capsule([w * 0.48, h * 0.2], [w * 0.42, h * 0.55], 0.6), capsule([w * 0.42, h * 0.55], [w * 0.58, h * 0.85], 0.6))), mat: 'lava', flat: 1 });
  return { w, h, parts };
}

function mound(w: number, h: number, mat: Mat): Obj {
  return { w, h, parts: [{ s: and(rect(0, 0, w, h), ellipse(w / 2, h, w / 2, h)), mat }] };
}

function orb(r: number, mat: Mat): Obj {
  const w = Math.ceil(r * 2) + 1, c = w / 2;
  const s = ellipse(c, c, r);
  const parts: Piece[] = [{ s, mat }];
  if (mat === 'bone') parts.push({ s: and(s, or(ellipse(c + r * 0.35, c + r * 0.25, r * 0.25), ellipse(c - r * 0.3, c + r * 0.45, r * 0.18))), mat, flat: 2 });
  return { w, h: w, parts, glow: true };
}

/** fio de lava descendo (zigue-zague) */
function lavaFlow(len: number): Obj {
  return { w: 9, h: len, glow: true, parts: [{ s: or(capsule([4.5, 0.5], [3, len * 0.35], 1.1), capsule([3, len * 0.35], [5.5, len * 0.7], 1.1), capsule([5.5, len * 0.7], [4.5, len], 1.1)), mat: 'lava' }] };
}

/** fenda de lava no chão */
function lavaCrack(w: number): Obj {
  return { w, h: 3, glow: true, parts: [{ s: or(capsule([0.5, 1.5], [w * 0.4, 0.8], 0.6), capsule([w * 0.4, 0.8], [w - 0.5, 2], 0.6)), mat: 'lava', flat: 1 }] };
}

/** salgueiro: copa com cipós pendurados */
function willow(h: number, r: number): Obj {
  const t = tree(h, r);
  const w = t.w, cy = r + 0.5;
  const vines: Shape = or(...[0.15, 0.32, 0.5, 0.68, 0.85].map((f, i): Shape => capsule([w * f, cy], [w * f + (i % 2 ? 0.6 : -0.6), cy + r * (0.9 + (i % 3) * 0.25)], 0.6)));
  return { ...t, parts: [...t.parts, { s: vines, mat: 'land', flat: 2 }] };
}

/** junco/taboa: folhas + espigas marrons */
function reeds(h: number): Obj {
  return {
    w: 8, h, parts: [
      { s: or(capsule([2, h], [1, h * 0.25], 0.6), capsule([4, h], [4.2, 1.5], 0.6), capsule([6, h], [7, h * 0.35], 0.6)), mat: 'land', flat: 1 },
      { s: or(ellipse(4.2, h * 0.22, 1.1, 2), ellipse(1.1, h * 0.38, 1, 1.6)), mat: 'wood' },
    ],
  };
}

function tombstone(w: number, h: number): Obj {
  const s = or(rect(0, w / 2, w, h - w / 2), ellipse(w / 2, w / 2, w / 2));
  return {
    w, h, parts: [{ s, mat: 'dark' }, { s: and(s, or(rect(w / 2 - 0.5, h * 0.28, 1, h * 0.4), rect(w * 0.3, h * 0.38, w * 0.4, 1))), mat: 'dark', flat: 2 }],
  };
}

function cross(h: number, mat: Mat = 'dark'): Obj {
  const w = Math.round(h * 0.6);
  return { w, h, parts: [{ s: or(rect(w / 2 - 1, 0, 2, h), rect(0, h * 0.25, w, 2)), mat }] };
}

function mausoleum(w: number, h: number): Obj {
  const roofH = h * 0.32;
  return {
    w, h, parts: [
      { s: rect(w * 0.08, roofH, w * 0.84, h), mat: 'land' },
      { s: poly([0, roofH + 1], [w / 2, 0], [w, roofH + 1]), mat: 'land' },
      { s: or(rect(w * 0.14, roofH + 1, 2, h), rect(w * 0.86 - 2, roofH + 1, 2, h)), mat: 'land', flat: 0 },
      { s: or(rect(w * 0.38, h * 0.55, w * 0.24, h), ellipse(w / 2, h * 0.55, w * 0.12)), mat: 'dark', flat: 2 },
    ],
  };
}

/** ruína de castelo: 2 torres com telhado + muralha com ameias */
function castle(w: number, h: number): Obj {
  const tw = w * 0.22;
  const tower = (x: number): Shape => or(rect(x, h * 0.3, tw, h), poly([x - 1, h * 0.31], [x + tw / 2, 0], [x + tw + 1, h * 0.31]));
  const wall = and(rect(tw, h * 0.5, w - tw * 2, h), not(or(...[0.3, 0.45, 0.6].map((f): Shape => rect(w * f, h * 0.5, w * 0.06, h * 0.05)))));
  return {
    w, h, parts: [{ s: wall, mat: 'land' }, { s: tower(0), mat: 'land' }, { s: tower(w - tw), mat: 'land' }],
    details: [[Math.round(tw / 2), Math.round(h * 0.45), 'y'], [Math.round(w - tw / 2), Math.round(h * 0.5), 'y'], [Math.round(w * 0.5), Math.round(h * 0.72), 'y']],
  };
}

/** ilha flutuante: topo largo, base afunilada */
function island(w: number, h: number): Obj {
  const s = poly([0, h * 0.18], [w * 0.2, h * 0.04], [w * 0.5, 0], [w * 0.8, h * 0.03], [w, h * 0.16], [w * 0.88, h * 0.4], [w * 0.68, h * 0.55], [w * 0.56, h], [w * 0.44, h * 0.7], [w * 0.28, h * 0.6], [w * 0.1, h * 0.38]);
  return { w, h, parts: [{ s, mat: 'land' }, { s: and(s, rect(0, 0, w, h * 0.14)), mat: 'alt' }, { s: and(s, rect(w * 0.6, h * 0.2, w, h)), mat: 'land', flat: 2 }] };
}

/** poça de água turva (borda clara em cima) */
function puddle(w: number): Obj {
  return { w, h: 3, parts: [{ s: ellipse(w / 2, 1.5, w / 2, 1.5), mat: 'alt', flat: 2 }, { s: and(ellipse(w / 2, 1.5, w / 2, 1.5), rect(0, 0, w, 1)), mat: 'alt', flat: 0 }] };
}

function crystalCrack(w: number): Obj {
  const o = lavaCrack(w);
  return { ...o, parts: o.parts.map((p) => ({ ...p, mat: 'crystal' as Mat })) };
}

/** bloco de ruína/casa em perspectiva: frente, lateral escura e topo claro */
function ruin(w: number, h: number): Obj {
  const d = Math.max(2, Math.round(w * 0.35));
  return {
    w: w + d, h: h + d, parts: [
      { s: rect(0, d, w, h), mat: 'land' },
      { s: poly([w, d], [w + d, 0], [w + d, h], [w, h + d]), mat: 'land', flat: 2 },
      { s: poly([0, d], [d, 0], [w + d, 0], [w, d]), mat: 'land', flat: 0 },
    ],
    details: [[Math.round(w * 0.3), Math.round(d + h * 0.4), 'k'], [Math.round(w * 0.65), Math.round(d + h * 0.4), 'k']],
  };
}

/** Receitas do cenário reaproveitadas pelo mapa (desenhos a tinta). */
export const MAP_PROPS = {
  tree: (r: () => number) => tree(Math.round(8 + r() * 3), Math.round(3 + r())),
  pine: (r: () => number) => pine(Math.round(8 + r() * 4), Math.round(5 + r() * 2)),
  rock: (r: () => number) => rock(Math.round(4 + r() * 3), Math.round(3 + r())),
  bush: (r: () => number) => bush(Math.round(5 + r() * 3), Math.round(3 + r())),
  cactus: (r: () => number) => cactus(Math.round(7 + r() * 3)),
  crystal: (r: () => number) => crystal(Math.round(5 + r() * 4)),
  tomb: (r: () => number) => tombstone(Math.round(4 + r()), Math.round(5 + r() * 2)),
  cross: (r: () => number) => cross(Math.round(6 + r() * 2)),
  mausoleum: () => mausoleum(14, 13),
  pyramid: (r: () => number) => pyramid(Math.round(14 + r() * 8)),
  castle: () => castle(24, 16),
  deadTree: (r: () => number) => deadTree(Math.round(8 + r() * 4)),
  spike: (r: () => number) => spike(Math.round(4 + r() * 2), Math.round(6 + r() * 4)),
  spire: (r: () => number) => spire(Math.round(6 + r() * 3), Math.round(10 + r() * 5), false),
  willow: (r: () => number) => willow(Math.round(10 + r() * 3), Math.round(3 + r())),
  reeds: (r: () => number) => reeds(Math.round(5 + r() * 2)),
  pillar: (r: () => number) => pillar(4, Math.round(7 + r() * 4)),
  island: (r: () => number) => island(Math.round(10 + r() * 5), Math.round(7 + r() * 3)),
  skull: () => skull(),
  ruin: (r: () => number) => ruin(Math.round(4 + r() * 3), Math.round(3 + r() * 2)),
  mountain: (r: () => number) => spike(Math.round(12 + r() * 6), Math.round(8 + r() * 4)),
} satisfies Record<string, (r: () => number) => Obj>;
export type MapProp = keyof typeof MAP_PROPS;

/** Desenho do mapa em tons sépia: grade de '0' '1' '2' (luz/base/sombra), 'k' (contorno) e '.'. */
export function sepiaProp(name: MapProp, r: () => number): string[][] {
  return rasterObj(MAP_PROPS[name](r), true);
}

function stars(g: SceneryGrid, r: Rnd, n: number, maxY: number): void {
  for (let i = 0; i < n; i++) dot(g, r() * W, between(r, 1, maxY), r() < 0.3 ? 'w' : '1');
}

/** chão: terra + faixa de cobertura no topo (grama/neve/areia) + pedrinhas */
function groundBase(g: SceneryGrid, r: Rnd, turf: Mat, turfH: number, pebble: Mat): void {
  ridge(g, () => -1, 'land');
  ridge(g, surf(turfH, wave(32, 0.8), wave(20, 0.7, 1.3), wave(64, 0.6, 2)), turf, { ceiling: true, litTop: true });
  for (let i = 0; i < 14; i++) {
    const w = between(r, 2, 5);
    stamp(g, rock(w, between(r, 2, 3), pebble), r() * W, between(r, turfH + 5, g.h - 2));
  }
}

// ── cenário de cada bioma ────────────────────────────────────────────────────
// Ordem das camadas: [longe (0.2), meio (0.5), perto (1.0)] + chão.

type Painter = (g: SceneryGrid, r: Rnd) => void;
const bottomOf = (g: SceneryGrid) => (): number => g.h + 1;

const SCENES: Record<string, [Painter, Painter, Painter, Painter]> = {
  forest: [
    (g, r) => {
      stars(g, r, 14, 30);
      stamp(g, orb(8, 'bone'), 232, 22);
      const hills = surf(44, wave(320, 5), wave(160, 4, 1.3), wave(64, 2, 0.5));
      ridge(g, hills, 'land');
      scatter(g, r, 26, (r) => pine(between(r, 8, 14), 7), (x) => hills(x) + 3);
      ridge(g, surf(62, wave(160, 3, 2), wave(80, 2, 0.2)), 'land');
    },
    (g, r) => {
      ridge(g, surf(50, wave(320, 3, 0.7), wave(80, 2, 2)), 'land');
      scatter(g, r, 5, (r) => pine(between(r, 30, 40), between(r, 13, 17)), bottomOf(g), 20);
      scatter(g, r, 7, (r) => tree(between(r, 34, 46), between(r, 9, 12)), bottomOf(g));
    },
    (g, r) => {
      scatter(g, r, 6, (r) => bush(between(r, 14, 22), between(r, 8, 12)), () => g.h - 1);
      scatter(g, r, 3, (r) => rock(between(r, 8, 12), between(r, 5, 7)), () => g.h - 1, 30);
      scatter(g, r, 10, () => grass(between(r, 4, 7)), () => g.h - 1, 12);
      scatter(g, r, 3, (r) => mushroom(between(r, 6, 8)), () => g.h - 1, 50);
    },
    (g, r) => groundBase(g, r, 'alt', 3, 'dark'),
  ],
  cave: [
    (g, r) => {
      const stal: [number, number, number][] = Array.from({ length: 14 }, (_, i) => [i * 23 + r() * 12, between(r, 2, 4), between(r, 6, 20)]);
      const roof = peaks(stal);
      ridge(g, (x) => 10 + wave(80, 2)(x) + roof(x), 'land', { ceiling: true });
      ridge(g, surf(54, tri(64, 6, 0.1), tri(40, 3, 0.4), wave(160, 3)), 'land', { shadeDepth: 6 });
      scatter(g, r, 5, (r) => crystal(between(r, 5, 7), 'ice'), () => g.h - 6, 30);
    },
    (g, r) => {
      ridge(g, surf(4, wave(80, 1.5)), 'land', { ceiling: true });
      scatter(g, r, 8, (r) => spike(between(r, 6, 12), between(r, 14, 28), true), () => 0, 0);
      for (const x of [70, 230]) stamp(g, pillar(14, g.h + 2), x, g.h + 1);
      scatter(g, r, 7, (r) => spike(between(r, 8, 16), between(r, 16, 40)), bottomOf(g), 15);
      scatter(g, r, 3, (r) => crystal(between(r, 10, 16), 'ice'), () => g.h - 1, 60);
    },
    (g, r) => {
      scatter(g, r, 3, (r) => spike(between(r, 6, 9), between(r, 10, 18)), () => g.h - 1, 40);
      scatter(g, r, 5, (r) => rock(between(r, 9, 14), between(r, 5, 8)), () => g.h - 1);
      scatter(g, r, 4, (r) => crystal(between(r, 8, 14), r() < 0.5 ? 'crystal' : 'ice'), () => g.h - 1, 25);
      scatter(g, r, 2, (r) => bones(between(r, 7, 10)), () => g.h - 1, 70);
      stamp(g, skull(), 150, g.h - 1);
    },
    (g, r) => {
      groundBase(g, r, 'dark', 2, 'dark');
      for (let i = 0; i < 6; i++) {
        const x = r() * W, y = between(r, 5, 14);
        for (let k = 0; k < 5; k++) dot(g, x + k, y + (k % 2), 'M');
      }
    },
  ],
  desert: [
    (g, r) => {
      stamp(g, orb(13, 'sun'), 50, 34);
      const mesa: Fn = (x) => Math.min(1, Math.max(0, 1.6 * Math.sin((TAU * x) / 160 + 0.4)));
      ridge(g, (x) => 48 - 14 * mesa(x) - wave(64, 2)(x), 'land', { shadeDepth: 6 });
      ridge(g, surf(64, wave(320, 3, 1), wave(80, 2.5, 0.3), wave(160, 3, 2)), 'land');
      stars(g, r, 6, 20);
    },
    (g, r) => {
      stamp(g, pyramid(50), 40, 50);
      stamp(g, pyramid(34), 205, 52);
      ridge(g, surf(50, wave(320, 4, 2), wave(160, 3, 0.5), wave(64, 1, 1)), 'land');
      scatter(g, r, 3, (r) => pillar(between(r, 8, 10), between(r, 18, 30), 'bone'), bottomOf(g), 70);
    },
    (g, r) => {
      scatter(g, r, 4, (r) => cactus(between(r, 14, 24)), () => g.h, 10);
      scatter(g, r, 3, (r) => rock(between(r, 8, 13), between(r, 5, 7), 'land'), () => g.h - 1, 45);
      scatter(g, r, 3, (r) => bush(between(r, 9, 13), between(r, 5, 7), 'wood'), () => g.h - 1, 70);
      scatter(g, r, 2, (r) => bones(between(r, 7, 10)), () => g.h - 1, 20);
      stamp(g, skull(), 260, g.h - 1);
    },
    (g, r) => {
      groundBase(g, r, 'alt', 3, 'land');
      for (let i = 0; i < 18; i++) {
        const x = r() * W, y = between(r, 6, 17);
        for (let k = 0; k < 4; k++) dot(g, x + k, y - (k === 1 || k === 2 ? 1 : 0), 'M');
      }
    },
  ],
  ice: [
    (g, r) => {
      stars(g, r, 18, 28);
      ridge(g, surf(40, tri(160, 14, 0.15), tri(64, 6, 0.4), tri(40, 3, 0.1)), 'land', { shadeDepth: 14, cap: { y: 34, mat: 'snow' } });
      ridge(g, surf(60, tri(80, 7, 0.6), tri(32, 2, 0.2)), 'land', { shadeDepth: 10, cap: { y: 55, mat: 'snow' } });
    },
    (g, r) => {
      scatter(g, r, 2, (r) => crystal(between(r, 22, 30), 'ice'), () => 54, 40);
      ridge(g, surf(52, wave(320, 3), wave(64, 1.5, 1)), 'snow');
      scatter(g, r, 9, (r) => pine(between(r, 26, 44), between(r, 13, 19), true), bottomOf(g));
    },
    (g, r) => {
      scatter(g, r, 4, (r) => mound(between(r, 14, 22), between(r, 5, 8), 'snow'), () => g.h - 1);
      scatter(g, r, 3, (r) => rock(between(r, 9, 14), between(r, 6, 8), 'land', null, true), () => g.h - 1, 30);
      scatter(g, r, 4, (r) => crystal(between(r, 8, 15), 'ice'), () => g.h - 1, 55);
    },
    (g, r) => {
      groundBase(g, r, 'snow', 4, 'land');
      for (let i = 0; i < 5; i++) stamp(g, mound(between(r, 8, 14), 2, 'ice'), r() * W, between(r, 8, 17));
    },
  ],
  volcano: [
    (g, r) => {
      stars(g, r, 6, 18);
      const cones: [number, number, number][] = [[70, 50, 46], [230, 40, 34]];
      ridge(g, (x) => 74 - peaks(cones, 3)(x) - wave(40, 1)(x), 'alt', { shadeDepth: 12 });
      for (const [cx, , hgt] of cones) {
        const top = 74 - (hgt - 3);
        stamp(g, { w: 9, h: 2, glow: true, parts: [{ s: rect(0, 0, 9, 2), mat: 'lava' }] }, cx - 4, top + 1);
        stamp(g, lavaFlow(16), cx - 7, top + 17);
        stamp(g, lavaFlow(12), cx + 1, top + 13);
      }
      ridge(g, surf(68, tri(40, 3), wave(160, 3)), 'land');
    },
    (g, r) => {
      ridge(g, surf(56, tri(32, 2), wave(80, 2)), 'land');
      scatter(g, r, 5, (r) => spire(between(r, 14, 22), between(r, 30, 56), r() < 0.7), bottomOf(g));
      scatter(g, r, 3, (r) => deadTree(between(r, 24, 34)), bottomOf(g), 30);
    },
    (g, r) => {
      scatter(g, r, 5, (r) => rock(between(r, 9, 14), between(r, 5, 8), 'land', 'lava'), () => g.h - 1);
      scatter(g, r, 3, (r) => crystal(between(r, 8, 13), 'dark'), () => g.h - 1, 35);
      for (let i = 0; i < 14; i++) dot(g, r() * W, between(r, 2, g.h - 6), r() < 0.5 ? 'y' : 'o');
    },
    (g, r) => {
      groundBase(g, r, 'dark', 2, 'land');
      scatter(g, r, 5, (r) => lavaCrack(between(r, 8, 16)), () => between(r, 8, 16));
    },
  ],
  swamp: [
    (g, r) => {
      stamp(g, orb(7, 'bone'), 70, 24);
      const hills = surf(56, wave(320, 3), wave(80, 2, 1));
      ridge(g, hills, 'land');
      scatter(g, r, 9, (r) => deadTree(between(r, 14, 22), 'land'), (x) => hills(x) + 3);
      ridge(g, surf(66, wave(160, 2, 1.7), wave(64, 1, 0.3)), 'land');
    },
    (g, r) => {
      ridge(g, surf(54, wave(320, 2, 0.4), wave(64, 1.5, 2)), 'land');
      scatter(g, r, 3, (r) => deadTree(between(r, 26, 36), 'wood'), bottomOf(g), 50);
      scatter(g, r, 6, (r) => willow(between(r, 34, 46), between(r, 10, 13)), bottomOf(g));
    },
    (g, r) => {
      scatter(g, r, 4, (r) => puddle(between(r, 16, 26)), () => g.h - 1, 25);
      scatter(g, r, 9, (r) => reeds(between(r, 8, 13)), () => g.h - 1);
      scatter(g, r, 3, (r) => mushroom(between(r, 6, 8)), () => g.h - 1, 60);
      scatter(g, r, 3, (r) => rock(between(r, 9, 13), between(r, 4, 6), 'land'), () => g.h - 1, 80);
      for (let i = 0; i < 12; i++) dot(g, r() * W, between(r, 2, g.h - 8), 'y');
    },
    (g, r) => {
      groundBase(g, r, 'alt', 3, 'dark');
      for (let i = 0; i < 6; i++) stamp(g, puddle(between(r, 10, 18)), r() * W, between(r, 8, 17));
    },
  ],
  graveyard: [
    (g, r) => {
      stars(g, r, 14, 26);
      stamp(g, orb(11, 'bone'), 250, 30);
      const hills = surf(52, wave(320, 6, 0.8), wave(80, 2));
      ridge(g, hills, 'land');
      stamp(g, castle(56, 34), 60, hills(88) + 3);
      scatter(g, r, 6, (r) => deadTree(between(r, 10, 16), 'land'), (x) => hills(x) + 3, 140);
      ridge(g, surf(66, wave(160, 2, 2.2), wave(40, 1)), 'land');
    },
    (g, r) => {
      const hills = surf(54, wave(320, 2, 1.2), wave(80, 1.5));
      ridge(g, hills, 'land');
      stamp(g, mausoleum(34, 30), 40, g.h - 9);
      stamp(g, mausoleum(26, 24), 210, g.h - 10);
      scatter(g, r, 4, (r) => deadTree(between(r, 28, 40)), bottomOf(g), 20);
      scatter(g, r, 7, (r) => cross(between(r, 10, 14), 'land'), (x) => hills(x) + 4, 10);
    },
    (g, r) => {
      scatter(g, r, 6, (r) => tombstone(between(r, 7, 10), between(r, 10, 14)), () => g.h - 1);
      scatter(g, r, 3, (r) => cross(between(r, 12, 16), 'wood'), () => g.h - 1, 25);
      scatter(g, r, 4, (r) => grass(between(r, 4, 6)), () => g.h - 1, 12);
      scatter(g, r, 2, (r) => bones(between(r, 7, 10)), () => g.h - 1, 60);
      stamp(g, skull(), 190, g.h - 1);
    },
    (g, r) => groundBase(g, r, 'alt', 2, 'dark'),
  ],
  abyss: [
    (g, r) => {
      stars(g, r, 40, 70);
      scatter(g, r, 4, (r) => island(between(r, 22, 32), between(r, 22, 30)), () => between(r, 30, 46));
      const hills = surf(64, tri(64, 5, 0.3), tri(32, 2));
      ridge(g, hills, 'land', { shadeDepth: 8 });
      scatter(g, r, 5, (r) => crystal(between(r, 8, 14)), (x) => hills(x) + 3, 20);
    },
    (g, r) => {
      scatter(g, r, 3, (r) => island(between(r, 18, 26), between(r, 18, 24)), () => between(r, 22, 32), 50);
      ridge(g, surf(56, tri(80, 3, 0.6), wave(160, 2)), 'land');
      scatter(g, r, 4, (r) => crystal(between(r, 20, 32)), bottomOf(g), 10);
      scatter(g, r, 5, (r) => spike(between(r, 8, 12), between(r, 16, 28)), bottomOf(g), 40);
    },
    (g, r) => {
      scatter(g, r, 6, (r) => crystal(between(r, 8, 16), r() < 0.7 ? 'crystal' : 'ice'), () => g.h - 1);
      scatter(g, r, 4, (r) => rock(between(r, 9, 14), between(r, 5, 7), 'land', 'crystal'), () => g.h - 1, 30);
      for (let i = 0; i < 14; i++) dot(g, r() * W, between(r, 2, g.h - 6), r() < 0.5 ? 'v' : 'c');
    },
    (g, r) => {
      groundBase(g, r, 'alt', 2, 'land');
      scatter(g, r, 5, (r) => crystalCrack(between(r, 8, 16)), () => between(r, 8, 16));
    },
  ],
};

/** Textura: marcas curtas (2px) do tom de sombra sobre o tom base de cada
 *  material, em posições fixas por hash. Sem pixel solto, sem dithering. */
function texture(g: SceneryGrid): void {
  const toShade = new Map<string, string>(Object.values(MATS).map((r) => [r[1], r[2]]));
  g.rows.forEach((row, y) => {
    for (let x = 0; x < FW - 2; x++) {
      const c = row[x], sh = toShade.get(c);
      if (!sh || row[x + 1] !== c || row[x + 2] !== c || g.rows[y + 1]?.[x] !== c) continue;
      const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
      if (h % 1000 < 30) { row[x] = sh; row[x + 1] = sh; x += 3; }
    }
  });
}

// ── API ──────────────────────────────────────────────────────────────────────

/** nº de camadas de parallax (o chão é o índice LAYERS) */
export const LAYERS = 3;
const FOG = [0.25, 0.1, 0, 0];

function biomeOfBg(bgId: string): BiomeDef | undefined {
  return BIOMES.find((b) => b.backgroundId === bgId);
}

/** Grade de texto da camada (0..2 = parallax, 3 = chão) com altura de tela
 *  `heightPx` (múltiplo de S·R). Pura: testável. */
export function sceneryGrid(bgId: string, layer: number, heightPx: number): SceneryGrid | null {
  const biome = biomeOfBg(bgId);
  const paint = biome && SCENES[biome.id]?.[layer];
  if (!paint) return null;
  const g = newGrid(Math.round(heightPx / S));
  paint(g, rng(layer * 7919 + biome.id.length * 131 + biome.id.charCodeAt(0)));
  texture(g);
  return g;
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Canvas da camada com altura `heightPx` (múltiplo de S). null = sem arte. */
export function sceneryCanvas(bgId: string, layer: number, heightPx: number): HTMLCanvasElement | null {
  const biome = biomeOfBg(bgId);
  const g = biome && sceneryGrid(bgId, layer, heightPx);
  if (!biome || !g) return null;
  const p = biome.palette;
  const land = [p.far, p.mid, p.near, p.ground][layer];
  const pal: Record<string, string> = {
    ...PALETTE,
    m: land, M: shade(land, -0.4), L: shade(land, 0.35),
    N: p.near, E: shade(p.near, -0.4), T: shade(p.near, 0.35),
  };
  const fog = FOG[layer];
  const cache = new Map<string, string>();
  const color = (ch: string, glow: boolean): string => {
    const key = ch + glow;
    let c = cache.get(key);
    if (!c) {
      const base = pal[ch] ?? '#ff00ff';
      c = glow || GLOW_CH.has(ch) || !fog ? base : mix(base, p.horizon, fog);
      cache.set(key, c);
    }
    return c;
  };
  const cv = document.createElement('canvas');
  cv.width = FW * S;
  cv.height = g.rows.length * S;
  const ctx = cv.getContext('2d')!;
  g.rows.forEach((row, y) => row.forEach((ch, x) => {
    if (ch === '.') return;
    ctx.fillStyle = color(ch, g.glow[y][x]);
    ctx.fillRect(x * S, y * S, S, S);
  }));
  return cv;
}
