// ─────────────────────────────────────────────────────────────────────────────
// Amuletos (antes "relíquias"): no código continuam `relics`/`RELICS`; pro
// jogador são amuletos, desenhados com os sprites de amuleto do jogo. O tipo do
// amuleto vem da família (+ soma, × multiplica, ! regra) e o conjunto (cor) da
// raridade. Ficam numa barra própria de 5 (a ordem importa), separada do slot
// de amuleto de equipamento.
// ─────────────────────────────────────────────────────────────────────────────

import { RELICS } from './content';

const BASE = { soma: 'amuleto_furia', mult: 'amuleto_olho', regra: 'amuleto_vento' } as const;
const SET = { common: 'andarilho', rare: 'astral', legendary: 'celestial' } as const;

/** Sprite (base + conjunto do idle) do amuleto. */
export function amuletArt(id: string): { base: string; set: string } {
  const r = RELICS[id];
  return { base: BASE[r?.family ?? 'regra'], set: SET[r?.rarity ?? 'common'] };
}
