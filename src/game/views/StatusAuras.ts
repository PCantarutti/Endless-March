// ─────────────────────────────────────────────────────────────────────────────
// VFX persistente de status: enquanto o efeito durar, vários pontos de VFX
// pixel art ficam presos no corpo do alvo (chamas, bolhas, gotas, flocos,
// estrelas, escudo, fúria). A cena chama sync() todo frame com os efeitos ativos.
// ─────────────────────────────────────────────────────────────────────────────

import type Phaser from 'phaser';
import type { CharacterView } from './CharacterView';
import type { Vfx } from './Vfx';

/** efeito → [arte, elemento, fps, pontos [fy, fx] no corpo] */
const AURAS: Record<string, [string, string, number, [number, number][]]> = {
  burn: ['burn', 'fire', 10, [[0.2, -0.3], [0.5, 0.3], [0.78, -0.1]]],
  poison: ['poison', 'poison', 7, [[0.3, 0.25], [0.6, -0.3], [0.85, 0.1]]],
  bleed: ['bleed', 'blood', 7, [[0.35, -0.3], [0.6, 0.3], [0.85, -0.05]]],
  chill: ['chill', 'ice', 6, [[0.2, 0.3], [0.5, -0.3], [0.8, 0.15]]],
  stun: ['stun', 'stun', 12, [[1.1, 0]]],
  shield: ['shield', 'shield', 1, [[0.5, 0.5]]],
  buffDamage: ['burn', 'rage', 12, [[0.1, -0.45], [0.1, 0.45], [0.95, 0]]],
};

interface Aura { sprites: Phaser.GameObjects.Sprite[]; points: [number, number][] }

export class StatusAuras {
  private auras = new Map<string, Map<string, Aura>>();

  constructor(private scene: Phaser.Scene, private vfx: Vfx) {}

  /** key = alvo ('hero', 'e12'); effects = tipos ativos e já mostrados. */
  sync(key: string, view: CharacterView | undefined, effects: Iterable<string>): void {
    let byType = this.auras.get(key);
    const want = new Set(view && !view.isDead() && !view.isDestroyed() ? effects : []);
    if (!byType) { byType = new Map(); this.auras.set(key, byType); }
    for (const [type, a] of byType) {
      if (!want.has(type)) { a.sprites.forEach((s) => s.destroy()); byType.delete(type); }
    }
    if (!view || want.size === 0) return;
    // escala do VFX acompanha o tamanho do corpo (slime pequeno ≠ chefão)
    const scale = Math.max(0.5, Math.min(1, Math.round(view.bodyHeight() / 45) / 2));
    for (const type of want) {
      const cfg = AURAS[type];
      if (!cfg) continue;
      let a = byType.get(type);
      if (!a) {
        const [art, element, fps, points] = cfg;
        const key2 = this.vfx.animKey(art, element, fps);
        const frames = this.scene.textures.get(key2).frameTotal - 1; // -1: __BASE
        const sprites = points.map((_, i) => {
          const s = this.scene.add.sprite(0, 0, key2, 0).setScale(scale).setDepth(type === 'shield' ? 903 : 899);
          if (type === 'shield') s.setAlpha(0.7);
          s.play({ key: key2, repeat: -1, startFrame: (i * 2) % Math.max(1, frames) });
          return s;
        });
        a = { sprites, points };
        byType.set(type, a);
      }
      a.sprites.forEach((s, i) => {
        // stun (acima da cabeça) e shield (envolve o corpo) ficam fora da arte
        const [fy, fx] = a!.points[i];
        const p = type === 'stun' || type === 'shield' ? view.bodyPoint(fy, fx) : view.bodyPointOnPixels(fy, fx);
        s.setPosition(p.x, p.y).setScale(scale);
      });
    }
  }

  /** Remove alvos que não existem mais. */
  prune(alive: Set<string>): void {
    for (const key of [...this.auras.keys()]) {
      if (!alive.has(key)) { this.sync(key, undefined, []); this.auras.delete(key); }
    }
  }
}
