// ─────────────────────────────────────────────────────────────────────────────
// Inimigos: 40 comuns + 8 chefes, 100% definidos por dados.
// O core só lê este arquivo; a renderização usa o spriteId (id do manifesto).
// attack: comportamento principal (ver AttackKind em core/types.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { AttackKind, BossSpecial } from '../core/types';
import { MONSTER_DATA } from './monsterData';

export type Weapon = 'sword' | 'dagger' | 'blunt';

export interface EnemyDef {
  id: string;
  name: string;
  /** id no manifesto de assets */
  spriteId: string;
  hp: number;
  damage: number;
  /** segundos entre ataques */
  attackInterval: number;
  attack: AttackKind;
  ranged: boolean;
  /** velocidade de aproximação (px/s) */
  speed: number;
  /** armadura do inimigo */
  armor: number;
  /** chance de esquiva */
  dodge: number;
  /** chance de crítico */
  critChance: number;
  /** cor do placeholder */
  tint: string;
  size: { w: number; h: number };
  boss?: boolean;
  /** ataques especiais (só chefões) */
  specials?: BossSpecial[];
  /** arma do golpe corpo a corpo (som): espada (metal ressoando), adaga (corte
   *  rápido zunindo) ou pancada (só o baque no herói). Ausente = pancada. */
  weapon?: Weapon;
}

export const ENEMIES: Record<string, EnemyDef> = {
  // ── Floresta ──────────────────────────────────────────────────────────────
  slime_green: {
    id: 'slime_green', name: 'Slime Verde', spriteId: 'enemy.slime_green',
    hp: 30, damage: 5, attackInterval: 1.6, attack: 'melee', ranged: false,
    speed: 30, armor: 0, dodge: 0, critChance: 0, tint: '#7ed957', size: { w: 22, h: 16 },
  },
  wolf_gray: {
    id: 'wolf_gray', name: 'Lobo Cinzento', spriteId: 'enemy.wolf_gray',
    hp: 45, damage: 8, attackInterval: 1.2, attack: 'melee', ranged: false,
    speed: 70, armor: 2, dodge: 0.08, critChance: 0.1, tint: '#9a9a9a', size: { w: 30, h: 20 },
  },
  bandit: {
    id: 'bandit', name: 'Bandido', spriteId: 'enemy.bandit',
    hp: 60, damage: 10, attackInterval: 1.4, attack: 'melee', ranged: false,
    speed: 50, armor: 4, dodge: 0.05, critChance: 0.08, tint: '#c98a4b', size: { w: 24, h: 34 }, weapon: 'dagger',
  },
  poison_mushroom: {
    id: 'poison_mushroom', name: 'Cogumelo Venenoso', spriteId: 'enemy.poison_mushroom',
    hp: 40, damage: 4, attackInterval: 2.0, attack: 'melee', ranged: false,
    speed: 20, armor: 0, dodge: 0, critChance: 0, tint: '#b06ad4', size: { w: 20, h: 24 },
  },
  goblin_scout: {
    id: 'goblin_scout', name: 'Batedor Goblin', spriteId: 'enemy.goblin_scout',
    hp: 50, damage: 9, attackInterval: 1.0, attack: 'melee', ranged: false,
    speed: 65, armor: 2, dodge: 0.12, critChance: 0.12, tint: '#5fae5f', size: { w: 22, h: 28 },
  },

  // ── Caverna ───────────────────────────────────────────────────────────────
  cave_bat: {
    id: 'cave_bat', name: 'Morcego da Caverna', spriteId: 'enemy.cave_bat',
    hp: 25, damage: 6, attackInterval: 1.1, attack: 'melee', ranged: false,
    speed: 85, armor: 0, dodge: 0.18, critChance: 0.05, tint: '#6b5b8a', size: { w: 20, h: 14 },
  },
  skeleton: {
    id: 'skeleton', name: 'Esqueleto', spriteId: 'enemy.skeleton',
    hp: 70, damage: 12, attackInterval: 1.5, attack: 'melee', ranged: false,
    speed: 45, armor: 6, dodge: 0.03, critChance: 0.06, tint: '#e8e4d0', size: { w: 24, h: 34 }, weapon: 'sword',
  },
  cave_spider: {
    id: 'cave_spider', name: 'Aranha da Caverna', spriteId: 'enemy.cave_spider',
    hp: 45, damage: 7, attackInterval: 1.3, attack: 'melee', ranged: false,
    speed: 60, armor: 2, dodge: 0.1, critChance: 0.05, tint: '#3d2f4d', size: { w: 26, h: 16 },
  },
  rock_golem: {
    id: 'rock_golem', name: 'Golem de Pedra', spriteId: 'enemy.rock_golem',
    hp: 140, damage: 16, attackInterval: 3.2, attack: 'shield', ranged: false,
    speed: 25, armor: 12, dodge: 0, critChance: 0, tint: '#8a7f6a', size: { w: 36, h: 44 },
  },
  dark_acolyte: {
    id: 'dark_acolyte', name: 'Acólito das Trevas', spriteId: 'enemy.dark_acolyte',
    hp: 55, damage: 11, attackInterval: 1.8, attack: 'ranged', ranged: true,
    speed: 40, armor: 2, dodge: 0.06, critChance: 0.08, tint: '#4a3b6b', size: { w: 24, h: 34 },
  },

  // ── Deserto ───────────────────────────────────────────────────────────────
  sand_scorpion: {
    id: 'sand_scorpion', name: 'Escorpião da Areia', spriteId: 'enemy.sand_scorpion',
    hp: 65, damage: 10, attackInterval: 1.3, attack: 'melee', ranged: false,
    speed: 55, armor: 5, dodge: 0.08, critChance: 0.08, tint: '#d4a24e', size: { w: 28, h: 16 },
  },
  mummy: {
    id: 'mummy', name: 'Múmia', spriteId: 'enemy.mummy',
    hp: 110, damage: 13, attackInterval: 1.8, attack: 'melee', ranged: false,
    speed: 30, armor: 8, dodge: 0, critChance: 0.04, tint: '#cfc39a', size: { w: 26, h: 36 },
  },
  dune_stalker: {
    id: 'dune_stalker', name: 'Caçador das Dunas', spriteId: 'enemy.dune_stalker',
    hp: 75, damage: 14, attackInterval: 1.1, attack: 'melee', ranged: false,
    speed: 75, armor: 4, dodge: 0.15, critChance: 0.15, tint: '#b8834a', size: { w: 26, h: 32 }, weapon: 'dagger',
  },
  sand_wizard: {
    id: 'sand_wizard', name: 'Mago da Areia', spriteId: 'enemy.sand_wizard',
    hp: 60, damage: 15, attackInterval: 2.0, attack: 'ranged', ranged: true,
    speed: 35, armor: 2, dodge: 0.08, critChance: 0.1, tint: '#e0c060', size: { w: 24, h: 34 },
  },
  cobra: {
    id: 'cobra', name: 'Cobra', spriteId: 'enemy.cobra',
    hp: 40, damage: 8, attackInterval: 1.0, attack: 'melee', ranged: false,
    speed: 70, armor: 0, dodge: 0.14, critChance: 0.1, tint: '#4e8a3d', size: { w: 24, h: 14 },
  },

  // ── Gelo ──────────────────────────────────────────────────────────────────
  ice_wolf: {
    id: 'ice_wolf', name: 'Lobo do Gelo', spriteId: 'enemy.ice_wolf',
    hp: 90, damage: 15, attackInterval: 1.2, attack: 'chill', ranged: false,
    speed: 75, armor: 6, dodge: 0.1, critChance: 0.1, tint: '#a8c8e0', size: { w: 30, h: 20 },
  },
  frost_shard: {
    id: 'frost_shard', name: 'Estilhaço de Gelo', spriteId: 'enemy.frost_shard',
    hp: 50, damage: 12, attackInterval: 1.6, attack: 'chill', ranged: true,
    speed: 40, armor: 2, dodge: 0.1, critChance: 0.08, tint: '#7ab8dc', size: { w: 18, h: 26 },
  },
  frost_mage: {
    id: 'frost_mage', name: 'Mago do Gelo', spriteId: 'enemy.frost_mage',
    hp: 80, damage: 18, attackInterval: 2.2, attack: 'chill', ranged: true,
    speed: 35, armor: 4, dodge: 0.06, critChance: 0.1, tint: '#5890c0', size: { w: 24, h: 34 },
  },
  snow_yeti: {
    id: 'snow_yeti', name: 'Yeti', spriteId: 'enemy.snow_yeti',
    hp: 180, damage: 22, attackInterval: 2.2, attack: 'melee', ranged: false,
    speed: 35, armor: 10, dodge: 0, critChance: 0.05, tint: '#dce8f0', size: { w: 40, h: 48 },
  },
  ice_elemental: {
    id: 'ice_elemental', name: 'Elemental de Gelo', spriteId: 'enemy.ice_elemental',
    hp: 100, damage: 16, attackInterval: 1.6, attack: 'shield', ranged: false,
    speed: 45, armor: 8, dodge: 0.05, critChance: 0.06, tint: '#88c0e8', size: { w: 26, h: 34 },
  },

  // ── Vulcão ────────────────────────────────────────────────────────────────
  imp: {
    id: 'imp', name: 'Imp', spriteId: 'enemy.imp',
    hp: 70, damage: 16, attackInterval: 1.4, attack: 'burn', ranged: true,
    speed: 60, armor: 2, dodge: 0.16, critChance: 0.1, tint: '#d4552e', size: { w: 20, h: 26 },
  },
  lava_slime: {
    id: 'lava_slime', name: 'Slime de Lava', spriteId: 'enemy.lava_slime',
    hp: 90, damage: 12, attackInterval: 1.5, attack: 'deathExplode', ranged: false,
    speed: 30, armor: 4, dodge: 0, critChance: 0, tint: '#e8622e', size: { w: 24, h: 18 },
  },
  flame_knight: {
    id: 'flame_knight', name: 'Cavaleiro Flamejante', spriteId: 'enemy.flame_knight',
    hp: 160, damage: 24, attackInterval: 1.8, attack: 'burn', ranged: false,
    speed: 45, armor: 12, dodge: 0.04, critChance: 0.1, tint: '#c03818', size: { w: 28, h: 38 }, weapon: 'sword',
  },
  magma_worm: {
    id: 'magma_worm', name: 'Verme de Magma', spriteId: 'enemy.magma_worm',
    hp: 120, damage: 18, attackInterval: 1.6, attack: 'burn', ranged: false,
    speed: 50, armor: 6, dodge: 0.06, critChance: 0.08, tint: '#a03010', size: { w: 32, h: 20 },
  },
  firebat: {
    id: 'firebat', name: 'Morcego de Fogo', spriteId: 'enemy.firebat',
    hp: 60, damage: 14, attackInterval: 1.0, attack: 'burn', ranged: false,
    speed: 90, armor: 0, dodge: 0.2, critChance: 0.12, tint: '#f07830', size: { w: 20, h: 14 },
  },

  // ── Pântano ───────────────────────────────────────────────────────────────
  bog_slime: {
    id: 'bog_slime', name: 'Slime do Brejo', spriteId: 'enemy.bog_slime',
    hp: 130, damage: 18, attackInterval: 1.5, attack: 'poison', ranged: false,
    speed: 30, armor: 5, dodge: 0, critChance: 0, tint: '#6a8a3a', size: { w: 24, h: 18 },
  },
  swamp_cobra: {
    id: 'swamp_cobra', name: 'Cobra do Pântano', spriteId: 'enemy.swamp_cobra',
    hp: 120, damage: 22, attackInterval: 1.2, attack: 'poison', ranged: false,
    speed: 60, armor: 4, dodge: 0.1, critChance: 0.1, tint: '#4a7a4a', size: { w: 26, h: 14 },
  },
  marsh_bat: {
    id: 'marsh_bat', name: 'Morcego do Charco', spriteId: 'enemy.marsh_bat',
    hp: 90, damage: 18, attackInterval: 1.0, attack: 'bleed', ranged: false,
    speed: 90, armor: 0, dodge: 0.2, critChance: 0.12, tint: '#5a6a4a', size: { w: 20, h: 14 },
  },
  rot_mushroom: {
    id: 'rot_mushroom', name: 'Cogumelo Podre', spriteId: 'enemy.rot_mushroom',
    hp: 110, damage: 14, attackInterval: 1.8, attack: 'poison', ranged: false,
    speed: 20, armor: 2, dodge: 0, critChance: 0, tint: '#8a7a3a', size: { w: 22, h: 26 },
  },
  lizardman: {
    id: 'lizardman', name: 'Homem-Lagarto', spriteId: 'enemy.lizardman',
    hp: 190, damage: 28, attackInterval: 1.5, attack: 'melee', ranged: false,
    speed: 55, armor: 12, dodge: 0.08, critChance: 0.1, tint: '#3a8a6a', size: { w: 24, h: 36 },
  },

  // ── Cemitério ─────────────────────────────────────────────────────────────
  ghoul: {
    id: 'ghoul', name: 'Carniçal', spriteId: 'enemy.ghoul',
    hp: 210, damage: 30, attackInterval: 1.4, attack: 'bleed', ranged: false,
    speed: 55, armor: 10, dodge: 0.06, critChance: 0.12, tint: '#7a8a6a', size: { w: 24, h: 34 },
  },
  grave_bat: {
    id: 'grave_bat', name: 'Morcego Tumular', spriteId: 'enemy.grave_bat',
    hp: 120, damage: 24, attackInterval: 1.0, attack: 'bleed', ranged: false,
    speed: 95, armor: 0, dodge: 0.22, critChance: 0.12, tint: '#5a4a6a', size: { w: 20, h: 14 },
  },
  bone_spider: {
    id: 'bone_spider', name: 'Aranha de Ossos', spriteId: 'enemy.bone_spider',
    hp: 150, damage: 26, attackInterval: 1.3, attack: 'bleed', ranged: false,
    speed: 70, armor: 8, dodge: 0.1, critChance: 0.08, tint: '#d8d0b0', size: { w: 26, h: 16 },
  },
  crypt_worm: {
    id: 'crypt_worm', name: 'Verme da Cripta', spriteId: 'enemy.crypt_worm',
    hp: 180, damage: 28, attackInterval: 1.6, attack: 'bleed', ranged: false,
    speed: 45, armor: 8, dodge: 0.04, critChance: 0.08, tint: '#8a6a7a', size: { w: 30, h: 20 },
  },
  wraith_knight: {
    id: 'wraith_knight', name: 'Cavaleiro Espectral', spriteId: 'enemy.wraith_knight',
    hp: 260, damage: 36, attackInterval: 1.8, attack: 'aoe', ranged: false,
    speed: 45, armor: 16, dodge: 0.06, critChance: 0.1, tint: '#6a7aa8', size: { w: 28, h: 38 }, weapon: 'sword',
  },

  // ── Abismo Cristalino ─────────────────────────────────────────────────────
  void_shard: {
    id: 'void_shard', name: 'Fragmento do Vazio', spriteId: 'enemy.void_shard',
    hp: 200, damage: 30, attackInterval: 1.4, attack: 'ranged', ranged: true,
    speed: 40, armor: 10, dodge: 0.1, critChance: 0.12, tint: '#a070e0', size: { w: 18, h: 26 },
  },
  abyss_slime: {
    id: 'abyss_slime', name: 'Slime Abissal', spriteId: 'enemy.abyss_slime',
    hp: 230, damage: 28, attackInterval: 1.5, attack: 'deathExplode', ranged: false,
    speed: 30, armor: 8, dodge: 0, critChance: 0, tint: '#6040c0', size: { w: 24, h: 18 },
  },
  void_spider: {
    id: 'void_spider', name: 'Aranha do Vazio', spriteId: 'enemy.void_spider',
    hp: 210, damage: 34, attackInterval: 1.2, attack: 'poison', ranged: false,
    speed: 75, armor: 8, dodge: 0.14, critChance: 0.1, tint: '#4a3080', size: { w: 26, h: 16 },
  },
  void_wolf: {
    id: 'void_wolf', name: 'Lobo do Vazio', spriteId: 'enemy.void_wolf',
    hp: 240, damage: 38, attackInterval: 1.1, attack: 'bleed', ranged: false,
    speed: 80, armor: 8, dodge: 0.12, critChance: 0.14, tint: '#7a60c0', size: { w: 30, h: 20 },
  },
  star_elemental: {
    id: 'star_elemental', name: 'Elemental Estelar', spriteId: 'enemy.star_elemental',
    hp: 340, damage: 40, attackInterval: 2.0, attack: 'stun', ranged: false,
    speed: 40, armor: 20, dodge: 0.04, critChance: 0.08, tint: '#c0a0ff', size: { w: 28, h: 36 },
  },

  // ── Chefes ────────────────────────────────────────────────────────────────
  boss_goblin_king: {
    id: 'boss_goblin_king', name: 'Rei Goblin', spriteId: 'enemy.boss_goblin_king',
    hp: 320, damage: 18, attackInterval: 1.6, attack: 'aoe', ranged: false,
    speed: 40, armor: 8, dodge: 0.05, critChance: 0.1, tint: '#3d8a3d', size: { w: 44, h: 52 },
    boss: true, specials: ['slam', 'summon', 'enrage'],
  },
  boss_golem_ancient: {
    id: 'boss_golem_ancient', name: 'Golem Ancião', spriteId: 'enemy.boss_golem_ancient',
    hp: 480, damage: 24, attackInterval: 2.4, attack: 'shield', ranged: false,
    speed: 25, armor: 18, dodge: 0, critChance: 0, tint: '#6a5f4a', size: { w: 52, h: 60 },
    boss: true, specials: ['slam', 'summon', 'enrage'],
  },
  boss_sand_wraith: {
    id: 'boss_sand_wraith', name: 'Espectro da Areia', spriteId: 'enemy.boss_sand_wraith',
    hp: 400, damage: 26, attackInterval: 1.8, attack: 'ranged', ranged: true,
    speed: 45, armor: 8, dodge: 0.12, critChance: 0.12, tint: '#c0a050', size: { w: 40, h: 52 },
    boss: true, specials: ['drain', 'summon', 'slam'],
  },
  boss_frost_titan: {
    id: 'boss_frost_titan', name: 'Titã do Gelo', spriteId: 'enemy.boss_frost_titan',
    hp: 600, damage: 30, attackInterval: 2.0, attack: 'chill', ranged: false,
    speed: 30, armor: 14, dodge: 0.04, critChance: 0.08, tint: '#4878a0', size: { w: 56, h: 64 },
    boss: true, specials: ['frostNova', 'iceRain', 'slam', 'enrage'],
  },
  boss_demon_lord: {
    id: 'boss_demon_lord', name: 'Senhor Demônio', spriteId: 'enemy.boss_demon_lord',
    hp: 800, damage: 36, attackInterval: 1.8, attack: 'deathExplode', ranged: true,
    speed: 40, armor: 16, dodge: 0.08, critChance: 0.15, tint: '#8a1818', size: { w: 48, h: 58 }, weapon: 'sword',
    boss: true, specials: ['inferno', 'meteor', 'summon', 'enrage'],
  },
  boss_bog_golem: {
    id: 'boss_bog_golem', name: 'Golem do Brejo', spriteId: 'enemy.boss_bog_golem',
    hp: 1000, damage: 40, attackInterval: 2.2, attack: 'poison', ranged: false,
    speed: 28, armor: 20, dodge: 0, critChance: 0.05, tint: '#4a6a3a', size: { w: 54, h: 62 },
    boss: true, specials: ['plague', 'acidRain', 'quake', 'summon'],
  },
  boss_lich: {
    id: 'boss_lich', name: 'Lich Ancestral', spriteId: 'enemy.boss_lich',
    hp: 1200, damage: 46, attackInterval: 1.8, attack: 'stun', ranged: true,
    speed: 35, armor: 16, dodge: 0.1, critChance: 0.15, tint: '#8a7ab0', size: { w: 42, h: 56 },
    boss: true, specials: ['drain', 'summon', 'plague', 'enrage'],
  },
  boss_void_demon: {
    id: 'boss_void_demon', name: 'Demônio do Vazio', spriteId: 'enemy.boss_void_demon',
    hp: 1500, damage: 52, attackInterval: 1.8, attack: 'deathExplode', ranged: true,
    speed: 40, armor: 22, dodge: 0.08, critChance: 0.15, tint: '#5a30a0', size: { w: 52, h: 60 },
    boss: true, specials: ['inferno', 'lightning', 'drain', 'quake', 'enrage'],
  },
};

// sem arma declarada = pancada (padrão explícito: a tela de dev compara com ele)
for (const e of Object.values(ENEMIES)) e.weapon ??= 'blunt';
// 'blade' (versão anterior da tela de dev) = espada
for (const st of Object.values(MONSTER_DATA.stats)) if (st.weapon === 'blade') st.weapon = 'sword';

/** campos que a tela de dev dos monstros edita */
export const EDITABLE_STATS = ['hp', 'damage', 'attackInterval', 'speed', 'armor', 'dodge', 'critChance', 'attack', 'ranged', 'specials', 'weapon'] as const;
export type EditableStat = (typeof EDITABLE_STATS)[number];

/** valores de enemies.ts antes dos ajustes da tela de dev */
export const BASE_STATS: Record<string, Pick<EnemyDef, EditableStat>> = Object.fromEntries(Object.values(ENEMIES).map((e) =>
  [e.id, Object.fromEntries(EDITABLE_STATS.map((k) => [k, Array.isArray(e[k]) ? [...(e[k] as string[])] : e[k]])) as Pick<EnemyDef, EditableStat>]));

// vida/dano ajustados na tela de dev (monsters.html)
for (const [id, st] of Object.entries(MONSTER_DATA.stats)) if (ENEMIES[id]) Object.assign(ENEMIES[id], st as Partial<EnemyDef>);

export function enemyById(id: string): EnemyDef {
  const e = ENEMIES[id];
  if (!e) throw new Error(`Inimigo desconhecido: ${id}`);
  return e;
}