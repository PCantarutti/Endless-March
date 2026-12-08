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
    o: { fps?: number; scale?: number; repeat?: number; originY?: number; delay?: number } = {}): void {
    const go = (): void => {
      const key = this.pxAnim(art, element, o.fps ?? 12);
      const s = this.scene.add.sprite(x, y, key, 0).setOrigin(0.5, o.originY ?? 0.5)
        .setScale(o.scale ?? 1).setDepth(902);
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

  destroy(): void {
    for (const em of Object.values(this.emitters)) em.destroy();
    this.emitters = {};
  }
}