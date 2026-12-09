// ─────────────────────────────────────────────────────────────────────────────
// Abertura em massa: LEVA (até 8 baús lado a lado, abrindo como dominó) e
// ESTEIRA (9 a 40 baús passando por uma luz no centro, itens voando pra uma
// grade e resumo no fim). Cada baú tem o SEU item, já sorteado e aplicado
// pelo core antes da animação começar.
// ─────────────────────────────────────────────────────────────────────────────

import type { ChestItemInfo, ChestKind, ItemInstance } from '../core/types';
import { itemName } from '../core/items';
import { CHEST_RARITY, CHEST_TIMING, type ChestTier } from '../config/chests';
import {
  Timeline, clamp01, drawChest, drawItem, easeOutBack, easeOutCubic, glow, rays,
} from './chestFx';
import { arp, noise, tick, tone } from './audio';
import { deltaText } from './chestText';
import { IS, badge, rCol, rIdx, type ChestAnim, type Shown, type Stage } from './chestAnims';

/** Um baú já aberto pelo core: o tipo dele e o item que saiu. */
export interface Opened { kind: ChestKind; item: ItemInstance; info: ChestItemInfo }

const M = CHEST_TIMING.mass;
const BLUE = CHEST_RARITY[2].color;
const tierOf = (k: ChestKind): ChestTier => k;

// ── LEVA ────────────────────────────────────────────────────────────────────

const TV = CHEST_TIMING.leva;

interface LevaChest extends Opened {
  dx: number;
  drop: number;
  /** início da tremida (só raro) */
  sh: number | null;
  pop: number;
  big: boolean;
}

export class LevaAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end: number;
  autoClose = TV.autoClose;
  dim = 0;
  pausesIdle: boolean;
  items: ItemInstance[];
  info: ChestItemInfo[];
  shown: Shown[] = [];
  halfW: number;
  private ch: LevaChest[];
  private sumT: number;
  private combo = 0;
  private comboT = 0;
  private best = 0;
  private hasRare: boolean;

  constructor(list: Opened[]) {
    const n = list.length;
    this.items = list.map((o) => o.item);
    this.info = list.map((o) => o.info);
    this.hasRare = list.some((o) => o.kind !== 'common');
    this.pausesIdle = this.hasRare;
    this.halfW = ((n - 1) / 2) * TV.spacing + 40;
    let T = n * TV.dropGap + TV.openDelay;
    this.ch = list.map((o, i) => {
      const q: LevaChest = { ...o, dx: (i - (n - 1) / 2) * TV.spacing, drop: i * TV.dropGap, sh: null, pop: 0, big: rIdx(o.item) >= 3 };
      if (o.kind !== 'common') { q.sh = T; T += TV.rareShake; }
      q.pop = T;
      T += o.kind === 'common' ? TV.commonGap : TV.rareGap;
      if (q.big) T += TV.bigPause;
      return q;
    });
    this.sumT = T + TV.sumPad;
    this.end = T + TV.endPad;
  }

  step(s: Stage): void {
    const tl = this.tl, t = tl.t;
    this.dim = this.hasRare ? Math.min(TV.dimRare, t * 0.5) : 0;
    this.ch.forEach((q, i) => {
      const x = s.cx + q.dx;
      tl.at(q.drop + TV.fall, () => {
        s.fx.kick(1);
        s.parts.dust(x, s.floor, 4);
        tone(140 + i * 15, 0.04, 'square', 0.04);
      }, `land${i}`);
      if (q.sh !== null) tl.at(q.sh, () => {
        tone(300 + i * 30, 0.06, 'square', 0.04, 80);
        const cols = [BLUE, '#ffffff'];
        if (q.big && Math.random() < 0.6) cols.push(rCol(q.item)); // pista
        s.parts.spark(x, s.floor - 15, 5, cols, 35, 80, 0.5);
      }, `sh${i}`);
      tl.at(q.pop, () => {
        this.combo++;
        this.comboT = t;
        this.best = Math.max(this.best, rIdx(q.item));
        const rc = rCol(q.item), nf = M.notes[Math.min(this.combo - 1, M.notes.length - 1)];
        tone(nf, 0.09, 'square', 0.05);
        if (q.kind !== 'common') tone(nf * 1.5, 0.09, 'square', 0.03, 0, 0.03);
        s.parts.spark(x, s.floor - 16, q.big ? 24 : 10, [rc, '#ffffff'], q.big ? 100 : 60, 150, 0.6);
        s.fx.kick(q.big ? 3.5 : 1.2);
        if (q.big) { s.fx.flash(rc, 0.4); arp([784, 988, 1175, 1568], 0.05); }
      }, `pop${i}`);
    });
    tl.at(this.sumT, () => { arp([523, 659, 784, 1047], 0.06); s.fx.flash('#ffffff', 0.3); });
  }

  draw(s: Stage): void {
    const t = this.tl.t, top = s.floor - 132;
    this.shown = [];
    this.ch.forEach((q, i) => {
      if (t < q.drop) return;
      const x = s.cx + q.dx, lt = t - q.drop, open = t >= q.pop;
      let y = s.floor, sx = 1, sy = 1, jx = 0, gl = 0;
      if (lt < TV.fall) y = s.floor - TV.drop * (1 - (lt / TV.fall) ** 2);
      else if (lt < TV.fall + 0.12) { const k = Math.sin(((lt - TV.fall) / 0.12) * Math.PI); sy = 1 - 0.2 * k; sx = 1 + 0.15 * k; }
      if (q.sh !== null && t >= q.sh && !open) { const p = (t - q.sh) / (q.pop - q.sh); jx = Math.round(Math.sin(t * 70) * (1 + p)); gl = p; }
      if (open && t - q.pop < 0.2) { sy = 1 + 0.15 * (1 - (t - q.pop) / 0.2); sx = 2 - sy; }
      const rc = rCol(q.item);
      if (gl) glow(s.c, x, s.floor - 16, 14 + gl * 8, BLUE, 0.35 * gl);
      drawChest(s.c, x + jx, y, tierOf(q.kind), open, open ? 0.7 : gl, open ? rc : BLUE, sx, sy);
      if (!open) return;
      const p = clamp01((t - q.pop) / 0.3);
      const iy = s.floor - 18 - TV.rise * easeOutBack(p) + (p >= 1 ? Math.sin(t * 4 + i) : 0);
      if (q.big) rays(s.c, x, iy, 8, 40, t * 0.8, rc, 0.18);
      glow(s.c, x, iy, 12, rc, 0.45);
      drawItem(s.c, q.item, x, iy, IS, { outline: rc });
      this.shown.push({ item: q.item, info: q.info, x, y: iy });
      if (t >= this.sumT) {
        const [, dc] = deltaText(q.info), d = Number(q.info.delta.toFixed(1));
        badge(s, q.info, x, iy - 13, t, 3);
        s.txt(d > 0 ? `+${d}` : d < 0 ? String(d) : '=', x, s.floor + 9, 3, dc);
      }
    });
    if (t < this.sumT && this.combo > 0) {
      const q = clamp01((t - this.comboT) / 0.15);
      s.txt(`x${this.combo}`, s.cx, top + 24, 6 + 3 * (1 - q), CHEST_RARITY[this.best].color);
    }
    if (t >= this.sumT) {
      const nw = this.info.filter((i) => i.novo).length, bt = this.info.filter((i) => i.melhor).length;
      s.txt('LEVA COMPLETA!', s.cx, top + 20, 6, '#ffe040');
      s.txt(`${this.ch.length} itens - ${nw} novos - ${bt} melhores`, s.cx, top + 32, 3.5, '#d8d4ea');
    }
  }
}

// ── ESTEIRA ─────────────────────────────────────────────────────────────────

const TE = CHEST_TIMING.esteira;

/** 0..1: quanto da rampa de velocidade o baú j (de n) já percorreu. */
export function beltRamp(j: number, n: number): number {
  const K = TE.rampAt;
  if (n - 1 <= K) { const p = n > 1 ? j / (n - 1) : 0; return p * p; }
  // ponto da rampa em que a velocidade é rampSpeed da máxima
  const ivMax = TE.ivStart - TE.ivDrop;
  const rK = (TE.ivStart - ivMax / TE.rampSpeed) / TE.ivDrop;
  if (j <= K) return rK * (j / K) ** 2;
  return rK + (1 - rK) * ((j - K) / (n - 1 - K));
}

interface BeltChest extends Opened {
  j: number;
  /** instante em que passa pela luz e abre */
  t: number;
  big: boolean;
  /** quando o item sai voando pra grade */
  fly: number;
  /** posição na grade ordenada do resumo */
  rank: number;
}

export class EsteiraAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end: number;
  autoClose = TE.autoClose;
  dim: number = TE.dim;
  pausesIdle = true;
  items: ItemInstance[];
  info: ChestItemInfo[];
  shown: Shown[] = [];
  halfW = 400;
  private n: number;
  private ch: BeltChest[];
  /** keyframes: [tempo, índice do baú no centro] */
  private kp: [number, number][];
  private rankOrder: BeltChest[];
  private sumT: number;
  private skip = false;
  private combo = 0;
  private comboT = 0;
  private milestoneT = -9;
  private bestR = 0;
  private best: BeltChest;
  private cnt = [0, 0, 0, 0, 0];
  private shownC = [0, 0, 0, 0, 0];
  private nw: number;
  private du: number;
  private bt: number;
  /** grade: rolagem em px (0 = linha de baixo encostada na base; max = topo/mais novos) */
  private scroll = 0;
  private scrollTarget = 0;
  /** acompanha o item mais novo até o jogador rolar pra trás */
  private follow = true;
  /** geometria da grade do último frame (pra roda do mouse e barrinha) */
  private grid = { x0: 0, x1: 0, top: 0, base: 0, max: 0 };

  constructor(list: Opened[]) {
    const n = list.length;
    this.n = n;
    this.items = list.map((o) => o.item);
    this.info = list.map((o) => o.info);
    this.kp = [[0, -TE.startOffset]];
    let T = TE.enter, prevBig = false;
    this.ch = list.map((o, j) => {
      const r = beltRamp(j, n);
      // acelera até o fim: o intervalo cai e as travas/mínimos também afrouxam
      const k = 1 - TE.relax * (n - 1 <= TE.rampAt ? (n > 1 ? j / (n - 1) : 0) : r);
      let iv = TE.ivStart - TE.ivDrop * r;
      if (o.kind !== 'common') iv = Math.max(iv, TE.rareMin * k);
      if (prevBig) iv = Math.max(iv, TE.afterBigMin * k);
      if (j > 0) T += iv;
      const big = rIdx(o.item) >= 3;
      const q: BeltChest = { ...o, j, t: T, big, fly: big ? T + TE.bigPop * k : T, rank: 0 };
      this.kp.push([T, j]);
      if (big) { T += TE.bigLock * k; this.kp.push([T, j]); } // trava a esteira
      prevBig = big;
      return q;
    });
    this.rankOrder = [...this.ch].sort((a, b) => rIdx(b.item) - rIdx(a.item) || a.j - b.j);
    this.rankOrder.forEach((q, i) => { q.rank = i; });
    for (const q of this.ch) this.cnt[rIdx(q.item)]++;
    this.best = [...this.ch].sort((a, b) => rIdx(b.item) - rIdx(a.item) || b.info.delta - a.info.delta)[0];
    this.nw = this.info.filter((i) => i.novo).length;
    this.du = this.info.reduce((n2, i) => n2 + i.po, 0);
    this.bt = this.info.filter((i) => i.melhor).length;
    this.sumT = T + TE.sumPad;
    this.end = T + TE.endPad;
  }

  /** índice (fracionário) do baú que está na luz no instante t */
  private uAt(t: number): number {
    const kp = this.kp;
    if (t <= kp[0][0]) return kp[0][1];
    for (let i = 0; i < kp.length - 1; i++) {
      const [t1, u1] = kp[i], [t2, u2] = kp[i + 1];
      if (t <= t2) return u1 + (u2 - u1) * ((t - t1) / (t2 - t1 || 1));
    }
    const [tl, ul] = kp[kp.length - 1];
    return ul + (t - tl) / TE.tailGap; // depois do último: esvazia a tela
  }

  skipToSummary(): void {
    if (this.tl.t >= this.sumT) return;
    this.skip = true;
    this.tl.t = this.sumT;
    this.speed = 1;
  }

  wheel(dy: number, x: number, y: number): boolean {
    const g = this.grid;
    if (x < g.x0 - 12 || x > g.x1 + 12 || y < g.top - 12 || y > g.base + 12) return false;
    const steps = Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 100));
    // roda pra baixo = mais antigos (embaixo); pra cima = mais novos (em cima)
    this.scrollTarget = Math.max(0, Math.min(g.max, this.scrollTarget - steps * TE.wheelStep));
    this.follow = this.scrollTarget >= g.max - 1;
    return true;
  }

  step(s: Stage, dt: number): void {
    const tl = this.tl, t = tl.t;
    this.dim = t < this.sumT ? TE.dim : TE.sumDim;
    if (this.follow) this.scrollTarget = this.grid.max;
    this.scroll += (this.scrollTarget - this.scroll) * Math.min(1, dt * 14);
    for (const q of this.ch) {
      if (q.kind !== 'common') tl.at(q.t - TE.rareShake, () => { if (!this.skip) tone(300, 0.05, 'square', 0.035, 80); }, `rs${q.j}`);
      tl.at(q.t, () => {
        this.combo++;
        this.comboT = t;
        this.bestR = Math.max(this.bestR, rIdx(q.item));
        if (this.skip) return; // pulado: conta, mas sem efeito
        const rc = rCol(q.item), nf = M.notes[(this.combo - 1) % M.notes.length], bx = s.cx, by = s.floor - 21;
        tone(nf, 0.07, 'square', 0.045);
        if (q.kind !== 'common') tone(nf * 1.5, 0.07, 'square', 0.025, 0, 0.02);
        s.parts.spark(bx, by, q.big ? 26 : 8, [rc, '#ffffff'], q.big ? 110 : 55, 150, 0.55);
        s.fx.kick(q.big ? 3.5 : 0.8);
        if (q.big) { s.fx.flash(rc, 0.4); arp([784, 988, 1175, 1568], 0.05); noise(0.15, 0.05); }
        if (this.combo % TE.comboEvery === 0) {
          this.milestoneT = t;
          s.fx.flash('#ffffff', 0.2);
          tone(nf, 0.25, 'square', 0.04); tone(nf * 1.25, 0.25, 'square', 0.035);
          tone(nf * 1.5, 0.25, 'square', 0.035); tone(nf * 2, 0.25, 'triangle', 0.03);
        }
      }, `open${q.j}`);
      tl.at(q.fly + TE.flyTime, () => { if (!this.skip) tone(2000 + rIdx(q.item) * 200, 0.012, 'triangle', 0.018); }, `land${q.j}`);
    }
    tl.at(this.sumT, () => {
      arp([523, 659, 784, 1047, 1319], 0.06); s.fx.flash('#ffffff', 0.35); s.fx.kick(2);
      this.follow = false; this.scrollTarget = 0; // resumo: os mais raros (embaixo) à vista
    });
    tl.at(this.sumT + 0.5, () => {
      const r = rIdx(this.best.item);
      tone(392 + r * 90, 0.2, 'square', 0.05);
      if (r >= 3) arp([784, 988, 1175], 0.05);
    });
  }

  /** posição na grade: linha 0 na base, as próximas crescem pra cima (+ rolagem) */
  private slot(i: number, s: Stage): { x: number; y: number } {
    const cols = Math.min(TE.gridCols, this.n);
    return {
      x: s.cx + ((i % TE.gridCols) - (cols - 1) / 2) * TE.gridCell,
      y: s.floor - TE.gridBase - Math.floor(i / TE.gridCols) * TE.gridCell + this.scroll,
    };
  }

  /** Atualiza a geometria da grade: até onde rolar com as linhas já ocupadas. */
  private layoutGrid(s: Stage, t: number): void {
    const cols = Math.min(TE.gridCols, this.n), half = TE.gridCell / 2;
    const filled = t >= this.sumT ? this.n : this.ch.filter((q) => t >= q.t).length;
    const rows = Math.ceil(filled / TE.gridCols);
    const base = s.floor - TE.gridBase, top = Math.max(TE.gridTop, s.ceiling + TE.gridTop) + half;
    this.grid = {
      x0: s.cx - (cols / 2) * TE.gridCell, x1: s.cx + (cols / 2) * TE.gridCell,
      top, base, max: Math.max(0, (rows - 1) * TE.gridCell - (base - top)),
    };
  }

  /** Barrinha de rolagem pixel art (a nativa do navegador não entra no jogo). */
  private drawScrollBar(s: Stage): void {
    const g = this.grid, half = TE.gridCell / 2;
    if (g.max <= 0) return;
    const x = Math.round(g.x1 + 4), y0 = g.top - half, h = g.base + half - y0;
    const thumb = Math.max(8, Math.round((h * h) / (h + g.max)));
    const ty = Math.round(y0 + (1 - this.scroll / g.max) * (h - thumb));
    s.c.fillStyle = '#07060e'; s.c.fillRect(x - 1, y0 - 1, 4, h + 2);
    s.c.fillStyle = '#2e2850'; s.c.fillRect(x, y0, 2, h);
    s.c.fillStyle = '#d8d4ea'; s.c.fillRect(x, ty, 2, thumb);
  }

  /** onde o item de q está no instante t (null = ainda no baú) */
  private itemPos(q: BeltChest, t: number, s: Stage): { x: number; y: number; size: number; hero?: boolean; flying?: boolean } | null {
    if (t < q.t) return null;
    const g = this.slot(q.j, s);
    if (t >= this.sumT) {
      const e = easeOutCubic(clamp01((t - this.sumT) / TE.reorder)), g2 = this.slot(q.rank, s);
      return { x: g.x + (g2.x - g.x) * e, y: g.y + (g2.y - g.y) * e, size: TE.gridItem };
    }
    if (q.big && t < q.fly) {
      const p = clamp01((t - q.t) / 0.15);
      return { x: s.cx, y: s.floor - 18 - 24 * easeOutBack(p), size: TE.gridItem * 2, hero: true };
    }
    // bezier quadrática até a grade
    const p = clamp01((t - q.fly) / TE.flyTime), sy = q.big ? s.floor - 42 : s.floor - 18, e = easeOutCubic(p);
    const cx = (s.cx + g.x) / 2, cy = Math.min(sy, g.y) - 20, u = 1 - e;
    return {
      x: u * u * s.cx + 2 * u * e * cx + e * e * g.x,
      y: u * u * sy + 2 * u * e * cy + e * e * g.y,
      size: TE.gridItem, flying: p < 1,
    };
  }

  draw(s: Stage): void {
    const c = s.c, t = this.tl.t, sum = t >= this.sumT, u = this.uAt(t), top = s.floor - 132;
    const belt = s.floor - 5; // os baús correm em cima da faixa
    // esteira: faixa de 6px com listras rolando junto
    const bo = ((Math.round(u * TE.spacing) % 8) + 8) % 8;
    c.fillStyle = '#1a1630'; c.fillRect(0, belt, s.W, 6);
    c.fillStyle = '#2e2850';
    for (let x = -8; x < s.W + 16; x += 8) c.fillRect(x - bo, belt + 2, 4, 2);
    c.fillStyle = '#0b0a16'; c.fillRect(0, belt + 6, s.W, 1);
    glow(c, s.cx, belt + 2, 12, '#ffe040', 0.35);
    c.fillStyle = '#ffe040'; c.fillRect(s.cx - 1, belt, 2, 6);

    for (const q of this.ch) {
      const x = s.cx + TE.spacing * (q.j - u);
      if (x < -24 || x > s.W + 24) continue;
      const open = t >= q.t;
      let jx = 0, sx = 1, sy = 1;
      if (q.kind !== 'common' && !open && t >= q.t - TE.rareShake) jx = Math.round(Math.sin(t * 80) * 1.5);
      if (open && t - q.t < 0.15) { sy = 1 + 0.18 * (1 - (t - q.t) / 0.15); sx = 2 - sy; }
      drawChest(c, x + jx, belt, tierOf(q.kind), open, open ? 0.5 : jx ? 0.6 : 0, open ? rCol(q.item) : BLUE, sx, sy);
    }

    this.layoutGrid(s, t);
    const g = this.grid, half = TE.gridCell / 2;
    this.shown = [];
    for (const q of sum ? this.rankOrder : this.ch) {
      const p = this.itemPos(q, t, s);
      if (!p) continue;
      const rc = rCol(q.item);
      if (p.hero) { rays(c, p.x, p.y, 8, 50, t, rc, 0.2); glow(c, p.x, p.y, 20, rc, 0.5); }
      if (p.flying) s.parts.glint(p.x, p.y, rc, 0, 0.2); // rastro
      const inGrid = !p.flying && !p.hero;
      // a grade é recortada na janela [top, base]; em voo o item passa livre
      if (inGrid && (p.y < g.top - half || p.y > g.base + half)) continue;
      drawItem(c, q.item, p.x, p.y, p.size, { outline: rc });
      if (inGrid) this.shown.push({ item: q.item, info: q.info, x: p.x, y: p.y });
    }
    this.drawScrollBar(s);

    if (!sum && this.combo > 0) {
      const q = clamp01((t - this.comboT) / 0.12), m = t - this.milestoneT < 0.3;
      const lx = s.cx - 116;
      s.txt('COMBO', lx, top + 80, 3, '#9a93b8');
      s.txt(`x${this.combo}`, lx, top + 93, (m ? 10 : 6) + 2 * (1 - q), m ? '#ffffff' : CHEST_RARITY[this.bestR].color);
    }
    if (sum) this.drawSummary(s, t, top);
  }

  private drawSummary(s: Stage, t: number, top: number): void {
    const q = t - this.sumT, L = s.cx - 150, R = s.cx + 150;
    // contagem por raridade, subindo item a item
    let li = 0;
    for (let r = 4; r >= 0; r--) {
      if (!this.cnt[r]) continue;
      const st = this.sumT + 0.3 + li * 0.25;
      if (t >= st) {
        const n = Math.min(this.cnt[r], Math.floor((t - st) / TE.countStep) + 1);
        if (n !== this.shownC[r]) { this.shownC[r] = n; tick(700 + r * 150); }
        s.txt(`${CHEST_RARITY[r].name} x${n}`, L, top + 82 + li * 10, 3.5, CHEST_RARITY[r].color, 'left');
      }
      li++;
    }
    if (q > 0.4) {
      s.txt(`${this.nw} NOVOS`, R, top + 82, 3.5, '#ffe040', 'right');
      s.txt(`+${this.du} PÓ`, R, top + 92, 3.5, '#c8a0ff', 'right');
      s.txt(`${this.bt} MELHORES`, R, top + 102, 3.5, '#5ee06a', 'right');
    }
    if (q > 0.5) {
      const b = this.best, rc = rCol(b.item), p = clamp01((q - 0.5) / 0.3), [d, dc] = deltaText(b.info), by = top + 98;
      rays(s.c, s.cx, by, 10, 60, t * 0.6, rc, 0.16 * p);
      glow(s.c, s.cx, by, 24, rc, 0.5 * p);
      drawItem(s.c, b.item, s.cx, by + Math.sin(t * 3), IS * (p < 0.4 ? 3 : 2), { outline: rc });
      s.txt('MELHOR DA LEVA', s.cx, top + 76, 3.5, '#d8d4ea');
      s.txt(itemName(b.item), s.cx, top + 120, 4.5, rc);
      s.txt(d, s.cx, top + 129, 3.5, dc);
      badge(s, b.info, s.cx + 26, top + 86, t, 3);
    }
    s.txt('ESTEIRA COMPLETA!', s.cx, top + 146, 6, '#ffe040');
    s.txt(`${this.n} baús`, s.cx, top + 157, 3.5, '#d8d4ea');

    // tooltip ao passar o mouse na grade
    const m = s.mouse;
    if (!m || q <= TE.reorder) return;
    const hit = this.shown.find((h) => Math.abs(h.x - m.x) < 7 && Math.abs(h.y - m.y) < 7);
    if (!hit) return;
    const rc = rCol(hit.item), [d, dc] = deltaText(hit.info), bw = 84, bh = 34, by = hit.y + 6;
    let bx = hit.x + 9;
    if (bx + bw > s.W - 2) bx = hit.x - 9 - bw;
    const c = s.c;
    c.fillStyle = '#ffffff'; c.fillRect(Math.round(hit.x - 7), Math.round(hit.y - 7), 14, 1); c.fillRect(Math.round(hit.x - 7), Math.round(hit.y + 6), 14, 1);
    c.fillStyle = rc; c.fillRect(Math.round(bx - 1), Math.round(by - 1), bw + 2, bh + 2);
    c.fillStyle = '#07060e'; c.fillRect(Math.round(bx), Math.round(by), bw, bh);
    s.txt(itemName(hit.item), bx + 4, by + 6, 3.5, rc, 'left');
    s.txt(CHEST_RARITY[rIdx(hit.item)].name, bx + 4, by + 14, 3, '#9a93b8', 'left');
    s.txt(d, bx + 4, by + 22, 3, dc, 'left');
    if (hit.info.novo) s.txt('NOVO!', bx + 4, by + 29, 3, '#ffe040', 'left');
    else s.txt(`+${hit.info.po} PÓ`, bx + 4, by + 29, 3, '#c8a0ff', 'left');
  }
}
