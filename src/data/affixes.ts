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

const WEAPON: (Slot | 'ring')[] = ['weapon'];
const ARMOR: (Slot | 'ring')[] = ['helm', 'chest', 'gloves', 'boots', 'offhand'];
const AMULET: (Slot | 'ring')[] = ['amulet', 'bracelet'];
const RING: (Slot | 'ring')[] = ['ring'];

/** Cada afixo só nasce no tipo de item do seu papel (ver data/items.ts):
 *  armas = ataque/crítico, armaduras = defesa/resistências, amuletos = movimento/crítico,
 *  anéis = utilidade. */
export const AFFIXES: AffixDef[] = [
  // armas
  { id: 'damage', name: 'Dano', stat: 'damage', min: 2, max: 8, perIlvl: 1.0, weight: 10, slots: WEAPON, suffix: true },
  { id: 'weapon_damage', name: 'Brutal', stat: 'damage', min: 4, max: 12, perIlvl: 1.4, weight: 4, slots: WEAPON, suffix: false },
  { id: 'attackSpeed', name: 'Velocidade de Ataque', stat: 'attackSpeed', min: 2, max: 6, perIlvl: 0.2, weight: 7, slots: [...WEAPON, 'bracelet'], suffix: true },
  { id: 'lifeSteal', name: 'Roubo de Vida', stat: 'lifeSteal', min: 1, max: 3, perIlvl: 0.1, weight: 4, slots: [...WEAPON, ...AMULET], suffix: true },
  // multiplicador de dano (% do dano total): nível 100, sorteio máximo = +40%
  { id: 'damagePct', name: 'Dano %', stat: 'damagePct', min: 2, max: 8, perIlvl: 0.3, weight: 6, slots: WEAPON, suffix: true },
  // crítico: armas e amuletos
  { id: 'critChance', name: 'Chance Crítica', stat: 'critChance', min: 1, max: 3, perIlvl: 0.12, weight: 7, slots: [...WEAPON, ...AMULET], suffix: true },
  { id: 'critMult', name: 'Dano Crítico', stat: 'critMult', min: 4, max: 12, perIlvl: 0.5, weight: 5, slots: [...WEAPON, ...AMULET], suffix: true },
  // armaduras: defesa
  { id: 'hp', name: 'Vida', stat: 'hp', min: 5, max: 18, perIlvl: 2.5, weight: 10, slots: ARMOR, suffix: true },
  { id: 'armor', name: 'Armadura', stat: 'armor', min: 1, max: 4, perIlvl: 0.6, weight: 8, slots: ARMOR, suffix: true },
  { id: 'armor_heavy', name: 'Reforçado', stat: 'armor', min: 2, max: 5, perIlvl: 0.8, weight: 4, slots: ARMOR, suffix: false },
  { id: 'dodge', name: 'Esquiva', stat: 'dodge', min: 1, max: 3, perIlvl: 0.08, weight: 5, slots: ARMOR, suffix: true },
  // armaduras: resistências (mais comuns nos baús dos biomas que aplicam o efeito,
  // ver resistsForStage em core/loot.ts)
  { id: 'poisonRes', name: 'Resistência a Veneno', stat: 'poisonRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, slots: ARMOR, suffix: true },
  { id: 'burnRes', name: 'Resistência a Fogo', stat: 'burnRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, slots: ARMOR, suffix: true },
  { id: 'chillRes', name: 'Resistência a Gelo', stat: 'chillRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, slots: ARMOR, suffix: true },
  { id: 'bleedRes', name: 'Resistência a Sangramento', stat: 'bleedRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, slots: ARMOR, suffix: true },
  { id: 'stunRes', name: 'Resistência a Atordoamento', stat: 'stunRes', min: 4, max: 6, perIlvl: 0.25, weight: 3, slots: ARMOR, suffix: true },
  // velocidade de movimento (nível 100, sorteio máximo, lendário): afixo de 30% em
  // amuletos e anéis, 20% em botas. Como o item não repete atributo, o máximo por slot
  // é amuleto 80% (principal do Andarilho), botas 60% (principal das Botas de Couro) e
  // anéis 30% → 200% somando os 4. Raridades menores escalam (RARITY_MULT).
  { id: 'moveSpeed', name: 'Velocidade de Movimento', stat: 'moveSpeed', min: 1, max: 6, perIlvl: 0.23, weight: 6, slots: ['amulet', ...RING], suffix: true },
  { id: 'amulet_haste', name: 'Veloz', stat: 'moveSpeed', min: 2, max: 6, perIlvl: 0.22, weight: 3, slots: ['amulet'], suffix: false },
  { id: 'boots_haste', name: 'Ligeiro', stat: 'moveSpeed', min: 1, max: 4, perIlvl: 0.15, weight: 4, slots: ['boots'], suffix: false },
  // XP: amuletos e anéis
  { id: 'xpGain', name: 'XP Ganho', stat: 'xpGain', min: 2, max: 6, perIlvl: 0.2, weight: 4, slots: [...AMULET, ...RING], suffix: true },
  // anéis: utilidade
  { id: 'goldFind', name: 'Ouro Encontrado', stat: 'goldFind', min: 3, max: 10, perIlvl: 0.5, weight: 6, slots: RING, suffix: true },
  { id: 'chestChance', name: 'Chance de Baú', stat: 'chestChance', min: 0.3, max: 1.2, perIlvl: 0.015, weight: 3, slots: RING, suffix: true },
  { id: 'luck', name: 'Sorte', stat: 'luck', min: 1, max: 4, perIlvl: 0.2, weight: 6, slots: RING, suffix: true },
];

export function affixById(id: string): AffixDef {
  const a = AFFIXES.find((x) => x.id === id);
  if (!a) throw new Error(`Afixo desconhecido: ${id}`);
  return a;
}