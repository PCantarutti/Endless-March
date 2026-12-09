// ─────────────────────────────────────────────────────────────────────────────
// Cena da LOJA do Roguelike em pixel art, desenhada por código (regra do
// projeto: arte vive no código). Resolução nativa SHOP_W x SHOP_H, mostrada em
// escala inteira (pixel nítido) acima da janela de combate.
//
// Camadas: fundo (rocha da caverna, sem contorno) → objetos (contorno escuro
// automático de 1px em volta de tudo) → brilhos (lanternas, olhos, cristais).
// `t` (segundos) anima a chama das lanternas, os olhos e as faíscas.
// Referência: imagem do Pedro (barraca de madeira, panos vermelhos, placa LOJA,
// mercador encapuzado, 5 pedestais com itens e preços, cristais roxos).
// ─────────────────────────────────────────────────────────────────────────────

import { drawItem } from '../../ui/chestFx';
import type { Rarity } from '../../core/types';

/** cor da aura por raridade (mesmas cores de raridade do jogo) */
export const RARITY_AURA: Record<Rarity, string> = {
  common: '#c8c8c8', uncommon: '#63c74d', rare: '#3c9cff', epic: '#c06cff', legendary: '#ffa040',
};

/**
 * O que vai em cada pedestal: sprite de item do jogo (equipamento, amuleto) ou
 * placeholder desenhado aqui (pergaminho de habilidade, gema). `up`: seta verde
 * de melhoria por cima do pergaminho.
 */
export type PedestalSprite =
  | { kind: 'item'; base: string; set: string; price: number; rarity?: Rarity }
  | { kind: 'scroll'; color: string; up?: boolean; price: number }
  | { kind: 'gem'; color: string; price: number }
  /** poção de cura (sempre no 1º pedestal) */
  | { kind: 'potion'; price: number };

export const SHOP_W = 320;
export const SHOP_H = 150;

export const OL = '#1a1220'; // contorno (mesmo dos ícones)

export const C = {
  bg0: '#0c080d', bg1: '#120d14', bg2: '#19121c', bg3: '#241a29',
  wd0: '#2e1b12', wd1: '#4a2c1a', wd2: '#6b4024', wd3: '#8c5730', wd4: '#a87040',
  rd0: '#4a0f14', rd1: '#7a1a20', rd2: '#a8282a', rd3: '#cf4436', rd4: '#e8734f',
  au0: '#6e4510', au1: '#b07818', au2: '#e2aa2a', au3: '#ffd23f', au4: '#fff09a',
  st0: '#221d28', st1: '#332c3b', st2: '#463d50', st3: '#5d5368', st4: '#776b84',
  pu0: '#1f1030', pu1: '#341a55', pu2: '#4c2a7d', pu3: '#663ca6', pu4: '#8a5fd0',
  cr0: '#3c1a6e', cr1: '#6a32b8', cr2: '#9a5ff0', cr3: '#c99cff', cr4: '#f1dcff',
  lt0: '#ff8a1f', lt1: '#ffb347', lt2: '#ffd98a', lt3: '#fff4cf',
  po0: '#6a0a16', po1: '#b3142a', po2: '#e83442', po3: '#ff7a80', po4: '#ffd0d0',
  bl0: '#12305c', bl1: '#1f5296', bl2: '#3a86d6', bl3: '#8cc8ff',
  mt0: '#3a3f4c', mt1: '#646c80', mt2: '#a3acbf', mt3: '#dfe5ef', mt4: '#ffffff',
  gl0: '#24364a', gl1: '#3c5a74', gl2: '#6d93ad', gl3: '#b8d6e6',
  gr0: '#1e3b22', gr1: '#2f5a2a', gr2: '#4e8a3a',
  cream: '#f3e3c0',
};

// ── pintor de pixels ─────────────────────────────────────────────────────────

export class Layer {
  px: (string | null)[];
  constructor(public w: number, public h: number) { this.px = new Array(w * h).fill(null); }
  set(x: number, y: number, c: string): void {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c;
  }
  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.px[y * this.w + x];
  }
  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  hline(x0: number, x1: number, y: number, c: string): void { for (let x = x0; x <= x1; x++) this.set(x, y, c); }
  vline(x: number, y0: number, y1: number, c: string): void { for (let y = y0; y <= y1; y++) this.set(x, y, c); }
  line(x0: number, y0: number, x1: number, y1: number, c: string, w = 1): void {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.rect(x0 - (w >> 1), y0 - (w >> 1), w, w, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  disc(cx: number, cy: number, r: number, c: string): void {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) this.set(cx + x, cy + y, c);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: string): void {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.05) this.set(cx + x, cy + y, c);
  }
  /** polígono preenchido (scanline) */
  poly(pts: [number, number][], c: string): void {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) this.hline(Math.round(xs[i]), Math.round(xs[i + 1]) - 1, y, c);
    }
  }
  /** contorno de 1px em volta de tudo que foi pintado nesta camada */
  outline(c = OL): void {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.get(x, y)) continue;
      if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push(y * this.w + x);
    }
    for (const i of add) this.px[i] = c;
  }
  /** copia por cima de outra camada */
  over(dst: Layer): void {
    for (let i = 0; i < this.px.length; i++) if (this.px[i]) dst.px[i] = this.px[i];
  }
}

/** mistura duas cores (#rrggbb) */
export function mixHex(a: string, b: string, k: number): string {
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
  const ch = (sh: number): number => Math.round(((A >> sh) & 255) * (1 - k) + ((B >> sh) & 255) * k);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

/** ruído estável por posição (textura sem piscar) */
export const hash = (x: number, y: number): number => {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

// ── fonte de pixel (letras da placa e dígitos dos preços) ───────────────────

const GLYPH5x7: Record<string, string[]> = {
  L: ['11000', '11000', '11000', '11000', '11000', '11111', '11111'],
  O: ['01110', '11011', '11011', '11011', '11011', '11011', '01110'],
  J: ['00011', '00011', '00011', '00011', '11011', '11011', '01110'],
  A: ['01110', '11011', '11011', '11111', '11011', '11011', '11011'],
};
/** letras 3x5 (placas de madeira) */
const FONT3x5: Record<string, string[]> = {
  P: ['111', '101', '111', '100', '100'], R: ['110', '101', '110', '101', '101'], O: ['111', '101', '101', '101', '111'],
  S: ['111', '100', '111', '001', '111'], E: ['111', '100', '110', '100', '111'], G: ['111', '100', '101', '101', '111'],
  U: ['101', '101', '101', '101', '111'], I: ['111', '010', '010', '010', '111'], T: ['111', '010', '010', '010', '010'],
  C: ['111', '100', '100', '100', '111'], A: ['010', '101', '111', '101', '101'],
};
const DIGIT3x5: Record<string, string[]> = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

export function glyphs(L: Layer, text: string, x: number, y: number, map: Record<string, string[]>, c: string, shadow?: string): number {
  for (const ch of text) {
    const g = map[ch];
    if (!g) { x += 3; continue; }
    g.forEach((row, j) => [...row].forEach((b, i) => {
      if (b !== '1') return;
      if (shadow) L.set(x + i + 1, y + j + 1, shadow);
      L.set(x + i, y + j, c);
    }));
    x += g[0].length + 1;
  }
  return x;
}

// ── peças ────────────────────────────────────────────────────────────────────

/** prancha de madeira com veio e nós (horizontal ou vertical) */
export function plank(L: Layer, x: number, y: number, w: number, h: number, vertical = false): void {
  L.rect(x, y, w, h, C.wd2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const n = hash(x + i, y + j);
    const along = vertical ? j : i, across = vertical ? i : j, span = vertical ? w : h;
    if (across === 0) L.set(x + i, y + j, C.wd3);
    else if (across === span - 1) L.set(x + i, y + j, C.wd1);
    else if (n < 0.05 && along % 7 !== 0) L.set(x + i, y + j, C.wd1); // veio esparso
    else if (n > 0.97) L.set(x + i, y + j, C.wd3);
  }
  // nó
  const kx = x + Math.floor(hash(x, y) * Math.max(1, w - 2)) + 1, ky = y + Math.floor(hash(y, x) * Math.max(1, h - 2)) + 1;
  if (w > 4 && h > 4) { L.set(kx, ky, C.wd0); L.set(kx + 1, ky, C.wd1); }
}

/** viga diagonal (as cruzadas dos cantos) */
function beam(L: Layer, x0: number, y0: number, x1: number, y1: number): void {
  L.line(x0, y0, x1, y1, C.wd2, 4);
  L.line(x0, y0 - 1, x1, y1 - 1, C.wd3, 1);
  L.line(x0, y0 + 2, x1, y1 + 2, C.wd1, 1);
}

/** lampião pendurado: corrente, armação, vidro aceso */
export function lantern(L: Layer, cx: number, top: number): void {
  L.vline(cx, top, top + 5, C.mt0);
  for (let y = top; y < top + 6; y += 2) L.set(cx, y, C.mt1);
  const y = top + 6;
  L.rect(cx - 3, y, 7, 2, C.mt0);          // tampa
  L.hline(cx - 2, cx + 2, y, C.mt1);
  L.rect(cx - 4, y + 2, 9, 10, C.wd0);     // armação
  L.rect(cx - 3, y + 3, 7, 8, C.lt0);      // vidro
  L.rect(cx - 2, y + 4, 5, 6, C.lt1);
  L.rect(cx - 1, y + 5, 3, 4, C.lt2);
  L.vline(cx, y + 5, y + 8, C.lt3);
  L.vline(cx - 4, y + 2, y + 11, C.wd1);
  L.vline(cx + 4, y + 2, y + 11, C.wd1);
  L.vline(cx, y + 3, y + 10, C.wd0);       // grade do meio
  L.rect(cx - 3, y + 12, 7, 2, C.mt0);     // base
  L.set(cx, y + 14, C.mt1);
}

/** estandarte vermelho com losango dourado e ponta em V */
export function banner(L: Layer, x: number, y: number, w: number, h: number): void {
  L.rect(x - 1, y - 2, w + 2, 2, C.wd1);   // haste
  L.poly([[x, y], [x + w, y], [x + w, y + h], [x + w / 2, y + h - 6], [x, y + h]], C.rd2);
  for (let j = 0; j < h; j++) { L.set(x, y + j, C.rd3); L.set(x + w - 1, y + j, C.rd1); }
  L.vline(x + 2, y, y + h - 4, C.rd1);     // dobra
  const cx = x + Math.floor(w / 2), cy = y + Math.floor(h * 0.42);
  L.poly([[cx, cy - 7], [cx + 5, cy], [cx, cy + 7], [cx - 5, cy]], C.au1);
  L.poly([[cx, cy - 5], [cx + 3, cy], [cx, cy + 5], [cx - 3, cy]], C.au2);
  L.poly([[cx, cy - 3], [cx + 1, cy], [cx, cy + 3], [cx - 1, cy]], C.au3);
  L.hline(x + 1, x + w - 2, y + 2, C.au1); // barra dourada de cima
  L.hline(x + 1, x + w - 2, y + h - 10, C.au1);
}

/** pano vermelho em arco (guirlanda) de (x0,y0) a (x1,y1), caindo `sag` px */
function swag(L: Layer, x0: number, y0: number, x1: number, y1: number, sag: number): void {
  const n = Math.abs(x1 - x0);
  const top: [number, number][] = [], bot: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag;
    const thick = 4 + Math.sin(Math.PI * t) * 5;
    top.push([x, y]);
    bot.push([x, y + thick]);
  }
  L.poly([...top, ...bot.reverse()], C.rd2);
  // dobras e luz
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = Math.round(x0 + (x1 - x0) * t);
    const y = Math.round(y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag);
    const thick = Math.round(4 + Math.sin(Math.PI * t) * 5);
    L.set(x, y, C.rd3);
    L.set(x, y + 1, i % 6 < 2 ? C.rd4 : C.rd3);
    L.set(x, y + thick - 1, C.rd0);
    if (i % 6 === 3) L.vline(x, y + 2, y + thick - 2, C.rd1);
  }
  // pontas caindo
  const tip = (x: number, y: number, len: number): void => {
    L.poly([[x - 2, y], [x + 3, y], [x + 1, y + len]], C.rd1);
    L.vline(x, y, y + len - 2, C.rd2);
  };
  const mid = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag;
  tip(Math.round(mid), Math.round(my + 7), 7);
  tip(Math.round(mid - n * 0.28), Math.round(my + 4), 5);
  tip(Math.round(mid + n * 0.28), Math.round(my + 4), 5);
}

function bottle(L: Layer, x: number, bottom: number, h: number, body: string, light: string): void {
  const w = 5;
  L.rect(x, bottom - h, w, h, body);
  L.rect(x + 1, bottom - h - 3, 3, 3, C.gl1);   // gargalo
  L.rect(x + 1, bottom - h - 4, 3, 1, C.wd2);   // rolha
  L.vline(x + 1, bottom - h + 1, bottom - 2, light);
  L.hline(x, x + w - 1, bottom - Math.floor(h / 2), C.cream); // rótulo
}

export function crate(L: Layer, x: number, y: number, s: number): void {
  plank(L, x, y, s, s);
  L.rect(x, y, s, 2, C.wd3);
  L.rect(x, y + s - 2, s, 2, C.wd1);
  L.line(x + 1, y + 2, x + s - 2, y + s - 3, C.wd1, 2);
  L.vline(x, y, y + s - 1, C.wd1);
  L.vline(x + s - 1, y, y + s - 1, C.wd1);
}

export function barrel(L: Layer, x: number, y: number, w: number, h: number): void {
  L.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, C.wd2);
  L.rect(x + 1, y + 2, w - 2, h - 4, C.wd2);
  for (let i = 1; i < w - 1; i += 3) L.vline(x + i, y + 2, y + h - 3, C.wd1);
  L.vline(x + 2, y + 2, y + h - 3, C.wd3);
  for (const yy of [y + 3, y + h - 4]) L.hline(x, x + w - 1, yy, C.mt0);
  L.hline(x + 1, x + w - 2, y + 3, C.mt1);
  L.ellipse(x + w / 2, y + 1, w / 2 - 1, 1, C.wd1);
}

/** cristal roxo (aglomerado) */
function crystals(L: Layer, x: number, bottom: number, flip: boolean): void {
  const shards: [number, number, number][] = flip
    ? [[0, 30, 7], [9, 20, 6], [-7, 17, 5], [15, 12, 4], [-12, 10, 4]]
    : [[0, 30, 7], [-9, 20, 6], [7, 17, 5], [-15, 12, 4], [12, 10, 4]];
  for (const [dx, h, w] of shards) {
    const cx = x + dx, lean = (flip ? -1 : 1) * Math.round(dx / 6);
    L.poly([[cx - w, bottom], [cx - w + 1, bottom - h + 6], [cx + lean, bottom - h], [cx + w - 1, bottom - h + 6], [cx + w, bottom]], C.cr1);
    L.poly([[cx, bottom], [cx + 1, bottom - h + 6], [cx + lean, bottom - h], [cx + w - 1, bottom - h + 6], [cx + w, bottom]], C.cr0);
    L.line(cx - w + 2, bottom - 2, cx + lean, bottom - h + 2, C.cr2);
    L.line(cx - w + 2, bottom - h + 8, cx + lean - 1, bottom - h + 2, C.cr3);
    L.set(cx + lean, bottom - h + 1, C.cr4);
  }
}

/** pedestal de pedra com plaqueta de preço */
/**
 * Pedestal de pedra no formato da referência: tampo largo e grosso (face de
 * cima clara, cantos chanfrados, sombra embaixo), coluna mais estreita com a
 * plaqueta de preço embutida numa moldura, e base em dois degraus.
 * Altura total PED_H: tampo 5 + coluna 8 + base 5.
 */
export const PED_H = 18;
function pedestal(L: Layer, cx: number, top: number, price: number, sold = false): void {
  const capW = 30, colW = 22, b1 = 26, b2 = 32;
  const x0 = (w: number): number => cx - w / 2, x1 = (w: number): number => cx + w / 2 - 1;
  // ── tampo ──
  L.rect(x0(capW) + 1, top, capW - 2, 1, C.st4);           // face de cima (fileira de trás, chanfrada)
  L.rect(x0(capW), top + 1, capW, 1, C.st4);
  L.rect(x0(capW), top + 2, capW, 2, C.st2);               // frente do tampo
  L.hline(x0(capW), x1(capW), top + 2, C.st3);
  L.set(x0(capW), top + 2, C.st3); L.set(x1(capW), top + 3, C.st1);
  for (let i = x0(capW) + 3; i < x1(capW); i += 7) L.vline(i, top + 2, top + 3, C.st1); // juntas da pedra
  L.hline(x0(capW) + 1, x1(capW) - 1, top + 4, C.st0);     // sombra embaixo do tampo
  // ── coluna ──
  const ct = top + 5;
  L.rect(x0(colW), ct, colW, 8, C.st1);
  L.vline(x0(colW), ct, ct + 7, C.st2);                    // luz à esquerda
  L.vline(x0(colW) + 1, ct, ct + 7, C.st2);
  L.vline(x1(colW), ct, ct + 7, C.st0);                    // sombra à direita
  // plaqueta embutida com moldura de pedra
  const pw = 18;
  L.rect(cx - pw / 2, ct, pw, 8, C.st3);                   // moldura
  L.rect(cx - pw / 2 + 1, ct + 1, pw - 2, 6, '#140c0a');   // fundo escuro
  L.hline(cx - pw / 2 + 1, cx + pw / 2 - 2, ct + 1, '#22160f');
  L.hline(cx - pw / 2, cx + pw / 2 - 1, ct + 7, C.st2);
  // ── base em dois degraus ──
  const bt = ct + 8;
  L.rect(x0(b1), bt, b1, 2, C.st2);
  L.hline(x0(b1), x1(b1), bt, C.st3);
  L.rect(x0(b2), bt + 2, b2, 3, C.st2);
  L.hline(x0(b2), x1(b2), bt + 2, C.st4);
  L.hline(x0(b2), x1(b2), bt + 4, C.st0);
  L.set(x0(b2), bt + 2, C.st3); L.set(x1(b2), bt + 2, C.st3);
  for (let i = x0(b2) + 5; i < x1(b2); i += 8) L.set(i, bt + 3, C.st1);
  if (sold) { L.hline(cx - 3, cx + 3, ct + 4, C.wd2); return; } // vendido: plaqueta vazia
  const s = String(price);
  const textW = s.length * 4 - 1 + 6;
  let tx = cx - Math.floor(textW / 2);
  L.disc(tx + 2, ct + 4, 2, C.au2);          // moedinha
  L.set(tx + 1, ct + 3, C.au4);
  L.set(tx + 3, ct + 5, C.au0);
  tx += 6;
  glyphs(L, s, tx, ct + 2, DIGIT3x5, C.au3);
}

// ── placeholders (habilidade, gema) ─────────────────────────────────────────

/** clareia/escurece uma cor (k > 0 clareia) */
export function shade(hex: string, k: number): string {
  const v = parseInt(hex.slice(1), 16);
  const f = (c: number): number => Math.max(0, Math.min(255, Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k))));
  return `#${((f((v >> 16) & 255) << 16) | (f((v >> 8) & 255) << 8) | f(v & 255)).toString(16).padStart(6, '0')}`;
}

/** pergaminho de habilidade: rolo de papel com fita na cor da tag e um selo */
export function scroll(L: Layer, cx: number, bottom: number, color: string, up = false): void {
  const top = bottom - 24;
  // papel aberto
  L.rect(cx - 7, top + 4, 15, 16, C.cream);
  L.vline(cx + 7, top + 4, top + 19, '#d8c49a');
  for (const y of [top + 7, top + 10, top + 13]) L.hline(cx - 4, cx + 4, y, '#b8a27a'); // linhas de texto
  // rolos de cima e de baixo (madeira)
  for (const y of [top + 2, top + 19]) {
    L.rect(cx - 9, y, 19, 3, C.wd2);
    L.hline(cx - 9, cx + 9, y, C.wd3);
    L.set(cx - 10, y + 1, C.wd1); L.set(cx + 10, y + 1, C.wd1);
  }
  // fita e selo na cor da tag
  L.rect(cx - 1, top + 4, 3, 16, color);
  L.vline(cx - 1, top + 4, top + 19, shade(color, 0.35));
  L.disc(cx, top + 15, 3, shade(color, -0.35));
  L.disc(cx, top + 15, 2, color);
  L.set(cx - 1, top + 14, shade(color, 0.5));
  if (up) {
    // seta verde de melhoria
    const ax = cx + 8, ay = top - 1;
    L.poly([[ax, ay], [ax + 5, ay + 5], [ax + 2, ay + 5], [ax + 2, ay + 10], [ax - 2, ay + 10], [ax - 2, ay + 5], [ax - 5, ay + 5]], '#3fae3a');
    L.vline(ax, ay + 1, ay + 9, '#8af07a');
  }
}

/** gema lapidada (placeholder) na cor do tipo */
function gemSprite(L: Layer, cx: number, bottom: number, color: string): void {
  const top = bottom - 20;
  L.poly([[cx - 8, top + 6], [cx - 4, top], [cx + 4, top], [cx + 8, top + 6], [cx, top + 18]], shade(color, -0.25));
  L.poly([[cx - 8, top + 6], [cx - 4, top], [cx, top], [cx, top + 18]], color);       // face clara
  L.poly([[cx - 4, top], [cx + 4, top], [cx + 2, top + 6], [cx - 2, top + 6]], shade(color, 0.35)); // mesa
  L.hline(cx - 7, cx + 7, top + 6, shade(color, -0.45));
  L.set(cx - 3, top + 2, shade(color, 0.8));
  L.set(cx - 5, top + 5, shade(color, 0.6));
  // base de ouro
  L.rect(cx - 4, bottom - 2, 9, 2, C.au1);
  L.hline(cx - 4, cx + 4, bottom - 2, C.au2);
}

/** poção de cura (placeholder): frasco redondo vermelho com rolha */
function potionSprite(L: Layer, cx: number, bottom: number): void {
  L.ellipse(cx, bottom - 6, 7, 6, C.po1);
  L.ellipse(cx - 1, bottom - 7, 5, 4, C.po2);
  L.disc(cx - 3, bottom - 9, 1, C.po3);
  L.set(cx - 4, bottom - 10, C.po4);
  L.hline(cx - 5, cx + 5, bottom - 1, C.po0);
  L.rect(cx - 2, bottom - 15, 5, 4, C.gl2);
  L.vline(cx - 1, bottom - 15, bottom - 12, C.gl3);
  L.rect(cx - 3, bottom - 16, 7, 1, C.gl1);
  L.rect(cx - 2, bottom - 19, 5, 3, C.wd3);
  L.hline(cx - 2, cx + 2, bottom - 19, C.wd4);
}

/** placa de madeira com texto (3x5); `arrow`: ponta de seta à direita; `lit`: destaque do hover */
export function woodSign(L: Layer, x: number, y: number, w: number, h: number, text: string, opts: { arrow?: boolean; lit?: boolean; price?: number } = {}): void {
  const body = opts.arrow ? w - 6 : w;
  plank(L, x, y, body, h);
  if (opts.arrow) {
    L.poly([[x + body, y], [x + w, y + h / 2], [x + body, y + h]], C.wd2);
    L.line(x + body, y, x + w - 1, y + Math.floor(h / 2), C.wd3);
  }
  L.hline(x, x + body - 1, y, opts.lit ? C.au3 : C.wd4);
  L.hline(x, x + body - 1, y + h - 1, C.wd0);
  // pregos
  L.set(x + 2, y + 2, C.mt2); L.set(x + 2, y + h - 3, C.mt2);
  let tx = x + 4;
  const ty = y + Math.floor((h - 5) / 2);
  const ink = opts.lit ? C.au3 : C.cream;
  tx = glyphs(L, text, tx, ty, FONT3x5, ink, C.wd0);
  if (opts.price !== undefined) {
    tx += 2;
    L.disc(tx + 2, ty + 2, 2, C.au2);
    L.set(tx + 1, ty + 1, C.au4);
    glyphs(L, String(opts.price), tx + 6, ty, DIGIT3x5, C.au3, C.wd0);
  }
}

// ── mercador ────────────────────────────────────────────────────────────────

function merchant(L: Layer, cx: number, counterY: number): void {
  // manto (ombros largos até o balcão)
  // o manto desce até o chão (atrás do balcão no lugar; aparece inteiro quando ele vem de longe)
  const feet = counterY + 40;
  L.poly([[cx - 22, feet], [cx - 20, counterY], [cx - 15, counterY - 16], [cx - 8, counterY - 22], [cx + 8, counterY - 22], [cx + 15, counterY - 16], [cx + 20, counterY], [cx + 22, feet]], C.pu2);
  L.poly([[cx - 22, feet], [cx - 20, counterY], [cx - 15, counterY - 16], [cx - 8, counterY - 22], [cx - 4, counterY - 22], [cx - 6, counterY], [cx - 8, feet]], C.pu3);
  // dobras do manto e barra escura
  L.line(cx - 4, counterY + 4, cx - 5, feet - 1, C.pu1);
  L.line(cx + 6, counterY + 4, cx + 8, feet - 1, C.pu1);
  L.hline(cx - 21, cx + 21, feet - 1, C.pu1);
  // botas aparecendo embaixo
  L.rect(cx - 9, feet, 6, 3, '#2a1a14'); L.rect(cx + 4, feet, 6, 3, '#2a1a14');
  L.line(cx - 13, counterY - 12, cx - 15, counterY - 1, C.pu1);
  L.line(cx + 12, counterY - 12, cx + 14, counterY - 1, C.pu1);
  // fecho dourado do manto
  L.rect(cx - 2, counterY - 18, 5, 3, C.au2);
  L.set(cx, counterY - 17, C.au4);
  // capuz
  L.poly([[cx - 12, counterY - 18], [cx - 11, counterY - 30], [cx - 6, counterY - 38], [cx + 1, counterY - 41], [cx + 7, counterY - 37], [cx + 12, counterY - 29], [cx + 12, counterY - 18]], C.pu2);
  L.poly([[cx - 12, counterY - 18], [cx - 11, counterY - 30], [cx - 6, counterY - 38], [cx + 1, counterY - 41], [cx - 2, counterY - 30], [cx - 5, counterY - 18]], C.pu3);
  L.line(cx - 6, counterY - 37, cx + 1, counterY - 40, C.pu4);
  // rosto na sombra
  L.ellipse(cx, counterY - 25, 7, 7, C.pu0);
  L.rect(cx - 6, counterY - 25, 13, 7, C.pu0);
  // mãos no balcão
  for (const hx of [cx - 13, cx + 9]) {
    L.rect(hx, counterY - 3, 6, 4, C.pu1);
    L.rect(hx + 1, counterY - 1, 4, 2, '#3a2a30');
    L.hline(hx + 1, hx + 4, counterY - 1, '#5a4048');
  }
}

// ── cena ────────────────────────────────────────────────────────────────────

/** Desenha a loja no contexto (pixels nativos; quem chama escala). */
/** Estado das animações da cena. */
/** áreas clicáveis do cenário (px nativos) */
export const SIGN_NEXT = { x: 270, y: 60, w: 50, h: 18 };
export const SIGN_REROLL = { x: 2, y: 60, w: 48, h: 18 };
export const MERCHANT_AREA = { x: 136, y: 40, w: 48, h: 46 };

export interface ShopAnim {
  /** placa/área sob o mouse */
  hoverSign?: 'next' | 'reroll' | 'merchant' | null;
  /** arrastando algo pra vender: o vendedor brilha esperando */
  selling?: boolean;
  /** instante (t) da última venda: os olhos brilham forte um pouco */
  soldAt?: number;
  /** preço da troca de ofertas (placa TROCAR); 0 = grátis */
  rerollPrice?: number;
  /** entrada do vendedor: 0 = no escuro, longe e pequeno; 1 = no lugar, tom normal */
  walk?: number;
  /** pedestal sob o mouse (-1 = nenhum) */
  hover?: number;
}

/** Pedestal (índice) sob um ponto da cena (px nativos), ou -1. */
export function pedestalAt(x: number, y: number): number {
  const top = PED_TOP - 28, bottom = PED_TOP + 18;
  if (y < top || y > bottom) return -1;
  return PED_XS.findIndex((cx) => Math.abs(x - cx) <= 15);
}

/** posições fixas dos pedestais (cena e cliques usam as mesmas) */
export const PED_XS = [74, 117, 160, 203, 246];
const FLOOR_Y = 128;
export const PED_TOP = FLOOR_Y - 18;

const easeOut = (x: number): number => 1 - (1 - x) * (1 - x) * (1 - x);

export function drawShopScene(ctx: CanvasRenderingContext2D, t = 0, offers: (PedestalSprite | null)[] = [], anim: ShopAnim = {}): void {
  const walk = Math.max(0, Math.min(1, anim.walk ?? 1)), hover = anim.hover ?? -1;
  const prices = offers.map((o) => o?.price ?? 0);
  const W = SHOP_W, H = SHOP_H;
  const bg = new Layer(W, H), fg = new Layer(W, H), mid = new Layer(W, H), glow = new Layer(W, H), top = new Layer(W, H);
  const ph = new Layer(W, H); // placeholders dos pedestais (por cima da aura)
  const floorY = FLOOR_Y;

  // ── fundo: rocha de caverna recortada atrás da barraca ──
  for (let x = 0; x < W; x++) {
    const edge = 22 + Math.round(10 * Math.sin(x * 0.07) + 6 * Math.sin(x * 0.19 + 1) + 4 * hash(x, 3));
    const side = Math.max(0, Math.abs(x - W / 2) - 120); // desce nas pontas
    const top = Math.min(floorY, edge + side * 0.9);
    for (let y = Math.round(top); y < floorY; y++) {
      const n = hash(x >> 1, y >> 1); // grão de 2px: menos chiado
      const d = y - top;
      // rocha em faixas suaves (luz na borda de cima), quase sem grão
      bg.set(x, y, d < 2 ? C.bg3 : d < 7 && n > 0.45 ? C.bg3 : d > 55 ? C.bg1 : n < 0.03 ? C.bg1 : C.bg2);
    }
  }
  // blocos de pedra no fundo (parede)
  for (let y = 46; y < floorY; y += 9) {
    for (let x = ((y / 9) % 2) * 8; x < W; x += 16) {
      if (bg.get(x, y)) { bg.hline(x, x + 14, y, C.bg1); bg.vline(x, y, y + 8, C.bg1); }
    }
  }

  // ── chão de pedra ──
  for (let y = floorY; y < H - 2; y++) for (let x = 6; x < W - 6; x++) {
    const row = Math.floor((y - floorY) / 7);
    const off = row % 2 ? 9 : 0;
    const bx = (x + off) % 18, by = (y - floorY) % 7;
    let c = by === 0 ? C.st3 : bx === 0 ? C.st0 : by === 6 ? C.st0 : row === 0 ? C.st2 : C.st1;
    if (by > 0 && by < 6 && bx > 0 && hash(x, y) > 0.9) c = row === 0 ? C.st3 : C.st2;
    if (y === floorY) c = C.st4;
    fg.set(x, y, c);
  }
  // rachaduras
  for (const [x, y] of [[60, floorY + 3], [150, floorY + 10], [233, floorY + 4], [280, floorY + 12]]) fg.line(x, y, x + 3, y + 3, C.st0);
  // musgo nas juntas
  for (let x = 8; x < W - 8; x += 1) if (hash(x, 7) > 0.92) { fg.set(x, floorY, C.gr1); fg.set(x, floorY - 1, C.gr2); }

  // ── parede de tábuas escuras atrás do balcão (dentro da barraca) ──
  for (let x = 58; x < 262; x += 7) {
    for (let y = 41; y < 90; y++) {
      const i = x, w = Math.min(7, 262 - x);
      for (let k = 0; k < w; k++) {
        const n = hash(i + k, y);
        // tábuas bem escuras: o vendedor surge desse escuro
        mid.set(i + k, y, k === 0 ? '#120a07' : k === w - 1 ? '#22150f' : n < 0.04 ? '#120a07' : '#1a110d');
      }
    }
  }
  for (const y of [48, 72]) mid.hline(58, 261, y, '#120a07'); // travessas

  // ── prateleiras do fundo com frascos, barrilzinho e baú ──
  for (const sx of [92, 194]) {
    plank(mid, sx, 62, 36, 3);
    plank(mid, sx + 2, 65, 2, 20, true);
    plank(mid, sx + 32, 65, 2, 20, true);
  }
  bottle(mid, 96, 62, 9, C.gl1, C.gl2);
  bottle(mid, 103, 62, 7, '#2f5a46', '#4e8a6a');
  bottle(mid, 110, 62, 10, C.gl0, C.gl1);
  crate(mid, 116, 52, 10);
  barrel(mid, 197, 51, 10, 11);
  bottle(mid, 210, 62, 8, '#5a2a46', '#8a4a6a');
  bottle(mid, 217, 62, 11, C.gl1, C.gl2);
  // baú pequeno na prateleira de baixo
  mid.rect(96, 76, 12, 8, C.wd2); mid.rect(96, 76, 12, 3, C.wd3); mid.hline(96, 107, 79, C.au1); mid.set(101, 80, C.au3);
  bottle(mid, 216, 84, 7, C.po1, C.po2);
  bottle(mid, 208, 84, 9, C.gl1, C.gl2);
  mid.outline();

  // ── barraca: postes, viga, vigas cruzadas ──
  const fr = new Layer(W, H);
  // barraca mais larga (pedestais espaçados cabem entre os postes)
  plank(fr, 50, 40, 8, floorY - 40, true);
  plank(fr, 262, 40, 8, floorY - 40, true);
  plank(fr, 38, 34, 244, 7);
  beam(fr, 32, 24, 66, 48);
  beam(fr, 66, 24, 36, 52);
  beam(fr, 254, 24, 286, 52);
  beam(fr, 288, 24, 256, 48);
  // amarras de corda nos cruzamentos
  for (const [x, y] of [[51, 36], [271, 36]]) { fr.rect(x - 2, y - 2, 5, 5, '#a88a5a'); fr.hline(x - 2, x + 2, y, '#7a6040'); }
  // estandartes
  banner(fr, 62, 44, 14, 38);
  banner(fr, 244, 44, 14, 38);
  // panos vermelhos (guirlandas) dos postes até a placa
  swag(fr, 56, 40, 132, 38, 17);
  swag(fr, 188, 38, 264, 40, 17);
  // placa LOJA
  const sx = 126, sy = 22, sw = 68, sh = 22;
  fr.rect(sx, sy, sw, sh, C.wd1);
  plank(fr, sx + 2, sy + 2, sw - 4, sh - 4);
  fr.rect(sx + 5, sy + 4, sw - 10, sh - 8, C.wd0);
  fr.rect(sx + 6, sy + 5, sw - 12, sh - 10, '#2a180f');
  for (const [px, py] of [[sx + 3, sy + 3], [sx + sw - 4, sy + 3], [sx + 3, sy + sh - 4], [sx + sw - 4, sy + sh - 4]]) { fr.set(px, py, C.mt2); }
  // moeda + LOJA centralizados juntos na placa (moeda 9 + espaço 3 + texto 23 = 35 px)
  const gx = sx + Math.floor((sw - 35) / 2), mx = gx + 4;
  fr.disc(mx, sy + 11, 4, C.au1);
  fr.disc(mx, sy + 11, 3, C.au2);
  fr.set(mx - 1, sy + 9, C.au4); fr.vline(mx, sy + 9, sy + 13, C.au0);
  glyphs(fr, 'LOJA', gx + 12, sy + 8, GLYPH5x7, C.cream, C.wd0);
  // correntes da placa até a viga
  fr.vline(sx + 8, 30, sy - 1, C.mt1); fr.vline(sx + sw - 9, 30, sy - 1, C.mt1);
  // lampiões
  lantern(fr, 98, 41);
  lantern(fr, 222, 41);

  // ── mercador e balcão ──
  const counterY = 84;
  // vendedor: camada própria; na entrada vem do escuro (pequeno, escuro, passos)
  const mer = new Layer(W, H);
  merchant(mer, 160, counterY);
  mer.outline();
  const e = easeOut(walk);
  const scale = 0.42 + 0.58 * e;
  // âncora nos pés (fundo da bota): de longe os pés ficam na altura do balcão (mais alto =
  // mais longe) e o corpo inteiro aparece; chegando, desce pra trás do balcão
  const ax = 160, ay0 = counterY + 43;
  const ay = ay0 - Math.round((1 - e) * 43)
    - Math.round(Math.abs(Math.sin(walk * Math.PI * 7)) * 2 * (1 - e)); // passos
  const dark = (1 - e) * 0.9;
  const darken = (hex: string): string => (dark <= 0.01 ? hex : mixHex(hex, '#07040a', dark));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.round(ax + (x - ax) / scale), sy = Math.round(ay0 + (y - ay) / scale);
    const c = mer.get(sx, sy);
    if (c) mid.set(x, y, darken(c));
  }
  // onde os olhos caem depois da escala (brilham mesmo no escuro)
  const eyeAt = (ex: number, ey: number): [number, number] => [Math.round(ax + (ex - ax) * scale), Math.round(ay + (ey - ay0) * scale)];
  plank(fr, 92, counterY, 136, 4);                       // tampo
  fr.hline(92, 227, counterY, C.wd4);
  for (let x = 94; x < 226; x += 9) plank(fr, x, counterY + 4, 9, floorY - counterY - 4, true); // frente
  fr.hline(92, 227, floorY - 1, C.wd0);

  // ── laterais: cristais, barris, caixotes ──
  crystals(fr, 22, floorY, false);
  crystals(fr, 298, floorY, true);
  barrel(fr, 33, floorY - 20, 15, 20);
  crate(fr, 24, floorY - 12, 12);
  barrel(fr, 272, floorY - 20, 15, 20);
  crate(fr, 284, floorY - 12, 12);

  // ── pedestais e itens ──
  const xs = PED_XS;
  const pedTop = PED_TOP;
  xs.forEach((x, i) => {
    const o = offers[i];
    pedestal(fr, x, pedTop, o ? prices[i] : 0, !o);
    if (i === hover && o) {
      // destaque: borda dourada na laje de cima
      fr.hline(x - 14, x + 13, pedTop, C.au3);
      fr.hline(x - 15, x + 14, pedTop + 1, C.au2);
    }
    if (o?.kind === 'scroll') scroll(ph, x, pedTop, o.color, o.up);
    else if (o?.kind === 'gem') gemSprite(ph, x, pedTop, o.color);
    else if (o?.kind === 'potion') potionSprite(ph, x, pedTop);
  });

  // placas do cenário: PROSSEGUIR (sair, presa no poste direito) e TROCAR (poste esquerdo)
  fr.rect(262, SIGN_NEXT.y + 4, 9, 3, C.wd1);                       // suporte
  woodSign(fr, SIGN_NEXT.x, SIGN_NEXT.y + 1, SIGN_NEXT.w - 1, 14, 'PROSSEGUIR', { arrow: true, lit: anim.hoverSign === 'next' });
  fr.rect(48, SIGN_REROLL.y + 4, 4, 3, C.wd1);
  woodSign(fr, SIGN_REROLL.x, SIGN_REROLL.y + 1, SIGN_REROLL.w - 1, 14, 'TROCAR', { lit: anim.hoverSign === 'reroll', price: anim.rerollPrice ?? 2 });
  fr.outline();
  fr.over(fg);
  ph.outline();

  // ── brilhos (por cima, sem contorno) ──
  const flick = 0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 3.7);
  const light: (string | undefined)[] = new Array(W * H);
  const halo = (cx: number, cy: number, r: number, c: string, a: number, dark = c, tint: string = C.lt1): void => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y) / r;
      if (d > 1) continue;
      // pontilhado ordenado (pixel art: sem degradê suave)
      const dither = ((x + y) & 1) === 0 ? 0.5 : 0;
      if ((1 - d) * a + dither * (1 - d) > 0.45) {
        glow.set(cx + x, cy + y, d < 0.45 ? c : dark);
        const X = cx + x, Y = cy + y;
        if (X >= 0 && Y >= 0 && X < W && Y < H) light[Y * W + X] = tint;
      }
    }
  };
  halo(98, 54, Math.round(16 * flick), '#7a4a26', 1, '#4a2e22');
  halo(222, 54, Math.round(16 * flick), '#7a4a26', 1, '#4a2e22');
  halo(22, floorY - 14, 16, '#4a2a6e', 1, '#33204a', C.cr3);
  halo(298, floorY - 14, 16, '#4a2a6e', 1, '#33204a', C.cr3);
  // aura luminosa atrás de cada oferta: cor da raridade (itens e amuletos) ou da
  // fita/gema (placeholders); pulsa devagar; épico e lendário: maior e com faíscas
  const auraA = new Float32Array(W * H), auraC: (string | undefined)[] = new Array(W * H);
  xs.forEach((x, i) => {
    const o = offers[i];
    if (!o) return;
    const col = o.kind === 'item' ? RARITY_AURA[o.rarity ?? 'common'] : o.kind === 'potion' ? C.po2 : o.color;
    const big = o.kind === 'item' && (o.rarity === 'epic' || o.rarity === 'legendary');
    const R = big ? 22 : 19, cy = pedTop - 12;
    const pulse = 0.8 + 0.2 * Math.sin(t * 2.2 + i);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy * 1.15) / R;
      if (d > 1) continue;
      // anel externo pontilhado (pixel art: sem degradê liso)
      if (d > 0.7 && ((dx + dy) & 1)) continue;
      const X = x + dx, Y = cy + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H || Y > pedTop) continue; // só acima do tampo
      const a = Math.min(0.85, Math.pow(1 - d, 0.55) * 0.95 * pulse);
      const k = Y * W + X;
      if (a > auraA[k]) { auraA[k] = a; auraC[k] = col; }
    }
    if (big) {
      for (let k = 0; k < 3; k++) {
        const ph2 = (t * 0.7 + k / 3 + i * 0.21) % 1;
        top.set(x - 9 + ((k * 9 + i * 5) % 19), cy + 6 - Math.round(ph2 * 18), ph2 < 0.6 ? col : shade(col, 0.6));
      }
    }
  });
  // vendedor esperando a venda (arrastando algo): aura dourada atrás dele
  if (anim.selling || anim.hoverSign === 'merchant') {
    const R = 26, cx0 = 160, cy0 = counterY - 22, pulse = 0.75 + 0.25 * Math.sin(t * 5);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy) / R;
      if (d > 1 || (d > 0.7 && ((dx + dy) & 1))) continue;
      const X = cx0 + dx, Y = cy0 + dy;
      if (X < 0 || Y < 0 || X >= W || Y > counterY) continue;
      const k = Y * W + X, a = Math.min(0.7, Math.pow(1 - d, 0.6) * 0.8 * pulse);
      if (a > auraA[k]) { auraA[k] = a; auraC[k] = C.au2; }
    }
  }
  // luz suave atrás de cada oferta (a cor da gema/fita; itens: dourado)
  xs.forEach((x, i) => {
    const o = offers[i];
    if (!o) return;
    const col = o.kind === 'item' ? C.au1 : o.kind === 'potion' ? C.po2 : o.color;
    halo(x, pedTop - 12, 12, shade(col, -0.65), 1, shade(col, -0.78), shade(col, 0.3));
  });
  // olhos do vendedor: brilho pulsando e piscadas (duas rápidas de vez em quando)
  const cyc = t % 4.2;
  const blink = (cyc > 3.6 && cyc < 3.72) || (cyc > 3.86 && cyc < 3.98);
  if (!blink) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    const sz = Math.max(1, Math.round(2 * scale));
    for (const ex of [156, 163]) {
      const [x0, y0] = eyeAt(ex, counterY - 27);
      top.rect(x0, y0, sz, sz, pulse > 0.5 ? C.au3 : C.au2);
      top.set(x0, y0, C.au4);
      // brilho em volta dos olhos (mais forte quanto mais escuro o vendedor)
      if (pulse > 0.7 || dark > 0.3) { top.set(x0 - 1, y0, C.au0); top.set(x0 + sz, y0 + sz - 1, C.au0); }
      // esperando algo pra comprar (arrastando) ou acabou de comprar: olhos acesos
      if (anim.selling || anim.hoverSign === 'merchant' || (anim.soldAt !== undefined && t - anim.soldAt < 0.8)) {
        top.rect(x0 - 1, y0 - 1, sz + 2, sz + 2, C.au2);
        top.rect(x0, y0, sz, sz, C.au4);
      }
    }
  }
  // fogo das lamparinas cintilando dentro do vidro
  for (const lx of [98, 222]) {
    // vidro da lamparina (lantern(fr, x, 41)): linhas 50..57, colunas x-3..x+3
    for (let y = 50; y <= 57; y++) for (let k = -3; k <= 3; k++) top.set(lx + k, y, Math.abs(k) === 3 || y === 50 ? '#6a2e10' : '#9a4a16');
    const f = Math.floor(t * 11 + lx);
    for (let row = 0; row < 7; row++) {
      const y = 57 - row;
      const w = Math.max(0, 3 - Math.floor(row / 2) + (hash(f, row) > 0.6 ? 1 : 0) - (hash(f + 7, row) > 0.8 ? 1 : 0));
      const sway = row > 3 ? Math.round((hash(f, 99) - 0.5) * 2) : 0;
      for (let k = -w; k <= w; k++) {
        const c = Math.abs(k) === w ? C.lt0 : Math.abs(k) >= w - 1 ? C.lt1 : row < 3 ? C.lt3 : C.lt2;
        if (Math.abs(k) <= 2) top.set(lx + k + sway, y, c);
      }
    }
  }
  // faíscas subindo da poção e do livro
  xs.forEach((x, i) => {
    const o = offers[i];
    if (!o) return;
    const col = o.kind === 'item' ? C.au3 : shade(o.kind === 'potion' ? C.po2 : o.color, 0.4);
    for (let k = 0; k < 2; k++) {
      const ph = (t * 0.5 + k * 0.5 + i * 0.13) % 1;
      if (ph < 0.85) top.set(x - 6 + ((k * 7 + i * 3) % 13), pedTop - 26 - Math.round(ph * 10), col);
    }
  });

  // ── compõe e pinta ──
  const img = ctx.createImageData(W, H);
  const put = (i: number, hex: string, alpha = 255): void => {
    const v = parseInt(hex.slice(1), 16);
    img.data[i * 4] = (v >> 16) & 255; img.data[i * 4 + 1] = (v >> 8) & 255; img.data[i * 4 + 2] = v & 255; img.data[i * 4 + 3] = alpha;
  };
  // ordem: fundo < prateleiras < luz (só onde não há objeto) < objetos < olhos/faíscas
  const mix = (a: string, b: string, k: number): string => {
    const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
    const ch = (sh: number): number => Math.round(((A >> sh) & 255) * (1 - k) + ((B >> sh) & 255) * k);
    return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
  };
  for (let i = 0; i < W * H; i++) {
    const solid = fg.px[i] ?? mid.px[i];
    let c = top.px[i] ?? solid ?? glow.px[i] ?? bg.px[i];
    // luz sobre objeto: esquenta/clareia o objeto (o contorno fica escuro)
    if (!top.px[i] && solid && glow.px[i] && solid !== OL) c = mix(solid, light[i] ?? C.lt1, 0.36);
    if (!top.px[i]) {
      // aura: mistura a cor da raridade por cima do que está atrás (balcão, parede)
      if (auraA[i] > 0.02 && c) c = mix(c, auraC[i]!, Math.min(0.85, auraA[i]));
      if (ph.px[i]) c = ph.px[i]!;
    }
    if (c) put(i, c);
  }
  ctx.putImageData(img, 0, 0);
  // sprites de item do jogo (equipamento e amuleto), 32x32 em pixel 1:1, com contorno
  xs.forEach((x, i) => {
    const o = offers[i];
    // sprites do jogo um pouco menores que o original (24 px em vez de 32)
    if (o?.kind === 'item') drawItem(ctx, o, x, pedTop - 11 - (i === hover ? Math.round(1 + Math.sin(t * 6)) : 0), 24, { outline: i === hover ? C.au3 : OL });
  });
}

/** Imagem (data URL) de um placeholder da loja (pergaminho, gema, poção) pro voo da compra. */
export function placeholderUrl(o: PedestalSprite): string {
  const L = new Layer(32, 32);
  if (o.kind === 'scroll') scroll(L, 16, 30, o.color, o.up);
  else if (o.kind === 'gem') gemSprite(L, 16, 28, o.color);
  else if (o.kind === 'potion') potionSprite(L, 16, 28);
  L.outline();
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 32;
  const ctx = cv.getContext('2d')!;
  L.px.forEach((c, i) => {
    if (!c) return;
    ctx.fillStyle = c;
    ctx.fillRect(i % 32, Math.floor(i / 32), 1, 1);
  });
  return cv.toDataURL();
}
