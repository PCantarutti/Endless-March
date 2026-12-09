// ─────────────────────────────────────────────────────────────────────────────
// Animações de abertura de baú. O loot JÁ foi sorteado e aplicado pelo core
// (openChest) antes de criar a animação: aqui só se apresenta o resultado.
// Cada animação tem uma Timeline (eventos de disparo único) e desenha no palco
// centrado em (stage.cx, stage.floor) — o teto da janela de combate.
// ─────────────────────────────────────────────────────────────────────────────

import type { ChestItemInfo, ItemInstance, Rarity } from '../core/types';
import { RARITY_ORDER } from '../core/types';
import { itemName } from '../core/items';
import { LOOT } from '../config/loot';
import { CHEST_FX, CHEST_RARITY, CHEST_TIMING } from '../config/chests';
import { ITEM_BASES, basesForSlot } from '../data/items';
import { SETS } from '../data/sets';
import {
  Timeline, beams, clamp01, drawChest, drawItem, easeOutBack, easeOutCubic, glow, rays,
  type Particles, type ScreenFx,
} from './chestFx';
import { arp, hum, noise, tick, tone } from './audio';
import { deltaText } from './chestText';

/** O que a animação precisa do palco. */
export interface Stage {
  c: CanvasRenderingContext2D;
  /** tamanho do canvas em px lógicos */
  W: number;
  H: number;
  fx: ScreenFx;
  parts: Particles;
  cx: number;
  floor: number;
  /** borda de baixo do HUD (px lógicos): nada da animação sobe além disso */
  ceiling: number;
  txt(s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign): void;
  /** mouse em px lógicos (tooltip do resumo) */
  mouse: { x: number; y: number } | null;
}

/** Item visível agora (pra onde ele voa ao fechar). */
export interface Shown { item: ItemInstance; info: ChestItemInfo; x: number; y: number }

export interface ChestAnim {
  tl: Timeline;
  /** 1 normal; clique → CHEST_FX.speedUp */
  speed: number;
  end: number;
  autoClose: number;
  /** escurecimento desejado neste instante (0..1) */
  dim: number;
  /** ignora `dim` (abertura automática: tela não escurece) */
  noDim?: boolean;
  items: ItemInstance[];
  info: ChestItemInfo[];
  /** itens desenhados no último frame (posição pra voar até a mochila) */
  shown: Shown[];
  /** meia-largura do palco pra clique (default 70) */
  halfW?: number;
  /** segurar o clique pula pro resumo (esteira) */
  skipToSummary?(): void;
  /** roda do mouse (px lógicos); true = consumiu (a página não rola) */
  wheel?(dy: number, x: number, y: number): boolean;
  step(s: Stage, dt: number): void;
  draw(s: Stage): void;
}

export const IS = CHEST_TIMING.itemSize;
export const rIdx = (it: { rarity: Rarity }): number => RARITY_ORDER.indexOf(it.rarity);
export const rCol = (it: { rarity: Rarity }): string => CHEST_RARITY[rIdx(it)].color;

/** Selo: "NOVO!" amarelo piscando ou "+X PÓ" lilás. */
export function badge(s: Stage, info: ChestItemInfo, x: number, y: number, t: number, size = 3.5): void {
  if (info.novo) { if (Math.floor(t * 6) % 4) s.txt('NOVO!', x, y, size, '#ffe040'); }
  else s.txt(`+${info.po} PÓ`, x, y, size, '#c8a0ff');
}

// ── COMUM: ~1s, sem escurecer, o idle continua ──────────────────────────────

const TC = CHEST_TIMING.common;

export class CommonAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end = TC.end;
  autoClose = TC.autoClose;
  dim = 0;
  shown: Shown[] = [];
  items: ItemInstance[];
  info: ChestItemInfo[];

  constructor(item: ItemInstance, info: ChestItemInfo) {
    this.items = [item];
    this.info = [info];
  }

  step(s: Stage): void {
    const tl = this.tl, it = this.items[0], col = rCol(it);
    tl.at(TC.land, () => {
      s.fx.kick(1.5);
      tone(120, 0.07, 'square', 0.05, -40);
      s.parts.dust(s.cx, s.floor);
    });
    tl.at(TC.pop, () => {
      s.fx.kick(2);
      s.parts.spark(s.cx, s.floor - 16, 16, [col, '#ffffff', '#ffe9a0'], 70, 160, 0.7);
      tone(520, 0.09, 'square', 0.05, 400);
      s.fx.flash(col, 0.25);
    });
    tl.at(TC.info, () => {
      tone(880, 0.07, 'square', 0.04);
      tone(1320, 0.1, 'square', 0.03, 0, 0.06);
    });
  }

  draw(s: Stage): void {
    const t = this.tl.t, it = this.items[0], info = this.info[0], col = rCol(it);
    let y = s.floor, sx = 1, sy = 1;
    if (t < TC.land) y = s.floor - TC.drop * (1 - (t / TC.land) ** 2);
    else if (t < TC.squashEnd) {
      const k = Math.sin(((t - TC.land) / (TC.squashEnd - TC.land)) * Math.PI);
      sy = 1 - 0.22 * k; sx = 1 + 0.18 * k;
    } else if (t < TC.pop) {
      const p = (t - TC.squashEnd) / (TC.pop - TC.squashEnd); // antecipação
      sy = 1 - 0.14 * p; sx = 1 + 0.1 * p;
    } else if (t < TC.pop + 0.28) {
      const p = (t - TC.pop) / 0.28; // estica e assenta
      sy = 1 + 0.18 * (1 - p) * Math.cos(p * 10); sx = 2 - sy;
    }
    const open = t >= TC.pop;
    if (open) beams(s.c, s.cx, s.floor - 15, col, 0.05 + 0.12 * clamp01(1 - (t - TC.pop) / 1.5), t, 70);
    drawChest(s.c, s.cx, y, 'common', open, open ? 0.8 : 0, col, sx, sy);
    if (!open) return;
    const p = clamp01((t - TC.pop) / (TC.info - TC.pop));
    const iy = s.floor - 18 - TC.rise * easeOutBack(p) + (p >= 1 ? Math.sin(t * 4) : 0);
    glow(s.c, s.cx, iy, 14, col, 0.5);
    drawItem(s.c, it, s.cx, iy, IS, { outline: col });
    this.shown = [{ item: it, info, x: s.cx, y: iy }];
    if (t < TC.info) return;
    const [d, dc] = deltaText(info);
    badge(s, info, s.cx + 24, iy - 8, t);
    s.txt(itemName(it), s.cx, s.floor + 16, 5, col);
    s.txt(`${CHEST_RARITY[rIdx(it)].name} NV${it.ilvl}`, s.cx, s.floor + 26, 4, '#9a93b8');
    s.txt(d, s.cx, s.floor + 36, 4, dc);
  }
}

// ── RARO: ~3.5s, suspense, silhueta e revelação ─────────────────────────────

const TR = CHEST_TIMING.rare;

export class RareAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end = TR.end;
  autoClose = TR.autoClose;
  dim = 0;
  shown: Shown[] = [];
  items: ItemInstance[];
  info: ChestItemInfo[];
  /** cor do brilho da fresta (vira a da raridade real no upgrade) */
  private col: string = CHEST_RARITY[2].color;
  private hint = Math.random() < TR.hintChance;

  constructor(item: ItemInstance, info: ChestItemInfo) {
    this.items = [item];
    this.info = [info];
  }

  step(s: Stage): void {
    const tl = this.tl, t = tl.t, it = this.items[0], r = rIdx(it), real = rCol(it);
    this.dim = t < TR.dimFrom ? 0 : Math.min(TR.dim, ((t - TR.dimFrom) / (TR.dimTo - TR.dimFrom)) * TR.dim);
    tl.at(TR.land, () => {
      s.fx.kick(2.5);
      tone(90, 0.1, 'square', 0.06, -30);
      s.parts.dust(s.cx, s.floor, 12);
    });
    TR.shakes.forEach((at, i) => tl.at(at, () => {
      // upgrade: na 3ª tremida o brilho troca pra cor da raridade real (Épico+)
      if (i === 2 && r >= 3) {
        this.col = real;
        s.fx.flash(real, 0.55);
        tone(990, 0.18, 'square', 0.05, 300);
      }
      const cols = [this.col, '#ffffff'];
      if (i < 2 && r >= 3 && this.hint) cols.push(real, real); // pista
      s.fx.kick(1 + i * 1.2);
      s.parts.spark(s.cx, s.floor - 15, 6 + i * 5, cols, 40 + i * 15, 80, 0.6);
      tone(330 + i * 140, 0.09, 'square', 0.05, 60);
    }, `shake${i}`));
    tl.at(TR.burst, () => {
      s.fx.kick(4.5);
      s.fx.flash('#ffffff', 0.8);
      s.parts.spark(s.cx, s.floor - 16, 34, [this.col, '#ffffff', '#ffe9a0'], 110, 140, 1);
      noise(0.35, 0.09);
      tone(180, 0.35, 'sawtooth', 0.04, 700);
    });
    tl.at(TR.riseEnd, () => tone(220, 0.45, 'triangle', 0.06, 40)); // tensão
    tl.at(TR.reveal, () => {
      s.fx.kick(3);
      s.fx.flash('#ffffff', 1);
      s.parts.spark(s.cx, s.floor - 18 - 46, 40, [real, '#ffffff'], 120, 60, 1.1);
      arp([523, 659, 784, 1047, 1319], 0.07);
    });
  }

  draw(s: Stage): void {
    const t = this.tl.t, it = this.items[0], info = this.info[0], real = rCol(it);
    let y = s.floor;
    if (t < TR.land) y = s.floor - TR.drop * (1 - (t / TR.land) ** 2);
    let jx = 0;
    TR.shakes.forEach((at, i) => { if (t >= at && t < at + TR.shakeDur) jx = Math.round(Math.sin((t - at) * 70) * (1 + i)); });
    const lvl = TR.shakes.filter((at) => t >= at).length / TR.shakes.length;
    const open = t >= TR.burst;
    if (open) beams(s.c, s.cx, s.floor - 15, this.col, 0.18, t, 140);
    else if (lvl > 0) glow(s.c, s.cx, s.floor - 16, 20 + lvl * 10, this.col, 0.35 * lvl);
    drawChest(s.c, s.cx + jx, y, 'rare', open, open ? 1 : lvl + (lvl > 0 ? 0.15 * Math.sin(t * 12) : 0), this.col);
    if (!open) return;

    let iy = s.floor - 18 - 46 * easeOutCubic(clamp01((t - TR.burst) / (TR.riseEnd - TR.burst)));
    if (t < TR.reveal) {
      // silhueta preta 2x, contorno na cor do brilho, vibrando cada vez mais
      if (t > TR.vibrateFrom) iy += Math.round((Math.random() - 0.5) * 2 * ((t - TR.vibrateFrom) / (TR.reveal - TR.vibrateFrom) + 0.3));
      glow(s.c, s.cx, iy, 18 + 3 * Math.sin(t * 10), this.col, 0.5);
      drawItem(s.c, it, s.cx, iy, IS * 2, { outline: this.col, silhouette: true });
      return;
    }
    const q = clamp01((t - TR.reveal) / 0.3);
    const scale = 2 + Math.round((1 - easeOutCubic(q)) * 2); // 4x → 3x → 2x
    rays(s.c, s.cx, iy, 10, 90, t * 0.6, real, 0.18);
    glow(s.c, s.cx, iy, 28, real, 0.55);
    drawItem(s.c, it, s.cx, iy, IS * scale, { outline: real });
    this.shown = [{ item: it, info, x: s.cx, y: iy }];
    if (t < TR.info) return;
    const [d, dc] = deltaText(info);
    badge(s, info, s.cx + 30, iy - 14, t);
    s.txt(`${CHEST_RARITY[rIdx(it)].name} NV${it.ilvl}`, s.cx, s.floor + 14, 5, real);
    s.txt(itemName(it), s.cx, s.floor + 26, 6, '#ffffff');
    s.txt(d, s.cx, s.floor + 37, 4, dc);
  }
}

// ── LENDÁRIO: ~7.5s (inédito ~9s), três faixas de roleta ────────────────────

const TL = CHEST_TIMING.legendary;
const TT = TL.trinca;
/** "TRINCA ÉPICA!" — adjetivo no feminino (a trinca) */
const TRINCA_NAME: Record<Rarity, string> = {
  common: 'COMUM', uncommon: 'INCOMUM', rare: 'RARA', epic: 'ÉPICA', legendary: 'LENDÁRIA',
};
const GOLD = '#ffd050';

/** item de enfeite da roleta: só visual, nunca passa pelo commit */
interface Cell { base: string; set: string; rarity: Rarity }

interface Reel {
  /** bases dos itens de enfeite + pesos de raridade deles */
  bases: readonly string[];
  weights: readonly number[];
  res: ItemInstance;
  /** 4ª faixa (bônus da trinca) */
  bonus: boolean;
  /** começa a girar / sai do baú (só bônus) / velocidade px/s */
  ss: number; em: number; v: number;
  cells: Map<number, Cell>;
  off: number;
  x: number;
  ds: number; dd: number;
  from: number; to: number; land: number;
  stop: boolean;
  /** instante da parada */
  st: number;
  /** célula na janela (muda → tick) */
  ci: number;
}

const basesOf = (slots: readonly string[]): string[] => slots.flatMap((sl) => basesForSlot(sl as never).map((b) => b.id));

function filler(bases: readonly string[], weights: readonly number[]): Cell {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total, i = 0;
  while (i < weights.length - 1 && (r -= weights[i]) >= 0) i++;
  return {
    base: bases[(Math.random() * bases.length) | 0],
    set: SETS[(Math.random() * SETS.length) | 0].id,
    rarity: RARITY_ORDER[i],
  };
}

/** "Cajado do Bosque" → ["Cajado", "do Bosque"] */
function splitName(it: ItemInstance): [string, string] {
  const n = itemName(it), k = n.indexOf(' ');
  return k < 0 ? [n, ''] : [n.slice(0, k), n.slice(k + 1)];
}

export class LegendaryAnim implements ChestAnim {
  tl = new Timeline();
  speed = 1;
  end: number;
  autoClose = TL.autoClose;
  dim = 0;
  shown: Shown[] = [];
  items: ItemInstance[];
  info: ChestItemInfo[];
  private reels: Reel[];
  private fin: number;
  /** algum resultado Lendário inédito → final especial */
  private special: boolean;
  private nextRumble = TL.land + 0.1;
  private lid: { x: number; y: number; vx: number; vy: number; r: number } | null = null;
  private ring: number | null = null;
  private ring2: number | null = null;
  private stopHum: (() => void) | null = null;
  /** J: instante em que a faixa 3 para */
  private J: number;
  /** as 3 faixas com a mesma raridade (o core já sorteou o 4º item, o bônus) */
  private trinca: boolean;
  /** quase-trinca: faixas 1 e 2 iguais (Épico+) e a 3 ainda girando */
  private pair: boolean;

  constructor(items: ItemInstance[], info: ChestItemInfo[]) {
    this.items = items;
    this.info = info;
    const last = TL.stops[TL.stops.length - 1];
    this.J = last.at + last.dur;
    this.trinca = items.length === 4;
    this.pair = !this.trinca && items[0].rarity === items[1].rarity && rIdx(items[0]) >= 3;
    const J = this.J;
    this.reels = items.slice(0, 3).map((res, i) => ({
      bases: basesOf(LOOT.legendary.reels[i]?.slots ?? [res.slot]), weights: TL.fillerWeights,
      res, bonus: false, ss: TL.spin, em: 0, v: TL.reelSpeed, cells: new Map(), off: 0, x: 0,
      ds: TL.stops[i].at, dd: TL.stops[i].dur, from: 0, to: 0, land: 0, stop: false, st: 0, ci: 0,
    }));
    if (this.trinca) {
      // 4ª faixa: só itens da raridade da trinca, nunca as 3 bases dela
      const used = items.slice(0, 3).map((x) => x.base);
      this.reels.push({
        bases: ITEM_BASES.map((b) => b.id).filter((b) => !used.includes(b)),
        weights: RARITY_ORDER.map((r) => (r === items[0].rarity ? 1 : 0)),
        res: items[3], bonus: true, ss: J + TT.spin, em: J + TT.emerge, v: TT.speed, cells: new Map(), off: 0, x: 0,
        ds: J + TT.brake, dd: TT.brakeDur, from: 0, to: 0, land: 0, stop: false, st: 0, ci: 0,
      });
    }
    this.fin = J + (this.trinca ? TT.finalPad : TL.finalPad);
    this.special = items.some((it, i) => it.rarity === 'legendary' && info[i].novo);
    this.end = this.fin + TL.endPad + (this.special ? TL.specialExtra : 0);
  }

  private cellAt(r: Reel, k: number): Cell {
    let c = r.cells.get(k);
    if (!c) { c = filler(r.bases, r.weights); r.cells.set(k, c); }
    return c;
  }

  step(s: Stage, dt: number): void {
    const tl = this.tl, t = tl.t;
    this.dim = Math.min(TL.dim, clamp01(t / TL.land) * TL.dim);
    // acelerou: o zumbido da faixa 3 para
    if (this.speed > 1 && this.stopHum) { this.stopHum(); this.stopHum = null; }

    // queda com rastro de brilho
    if (t < TL.land && Math.random() < 0.8) {
      const y = -10 + (s.floor + 10) * (t / TL.land) ** 2;
      s.parts.glint(s.cx + (Math.random() - 0.5) * 28, y - 14, Math.random() < 0.5 ? GOLD : '#ffffff');
    }
    tl.at(TL.land, () => {
      s.fx.kick(5);
      noise(0.3, 0.12);
      tone(70, 0.25, 'square', 0.07, -20);
      s.parts.dust(s.cx, s.floor, 22, 44);
    });
    // tremor que acelera: ticks cada vez mais próximos e agudos, moedas escapando
    if (t >= TL.land && t < TL.rumbleEnd && t >= this.nextRumble) {
      const p = (t - TL.land) / (TL.rumbleEnd - TL.land);
      this.nextRumble += TL.tickFrom - (TL.tickFrom - TL.tickTo) * p;
      tone(140 + p * 260, 0.05, 'square', 0.04);
      s.fx.kick(1 + p * 2.5);
      if (Math.random() < 0.6) s.parts.coin(s.cx + (Math.random() * 20 - 10), s.floor - 16, s.floor);
    }
    tl.at(TL.explode, () => {
      s.fx.kick(7);
      s.fx.flash('#ffffff', 1);
      this.lid = { x: s.cx, y: s.floor - 20, vx: 70, vy: -190, r: 0 };
      s.parts.spark(s.cx, s.floor - 16, 50, [GOLD, '#ffffff', '#ff8030'], 150, 150, 1.1);
      for (let i = 0; i < 16; i++) s.parts.coin(s.cx, s.floor - 16, s.floor, true);
      noise(0.5, 0.12);
      tone(160, 0.45, 'sawtooth', 0.05, 900);
    });
    if (this.lid) {
      const L = this.lid;
      L.vy += 420 * dt; L.x += L.vx * dt; L.y += L.vy * dt; L.r += 8 * dt;
    }

    this.reels.forEach((r, i) => {
      if (r.bonus) tl.at(r.em, () => {
        // a 4ª faixa sai do baú
        s.fx.kick(4);
        s.fx.flash(GOLD, 0.5);
        s.parts.spark(s.cx, s.floor - 16, 30, [GOLD, '#ffffff'], 120, 140, 0.9);
        for (let k = 0; k < 10; k++) s.parts.coin(s.cx, s.floor - 16, s.floor, true);
        tone(200, 0.4, 'sawtooth', 0.04, 800);
        noise(0.3, 0.08);
      }, 'emerge');
      if (t >= r.ss && t < r.ds) r.off += r.v * dt;
      tl.at(r.ds, () => {
        // frenagem easeOutCubic: distância = v·dur/3, arredondada pra próxima célula;
        // a célula de pouso (ainda fora da janela) recebe o resultado real
        r.from = r.off;
        r.land = Math.ceil((r.off + (r.v * r.dd) / 3) / TL.cell);
        r.to = r.land * TL.cell;
        r.cells.set(r.land, r.res);
        if (TL.nearMiss && i === 2 && r.res.rarity !== 'legendary') {
          r.cells.set(r.land + 1, filler(r.bases, [0, 0, 0, 0, 1]));
        }
        if (i >= 2 && this.speed === 1) this.stopHum = hum(70, 260, r.dd, 0.05);
      }, `brake${i}`);
      if (t >= r.ds && !r.stop) r.off = r.from + (r.to - r.from) * easeOutCubic(clamp01((t - r.ds) / r.dd));
      const ci = Math.floor(r.off / TL.cell + 0.5);
      if (ci !== r.ci) { r.ci = ci; if (t >= r.ss && !r.stop) tick(r.bonus ? TT.bonusTickHz : TL.tickHz[i]); }
      // pista: faixa que vai dar Lendário solta faíscas douradas nas laterais
      if (r.res.rarity === 'legendary' && !r.stop && t >= r.ds + r.dd * TL.hintFrom && Math.random() < 0.35) {
        s.parts.glint(r.x + (Math.random() < 0.5 ? -14 : 14), this.wy(s) + (Math.random() - 0.5) * 16, Math.random() < 0.5 ? GOLD : '#ffffff', -20, 0.4);
      }
      tl.at(r.ds + r.dd, () => {
        r.stop = true; r.off = r.to; r.st = t;
        if (i >= 2 && this.stopHum) { this.stopHum(); this.stopHum = null; }
        if (r.bonus) {
          for (let k = 0; k < 26; k++) s.parts.coin(r.x, this.wy(s), s.floor, true);
          for (let k = 0; k < 30; k++) s.parts.confetti(s.W, s.H);
          arp([523, 659, 784, 1047, 1319, 1568], 0.05, 0.05);
        }
        const rr = rIdx(r.res), rc = rCol(r.res), f = r.bonus ? TT.bonusStopHz : TL.stopHz[i];
        s.fx.kick(3 + rr * 0.6);
        s.parts.spark(r.x, this.wy(s), 18 + rr * 6, [rc, '#ffffff'], 90, 120, 0.8);
        s.fx.flash(rc, 0.25 + rr * 0.06);
        tone(f, 0.16, 'square', 0.06);
        if (rr >= 3) tone(f * 1.5, 0.16, 'square', 0.04, 0, 0.04);
        if (rr >= 4) { noise(0.25, 0.08); arp([f * 2, f * 2.5, f * 3], 0.05); }
      }, `stop${i}`);
    });
    // faixa 3 (e a do bônus): batida de coração durante a frenagem; na quase-trinca acelera
    this.reels.forEach((r, i) => {
      if (i < 2 || t < r.ds || t >= r.ds + r.dd) return;
      const beat = this.pair && i === 2 ? TL.pairHeartbeat : TL.heartbeat;
      tl.at(0, () => { tone(62, 0.12, 'sine', 0.14); tone(55, 0.1, 'sine', 0.11, 0, 0.13); }, `hb${i}_${Math.floor((t - r.ds) / beat)}`);
    });
    // quase-trinca: plim quando a faixa 2 para igual à 1
    if (this.pair) {
      const r1 = this.reels[1];
      tl.at(r1.ds + r1.dd + 0.15, () => {
        const f0 = rIdx(this.items[0]) >= 4 ? 659 : 523;
        tone(f0, 0.1, 'square', 0.04); tone(f0 * 1.5, 0.1, 'square', 0.03, 0, 0.08);
      }, 'pair');
    }
    // TRINCA: 3 pulsos (acorde subindo uma terça), depois o whoosh das faixas abrindo espaço
    if (this.trinca) {
      const rc = rCol(this.items[0]);
      TT.pulses.forEach((d, k) => tl.at(this.J + d, () => {
        const f0 = 523 * Math.pow(1.26, k);
        tone(f0, 0.14, 'square', 0.05); tone(f0 * 1.5, 0.14, 'square', 0.04); tone(f0 * 2, 0.14, 'triangle', 0.03);
        s.fx.kick(3 + k);
        s.fx.flash(rc, 0.3);
        if (k === 0) noise(0.25, 0.08);
        s.parts.spark(this.reels[k].x, this.wy(s), 16, [rc, '#ffffff'], 80, 100, 0.7);
      }, `pulse${k}`));
      tl.at(this.J + TT.slideAt, () => tone(260, 0.35, 'sawtooth', 0.03, 500), 'whoosh');
    }
    tl.at(this.fin, () => {
      s.fx.kick(6);
      s.fx.flash('#ffffff', 1);
      this.ring = t;
      for (let i = 0; i < 70; i++) s.parts.confetti(s.W, s.H);
      for (let i = 0; i < 24; i++) s.parts.coin(s.cx, s.floor - 16, s.floor, true);
      arp([523, 659, 784, 1047, 784, 1047, 1319], 0.08);
      noise(0.3, 0.06);
    });
    if (this.special) tl.at(this.fin + TL.secondWave, () => {
      s.fx.kick(6);
      s.fx.flash(GOLD, 0.9);
      this.ring2 = t;
      for (let i = 0; i < 60; i++) s.parts.confetti(s.W, s.H, true);
      arp([1047, 1319, 1568, 2093, 1568, 2093, 2637], 0.07, 0.05);
      noise(0.4, 0.07);
    });
  }

  /** linha da janela central das faixas */
  private wy(s: Stage): number { return s.floor - 70; }

  private strip(s: Stage, r: Reel, top: number, bot: number, alpha: number): void {
    const c = s.c, t = this.tl.t, w = TL.reelW, h = Math.round(bot - top), wy = this.wy(s);
    if (h < 2) return;
    top = Math.round(top);
    let x = Math.round(r.x);
    if (r.res.rarity === 'legendary' && !r.stop && t >= r.ds + r.dd * TL.hintFrom) x += Math.round((Math.random() - 0.5) * 2);
    const frame = r.stop ? rCol(r.res) : r.bonus ? '#ffe040' : GOLD;
    const R = (xx: number, yy: number, ww: number, hh: number, col: string): void => { c.fillStyle = col; c.fillRect(Math.round(xx), Math.round(yy), ww, hh); };
    c.globalAlpha = alpha;
    R(x - w / 2 - 1, top - 1, w + 2, h + 2, '#07060e');
    R(x - w / 2, top, w, h, frame);
    R(x - w / 2 + 1, top + 1, w - 2, h - 2, '#0b0a16');
    c.save();
    c.beginPath();
    c.rect(x - w / 2 + 1, top + 1, w - 2, h - 2);
    c.clip();
    R(x - w / 2 + 1, wy - 10, w - 2, 20, '#1d1a33'); // janela central
    let bounce = 0;
    if (r.stop) { const q = clamp01((t - r.st) / 0.35); bounce = Math.sin(q * Math.PI * 2) * (1 - q) * 4; }
    const off = r.off + bounce;
    const spd = t >= r.ss && !r.stop ? (t < r.ds ? 1 : 1 - easeOutCubic(clamp01((t - r.ds) / r.dd))) : 0;
    const k0 = Math.floor((off - (bot - wy)) / TL.cell) - 1, k1 = Math.ceil((off + (wy - top)) / TL.cell) + 1;
    for (let k = k0; k <= k1; k++) {
      const cy = wy + off - k * TL.cell;
      if (cy < top - 12 || cy > bot + 12) continue;
      const it = this.cellAt(r, k);
      const rc = rCol(it);
      c.globalAlpha = alpha * 0.22;
      R(x - 9, cy - 9, 18, 18, rc);
      if (spd > 0.4) { c.globalAlpha = alpha * 0.35; drawItem(c, it, x, cy - 6, IS); } // motion blur
      c.globalAlpha = alpha;
      drawItem(c, it, x, cy, IS, r.stop && k === r.land ? { outline: rc } : {});
    }
    c.restore();
    c.globalAlpha = alpha;
    // setinhas da janela central
    R(x - w / 2 - 4, wy - 2, 2, 5, frame); R(x - w / 2 - 2, wy - 1, 1, 3, frame);
    R(x + w / 2 + 2, wy - 2, 2, 5, frame); R(x + w / 2 + 1, wy - 1, 1, 3, frame);
    if (r.stop) { const q = clamp01((t - r.st) / 0.4); c.globalAlpha = alpha * (1 - q) * 0.8 * s.fx.flashScale; R(x - w / 2, top, w, h, '#ffffff'); }
    c.globalAlpha = 1;
  }

  draw(s: Stage): void {
    const c = s.c, t = this.tl.t, fin = t >= this.fin, wy = this.wy(s);
    const P = CHEST_FX.tiers.legendary, CF = CHEST_FX.confetti;
    // fundo do lendário inédito: 18 raios coloridos girando + estrelas cruzando
    if (fin && this.special) {
      const q = clamp01((t - this.fin) / 0.6);
      for (let j = 0; j < 18; j++) rays(c, s.cx, wy, 1, Math.max(s.W, s.H), t * 0.35 + (j * Math.PI * 2) / 18, CF[j % CF.length], 0.13 * q, 0.09);
      c.fillStyle = '#ffffff';
      for (let j = 0; j < 14; j++) {
        const sx = ((j * 53 + t * 90 * (1 + (j % 3))) % (s.W + 40)) - 20, sy = (j * 29) % Math.max(1, s.floor);
        c.fillRect(Math.round(sx), sy, 4 + (j % 3) * 2, 1);
      }
    }
    let y = s.floor;
    if (t < TL.land) y = -10 + (s.floor + 10) * (t / TL.land) ** 2;
    const rum = t >= TL.land && t < TL.rumbleEnd ? (t - TL.land) / (TL.rumbleEnd - TL.land) : 0;
    const jx = rum ? Math.round((Math.random() - 0.5) * 2 * (1 + rum * 3)) : 0;
    const open = t >= TL.explode;
    if (t >= TL.land) rays(c, s.cx, s.floor - 16, 12, 220, t * 0.4, GOLD, open ? 0.08 : 0.09 * rum);
    if (open) beams(c, s.cx, s.floor - 15, GOLD, 0.2, t, 170);
    else if (rum) glow(c, s.cx, s.floor - 16, 20 + rum * 25, GOLD, 0.5 * rum);
    drawChest(c, s.cx + jx, y, 'legendary', open, open ? 1 : rum, GOLD, 1, 1, !open);
    if (this.lid) {
      const L = this.lid;
      c.save();
      c.translate(Math.round(L.x), Math.round(L.y));
      c.rotate(L.r);
      c.fillStyle = '#120a06'; c.fillRect(-16, -6, 32, 12);
      c.fillStyle = P.l; c.fillRect(-15, -5, 30, 10);
      c.fillStyle = P.m; c.fillRect(-12, -5, 3, 10); c.fillRect(9, -5, 3, 10);
      c.restore();
    }
    if (open) {
      // faixas saem da boca do baú, crescem pra cima e abrem em 3 colunas
      const p = easeOutCubic(clamp01((t - TL.explode) / TL.reelsOut));
      const fade = fin ? clamp01(1 - (t - this.fin) / 0.3) : 1;
      const J = this.J, trc = rCol(this.items[0]), lblY = s.floor - 121;
      // trinca: as 3 faixas deslizam pra abrir espaço pra 4ª
      const sl = this.trinca ? easeOutCubic(clamp01((t - J - TT.slideAt) / TT.slideDur)) : 0;
      const r1 = this.reels[1], pairOn = this.pair && r1.stop && t < J;
      this.reels.forEach((r, i) => {
        if (r.bonus) r.x = s.cx + TT.xs[3] * easeOutCubic(clamp01((t - r.em) / TT.emergeDur));
        else r.x = s.cx + ((i - 1) * TL.reelGap + (TT.xs[i] - (i - 1) * TL.reelGap) * sl) * p;
      });
      // feixes (atrás das faixas): quase-trinca liga 1–2; trinca liga as 3
      if (pairOn && fade > 0) {
        c.globalAlpha = 0.45 + 0.35 * Math.sin(t * 14);
        c.fillStyle = trc; c.fillRect(Math.round(this.reels[0].x), wy - 1, Math.round(r1.x - this.reels[0].x), 2);
        c.globalAlpha = 1;
      }
      if (this.trinca && t >= J + TT.pulses[0] && fade > 0) {
        const x0 = Math.round(this.reels[0].x), x2 = Math.round(this.reels[2].x);
        c.globalAlpha = (0.55 + 0.45 * Math.sin(t * 20)) * fade;
        c.fillStyle = trc; c.fillRect(x0, wy - 2, x2 - x0, 4);
        c.fillStyle = '#ffffff'; c.fillRect(x0, wy - 1, x2 - x0, 2);
        c.globalAlpha = 1;
      }
      this.reels.forEach((r, i) => {
        if (r.bonus && t < r.em) return;
        const pp = r.bonus ? easeOutCubic(clamp01((t - r.em) / TT.emergeDur)) : p;
        if (fade > 0) this.strip(s, r, s.floor - 18 - 96 * pp, s.floor - 18 - 8 * pp, fade);
        if (pp < 1 || fin) return;
        if (r.bonus) s.txt('BÔNUS', r.x, lblY, 3.5, '#ffe040');
        else if (this.trinca && t >= J + TT.pulses[0]) { /* o título da trinca toma o lugar dos rótulos */ }
        else if (i === 2 && pairOn) { if (Math.floor(t * 6) % 2) s.txt('FALTA 1!', r.x, lblY, 3.5, trc); }
        else s.txt(TL.labels[i], r.x, lblY, 3.5, '#d8d4ea');
      });
      if (this.trinca && !fin) {
        // 3 pulsos: as janelas piscam em branco
        for (const d of TT.pulses) {
          if (t < J + d || t - J - d >= 0.1) continue;
          c.globalAlpha = 0.6 * s.fx.flashScale; c.fillStyle = '#ffffff';
          for (let i = 0; i < 3; i++) c.fillRect(Math.round(this.reels[i].x - 12), wy - 10, 24, 20);
          c.globalAlpha = 1;
        }
        if (t >= J + TT.pulses[0]) {
          // só "TRINCA!", em dourado, ondulando
          const word = 'TRINCA!', n = word.length;
          for (let j = 0; j < n; j++) {
            s.txt(word[j], s.cx + (j - (n - 1) / 2) * 8, lblY + Math.sin(t * 8 + j * 0.7) * 1.5, 7, GOLD);
          }
        }
      }
    }
    if (!fin) return;

    const q = t - this.fin;
    for (const rg of [this.ring, this.ring2]) {
      if (rg === null) continue;
      const rq = clamp01((t - rg) / 0.6);
      if (rq >= 1) continue;
      c.globalAlpha = 1 - rq;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(s.cx, wy, rq * 220, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }
    this.shown = [];
    this.reels.forEach((r, i) => {
      const it = r.res, info = this.info[i], rc = rCol(it), p = clamp01(q / 0.35);
      const x = s.cx + (this.trinca ? TT.xs[i] : (i - 1) * TL.reelGap), yy = wy - 12 * easeOutCubic(p);
      const hero = (this.special && it.rarity === 'legendary' && info.novo) || r.bonus;
      if (r.bonus) {
        // moldura dourada pulsando em volta da coluna do bônus
        c.globalAlpha = 0.6 + 0.4 * Math.sin(t * 8);
        c.fillStyle = '#ffe040';
        const fx = Math.round(x - 32), top = s.floor - 106, h = 83;
        c.fillRect(fx, top, 64, 1); c.fillRect(fx, top + h - 1, 64, 1);
        c.fillRect(fx, top, 1, h); c.fillRect(fx + 63, top, 1, h);
        c.globalAlpha = 1;
        if (q > 0.25) s.txt('BÔNUS NV MÁX', x, s.floor - 18, 3.5, '#ffe040');
      }
      if (rIdx(it) >= 3) rays(c, x, yy, 8, hero ? 70 : 50, t * 0.8 * (i % 2 ? 1 : -1), rc, hero ? 0.28 : 0.16);
      glow(c, x, yy, hero ? 30 : 22, rc, 0.5);
      drawItem(c, it, x, yy + Math.sin(t * 3 + i), IS * (q < 0.1 ? 3 : 2), { outline: rc });
      this.shown.push({ item: it, info, x, y: yy });
      if (q <= 0.25) return;
      const [d, dc] = deltaText(info);
      const [name, suf] = splitName(it);
      badge(s, info, x, yy - 22, t);
      s.txt(`${CHEST_RARITY[rIdx(it)].name} NV${it.ilvl}`, x, s.floor - 54, 4, rc);
      s.txt(name, x, s.floor - 44, 5, '#ffffff');
      s.txt(suf, x, s.floor - 36, 3.5, '#d8d4ea');
      s.txt(d, x, s.floor - 27, 3.5, dc);
    });
    if (q > 0.15) {
      // trinca: "TRINCA ÉPICA!"; senão o nome da raridade mais alta que veio ("ÉPICO!")
      const top = this.items.reduce((m, it) => (rIdx(it) > rIdx(m) ? it : m), this.items[0]);
      const word = this.special ? 'LENDÁRIO INÉDITO!'
        : this.trinca ? `TRINCA ${TRINCA_NAME[this.items[0].rarity]}!` : `${CHEST_RARITY[rIdx(top)].name}!`;
      const n = word.length, gap = this.special ? 9 : 10, size = this.special ? 7.5 : 9;
      const hi = Math.floor((t * 12) % (n + 6)); // brilho passando letra por letra
      const ty = Math.max(10, s.floor - 116);
      for (let j = 0; j < n; j++) {
        const col = this.special ? CF[(j + Math.floor(t * 8)) % CF.length] : j === hi ? '#ffffff' : rCol(top);
        s.txt(word[j], s.cx + (j - (n - 1) / 2) * gap, ty + Math.sin(t * 6 + j * 0.6) * 2, size, j === hi ? '#ffffff' : col);
      }
    }
  }
}
