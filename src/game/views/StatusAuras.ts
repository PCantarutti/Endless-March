// ─────────────────────────────────────────────────────────────────────────────
// VFX persistente de status: enquanto o efeito durar, vários pontos de VFX
// pixel art ficam presos no corpo do alvo (chamas, bolhas, gotas, flocos,
// estrelas); escudo = bolha translúcida, fúria = silhueta em aura. A cena chama sync() todo frame com os efeitos ativos.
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
};

/** Fúria (buffDamage): aura = silhueta do próprio monstro, em vermelho/laranja,
 *  um pouco maior, atrás dele, pulsando — não confunde com o fogo da queimadura. */
const RAGE_LAYERS: [color: number, scale: number, alpha: number][] = [[0xff2a1a, 1.18, 0.45], [0xff9a3d, 1.08, 0.35]];

interface Aura { sprites: Phaser.GameObjects.Sprite[]; points: [number, number][] }

export class StatusAuras {
  private auras = new Map<string, Map<string, Aura>>();
  private rage = new Map<string, { layers: Phaser.GameObjects.Sprite[]; nextMote: number }>();
  /** escudo: bolha azul translúcida em volta do corpo (desenhada, acompanha o tamanho) */
  private bubbles = new Map<string, { g: Phaser.GameObjects.Graphics; view: CharacterView }>();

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
    this.syncBubble(key, view, want.has('shield'));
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
          const s = this.scene.add.sprite(0, 0, key2, 0).setScale(scale).setDepth(899);
          s.play({ key: key2, repeat: -1, startFrame: (i * 2) % Math.max(1, frames) });
          return s;
        });
        a = { sprites, points };
        byType.set(type, a);
      }
      a.sprites.forEach((s, i) => {
        // stun (acima da cabeça) fica fora da arte
        const [fy, fx] = a!.points[i];
        const p = type === 'stun' ? view.bodyPoint(fy, fx) : view.bodyPointOnPixels(fy, fx);
        s.setPosition(p.x, p.y).setScale(scale);
      });
    }
  }

  private syncBubble(key: string, view: CharacterView | undefined, on: boolean): void {
    let b = this.bubbles.get(key);
    if (!on || !view) {
      if (b) { this.popBubble(b.g, b.view); this.bubbles.delete(key); }
      return;
    }
    if (!b) {
      // surge pequena e cresce com um "pulo" até envolver o corpo
      const g = this.scene.add.graphics().setDepth(11).setScale(0.4).setAlpha(0);
      this.scene.tweens.add({ targets: g, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
      b = { g, view };
      this.bubbles.set(key, b);
    }
    const c = view.bodyPoint(0.5);
    const w = view.bodyWidth() * 1.35 + 14, h = view.bodyHeight() * 1.2 + 14;
    const t = this.scene.time.now / 1000;
    const pulse = Math.sin(t * 3.2);
    const g = b.g.setPosition(c.x, c.y).clear();
    // corpo da bolha: azul bem transparente, respirando
    g.fillStyle(0x4aa8ff, 0.15 + pulse * 0.04).fillEllipse(0, 0, w, h);
    // borda clara e um aro interno fraco (dá volume de esfera)
    g.lineStyle(2, 0x9fd6ff, 0.8).strokeEllipse(0, 0, w, h);
    g.lineStyle(1, 0xffffff, 0.22).strokeEllipse(0, 0, w * 0.86, h * 0.88);
    // reflexos: brilho grande no alto à esquerda e um pequeno embaixo à direita
    g.fillStyle(0xffffff, 0.5).fillEllipse(-w * 0.22, -h * 0.3, w * 0.24, h * 0.09);
    g.fillStyle(0xffffff, 0.35).fillEllipse(-w * 0.32, -h * 0.17, w * 0.06, h * 0.05);
    g.fillStyle(0xffffff, 0.18).fillEllipse(w * 0.24, h * 0.3, w * 0.16, h * 0.05);
  }

  /** escudo acabou: a bolha estoura (abre e some) soltando gotinhas azuis */
  private popBubble(g: Phaser.GameObjects.Graphics, view: CharacterView): void {
    this.scene.tweens.add({ targets: g, scale: 1.25, alpha: 0, duration: 180, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
    if (view.isDestroyed()) return;
    const w = view.bodyWidth() * 1.35 + 14;
    this.vfx.motes(g.x - w / 2, g.x + w / 2, g.y + view.bodyHeight() * 0.3, 0x9fd6ff, 14, true);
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
