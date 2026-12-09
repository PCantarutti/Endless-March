// ─────────────────────────────────────────────────────────────────────────────
// Palco dos baús: overlay de tela inteira por cima da janela de combate.
//  - canvas de pixel art em baixa resolução (escala inteira, sem suavização)
//  - canvas de texto em resolução cheia (Press Start 2P)
// Os baús fechados (core.state.closedChests) caem do topo da tela nas
// LATERAIS da janela de combate e se amontoam com física (chestPile.ts).
// O teto da janela é o chão do palco das animações de abertura.
// O overlay não captura cliques: um listener na janela testa os baús.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { CHEST_FX, CHEST_TIMING, type ChestTier } from '../config/chests';
import type { ChestItemInfo, ChestKind, ItemInstance } from '../core/types';
import { chestIcon } from './pixelIcons';
import { Particles, ScreenFx, clamp01, drawItem, preloadItem } from './chestFx';
import { ChestPile } from './chestPile';
import { CommonAnim, IS, LegendaryAnim, RareAnim, rCol, rIdx, type ChestAnim, type Stage } from './chestAnims';
import { EsteiraAnim, LevaAnim, type Opened } from './chestMass';
import { MaquinaAnim, MesaAnim, type LegendRow } from './chestLegendMass';
import { tick, tone } from './audio';

const PILE = CHEST_FX.pile;

/** Baú da pilha sob o cursor. */
type PileHit = { id: string; tier: ChestTier; x: number; y: number };

/** Item voando até a mochila (bezier quadrática, easeInCubic). */
interface Flight { item: ItemInstance; info: ChestItemInfo; x0: number; y0: number; t: number }

/** O que o palco precisa do HUD. */
export interface BagHud {
  /** itens que chegaram (ids); o HUD só conta os que ficaram no inventário */
  bagArrive(ids: readonly string[]): void;
  bagPoint(): { x: number; y: number };
}

export class ChestStage implements Stage {
  private px = document.createElement('canvas');
  private tx = document.createElement('canvas');
  c = this.px.getContext('2d')!;
  private o = this.tx.getContext('2d')!;
  /** pixels do monitor por pixel lógico */
  private Z = 2;
  /** px CSS por pixel lógico */
  private s = 1;
  W = 0;
  H = 0;
  floor = 0;
  cx = 0;
  ceiling = 0;
  private pile: ChestPile;
  fx = new ScreenFx();
  parts = new Particles();
  private anim: ChestAnim | null = null;
  /** segundos desde que a animação terminou (auto-fechar) */
  private idleEnd = 0;
  private shakeOff: [number, number] = [0, 0];
  private last = 0;
  private wasBusy = true;
  mouse: { x: number; y: number } | null = null;
  /** lotes de baús (ids) esperando a esteira atual terminar */
  private queue: string[][] = [];
  private holdTimer = 0;
  private bar = document.createElement('div');
  /** tela pequena: botão-baú com menu (no lugar da pilha e da barra) */
  private fab = document.createElement('div');
  private smallMq = window.matchMedia(CHEST_FX.smallScreen);
  small = false;
  private flights: Flight[] = [];
  /** baús clicados em sequência, esperando pickWindow pra abrir juntos */
  private picked: string[] = [];
  private pickT = 0;
  /** Shift + botão esquerdo arrastando: marca baús ao passar; abre ao soltar Shift */
  private sweep = false;
  /** abertura em curso veio do "abrir sozinho" */
  private autoRun = false;
  private autoWait = 0;
  /** 0..1: escurecimento dos baús no teto enquanto uma abertura toca */
  private focus = 0;

  constructor(private core: GameCore, private toast: (msg: string) => void, private hud: BagHud) {
    this.pile = new ChestPile(this.parts);
    // aba visível: a abertura automática passa pelo palco (com animação)
    const syncAuto = (): void => { core.uiChestOpen = !document.hidden; };
    syncAuto();
    document.addEventListener('visibilitychange', syncAuto);
    for (const cv of [this.px, this.tx]) {
      cv.className = 'chest-overlay';
      document.body.appendChild(cv);
    }
    this.px.classList.add('pixel');
    window.addEventListener('pointerdown', (e) => this.onPointer(e), true);
    window.addEventListener('pointermove', (e) => {
      this.mouse = { x: e.clientX / this.s, y: e.clientY / this.s };
      this.pile.drag(e.clientX / this.s, e.clientY / this.s);
      if (this.sweep && e.buttons & 1) {
        const g = this.hit(e.clientX, e.clientY);
        if (g) this.pick(g);
      }
      document.body.classList.toggle('chest-hover', !!this.hit(e.clientX, e.clientY));
    });
    // roda do mouse: a grade da esteira rola (a página não)
    window.addEventListener('wheel', (e) => {
      if (this.anim?.wheel?.(e.deltaY, e.clientX / this.s, e.clientY / this.s)) e.preventDefault();
    }, { passive: false });
    const stopHold = (): void => {
      clearTimeout(this.holdTimer);
      this.pile.release();
      document.body.classList.remove('chest-grab');
    };
    // botão direito em cima de um baú: agarra (sem menu do navegador)
    window.addEventListener('contextmenu', (e) => {
      if (this.pile.holding || this.hit(e.clientX, e.clientY)) e.preventDefault();
    });
    // soltou Shift (ou perdeu o foco): abre os baús marcados na varredura
    const endSweep = (): void => {
      if (!this.sweep) return;
      this.sweep = false;
      this.flushPicked();
    };
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') endSweep(); });
    window.addEventListener('blur', endSweep);
    window.addEventListener('pointerup', stopHold);
    window.addEventListener('pointercancel', stopHold);
    // abrir em massa: comuns primeiro, raros no fim; lendários num lote próprio
    // (1 = lendário normal, até mesaMax = MESA, mais = MÁQUINA)
    this.bar.className = 'chest-bar';
    this.bar.innerHTML = `
      <button data-k="common">${chestIcon('common', 12)} Comuns <b></b></button>
      <button data-k="rare">${chestIcon('rare', 12)} Raros <b></b></button>
      <button data-k="all" class="gold">Abrir todos <b></b></button>
      <button data-k="legendary">${chestIcon('legendary', 12)} Lendários <b></b></button>`;
    this.bar.addEventListener('click', (e) => {
      const k = (e.target as HTMLElement).closest('button')?.dataset.k as 'common' | 'rare' | 'all' | 'legendary' | undefined;
      if (k) this.openMany(k);
    });
    document.body.appendChild(this.bar);

    // tela pequena: um baú-botão dentro da janela de combate; hover (ou toque) abre o menu
    this.fab.className = 'chest-fab';
    this.fab.innerHTML = `
      <button class="chest-fab-btn" aria-label="Baús">${chestIcon('common', 24)}<span class="badge"></span></button>
      <div class="chest-fab-menu">
        <button data-k="common">${chestIcon('common', 12)} Comuns <b></b></button>
        <button data-k="rare">${chestIcon('rare', 12)} Raros <b></b></button>
        <button data-k="all" class="gold">Todos <b></b></button>
        <button data-k="legendary">${chestIcon('legendary', 12)} Lendários <b></b></button>
      </div>`;
    this.fab.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (!btn) return;
      if (btn.classList.contains('chest-fab-btn')) { this.fab.classList.toggle('open'); return; }
      this.fab.classList.remove('open');
      const k = btn.dataset.k;
      if (k) this.openMany(k as 'common' | 'rare' | 'all' | 'legendary');
    });
    document.body.appendChild(this.fab);
    requestAnimationFrame((t) => this.frame(t));
  }

  // ── layout ────────────────────────────────────────────────────────────────

  private layout(): boolean {
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    if (!game) return false;
    const r = game.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // tela pequena OU modo compacto: visual compacto + botão-baú + palco na janela
    this.small = this.smallMq.matches || this.core.state.settings.compact;
    document.body.classList.toggle('small-ui', this.small);
    document.body.classList.toggle('small-screen', this.smallMq.matches);
    if (this.small) {
      // o palco inteiro (320x180) cabe dentro da janela de combate; pixel inteiro
      // de monitor quando dá, senão fracionário (tela minúscula)
      const fit = Math.min(r.width / CHEST_FX.stageWidth, r.height / CHEST_FX.stageHeight);
      const z = Math.floor(fit * dpr);
      this.s = z >= 1 ? z / dpr : fit;
    } else {
      this.s = Math.max(1, Math.min(4, Math.floor((r.width * dpr) / CHEST_FX.stageWidth))) / dpr;
    }
    this.Z = this.s * dpr;
    const W = Math.ceil(innerWidth / this.s), H = Math.ceil(innerHeight / this.s);
    if (W !== this.W || H !== this.H) {
      this.W = W; this.H = H;
      this.px.width = W; this.px.height = H;
      this.px.style.width = `${W * this.s}px`; this.px.style.height = `${H * this.s}px`;
      this.tx.width = Math.round(W * this.Z); this.tx.height = Math.round(H * this.Z);
      this.tx.style.width = this.px.style.width; this.tx.style.height = this.px.style.height;
    }
    const frame = 8; // moldura (box-shadow) da janela de combate
    this.cx = Math.round((r.left + r.width / 2) / this.s);
    if (this.small) {
      // palco centralizado na janela; nada sobe além do topo dela
      const stageTop = r.top / this.s + (r.height / this.s - CHEST_FX.stageHeight) / 2;
      this.floor = Math.round(stageTop + CHEST_FX.stageFloor);
      this.ceiling = Math.round(r.top / this.s);
      this.fab.style.left = `${r.left + 6}px`; // canto esquerdo: o direito é dos toasts
      this.fab.style.top = `${r.top + 6}px`;
      return true;
    }
    this.floor = Math.round((r.top - frame) / this.s);
    this.ceiling = Math.round((document.getElementById('hud-root')?.getBoundingClientRect().bottom ?? 0) / this.s);
    // a janela de combate é sólida (baú para no teto dela); chão na base dela
    this.pile.setBins({
      x0: Math.floor((r.left - frame) / this.s), x1: Math.ceil((r.right + frame) / this.s),
      top: this.floor, floor: Math.round((r.bottom + frame) / this.s), W, ceiling: this.ceiling,
    });
    this.bar.style.left = `${r.left + r.width / 2}px`;
    this.bar.style.top = `${Math.min(r.bottom + frame + 6, innerHeight - this.bar.offsetHeight - 4)}px`;
    return true;
  }

  private drawPile(): void {
    if (this.small) return;
    this.pile.draw(this.c, this.focus, this.picked);
    if (this.pile.extra > 0) {
      const t = this.pile.topLeft();
      this.txt(`+${this.pile.extra}`, t.x, t.y, 5, '#ffe040');
    }
  }

  // ── cliques ───────────────────────────────────────────────────────────────

  private hit(cx: number, cy: number): PileHit | null {
    if (this.small) return null;
    return this.pile.hit(cx / this.s, cy / this.s);
  }

  /** Área do palco (px CSS): baú + item subindo + textos embaixo. */
  private inStage(cx: number, cy: number): boolean {
    const x = cx / this.s, y = cy / this.s;
    return Math.abs(x - this.cx) <= (this.anim?.halfW ?? 70) && y >= this.floor - 135 && y <= this.floor + 45;
  }

  private onPointer(e: PointerEvent): void {
    if (document.querySelector('.modal-overlay:not([hidden])')) return; // modal aberto por cima
    if (e.button === 2) {
      const g = this.hit(e.clientX, e.clientY);
      if (g && this.pile.grab(g.id, e.clientX / this.s, e.clientY / this.s)) {
        e.preventDefault();
        e.stopPropagation();
        document.body.classList.add('chest-grab');
      }
      return;
    }
    if (e.button === 0 && e.shiftKey && !this.small) {
      // varredura: marca o baú embaixo e os que o mouse cruzar. Fora de baú
      // o clique segue normal (shift+clique na interface continua funcionando)
      this.sweep = true;
      const g = this.hit(e.clientX, e.clientY);
      if (g) {
        e.preventDefault();
        e.stopPropagation();
        this.pick(g);
        return;
      }
    }
    const a = this.anim;
    if (a) {
      // durante a animação: clique acelera; no fim, fecha. Escurecida (raro+)
      // a tela toda é do palco; senão só o palco e a pilha.
      if (!(this.dimOf(a) > 0 || this.inStage(e.clientX, e.clientY) || this.hit(e.clientX, e.clientY))) return;
      e.preventDefault();
      e.stopPropagation();
      if (a.tl.t < a.end) {
        // começo da animação: ignora (clique de marcar baú que escapou pra tela)
        if (a.speed === 1 && a.tl.t < CHEST_FX.speedUpDelay) return;
        a.speed = CHEST_FX.speedUp;
        if (a.skipToSummary) {
          clearTimeout(this.holdTimer);
          this.holdTimer = window.setTimeout(() => a.skipToSummary?.(), CHEST_TIMING.mass.holdSkip * 1000);
        }
      } else {
        const p = this.hit(e.clientX, e.clientY);
        if (p) this.pick(p); // fim + clique noutro baú: envia os itens e já abre
        else this.close();
      }
      return;
    }
    const p = this.hit(e.clientX, e.clientY);
    if (!p) return;
    e.preventDefault();
    e.stopPropagation();
    this.pick(p);
  }

  /** Clique num baú: marca e espera pickWindow por mais cliques (comuns/raros
   *  viram LEVA; lendários viram MESA/MÁQUINA, num lote à parte). */
  private pick(p: PileHit): void {
    this.autoRun = false;
    if (this.picked.includes(p.id)) return;
    this.picked.push(p.id);
    this.pickT = 0;
    this.pile.hop(p.id);
    tick(800 + this.picked.length * 70);
  }

  /** Abre os baús marcados: 1 = animação normal, até levaMax = LEVA, mais = ESTEIRA. */
  private flushPicked(): void {
    if (!this.picked.length) return;
    const ids = this.picked;
    this.picked = [];
    this.startIds(ids);
  }

  /** Abre de verdade (core sorteia e aplica) e só então anima o resultado. */
  private open(p: PileHit): void {
    this.close(false);
    const res = this.core.openChest(p.id, { deferDust: true, deferItems: true });
    if (!res.ok) {
      this.toast(res.reason === 'full' ? 'Inventário cheio — baú não abriu' : 'Baú não encontrado');
      return;
    }
    res.items.forEach(preloadItem);
    this.anim = this.tame(p.tier === 'legendary' ? new LegendaryAnim(res.items, res.info)
      : p.tier === 'rare' ? new RareAnim(res.items[0], res.info[0])
        : new CommonAnim(res.items[0], res.info[0]));
    this.idleEnd = 0;
  }

  /** Botões de abrir em massa. "Todos" = comuns + raros (comuns primeiro);
   *  "Lendários" = todos os lendários (1, MESA ou MÁQUINA). */
  openMany(which: 'common' | 'rare' | 'all' | 'legendary'): void {
    this.autoRun = false;
    const pick = (k: ChestKind): string[] => this.core.state.closedChests.filter((c) => c.kind === k).map((c) => c.id);
    if (which === 'legendary') { this.startIds(pick('legendary')); return; }
    this.startIds([...(which !== 'rare' ? pick('common') : []), ...(which !== 'common' ? pick('rare') : [])]);
  }

  /** Enfileira os baús: um lote de comuns/raros (normal, LEVA ou ESTEIRA) e,
   *  depois, um lote de lendários (normal, MESA ou MÁQUINA). */
  private startIds(ids: string[]): void {
    if (!ids.length) return;
    this.close(false);
    const kindOf = (id: string): ChestKind | undefined => this.core.state.closedChests.find((c) => c.id === id)?.kind;
    const rest = ids.filter((id) => kindOf(id) !== 'legendary'), leg = ids.filter((id) => kindOf(id) === 'legendary');
    this.queue = [rest, leg].filter((q) => q.length);
    this.nextBatch();
  }

  /** Abre o próximo lote no core (loot decidido aqui) e anima. */
  private nextBatch(): void {
    const ids = this.queue.shift();
    if (!ids) return;
    const opened: Opened[] = [], legRows: LegendRow[] = [];
    for (const id of ids) {
      const kind = this.core.state.closedChests.find((c) => c.id === id)?.kind;
      if (!kind) continue;
      const res = this.core.openChest(id, { deferDust: true, deferItems: true });
      if (!res.ok) {
        if (res.reason === 'full') { this.toast('Inventário cheio — o resto dos baús ficou fechado'); this.queue = []; break; }
        continue;
      }
      res.items.forEach(preloadItem);
      if (kind === 'legendary') legRows.push({ items: res.items, info: res.info });
      else opened.push({ kind, item: res.items[0], info: res.info[0] });
    }
    if (legRows.length) {
      const n = legRows.length;
      this.anim = this.tame(n === 1 ? new LegendaryAnim(legRows[0].items, legRows[0].info)
        : n <= CHEST_TIMING.legendMass.mesaMax ? new MesaAnim(legRows) : new MaquinaAnim(legRows));
    } else if (opened.length) {
      const one = opened[0];
      this.anim = this.tame(opened.length > CHEST_TIMING.mass.levaMax ? new EsteiraAnim(opened)
        : opened.length > 1 ? new LevaAnim(opened)
          : one.kind === 'rare' ? new RareAnim(one.item, one.info) : new CommonAnim(one.item, one.info));
    } else return;
    this.idleEnd = 0;
  }

  private dimOf(a: ChestAnim): number { return a.noDim ? 0 : a.dim; }

  /** Abertura automática: não escurece a tela e fecha logo depois do fim. */
  private tame(a: ChestAnim): ChestAnim {
    if (!this.autoRun) return a;
    a.noDim = true;
    a.autoClose = Math.min(a.autoClose, CHEST_TIMING.auto.autoClose);
    return a;
  }

  /** "Abrir sozinho" com a aba visível: junta os baús que caíram e anima.
   *  Comuns+raros viram uma abertura (normal/LEVA/ESTEIRA); lendários, outra
   *  (normal/MESA/MÁQUINA). */
  private stepAuto(dt: number): void {
    const A = CHEST_TIMING.auto, chests = this.core.state.closedChests;
    if (!this.core.state.automation.autoOpenChests || this.anim || this.picked.length || !chests.length
      || document.querySelector('.modal-overlay:not([hidden])')) {
      if (this.autoWait > 0) this.autoWait = 0;
      return;
    }
    if ((this.autoWait += dt) < A.delay) return;
    this.autoWait = 0;
    this.autoRun = true;
    this.startIds(chests.map((c) => c.id));
    if (!this.anim) { this.autoRun = false; this.autoWait = -A.retry; } // inventário cheio: espera
  }

  /** Fecha: cada item exibido voa até a mochila (máx. fly.max, os mais raros
   *  primeiro); o resto (e o que não estava na tela) chega direto. O pó de
   *  cada item entra quando ele chega. chain: puxa o próximo lote da fila. */
  private close(chain = true): void {
    const a = this.anim;
    if (!a) return;
    clearTimeout(this.holdTimer);
    const F = CHEST_TIMING.fly;
    const flying = [...a.shown].sort((x, y) => rIdx(y.item) - rIdx(x.item)).slice(0, F.max);
    const ids = new Set(flying.map((f) => f.item.id));
    flying.forEach((f, i) => this.flights.push({ item: f.item, info: f.info, x0: f.x, y0: f.y, t: -i * F.stagger }));
    const direct = a.info.filter((_, i) => !ids.has(a.items[i].id));
    if (direct.length) {
      this.core.claimDust(direct.reduce((n, i) => n + i.po, 0));
      const arrived = a.items.filter((it) => !ids.has(it.id)).map((it) => it.id);
      this.core.claimLoot(arrived); // itens só entram (e avisam) ao chegar na mochila
      this.hud.bagArrive(arrived);
    }
    this.anim = null;
    this.fx.dimTarget = 0;
    if (chain) this.nextBatch(); // esteiras consecutivas
  }

  private stepFlights(dt: number): void {
    const T = CHEST_TIMING.fly.time;
    for (const f of this.flights) {
      f.t += dt;
      if (f.t < T) continue;
      this.core.claimDust(f.info.po);
      this.core.claimLoot([f.item.id]);
      this.hud.bagArrive([f.item.id]);
      tone(1000 + rIdx(f.item) * 150, 0.05, 'square', 0.03);
      if (f.info.po) tone(1600, 0.04, 'triangle', 0.03, 0, 0.04);
    }
    this.flights = this.flights.filter((f) => f.t < T);
  }

  private drawFlights(): void {
    const bag = this.hud.bagPoint(), bx = bag.x / this.s, by = bag.y / this.s;
    for (const f of this.flights) {
      const col = rCol(f.item);
      if (f.t < 0) { drawItem(this.c, f.item, f.x0, f.y0, IS, { outline: col }); continue; } // na fila
      const e = clamp01(f.t / CHEST_TIMING.fly.time) ** 3; // easeInCubic
      const cx = f.x0 + (bx - f.x0) * 0.3, cy = Math.min(f.y0, by) - 30, u = 1 - e;
      const x = u * u * f.x0 + 2 * u * e * cx + e * e * bx, y = u * u * f.y0 + 2 * u * e * cy + e * e * by;
      this.parts.glint(x, y, col, 0, 0.25);
      drawItem(this.c, f.item, x, y, IS, { outline: col });
    }
  }

  private updateBar(): void {
    const all = this.core.state.closedChests;
    const nc = all.filter((c) => c.kind === 'common').length, nr = all.filter((c) => c.kind === 'rare').length;
    const nl = all.length - nc - nr;
    const key = `${nc}|${nr}|${nl}|${!!this.anim}|${this.small}`;
    if (this.bar.dataset.key === key) return;
    this.bar.dataset.key = key;
    const [fc, fr, fa, fl] = this.fab.querySelectorAll<HTMLButtonElement>('.chest-fab-menu button');
    fc.querySelector('b')!.textContent = String(nc);
    fr.querySelector('b')!.textContent = String(nr);
    fa.querySelector('b')!.textContent = String(nc + nr);
    fl.querySelector('b')!.textContent = String(nl);
    fc.hidden = !nc; fr.hidden = !nr; fa.hidden = nc + nr < 2; fl.hidden = !nl;
    this.fab.querySelector('.badge')!.textContent = all.length ? String(all.length) : '';
    this.fab.hidden = !this.small || !all.length || !!this.anim;
    if (this.fab.hidden) this.fab.classList.remove('open');
    const [bc, br, ba, bl] = this.bar.querySelectorAll('button');
    bc.querySelector('b')!.textContent = String(nc);
    br.querySelector('b')!.textContent = String(nr);
    ba.querySelector('b')!.textContent = String(nc + nr);
    bl.querySelector('b')!.textContent = String(nl);
    bc.hidden = !nc; br.hidden = !nr; ba.hidden = nc + nr < 2; bl.hidden = !nl;
    this.bar.hidden = this.small || (nc + nr < 2 && !nl) || !!this.anim;
  }

  // ── loop ──────────────────────────────────────────────────────────────────

  txt(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center'): void {
    const o = this.o, Z = this.Z;
    o.font = `${Math.round(size * Z)}px "Press Start 2P", monospace`;
    o.textAlign = align;
    o.textBaseline = 'middle';
    const X = (x + this.shakeOff[0]) * Z, Y = (y + this.shakeOff[1]) * Z, d = Math.max(1, size * Z * 0.14);
    o.fillStyle = '#07060e';
    o.fillText(s, X + d, Y + d);
    o.fillStyle = color;
    o.fillText(s, X, Y);
  }

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(CHEST_FX.maxDt, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    if (!this.layout()) return;
    // tela pequena: sem pilha (o botão-baú faz o papel dela)
    this.pile.sync(this.small ? [] : this.core.state.closedChests, this.core.state.settings.chestsOnScreen);
    const moving = this.pile.step(dt);
    this.parts.update(dt);
    this.fx.flashScale = this.core.state.settings.flashIntensity;
    this.fx.update(dt);
    const a = this.anim;
    if (a) {
      const adt = dt * a.speed;
      a.tl.t += adt;
      a.step(this, adt);
      this.fx.dim = this.fx.dimTarget = this.dimOf(a);
      if (a.tl.t >= a.end) {
        a.speed = 1;
        this.idleEnd += dt;
        if (this.idleEnd >= a.autoClose) this.close();
      }
    }
    this.stepFlights(dt);
    if (this.picked.length && !this.sweep && (this.pickT += dt) >= CHEST_TIMING.mass.pickWindow) this.flushPicked();
    this.stepAuto(dt);
    const fStep = dt / PILE.focusFade;
    this.focus = this.anim ? Math.min(1, this.focus + fStep) : Math.max(0, this.focus - fStep);
    this.updateBar();
    const busy = this.picked.length > 0 || (this.focus > 0 && this.focus < 1) || this.flights.length > 0 || moving || !!this.anim || this.parts.list.length > 0 || this.fx.busy;
    // parado: redesenha 1x por segundo (resize, "+N", baú aberto pelo modal)
    if (!busy && !this.wasBusy && Math.floor(now / 1000) === Math.floor((now - dt * 1000) / 1000)) return;
    this.wasBusy = busy;

    const c = this.c;
    c.imageSmoothingEnabled = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    this.o.clearRect(0, 0, this.tx.width, this.tx.height);
    // a pilha fica FORA do tremor de tela: o shake é da animação de abertura;
    // aplicado na pilha, todos os baús pareciam quicar a cada impacto
    this.shakeOff = [0, 0];
    this.drawPile();
    this.shakeOff = this.fx.offset();
    c.translate(...this.shakeOff);
    if (this.fx.dim > 0) {
      c.fillStyle = `rgba(0,0,0,${this.fx.dim})`;
      c.fillRect(-10, -10, this.W + 20, this.H + 20);
    }
    this.anim?.draw(this);
    this.drawFlights();
    this.parts.draw(c);
    if (this.fx.flashA > 0) {
      c.globalAlpha = this.fx.flashA;
      c.fillStyle = this.fx.flashColor;
      c.fillRect(-10, -10, this.W + 20, this.H + 20);
      c.globalAlpha = 1;
    }
  }
}
