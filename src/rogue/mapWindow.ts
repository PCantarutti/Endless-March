// ─────────────────────────────────────────────────────────────────────────────
// Mapa DENTRO da janela de combate: um painel preso ao retângulo do canvas do
// jogo, com rolagem por dentro. Entra e sai com a mesma transição da troca de
// fases do idle (StageTransition): linhas de velocidade correndo pra esquerda e
// a faixa com o nome entrando pela direita, segurando e saindo pela esquerda —
// o mapa aparece por trás da faixa.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_LINES = 46;
type Streak = { x: number; y: number; len: number; v: number; w: number; a: number };

export class MapWindow {
  readonly el: HTMLDivElement;
  /** conteúdo rolável (a UI escreve o mapa aqui) */
  readonly body: HTMLDivElement;
  private fx: HTMLCanvasElement;
  private card: HTMLDivElement;
  private lines: Streak[] = [];
  private dash = 0;
  private target = 0;
  private raf = 0;
  private lastT = 0;
  private shown = false;
  private hideTimer = 0;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'rg-mapwin';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="rg-mapwin-body"></div><canvas class="rg-mapwin-fx"></canvas><div class="rg-mapwin-card"><b></b><span></span></div>';
    document.body.appendChild(this.el);
    this.body = this.el.querySelector('.rg-mapwin-body')!;
    this.fx = this.el.querySelector('canvas')!;
    this.card = this.el.querySelector('.rg-mapwin-card')!;
  }

  get visible(): boolean { return this.shown; }

  /** mostra (com a transição, se ainda não estava na janela) */
  show(title: string, sub: string): void {
    clearTimeout(this.hideTimer);
    this.el.hidden = false;
    this.loop();
    if (this.shown) { this.el.classList.add('on'); return; }
    this.shown = true;
    this.el.classList.remove('on');
    this.card.querySelector('b')!.textContent = title.toUpperCase();
    this.card.querySelector('span')!.textContent = sub.toUpperCase();
    // linhas correndo; a faixa entra, o mapa aparece atrás dela, a faixa sai
    this.target = 1;
    this.card.className = 'rg-mapwin-card';
    void this.card.offsetWidth;
    this.card.classList.add('in');
    setTimeout(() => this.el.classList.add('on'), 380);
    setTimeout(() => { this.card.classList.add('out'); this.target = 0; }, 1700);
  }

  /** some (linhas correndo e o mapa apaga, revelando a luta) */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.target = 1;
    this.card.className = 'rg-mapwin-card';
    this.el.classList.remove('on');
    setTimeout(() => { this.target = 0; }, 450);
    this.hideTimer = window.setTimeout(() => { if (!this.shown) this.el.hidden = true; }, 1300);
  }

  /** rola até o elemento ficar no meio */
  center(target: HTMLElement | null): void {
    if (!target) return;
    const b = this.body;
    b.scrollTop = target.offsetTop + target.offsetHeight / 2 - b.clientHeight / 2;
  }

  private loop(): void {
    if (this.raf) return;
    this.lastT = performance.now();
    const step = (now: number): void => {
      const dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      this.place();
      this.drawLines(dt);
      if (this.el.hidden) { this.raf = 0; return; }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /** acompanha o retângulo do canvas do jogo */
  private place(): void {
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    if (!game) return;
    const r = game.getBoundingClientRect();
    Object.assign(this.el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const w = Math.round(r.width), h = Math.round(r.height);
    if (this.fx.width !== w || this.fx.height !== h) { this.fx.width = w; this.fx.height = h; }
  }

  /** mesmas linhas de velocidade da troca de fase (StageTransition) */
  private drawLines(dt: number): void {
    this.dash += (this.target - this.dash) * Math.min(1, dt * (this.target > this.dash ? 5 : 2.5));
    const { width: w, height: h } = this.fx;
    const ctx = this.fx.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    if (this.dash < 0.01 && !this.lines.length) return;
    const want = Math.round(this.dash * MAX_LINES);
    const r = (a: number, b: number): number => Math.floor(a + Math.random() * (b - a));
    const streak = (anywhere: boolean): Streak => ({
      x: anywhere ? r(0, w) : w + r(0, 120),
      y: Math.random() < 0.5 ? r(20, h * 0.35) : r(h * 0.62, h - 10),
      len: r(30, 140), v: r(900, 1800), w: Math.random() < 0.25 ? 2 : 1, a: 0.25 + Math.random() * 0.45,
    });
    while (this.lines.length < want) this.lines.push(streak(true));
    for (const l of this.lines) l.x -= l.v * dt * (0.4 + this.dash);
    this.lines = this.lines.map((l) => (l.x + l.len < 0 && this.lines.length <= want ? streak(false) : l)).filter((l) => l.x + l.len >= 0);
    for (const l of this.lines) {
      ctx.fillStyle = `rgba(255,255,255,${l.a * this.dash})`;
      ctx.fillRect(Math.round(l.x), Math.round(l.y), Math.round(l.len), l.w);
    }
  }
}
