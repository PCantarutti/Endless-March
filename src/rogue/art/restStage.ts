// ─────────────────────────────────────────────────────────────────────────────
// Palco do DESCANSO (mesmo padrão do palco da loja): a cena do acampamento SOBE
// de trás da janela de combate; o herói da run fica perto da fogueira em idle
// (sprite animado do jogo, desenhado num canvas por cima da cena).
//  - fogueira: descansar (cura)
//  - pergaminhos nos tocos: treinar (melhorar aquela habilidade)
// ─────────────────────────────────────────────────────────────────────────────

import { drawRestScene, REST_W, REST_H, HERO_SPOT, FIRE_AREA, STUMP_AREAS } from './restScene';
import { heroSheetUrl } from '../../assets/manifest';
import { showBackdrop, hideBackdrop } from '../backdrop';

export interface RestStageHost {
  /** cor da tag de cada pergaminho de melhoria nos tocos (null = toco vazio) */
  scrolls(): (string | null)[];
  /** escolheu: 'fire' (descansar) ou o índice do pergaminho */
  pick(choice: 'fire' | number): void;
  /** chave da dica rica (data-rtip) da fogueira e de cada pergaminho */
  tips(): { fire: string; scrolls: (string | null)[] };
}

const RISE = 0.6;
const FALL = 0.45;
/** herói: quadro 142x111 da folha; recorte do corpo e altura na cena (px nativos) */
const FRAME = { w: 142, h: 111, cx: 26, cw: 90 };
const HERO_H = 44;

type Area = { x: number; y: number; w: number; h: number };

export class RestStage {
  private wrap: HTMLDivElement | null = null;
  private cv!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private hero!: HTMLCanvasElement;
  private img: HTMLImageElement | null = null;
  private raf = 0;
  private t0 = 0;
  private closing = 0;
  private onClosed: (() => void) | null = null;
  private hover: 'fire' | number | null = null;
  private chosenAt: number | undefined;
  private scale = 2;

  constructor(private host: RestStageHost) {}

  get open(): boolean { return !!this.wrap; }

  show(): void {
    showBackdrop('sky');
    if (this.wrap) { this.replay(); return; }
    this.img ??= Object.assign(new Image(), { src: heroSheetUrl('knight') });
    const wrap = document.createElement('div');
    wrap.className = 'rg-stage rg-rest';
    wrap.innerHTML = `<canvas width="${REST_W}" height="${REST_H}"></canvas>`
      + `<canvas class="rg-rest-hero" width="${FRAME.cw}" height="${FRAME.h}"></canvas>`
      + '<div class="rg-spot" data-rest="fire"></div>'
      + STUMP_AREAS.map((_, i) => `<div class="rg-spot" data-rest="${i}"></div>`).join('');
    document.body.appendChild(wrap);
    this.wrap = wrap;
    [this.cv, this.hero] = [...wrap.querySelectorAll('canvas')];
    this.ctx = this.cv.getContext('2d')!;
    wrap.addEventListener('pointerover', (e) => {
      const r = (e.target as HTMLElement).closest<HTMLElement>('[data-rest]')?.dataset.rest;
      this.hover = r === undefined ? null : r === 'fire' ? 'fire' : Number(r);
    });
    wrap.addEventListener('pointerleave', () => { this.hover = null; });
    wrap.addEventListener('click', (e) => {
      if (!this.ready() || this.closing || this.chosenAt !== undefined) return;
      const r = (e.target as HTMLElement).closest<HTMLElement>('[data-rest]')?.dataset.rest;
      if (r === undefined) return;
      const choice = r === 'fire' ? 'fire' : Number(r);
      if (choice !== 'fire' && !this.host.scrolls()[choice]) return;
      this.chosenAt = (performance.now() - this.t0) / 1000;
      this.host.pick(choice);
    });
    this.replay();
    const loop = (now: number): void => { this.raf = requestAnimationFrame(loop); this.frame(now); };
    this.raf = requestAnimationFrame(loop);
  }

  /** toca a entrada de novo, sem fechar */
  replay(): void {
    this.t0 = performance.now();
    this.closing = 0;
    this.onClosed = null;
    this.chosenAt = undefined;
    if (!this.wrap) return;
    // dicas: fogueira (quanto cura) e cada pergaminho (a habilidade, nível atual → próximo)
    const tips = this.host.tips();
    const spots = this.wrap.querySelectorAll<HTMLElement>('[data-rest]');
    spots[0].dataset.rtip = tips.fire;
    tips.scrolls.forEach((k, i) => { if (k) spots[i + 1].dataset.rtip = k; else delete spots[i + 1].dataset.rtip; });
  }

  /** desce de volta pra trás da janela; depois chama `then` */
  hide(then: () => void): void {
    hideBackdrop();
    if (!this.wrap) { then(); return; }
    this.closing = performance.now();
    this.onClosed = then;
  }

  /** onde está algo da cena na tela (origem de voo) */
  point(choice: 'fire' | number): { x: number; y: number } | null {
    const el = this.wrap?.querySelector(`[data-rest="${choice}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  private ready(): boolean { return (performance.now() - this.t0) / 1000 > RISE; }

  private put(el: HTMLElement, a: Area): void {
    const s = this.scale;
    Object.assign(el.style, { left: `${a.x * s}px`, top: `${a.y * s}px`, width: `${a.w * s}px`, height: `${a.h * s}px` });
  }

  private place(): void {
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    const hud = document.getElementById('hud-root')?.getBoundingClientRect().bottom ?? 0;
    if (!game || !this.wrap) return;
    const r = game.getBoundingClientRect();
    const frame = 8;
    const room = r.top - frame - hud - 6;
    this.scale = Math.max(1, Math.floor(Math.min(r.width / REST_W, room / REST_H)));
    const w = REST_W * this.scale, h = REST_H * this.scale;
    Object.assign(this.wrap.style, { left: `${r.left + (r.width - w) / 2}px`, top: `${r.top - frame - h}px`, width: `${w}px`, height: `${h}px` });
    this.cv.style.width = `${w}px`;
    this.cv.style.height = `${h}px`;
    const spots = this.wrap.querySelectorAll<HTMLElement>('[data-rest]');
    this.put(spots[0], FIRE_AREA);
    STUMP_AREAS.forEach((a, i) => this.put(spots[i + 1], a));
    // herói: pés em HERO_SPOT
    const k = HERO_H / FRAME.h, hw = FRAME.cw * k;
    this.put(this.hero, { x: HERO_SPOT.x - hw / 2, y: HERO_SPOT.y - HERO_H, w: hw, h: HERO_H });
  }

  private frame(now: number): void {
    if (!this.wrap) return;
    this.place();
    const t = (now - this.t0) / 1000;
    let rise = 1 - Math.pow(1 - Math.min(1, t / RISE), 3);
    if (this.closing) {
      const c = Math.min(1, (now - this.closing) / 1000 / FALL);
      rise = 1 - c * c;
      if (c >= 1) { this.destroy(); return; }
    }
    const lift = `translateY(${(1 - rise) * 100}%)`;
    this.cv.style.transform = lift;
    const scrolls = this.host.scrolls();
    drawRestScene(this.ctx, t, { scrolls, hover: this.ready() ? this.hover : null, chosenAt: this.chosenAt });
    // herói em idle (4 quadros, 5 por segundo), olhando pro fogo à direita; sobe junto com a cena
    const hc = this.hero.getContext('2d')!;
    hc.imageSmoothingEnabled = false;
    hc.clearRect(0, 0, FRAME.cw, FRAME.h);
    if (this.img?.complete) {
      const f = Math.floor(t * 5) % 4;
      hc.drawImage(this.img, f * FRAME.w + FRAME.cx, 0, FRAME.cw, FRAME.h, 0, 0, FRAME.cw, FRAME.h);
      // luz da noite: quente do lado da fogueira (direita), azulado do outro, cintilando com o fogo
      const fl = 0.22 + 0.06 * Math.sin(t * 9) + 0.04 * Math.sin(t * 23);
      const g = hc.createLinearGradient(0, 0, FRAME.cw, 0);
      g.addColorStop(0, 'rgba(20,26,70,0.38)');
      g.addColorStop(0.45, 'rgba(120,80,90,0.12)');
      g.addColorStop(1, `rgba(255,140,60,${fl})`);
      hc.globalCompositeOperation = 'source-atop';
      hc.fillStyle = g;
      hc.fillRect(0, 0, FRAME.cw, FRAME.h);
      hc.globalCompositeOperation = 'source-over';
    }
    this.hero.style.transform = `translateY(${(1 - rise) * REST_H * this.scale}px)`;
    const can = this.hover === 'fire' || (typeof this.hover === 'number' && !!scrolls[this.hover]);
    this.wrap.classList.toggle('hovering', this.ready() && can && this.chosenAt === undefined);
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
