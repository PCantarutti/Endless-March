// ─────────────────────────────────────────────────────────────────────────────
// Tipos compartilhados do core. Nada aqui importa DOM/Phaser.
// ─────────────────────────────────────────────────────────────────────────────

export type Slot = 'weapon' | 'offhand' | 'helm' | 'chest' | 'gloves' | 'boots' | 'ring1' | 'ring2' | 'amulet' | 'bracelet';
export const SLOTS: Slot[] = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'ring1', 'ring2', 'amulet', 'bracelet'];

/** Equipamento vazio (todos os slots). */
export const emptyEquipment = (): Record<Slot, null> =>
  Object.fromEntries(SLOTS.map((s) => [s, null])) as Record<Slot, null>;

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export type StatKey =
  | 'damage' | 'damagePct' | 'hp' | 'armor' | 'critChance' | 'critMult'
  | 'dodge' | 'attackSpeed' | 'lifeSteal' | 'goldFind' | 'chestChance'
  | 'luck' | 'moveSpeed' | 'xpGain'
  // resistências (%): reduzem efeitos negativos dos inimigos
  | 'poisonRes' | 'burnRes' | 'chillRes' | 'bleedRes' | 'stunRes';

/** Efeitos negativos que o herói pode resistir. */
export type ResistKind = 'poison' | 'burn' | 'chill' | 'bleed' | 'stun';

export type AttributeKey = 'forca' | 'agilidade' | 'vitalidade' | 'sorte';

export type AttackKind = 'melee' | 'ranged' | 'aoe' | 'buff' | 'poison' | 'bleed' | 'stun' | 'shield' | 'deathExplode'
  | 'burn' | 'chill';

/** Ataques especiais dos chefões (fase 15 de cada bioma). 'enrage' é passivo:
 *  dispara sozinho quando o chefão cai abaixo de 50% de HP. */
export type BossSpecial = 'slam' | 'quake' | 'summon' | 'drain' | 'plague' | 'inferno' | 'frostNova' | 'enrage'
  | 'iceRain' | 'meteor' | 'acidRain' | 'lightning';

/** burn = queimadura (dano de fogo rápido); chill = congelamento (power = % a menos de vel. de ataque) */
export type StatusEffectType = 'poison' | 'bleed' | 'burn' | 'chill' | 'stun' | 'shield' | 'buffDamage';

export interface StatusEffect {
  type: StatusEffectType;
  /** Dano (ou valor do buff/escudo) por tick. */
  power: number;
  /** Duração total em segundos. */
  duration: number;
  /** Tempo restante. */
  remaining: number;
  /** Intervalo entre ticks de dano. */
  tick: number;
  timer: number;
}

export interface ItemInstance {
  id: string;
  /** id da base em data/items.ts */
  base: string;
  /** id do set em data/sets.ts (visual + bônus de conjunto) */
  set: string;
  slot: Slot;
  ilvl: number;
  rarity: Rarity;
  mainStat: { stat: StatKey; value: number };
  affixes: { stat: StatKey; value: number }[];
  locked: boolean;
}

/** "Commit" de um item de baú, decidido ao abrir (antes de qualquer animação). */
export interface ChestItemInfo {
  /** primeira vez que essa base+raridade sai (coleção) */
  novo: boolean;
  /** pó que o item rende (repetido); 0 se novo */
  po: number;
  /** atributo comparado; 'power' quando o equipado tem outro atributo principal */
  stat: StatKey | 'power';
  /** item - equipado no mesmo slot (slot vazio: o valor inteiro) */
  delta: number;
  melhor: boolean;
}

/** comum (3% por kill), raro (fim de fase), lendário (fim de fase de chefão) */
export type ChestKind = 'common' | 'rare' | 'legendary';

export interface ChestInstance {
  id: string;
  kind: ChestKind;
  /** só dev: baú lendário com as 3 faixas forçadas nesta raridade (testar a trinca) */
  force?: Rarity;
  stage: number;
}

export interface HeroState {
  level: number;
  xp: number;
  hp: number;
  attributes: Record<AttributeKey, number>;
  statPoints: number;
  /** ids de data/abilities.ts */
  abilities: string[];
}

export interface HeroStats {
  maxHp: number;
  damage: number;
  armor: number;
  critChance: number;
  critMult: number;
  dodge: number;
  /** ataques por segundo */
  attackSpeed: number;
  lifeSteal: number;
  goldFind: number;
  chestChance: number;
  luck: number;
  moveSpeed: number;
  xpGain: number;
  /** resistências 0..0.75 (fração que o efeito perde) */
  res: Record<ResistKind, number>;
}

export interface ProgressState {
  stage: number;
  wave: number;
  highestStage: number;
  retryFromStart: boolean;
  /** melhor fase ∞ já alcançada (salvo na morte e no clear); 0 = nunca foi */
  endlessBest: number;
  /** melhor tempo (s de jogo) por fase; opcional = saves antigos valem sem migração */
  bestTimes?: Record<string, number>;
  /** fase em loop (farm): ao concluir, recomeça a mesma fase em vez de avançar.
   *  Só vale em fase já concluída. Opcional = saves antigos valem sem migração */
  loop?: boolean;
}

export interface EconomyState {
  gold: number;
  prestigeTokens: number;
  prestigeLevel: number;
  /** maior fase já contada em tokens de prestígio (evita farmar a mesma fase) */
  prestigeClaimed: number;
  /** pó: ganho com itens repetidos de baú */
  dust: number;
}

export interface AutomationState {
  autoEquip: boolean;
  /** vende abaixo desta raridade; 'all' vende tudo, inclusive lendários */
  autoSellBelow: Rarity | 'none' | 'all';
  autoOpenChests: boolean;
}

export interface SettingsState {
  speed: 1 | 2 | 4;
  muted: boolean;
  compact: boolean;
  offlineCapHours: number;
  /** volume por canal de som (0..1): combat, chests… canal ausente = 1 */
  volumes: Record<string, number>;
  /** máximo de baús na pilha da tela; 0 = automático (enche até o HUD) */
  chestsOnScreen: number;
  /** acessibilidade (fotossensibilidade): força dos flashes de tela, 0..1 */
  flashIntensity: number;
}

/** Estado completo do herói+mundo — é o que vira o save. */
export interface GameState {
  seed: string;
  rngState: [number, number, number, number];
  hero: HeroState;
  progress: ProgressState;
  economy: EconomyState;
  equipment: Record<Slot, ItemInstance | null>;
  inventory: { capacity: number; items: ItemInstance[] };
  closedChests: ChestInstance[];
  /** itens de baús já abertos que ainda estão na animação (entram ao chegar na
   *  mochila; ao carregar o jogo, entram direto). Reservam espaço no inventário. */
  pendingLoot: ItemInstance[];
  /** coleção: chaves `base|raridade` já obtidas */
  collection: string[];
  upgrades: Record<string, number>;
  automation: AutomationState;
  settings: SettingsState;
  /** stats: contadores da conta (tela de estatísticas); sobrevivem ao prestígio */
  meta: { createdAt: number; totalKills: number; deaths: number; stats: Record<string, number> };
}

/** Estado de runtime do combate (não vai no save; recriado ao carregar). */
export interface WorldEnemy {
  uid: number;
  typeId: string;
  x: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackTimer: number;
  attackInterval: number;
  ranged: boolean;
  isBoss: boolean;
  /** mini-chefe do fim de fase */
  isElite: boolean;
  effects: StatusEffect[];
  /** cooldown de habilidades especiais do chefe, se houver */
  specialTimer: number;
  /** chefão já entrou em fúria (abaixo de 50% de HP) */
  enraged?: boolean;
  /** lacaio invocado por um chefão (a tela desenha o círculo de invocação embaixo) */
  summoned?: boolean;
  /** segundos que o lacaio ainda fica parado saindo do círculo (não anda nem ataca) */
  summonHold?: number;
}

export type WorldPhase = 'walking' | 'fighting' | 'wave_pause' | 'stage_pause' | 'respawning' | 'chest';

export interface WorldState {
  phase: WorldPhase;
  /** segundos restantes da pausa atual */
  phaseTimer: number;
  heroX: number;
  /** distância já percorrida na fase (pra parallax/HUD) */
  walked: number;
  wave: number;
  totalWaves: number;
  /** summonX: lacaio invocado nasce nesse x (perto de quem invocou), não na borda da tela */
  spawnQueue: { typeId: string; isBoss: boolean; isElite: boolean; summonX?: number }[];
  spawnTimer: number;
  enemies: WorldEnemy[];
  /** cooldowns das habilidades do herói */
  abilityTimers: Record<string, number>;
  /** tempo desde o último dano sofrido pelo herói (pra regen) */
  sinceHit: number;
  nextUid: number;
  /** segundos de jogo desde o início da fase (sem contar pausa de fim e respawn) */
  stageTime: number;
}

export interface SaveData {
  version: number;
  savedAt: number;
  state: GameState;
}