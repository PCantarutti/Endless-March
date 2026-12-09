// ─────────────────────────────────────────────────────────────────────────────
// VFX persistente de status: enquanto o efeito durar, vários pontos de VFX
// pixel art ficam presos no corpo do alvo (chamas, bolhas, gotas, flocos,
// estrelas, escudo, fúria). A cena chama sync() todo frame com os efeitos ativos.
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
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
};

/** Fúria (buffDamage): aura = silhueta do próprio monstro, em vermelho/laranja,
 *  um pouco maior, atrás dele, pulsando — não confunde com o fogo da queimadura. */
const RAGE_LAYERS: [color: number, scale: number, alpha: number][] = [[0xff2a1a, 1.18, 0.45], [0xff9a3d, 1.08, 0.35]];

interface Aura { sprites: Phaser.GameObjects.Sprite[]; points: [number, number][] }

export class StatusAuras {
  private auras = new Map<string, Map<string, Aura>>();
  private rage = new Map<string, { layers: Phaser.GameObjects.Sprite[]; nextMote: number }>();

  constructor(private scene: Phaser.Scene, private vfx: Vfx) {}

  /** key = alvo ('hero', 'e12'); effects = tipos ativos e já mostrados. */
  sync(key: string, view: CharacterView | undefined, effects: Iterable<string>): void {
    let byType = this.auras.get(key);
    const want = new Set(view && !view.isDead() && !view.isDestroyed() ? effects : []);
    if (!byType) { byType = new Map(); this.auras.set(key, byType); }
    for (const [type, a] of byType) {
      if (!want.has(type)) { a.sprites.forEach((s) => s.destroy()); byType.delete(type); }
    }
    this.syncRage(key, view, want.has('buffDamage'));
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

  private syncRage(key: string, view: CharacterView | undefined, on: boolean): void {
    let r = this.rage.get(key);
    if (!on || !view) {
      if (r) { r.layers.forEach((s) => s.destroy()); this.rage.delete(key); }
      return;
    }
    const src = view.sprite;
    if (!r) {
      const layers = RAGE_LAYERS.map(([color]) => this.scene.add.sprite(src.x, src.y, src.texture.key, src.frame.name)
        .setOrigin(0.5, 1).setTintFill(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(src.depth - 1));
      r = { layers, nextMote: 0 };
      this.rage.set(key, r);
    }
    const t = this.scene.time.now / 1000;
    r.layers.forEach((s, i) => {
      const [, scale, alpha] = RAGE_LAYERS[i];
      const pulse = Math.sin(t * 6 + i * 1.3);
      // pés um pouco abaixo: a aura cresce pra fora do corpo, não só pra cima
      s.setTexture(src.texture.key, src.frame.name).setFlipX(src.flipX).setRotation(src.rotation)
        .setPosition(src.x, src.y + src.displayHeight * (scale - 1) * 0.3)
        .setScale(src.scaleX * (scale + pulse * 0.025), src.scaleY * (scale + pulse * 0.025))
        .setAlpha(alpha + pulse * 0.12).setVisible(src.visible);
    });
    // brasas subindo do corpo de tempos em tempos
    if (this.scene.time.now >= r.nextMote) {
      r.nextMote = this.scene.time.now + 160;
      const w = view.bodyWidth();
      this.vfx.motes(src.x - w / 2, src.x + w / 2, src.y - 4, 0xff5a30, 2, true);
    }
  }

  /** Remove alvos que não existem mais. */
  prune(alive: Set<string>): void {
    for (const key of [...this.auras.keys()]) {
      if (!alive.has(key)) { this.sync(key, undefined, []); this.auras.delete(key); }
    }
  }
}
