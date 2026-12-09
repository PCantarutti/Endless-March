// ─────────────────────────────────────────────────────────────────────────────
// Baús do Roguelike com a MESMA animação do idle (ui/chestAnims.ts): um palco
// próprio (canvas de pixel + canvas de texto por cima do jogo) que toca uma
// abertura e chama `onDone` quando ela acaba (clique acelera; no fim, fecha).
// Os itens da run viram ItemInstance só pra desenhar (base, conjunto, raridade).
// ─────────────────────────────────────────────────────────────────────────────

import { CHEST_FX } from '../config/chests';
import type { ChestItemInfo, ItemInstance, Rarity } from '../core/types';
import { RARITY_ORDER } from '../core/types';
import { Particles, ScreenFx } from '../ui/chestFx';
import { CommonAnim, LegendaryAnim, RareAnim, type ChestAnim, type Stage } from '../ui/chestAnims';
import { type RunItem, itemPower } from './items';

/** Item da run em forma de ItemInstance (só pra animação). */
function asInstance(it: RunItem, act: number): ItemInstance {
  return {
    id: it.uid, base: it.base, set: it.set, slot: it.slot, ilvl: act * 10, rarity: it.rarity,
    mainStat: { stat: 'damage', value: 0 }, affixes: [], locked: false,
  };
}

/** Comparação com o que está vestido no mesmo lugar ("+12 PODER"). */
function infoOf(it: RunItem, worn: RunItem | undefined): ChestItemInfo {
  const delta = Math.round(itemPower(it) - (worn ? itemPower(worn) : 0));
  return { novo: false, po: 0, stat: 'power', delta, melhor: delta > 0 };
}

export type ChestTierRun = 'common' | 'rare' | 'legendary';

export class RogueChestPlayer implements Stage {
  private px = document.createElement('canvas');
  private tx = document.createElement('canvas');
  c = this.px.getContext('2d')!;
  private o = this.tx.getContext('2d')!;
  private Z = 2;
  private s = 1;
  W = 0;
  H = 0;
  floor = 0;
  cx = 0;
  ceiling = 0;
  fx = new ScreenFx();
  parts = new Particles();
  mouse: { x: number; y: number } | null = null;
  private anim: ChestAnim | null = null;
  private done: (() => void) | null = null;
  private idleEnd = 0;
  private last = 0;
  private shake: [number, number] = [0, 0];

  constructor(private flash: () => number) {
    for (const cv of [this.px, this.tx]) {
      cv.className = 'chest-overlay rg-chest-overlay';
      cv.hidden = true;
      document.body.appendChild(cv);
    }
    this.px.classList.add('pixel');
    window.addEventListener('pointerdown', (e) => {
      const a = this.anim;
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      if (a.tl.t < a.end) { if (a.tl.t >= CHEST_FX.speedUpDelay) a.speed = CHEST_FX.speedUp; }
      else this.finish();
    }, true);
    window.addEventListener('pointermove', (e) => { this.mouse = { x: e.clientX / this.s, y: e.clientY / this.s }; });
  }

  /** cosmético: matiz dos baús (graus) */
  hue = 0;

  get playing(): boolean { return !!this.anim; }

  /**
   * Toca a abertura. common/rare: 1 item; legendary: 3 itens (4 = trinca, a
   * 4ª faixa bônus). `worn` compara com o vestido (texto "+X PODER").
   */
  play(tier: ChestTierRun, items: RunItem[], act: number, worn: (it: RunItem) => RunItem | undefined, onDone: () => void): void {
    const inst = items.map((it) => asInstance(it, act));
    const info = items.map((it) => infoOf(it, worn(it)));
    this.anim = tier === 'legendary' ? new LegendaryAnim(inst, info)
      : tier === 'rare' ? new RareAnim(inst[0], info[0]) : new CommonAnim(inst[0], info[0]);
    this.done = onDone;
    this.idleEnd = 0;
    this.last = 0;
    for (const cv of [this.px, this.tx]) cv.hidden = false;
    this.px.style.filter = this.hue ? `hue-rotate(${this.hue}deg)` : '';
    requestAnimationFrame((t) => this.frame(t));
  }

  private finish(): void {
    this.anim = null;
    for (const cv of [this.px, this.tx]) cv.hidden = true;
    const d = this.done;
    this.done = null;
    d?.();
  }

  private layout(): boolean {
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    if (!game) return false;
    const r = game.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.s = Math.max(1, Math.min(4, Math.floor((r.width * dpr) / CHEST_FX.stageWidth))) / dpr;
    this.Z = this.s * dpr;
    const W = Math.ceil(innerWidth / this.s), H = Math.ceil(innerHeight / this.s);
    if (W !== this.W || H !== this.H) {
      this.W = W; this.H = H;
      this.px.width = W; this.px.height = H;
      this.px.style.width = `${W * this.s}px`; this.px.style.height = `${H * this.s}px`;
      this.tx.width = Math.round(W * this.Z); this.tx.height = Math.round(H * this.Z);
      this.tx.style.width = this.px.style.width; this.tx.style.height = this.px.style.height;
    }
    // o palco fica no meio da janela de combate
    this.cx = Math.round((r.left + r.width / 2) / this.s);
    const stageTop = r.top / this.s + (r.height / this.s - CHEST_FX.stageHeight) / 2;
    this.floor = Math.round(stageTop + CHEST_FX.stageFloor);
    this.ceiling = Math.round((document.getElementById('hud-root')?.getBoundingClientRect().bottom ?? 0) / this.s);
    return true;
  }

  txt(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center'): void {
    const o = this.o, Z = this.Z;
    o.font = `${Math.round(size * Z)}px "Press Start 2P", monospace`;
    o.textAlign = align;
    o.textBaseline = 'middle';
    const X = (x + this.shake[0]) * Z, Y = (y + this.shake[1]) * Z, d = Math.max(1, size * Z * 0.14);
    o.fillStyle = '#07060e';
    o.fillText(s, X + d, Y + d);
    o.fillStyle = color;
    o.fillText(s, X, Y);
  }

  private frame(now: number): void {
    const a = this.anim;
    if (!a) return;
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(CHEST_FX.maxDt, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    if (!this.layout()) return;
    this.parts.update(dt);
    this.fx.flashScale = this.flash();
    this.fx.update(dt);
    const adt = dt * a.speed;
    a.tl.t += adt;
    a.step(this, adt);
    this.fx.dim = this.fx.dimTarget = a.dim;
    if (a.tl.t >= a.end) {
      a.speed = 1;
      this.idleEnd += dt;
      if (this.idleEnd >= a.autoClose) { this.finish(); return; }
    }
    const c = this.c;
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    this.o.clearRect(0, 0, this.tx.width, this.tx.height);
    this.shake = this.fx.offset();
    c.translate(...this.shake);
    if (this.fx.dim > 0) {
      c.fillStyle = `rgba(0,0,0,${this.fx.dim})`;
      c.fillRect(-10, -10, this.W + 20, this.H + 20);
    }
    a.draw(this);
    this.parts.draw(c);
    if (this.fx.flashA > 0) {
      c.globalAlpha = this.fx.flashA;
      c.fillStyle = this.fx.flashColor;
      c.fillRect(-10, -10, this.W + 20, this.H + 20);
      c.globalAlpha = 1;
    }
  }
}

/** Raridades do baú do chefe: as 3 faixas; `trinca` força as 3 iguais (+ a 4ª bônus). */
export function bossRarities(roll: () => number, weights: Record<Rarity, number>, trinca: boolean): Rarity[] {
  const pick = (): Rarity => {
    const total = RARITY_ORDER.reduce((n, r) => n + (weights[r] ?? 0), 0);
    let x = roll() * total;
    for (const r of RARITY_ORDER) { x -= weights[r] ?? 0; if (x < 0) return r; }
    return 'rare';
  };
  if (trinca) { const r = pick(); return [r, r, r, r]; }
  return [pick(), pick(), pick()];
}
