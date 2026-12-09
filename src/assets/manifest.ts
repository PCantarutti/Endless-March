// ─────────────────────────────────────────────────────────────────────────────
// ★ Manifesto central de assets.
// O core e os dados de jogo só conhecem IDS deste arquivo ('hero.knight',
// 'enemy.slime_green', 'biome.forest', 'vfx.crit'...), nunca caminhos.
//
// Para trocar um placeholder por arte real:
//   1. Coloque o arquivo em public/assets/
//   2. Troque `source` de { kind: 'placeholder' } por
//      { kind: 'spritesheet', file: 'assets/hero_knight.png', frameWidth: 48, frameHeight: 48 }
//      ou { kind: 'atlas', file: 'assets/hero.json', json: 'assets/hero.atlas.txt' }
//   3. Ajuste anchor/scale/offset/flipX se a arte vier torto.
// Nada mais muda — a lógica do jogo nem fica sabendo.
//
// Animações padrão esperadas: idle, walk, attack, cast, hit, death.
// Extras opcionais: attack2, special, spawn, stunned.
// Fallback: animação ausente → a mais próxima (attack2→attack, qualquer→idle);
// sprite ausente → placeholder colorido (aviso no console só em dev).
// ─────────────────────────────────────────────────────────────────────────────

import monsters from './monsters.json';
import heroes from './heroes.json';
import { MONSTER_DATA } from '../data/monsterData';

export type AnimName ='idle' | 'walk' | 'attack' | 'cast' | 'hit' | 'death' | (string & {});

export interface SpriteSourcePlaceholder {
  kind: 'placeholder';
  w: number;
  h: number;
  color: string;
}

export interface SpriteSourceSheet {
  kind: 'spritesheet';
  file: string;
  frameWidth: number;
  frameHeight: number;
}

export interface SpriteSourceAtlas {
  kind: 'atlas';
  /** imagem da atlas */
  file: string;
  /** JSON no formato TexturePacker (array) ou Aseprite */
  json: string;
}

export type SpriteSource = SpriteSourcePlaceholder | SpriteSourceSheet | SpriteSourceAtlas;

export interface AnimDef {
  /** índices dos frames na spritesheet/atlas */
  frames: number[];
  fps: number;
  loop: boolean;
  /** frame (índice dentro de frames) em que o golpe "acerta" — a view
   *  sincroniza o número de dano/VFX neste frame */
  hitFrame?: number;
  /** animação para a qual voltar ao terminar (default: 'idle') */
  returnTo?: AnimName;
}

export interface CharacterDef {
  source: SpriteSource;
  /** ponto de pivotamento; 0.5/1 = centralizado, pé no chão */
  anchor: { x: number; y: number };
  scale?: number;
  /** offsets em px na tela (offsetY: + desce; usado pela CharacterView) */
  offsetX?: number;
  offsetY?: number;
  /** espelha horizontalmente quando a arte vier virada pro lado errado */
  flipX?: boolean;
  /** arte estática (PNG olhando p/ a direita) que substitui o sprite gerado em
   *  código; a view mantém o movimento procedural (balanço, investida, piscar) */
  image?: string;
  /** área de hitbox em px (alinhada ao anchor) */
  hitbox: { w: number; h: number };
  /** px da textura por unidade de arte (padrão 1). As spritesheets reconstruídas
   *  (tools/pixelfix) saem com 2: 1 px do jogo na escala 2. scale, hitbox e offsets
   *  continuam em unidades de arte; a view desenha a textura com scale / res. */
  res?: number;
  /** corpo ajustado na tela de dev: substitui a hitbox (spritesheet) ou o
   *  tamanho da textura (arte estática) na barra de vida e na distância */
  body?: { w: number; h: number };
  animations: Partial<Record<AnimName, AnimDef>>;
}

export interface ParallaxLayerDef {
  texture: SpriteSource;
  /** velocidade relativa à câmera (0 = parado, 1 = junto) */
  speed: number;
  /** repete horizontalmente (tile) */
  tile: boolean;
  /** altura em px (default: estica na tela) */
  height?: number;
  /** offset vertical a partir do chão */
  offsetY?: number;
}

export interface BackgroundDef {
  layers: ParallaxLayerDef[];
}

export type VfxDef =
  | { kind: 'particles'; color: string; count: number; life: number; speed?: number; gravity?: number }
  | { kind: 'spritesheet'; source: SpriteSourceSheet | SpriteSourceAtlas; fps: number; loop: boolean };

export interface AssetManifest {
  version: number;
  characters: Record<string, CharacterDef>;
  backgrounds: Record<string, BackgroundDef>;
  vfx: Record<string, VfxDef>;
  /** ícone por base de item; '_fallback' para bases sem ícone próprio */
  itemIcons: Record<string, string>;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Animação de fallback: attack2→attack, qualquer→attack; sem nada→idle. */
export function resolveAnim(
  def: CharacterDef | undefined,
  name: AnimName,
): { anim: AnimName; frame?: AnimDef } | null {
  if (!def) return null;
  const order: AnimName[] = [name];
  if (name === 'attack2' || name === 'special') order.push('attack');
  if (name === 'cast') order.push('attack');
  if (name === 'stunned') order.push('hit');
  order.push('idle');
  for (const n of order) {
    const a = def.animations[n];
    if (a) return { anim: n, frame: a };
  }
  return null;
}

/** Personagem placeholder rápido (usada pelo AssetLoader quando não há arte). */
function ph(w: number, h: number, color: string): SpriteSourcePlaceholder {
  return { kind: 'placeholder', w, h, color };
}

const stdAnims = (o?: Partial<Record<AnimName, AnimDef>>): Partial<Record<AnimName, AnimDef>> => ({
  idle: { frames: [0], fps: 4, loop: true },
  walk: { frames: [0], fps: 8, loop: true },
  attack: { frames: [0], fps: 12, loop: false, hitFrame: 0, returnTo: 'idle' },
  hit: { frames: [0], fps: 10, loop: false, returnTo: 'idle' },
  death: { frames: [0], fps: 8, loop: false },
  ...o,
});

// Gera defs de inimigo a partir dos dados (cor/tamanho vêm do EnemyDef em
// tempo de carga — aqui só a estrutura; ver buildEnemyChar em manifest consumers)
export function enemyChar(tint: string, w: number, h: number, boss = false): CharacterDef {
  return {
    source: ph(w, h, tint),
    anchor: { x: 0.5, y: 1 },
    scale: boss ? 1 : 1,
    hitbox: { w: Math.round(w * 0.8), h: Math.round(h * 0.9) },
    animations: stdAnims(),
  };
}

// Golem de Pedra: arte própria (tools/golem, recortada e reconstruída pelo build dos
// monstros), 8 frames: 0-3 andando, 4-7 golpe no chão (ergue, desce, impacto,
// guarda), sem quadro parado. Mesma pasta e mesmo monsters.json dos outros.
const GOLEM_ANIMS: Partial<Record<AnimName, AnimDef>> = {
  idle: { frames: [7], fps: 4, loop: true },
  walk: { frames: [0, 1, 2, 3], fps: 7, loop: true },
  // frames repetidos = segura a pose (ergue longo, desce rápido, impacto longo)
  attack: { frames: [4, 4, 4, 5, 5, 6, 6, 6, 7, 7], fps: 7, loop: false, hitFrame: 5, returnTo: 'idle' },
  hit: { frames: [7], fps: 10, loop: false, returnTo: 'idle' },
  death: { frames: [6], fps: 4, loop: false },
};
/** monstros com quadros fora do padrão de 9 (arte própria) */
const CUSTOM_ANIMS: Record<string, Partial<Record<AnimName, AnimDef>>> = { rock_golem: GOLEM_ANIMS };

// Heróis: public/assets/heroes/<id>.png (+ <id>_portrait.png), dados em heroes.json
// (gerados pelo build de cada herói, ex.: tools/knight/build_v2.py; tela de dev heroes.html).
export interface HeroMeta { fw: number; fh: number; res: number; portrait: { w: number; h: number } }
export const HEROES = heroes as Record<string, HeroMeta>;
export const heroSheetUrl = (id: string): string => `assets/heroes/${id}.png`;
export const heroPortraitUrl = (id: string): string => `assets/heroes/${id}_portrait.png`;

// Monstros: public/assets/monsters/<id>.png, 9 frames (0-3 andando, 4-7 atacando:
// prepara, golpe, impacto, volta; 8 parado), arte olhando p/ direita, pés na última linha.
// Gerados por tools/monsters/build.py, que também escreve monsters.json.
interface MonsterMeta { fw: number; fh: number; res?: number; hitbox: { w: number; h: number }; attackFps: number }

function monsterChar(id: string, m: MonsterMeta): CharacterDef {
  return {
    source: { kind: 'spritesheet', file: `assets/monsters/${id}.png`, frameWidth: m.fw, frameHeight: m.fh },
    anchor: { x: 0.5, y: 1 },
    scale: 2, // mesma densidade de pixel do cavaleiro (inteira: 1.5 deixava pixels desiguais)
    res: m.res,
    hitbox: m.hitbox,
    animations: CUSTOM_ANIMS[id] ?? {
      idle: { frames: [8], fps: 4, loop: true },
      walk: { frames: [0, 1, 2, 3], fps: 7, loop: true },
      // frames repetidos seguram a pose; attackFps (do build) faz o golpe caber no intervalo de ataque
      attack: { frames: [4, 4, 5, 6, 6, 6, 7, 7], fps: m.attackFps, loop: false, hitFrame: 3, returnTo: 'idle' },
      hit: { frames: [8], fps: 10, loop: false, returnTo: 'idle' },
      death: { frames: [8], fps: 4, loop: false },
    },
  };
}

// ── O manifesto ──────────────────────────────────────────────────────────────

export const manifest: AssetManifest = {
  version: 1,

  characters: {
    // Cavaleiro: public/assets/heroes/knight.png, 20 frames (tamanho e res em heroes.json),
    // pés na última linha. Gerada por tools/knight/build_v2.py (parado C, andar B, ataques A/B, morte B).
    'hero.knight': {
      source: { kind: 'spritesheet', file: heroSheetUrl('knight'), frameWidth: HEROES.knight.fw, frameHeight: HEROES.knight.fh },
      anchor: { x: 0.5, y: 1 },
      scale: 2,
      res: HEROES.knight.res,
      // largura/altura do CORPO (não do frame): usada p/ barra de HP e distância de combate
      hitbox: { w: 42, h: 54 },
      animations: {
        idle: { frames: [0, 1, 2, 3], fps: 5, loop: true },
        walk: { frames: [4, 5, 6, 7], fps: 6, loop: true },
        // ergue, desce, IMPACTO (hitFrame 3), volta — attack e attack2 se alternam (CharacterView)
        attack: { frames: [8, 8, 9, 10, 10, 10, 11, 11], fps: 18, loop: false, hitFrame: 3, returnTo: 'idle' },
        attack2: { frames: [12, 12, 13, 14, 14, 14, 15, 15], fps: 18, loop: false, hitFrame: 3, returnTo: 'idle' },
        hit: { frames: [0], fps: 10, loop: false, returnTo: 'idle' },
        // golpe, cambaleia, cai soltando espada e escudo, deitado
        death: { frames: [16, 17, 18, 19], fps: 6, loop: false },
      },
    },
    // Inimigos: as cores/tamanhos reais vêm de data/enemies.ts via
    // enemyChar(); o manifesto só declara os ids que os dados usam.
    'enemy.slime_green': enemyChar('#7ed957', 22, 16),
    'enemy.wolf_gray': enemyChar('#9a9a9a', 30, 20),
    'enemy.bandit': enemyChar('#c98a4b', 24, 34),
    'enemy.poison_mushroom': enemyChar('#b06ad4', 20, 24),
    'enemy.goblin_scout': enemyChar('#5fae5f', 22, 28),
    'enemy.cave_bat': enemyChar('#6b5b8a', 20, 14),
    'enemy.skeleton': enemyChar('#e8e4d0', 24, 34),
    'enemy.cave_spider': enemyChar('#3d2f4d', 26, 16),
    'enemy.dark_acolyte': enemyChar('#4a3b6b', 24, 34),
    'enemy.sand_scorpion': enemyChar('#d4a24e', 28, 16),
    'enemy.mummy': enemyChar('#cfc39a', 26, 36),
    'enemy.dune_stalker': enemyChar('#b8834a', 26, 32),
    'enemy.sand_wizard': enemyChar('#e0c060', 24, 34),
    'enemy.cobra': enemyChar('#4e8a3d', 24, 14),
    'enemy.ice_wolf': enemyChar('#a8c8e0', 30, 20),
    'enemy.frost_shard': enemyChar('#7ab8dc', 18, 26),
    'enemy.frost_mage': enemyChar('#5890c0', 24, 34),
    'enemy.snow_yeti': enemyChar('#dce8f0', 40, 48),
    'enemy.ice_elemental': enemyChar('#88c0e8', 26, 34),
    'enemy.imp': enemyChar('#d4552e', 20, 26),
    'enemy.lava_slime': enemyChar('#e8622e', 24, 18),
    'enemy.flame_knight': enemyChar('#c03818', 28, 38),
    'enemy.magma_worm': enemyChar('#a03010', 32, 20),
    'enemy.firebat': enemyChar('#f07830', 20, 14),
    'enemy.boss_goblin_king': enemyChar('#3d8a3d', 44, 52, true),
    'enemy.boss_golem_ancient': enemyChar('#6a5f4a', 52, 60, true),
    'enemy.boss_sand_wraith': enemyChar('#c0a050', 40, 52, true),
    'enemy.boss_frost_titan': enemyChar('#4878a0', 56, 64, true),
    'enemy.boss_demon_lord': enemyChar('#8a1818', 48, 58, true),
    'enemy.bog_slime': enemyChar('#6a8a3a', 24, 18),
    'enemy.swamp_cobra': enemyChar('#4a7a4a', 26, 14),
    'enemy.marsh_bat': enemyChar('#5a6a4a', 20, 14),
    'enemy.rot_mushroom': enemyChar('#8a7a3a', 22, 26),
    'enemy.lizardman': enemyChar('#3a8a6a', 24, 36),
    'enemy.ghoul': enemyChar('#7a8a6a', 24, 34),
    'enemy.grave_bat': enemyChar('#5a4a6a', 20, 14),
    'enemy.bone_spider': enemyChar('#d8d0b0', 26, 16),
    'enemy.crypt_worm': enemyChar('#8a6a7a', 30, 20),
    'enemy.wraith_knight': enemyChar('#6a7aa8', 28, 38),
    'enemy.void_shard': enemyChar('#a070e0', 18, 26),
    'enemy.abyss_slime': enemyChar('#6040c0', 24, 18),
    'enemy.void_spider': enemyChar('#4a3080', 26, 16),
    'enemy.void_wolf': enemyChar('#7a60c0', 30, 20),
    'enemy.star_elemental': enemyChar('#c0a0ff', 28, 36),
    'enemy.boss_bog_golem': enemyChar('#4a6a3a', 54, 62, true),
    'enemy.boss_lich': enemyChar('#8a7ab0', 42, 56, true),
    'enemy.boss_void_demon': enemyChar('#5a30a0', 52, 60, true),
    // arte real (andar + atacar) sobrescreve os placeholders acima
    ...Object.fromEntries(Object.entries(monsters).map(([id, m]) => [`enemy.${id}`, monsterChar(id, m)])),
  },

  backgrounds: {
    'biome.forest': {
      layers: [
        { texture: ph(960, 240, '#1d3317'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#28481f'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#33602a'), speed: 1.0, tile: true },
      ],
    },
    'biome.cave': {
      layers: [
        { texture: ph(960, 240, '#181826'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#232338'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#2f2f4a'), speed: 1.0, tile: true },
      ],
    },
    'biome.desert': {
      layers: [
        { texture: ph(960, 240, '#4a3717'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#6b5122'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#8f6f33'), speed: 1.0, tile: true },
      ],
    },
    'biome.ice': {
      layers: [
        { texture: ph(960, 240, '#17303f'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#22475c'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#336880'), speed: 1.0, tile: true },
      ],
    },
    'biome.volcano': {
      layers: [
        { texture: ph(960, 240, '#331510'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#4d2115'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#73301a'), speed: 1.0, tile: true },
      ],
    },
    'biome.swamp': {
      layers: [
        { texture: ph(960, 240, '#1e2e26'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#2a4034'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#3a5640'), speed: 1.0, tile: true },
      ],
    },
    'biome.graveyard': {
      layers: [
        { texture: ph(960, 240, '#221c32'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#2e2640'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#3e344e'), speed: 1.0, tile: true },
      ],
    },
    'biome.abyss': {
      layers: [
        { texture: ph(960, 240, '#1c1636'), speed: 0.2, tile: true },
        { texture: ph(960, 198, '#281e4a'), speed: 0.5, tile: true },
        { texture: ph(960, 90, '#36285e'), speed: 1.0, tile: true },
      ],
    },
  },

  vfx: {
    'vfx.crit': { kind: 'particles', color: '#ffcc33', count: 10, life: 350, speed: 120, gravity: 300 },
    'vfx.hit': { kind: 'particles', color: '#ffffff', count: 5, life: 220, speed: 90, gravity: 250 },
    'vfx.poison': { kind: 'particles', color: '#7ed957', count: 6, life: 500, speed: 40, gravity: -60 },
    'vfx.bleed': { kind: 'particles', color: '#cc3333', count: 6, life: 400, speed: 70, gravity: 300 },
    'vfx.explode': { kind: 'particles', color: '#ff7733', count: 18, life: 500, speed: 180, gravity: 100 },
    'vfx.shield': { kind: 'particles', color: '#88bbff', count: 8, life: 400, speed: 50, gravity: -30 },
    'vfx.stun': { kind: 'particles', color: '#ffee66', count: 6, life: 600, speed: 30, gravity: -80 },
    'vfx.chest': { kind: 'particles', color: '#ffcc33', count: 14, life: 600, speed: 100, gravity: -40 },
    'vfx.levelup': { kind: 'particles', color: '#66ffcc', count: 16, life: 700, speed: 90, gravity: -120 },
    'vfx.death': { kind: 'particles', color: '#999999', count: 12, life: 500, speed: 80, gravity: 200 },
    'vfx.aoe': { kind: 'particles', color: '#ff9944', count: 14, life: 450, speed: 150, gravity: 80 },
  },

  itemIcons: {
    '_fallback': 'assets/icons/generic.png',
  },
};

// Arte dos inimigos: public/assets/enemies/<id>.png, gerada por
// tools/enemies/build.py (fundo removido, reduzida p/ a densidade do cavaleiro).
// Inimigo fora da lista continua com o sprite gerado em código (ou spritesheet).
export const ENEMY_ART = [
  'abyss_slime', 'bandit', 'bog_slime', 'bone_spider', 'boss_bog_golem', 'boss_demon_lord',
  'boss_frost_titan', 'boss_goblin_king', 'boss_lich', 'boss_sand_wraith', 'boss_void_demon',
  'cave_bat', 'cave_spider', 'cobra', 'crypt_worm', 'dark_acolyte', 'dune_stalker', 'firebat',
  'flame_knight', 'frost_mage', 'frost_shard', 'ghoul', 'goblin_scout', 'grave_bat',
  'ice_elemental', 'ice_wolf', 'imp', 'lava_slime', 'lizardman', 'magma_worm', 'marsh_bat',
  'mummy', 'poison_mushroom', 'rot_mushroom', 'sand_scorpion', 'sand_wizard', 'skeleton',
  'slime_green', 'snow_yeti', 'star_elemental', 'swamp_cobra', 'void_shard', 'void_spider',
  'void_wolf', 'wolf_gray', 'wraith_knight',
];
for (const id of ENEMY_ART) {
  const def = manifest.characters[`enemy.${id}`];
  // quem tem animação (monsters.json) usa a spritesheet; a arte estática é só reserva
  if (def && !(id in monsters)) Object.assign(def, { image: `assets/enemies/${id}.png`, scale: 2 });
}

/** escala de cada personagem antes dos ajustes da tela de dev */
export const BASE_SCALE: Record<string, number> =
  Object.fromEntries(Object.entries(manifest.characters).map(([k, d]) => [k, d.scale ?? 1]));

// escala e ajuste fino feitos na tela de dev dos monstros (monsters.html)
for (const [id, v] of Object.entries(MONSTER_DATA.scale)) {
  const def = manifest.characters[`enemy.${id}`];
  if (def) def.scale = v;
}
/** reaplica MONSTER_DATA.sprite (a tela de dev chama a cada edição) */
export function applySpriteTune(id: string): void {
  const def = manifest.characters[`enemy.${id}`];
  if (!def) return;
  const t = MONSTER_DATA.sprite[id] ?? {};
  def.offsetY = t.offsetY;
  def.flipX = t.flipX;
  def.body = t.bodyW || t.bodyH ? { w: t.bodyW ?? def.hitbox.w, h: t.bodyH ?? def.hitbox.h } : undefined;
}
for (const id of Object.keys(MONSTER_DATA.sprite)) applySpriteTune(id);

/** escala do mini-chefe: a da tela de dev ou 30% acima da escala do sprite no manifesto */
export const eliteScale = (spriteId: string): number =>
  MONSTER_DATA.eliteScale[spriteId.replace(/^enemy\./, '')] ?? (manifest.characters[spriteId]?.scale ?? 1) * 1.3;
