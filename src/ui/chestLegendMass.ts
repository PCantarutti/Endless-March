// ─────────────────────────────────────────────────────────────────────────────
// Vários baús lendários de uma vez (ref. protótipo "Abertura de baús V5"):
//  - MESA (2 a 5): os baús tremem juntos e explodem; cada um vira uma linha de
//    3 casas girando; param por coluna (duplas por último, devagar); trinca
//    ganha a 4ª casa dourada com o bônus.
//  - MÁQUINA (6+): uma esteira alimenta um gabinete de caça-níquel (pixel art);
//    uma alavancada por baú; dupla freia a 3ª faixa; trinca abre a portinha e
//    gira o bônus. Itens voam pra uma grade no canto.
// O loot (inclusive o bônus da trinca) JÁ foi sorteado e aplicado pelo core.
// Coordenadas no espaço do protótipo (320x180, chão em y=132) via X()/Y().
// ─────────────────────────────────────────────────────────────────────────────

import type { ChestItemInfo, ItemInstance, Rarity } from '../core/types';
import { RARITY_ORDER } from '../core/types';
import { itemName } from '../core/items';
import { CHEST_RARITY, CHEST_TIMING } from '../config/chests';
import { Timeline, clamp01, drawChest, drawItem, easeOutCubic, glow, rays } from './chestFx';
import { arp, hum, noise, tick, tone } from './audio';
import { deltaText } from './chestText';
import {
  ALL_BASES, IS, filler, rCol, rIdx, type Cell, type ChestAnim, type Shown, type Stage,
} from './chestAnims';

const TM = CHEST_TIMING.legendMass;
const CELL = CHEST_TIMING.legendary.cell;
const GOLD = '#ffd050';
const STOP_HZ = CHEST_TIMING.legendary.stopHz;

/** Um baú lendário aberto: 3 itens (4 com a trinca) e o commit de cada um. */
export interface LegendRow { items: ItemInstance[]; info: ChestItemInfo[] }

interface Mini {
  bases: readonly string[];
  weights: readonly number[];
  /** resultado (null: a faixa só gira, ainda sem item decidido) */
  res: ItemInstance | null;
  cells: Map<number, Cell>;
  off: number; v: number;
  ss: number; ds: number; dd: number;
  from: number; to: number; land: number;
  stop: boolean; st: number; ci: number;
  /** cor da moldura girando */
  fc: string;
  /** máquina: fase da faixa */
  ph: 'spin' | 'dec' | 'stop' | 'off';
}

function mini(bases: readonly string[], weights: readonly number[], res: ItemInstance | null): Mini {
  return {
    bases, weights, res, cells: new Map(), off: ((Math.random() * 8) | 0) * CELL, v: TM.reelSpeed,
    ss: 0, ds: 99, dd: TM.stopDur, from: 0, to: 0, land: 0, stop: false, st: 0, ci: 0, fc: GOLD, ph: 'spin',
  };
}
const cellAt = (r: Mini, k: number): Cell => {
  let c = r.cells.get(k);
  if (!c) { c = filler(r.bases, r.weights); r.cells.set(k, c); }
  return c;
};
const oneHot = (rar: Rarity): number[] => RARITY_ORDER.map((r) => (r === rar ? 1 : 0));
const isTri = (row: LegendRow): boolean => row.items.length === 4;
/** dupla: faixas 1 e 2 iguais, Épico+ */
const isPair = (row: LegendRow): boolean => row.items[0].rarity === row.items[1].rarity && rIdx(row.items[0]) >= 3;

/** Faixa pequena (casa da mesa / janela da máquina) centrada em (x,y), altura h. */
function drawMini(s: Stage, r: Mini, t: number, x: number, y: number, h: number): void {
  const c = s.c, w = 22, top = Math.round(y - h / 2), bot = top + h;
  x = Math.round(x);
  const fc = r.stop && r.res ? rCol(r.res) : r.fc;
  c.fillStyle = '#07060e'; c.fillRect(x - w / 2 - 1, top - 1, w + 2, h + 2);
  c.fillStyle = fc; c.fillRect(x - w / 2, top, w, h);
  c.fillStyle = '#0b0a16'; c.fillRect(x - w / 2 + 1, top + 1, w - 2, h - 2);
  c.save();
  c.beginPath(); c.rect(x - w / 2 + 1, top + 1, w - 2, h - 2); c.clip();
  let b = 0;
  if (r.stop) { const q = clamp01((t - r.st) / 0.3); b = Math.sin(q * Math.PI * 2) * (1 - q) * 3; }
  const off = r.off + b, spin = !r.stop && r.ph !== 'off', yc = top + h / 2;
  const k0 = Math.floor((off - (bot - yc)) / CELL) - 1, k1 = Math.ceil((off + (yc - top)) / CELL) + 1;
  for (let k = k0; k <= k1; k++) {
    const cy = yc + off - k * CELL;
    if (cy < top - 12 || cy > bot + 12) continue;
    const it = r.stop && k === r.land && r.res ? r.res : cellAt(r, k);
    c.globalAlpha = 0.22; c.fillStyle = rCol(it); c.fillRect(x - 9, Math.round(cy - 9), 18, 18);
    if (spin) { c.globalAlpha = 0.35; drawItem(c, it, x, cy - 6, IS); }
    c.globalAlpha = 1;
    drawItem(c, it, x, cy, IS, r.stop && k === r.land ? { outline: rCol(it) } : {});
  }
  c.restore();
  if (r.stop) {
    const q = clamp01((t - r.st) / 0.35);
    if (q < 1) { c.globalAlpha = (1 - q) * 0.8 * s.fx.flashScale; c.fillStyle = '#ffffff'; c.fillRect(x - w / 2, top, w, h); c.globalAlpha = 1; }
  }
}

/** Contagem do resumo. */
function stats(rows: LegendRow[]): { cnt: number[]; nw: number; du: number; tr: number } {
  const cnt = [0, 0, 0, 0, 0];
  let nw = 0, du = 0;
  for (const row of rows) row.items.forEach((it, i) => { cnt[rIdx(it)]++; if (row.info[i].novo) nw++; du += row.info[i].po; });
  return { cnt, nw, du, tr: rows.filter(isTri).length };
}

/** Painel do resumo (lista à esquerda), em px lógicos. */
function summaryPanel(s: Stage, st: ReturnType<typeof stats>, x: number, y: number, q: number): void {
  const L: [string, string][] = [];
  for (let r = 4; r >= 0; r--) if (st.cnt[r]) L.push([`${CHEST_RARITY[r].name} x${st.cnt[r]}`, CHEST_RARITY[r].color]);
  L.push([`TRINCAS x${st.tr}`, '#ffe040'], [`${st.nw} NOVOS`, '#ffe040'], [`+${st.du} PÓ`, '#c8a0ff']);
  L.forEach(([txt, col], i) => { if (q > i * 0.1) s.txt(txt, x, y + i * 9, 3.5, col, 'left'); });
}

/** Tooltip ao passar o mouse num item (shown). */
function tooltip(s: Stage, list: (Shown & { bonus?: boolean })[]): void {
  const m = s.mouse;
  if (!m) return;
  const hit = list.find((h) => Math.abs(h.x - m.x) < 8 && Math.abs(h.y - m.y) < 8);
  if (!hit) return;
  const c = s.c, it = hit.item, rc = rCol(it), [d, dc] = deltaText(hit.info), bw = 86, bh = 34;
  let bx = hit.x + 10, by = hit.y + 6;
  if (bx + bw > s.W - 2) bx = hit.x - 10 - bw;
  if (by + bh > s.H - 2) by = hit.y - 6 - bh;
  c.fillStyle = '#ffffff'; c.fillRect(Math.round(hit.x - 7), Math.round(hit.y - 8), 14, 1); c.fillRect(Math.round(hit.x - 7), Math.round(hit.y + 7), 14, 1);
  c.fillStyle = rc; c.fillRect(Math.round(bx - 1), Math.round(by - 1), bw + 2, bh + 2);
  c.fillStyle = '#07060e'; c.fillRect(Math.round(bx), Math.round(by), bw, bh);
  s.txt(itemName(it), bx + 4, by + 6, 3.5, rc, 'left');
  s.txt(`${CHEST_RARITY[rIdx(it)].name} NV${it.ilvl}${hit.bonus ? ' BÔNUS' : ''}`, bx + 4, by + 14, 3, hit.bonus ? '#ffe040' : '#9a93b8', 'left');
  s.txt(d, bx + 4, by + 22, 3, dc, 'left');
  if (hit.info.novo) s.txt('NOVO!', bx + 4, by + 29, 3, '#ffe040', 'left');
  else s.txt(`+${hit.info.po} PÓ`, bx + 4, by + 29, 3, '#c8a0ff', 'left');
}

/** Batida de coração (com pulo). */
function heart(skip: boolean): void { if (!skip) { tone(62, 0.12, 'sine', 0.14); tone(55, 0.1, 'sine', 0.11, 0, 0.13); } }

/** Acorde de trinca: 3 notas subindo uma terça. */
function trincaChord(): void {
  [0, 0.12, 0.24].forEach((d, k) => { const f0 = 523 * Math.pow(1.26, k); tone(f0, 0.12, 'square', 0.045, 0, d); tone(f0 * 1.5, 0.12, 'square', 0.035, 0, d); });
}

// ── MESA ────────────────────────────────────────────────────────────────────

interface MesaRow {
  row: LegendRow;
  pair: boolean;
  /** x do baú (antes de virar linha) e y da linha, no espaço do protótipo */
  cx: number; y: number;
  cells: Mini[];
  bonus: Mini | null;
  /** instante da trinca (pisca as casas) */
  tr: number | null;
}

export class MesaAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end: number;
  autoClose = TM.autoClose;
  dim = 0;
  items: ItemInstance[];
  info: ChestItemInfo[];
  shown: Shown[] = [];
  halfW = 170;
  private rows: MesaRow[];
  private sumT: number;
  private skip = false;
  private nextRumble = 0.8;
  private stopHum: (() => void) | null = null;
  private st: ReturnType<typeof stats>;

  constructor(rows: LegendRow[]) {
    const n = rows.length;
    this.items = rows.flatMap((r) => r.items);
    this.info = rows.flatMap((r) => r.info);
    this.rows = rows.map((row, i) => ({
      row, pair: isPair(row), cx: 160 + (i - (n - 1) / 2) * 44, y: 28 + i * 24, tr: null, bonus: null,
      cells: row.items.slice(0, 3).map((it) => { const r = mini(ALL_BASES, CHEST_TIMING.legendary.fillerWeights, it); r.ss = TM.mesa.spin; return r; }),
    }));
    // colunas 1 e 2 param por linha; na 3, linhas sem dupla primeiro, com dupla por último e devagar
    this.rows.forEach((w, i) => { w.cells[0].ds = TM.mesa.col1 + i * 0.08; w.cells[1].ds = TM.mesa.col2 + i * 0.08; });
    let T = TM.mesa.col3;
    [...this.rows].sort((a, b) => Number(a.pair) - Number(b.pair)).forEach((w) => {
      const r = w.cells[2];
      r.ds = T;
      if (w.pair) { r.dd = TM.mesa.pairDur; T += TM.mesa.pairDur + 0.15; } else T += 0.22;
    });
    const T3 = T + 0.15;
    let TB = T3;
    this.rows.filter((w) => isTri(w.row)).forEach((w, k) => {
      const used = w.row.items.slice(0, 3).map((x) => x.base);
      const r = mini(ALL_BASES.filter((b) => !used.includes(b)), oneHot(w.row.items[0].rarity), w.row.items[3]);
      r.fc = '#ffe040'; r.ss = T3 + 0.5; r.ds = T3 + 1 + k * 0.45; r.dd = 0.8;
      w.bonus = r;
      TB = r.ds + r.dd;
    });
    this.sumT = TB + 0.5;
    this.end = this.sumT + 0.9;
    this.st = stats(rows);
  }

  skipToSummary(): void {
    if (this.tl.t >= this.sumT) return;
    this.skip = true;
    this.tl.t = this.sumT;
    this.speed = 1;
    if (this.stopHum) { this.stopHum(); this.stopHum = null; }
  }

  private step1(r: Mini, t: number, dt: number, id: string, hz: number, onStop: () => void): void {
    if (t >= r.ss && t < r.ds) r.off += r.v * dt;
    this.tl.at(r.ds, () => {
      r.from = r.off; r.land = Math.ceil((r.off + (r.v * r.dd) / 3) / CELL); r.to = r.land * CELL;
    }, `${id}d`);
    if (t >= r.ds && !r.stop) r.off = r.from + (r.to - r.from) * easeOutCubic(clamp01((t - r.ds) / r.dd));
    const ci = Math.floor(r.off / CELL + 0.5);
    if (ci !== r.ci) { r.ci = ci; if (t >= r.ss && !r.stop && !this.skip) tick(hz); }
    this.tl.at(r.ds + r.dd, () => { r.stop = true; r.off = r.to; r.st = t; onStop(); }, `${id}s`);
  }

  step(s: Stage, dt: number): void {
    const t = this.tl.t, X = (x: number): number => s.cx - 160 + x, Y = (y: number): number => s.floor - 132 + y;
    this.dim = Math.min(TM.dim, t * 1.2);
    if (this.speed > 1 && this.stopHum) { this.stopHum(); this.stopHum = null; }
    this.rows.forEach((w, i) => this.tl.at(i * 0.07 + 0.18, () => {
      s.fx.kick(2); s.parts.dust(X(w.cx), s.floor, 6); tone(80 + i * 10, 0.08, 'square', 0.05);
    }, `land${i}`));
    // tremor junto, acelerando
    if (t >= 0.8 && t < TM.mesa.boom && t >= this.nextRumble) {
      const p = t - 0.8;
      this.nextRumble += 0.22 - 0.17 * p;
      tone(140 + p * 260, 0.05, 'square', 0.04);
      s.fx.kick(1 + p * 3);
      if (Math.random() < 0.7) { const w = this.rows[(Math.random() * this.rows.length) | 0]; s.parts.coin(X(w.cx), s.floor - 16, s.floor); }
    }
    this.tl.at(TM.mesa.boom, () => {
      s.fx.kick(8); s.fx.flash('#ffffff', 1);
      for (const w of this.rows) {
        s.parts.spark(X(w.cx), s.floor - 16, 24, [GOLD, '#ffffff', '#ff8030'], 140, 150, 1);
        for (let k = 0; k < 6; k++) s.parts.coin(X(w.cx), s.floor - 16, s.floor, true);
      }
      noise(0.6, 0.14); tone(140, 0.5, 'sawtooth', 0.05, 900);
    }, 'boom');
    this.rows.forEach((w, i) => {
      w.cells.forEach((r, cI) => this.step1(r, t, dt, `m${i}_${cI}`, 1100 + cI * 180, () => {
        if (cI === 2 && this.stopHum) { this.stopHum(); this.stopHum = null; }
        if (cI === 2 && isTri(w.row)) w.tr = t;
        if (this.skip) return;
        const rr = rIdx(r.res!), rc = rCol(r.res!), cx = X(160 + (cI - 1) * 26);
        s.parts.spark(cx, Y(w.y), 6 + rr * 3, [rc, '#ffffff'], 60, 80, 0.5);
        tone(STOP_HZ[cI] * (1 + i * 0.03), 0.1, 'square', 0.045);
        if (rr >= 4) tone(STOP_HZ[cI] * 2, 0.1, 'square', 0.03, 0, 0.04);
        s.fx.kick(1 + rr * 0.3);
        if (cI === 1 && w.pair) { tone(523, 0.08, 'square', 0.035, 0, 0.05); tone(784, 0.08, 'square', 0.03, 0, 0.12); }
        if (cI === 2 && isTri(w.row)) { trincaChord(); s.fx.flash(rc, 0.35); s.fx.kick(4); s.parts.spark(X(160), Y(w.y), 24, [rc, '#ffffff'], 90, 90, 0.7); }
      }));
      if (w.pair) {
        const r = w.cells[2];
        this.tl.at(r.ds, () => {
          if (this.stopHum) this.stopHum();
          this.stopHum = this.skip || this.speed > 1 ? null : hum(70, 240, r.dd, 0.045);
        }, `hum${i}`);
        if (t >= r.ds && t < r.ds + r.dd) this.tl.at(0, () => heart(this.skip), `mhb${i}_${Math.floor((t - r.ds) / 0.25)}`);
      }
      if (w.bonus) {
        const b = w.bonus;
        this.tl.at(b.ss - 0.1, () => {
          if (this.skip) return;
          s.fx.flash(GOLD, 0.3); tone(300, 0.3, 'sawtooth', 0.03, 500);
          s.parts.spark(X(220), Y(w.y), 14, [GOLD, '#ffffff'], 80, 80, 0.6);
        }, `bem${i}`);
        this.step1(b, t, dt, `mb${i}`, 1640, () => {
          if (this.skip) return;
          s.fx.flash(rCol(b.res!), 0.4); s.fx.kick(4);
          for (let k = 0; k < 12; k++) s.parts.coin(X(220), Y(w.y), s.floor, true);
          arp([523, 659, 784, 1047, 1319], 0.05);
        });
      }
    });
    this.tl.at(this.sumT, () => {
      arp([523, 659, 784, 1047], 0.06); s.fx.flash('#ffffff', 0.3);
      for (let k = 0; k < 40; k++) s.parts.confetti(s.W, s.H);
    }, 'sum');
  }

  draw(s: Stage): void {
    const c = s.c, t = this.tl.t, X = (x: number): number => s.cx - 160 + x, Y = (y: number): number => s.floor - 132 + y;
    this.shown = [];
    if (t < TM.mesa.boom) {
      // os baús caem lado a lado e tremem juntos
      this.rows.forEach((w, i) => {
        const lt = t - i * 0.07;
        if (lt < 0) return;
        let y = s.floor;
        if (lt < 0.18) y = s.floor - 60 * (1 - (lt / 0.18) ** 2);
        const rum = t >= 0.8 ? t - 0.8 : 0, jx = rum ? Math.round((Math.random() - 0.5) * 2 * (1 + rum * 3)) : 0;
        if (rum) glow(c, X(w.cx), s.floor - 16, 14 + rum * 16, GOLD, 0.45 * rum);
        drawChest(c, X(w.cx) + jx, y, 'legendary', false, rum, GOLD);
      });
      return;
    }
    const pe = easeOutCubic(clamp01((t - TM.mesa.boom) / 0.45)), done = t >= this.sumT;
    if (!done) rays(c, X(160), Y(76), 14, 220, t * 0.3, GOLD, 0.05);
    const list: (Shown & { bonus?: boolean })[] = [];
    this.rows.forEach((w, i) => {
      const c1 = w.cells[1], c2 = w.cells[2], rc = rCol(w.row.items[0]), y = Y(w.y);
      // feixe da dupla (e da trinca)
      if (w.pair && c1.stop) {
        const full = isTri(w.row) && c2.stop;
        glow(c, X(160 - 13 + (full ? 13 : 0)), y, full ? 40 : 26, rc, 0.35 + 0.15 * Math.sin(t * 12 + i));
        c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 16 + i);
        c.fillStyle = rc; c.fillRect(Math.round(X(160 - 26)), Math.round(y - 1), full ? 52 : 26, 2);
        c.globalAlpha = 1;
      }
      w.cells.forEach((r, cI) => {
        const tx = 160 + (cI - 1) * 26;
        const x = X(w.cx + (tx - w.cx) * pe), yy = Y(132 - 16 + (w.y - (132 - 16)) * pe);
        drawMini(s, r, t, x, yy, 22);
        if (pe >= 1 && r.stop) list.push({ item: r.res!, info: w.row.info[cI], x: X(tx), y });
      });
      if (w.tr !== null && t - w.tr < 0.36 && Math.floor((t - w.tr) / 0.12) % 2 === 0) {
        c.globalAlpha = 0.55 * s.fx.flashScale; c.fillStyle = '#ffffff'; c.fillRect(Math.round(X(160 - 37)), Math.round(y - 11), 74, 22); c.globalAlpha = 1;
      }
      if (w.pair && c1.stop && !c2.stop && Math.floor(t * 6) % 2) s.txt('FALTA 1!', X(160 + 64), y, 3.5, rc);
      const b = w.bonus;
      if (b && t >= b.ss - 0.1) {
        const p = easeOutCubic(clamp01((t - b.ss + 0.1) / 0.3));
        drawMini(s, b, t, X(160 + 26 + 34 * p), y, 22);
        if (b.stop) { list.push({ item: b.res!, info: w.row.info[3], x: X(220), y, bonus: true }); s.txt('BÔNUS', X(248), y, 3, '#ffe040'); }
      } else if (isTri(w.row) && c2.stop) s.txt('TRINCA!', X(226), y, 3.5, Math.floor(t * 8) % 2 ? rc : '#ffffff');
    });
    this.shown = list;
    if (done) {
      s.txt('MESA COMPLETA!', X(160), Math.max(s.ceiling + 8, Y(9)), 5, '#ffe040');
      summaryPanel(s, this.st, X(8), Y(34), t - this.sumT);
    }
    tooltip(s, list);
  }
}

// ── MÁQUINA ─────────────────────────────────────────────────────────────────

/** posições do gabinete (espaço do protótipo) */
const MX = [196, 222, 248], MB = 278, MY = 90, MH = 34, MOUTH = 164;
const CG = '#e8b030', CGL = '#fff0a0', CGD = '#7a4a10', CB = '#6a1424', CBL = '#9a2a40', CBD = '#3e0a16', CK = '#120608';

interface Pull {
  row: LegendRow;
  pair: boolean;
  /** entra na máquina (alavanca) */
  tp: number;
  dec: number[]; dd: number[];
  /** trinca / bônus: começa a girar, freia, duração */
  tr: number; bss: number; bds: number; bdd: number;
  end: number;
  /** posição de cada item na grade */
  slot: number[];
}

interface Flying { item: ItemInstance; info: ChestItemInfo; x0: number; y0: number; t0: number; s: number; bonus: boolean }

export class MaquinaAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end: number;
  autoClose = TM.autoClose;
  dim: number = TM.machine.dim;
  items: ItemInstance[];
  info: ChestItemInfo[];
  shown: Shown[] = [];
  halfW = 400;
  private n: number;
  private pulls: Pull[];
  private kp: [number, number][];
  private reels: Mini[];
  private br: Mini;
  private sumT: number;
  private skip = false;
  private flying: Flying[] = [];
  private trN = 0;
  private cur = -1;
  private st: ReturnType<typeof stats>;
  private stopHum: (() => void) | null = null;
  /** últimas: trinca (e a cor dela), alavanca, portinha abrindo/fechando */
  private trT = -9;
  private trC = '#ffffff';
  private lv = -9;
  private bo = -9;
  private bc = -9;
  /** grade: rolagem (0 = linha de baixo na base; max = topo/mais novos), como na esteira */
  private scroll = 0;
  private scrollTarget = 0;
  private follow = true;
  /** geometria da grade do último frame, em px LÓGICOS (roda do mouse e barrinha) */
  private grid = { x0: 0, x1: 0, top: 0, base: 0, max: 0 };

  constructor(rows: LegendRow[]) {
    const n = rows.length, M = TM.machine;
    this.n = n;
    this.items = rows.flatMap((r) => r.items);
    this.info = rows.flatMap((r) => r.info);
    this.kp = [[0, -4]];
    let T = M.enter, sl = 0;
    this.pulls = rows.map((row, j) => {
      const p = n > 1 ? j / (n - 1) : 0, pair = isPair(row);
      const pl: Pull = { row, pair, tp: T, dec: [], dd: [0.15, 0.15, 0.15], tr: 0, bss: 0, bds: 0, bdd: 0, end: 0, slot: [] };
      this.kp.push([T, j]);
      pl.dec[0] = T + 0.06; pl.dec[1] = pl.dec[0] + 0.08; pl.dec[2] = pl.dec[1] + (pair ? 0.25 : 0.08);
      if (pair) pl.dd[2] = 0.6;
      let e = pl.dec[2] + pl.dd[2];
      for (let k = 0; k < 3; k++) pl.slot.push(sl++);
      if (isTri(row)) { pl.tr = e + 0.05; pl.bss = e + 0.45; pl.bds = e + 0.7; pl.bdd = 0.55; pl.slot.push(sl++); e = pl.bds + pl.bdd + 0.2; }
      if (row.items.some((x) => x.rarity === 'legendary') || isTri(row)) e += 0.25;
      pl.end = e;
      this.kp.push([e, j]);
      T = e + (M.gapStart - M.gapDrop * p);
      return pl;
    });
    this.reels = [0, 1, 2].map(() => { const r = mini(ALL_BASES, CHEST_TIMING.legendary.fillerWeights, null); r.v = M.reelSpeed; return r; });
    this.br = mini(ALL_BASES, CHEST_TIMING.legendary.fillerWeights, null);
    this.br.v = 520; this.br.ph = 'off'; this.br.fc = '#ffe040';
    this.sumT = T + 0.3;
    this.end = T + 1.2;
    this.st = stats(rows);
  }

  private uAt(t: number): number {
    const kp = this.kp;
    if (t <= kp[0][0]) return kp[0][1];
    for (let i = 0; i < kp.length - 1; i++) {
      const [t1, u1] = kp[i], [t2, u2] = kp[i + 1];
      if (t <= t2) return u1 + (u2 - u1) * ((t - t1) / (t2 - t1 || 1));
    }
    const [tl, ul] = kp[kp.length - 1];
    return ul + (t - tl) / 0.08;
  }

  skipToSummary(): void {
    if (this.tl.t >= this.sumT) return;
    this.skip = true;
    this.tl.t = this.sumT;
    this.speed = 1;
    if (this.stopHum) { this.stopHum(); this.stopHum = null; }
  }

  wheel(dy: number, x: number, y: number): boolean {
    const g = this.grid;
    if (x < g.x0 - 12 || x > g.x1 + 12 || y < g.top - 12 || y > g.base + 12) return false;
    const steps = Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 100));
    // roda pra baixo = mais antigos (embaixo); pra cima = mais novos (em cima)
    this.scrollTarget = Math.max(0, Math.min(g.max, this.scrollTarget - steps * CHEST_TIMING.esteira.wheelStep));
    this.follow = this.scrollTarget >= g.max - 1;
    return true;
  }

  private qReel(r: Mini, t: number, dt: number, hz: number): void {
    if (r.ph === 'spin') r.off += r.v * dt;
    else if (r.ph === 'dec') r.off = r.from + (r.to - r.from) * easeOutCubic(clamp01((t - r.ds) / r.dd));
    const ci = Math.floor(r.off / CELL + 0.5);
    if (ci !== r.ci) { r.ci = ci; if ((r.ph === 'spin' || r.ph === 'dec') && !this.skip) tick(hz); }
  }

  private qDec(r: Mini, res: ItemInstance, ds: number, dd: number): void {
    r.res = res; r.from = r.off; r.ds = ds; r.dd = dd;
    r.land = Math.ceil((r.off + (r.v * dd) / 3) / CELL); r.to = r.land * CELL; r.ph = 'dec';
  }

  step(s: Stage, dt: number): void {
    const t = this.tl.t, tl = this.tl, X = (x: number): number => s.cx - 160 + x, Y = (y: number): number => s.floor - 132 + y;
    this.dim = t < this.sumT ? TM.machine.dim : TM.machine.sumDim;
    if (this.speed > 1 && this.stopHum) { this.stopHum(); this.stopHum = null; }
    if (this.follow) this.scrollTarget = this.grid.max;
    this.scroll += (this.scrollTarget - this.scroll) * Math.min(1, dt * 14);
    this.reels.forEach((r, cI) => this.qReel(r, t, dt, 1100 + cI * 180));
    this.qReel(this.br, t, dt, 1640);
    this.pulls.forEach((pl, j) => {
      tl.at(pl.tp, () => {
        this.cur = j; this.lv = t;
        this.reels.forEach((r) => { r.ph = 'spin'; r.stop = false; });
        if (this.skip) return;
        s.parts.spark(X(MOUTH), s.floor - 16, 20, [GOLD, '#ffffff', '#ff8030'], 110, 140, 0.8);
        for (let k = 0; k < 5; k++) s.parts.coin(X(MOUTH), s.floor - 16, s.floor, true);
        s.fx.kick(3); noise(0.2, 0.08); tone(150, 0.2, 'sawtooth', 0.04, 500);
      }, `in${j}`);
      pl.dec.forEach((ds, cI) => {
        const r = this.reels[cI];
        tl.at(ds, () => {
          this.qDec(r, pl.row.items[cI], ds, pl.dd[cI]);
          if (cI === 2 && pl.pair && !this.skip && this.speed === 1) { if (this.stopHum) this.stopHum(); this.stopHum = hum(70, 240, pl.dd[2], 0.045); }
        }, `d${j}_${cI}`);
        tl.at(ds + pl.dd[cI], () => {
          r.ph = 'stop'; r.stop = true; r.off = r.to; r.st = t;
          this.flying.push({ item: r.res!, info: pl.row.info[cI], x0: MX[cI], y0: MY, t0: this.skip ? t - 1 : t, s: pl.slot[cI], bonus: false });
          if (cI === 2 && this.stopHum) { this.stopHum(); this.stopHum = null; }
          if (this.skip) return;
          const rr = rIdx(r.res!), rc = rCol(r.res!);
          s.parts.spark(X(MX[cI]), Y(MY), 6 + rr * 3, [rc, '#ffffff'], 60, 80, 0.5);
          tone(STOP_HZ[cI], 0.08, 'square', 0.04);
          if (rr >= 4) { s.fx.flash(GOLD, 0.3); tone(STOP_HZ[cI] * 2, 0.12, 'square', 0.04, 0, 0.03); arp([784, 988, 1175], 0.05); }
          if (cI === 1 && pl.pair) { tone(523, 0.08, 'square', 0.035, 0, 0.03); tone(784, 0.08, 'square', 0.03, 0, 0.1); }
        }, `s${j}_${cI}`);
      });
      if (pl.pair) {
        const ds = pl.dec[2];
        if (t >= ds && t < ds + pl.dd[2]) tl.at(0, () => heart(this.skip), `qhb${j}_${Math.floor((t - ds) / 0.25)}`);
      }
      if (isTri(pl.row)) {
        const rc = rCol(pl.row.items[0]), bonus = pl.row.items[3];
        tl.at(pl.tr, () => {
          this.trN++; this.trT = t; this.trC = rc;
          if (this.skip) return;
          trincaChord(); s.fx.flash(rc, 0.4); s.fx.kick(5); noise(0.25, 0.08);
          s.parts.spark(X(MX[1]), Y(MY), 30, [rc, '#ffffff'], 100, 90, 0.8);
        }, `tr${j}`);
        tl.at(pl.bss - 0.1, () => {
          const b = this.br, used = pl.row.items.slice(0, 3).map((x) => x.base);
          b.bases = ALL_BASES.filter((x) => !used.includes(x)); b.weights = oneHot(bonus.rarity);
          b.cells.clear(); b.ph = 'spin'; b.stop = false; b.res = null; this.bo = t;
          if (!this.skip) { tone(300, 0.3, 'sawtooth', 0.03, 500); s.parts.spark(X(MB), Y(MY), 14, [GOLD, '#ffffff'], 80, 80, 0.6); }
        }, `be${j}`);
        tl.at(pl.bds, () => this.qDec(this.br, bonus, pl.bds, pl.bdd), `bd${j}`);
        tl.at(pl.bds + pl.bdd, () => {
          const b = this.br;
          b.ph = 'stop'; b.stop = true; b.off = b.to; b.st = t;
          this.flying.push({ item: bonus, info: pl.row.info[3], x0: MB, y0: MY, t0: this.skip ? t - 1 : t, s: pl.slot[3], bonus: true });
          if (this.skip) return;
          s.fx.flash(rCol(bonus), 0.45); s.fx.kick(4);
          for (let k = 0; k < 14; k++) s.parts.coin(X(MB), Y(MY), s.floor, true);
          arp([523, 659, 784, 1047, 1319], 0.05);
        }, `bs${j}`);
        tl.at(pl.end, () => { this.br.ph = 'off'; this.bc = t; }, `bh${j}`);
      }
    });
    tl.at(this.sumT, () => {
      arp([523, 659, 784, 1047], 0.06); s.fx.flash('#ffffff', 0.3);
      for (let k = 0; k < 40; k++) s.parts.confetti(s.W, s.H);
    }, 'sum');
  }

  /** grade dos itens (espaço do protótipo): linha 0 na base, as próximas crescem pra cima */
  private gslot(i: number): { x: number; y: number } {
    return { x: 22 + (i % 10) * 14, y: TM.machine.gridBase - Math.floor(i / 10) * 14 + this.scroll };
  }

  draw(s: Stage): void {
    const c = s.c, t = this.tl.t, u = this.uAt(t), done = t >= this.sumT;
    const X = (x: number): number => s.cx - 160 + x, Y = (y: number): number => s.floor - 132 + y;
    const R = (x: number, y: number, w: number, h: number, col: string): void => {
      c.fillStyle = col; c.fillRect(Math.round(X(x)), Math.round(Y(y)), Math.max(0, Math.round(w)), Math.max(0, Math.round(h)));
    };
    // esteira até a boca da máquina, com os baús esperando
    const bo = ((Math.round(u * 40) % 8) + 8) % 8, beltL = -X(0) - 10;
    R(beltL, 132, MOUTH + 6 - beltL, 6, '#1a1630');
    for (let x = beltL - (beltL % 8) - 8; x < MOUTH; x += 8) R(x + bo, 134, 4, 2, '#2e2850');
    R(beltL, 138, MOUTH + 6 - beltL, 1, '#0b0a16');
    this.pulls.forEach((pl, j) => {
      if (t >= pl.tp) return;
      const x = MOUTH - 20 - 40 * (j - u);
      if (X(x) < -24) return;
      drawChest(c, X(x), s.floor, 'legendary', false, 0.3 + 0.2 * Math.sin(t * 6 + j), GOLD);
    });
    const pl = this.pulls[this.cur], hot = t - this.trT < 0.9 && !done;
    let pairOn = false, full = false, rc = '#ffffff';
    if (pl && !done) {
      const r1 = this.reels[1], r2 = this.reels[2];
      rc = rCol(pl.row.items[0]);
      const s1 = r1.ph === 'stop' && r1.res === pl.row.items[1], s2 = r2.ph === 'stop' && r2.res === pl.row.items[2];
      pairOn = pl.pair && s1 && !s2;
      full = isTri(pl.row) && s2;
    }
    this.cabBack(s, R, t, hot);
    this.reels.forEach((r, cI) => drawMini(s, r, t, X(MX[cI]), Y(MY), MH));
    if (this.br.ph !== 'off') drawMini(s, this.br, t, X(MB), Y(MY), MH);
    this.cabFront(s, R, t, hot, pairOn, rc);
    // barra de luz da dupla/trinca, logo abaixo das janelas (dentro do painel)
    if (pairOn || full) { c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 16); R(MX[0] - 11, MY + MH / 2 + 2, full ? 74 : 48, 2, rc); c.globalAlpha = 1; }
    if (t - this.trT < 0.36 && Math.floor((t - this.trT) / 0.12) % 2 === 0) {
      c.globalAlpha = 0.55 * s.fx.flashScale; R(MX[0] - 11, MY - MH / 2, 74, MH, '#ffffff'); c.globalAlpha = 1;
    }
    // itens voando pra grade; a grade cresce pra cima e rola (roda do mouse), recortada abaixo do HUD
    const rows = this.flying.length ? Math.floor(Math.max(...this.flying.map((f) => f.s)) / 10) + 1 : 0;
    const base = TM.machine.gridBase, topP = Math.max(TM.machine.gridTop, s.ceiling - (s.floor - 132) + 6) + 7;
    this.grid = { x0: X(15), x1: X(22 + 9 * 14 + 7), top: Y(topP), base: Y(base), max: Math.max(0, (rows - 1) * 14 - (base - topP)) };
    const list: (Shown & { bonus?: boolean })[] = [];
    for (const f of this.flying) {
      const g = this.gslot(f.s), p = clamp01((t - f.t0) / 0.4);
      if (p >= 1 && (g.y < topP - 7 || g.y > base + 7)) continue; // fora da janela da grade
      const e = easeOutCubic(p), cx = (f.x0 + g.x) / 2, cy = Math.min(f.y0, g.y) - 20, uu = 1 - e;
      const x = uu * uu * f.x0 + 2 * uu * e * cx + e * e * g.x, y = uu * uu * f.y0 + 2 * uu * e * cy + e * e * g.y;
      const col = rCol(f.item);
      if (f.bonus && p >= 1) { R(g.x - 7, g.y - 7, 14, 14, '#ffe040'); R(g.x - 6, g.y - 6, 12, 12, '#0b0a16'); }
      drawItem(c, f.item, X(x), Y(y), 12, { outline: col });
      if (p >= 1) list.push({ item: f.item, info: f.info, x: X(g.x), y: Y(g.y), bonus: f.bonus });
      else s.parts.glint(X(x), Y(y), col, 0, 0.2);
    }
    this.shown = list;
    // barrinha de rolagem pixel art (à esquerda: a direita é a entrada dos baús)
    if (this.grid.max > 0) {
      const g = this.grid, h = Math.round(g.base + 7 - (g.top - 7)), thumb = Math.max(8, Math.round((h * h) / (h + g.max)));
      const bx = Math.round(X(9)), y0 = Math.round(g.top - 7), ty = Math.round(y0 + (1 - this.scroll / g.max) * (h - thumb));
      c.fillStyle = '#07060e'; c.fillRect(bx - 1, y0 - 1, 4, h + 2);
      c.fillStyle = '#2e2850'; c.fillRect(bx, y0, 2, h);
      c.fillStyle = '#d8d4ea'; c.fillRect(bx, ty, 2, thumb);
    }
    if (!done) {
      s.txt(`BAÚ ${Math.max(0, this.cur + 1)}/${this.n}`, X(238), Y(142), 4, '#d8d4ea');
      s.txt(`TRINCAS ${this.trN}`, X(238), Y(153), 3.5, '#ffe040');
    } else {
      s.txt('MÁQUINA COMPLETA!', X(80), Y(108), 5, '#ffe040');
      summaryPanel(s, this.st, X(14), Y(121), t - this.sumT);
    }
    tooltip(s, list);
  }

  /** gabinete: corpo, letreiro com lâmpadas, painel, gemas, bandeja, base, entrada dos baús */
  private cabBack(s: Stage, R: (x: number, y: number, w: number, h: number, col: string) => void, t: number, hot: boolean): void {
    const c = s.c, BY = 132, X = (x: number): number => s.cx - 160 + x, Y = (y: number): number => s.floor - 132 + y;
    // corpo
    R(174, 58, 128, BY - 58, CK); R(176, 59, 124, BY - 61, CB); R(176, 59, 2, BY - 61, CBL); R(178, 59, 1, BY - 61, '#7e1c30'); R(297, 59, 3, BY - 61, CBD);
    R(176, 59, 124, 2, CG); R(176, 61, 124, 1, CGD);
    // letreiro em arco (cantos em degrau)
    R(181, 27, 114, 32, CK); R(180, 28, 116, 30, CK); R(183, 26, 110, 2, CK);
    R(182, 29, 112, 28, CB); R(184, 28, 108, 1, CB); R(182, 29, 2, 28, CBL); R(292, 29, 2, 28, CBD);
    R(185, 31, 106, 1, CG); R(185, 54, 106, 1, CG); R(185, 31, 1, 24, CG); R(290, 31, 1, 24, CG);
    // lâmpadas: 1 a cada 3 acesa andando (6 passos/s); na trinca 22 passos/s + todas piscando a 12Hz
    const spd = hot ? 22 : 6, B: [number, number][] = [];
    for (let x = 188; x <= 288; x += 7) B.push([x, 32]);
    for (let y = 37; y <= 50; y += 6.5) B.push([288.5, y]);
    for (let x = 288; x >= 188; x -= 7) B.push([x, 52]);
    for (let y = 50; y >= 37; y -= 6.5) B.push([186.5, y]);
    B.forEach(([bx, by], k) => {
      const on = hot ? Math.floor(t * 12) % 2 === 0 || (k + Math.floor(t * spd)) % 3 === 0 : (k + Math.floor(t * spd)) % 3 === 0;
      if (on) glow(c, X(bx + 1), Y(by + 1), 3, CGL, 0.6);
      R(bx, by, 2, 2, on ? CGL : CGD);
    });
    R(195, 37, 86, 13, CK); R(196, 38, 84, 11, '#1a0810');
    if (hot) glow(c, X(238), Y(43), 36, this.trC, 0.35 + 0.2 * Math.sin(t * 20));
    // painel dos rolos: moldura dupla, fundo escuro
    R(180, 68, 116, 44, CK); R(181, 69, 114, 42, CG); R(182, 70, 112, 40, CGD); R(183, 71, 110, 38, '#1a0810');
    // faixa decorativa com gemas
    R(180, 114, 116, 1, CG); R(180, 119, 116, 1, CGD);
    for (let k = 0; k < 7; k++) { const gx = 186 + k * 16; R(gx, 115, 4, 3, CK); R(gx + 1, 115, 2, 3, k % 2 ? '#ff3050' : '#40e0ff'); R(gx + 1, 115, 1, 1, '#ffffff'); }
    // bandeja de moedas (enche a cada trinca)
    R(212, 121, 52, 8, CK); R(213, 122, 50, 6, '#2a0a12'); R(213, 122, 50, 1, CG);
    for (let k = 0; k < Math.min(14, this.trN * 3 + 2); k++) R(216 + k * 3.2, 126 - (k % 2), 2, 1, k % 3 ? '#ffc030' : '#fff6c0');
    // base
    R(174, BY - 4, 128, 4, CK); R(176, BY - 3, 124, 2, CBD); R(176, BY - 4, 124, 1, CG);
    // entrada dos baús (acende em laranja quando um baú entra)
    const fe = clamp01(1 - (t - this.lv) / 0.25);
    R(156, BY - 29, 22, 27, CK); R(157, BY - 28, 20, 25, CG); R(158, BY - 27, 18, 23, CGD); R(159, BY - 26, 16, 22, '#050204');
    if (fe > 0) { c.globalAlpha = fe * 0.8; R(159, BY - 26, 16, 22, '#ff8030'); c.globalAlpha = 1; glow(c, X(167), Y(BY - 15), 16, '#ff8030', fe * 0.6); }
    R(157, BY - 30, 20, 2, CG);
  }

  /** frente: portinha do bônus, vidro (nas 4 janelas), alavanca e texto do letreiro */
  private cabFront(s: Stage, R: (x: number, y: number, w: number, h: number, col: string) => void, t: number, hot: boolean, pairOn: boolean, rc: string): void {
    const c = s.c, X = (x: number): number => s.cx - 160 + x, Y = (y: number): number => s.floor - 132 + y;
    // portinha (persiana) da 4ª janela: sobe ao girar o bônus, desce no fim da alavancada
    const op = this.br.ph !== 'off' ? clamp01((t - this.bo) / 0.2) : 1 - clamp01((t - this.bc) / 0.2);
    const hh = Math.round((MH + 2) * (1 - op)), top = MY - MH / 2 - 1;
    if (hh > 0) {
      R(MB - 12, top, 24, hh, CK); R(MB - 11, top, 22, Math.max(0, hh - 1), '#8c94a4');
      for (let y = 3; y < hh - 1; y += 4) R(MB - 11, top + y, 22, 1, '#5a6070');
      R(MB - 11, top, 22, 1, '#c8d0e0');
      if (op === 0) { R(MB - 3, MY - 3, 6, 6, CGD); R(MB - 2, MY - 2, 4, 4, CG); R(MB - 1, MY - 1, 2, 2, CGL); }
    }
    // reflexo do vidro: duas diagonais brancas a 10% em CADA janela (3 rolos + bônus)
    c.globalAlpha = 0.1;
    for (const wx of [...MX, MB]) {
      const x0 = wx - 10, y0 = MY - MH / 2 + 1;
      for (let i = 0; i < 20; i++) { R(x0 + i, y0 + i * 1.5, 2, 1, '#ffffff'); if (i < 12) R(x0 + 7 + i, y0 + i * 1.5, 1, 1, '#ffffff'); }
    }
    c.globalAlpha = 1;
    // alavanca: desce em 0.08s e volta em 0.25s a cada baú
    const d = t - this.lv, pull = d < 0 ? 0 : d < 0.08 ? d / 0.08 : d < 0.33 ? 1 - (d - 0.08) / 0.25 : 0;
    const by = 68 + 40 * pull, y0 = Math.min(by, 98), y1 = Math.max(by, 98);
    R(300, 92, 8, 12, CK); R(301, 93, 6, 10, CG); R(301, 93, 6, 1, CGL);
    R(303, y0, 3, y1 - y0, CK); R(303, y0, 2, y1 - y0, '#c8d0e0');
    R(300, by - 4, 9, 9, CK); R(301, by - 3, 7, 7, '#c01830'); R(302, by - 3, 5, 5, '#e02040'); R(302, by - 2, 2, 2, '#ffb0c0');
    // texto do letreiro
    if (hot) {
      const w = 'TRINCA!';
      for (let j = 0; j < w.length; j++) s.txt(w[j], X(238 + (j - 3) * 8), Y(43.5 + Math.sin(t * 10 + j)), 5, Math.floor(t * 10 + j) % 3 ? this.trC : '#ffffff');
    } else if (pairOn) s.txt('FALTA 1!', X(238), Y(43.5), 4.5, Math.floor(t * 6) % 2 ? rc : '#5a3020');
    else s.txt('LENDÁRIO', X(238), Y(43.5), 4.5, GOLD);
  }
}
