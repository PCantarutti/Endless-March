// ─────────────────────────────────────────────────────────────────────────────
// VFX por id do manifesto (partículas). Emite explosões pontuais nos eventos
// do core (crítico, veneno, explosão, baú, level up...).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { manifest } from '../../assets/manifest';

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

  /** Projétil (inimigo ranged): bolt que cruza até o alvo e estoura no impacto.
   *  260ms dá tempo de o jogador VER o tiro cruzando a tela. */
  projectile(fromX: number, fromY: number, toX: number, toY: number, color: number): void {
    const bolt = this.scene.add.rectangle(fromX, fromY, 12, 4, color).setDepth(901);
    bolt.setRotation(Math.atan2(toY - fromY, toX - fromX));
    this.scene.tweens.add({
      targets: bolt, x: toX, y: toY, duration: 260, ease: 'Quad.easeIn',
      onComplete: () => { bolt.destroy(); this.play('vfx.hit', toX, toY); },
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