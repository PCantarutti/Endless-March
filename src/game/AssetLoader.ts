// ─────────────────────────────────────────────────────────────────────────────
// Carrega os assets a partir do manifesto. Placeholder → textura colorida
// gerada em código. Spritesheet/atlas reais → carregados pelo Phaser.
// Fallback: sprite/anim ausente → placeholder + aviso (só em dev).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { manifest } from '../assets/manifest';
import { pixelSpriteCanvas } from './pixelSprites';
import { sceneryCanvas, LAYERS } from './sceneryArt';

/** altura do tile de chão (GROUND_Y até o fim da tela) */
export const GROUND_H = 60;

const DEV = import.meta.env.DEV;

function hexToNum(hex: string): number {
  return Phaser.Display.Color.HexStringToColor(hex).color;
}

/** Cria a textura se não existir (placeholder colorido). */
export function ensureTexture(scene: Phaser.Scene, key: string, w: number, h: number, color: string): void {
  if (scene.textures.exists(key)) return;
  const g = scene.add.graphics();
  g.fillStyle(hexToNum(color), 1);
  g.fillRect(0, 0, w, h);
  // borda escura pra dar profundidade no placeholder
  g.lineStyle(1, 0x000000, 0.35);
  g.strokeRect(0, 0, w, h);
  g.generateTexture(key, w, h);
  g.destroy();
}

/** Carrega spritesheets/atlas reais declarados no manifesto (chamar no preload). */
export function preloadManifest(scene: Phaser.Scene): void {
  for (const [id, def] of Object.entries(manifest.characters)) {
    const src = def.source;
    if (def.image && !scene.textures.exists(id)) {
      scene.load.image(id, def.image); // arte estática no lugar do placeholder
    } else if (src.kind === 'spritesheet' && !scene.textures.exists(id)) {
      scene.load.spritesheet(id, src.file, { frameWidth: src.frameWidth, frameHeight: src.frameHeight });
    } else if (src.kind === 'atlas' && !scene.textures.exists(`${id}.atlas`)) {
      scene.load.atlas(`${id}.atlas`, src.file, src.json);
    }
  }
  for (const [bgId, bg] of Object.entries(manifest.backgrounds)) {
    bg.layers.forEach((layer, i) => {
      const key = `bg.${bgId}.${i}`;
      const src = layer.texture;
      if (src.kind === 'spritesheet' && !scene.textures.exists(key)) {
        scene.load.spritesheet(key, src.file, { frameWidth: src.frameWidth, frameHeight: src.frameHeight });
      }
    });
  }
}

/** Registra as animações Phaser '<id>:<anim>' de um personagem com spritesheet. */
function createAnims(scene: Phaser.Scene, id: string): void {
  const def = manifest.characters[id];
  for (const [name, a] of Object.entries(def.animations)) {
    const key = `${id}:${name}`;
    if (!a || scene.anims.exists(key)) continue;
    scene.anims.create({
      key,
      frames: scene.anims.generateFrameNumbers(id, { frames: a.frames }),
      frameRate: a.fps,
      repeat: a.loop ? -1 : 0,
    });
  }
}

/** Depois do preload: garante que todo id usado existe como textura. */
export function createPlaceholders(scene: Phaser.Scene): void {
  for (const [id, def] of Object.entries(manifest.characters)) {
    const src = def.source;
    if (src.kind === 'spritesheet' && scene.textures.exists(id)) {
      createAnims(scene, id);
    } else if (src.kind === 'placeholder') {
      const cv = scene.textures.exists(id) ? null : pixelSpriteCanvas(id, src.color, src.h);
      if (cv) scene.textures.addCanvas(id, cv);
      else ensureTexture(scene, id, src.w, src.h, src.color);
    } else if (!scene.textures.exists(id)) {
      if (DEV) console.warn(`[assets] sprite "${id}" não encontrado — usando placeholder magenta`);
      ensureTexture(scene, id, 24, 24, '#ff00ff');
    }
  }
  for (const [bgId, bg] of Object.entries(manifest.backgrounds)) {
    bg.layers.forEach((layer, i) => {
      const key = `bg.${bgId}.${i}`;
      if (layer.texture.kind === 'placeholder') {
        const cv = scene.textures.exists(key) ? null : sceneryCanvas(bgId, i, layer.texture.h);
        if (cv) scene.textures.addCanvas(key, cv);
        else ensureTexture(scene, key, layer.texture.w, layer.texture.h, layer.texture.color);
      } else if (!scene.textures.exists(key)) {
        ensureTexture(scene, key, 64, 64, '#ff00ff');
      }
    });
    // chão (tile pixel art gerado; sem arte → ParallaxView usa retângulo liso)
    const gk = `bg.${bgId}.ground`;
    const cv = scene.textures.exists(gk) ? null : sceneryCanvas(bgId, LAYERS, GROUND_H);
    if (cv) scene.textures.addCanvas(gk, cv);
  }
  // partícula branca genérica (tingida pelos VFX do manifesto)
  ensureTexture(scene, 'vfx.dot', 4, 4, '#ffffff');
}