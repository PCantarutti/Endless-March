// ─────────────────────────────────────────────────────────────────────────────
// Golpes especiais dos chefões: valores padrão (os mesmos que o GameCore usava
// fixos no código). A tela de dev dos monstros (aba Especiais) muda por cima
// em monsterData.specials, e cada monstro pode multiplicar o dano de um
// especial em monsterData.specialMult.
// ─────────────────────────────────────────────────────────────────────────────

import type { BossSpecial } from '../core/types';
import { MONSTER_DATA, type SpecialCfg } from './monsterData';

const NONE = { hit: 0, hits: 0, dodge: 1, status: [] };

export const SPECIAL_BASE: Record<BossSpecial, SpecialCfg> = {
  slam: { hit: 2.5, hits: 1, dodge: 0.3, status: [] },
  quake: { hit: 1.2, hits: 1, dodge: 0, status: [{ type: 'stun', power: 0, duration: 2, tick: 99 }] },
  summon: NONE,
  // cura 1x o dano (2x tornava o Lich uma parede)
  drain: { hit: 1.5, hits: 1, dodge: 1, heal: 1, status: [] },
  // veneno + sangramento fortes, mas com fim (50%/35% faziam do Lich uma parede)
  plague: { hit: 0, hits: 0, dodge: 1, status: [
    { type: 'poison', pct: 0.3, duration: 5, tick: 1 }, { type: 'bleed', pct: 0.2, duration: 3.2, tick: 0.8 }] },
  inferno: { hit: 0.9, hits: 3, dodge: 0.5, status: [{ type: 'burn', pct: 0.3, duration: 3, tick: 0.5 }] },
  frostNova: { hit: 1.3, hits: 1, dodge: 0.3, status: [{ type: 'chill', power: 50, duration: 4, tick: 99 }] },
  enrage: { hit: 0, hits: 0, dodge: 1, status: [], buffPct: 0.5, speedMult: 0.7, hpBelow: 0.5 },
  iceRain: { hit: 0.55, hits: 4, dodge: 0.5, status: [{ type: 'chill', power: 40, duration: 3, tick: 99 }] },
  meteor: { hit: 2.2, hits: 1, dodge: 0.2, status: [{ type: 'burn', pct: 0.4, duration: 3, tick: 0.5 }] },
  acidRain: { hit: 0.45, hits: 4, dodge: 0.5, status: [{ type: 'poison', pct: 0.35, duration: 4, tick: 1 }] },
  lightning: { hit: 1.6, hits: 1, dodge: 0, status: [{ type: 'stun', power: 0, duration: 1.2, tick: 99 }] },
};

/** Valores em uso de um especial (padrão + ajustes da tela). */
export function specialCfg(kind: BossSpecial): SpecialCfg {
  return { ...SPECIAL_BASE[kind], ...MONSTER_DATA.specials[kind] };
}

/** Multiplicador de dano desse especial nesse monstro (padrão 1). */
export function specialMult(monsterId: string, kind: BossSpecial): number {
  return MONSTER_DATA.specialMult[monsterId]?.[kind] ?? 1;
}
