// ─────────────────────────────────────────────────────────────────────────────
// Conjuntos (sets) de itens: todo item pertence a um set. Cada bioma solta 2
// sets; vestir 2/4/6 peças do mesmo set liga os bônus. Sprites em
// public/assets/items/<set>_<tipo>.png (reconstruídos por tools/items/regrid_items.py).
// ─────────────────────────────────────────────────────────────────────────────

import type { Rarity, StatKey } from '../core/types';
import { RARITY_ORDER } from '../core/types';
import itemData from './itemData.json';

export interface SetBonus { pieces: number; stat: StatKey; value: number }

export interface SetDef {
  id: string;
  /** "Conjunto X" e também o fim do nome do item ("Espada" + " Glacial") */
  name: string;
  /** bioma que solta o set */
  biome: string;
  bonuses: SetBonus[];
  /** raridades em que o set pode cair */
  rarities: Rarity[];
}

/** Valores em itemData.json (editável na tela de dev de itens, items.html). */
export const SETS: SetDef[] = itemData.sets as SetDef[];

export function setById(id: string): SetDef {
  return SETS.find((s) => s.id === id) ?? SETS[0];
}

/** Peso dos sets do bioma da fase no sorteio (os outros liberados pesam 1).
 *  Lido na hora para a tela de dev mudar ao vivo. */
export function homeBiomeWeight(): number {
  return (itemData as unknown as { homeBiomeWeight?: number }).homeBiomeWeight ?? 3;
}

/** Sets que podem cair numa fase: os do bioma `biomeIdx` e de biomas anteriores
 *  no mapa (`biomeOrder` = ids dos biomas na ordem do mapa). O bioma da fase
 *  (`home`) pesa homeBiomeWeight(). */
export function setPool(biomeOrder: readonly string[], biomeIdx: number, home: string): { set: SetDef; weight: number }[] {
  return SETS
    .filter((s) => {
      const i = biomeOrder.indexOf(s.biome);
      return i >= 0 && i <= biomeIdx;
    })
    .map((set) => ({ set, weight: set.biome === home ? homeBiomeWeight() : 1 }));
}

/** Sets da lista dada que podem cair nesta raridade. */
export function setsForRarity(rarity: Rarity, preferred: readonly SetDef[] = SETS): SetDef[] {
  const ok = (s: SetDef): boolean => !s.rarities || s.rarities.includes(rarity);
  const local = preferred.filter(ok);
  // nenhum set liberado aceita a raridade: usa os liberados mesmo assim
  // (nunca cai set de bioma ainda não alcançado)
  return local.length ? local : [...preferred];
}

/** Raridade mínima para a peça contar no bônus de set (épico e lendário). */
export const SET_MIN_RARITY: Rarity = 'epic';

export function countsForSet(rarity: Rarity): boolean {
  return RARITY_ORDER.indexOf(rarity) >= RARITY_ORDER.indexOf(SET_MIN_RARITY);
}

/** Peças equipadas por set (só as de raridade ≥ SET_MIN_RARITY contam). */
export function setPieces(items: ({ set: string; rarity: Rarity } | null)[]): Map<string, number> {
  const count = new Map<string, number>();
  for (const it of items) if (it && countsForSet(it.rarity)) count.set(it.set, (count.get(it.set) ?? 0) + 1);
  return count;
}

/** Bônus de set ativos (cada faixa de peças soma por cima da anterior). */
export function setBonuses(items: ({ set: string; rarity: Rarity } | null)[]): SetBonus[] {
  const out: SetBonus[] = [];
  for (const [id, n] of setPieces(items)) {
    for (const bonus of setById(id).bonuses) if (n >= bonus.pieces) out.push(bonus);
  }
  return out;
}
