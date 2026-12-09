// ─────────────────────────────────────────────────────────────────────────────
// Mostra uma cena em pixel art (ex.: a loja) ACIMA da janela de combate, em
// escala inteira e animada. Por enquanto só pra validar o visual (dev:
// `shopArt()` no console); depois vira o palco interativo dos eventos.
// ─────────────────────────────────────────────────────────────────────────────

import { drawShopScene, SHOP_W, SHOP_H, type PedestalSprite } from './shopScene';
import { SKILLS, RELICS, type SkillTag } from '../content';
import { amuletArt } from '../amulets';
import { GEM_KINDS } from '../items';
import type { ShopOffer } from '../run';
import type { RogueSession } from '../session';

/** Cor da tag (fita do pergaminho de habilidade). */
export const TAG_COLOR: Record<SkillTag, string> = {
  Físico: '#c7cfdd', Fogo: '#ff7a3d', Gelo: '#8fd3ff', Veneno: '#63c74d', Sangue: '#e43b44',
  Escudo: '#ffd23f', Raio: '#ffe95a', Crítico: '#ff5ad0',
};


/** Oferta da loja → o que o pedestal mostra (null = vendido). */
export function pedestalOf(o: ShopOffer): PedestalSprite | null {
  if (o.sold) return null;
  if (o.potion) return { kind: 'potion', price: o.price };
  if (o.item) return { kind: 'item', base: o.item.base, set: o.item.set, price: o.price, rarity: o.item.rarity };
  if (o.gem) return { kind: 'gem', color: GEM_KINDS[o.gem.kind].color, price: o.price };
  const p = o.pick;
  if (p?.kind === 'relic') return { kind: 'item', ...amuletArt(p.id), price: o.price, rarity: RELICS[p.id].rarity };
  if (p?.kind === 'skill') return { kind: 'scroll', color: TAG_COLOR[SKILLS[p.id].tag], price: o.price };
  if (p?.kind === 'upgrade') return { kind: 'scroll', color: TAG_COLOR[SKILLS[p.id].tag], up: true, price: o.price };
  return null;
}

let canvas: HTMLCanvasElement | null = null;
let raf = 0;

export function toggleShopPreview(session?: RogueSession): boolean {
  if (canvas) { cancelAnimationFrame(raf); canvas.remove(); canvas = null; return false; }
  const cv = document.createElement('canvas');
  cv.width = SHOP_W; cv.height = SHOP_H;
  cv.className = 'rg-scene';
  document.body.appendChild(cv);
  canvas = cv;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const loop = (now: number): void => {
    raf = requestAnimationFrame(loop);
    // encaixa na faixa entre o HUD e a janela de combate, com escala inteira
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    const hud = document.getElementById('hud-root')?.getBoundingClientRect().bottom ?? 0;
    if (game) {
      const r = game.getBoundingClientRect();
      const room = r.top - hud - 8;
      const s = Math.max(1, Math.floor(Math.min(r.width / SHOP_W, room / SHOP_H)));
      cv.style.width = `${SHOP_W * s}px`;
      cv.style.height = `${SHOP_H * s}px`;
      cv.style.left = `${r.left + (r.width - SHOP_W * s) / 2}px`;
      cv.style.top = `${r.top - SHOP_H * s - 4}px`;
    }
    // ofertas: as da loja aberta; sem loja, um exemplo de cada tipo
    const offers = session?.shop?.offers ?? sample();
    drawShopScene(ctx, now / 1000, offers.slice(0, 5).map(pedestalOf));
  };
  raf = requestAnimationFrame(loop);
  return true;
}

let demo: ShopOffer[] | null = null;
function sample(): ShopOffer[] {
  demo ??= [
    { item: { uid: 'd1', slot: 'weapon', base: 'espada', set: 'glacial', rarity: 'epic', main: { stat: 'damagePct', value: 0.1 }, affixes: [], gems: [], plus: 0 }, price: 18 },
    { pick: { kind: 'relic', id: 'cold_blood' }, price: 22 },
    { pick: { kind: 'skill', id: 'flame_cut' }, price: 14 },
    { gem: { uid: 'g', kind: 'sapphire', rolls: { weapon: { stat: 'chillChance', value: 0.1 }, armor: { stat: 'armor', value: 3 }, jewel: { stat: 'critChance', value: 0.04 } } }, price: 12 },
    { pick: { kind: 'upgrade', id: 'power_strike' }, price: 10 },
  ];
  return demo;
}
