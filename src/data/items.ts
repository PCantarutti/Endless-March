// ─────────────────────────────────────────────────────────────────────────────
// Bases de item: cada uma define slot, atributo principal e como o valor
// escala com o item level (ilvl). O ícone é um glifo (placeholder); o
// manifesto (itemIcons) poderá mapear base → arquivo de imagem no futuro.
// ─────────────────────────────────────────────────────────────────────────────

import type { Slot, StatKey } from '../core/types';

export interface ItemBaseDef {
  id: string;
  name: string;
  /** 'ring' vale para ring1 e ring2 */
  slot: Slot | 'ring';
  mainStat: StatKey;
  /** valor base do atributo principal */
  base: number;
  /** quanto o atributo principal cresce por ilvl */
  perIlvl: number;
  /** glifo do placeholder (troca por imagem via manifesto depois) */
  glyph: string;
}

// Cada TIPO de item tem um papel (inspirado em idles de equipamento):
//   armas     → ataque (principal) + crítico / velocidade de ataque / roubo de vida
//   armaduras → defesa (armadura, vida, esquiva) + resistências a efeitos
//   amuletos  → velocidade de movimento e crítico
//   anéis     → utilidade (ouro, baú, sorte, XP) + velocidade de movimento
// Um item nunca repete atributo (principal ou afixo).
// Velocidade de movimento: amuleto 80% + botas 60% + 2 anéis 30% = 200% no máximo
// (lendário, nível 100, melhor sorteio; ver RARITY_MULT em core/items.ts).
// Os afixos sorteados respeitam o mesmo papel (ver data/affixes.ts).
// Ids antigos mantidos: itens já salvos continuam válidos (guardam os próprios stats).
export const ITEM_BASES: ItemBaseDef[] = [
  // ── Armas: ataque ─────────────────────────────────────────────────────────
  { id: 'sword_iron', name: 'Espada de Ferro', slot: 'weapon', mainStat: 'damage', base: 6, perIlvl: 4.0, glyph: '🗡' },
  { id: 'axe_battle', name: 'Machado de Batalha', slot: 'weapon', mainStat: 'damage', base: 8, perIlvl: 5.0, glyph: '🪓' },
  { id: 'dagger_sharp', name: 'Adaga Afiada', slot: 'weapon', mainStat: 'damage', base: 5, perIlvl: 3.4, glyph: '🔪' },

  // ── Elmos: defesa ─────────────────────────────────────────────────────────
  { id: 'cap_leather', name: 'Capuz de Couro', slot: 'helm', mainStat: 'hp', base: 10, perIlvl: 6, glyph: '🧢' },
  { id: 'helm_iron', name: 'Elmo de Ferro', slot: 'helm', mainStat: 'armor', base: 4, perIlvl: 2.0, glyph: '⛑' },
  { id: 'circlet_study', name: 'Diadema Encantado', slot: 'helm', mainStat: 'dodge', base: 1, perIlvl: 0.12, glyph: '👑' },

  // ── Peitorais: defesa ─────────────────────────────────────────────────────
  { id: 'vest_leather', name: 'Colete de Couro', slot: 'chest', mainStat: 'hp', base: 16, perIlvl: 9, glyph: '🦺' },
  { id: 'plate_iron', name: 'Cota de Ferro', slot: 'chest', mainStat: 'armor', base: 7, perIlvl: 3.0, glyph: '🛡' },
  { id: 'robe_walk', name: 'Túnica Rúnica', slot: 'chest', mainStat: 'armor', base: 5, perIlvl: 2.2, glyph: '🧥' },

  // ── Luvas: defesa ─────────────────────────────────────────────────────────
  { id: 'gloves_leather', name: 'Luvas de Couro', slot: 'gloves', mainStat: 'dodge', base: 1, perIlvl: 0.1, glyph: '🧤' },
  { id: 'gloves_spiked', name: 'Manoplas de Ferro', slot: 'gloves', mainStat: 'armor', base: 2, perIlvl: 1.1, glyph: '🥊' },

  // ── Botas: defesa ─────────────────────────────────────────────────────────
  { id: 'boots_leather', name: 'Botas de Couro', slot: 'boots', mainStat: 'moveSpeed', base: 1, perIlvl: 0.59, glyph: '🥾' },
  { id: 'boots_plate', name: 'Grevas de Ferro', slot: 'boots', mainStat: 'armor', base: 3, perIlvl: 1.4, glyph: '🦿' },

  // ── Anéis: utilidade ──────────────────────────────────────────────────────
  { id: 'ring_copper', name: 'Anel do Aprendiz', slot: 'ring', mainStat: 'xpGain', base: 3, perIlvl: 0.25, glyph: '💍' },
  { id: 'ring_gold', name: 'Anel de Ouro', slot: 'ring', mainStat: 'goldFind', base: 4, perIlvl: 1.6, glyph: '💍' },
  { id: 'ring_vital', name: 'Anel da Fortuna', slot: 'ring', mainStat: 'luck', base: 1, perIlvl: 0.35, glyph: '💍' },

  // ── Amuletos: movimento e crítico ─────────────────────────────────────────
  { id: 'amulet_bone', name: 'Amuleto de Osso', slot: 'amulet', mainStat: 'critMult', base: 10, perIlvl: 0.9, glyph: '🦴' },
  { id: 'amulet_luck', name: 'Amuleto do Olho', slot: 'amulet', mainStat: 'critChance', base: 2.5, perIlvl: 0.3, glyph: '🧿' },
  { id: 'amulet_chest', name: 'Amuleto do Andarilho', slot: 'amulet', mainStat: 'moveSpeed', base: 1, perIlvl: 0.79, glyph: '📿' },
];

export function baseById(id: string): ItemBaseDef {
  const b = ITEM_BASES.find((x) => x.id === id);
  if (!b) throw new Error(`Base de item desconhecida: ${id}`);
  return b;
}

export function basesForSlot(slot: Slot): ItemBaseDef[] {
  return ITEM_BASES.filter((b) => b.slot === slot || (slot.startsWith('ring') && b.slot === 'ring'));
}