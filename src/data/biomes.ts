// ─────────────────────────────────────────────────────────────────────────────
// Biomas: mudam a cada 5 fases, definem paleta (placeholders), fundo e pool
// de inimigos. O id de fundo aponta pro manifesto de assets.
// ─────────────────────────────────────────────────────────────────────────────

import { MONSTER_DATA } from './monsterData';

export interface BiomeDef {
  id: string;
  name: string;
  /** id no manifesto de assets (camadas de parallax) */
  backgroundId: string;
  /** paleta usada pelos placeholders */
  /** sky = topo do céu; horizon = céu junto ao horizonte (faixas entre os dois) */
  palette: { sky: string; horizon: string; far: string; mid: string; near: string; ground: string };
  /** ids de inimigos comuns deste bioma */
  enemyPool: string[];
  /** id do chefe deste bioma */
  bossId: string;
}

export const BIOMES: BiomeDef[] = [
  {
    id: 'forest', name: 'Floresta', backgroundId: 'biome.forest',
    palette: { sky: '#121630', horizon: '#2c4c5e', far: '#1d3317', mid: '#28481f', near: '#33602a', ground: '#243b1a' },
    enemyPool: ['slime_green', 'wolf_gray', 'bandit', 'poison_mushroom', 'goblin_scout'],
    bossId: 'boss_goblin_king',
  },
  {
    id: 'cave', name: 'Caverna', backgroundId: 'biome.cave',
    palette: { sky: '#09080f', horizon: '#1c1a2c', far: '#181826', mid: '#232338', near: '#2f2f4a', ground: '#1c1c2c' },
    enemyPool: ['cave_bat', 'skeleton', 'cave_spider', 'rock_golem', 'dark_acolyte'],
    bossId: 'boss_golem_ancient',
  },
  {
    id: 'desert', name: 'Deserto', backgroundId: 'biome.desert',
    palette: { sky: '#2a1f48', horizon: '#b8643a', far: '#4a3717', mid: '#6b5122', near: '#8f6f33', ground: '#5c451d' },
    enemyPool: ['sand_scorpion', 'mummy', 'dune_stalker', 'sand_wizard', 'cobra'],
    bossId: 'boss_sand_wraith',
  },
  {
    id: 'ice', name: 'Gelo', backgroundId: 'biome.ice',
    palette: { sky: '#0a1430', horizon: '#2e6a8c', far: '#17303f', mid: '#22475c', near: '#336880', ground: '#1d3a4d' },
    enemyPool: ['ice_wolf', 'frost_shard', 'frost_mage', 'snow_yeti', 'ice_elemental'],
    bossId: 'boss_frost_titan',
  },
  {
    id: 'volcano', name: 'Vulcão', backgroundId: 'biome.volcano',
    palette: { sky: '#160810', horizon: '#6e2416', far: '#331510', mid: '#4d2115', near: '#73301a', ground: '#3a180f' },
    enemyPool: ['imp', 'lava_slime', 'flame_knight', 'magma_worm', 'firebat'],
    bossId: 'boss_demon_lord',
  },
  {
    id: 'swamp', name: 'Pântano', backgroundId: 'biome.swamp',
    palette: { sky: '#10181a', horizon: '#3e5a46', far: '#1e2e26', mid: '#2a4034', near: '#3a5640', ground: '#2a3424' },
    enemyPool: ['bog_slime', 'swamp_cobra', 'marsh_bat', 'rot_mushroom', 'lizardman'],
    bossId: 'boss_bog_golem',
  },
  {
    id: 'graveyard', name: 'Cemitério', backgroundId: 'biome.graveyard',
    palette: { sky: '#100c1c', horizon: '#4a3c62', far: '#221c32', mid: '#2e2640', near: '#3e344e', ground: '#2a2433' },
    enemyPool: ['ghoul', 'grave_bat', 'bone_spider', 'crypt_worm', 'wraith_knight'],
    bossId: 'boss_lich',
  },
  {
    id: 'abyss', name: 'Abismo Cristalino', backgroundId: 'biome.abyss',
    palette: { sky: '#07051a', horizon: '#36205e', far: '#1c1636', mid: '#281e4a', near: '#36285e', ground: '#1e1832' },
    enemyPool: ['void_shard', 'abyss_slime', 'void_spider', 'void_wolf', 'star_elemental'],
    bossId: 'boss_void_demon',
  },
];

/** pools/chefes originais (antes dos ajustes da tela de dev) */
export const BASE_POOLS: Record<string, string[]> = Object.fromEntries(BIOMES.map((b) => [b.id, [...b.enemyPool]]));
export const BASE_BOSSES: Record<string, string> = Object.fromEntries(BIOMES.map((b) => [b.id, b.bossId]));

/** Reaplica monsterData (spawn.biomes e bosses) sobre os pools originais.
 *  Sem ajustes → pools idênticos (mesma ordem: a geração de fases não muda). */
export function applyMonsterSpawns(): void {
  const spawn = Object.entries(MONSTER_DATA.spawn).filter(([, r]) => r.biomes);
  for (const b of BIOMES) {
    let pool = BASE_POOLS[b.id].filter((id) => !spawn.some(([sid, r]) => sid === id && !r.biomes!.includes(b.id)));
    for (const [id, r] of spawn) if (r.biomes!.includes(b.id) && !pool.includes(id)) pool = [...pool, id];
    b.enemyPool = pool.length ? pool : [...BASE_POOLS[b.id]]; // bioma vazio quebraria a fase
    b.bossId = MONSTER_DATA.bosses[b.id] ?? BASE_BOSSES[b.id];
  }
}
applyMonsterSpawns();

export function biomeById(id: string): BiomeDef {
  return BIOMES.find((b) => b.id === id) ?? BIOMES[0];
}