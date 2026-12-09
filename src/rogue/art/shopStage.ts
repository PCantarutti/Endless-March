// ─────────────────────────────────────────────────────────────────────────────
// Palco da LOJA (cenário interativo, sem modal e sem botões soltos): a cena em
// pixel art fica acima da janela de combate. Ao abrir, ela SOBE de trás da
// janela e o vendedor vem andando do escuro. Tudo é elemento do cenário:
//  - pedestais: clicar compra (o 1º é sempre a poção); hover mostra o que é
//  - placa TROCAR (poste esquerdo): troca as ofertas
//  - placa PROSSEGUIR (poste direito, em seta): sai (a loja desce)
//  - vendedor: arraste um item da bolsa ou um amuleto até ele pra vender
// ─────────────────────────────────────────────────────────────────────────────

import { drawShopScene, pedestalAt, SHOP_W, SHOP_H, PED_XS, PED_TOP, SIGN_NEXT, SIGN_REROLL, MERCHANT_AREA } from './shopScene';
import { pedestalOf } from './scenePreview';
import type { ShopOffer } from '../run';
import { showBackdrop, hideBackdrop } from '../backdrop';

/** O que o palco precisa (a UI liga na sessão). */
export interface ShopStageHost {
  /** ofertas nos pedestais (a poção é a 1ª) */
  offers(): ShopOffer[];
  tip(o: ShopOffer): string;
  buy(i: number): void;
  rerollPrice(): number;
  reroll(): void;
  next(): void;
  /** venda pelo arraste: dado do arraste ('item:uid' / 'amulet:id') → ouro ganho (0 = recusou) */
  sell(data: string): number;
}

/** tipo de dado do arraste de venda (bolsa e amuletos usam o mesmo) */
export const SELL_MIME = 'application/x-rogue-sell';

const RISE = 0.6;   // s: a loja sobe de trás da janela
const WALK = 1.9;   // s: o vendedor vem do escuro até o balcão
const FALL = 0.45;  // s: a loja desce ao sair

type Area = { x: number; y: number; w: number; h: number };

export class ShopStage {
  private wrap: HTMLDivElement | null = null;
  private cv!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private spots: HTMLDivElement[] = [];
  private raf = 0;
  private t0 = 0;
  private closing = 0;
  private onClosed: (() => void) | null = null;
  private hover = -1;
  private hoverSign: 'next' | 'reroll' | 'merchant' | null = null;
  private soldAt: number | undefined;
  private scale = 2;
  /** alguém está arrastando algo vendável (o vendedor fica esperando) */
  private dragging = false;

  constructor(private host: ShopStageHost) {
    document.addEventListener('dragstart', (e) => { if (e.dataTransfer?.types.includes(SELL_MIME)) this.dragging = true; });
    // o item arrastado pode sair da página no meio (inventário redesenhado) e aí o dragend não chega:
    // soltar em qualquer lugar ou o mouse voltar a mexer (não dispara durante o arraste) também encerra
    const stop = (): void => { this.dragging = false; };
    for (const ev of ['dragend', 'drop', 'mousemove']) window.addEventListener(ev, stop, true);
  }

  get open(): boolean { return !!this.wrap; }

  show(): void {
    showBackdrop('cave'); // fundo da página vira caverna enquanto a loja está aberta
    if (this.wrap) { this.refresh(); return; }
    const wrap = document.createElement('div');
    wrap.className = 'rg-stage';
    wrap.innerHTML = `<canvas width="${SHOP_W}" height="${SHOP_H}"></canvas>`
      + PED_XS.map((_, i) => `<div class="rg-spot" data-spot="${i}"></div>`).join('')
      + '<div class="rg-spot rg-sign" data-sign="reroll"></div><div class="rg-spot rg-sign" data-sign="next" data-tip="Prosseguir viagem"></div>'
      + '<div class="rg-spot rg-merchant" data-sign="merchant" data-tip="Arraste um item da bolsa ou um amuleto até mim pra vender"></div>';
    document.body.appendChild(wrap);
    this.wrap = wrap;
    this.cv = wrap.querySelector('canvas')!;
    this.ctx = this.cv.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.spots = [...wrap.querySelectorAll<HTMLDivElement>('[data-spot]')];
    wrap.addEventListener('pointermove', (e) => {
      const r = this.cv.getBoundingClientRect();
      const x = (e.clientX - r.left) / this.scale, y = (e.clientY - r.top) / this.scale;
      this.hover = pedestalAt(x, y);
      const sign = (e.target as HTMLElement).closest<HTMLElement>('[data-sign]')?.dataset.sign;
      this.hoverSign = (sign as typeof this.hoverSign) ?? null;
    });
    wrap.addEventListener('pointerleave', () => { this.hover = -1; this.hoverSign = null; });
    wrap.addEventListener('click', (e) => {
      if (!this.walkDone() || this.closing) return;
      const t = e.target as HTMLElement;
      const spot = t.closest<HTMLElement>('[data-spot]');
      if (spot) { this.host.buy(Number(spot.dataset.spot)); return; }
      const sign = t.closest<HTMLElement>('[data-sign]')?.dataset.sign;
      if (sign === 'reroll') this.host.reroll();
      else if (sign === 'next') this.host.next();
    });
    // vender: soltar em cima do vendedor
    const merchant = wrap.querySelector<HTMLElement>('.rg-merchant')!;
    merchant.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes(SELL_MIME)) return;
      e.preventDefault();
      this.hoverSign = 'merchant';
    });
    merchant.addEventListener('dragleave', () => { this.hoverSign = null; });
    merchant.addEventListener('drop', (e) => {
      const data = e.dataTransfer?.getData(SELL_MIME);
      if (!data) return;
      e.preventDefault();
      this.dragging = false;
      this.hoverSign = null;
      if (this.host.sell(data) > 0) this.soldAt = (performance.now() - this.t0) / 1000;
    });
    this.t0 = performance.now();
    this.closing = 0;
    this.refresh();
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** posição na tela (px CSS) do item no pedestal i — origem do voo da compra */
  spotPoint(i: number): { x: number; y: number } | null {
    const el = this.spots[i];
    if (!el || !this.wrap) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.35 };
  }

  /** toca a entrada de novo (sobe + vendedor), sem fechar */
  replay(): void {
    if (!this.wrap) { this.show(); return; }
    showBackdrop('cave');
    this.t0 = performance.now();
    this.closing = 0;
    this.onClosed = null;
    this.soldAt = undefined;
    this.refresh();
  }

  /** a loja desce de volta pra trás da janela; depois chama `then` */
  hide(then: () => void): void {
    hideBackdrop();
    if (!this.wrap) { then(); return; }
    this.closing = performance.now();
    this.onClosed = then;
  }

  /** atualiza as dicas (pedestais, placa TROCAR) */
  refresh(): void {
    if (!this.wrap) return;
    const offers = this.host.offers();
    this.spots.forEach((el, i) => {
      const o = offers[i];
      el.dataset.rtip = `shop:${i}`; // dica rica (atributos, gemas, comparação)
      el.classList.toggle('sold', !o || !!o.sold);
    });
    const price = this.host.rerollPrice();
    this.wrap.querySelector<HTMLElement>('[data-sign="reroll"]')!.dataset.tip = `Trocar as ofertas · ${price ? `${price} de ouro` : 'grátis'}`;
  }

  private walkDone(): boolean { return (performance.now() - this.t0) / 1000 > RISE + WALK * 0.6; }

  private put(el: HTMLElement, a: Area): void {
    const s = this.scale;
    Object.assign(el.style, { left: `${a.x * s}px`, top: `${a.y * s}px`, width: `${a.w * s}px`, height: `${a.h * s}px` });
  }

  private place(): void {
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    const hud = document.getElementById('hud-root')?.getBoundingClientRect().bottom ?? 0;
    if (!game || !this.wrap) return;
    const r = game.getBoundingClientRect();
    const frame = 8; // moldura da janela de combate
    const room = r.top - frame - hud - 6;
    this.scale = Math.max(1, Math.floor(Math.min(r.width / SHOP_W, room / SHOP_H)));
    const w = SHOP_W * this.scale, h = SHOP_H * this.scale;
    // a "caixa" termina na borda de cima da janela: o que passa disso fica escondido atrás dela
    Object.assign(this.wrap.style, { left: `${r.left + (r.width - w) / 2}px`, top: `${r.top - frame - h}px`, width: `${w}px`, height: `${h}px` });
    this.cv.style.width = `${w}px`;
    this.cv.style.height = `${h}px`;
    this.spots.forEach((el, i) => this.put(el, { x: PED_XS[i] - 16, y: PED_TOP - 28, w: 32, h: 46 }));
    this.put(this.wrap.querySelector<HTMLElement>('[data-sign="next"]')!, SIGN_NEXT);
    this.put(this.wrap.querySelector<HTMLElement>('[data-sign="reroll"]')!, SIGN_REROLL);
    this.put(this.wrap.querySelector<HTMLElement>('[data-sign="merchant"]')!, MERCHANT_AREA);
  }

  private frame(now: number): void {
    if (!this.wrap) return;
    this.place();
    const t = (now - this.t0) / 1000;
    // entrada: sobe e depois o vendedor anda; saída: desce
    let rise = Math.min(1, t / RISE);
    rise = 1 - Math.pow(1 - rise, 3);
    if (this.closing) {
      const c = Math.min(1, (now - this.closing) / 1000 / FALL);
      rise = 1 - c * c;
      if (c >= 1) { this.destroy(); return; }
    }
    this.cv.style.transform = `translateY(${(1 - rise) * 100}%)`;
    const walk = Math.max(0, Math.min(1, (t - RISE) / WALK));
    const ready = this.walkDone();
    const offers = this.host.offers();
    drawShopScene(this.ctx, t, offers.slice(0, 5).map(pedestalOf), {
      walk, hover: ready ? this.hover : -1, hoverSign: ready ? this.hoverSign : null,
      selling: ready && this.dragging, soldAt: this.soldAt, rerollPrice: this.host.rerollPrice(),
    });
    this.wrap.classList.toggle('hovering', ready && (this.hoverSign !== null || (this.hover >= 0 && !!offers[this.hover] && !offers[this.hover].sold)));
  }

  private destroy(): void {
    cancelAnimationFrame(this.raf);
    this.wrap?.remove();
    this.wrap = null;
    const cb = this.onClosed;
    this.onClosed = null;
    cb?.();
  }
}
