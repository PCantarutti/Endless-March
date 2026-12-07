// ─────────────────────────────────────────────────────────────────────────────
// Fundo de bioma em camadas de parallax. Cada camada é um tileSprite cuja
// posição horizontal deriva do scroll da câmera × speed da camada.
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { manifest } from '../../assets/manifest';
import { biomeById } from '../../data/biomes';

export class ParallaxView {
  private layers: { obj: Phaser.GameObjects.TileSprite; speed: number }[] = [];
  private sky: Phaser.GameObjects.GameObject[] = [];
  private ground: Phaser.GameObjects.GameObject[] = [];
  private width: number;

  constructor(
    private scene: Phaser.Scene,
    biomeId: string,
    width: number,
    height: number,
    groundY: number,
  ) {
    this.width = width;

    const biome = biomeById(biomeId);
    const bg = manifest.backgrounds[biome.backgroundId] ?? Object.values(manifest.backgrounds)[0];

    // céu: degradê vertical topo → horizonte (textura gerada 1x por bioma)
    const skyKey = `sky.${biome.id}`;
    if (!scene.textures.exists(skyKey)) {
      const cv = document.createElement('canvas');
      cv.width = 1;
      cv.height = height;
      const ctx = cv.getContext('2d')!;
      const grad = ctx.createLinearGradient(0, 0, 0, groundY);
      grad.addColorStop(0, biome.palette.sky);
      grad.addColorStop(1, biome.palette.horizon);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1, height);
      scene.textures.addCanvas(skyKey, cv);
    }
    this.sky.push(scene.add.image(0, 0, skyKey).setOrigin(0, 0).setDisplaySize(width, height)
      .setScrollFactor(0).setDepth(-100));

    // camadas (da mais distante pra mais próxima)
    bg.layers.forEach((layer, i) => {
      const key = `bg.${biome.backgroundId}.${i}`;
      const h = layer.height ?? (layer.texture.kind === 'placeholder' ? layer.texture.h : 120);
      const ts = scene.add.tileSprite(0, groundY - h + (layer.offsetY ?? 0), width, h, key)
        .setOrigin(0, 0).setScrollFactor(0).setDepth(-90 + i);
      this.layers.push({ obj: ts, speed: layer.speed });
    });

    // chão: tile pixel art (rola junto com a câmera) ou retângulo liso
    const groundKey = `bg.${biome.backgroundId}.ground`;
    if (scene.textures.exists(groundKey)) {
      const ts = scene.add.tileSprite(0, groundY, width, height - groundY, groundKey)
        .setOrigin(0, 0).setScrollFactor(0).setDepth(-10);
      this.layers.push({ obj: ts, speed: 1 });
    } else {
      this.ground.push(scene.add.rectangle(0, groundY, width * 4, height - groundY + 200,
        Phaser.Display.Color.HexStringToColor(biome.palette.ground).color)
        .setOrigin(0, 0).setScrollFactor(0).setDepth(-10));
    }
    // linha do chão
    this.ground.push(scene.add.rectangle(0, groundY, width * 4, 2, 0x000000, 0.3)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(-9));
  }

  /** scrollX da câmera → deslocamento de cada camada */
  update(scrollX: number): void {
    for (const { obj, speed } of this.layers) {
      obj.tilePositionX = scrollX * speed;
    }
  }

  destroy(): void {
    for (const o of [...this.sky, ...this.ground]) o.destroy();
    this.sky = [];
    this.ground = [];
    for (const l of this.layers) l.obj.destroy();
    this.layers = [];
  }
}