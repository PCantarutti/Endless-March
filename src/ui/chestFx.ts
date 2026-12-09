// ─────────────────────────────────────────────────────────────────────────────
// Sistemas compartilhados das animações de baú: timeline, partículas, efeitos
// de tela (shake/flash/overlay escuro), helpers de desenho (glow, raios, feixes,
// contorno/silhueta do item) e o sprite do baú em 3 tiers.
// Tudo em pixels LÓGICOS do canvas de pixel art (imageSmoothing desligado).
// ─────────────────────────────────────────────────────────────────────────────

import { CHEST_FX, type ChestTier } from '../config/chests';
import { itemArtUrl } from './pixelIcons';

type Ctx = CanvasRenderingContext2D;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const easeOutCubic = (p: number): number => 1 - (1 - p) ** 3;
export const easeOutBack = (p: number): number => {
  const k = 1.70158;
  return 1 + (k + 1) * (p - 1) ** 3 + k * (p - 1) ** 2;
};
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

// ── timeline ────────────────────────────────────────────────────────────────

/** Tempo da animação + eventos que disparam UMA vez ao cruzar o timestamp. */
export class Timeline {
  t = 0;
  private fired = new Set<string | number>();
  /** key: para dois eventos no mesmo instante (default = o próprio tempo) */
  at(time: number, fn: () => void, key: string | number = time): void {
    if (this.t >= time && !this.fired.has(key)) {
      this.fired.add(key);
      fn();
    }
  }
}

// ── partículas ──────────────────────────────────────────────────────────────

type PKind = 'spark' | 'dust' | 'coin' | 'confetti';
interface Particle {
  kind: PKind;
  x: number; y: number; vx: number; vy: number;
  g: number; life: number; age: number;
  color: string; size: number;
  /** moeda: chão onde quica */
  floor?: number;
  /** confete: fase do balanço */
  phase?: number;
}

export class Particles {
  list: Particle[] = [];

  /** Faíscas em todas as direções, com viés pra cima. */
  spark(x: number, y: number, n: number, colors: readonly string[], speed: number, grav: number, life: number, size = 1): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * rnd(0.3, 1);
      this.list.push({
        kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.4,
        g: grav, life: life * rnd(0.5, 1), age: 0, color: colors[i % colors.length], size,
      });
    }
  }

  /** Poeira do impacto no chão (espalha na largura do baú). */
  dust(x: number, y: number, n = 8, width = 32): void {
    for (let i = 0; i < n; i++) {
      this.list.push({
        kind: 'dust', x: x + rnd(-0.5, 0.5) * width, y: y - 1, vx: rnd(-30, 30), vy: -Math.random() * 25,
        g: 30, life: 0.5, age: 0, color: '#5a5078', size: Math.random() < 0.4 ? 2 : 1,
      });
    }
  }

  /** Moeda 2x2 que quica no chão `floor` e gira (largura alterna). */
  coin(x: number, y: number, floor: number, big = false): void {
    const a = -Math.PI / 2 + rnd(-0.5, 0.5) * (big ? 2.2 : 1.2);
    const v = (big ? 170 : 95) * rnd(0.5, 1);
    this.list.push({
      kind: 'coin', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      g: 320, life: 1.6, age: 0, color: '#ffc030', size: 2, floor,
    });
  }

  /** Confete: cai do topo (ou sobe de baixo) balançando no eixo x. */
  confetti(w: number, h: number, fromBottom = false): void {
    const color = CHEST_FX.confetti[(Math.random() * CHEST_FX.confetti.length) | 0];
    this.list.push(fromBottom
      ? { kind: 'confetti', x: Math.random() * w, y: h + 5, vx: rnd(-30, 30), vy: -rnd(140, 230), g: 110, life: 3, age: 0, color, size: 2, phase: Math.random() * 6 }
      : { kind: 'confetti', x: Math.random() * w, y: -rnd(5, 55), vx: rnd(-15, 15), vy: rnd(20, 60), g: 25, life: 3.2, age: 0, color, size: Math.random() < 0.5 ? 2 : 1, phase: Math.random() * 6 });
  }

  /** Um ponto de brilho solto, sem gravidade (rastro, pista dourada). */
  glint(x: number, y: number, color: string, vy = -12, life = 0.5): void {
    this.list.push({ kind: 'spark', x, y, vx: 0, vy, g: 0, life, age: 0, color, size: 1 });
  }

  update(dt: number): void {
    for (const p of this.list) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') p.x += Math.sin(p.age * 6 + (p.phase ?? 0)) * 14 * dt;
      if (p.kind === 'coin' && p.floor !== undefined && p.y > p.floor && p.vy > 0) {
        p.y = p.floor;
        p.vy *= -0.45;
        p.vx *= 0.7;
      }
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }

  draw(ctx: Ctx): void {
    for (const p of this.list) {
      // pisca no último quarto da vida
      if (p.age > p.life * 0.75 && Math.floor(p.age * 30) % 2) continue;
      const x = Math.round(p.x), y = Math.round(p.y);
      if (p.kind === 'coin') {
        const w = Math.abs(Math.sin(p.age * 14)) > 0.4 ? 2 : 1;
        ctx.fillStyle = p.color; ctx.fillRect(x, y, w, 2);
        ctx.fillStyle = '#fff6c0'; ctx.fillRect(x, y, 1, 1);
      } else {
        ctx.fillStyle = p.color; ctx.fillRect(x, y, p.size, p.size);
      }
    }
  }
}

// ── efeitos de tela ─────────────────────────────────────────────────────────

export class ScreenFx {
  shake = 0;
  flashA = 0;
  flashColor = '#ffffff';
  dim = 0;
  dimTarget = 0;
  /** acessibilidade: multiplica todo flash (settings.flashIntensity) */
  flashScale = 1;

  kick(amount: number): void { this.shake = Math.max(this.shake, amount); }
  flash(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashA = Math.max(this.flashA, alpha * this.flashScale);
  }

  update(dt: number): void {
    this.shake *= Math.pow(CHEST_FX.shakeDecay, dt);
    if (this.shake < 0.2) this.shake = 0;
    this.flashA = Math.max(0, this.flashA - CHEST_FX.flashDecay * dt);
    const step = CHEST_FX.dimSpeed * dt;
    this.dim += Math.max(-step, Math.min(step, this.dimTarget - this.dim));
  }

  /** Deslocamento do shake neste frame (px lógicos inteiros). */
  offset(): [number, number] {
    if (!this.shake) return [0, 0];
    return [Math.round(rnd(-1, 1) * this.shake), Math.round(rnd(-1, 1) * this.shake)];
  }

  get busy(): boolean { return this.shake > 0 || this.flashA > 0 || this.dim !== this.dimTarget || this.dim > 0; }
}

// ── helpers de desenho ──────────────────────────────────────────────────────

/** Glow radial (cor em #rrggbb). */
export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, `${color}00`);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

/** n raios (triângulos) girando a partir de (x,y); angle = rotação atual. */
export function rays(ctx: Ctx, x: number, y: number, n: number, len: number, angle: number, color: string, alpha: number, spread = 0.12): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = angle + (i * Math.PI * 2) / n;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a - spread) * len, y + Math.sin(a - spread) * len);
    ctx.lineTo(x + Math.cos(a + spread) * len, y + Math.sin(a + spread) * len);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Leque de 5 feixes de luz saindo da boca do baú pra cima. */
export function beams(ctx: Ctx, x: number, y: number, color: string, alpha: number, t: number, len: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.32 + Math.sin(t * 2 + i) * 0.06;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x + Math.cos(a + 0.07) * len, y + Math.sin(a + 0.07) * len);
    ctx.lineTo(x + Math.cos(a - 0.07) * len, y + Math.sin(a - 0.07) * len);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ── ícone do item (sprite real, contorno e silhueta) ────────────────────────

const imgs = new Map<string, HTMLImageElement>();
const tints = new Map<string, HTMLCanvasElement>();

function itemImg(item: { base: string; set: string }): HTMLImageElement {
  const url = itemArtUrl(item);
  let img = imgs.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    imgs.set(url, img);
  }
  return img;
}

/** Pré-carrega o sprite (chame ao sortear, antes de animar). */
export function preloadItem(item: { base: string; set: string }): void { itemImg(item); }

/** Mesmo sprite numa cor chapada (contorno e silhueta). */
function tinted(img: HTMLImageElement, color: string): HTMLCanvasElement {
  const key = `${img.src}|${color}`;
  let cv = tints.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const c = cv.getContext('2d')!;
    c.drawImage(img, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, cv.width, cv.height);
    tints.set(key, cv);
  }
  return cv;
}

/**
 * Desenha o item centrado em (x,y) com `size` px lógicos.
 * outline: contorno de 1px (× escala) na cor; silhouette: preenchimento preto.
 */
export function drawItem(
  ctx: Ctx, item: { base: string; set: string }, x: number, y: number, size: number,
  opts: { outline?: string; silhouette?: boolean } = {},
): void {
  const img = itemImg(item);
  if (!img.complete || !img.naturalWidth) return;
  const px = Math.round(x - size / 2), py = Math.round(y - size / 2);
  const step = Math.max(1, Math.round(size / 32)); // 1px do sprite de 32
  if (opts.outline) {
    const o = tinted(img, opts.outline);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(o, px + dx * step, py + dy * step, size, size);
  }
  ctx.drawImage(opts.silhouette ? tinted(img, '#0a0a14') : img, px, py, size, size);
}

// ── sprite do baú (32x32, origem no centro da base) ─────────────────────────

const OUT = '#120a06';
const chestCache = new Map<string, HTMLCanvasElement>();

function chestSprite(tier: ChestTier, open: boolean, lid: boolean): HTMLCanvasElement {
  const key = `${tier}|${open}|${lid}`;
  let cv = chestCache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d')!;
  const P = CHEST_FX.tiers[tier];
  const r = (x: number, y: number, w: number, h: number, col: string): void => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  if (open && lid) {
    // tampa aberta, em pé atrás do corpo
    r(0, 1, 32, 16, OUT); r(1, 2, 30, 14, P.d); r(4, 2, 3, 14, P.m); r(25, 2, 3, 14, P.m);
  }
  // corpo
  r(0, 17, 32, 15, OUT); r(1, 18, 30, 13, P.b); r(1, 27, 30, 3, P.d); r(4, 18, 3, 13, P.m); r(25, 18, 3, 13, P.m);
  if (!open) {
    // tampa fechada + fechadura
    r(0, 6, 32, 12, OUT); r(1, 7, 30, 10, P.l); r(3, 7, 26, 1, P.m); r(1, 15, 30, 2, P.d);
    r(4, 7, 3, 10, P.m); r(25, 7, 3, 10, P.m);
    r(14, 15, 4, 6, P.k); r(15, 17, 2, 2, OUT);
  } else {
    r(1, 16, 30, 3, P.i); // boca escura
  }
  chestCache.set(key, cv);
  return cv;
}

/** Baú FECHADO girado, centrado no corpo físico (cx,cy) — pilha com física. */
export function drawChestBody(ctx: Ctx, cx: number, cy: number, angle: number, tier: ChestTier): void {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.rotate(angle);
  ctx.drawImage(chestSprite(tier, false, true), -16, -19); // linhas 6..31 do sprite: centro na 19
  ctx.restore();
}

/**
 * Baú com base em (x,y). glow 0..1 acende a fresta (fechado) ou a boca
 * (aberto) na cor `glowColor`. sx/sy: squash/stretch a partir da base.
 */
export function drawChest(
  ctx: Ctx, x: number, y: number, tier: ChestTier, open: boolean,
  glowAmt = 0, glowColor = '#ffffff', sx = 1, sy = 1, lid = true,
): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(sx, sy);
  ctx.drawImage(chestSprite(tier, open, lid), -16, -32);
  if (glowAmt > 0) {
    const a = Math.min(1, glowAmt);
    ctx.fillStyle = glowColor;
    if (!open) {
      ctx.globalAlpha = a; ctx.fillRect(-15, -15, 30, 1);
      ctx.globalAlpha = a * 0.45; ctx.fillRect(-17, -16, 34, 3);
    } else {
      ctx.globalAlpha = a; ctx.fillRect(-14, -16, 28, 2);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
