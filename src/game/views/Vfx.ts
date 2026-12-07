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

  destroy(): void {
    for (const em of Object.values(this.emitters)) em.destroy();
    this.emitters = {};
  }
}