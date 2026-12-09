// ─────────────────────────────────────────────────────────────────────────────
// Pilha de baús fechados com física de corpo rígido (matter-js): cada baú cai
// do topo da tela em qualquer ponto, gira, quica e se acomoda em cima dos
// outros (ragdoll) — no teto da janela de combate ou nas laterais dela.
// Corpos estáticos: a própria janela, o chão na altura da base dela e as
// bordas da tela. Unidades = px lógicos do overlay.
// ─────────────────────────────────────────────────────────────────────────────

import Matter from 'matter-js';
import type { ChestInstance } from '../core/types';
import { CHEST_FX, type ChestTier } from '../config/chests';
import { drawChestBody, type Particles } from './chestFx';
import { tone } from './audio';

const P = CHEST_FX.pile;
const { Engine, Bodies, Body, Composite, Events, Query, Sleeping } = Matter;

/** Janela de combate (sólida), largura da tela e borda de baixo do HUD, em px lógicos. */
export interface Bins { x0: number; x1: number; top: number; floor: number; W: number; ceiling: number }

/** landed: já bateu em algo (não é o baú recém-nascido no topo, antes de cair) */
interface PileBody extends Matter.Body { chestId?: string; tier?: ChestTier; landed?: boolean }

export class ChestPile {
  private engine = Engine.create({ enableSleeping: true });
  private statics: Matter.Body[] = [];
  private bodies = new Map<string, PileBody>();
  private binsKey = '';
  private synced = false;
  private lastThud = 0;
  /** tempo acumulado ainda não simulado (ms), pro passo fixo */
  private acc = 0;
  /** baú agarrado com o botão direito e o ponto (px lógicos) aonde ele é puxado */
  private held: { b: PileBody; x: number; y: number } | null = null;
  /** baús fechados que não couberam (viram "+N") */
  extra = 0;
  private bins: Bins = { x0: 0, x1: 0, top: 0, floor: 0, W: 0, ceiling: 0 };

  constructor(private parts: Particles) {
    this.engine.gravity.y = P.gravity;
    // impacto forte: poeira + baque (com throttle)
    Events.on(this.engine, 'collisionStart', (ev) => {
      for (const pair of ev.pairs) {
        const a = pair.bodyA as PileBody, b = pair.bodyB as PileBody;
        a.landed = b.landed = true;
        const speed = Math.max(a.speed, b.speed);
        if (speed < P.thudSpeed) continue;
        const c = pair.collision.supports[0] ?? a.position;
        this.parts.dust(c.x, c.y, speed > P.thudSpeed * 2 ? 5 : 2, 16);
        const now = performance.now();
        if (now - this.lastThud > 60) {
          this.lastThud = now;
          tone(150, 0.05, 'square', 0.03 * Math.min(1, speed / 12), -50);
        }
      }
    });
  }

  /** Reposiciona chão e paredes (resize). Baús fora delas caem de novo. */
  setBins(bins: Bins): void {
    const key = `${bins.x0}|${bins.x1}|${bins.top}|${bins.floor}|${bins.W}|${bins.ceiling}`;
    if (key === this.binsKey) return;
    this.binsKey = key;
    this.bins = bins;
    Composite.remove(this.engine.world, this.statics);
    const T = 40, H = 2000, opt = { isStatic: true, friction: 0.8 };
    this.statics = [
      Bodies.rectangle(bins.W / 2, bins.floor + T / 2, bins.W + 2 * T, T, opt), // chão
      Bodies.rectangle((bins.x0 + bins.x1) / 2, (bins.top + bins.floor) / 2, bins.x1 - bins.x0, bins.floor - bins.top, opt), // janela
      Bodies.rectangle(-T / 2, bins.floor - H / 2, T, H, opt), // borda esquerda da tela
      Bodies.rectangle(bins.W + T / 2, bins.floor - H / 2, T, H, opt), // borda direita
    ];
    Composite.add(this.engine.world, this.statics);
    for (const b of this.bodies.values()) Sleeping.set(b, false);
  }

  /** Quantos baús cabem na tela: área livre do HUD até a base da janela
   *  (fora a própria janela) × packing ÷ área de um baú. */
  autoCapacity(): number {
    const b = this.bins;
    const area = b.W * Math.max(0, b.floor - b.ceiling) - (b.x1 - b.x0) * Math.max(0, b.floor - Math.max(b.top, b.ceiling));
    return Math.max(1, Math.floor((area * P.packing) / (P.w * P.h)));
  }

  /** Algum baú PARADO já encosta no HUD: a pilha não cresce mais. */
  private full(): boolean {
    const lim = this.bins.ceiling + P.ceilingGap + P.h / 2;
    for (const b of this.bodies.values()) if (b.landed && b.speed < 0.5 && b.position.y < lim) return true;
    return false;
  }

  /** Reconcilia com core.state.closedChests: novos caem, abertos somem.
   *  limit: máximo pedido nas configurações (0 = automático pela tela). */
  sync(chests: readonly ChestInstance[], limit = 0): void {
    const cap = Math.min(P.maxBodies, limit > 0 ? limit : this.autoCapacity());
    const keep = new Set(chests.map((c) => c.id));
    let removed = false;
    for (const [id, b] of this.bodies) {
      if (keep.has(id)) continue;
      Composite.remove(this.engine.world, b);
      this.bodies.delete(id);
      removed = true;
    }
    if (removed) for (const b of this.bodies.values()) Sleeping.set(b, false); // os de cima caem
    let spawned = 0;
    for (const ch of chests) {
      if (this.bodies.has(ch.id)) continue;
      // cheio (limite ou pilha encostando no HUD): o resto vira "+N"
      if (this.bodies.size >= cap || this.full()) break;
      // cai girando de qualquer ponto do topo da tela
      const x = P.w / 2 + Math.random() * Math.max(0, this.bins.W - P.w);
      // na carga do jogo os baús entram em fila (não nascem todos no mesmo ponto)
      const y = -P.h - (this.synced ? 0 : spawned++ * P.h * 1.2);
      const b = Bodies.rectangle(x, y, P.w, P.h, {
        restitution: P.restitution, friction: P.friction, frictionAir: 0.01, density: 0.002,
        angle: (Math.random() - 0.5) * 1.2,
      }) as PileBody;
      b.chestId = ch.id;
      b.tier = ch.kind;
      Body.setAngularVelocity(b, (Math.random() - 0.5) * P.spin);
      Composite.add(this.engine.world, b);
      this.bodies.set(ch.id, b);
    }
    // limite diminuiu (configuração/resize): tira os de cima da pilha
    if (this.bodies.size > cap) {
      const extra = [...this.bodies.values()].sort((a, b) => a.position.y - b.position.y).slice(0, this.bodies.size - cap);
      for (const b of extra) { Composite.remove(this.engine.world, b); this.bodies.delete(b.chestId!); }
    }
    this.extra = chests.length - this.bodies.size;
    this.synced = true;
  }

  /** Avança a física em passos FIXOS de 1/60s (a sobra fica pro próximo quadro).
   *  Passo variável quebrava a pilha: o matter escala a velocidade pela razão
   *  entre passos seguidos, e um quadro de 16,7ms virava 16 + 0,7ms → no passo
   *  seguinte a velocidade saía ~23x maior e a pilha inteira pulava.
   *  Devolve se algo ainda se mexe. */
  step(dt: number): boolean {
    const H = 1000 / 60;
    this.acc = Math.min(this.acc + dt * 1000, H * 4); // engasgo longo: não tenta alcançar
    while (this.acc >= H) {
      this.pull();
      Engine.update(this.engine, H);
      this.acc -= H;
    }
    // baú que escapou (resize brusco): volta pro topo da caçamba
    for (const b of this.bodies.values()) {
      if (b.position.y > this.bins.floor + 200) Body.setPosition(b, { x: b.position.x, y: -P.h });
    }
    return [...this.bodies.values()].some((b) => !b.isSleeping);
  }

  /** focus 0..1: escurece os baús em cima da janela (abertura em foco). */
  /** focus 0..1: escurece os baús em cima da janela (abertura em foco).
   *  picked: baús marcados pra abrir juntos (acesos). */
  draw(ctx: CanvasRenderingContext2D, focus = 0, picked: readonly string[] = []): void {
    const { x0, x1, top } = this.bins, dim = `brightness(${1 - (1 - P.focusDim) * focus})`;
    for (const b of this.bodies.values()) {
      const onRoof = focus > 0 && b.position.y < top && b.position.x > x0 && b.position.x < x1;
      const lit = picked.includes(b.chestId ?? '');
      ctx.filter = lit ? 'brightness(1.6)' : onRoof ? dim : 'none';
      drawChestBody(ctx, b.position.x, b.position.y, b.angle, b.tier ?? 'common');
    }
    ctx.filter = 'none';
  }

  /** Pulinho do baú marcado. */
  hop(id: string): void {
    const b = this.bodies.get(id);
    if (!b) return;
    Sleeping.set(b, false);
    Body.setVelocity(b, { x: b.velocity.x, y: -P.hop });
    Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.15);
  }

  /** Agarra o baú (botão direito): ele segue o mouse com física e empurra os outros. */
  grab(id: string, x: number, y: number): boolean {
    const b = this.bodies.get(id);
    if (!b) return false;
    this.held = { b, x, y };
    Sleeping.set(b, false);
    return true;
  }

  drag(x: number, y: number): void {
    if (this.held) { this.held.x = x; this.held.y = y; }
  }

  /** Solta: sai com a velocidade que tinha (dá pra arremessar). */
  release(): void { this.held = null; }

  get holding(): boolean { return !!this.held; }

  /** Puxa o agarrado em direção ao mouse como uma mola (colide com os outros). */
  private pull(): void {
    const h = this.held;
    if (!h) return;
    if (!this.bodies.has(h.b.chestId ?? '')) { this.held = null; return; } // foi aberto
    const max = CHEST_FX.pile.grabMax;
    const vx = (h.x - h.b.position.x) * CHEST_FX.pile.grabPull, vy = (h.y - h.b.position.y) * CHEST_FX.pile.grabPull;
    const k = Math.min(1, max / (Math.hypot(vx, vy) || 1));
    Sleeping.set(h.b, false);
    Body.setVelocity(h.b, { x: vx * k, y: vy * k });
    Body.setAngularVelocity(h.b, h.b.angularVelocity * 0.9);
  }

  /** Baú sob o ponto (px lógicos). */
  hit(x: number, y: number): { id: string; tier: ChestTier; x: number; y: number } | null {
    const found = Query.point([...this.bodies.values()], { x, y })[0] as PileBody | undefined;
    if (!found?.chestId) return null;
    return { id: found.chestId, tier: found.tier ?? 'common', x: found.position.x, y: found.position.y + P.h / 2 };
  }

  /** Empurrão em quem está perto (clique/abertura chacoalha a pilha). */
  poke(x: number, y: number, force = 0.02): void {
    for (const b of this.bodies.values()) {
      const dx = b.position.x - x, dy = b.position.y - y, d = Math.hypot(dx, dy);
      if (d > 60 || d < 1) continue;
      Sleeping.set(b, false);
      Body.applyForce(b, b.position, { x: (dx / d) * force * b.mass, y: -force * b.mass });
    }
  }

  /** Acima do baú mais alto (pra posicionar o "+N"). */
  topLeft(): { x: number; y: number } {
    let top: Matter.Vector = { x: P.w, y: this.bins.top };
    for (const b of this.bodies.values()) if (b.position.y < top.y) top = b.position;
    return { x: top.x, y: top.y - P.h };
  }
}
