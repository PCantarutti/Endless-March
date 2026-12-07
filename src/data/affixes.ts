// ─────────────────────────────────────────────────────────────────────────────
// Afixos aleatórios: cada um tem stat, faixa de valor, crescimento por ilvl,
// peso de sorteio e slots onde pode aparecer (undefined = qualquer um).
// ─────────────────────────────────────────────────────────────────────────────

import type { Slot, StatKey } from '../core/types';

export interface AffixDef {
  id: string;
  name: string;
  stat: StatKey;
  /** valor mínimo */
  min: number;
  /** valor máximo sorteado dentro da faixa */
  max: number;
  /** quanto o valor cresce por ilvl */
  perIlvl: number;
  /** peso no sorteio */
  weight: number;
  /** slots permitidos; omitido = qualquer slot */
  slots?: (Slot | 'ring')[];
  /** sufixo no nome ("de/+X") — usado só em exibição */
  suffix: boolean;
}

export const AFFIXES: AffixDef[] = [
  { id: 'damage', name: 'Dano', stat: 'damage', min: 1, max: 4, perIlvl: 0.5, weight: 10, suffix: true },
  { id: 'hp', name: 'Vida', stat: 'hp', min: 5, max: 18, perIlvl: 2.5, weight: 10, suffix: true },
  { id: 'armor', name: 'Armadura', stat: 'armor', min: 1, max: 4, perIlvl: 0.6, weight: 8, suffix: true },
  { id: 'critChance', name: 'Chance Crítica', stat: 'critChance', min: 1, max: 3, perIlvl: 0.12, weight: 7, suffix: true },
  { id: 'critMult', name: 'Dano Crítico', stat: 'critMult', min: 4, max: 12, perIlvl: 0.5, weight: 5, suffix: true },
  { id: 'attackSpeed', name: 'Velocidade de Ataque', stat: 'attackSpeed', min: 2, max: 6, perIlvl: 0.2, weight: 7, suffix: true },
  { id: 'dodge', name: 'Esquiva', stat: 'dodge', min: 1, max: 3, perIlvl: 0.08, weight: 5, suffix: true },
  { id: 'lifeSteal', name: 'Roubo de Vida', stat: 'lifeSteal', min: 1, max: 3, perIlvl: 0.1, weight: 4, suffix: true },
  { id: 'goldFind', name: 'Ouro Encontrado', stat: 'goldFind', min: 3, max: 10, perIlvl: 0.5, weight: 6, suffix: true },
  { id: 'chestChance', name: 'Chance de Baú', stat: 'chestChance', min: 0.3, max: 1.2, perIlvl: 0.03, weight: 3, suffix: true },
  { id: 'luck', name: 'Sorte', stat: 'luck', min: 1, max: 4, perIlvl: 0.2, weight: 6, suffix: true },
  { id: 'moveSpeed', name: 'Velocidade de Movimento', stat: 'moveSpeed', min: 1, max: 4, perIlvl: 0.1, weight: 4, suffix: true },
  { id: 'xpGain', name: 'XP Ganho', stat: 'xpGain', min: 2, max: 6, perIlvl: 0.2, weight: 4, suffix: true },
  // resistências: mais comuns nos baús dos biomas cujos inimigos aplicam o efeito
  // (ver resistsForStage em core/loot.ts)
  { id: 'poisonRes', name: 'Resistência a Veneno', stat: 'poisonRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, suffix: true },
  { id: 'burnRes', name: 'Resistência a Fogo', stat: 'burnRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, suffix: true },
  { id: 'chillRes', name: 'Resistência a Gelo', stat: 'chillRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, suffix: true },
  { id: 'bleedRes', name: 'Resistência a Sangramento', stat: 'bleedRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, suffix: true },
  { id: 'stunRes', name: 'Resistência a Atordoamento', stat: 'stunRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, suffix: true },
  // afixos exclusivos de slots específicos (variedade)
  { id: 'weapon_damage', name: 'Brutal', stat: 'damage', min: 2, max: 6, perIlvl: 0.7, weight: 4, slots: ['weapon'], suffix: false },
  { id: 'ring_crit', name: 'Preciso', stat: 'critChance', min: 1, max: 2.5, perIlvl: 0.1, weight: 4, slots: ['ring'], suffix: false },
  { id: 'boots_haste', name: 'Veloz', stat: 'moveSpeed', min: 2, max: 5, perIlvl: 0.12, weight: 4, slots: ['boots'], suffix: false },
];

export function affixById(id: string): AffixDef {
  const a = AFFIXES.find((x) => x.id === id);
  if (!a) throw new Error(`Afixo desconhecido: ${id}`);
  return a;
}