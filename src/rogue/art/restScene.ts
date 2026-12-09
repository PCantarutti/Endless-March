// ─────────────────────────────────────────────────────────────────────────────
// Cena do DESCANSO do Roguelike (acampamento à noite), pixel art desenhada por
// código no mesmo padrão da loja (ROGUELIKE.md §13). Resolução nativa REST_W x
// REST_H; o herói da run (sprite animado do jogo) é desenhado por cima pelo palco.
//
// Sem céu: a cena é recortada pela silhueta (o fundo da página é o céu estrelado,
// `backdrop.ts`). Camadas: montanhas, penhasco e pinheiros
// (silhuetas) → campo → objetos com contorno (barraca, estandarte, postes com
// lampião, cerca, barril, baú, troncos, pedras, tocos) → fogo, fumaça, brasas.
// A parte fixa é montada uma vez (cache); a cada quadro só entram a luz da fogueira
// (que cintila) e os elementos animados.
// Referência: imagem do Pedro (barraca, estandarte vermelho, fogueira no meio, lua
// cheia, pinheiros, penhasco à direita, lampiões nos postes).
// ─────────────────────────────────────────────────────────────────────────────

import { Layer, C, OL, hash, plank, lantern, banner, barrel, scroll, mixHex } from './shopScene';

export const REST_W = 320;
export const REST_H = 150;

/** paleta da noite */
const N = {
  mt0: '#121838', mt1: '#19214a', mt2: '#222c5a',
  rk0: '#1c1a30', rk1: '#2a2844', rk2: '#3a3858', rk3: '#504d72',
  pn0: '#0b1424', pn1: '#102032', pn2: '#172c42', pn3: '#203a54',
  gr0: '#10241a', gr1: '#173320', gr2: '#1f4228', gr3: '#2a5531', gr4: '#3a6c3c',
  tn0: '#6a4e30', tn1: '#8f6c45', tn2: '#b48e5e', tn3: '#d2b17d', tn4: '#ead1a0', tnIn: '#24140e',
  sm0: '#2c2a42', sm1: '#46425e', sm2: '#5e5876',
  fl0: '#d83a14', fl1: '#ff7a1a', fl2: '#ffb030', fl3: '#ffe27a', fl4: '#fff8d8',
  ash: '#1b1418', ember: '#ff9a2a',
  fw: '#e8e2f0', fp: '#e89ac0', fy: '#f0d870',
  night: '#141a3e',
};

/** onde fica cada coisa (o palco usa pra hotspots e pro herói) */
export const FIRE = { x: 188, y: 120 };
export const HERO_SPOT = { x: 152, y: 129 }; // pés do herói: na frente da barraca, olhando pra fogueira (direita)
export const STUMPS = [236, 258];
const STUMP_TOP = 108;
export const FIRE_AREA = { x: FIRE.x - 20, y: FIRE.y - 34, w: 40, h: 42 };
export const STUMP_AREAS = STUMPS.map((x) => ({ x: x - 11, y: STUMP_TOP - 28, w: 22, h: 40 }));

export interface RestAnim {
  /** pergaminhos de melhoria nos tocos (cor da tag), null = toco vazio */
  scrolls?: (string | null)[];
  /** em cima de quê o mouse está */
  hover?: 'fire' | number | null;
  /** já escolheu (a fogueira aviva / o pergaminho sumiu) */
  chosenAt?: number;
}

// ── peças ────────────────────────────────────────────────────────────────────

function pine(L: Layer, x: number, base: number, h: number, body: string, edge: string): void {
  const tiers = Math.max(2, Math.round(h / 9));
  for (let k = 0; k < tiers; k++) {
    const ty = base - h + Math.round((k * h) / tiers);
    const by = Math.min(base - 2, ty + Math.round(h / tiers) + 5);
    const half = Math.round(2 + ((k + 1) / tiers) * h * 0.3);
    L.poly([[x, ty], [x + half, by], [x - half, by]], body);
    L.line(x, ty, x - half, by, edge);
  }
  L.rect(x - 1, base - 3, 2, 3, '#140e10');
}

function rock(L: Layer, cx: number, cy: number, rx: number, ry: number): void {
  L.ellipse(cx, cy, rx, ry, N.rk1);
  L.ellipse(cx - 1, cy - 1, rx - 2, ry - 2, N.rk2);
  L.ellipse(cx - Math.round(rx / 3), cy - Math.round(ry / 2), Math.max(1, Math.round(rx / 3)), Math.max(1, Math.round(ry / 3)), N.rk3);
  L.hline(cx - rx + 2, cx + rx - 2, cy + ry, N.rk0);
}

function post(L: Layer, x: number, top: number, bottom: number): void {
  plank(L, x - 1, top, 3, bottom - top, true);
}

function fence(L: Layer, x0: number, x1: number, y: number): void {
  for (const ry of [y + 5, y + 11]) { plank(L, x0, ry, x1 - x0, 3); }
  for (let x = x0 + 2; x < x1; x += 17) {
    plank(L, x, y + Math.round(hash(x, y) * 2), 4, 20 - Math.round(hash(y, x) * 2), true);
    L.hline(x, x + 3, y, C.wd4);
  }
}

function log(L: Layer, x: number, y: number, len: number): void {
  L.rect(x, y, len, 6, C.wd2);
  L.hline(x, x + len - 1, y, C.wd3);
  L.hline(x, x + len - 1, y + 5, C.wd0);
  for (let i = 3; i < len - 3; i += 4) if (hash(i, x) > 0.5) L.set(x + i, y + 2 + (i % 2), C.wd1);
  // ponta cortada (anéis)
  L.ellipse(x + len, y + 3, 2, 3, '#c99a62');
  L.set(x + len, y + 3, C.wd2);
  L.vline(x + len + 2, y + 1, y + 5, C.wd1);
}

function stump(L: Layer, cx: number, top: number): void {
  L.rect(cx - 6, top, 12, 9, C.wd2);
  for (let i = -5; i <= 5; i += 3) L.vline(cx + i, top + 2, top + 8, C.wd1);
  L.ellipse(cx, top, 6, 2, '#c99a62');
  L.ellipse(cx, top, 3, 1, '#a87a48');
  L.set(cx, top, '#7a5432');
  L.hline(cx - 7, cx + 7, top + 9, C.wd0); // raiz
  L.set(cx - 8, top + 9, C.wd1); L.set(cx + 8, top + 9, C.wd1);
}

function chest(L: Layer, x: number, y: number, w: number, h: number): void {
  plank(L, x, y + 4, w, h - 4);
  L.rect(x, y, w, 5, C.wd1);                // tampa
  L.hline(x, x + w - 1, y, C.wd3);
  for (const bx of [x + 3, x + w - 4]) { L.vline(bx, y, y + h - 1, C.mt0); L.vline(bx + 1, y, y + h - 1, C.mt1); }
  L.rect(x + Math.floor(w / 2) - 1, y + 3, 3, 4, C.au2);
  L.set(x + Math.floor(w / 2), y + 4, C.au4);
}

function tent(L: Layer): void {
  const A: [number, number] = [100, 56], B: [number, number] = [78, 50];
  // lateral (na sombra)
  L.poly([B, A, [80, 114], [44, 110]], N.tn1);
  for (let y = 60; y < 112; y += 7) for (let x = 46; x < 98; x++) if (L.get(x, y) === N.tn1 && hash(x, y) > 0.5) L.set(x, y, N.tn0);
  L.line(B[0], B[1], 44, 110, N.tn0);
  // frente (iluminada pela fogueira)
  L.poly([A, [128, 114], [80, 114]], N.tn2);
  for (let y = A[1] + 2; y < 114; y++) {
    const xr = Math.round(A[0] + ((y - A[1]) / (114 - A[1])) * 28);
    L.set(xr, y, N.tn3); L.set(xr - 1, y, N.tn3);
  }
  // abertura escura com as abas amarradas
  L.poly([[101, 66], [112, 114], [90, 114]], N.tnIn);
  L.poly([[101, 66], [92, 112], [88, 114], [96, 84]], N.tn3);
  L.poly([[101, 66], [110, 112], [114, 114], [106, 84]], N.tn1);
  L.hline(98, 104, 100, '#3a2010'); // brilho quente lá dentro
  L.hline(96, 106, 108, '#4a2812');
  // cumeeira e costuras
  L.line(B[0], B[1], A[0], A[1], N.tn4);
  L.line(A[0], A[1], 80, 114, N.tn1);
  // varas cruzadas nas pontas
  for (const [px, py] of [A, B]) {
    L.line(px - 5, py - 7, px + 4, py + 6, C.wd2, 2);
    L.line(px + 5, py - 7, px - 4, py + 6, C.wd2, 2);
    L.set(px, py - 1, C.wd4);
  }
  // corda até a estaca
  L.line(A[0] + 3, A[1] + 2, 130, 96, '#7a6a52');
  L.rect(129, 95, 2, 3, C.wd1);
}

// ── parte fixa (montada uma vez) ─────────────────────────────────────────────

type Base = { rgb: Uint8ClampedArray; lit: Float32Array; lamp: Float32Array; sky: Uint8Array };
let base: Base | null = null;

function hexRgb(h: string): [number, number, number] {
  const v = parseInt(h.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function buildBase(): Base {
  const W = REST_W, H = REST_H;
  const far = new Layer(W, H), ground = new Layer(W, H), obj = new Layer(W, H);

  // o céu não é da cena: fica transparente (o fundo da página é o céu estrelado)

  // montanhas ao longe
  for (let x = 0; x < W; x++) {
    const ends = Math.max(0, 60 - Math.min(x, W - 1 - x)) * 0.9; // desce até o chão nas pontas
    const top = Math.round(70 + 8 * Math.sin(x * 0.03 + 1) + 5 * Math.sin(x * 0.09) + 2 * hash(x >> 2, 1) + ends);
    for (let y = top; y < 96; y++) far.set(x, y, y === top ? N.mt2 : N.mt1);
    const top2 = Math.round(80 + 5 * Math.sin(x * 0.05 + 3) + ends * 0.6);
    for (let y = top2; y < 96; y++) far.set(x, y, N.mt0);
  }
  // penhasco à direita
  for (let x = 266; x < 312; x++) {
    const top = Math.round(48 + (x < 282 ? (282 - x) * 1.6 : 0) + (x > 296 ? (x - 296) * 3.2 : 0) + 2 * hash(x >> 1, 9));
    for (let y = top; y < 100; y++) {
      const strata = (x + Math.floor(y / 6)) % 9 === 0;
      far.set(x, y, y < top + 2 ? N.gr2 : strata ? N.rk0 : y < top + 6 ? N.rk2 : N.rk1);
    }
  }
  // pinheiros: fileira de trás, fileira da frente, os altos nas pontas
  for (let x = 30; x < W - 30; x += 6 + Math.round(hash(x, 2) * 5)) pine(far, x, 92, 12 + Math.round(hash(x, 4) * 12), N.pn0, N.pn1);
  for (let x = 34; x < W - 34; x += 9 + Math.round(hash(x, 5) * 8)) {
    if (x > 130 && x < 230 && hash(x, 6) > 0.4) continue; // clareira atrás da fogueira
    pine(far, x, 100, 16 + Math.round(hash(x, 7) * 16), N.pn1, N.pn2);
  }
  for (const [x, h] of [[30, 62], [16, 40], [44, 30], [290, 50], [304, 40], [276, 30], [244, 36]]) pine(far, x, 104, h, N.pn2, N.pn3);

  // campo
  for (let y = 96; y < H; y++) for (let x = 0; x < W; x++) {
    const dEdge = Math.min(x, W - 1 - x);
    const edge = 96 + Math.round(2 * Math.sin(x * 0.2) + hash(x, 0) * 2 + Math.max(0, 22 - dEdge) ** 2 / 9); // ombro arredondado
    if (y < edge) continue;
    const n = hash(x >> 1, y >> 1);
    let c = y < 104 ? N.gr1 : y > 140 ? N.gr1 : N.gr2;
    if (n > 0.86) c = N.gr3;
    else if (n < 0.06) c = N.gr0;
    ground.set(x, y, c);
  }
  // fiapos de grama e flores
  for (let x = 1; x < W; x++) {
    if (hash(x, 31) > 0.55) {
      const y = 102 + Math.floor(hash(x, 32) * 46), h = 2 + Math.floor(hash(x, 33) * 3);
      if (ground.get(x, y - h)) ground.vline(x, y - h, y, hash(x, 34) > 0.5 ? N.gr3 : N.gr4);
    }
    if (hash(x, 41) > 0.93) {
      const y = 108 + Math.floor(hash(x, 42) * 38);
      if (!ground.get(x - 1, y - 1) || !ground.get(x + 1, y + 2)) continue;
      const col = hash(x, 43) > 0.6 ? N.fw : hash(x, 43) > 0.3 ? N.fp : N.fy;
      ground.vline(x, y, y + 2, N.gr3);
      ground.set(x, y - 1, col); ground.set(x - 1, y, col); ground.set(x + 1, y, col); ground.set(x, y, '#f8e070');
    }
  }

  // sombra do herói no chão
  ground.ellipse(HERO_SPOT.x, HERO_SPOT.y - 1, 9, 2, N.gr0);

  // objetos (contorno automático)
  fence(obj, 14, 60, 92);
  fence(obj, 246, 306, 94);
  // estandarte no mastro
  post(obj, 28, 44, 112);
  plank(obj, 24, 44, 26, 3);
  obj.line(28, 58, 40, 47, C.wd1, 2);
  banner(obj, 34, 50, 12, 32);
  tent(obj);
  // poste com lampião junto da barraca e o da direita
  post(obj, 134, 60, 114);
  plank(obj, 130, 60, 16, 3);
  lantern(obj, 142, 62);
  post(obj, 282, 64, 112);
  plank(obj, 264, 64, 20, 3);
  lantern(obj, 268, 66);
  // barril e baú na frente da barraca
  barrel(obj, 48, 99, 12, 15);
  chest(obj, 60, 103, 22, 12);
  // troncos de sentar e tocos (onde ficam os pergaminhos)
  log(obj, 210, 114, 16);
  for (const x of STUMPS) stump(obj, x, STUMP_TOP);
  // pedras
  for (const [x, y, rx, ry] of [[28, 128, 12, 8], [44, 136, 7, 5], [290, 126, 14, 9], [304, 136, 7, 5], [118, 134, 6, 4], [244, 128, 5, 3]]) rock(obj, x, y, rx, ry);
  // fogueira: anel de pedras, cinza e lenha cruzada
  obj.ellipse(FIRE.x, FIRE.y, 13, 3, N.ash);
  // pedras do anel: as de trás primeiro, cada uma com luz em cima e sombra embaixo
  const stones = Array.from({ length: 11 }, (_, a) => (a / 11) * Math.PI * 2 + 0.2)
    .map((ang) => [Math.round(FIRE.x + Math.cos(ang) * 15), Math.round(FIRE.y + Math.sin(ang) * 5)] as const)
    .sort((p, q) => p[1] - q[1]);
  for (const [sx, sy] of stones) {
    obj.ellipse(sx, sy, 3, 2, '#4a4660');
    obj.hline(sx - 2, sx + 1, sy - 1, '#77728c');
    obj.set(sx - 1, sy - 2, '#9a95ae');
    obj.hline(sx - 2, sx + 2, sy + 2, '#2c2a40');
  }
  obj.line(FIRE.x - 9, FIRE.y + 1, FIRE.x + 8, FIRE.y - 4, C.wd1, 3);
  obj.line(FIRE.x - 9, FIRE.y - 4, FIRE.x + 8, FIRE.y + 1, C.wd2, 3);
  obj.line(FIRE.x - 2, FIRE.y + 2, FIRE.x + 1, FIRE.y - 6, C.wd1, 2);
  obj.outline();

  // compõe a parte fixa + fatores de luz
  const rgb = new Uint8ClampedArray(W * H * 3), lit = new Float32Array(W * H), lamp = new Float32Array(W * H), isSky = new Uint8Array(W * H);
  const lamps = [[142, 74], [268, 78]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const o = obj.px[i], g = ground.px[i], f = far.px[i];
    // recorte (como a rocha da loja): as laterais descem e os cantos de baixo arredondam
    const d = Math.min(x, W - 1 - x);
    const corner = d < 22 ? ((22 - d) * (22 - d)) / 14 : 0; // cantos de baixo arredondados
    if ((!o && !g && !f) || y > H - 1 - corner) { isSky[i] = 1; continue; }
    let c = o ?? g ?? f!;
    // objetos de madeira/pano ficam azulados à noite (a luz devolve o calor)
    if (o && o !== OL) c = mixHex(c, N.night, 0.38);
    const [r, gg, b] = hexRgb(c);
    rgb.set([r, gg, b], i * 3);
    const dd = Math.hypot((x - FIRE.x) / 1.1, (y - (FIRE.y - 8)) * 1.35);
    const k = Math.max(0, 1 - dd / 105) ** 1.7;
    lit[i] = (o === OL ? 0.35 : f && !g && !o ? 0.25 : 1) * k;
    let lk = 0;
    for (const [lx, ly] of lamps) lk = Math.max(lk, Math.max(0, 1 - Math.hypot(x - lx, y - ly) / 26) ** 1.5);
    lamp[i] = (o === OL ? 0.3 : 1) * lk;
  }
  return { rgb, lit, lamp, sky: isSky };
}

// ── quadro ───────────────────────────────────────────────────────────────────

/** chama da fogueira (ou do lampião, menor) com línguas que mudam a cada quadro */
function flame(L: Layer, cx: number, by: number, h: number, maxW: number, t: number, seed: number): void {
  const f = Math.floor(t * 12 + seed);
  for (let row = 0; row < h; row++) {
    const k = row / h;
    let w = Math.round(maxW * (1 - k) ** 0.8 + (hash(f, row) - 0.5) * 2.2);
    if (k > 0.55 && hash(f + 3, row) > 0.7) w -= 1;
    const sway = Math.round(Math.sin(t * 5 + row * 0.35 + seed) * k * 2.5);
    for (let x = -w; x <= w; x++) {
      const e = Math.abs(x) / Math.max(1, w);
      const c = e > 0.75 ? N.fl0 : e > 0.45 ? N.fl1 : k < 0.3 ? (e < 0.25 ? N.fl4 : N.fl3) : k < 0.6 ? N.fl2 : N.fl1;
      L.set(cx + x + sway, by - row, c);
    }
  }
  // línguas soltas no topo
  for (let i = 0; i < 3; i++) {
    const ph = (t * 1.6 + i * 0.33 + seed * 0.1) % 1;
    const x = cx + Math.round((hash(f + i, 7) - 0.5) * maxW * 1.2), y = by - h - Math.round(ph * 6);
    if (ph < 0.7) { L.set(x, y, N.fl1); L.set(x, y + 1, N.fl0); }
  }
}

export function drawRestScene(ctx: CanvasRenderingContext2D, t = 0, anim: RestAnim = {}): void {
  base ??= buildBase();
  const W = REST_W, H = REST_H, b = base;
  const top = new Layer(W, H), items = new Layer(W, H);
  const lit = anim.hover === 'fire' || (anim.chosenAt !== undefined && t - anim.chosenAt < 1.2);
  // cintilar: mistura de senos + ruído por quadro
  const flick = 0.82 + 0.1 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23 + 1) + 0.08 * hash(Math.floor(t * 14), 3) + (lit ? 0.25 : 0);
  const lflick = 0.75 + 0.15 * hash(Math.floor(t * 10), 8);

  // coluna de fumaça: muitos tufos que se sobrepõem, crescem e somem pontilhando no alto
  for (let i = 0; i < 16; i++) {
    const p = (t * 0.16 + i / 16) % 1;
    const sx = FIRE.x + Math.sin(p * 4 + t * 0.7) * 3 + p * p * 22, sy = FIRE.y - 24 - p * 64;
    const r = 2.5 + p * 5;
    for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const px = Math.round(sx + x), py = Math.round(sy + y);
      if (p > 0.55 && (px + py) % 2) continue;      // vai sumindo
      if (p > 0.8 && px % 2) continue;
      const c = y < -r * 0.4 ? N.sm2 : y > r * 0.5 ? N.sm0 : N.sm1;
      if (!top.get(px, py) || c === N.sm2) top.set(px, py, c);
    }
  }
  // fogo
  flame(top, FIRE.x, FIRE.y - 2, lit ? 26 : 21, lit ? 9 : 8, t, 0);
  flame(top, FIRE.x - 5, FIRE.y - 1, 11, 4, t * 1.2, 5);
  flame(top, FIRE.x + 6, FIRE.y - 1, 9, 3, t * 1.1, 9);
  // brasas subindo
  for (let i = 0; i < 10; i++) {
    const p = (t * (0.5 + hash(i, 61) * 0.4) + i / 10) % 1;
    const x = Math.round(FIRE.x + (hash(i, 62) - 0.5) * 14 + Math.sin(t * 3 + i) * 3 * p), y = Math.round(FIRE.y - 8 - p * 46);
    if (p < 0.85 || Math.floor(t * 20) % 2) top.set(x, y, p < 0.4 ? N.fl3 : N.ember);
  }
  // chama dos lampiões (vidro: lantern(L, cx, top) → linhas top+9..top+14)
  for (const [lx, ltop] of [[142, 62], [268, 66]]) {
    for (let y = ltop + 9; y <= ltop + 16; y++) for (let k = -3; k <= 3; k++) top.set(lx + k, y, Math.abs(k) === 3 || y === ltop + 9 ? '#6a2e10' : '#9a4a16');
    flame(top, lx, ltop + 16, 6, 2, t, lx);
  }
  // pergaminhos de melhoria nos tocos
  (anim.scrolls ?? []).forEach((col, i) => {
    if (!col) return;
    const hov = anim.hover === i;
    const bob = hov ? Math.round(1 + Math.sin(t * 6)) : 0;
    scroll(items, STUMPS[i], STUMP_TOP - 1 - bob, col, true);
  });
  items.outline();

  // ── compõe ──
  const img = ctx.createImageData(W, H);
  const warm = [255, 150, 64];
  const auras = (anim.scrolls ?? []).map((col, i) => (col ? { x: STUMPS[i], y: STUMP_TOP - 12, c: hexRgb(col), hov: anim.hover === i } : null));
  for (let i = 0; i < W * H; i++) {
    const tp = top.px[i] ?? items.px[i];
    let r: number, g: number, bl: number;
    if (tp) {
      [r, g, bl] = hexRgb(tp);
    } else if (b.sky[i]) {
      continue; // céu: transparente
    } else {
      r = b.rgb[i * 3]; g = b.rgb[i * 3 + 1]; bl = b.rgb[i * 3 + 2];
      const k = Math.min(0.62, b.lit[i] * flick * 0.62 + b.lamp[i] * lflick * 0.45);
      if (k > 0) { r += (warm[0] - r) * k; g += (warm[1] - g) * k; bl += (warm[2] - bl) * k; }
      // aura dos pergaminhos (cor da tag, pulsando)
      const x = i % W, y = (i / W) | 0;
      for (const a of auras) {
        if (!a) continue;
        const d = Math.hypot(x - a.x, (y - a.y) * 1.1), R = a.hov ? 19 : 16;
        if (d > R) continue;
        const ak = (1 - d / R) ** 2 * (0.55 + 0.15 * Math.sin(t * 3)) * (a.hov ? 1.3 : 1);
        const dither = d > R * 0.7 && (x + y) % 2 ? 0.5 : 1;
        r += (a.c[0] - r) * ak * dither; g += (a.c[1] - g) * ak * dither; bl += (a.c[2] - bl) * ak * dither;
      }
    }
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = bl; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // contorno dourado no que está sob o mouse
  if (typeof anim.hover === 'number' && anim.scrolls?.[anim.hover]) {
    ctx.fillStyle = C.au3;
    const L = new Layer(W, H);
    scroll(L, STUMPS[anim.hover], STUMP_TOP - 1 - Math.round(1 + Math.sin(t * 6)), '#000000', true);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (L.get(x, y)) continue;
      if (L.get(x - 1, y) || L.get(x + 1, y) || L.get(x, y - 1) || L.get(x, y + 1)) ctx.fillRect(x, y, 1, 1);
    }
  }
}
