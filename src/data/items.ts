// ─────────────────────────────────────────────────────────────────────────────
// Bases (tipos) de item: cada uma define slot, atributo principal e como o
// valor escala com o item level (ilvl). Visual e bônus vêm do set do item
// (data/sets.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { Rarity, Slot, StatKey } from '../core/types';
import itemData from './itemData.json';

export interface ItemBaseDef {
  id: string;
  /** nome do tipo; o item soma o nome do set ("Espada" + " Glacial") */
  name: string;
  /** 'ring' vale para ring1 e ring2 */
  slot: Slot | 'ring';
  mainStat: StatKey;
  /** tipo do sprite: public/assets/items/<set>_<art>.png */
  art: string;
  /** classes que podem equipar; omitido = todas (por enquanto só existe o cavaleiro) */
  classes?: string[];
}

// Cada TIPO de item tem um papel (inspirado em idles de equipamento):
//   arma principal    → ataque (principal) + crítico / velocidade de ataque / roubo de vida
//   arma secundária   → defesa ou ataque, conforme o tipo
//   armaduras         → defesa (armadura, vida, esquiva) + resistências a efeitos
//   amuleto/bracelete → crítico (amuleto também dá movimento)
//   anéis             → utilidade (ouro, baú, sorte, XP) + velocidade de movimento
// Um item nunca repete atributo (principal ou afixo).
// Velocidade de movimento: amuleto 80% + botas 60% + 2 anéis 30% = 200% no máximo
// (lendário, nível 100, melhor sorteio).
// O valor do atributo principal é de cada item (set × tipo), em ITEM_STATS:
// o COMUM no nível 1. O nível escala pela curva global e a raridade por MAIN_SCALE.
//
// Os valores moram em itemData.json, editado pela tela de dev de itens
// (items.html, só no `npm run dev`). Edite lá ou direto no JSON.
export const ITEM_BASES: ItemBaseDef[] = itemData.bases as ItemBaseDef[];

/** Multiplicador do atributo principal por raridade, relativo ao comum (comum = 1).
 *  Ex.: lendário 2.5 → o lendário tem 2,5× o valor do comum do mesmo nível. */
export const MAIN_SCALE: Record<Rarity, number> = itemData.mainScale as Record<Rarity, number>;

/** Atributos que escalam "cheio" (valor absoluto). Todo o resto (porcentagens e
 *  sorte) usa as escalas suaves PCT_SCALE / pctLevel100 para não disparar. */
export const FLAT_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['damage', 'hp', 'armor']);
export const isPctStat = (stat: StatKey): boolean => !FLAT_STATS.has(stat);

/** Multiplicador por raridade dos atributos em % (relativo ao comum). */
export const PCT_SCALE: Record<Rarity, number> = (itemData as unknown as { pctScale: Record<Rarity, number> }).pctScale;

/** escala de raridade certa para o atributo */
export function rarityScale(stat: StatKey, rarity: Rarity): number {
  return (isPctStat(stat) ? PCT_SCALE : MAIN_SCALE)[rarity];
}

/** Atributo principal do item COMUM no nível 1, por item: chave `<set>_<base id>`. */
export const ITEM_STATS: Record<string, number> = (itemData as { itemStats: Record<string, number> }).itemStats;

/** comum Nv1 do item (0 se o item não tiver valor cadastrado) */
export function common1Of(base: ItemBaseDef, set: string): number {
  return ITEM_STATS[`${set}_${base.id}`] ?? 0;
}

/** Curva de nível do atributo principal: o nível 100 vale level100 × o nível 1
 *  (linear entre eles); atributos em % usam pctLevel100. Lida na hora para a
 *  tela de dev poder mudar ao vivo. */
export function levelMult(ilvl: number, pct = false): number {
  const cfg = itemData as unknown as { level100: number; pctLevel100: number };
  const top = pct ? cfg.pctLevel100 : cfg.level100;
  return 1 + ((ilvl - 1) * (top - 1)) / 99;
}

/** Ajuste do sprite no quadro: escala, deslocamento (% do quadro), inclinação e troca de arquivo. */
export interface ArtTune {
  scale?: number;
  x?: number;
  y?: number;
  /** inclinação em graus (positivo = horário) */
  rot?: number;
  /** usa outro arquivo de public/assets/items (sem .png) */
  src?: string;
}

/** Ajustes por sprite, chave `<set>_<art>`. Só guarda o que difere do padrão. */
export const ITEM_ART: Record<string, ArtTune> = itemData.art as Record<string, ArtTune>;

/** Nome de cada item por sprite, chave `<set>_<art>` ("Espada Enferrujada").
 *  Sem nome aqui, o item vira "<tipo> <set>". */
export const ITEM_NAMES: Record<string, string> = ((itemData as { names?: Record<string, string> }).names ??= {});

export function baseById(id: string): ItemBaseDef {
  const b = ITEM_BASES.find((x) => x.id === id);
  if (!b) throw new Error(`Base de item desconhecida: ${id}`);
  return b;
}

export function basesForSlot(slot: Slot): ItemBaseDef[] {
  return ITEM_BASES.filter((b) => b.slot === slot || (slot.startsWith('ring') && b.slot === 'ring'));
}
