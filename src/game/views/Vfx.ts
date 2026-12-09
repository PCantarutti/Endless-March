// ─────────────────────────────────────────────────────────────────────────────
// VFX por id do manifesto (partículas). Emite explosões pontuais nos eventos
// do core (crítico, veneno, explosão, baú, level up...).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { manifest } from '../../assets/manifest';
import { vfxFrames, vfxSheetCanvas, projectileArt } from '../vfxArt';

export class Vfx {
  private emitters: Record<string, Phaser.GameObjects.Particles.ParticleEmitter> = {};

  constructor(private scene: Phaser.Scene) {}

  play(id: string, x: number, y: number): void {
    const def = manifest.vfx[id];
    if (!def || def.kind !== 'particles') return;

    let em = this.emitters[id];
    if (!em) {
      em = this.scene.add.particles(0, 0, 'vfx.dot', {
        lifespan: def.life,
        speed: { min: (def.speed ?? 80) * 0.4, max: def.speed ?? 80 },
        gravityY: def.gravity ?? 0,
        scale: { start: 1.4, end: 0 },
        tint: Phaser.Display.Color.HexStringToColor(def.color).color,
        quantity: def.count,
        emitting: false,
      }).setDepth(900);
      this.emitters[id] = em;
    }
    em.explode(def.count, x, y);
  }

  /** Textura + animação pixel art (vfxArt) criadas na 1ª vez que o efeito toca. */
  /** Chave de animação pixel art (cria na 1ª vez). */
  animKey(art: string, element: string, fps: number): string {
    return this.pxAnim(art, element, fps);
  }

  private pxAnim(art: string, element: string, fps: number, loop = false): string {
    const key = `px.${art}.${element}`;
    if (!this.scene.textures.exists(key)) {
      const frames = vfxFrames(art, element);
      const fw = 32, fh = 32;
      const tex = this.scene.textures.addCanvas(key, vfxSheetCanvas(art, element))!;
      frames.forEach((_, i) => tex.add(i, 0, i * fw, 0, fw, fh));
      this.scene.anims.create({
        key, frames: frames.map((_, i) => ({ key, frame: i })), frameRate: fps, repeat: loop ? -1 : 0,
      });
    }
    return key;
  }

  /** Projétil (inimigo ranged): sprite pixel art do elemento cruzando até o
   *  alvo e faísca na cor do elemento no impacto. 260ms dá tempo de VER o tiro. */
  projectile(fromX: number, fromY: number, toX: number, toY: number, attack: string, onArrive?: () => void): void {
    const { art, element } = projectileArt(attack);
    const key = this.pxAnim(art, element, 10, true);
    const bolt = this.scene.add.sprite(fromX, fromY, key, 0).setDepth(901);
    bolt.play(key);
    // arte aponta p/ a esquerda: gira a partir de π
    bolt.setRotation(Math.atan2(toY - fromY, toX - fromX) - Math.PI);
    this.scene.tweens.add({
      targets: bolt, x: toX, y: toY, duration: 260, ease: 'Quad.easeIn',
      onComplete: () => { bolt.destroy(); this.impact(toX, toY, element); onArrive?.(); },
    });
  }

  /** Círculo de invocação no chão: nasce pequeno e transparente, cresce com um
   *  "pulo" até o tamanho, pulsa um brilho roxo por baixo e solta faíscas
   *  subindo; no fim abre um pouco e some. totalMs = tempo do lacaio parado. */
  summonCircle(x: number, groundY: number, scale: number, totalMs: number, width: number): void {
    const key = this.pxAnim('rune', 'void', 10);
    const glow = this.scene.add.ellipse(x, groundY, 30 * scale, 12 * scale, 0x9a5cff, 1)
      .setDepth(8).setAlpha(0).setScale(0.2).setBlendMode(Phaser.BlendModes.ADD);
    const c = this.scene.add.sprite(x, groundY, key, 0).setOrigin(0.5, 18 / 32)
      .setDepth(9).setScale(scale * 0.15).setAlpha(0);
    c.play({ key, repeat: -1 });
    this.scene.tweens.add({ targets: c, scale, alpha: 1, duration: 380, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: glow, scale: 1, alpha: 0.35, duration: 380, ease: 'Quad.easeOut' });
    const pulse = this.scene.tweens.add({ targets: glow, alpha: 0.15, delay: 380, duration: 260, yoyo: true, repeat: -1 });
    // faíscas roxas subindo de dentro do círculo
    let em = this.emitters['summon'];
    if (!em) {
      em = this.scene.add.particles(0, 0, 'vfx.dot', {
        lifespan: 650, speedY: { min: -90, max: -40 }, speedX: { min: -12, max: 12 },
        scale: { start: 1.3, end: 0 }, alpha: { start: 1, end: 0.2 }, tint: [0xc9a2ff, 0x9a5cff, 0xffffff], emitting: false,
      }).setDepth(903);
      this.emitters['summon'] = em;
    }
    const sparks = this.scene.time.addEvent({
      delay: 70, repeat: Math.floor((totalMs - 300) / 70),
      callback: () => em.explode(2, x + (Math.random() - 0.5) * width, groundY - 2),
    });
    // fim: o anel abre um pouco e desaparece
    this.scene.tweens.add({
      targets: [c, glow], alpha: 0, scaleX: '*=1.15', scaleY: '*=1.15', delay: totalMs - 350, duration: 350, ease: 'Quad.easeIn',
      onStart: () => pulse.remove(),
      onComplete: () => { c.destroy(); glow.destroy(); sparks.remove(); },
    });
  }

  /** Raio do topo até o chão: zigue-zague com brilho azul e miolo branco, um
   *  galho, pisca redesenhando 2x e some. Desenhado (não sprite) pra cobrir
   *  qualquer altura sem esticar pixel. */
  lightning(x: number, topY: number, groundY: number, power = 1): void {
    const g = this.scene.add.graphics().setDepth(902).setBlendMode(Phaser.BlendModes.ADD);
    const path = (): [number, number][] => {
      const pts: [number, number][] = [];
      const step = 14;
      let cx = x + (Math.random() - 0.5) * 30 * power;
      for (let y = topY; y < groundY; y += step) {
        pts.push([Math.round(cx), Math.round(y)]);
        cx += (Math.random() - 0.5) * 18 * power;
        cx += (x - cx) * 0.25; // puxa de volta pro alvo: termina em cima dele
      }
      pts.push([x, groundY]);
      return pts;
    };
    const stroke = (pts: [number, number][], w: number, color: number, a: number): void => {
      g.lineStyle(w, color, a).beginPath().moveTo(...pts[0]);
      for (const p of pts.slice(1)) g.lineTo(...p);
      g.strokePath();
    };
    const draw = (): void => {
      g.clear();
      const main = path();
      const b = Math.floor(main.length * (0.35 + Math.random() * 0.3));
      const branch: [number, number][] = [main[b]];
      for (let i = 1; i < 5; i++) branch.push([main[b][0] + i * (Math.random() < 0.5 ? -9 : 9) * power, main[b][1] + i * 12]);
      for (const p of [main, branch]) {
        const k = p === main ? 1 : 0.6;
        stroke(p, Math.round(9 * power * k), 0x3c6cff, 0.25);
        stroke(p, Math.max(2, Math.round(5 * power * k)), 0x8ec8ff, 0.7);
        stroke(p, Math.max(1, Math.round(2 * power * k)), 0xffffff, 1);
      }
    };
    draw();
    this.scene.time.delayedCall(60, draw);
    this.scene.time.delayedCall(130, draw);
    this.scene.tweens.add({ targets: g, alpha: 0, delay: 190, duration: 200, onComplete: () => g.destroy() });
    this.impact(x, groundY - 4, 'storm', 1 + power);
  }

  /** Faísca de impacto pixel art (4 quadros). crit = maior e dourada. */
  impact(x: number, y: number, element = 'hit', scale = 1): void {
    const key = this.pxAnim('spark', element, 22, false);
    const fx = this.scene.add.sprite(x, y, key, 0).setScale(scale).setDepth(902)
      .setAngle(90 * Math.floor(Math.random() * 4)); // variação sem quebrar o pixel
    fx.play(key);
    fx.once('animationcomplete', () => fx.destroy());
  }

  /** Efeito pixel art avulso (one-shot, ou repetindo `repeat` vezes). */
  fx(art: string, element: string, x: number, y: number,
    o: { fps?: number; scale?: number; repeat?: number; originY?: number; delay?: number; depth?: number } = {}): void {
    const go = (): void => {
      const key = this.pxAnim(art, element, o.fps ?? 12);
      const s = this.scene.add.sprite(x, y, key, 0).setOrigin(0.5, o.originY ?? 0.5)
        .setScale(o.scale ?? 1).setDepth(o.depth ?? 902);
      s.play({ key, repeat: o.repeat ?? 0 });
      s.once('animationcomplete', () => s.destroy());
    };
    if (o.delay) this.scene.time.delayedCall(o.delay, go); else go();
  }

  /** Projétil caindo do céu na diagonal (chuvas, meteoro) e estourando no alvo. */
  fall(art: string, element: string, toX: number, toY: number,
    o: { delay?: number; scale?: number; height?: number; duration?: number; onHit?: () => void } = {}): void {
    const h = o.height ?? 230;
    const fromX = toX + h * 0.3, fromY = toY - h;
    this.scene.time.delayedCall(o.delay ?? 0, () => {
      const key = this.pxAnim(art, element, 10, true);
      const s = this.scene.add.sprite(fromX, fromY, key, 0).setScale(o.scale ?? 1).setDepth(901);
      s.play(key);
      s.setRotation(Math.atan2(toY - fromY, toX - fromX) - Math.PI);
      this.scene.tweens.add({
        targets: s, x: toX, y: toY, duration: o.duration ?? 300, ease: 'Quad.easeIn',
        onComplete: () => { s.destroy(); this.impact(toX, toY, element, Math.max(1, o.scale ?? 1)); o.onHit?.(); },
      });
    });
  }

  /** Estilhaços saindo do centro em todas as direções (nevasca). */
  burstOut(art: string, element: string, x: number, y: number, n: number, dist: number): void {
    const key = this.pxAnim(art, element, 10, true);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const s = this.scene.add.sprite(x, y, key, 0).setDepth(901).setRotation(a - Math.PI);
      s.play(key);
      this.scene.tweens.add({
        targets: s, x: x + Math.cos(a) * dist, y: y + Math.sin(a) * dist * 0.5, alpha: 0,
        duration: 340, ease: 'Quad.easeOut', onComplete: () => s.destroy(),
      });
    }
  }

  /** Efeito de status pixel art sobre o alvo (repete algumas vezes e some). */
  status(effect: string, x: number, y: number): boolean {
    const cfg: Record<string, [art: string, element: string, fps: number, repeat: number]> = {
      burn: ['burn', 'fire', 10, 3], poison: ['poison', 'poison', 8, 2], bleed: ['bleed', 'blood', 9, 2],
      chill: ['chill', 'ice', 8, 2], stun: ['stun', 'stun', 12, 3],
    };
    if (effect === 'shield') {
      const key = this.pxAnim('shield', 'shield', 1);
      const sh = this.scene.add.sprite(x, y, key, 0).setScale(0.5).setDepth(902);
      this.scene.tweens.add({ targets: sh, scale: 1, duration: 120, ease: 'Stepped', easeParams: [2] });
      this.scene.tweens.add({ targets: sh, alpha: 0, delay: 420, duration: 200, ease: 'Stepped', easeParams: [3], onComplete: () => sh.destroy() });
      return true;
    }
    const c = cfg[effect];
    if (!c) return false;
    const key = this.pxAnim(c[0], c[1], c[2]);
    const fx = this.scene.add.sprite(x, y, key, 0).setDepth(902);
    fx.play({ key, repeat: c[3] });
    fx.once('animationcomplete', () => fx.destroy());
    return true;
  }

  /** Explosão de morte (deathExplode): bola de fogo → anel → fumaça. */
  blast(x: number, y: number): void {
    const key = this.pxAnim('blast', 'fire', 14);
    const fx = this.scene.add.sprite(x, y, key, 0).setScale(2).setDepth(902);
    fx.play(key);
    fx.once('animationcomplete', () => fx.destroy());
  }

  /** Onda de choque do AoE: arco que abre no chão (pé no chão). */
  wave(x: number, groundY: number): void {
    const key = this.pxAnim('wave', 'aoe', 16);
    const fx = this.scene.add.sprite(x, groundY - 6, key, 0).setOrigin(0.5, 0.5).setScale(2.5).setDepth(902);
    fx.play(key);
    fx.once('animationcomplete', () => fx.destroy());
  }

  /** Rastro do corte da espada do herói (some deslizando para a frente). */
  slash(x: number, y: number): void {
    const key = this.pxAnim('slash', 'hit', 20, false);
    const s = this.scene.add.sprite(x, y, key, 0).setScale(1.2).setDepth(902);
    this.scene.tweens.add({
      targets: s, x: x + 10, alpha: 0, duration: 160, ease: 'Stepped', easeParams: [4],
      onComplete: () => s.destroy(),
    });
  }

  /** Anel expansivo (aoe): círculo que cresce e desbasta. */
  ring(x: number, y: number, color: number, radius = 8): void {
    const c = this.scene.add.circle(x, y, radius).setStrokeStyle(3, color, 0.9).setDepth(901);
    this.scene.tweens.add({
      targets: c, scale: 4.5, alpha: 0, duration: 320, ease: 'Quad.easeOut',
      onComplete: () => c.destroy(),
    });
  }

  // ── helpers dos especiais de chefão (área = tela inteira, atrás do herói também) ──

  /** Tinge o fundo (atrás dos personagens: depth 5) — atmosfera do especial. */
  backdrop(color: number, alpha: number, ms: number): void {
    const cam = this.scene.cameras.main;
    const r = this.scene.add.rectangle(0, 0, cam.width, cam.height, color, 1)
      .setOrigin(0).setScrollFactor(0).setDepth(5).setAlpha(0);
    this.scene.tweens.add({ targets: r, alpha, duration: 140, ease: 'Quad.easeOut' });
    this.scene.tweens.add({
      targets: r, alpha: 0, delay: Math.max(160, ms - 320), duration: 320, ease: 'Quad.easeIn',
      onComplete: () => r.destroy(),
    });
  }

  /** Chuva de projéteis (fogo/gelo/ácido) espalhada de x0 a x1 durante spanMs. */
  rain(art: string, element: string, x0: number, x1: number, groundY: number, n: number, spanMs: number,
    o: { height?: number; duration?: number; scale?: number; onLand?: (x: number) => void } = {}): void {
    for (let i = 0; i < n; i++) {
      const x = x0 + (x1 - x0) * ((i + Math.random()) / n);
      const y = groundY - 6 - Math.random() * 10;
      this.fall(art, element, x, y, {
        delay: Math.random() * spanMs, height: (o.height ?? 260) * (0.85 + Math.random() * 0.3),
        duration: o.duration ?? 300, scale: o.scale, onHit: () => o.onLand?.(x),
      });
    }
  }

  /** Fileira de efeitos no chão de x0 até x1 (ou ao contrário), um depois do outro. */
  along(art: string, element: string, from: number, to: number, y: number, step: number, msPerStep: number,
    o: { fps?: number; scale?: number; repeat?: number; originY?: number; depth?: number } = {}): void {
    const n = Math.max(1, Math.ceil(Math.abs(to - from) / step));
    for (let i = 0; i <= n; i++) {
      const x = from + (to - from) * (i / n);
      this.fx(art, element, x + (Math.random() - 0.5) * step * 0.4, y, { ...o, delay: i * msPerStep });
    }
  }

  /** Rachadura no chão que corre de `from` até `to`, brilha e some. */
  crack(from: number, to: number, groundY: number, color: number, runMs: number, holdMs: number): void {
    const g = this.scene.add.graphics().setDepth(9);
    const pts: [number, number][] = [];
    const n = Math.max(2, Math.round(Math.abs(to - from) / 14));
    for (let i = 0; i <= n; i++) pts.push([from + (to - from) * (i / n), groundY + 3 + (i % 2 ? -2 : 2) + Math.round((Math.random() - 0.5) * 3)]);
    const draw = (k: number): void => {
      g.clear();
      const upto = Math.max(1, Math.floor(k * n));
      g.lineStyle(5, color, 0.35).beginPath().moveTo(...pts[0]);
      for (let i = 1; i <= upto; i++) g.lineTo(...pts[i]);
      g.strokePath();
      g.lineStyle(2, 0x000000, 0.9).beginPath().moveTo(...pts[0]);
      for (let i = 1; i <= upto; i++) g.lineTo(...pts[i]);
      g.strokePath();
    };
    const t = { k: 0 };
    this.scene.tweens.add({ targets: t, k: 1, duration: runMs, onUpdate: () => draw(t.k) });
    this.scene.tweens.add({ targets: g, alpha: 0, delay: runMs + holdMs, duration: 300, onComplete: () => g.destroy() });
  }

  /** Onda no chão que corre de `from` até `to` (gelo da nevasca, poeira do golpe). */
  sweep(art: string, element: string, from: number, to: number, groundY: number, ms: number, scale: number): void {
    const key = this.pxAnim(art, element, 14, true);
    const s = this.scene.add.sprite(from, groundY - 6, key, 0).setScale(scale).setDepth(902).setAlpha(0.95);
    s.play({ key, repeat: -1 });
    this.scene.tweens.add({
      targets: s, x: to, duration: ms, ease: 'Quad.easeOut',
      onComplete: () => this.scene.tweens.add({ targets: s, alpha: 0, scale: scale * 1.3, duration: 180, onComplete: () => s.destroy() }),
    });
  }

  /** Partículas avulsas de uma cor (sobe/cai), sem precisar de id no manifesto. */
  motes(x0: number, x1: number, y: number, color: number, n: number, rise: boolean): void {
    const key = `motes.${color}.${rise}`;
    let em = this.emitters[key];
    if (!em) {
      em = this.scene.add.particles(0, 0, 'vfx.dot', {
        lifespan: 900, speedY: rise ? { min: -80, max: -30 } : { min: 20, max: 60 }, speedX: { min: -15, max: 15 },
        scale: { start: 1.5, end: 0 }, alpha: { start: 1, end: 0 }, tint: color, emitting: false,
      }).setDepth(903);
      this.emitters[key] = em;
    }
    for (let i = 0; i < n; i++) em.explode(1, x0 + Math.random() * (x1 - x0), y - Math.random() * 8);
  }

  destroy(): void {
    for (const em of Object.values(this.emitters)) em.destroy();
    this.emitters = {};
  }
}