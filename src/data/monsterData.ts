// ─────────────────────────────────────────────────────────────────────────────
// Ajustes dos monstros feitos na tela de dev (monsters.html, só no `npm run dev`).
// O JSON só guarda o que difere do padrão de enemies.ts / biomes.ts / manifest:
//   scale  → escala do sprite em combate (manifest.characters['enemy.<id>'].scale)
//   stats  → vida/dano base
//   spawn  → em quais biomas, fases (1..15 do bioma) e ondas o comum aparece
//   bosses → chefão de cada bioma
//   elites → chefe fixo de uma fase ('<bioma>:<fase 1..15>'; ausente = sorteado/chefão do bioma)
//   waves  → ondas montadas à mão de uma fase (mesma chave; substituem as geradas)
//   sprite → ajuste fino (deslocamento vertical, espelhar, corpo/hitbox)
//   summon → especial Invocação: quais monstros, quantos por vez e limite de lacaios vivos
//   specials    → valores padrão de cada golpe especial (sobre data/specials.ts)
//   specialMult → multiplicador de dano de um especial num monstro ({ boss_lich: { drain: 1.5 } })
//   eliteScale → escala do sprite quando o monstro é mini-chefe (ausente = escala × 1.3)
// Todos leem este mesmo objeto: a tela de dev muda ao vivo.
// ─────────────────────────────────────────────────────────────────────────────

import raw from './monsterData.json';

export interface SpawnRule {
  /** biomas onde aparece (ausente = os do biomes.ts) */
  biomes?: string[];
  /** fase do bioma (1..15) */
  from?: number;
  to?: number;
  /** onda (1 = primeira) */
  waveFrom?: number;
  waveTo?: number;
}

export interface MonsterData {
  scale: Record<string, number>;
  /** qualquer campo editável do EnemyDef (hp, damage, speed, attack, specials…) */
  stats: Record<string, Record<string, unknown>>;
  spawn: Record<string, SpawnRule>;
  bosses: Record<string, string>;
  elites: Record<string, string>;
  eliteScale: Record<string, number>;
  waves: Record<string, { enemies: { typeId: string; isBoss?: boolean; elite?: boolean }[] }[]>;
  sprite: Record<string, SpriteTune>;
  summon: Record<string, SummonRule>;
  specials: Record<string, Partial<SpecialCfg>>;
  specialMult: Record<string, Record<string, number>>;
}

/** Status que o especial aplica no herói (ou no próprio chefão: buffDamage da fúria). */
export interface SpecialStatus {
  type: 'poison' | 'bleed' | 'burn' | 'chill' | 'stun';
  /** força = fração do dano do chefão (veneno/sangramento/queimadura, por tique) */
  pct?: number;
  /** força fixa (chill = % a menos de velocidade de ataque; stun = 0) */
  power?: number;
  duration: number;
  tick: number;
}

/** Valores de um golpe especial. Dano por golpe = dano do chefão × hit (× multiplicador do monstro). */
export interface SpecialCfg {
  hit: number;
  hits: number;
  /** fração da esquiva do herói que vale contra o golpe (0 = não dá pra esquivar) */
  dodge: number;
  /** dreno: fração do dano causado que vira cura do chefão */
  heal?: number;
  status: SpecialStatus[];
  /** fúria: +dano (fração do dano do chefão), ataque mais rápido e quando dispara */
  buffPct?: number;
  speedMult?: number;
  hpBelow?: number;
}

export interface SummonRule {
  /** monstros sorteados a cada invocação (ausente/vazio = pool do bioma da fase) */
  ids?: string[];
  /** quantos por invocação (padrão SUMMON_DEFAULT.count) */
  count?: number;
  /** não invoca se já houver esse tanto de lacaios vivos (padrão SUMMON_DEFAULT.max) */
  max?: number;
}

/** padrão do jogo antes da tela: 2 por vez, no máximo 2 vivos (Lich virava parede sem limite) */
export const SUMMON_DEFAULT = { count: 2, max: 2 };

export interface SpriteTune {
  /** px na tela; + desce, − sobe */
  offsetY?: number;
  flipX?: boolean;
  /** corpo (hitbox) em px da arte: barra de vida e distância de combate */
  bodyW?: number;
  bodyH?: number;
}

// ponytail: testes (vitest, MODE 'test') rodam sem os ajustes da tela: medem o
// jogo padrão; os ajustes têm o próprio teste (monsterData.test.ts)
export const MONSTER_DATA = (import.meta.env?.MODE === 'test' ? {} : raw) as MonsterData;
MONSTER_DATA.scale ??= {};
MONSTER_DATA.stats ??= {};
MONSTER_DATA.spawn ??= {};
MONSTER_DATA.bosses ??= {};
MONSTER_DATA.elites ??= {};
MONSTER_DATA.eliteScale ??= {};
MONSTER_DATA.waves ??= {};
MONSTER_DATA.sprite ??= {};
MONSTER_DATA.summon ??= {};
MONSTER_DATA.specials ??= {};
MONSTER_DATA.specialMult ??= {};

/** chave do mini-chefe de uma fase (vale em todas as voltas do ciclo) */
export const eliteKey = (biomeId: string, local: number): string => `${biomeId}:${local}`;

/** O monstro pode nascer na fase `local` do bioma, na onda `wave` (1-based)? */
export function spawnAllowed(id: string, local: number, wave: number): boolean {
  const r = MONSTER_DATA.spawn[id];
  if (!r) return true;
  return local >= (r.from ?? 1) && local <= (r.to ?? Infinity)
    && wave >= (r.waveFrom ?? 1) && wave <= (r.waveTo ?? Infinity);
}
