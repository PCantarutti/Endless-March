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

export const ITEM_BASES: ItemBaseDef[] = [
  // ── Armas ─────────────────────────────────────────────────────────────────
  { id: 'sword_iron', name: 'Espada de Ferro', slot: 'weapon', mainStat: 'damage', base: 4, perIlvl: 2.2, glyph: '🗡' },
  { id: 'axe_battle', name: 'Machado de Batalha', slot: 'weapon', mainStat: 'damage', base: 6, perIlvl: 3.0, glyph: '🪓' },
  { id: 'dagger_sharp', name: 'Adaga Afiada', slot: 'weapon', mainStat: 'critChance', base: 2, perIlvl: 0.35, glyph: '🔪' },

  // ── Elmos ─────────────────────────────────────────────────────────────────
  { id: 'cap_leather', name: 'Capuz de Couro', slot: 'helm', mainStat: 'hp', base: 10, perIlvl: 6, glyph: '🧢' },
  { id: 'helm_iron', name: 'Elmo de Ferro', slot: 'helm', mainStat: 'armor', base: 4, perIlvl: 2.0, glyph: '⛑' },
  { id: 'circlet_study', name: 'Circuleto do Estudioso', slot: 'helm', mainStat: 'luck', base: 1, perIlvl: 0.4, glyph: '👑' },

  // ── Peitorais ─────────────────────────────────────────────────────────────
  { id: 'vest_leather', name: 'Colete de Couro', slot: 'chest', mainStat: 'hp', base: 16, perIlvl: 9, glyph: '🦺' },
  { id: 'plate_iron', name: 'Cota de Ferro', slot: 'chest', mainStat: 'armor', base: 7, perIlvl: 3.0, glyph: '🛡' },
  { id: 'robe_walk', name: 'Túnica do Andarilho', slot: 'chest', mainStat: 'moveSpeed', base: 2, perIlvl: 0.3, glyph: '🧥' },

  // ── Luvas ─────────────────────────────────────────────────────────────────
  { id: 'gloves_leather', name: 'Luvas de Couro', slot: 'gloves', mainStat: 'attackSpeed', base: 2, perIlvl: 0.5, glyph: '🧤' },
  { id: 'gloves_spiked', name: 'Luvas de Espinhos', slot: 'gloves', mainStat: 'damage', base: 2, perIlvl: 1.1, glyph: '🥊' },

  // ── Botas ─────────────────────────────────────────────────────────────────
  { id: 'boots_leather', name: 'Botas de Couro', slot: 'boots', mainStat: 'moveSpeed', base: 3, perIlvl: 0.4, glyph: '🥾' },
  { id: 'boots_plate', name: 'Grevas de Ferro', slot: 'boots', mainStat: 'armor', base: 3, perIlvl: 1.4, glyph: '🦿' },

  // ── Anéis ─────────────────────────────────────────────────────────────────
  { id: 'ring_copper', name: 'Anel de Cobre', slot: 'ring', mainStat: 'critChance', base: 1.5, perIlvl: 0.25, glyph: '💍' },
  { id: 'ring_gold', name: 'Anel de Ouro', slot: 'ring', mainStat: 'goldFind', base: 4, perIlvl: 1.6, glyph: '💍' },
  { id: 'ring_vital', name: 'Anel Vital', slot: 'ring', mainStat: 'hp', base: 8, perIlvl: 4, glyph: '💍' },

  // ── Amuletos ──────────────────────────────────────────────────────────────
  { id: 'amulet_bone', name: 'Amuleto de Osso', slot: 'amulet', mainStat: 'lifeSteal', base: 1.5, perIlvl: 0.3, glyph: '🦴' },
  { id: 'amulet_luck', name: 'Amuleto da Sorte', slot: 'amulet', mainStat: 'luck', base: 2, perIlvl: 0.5, glyph: '🧿' },
  { id: 'amulet_chest', name: 'Amuleto do Colecionador', slot: 'amulet', mainStat: 'chestChance', base: 0.5, perIlvl: 0.12, glyph: '📿' },
];

export function baseById(id: string): ItemBaseDef {
  const b = ITEM_BASES.find((x) => x.id === id);
  if (!b) throw new Error(`Base de item desconhecida: ${id}`);
  return b;
}

export function basesForSlot(slot: Slot): ItemBaseDef[] {
  return ITEM_BASES.filter((b) => b.slot === slot || (slot.startsWith('ring') && b.slot === 'ring'));
}