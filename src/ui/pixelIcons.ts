// ─────────────────────────────────────────────────────────────────────────────
// Ícones pixel art definidos como texto (1 char = 1 pixel) e convertidos em
// data URL via canvas na primeira vez que são usados. Zero arquivos de imagem.
// UI: 12x12, 3 tons. Itens (i_*): 32x32 gerados por receita em itemRecipes.ts. Ver PIXEL_ART.md.
// '.' = transparente; demais chars → PALETTE (ou override por ícone).
// ─────────────────────────────────────────────────────────────────────────────

import { ITEM_PALETTE } from './itemArt';
import { ITEM_ICONS } from './itemRecipes';
import { ITEM_BASES, ITEM_ART, type ArtTune } from '../data/items';

export const PALETTE: Record<string, string> = {
  k: '#1a1220', w: '#f4f4f4', s: '#c7cfdd', g: '#7d8597', d: '#464c5c',
  y: '#ffd23f', o: '#c98a1b', b: '#8a5a2b', B: '#5a3818', r: '#e43b44',
  R: '#9e2835', G: '#63c74d', u: '#3c9cff', U: '#1f5fa8', p: '#b55dd8',
  c: '#7fe3ff', n: '#e8b796', x: '#e43b44',
  // tons extras das rampas de item (ver itemArt.ts)
  l: '#b07a45', O: '#7a4f10', q: '#ff8a8a', h: '#a8e66b', H: '#2f7a2a', v: '#e0a0ff', P: '#6a2a8a',
  ...ITEM_PALETTE,
};

/** Ícones de UI fora do padrão 12x12 (exceção documentada no PIXEL_ART.md). */
export const ICON_SIZE: Record<string, number> = { loop: 24 };

export const ICONS: Record<string, string[]> = {
  ...ITEM_ICONS,
  // loop (24x24, exceção em ICON_SIZE): a pixel art de referência do Pedro (duas
  // setas curvas formando um círculo), reduzida da imagem original. Em 12x12 as
  // setas somem, por isso fica em 24.
  loop: [
    '............k...........',
    '...........kyk..........',
    '.........kkkyyk.........',
    '.......kkyyyyyyk........',
    '......kyyyyyyyyykkk.....',
    '.....kyyyyyyyyykkyyk....',
    '....kyyyykkkyykkyyyyk...',
    '...kyyyyk..kyk..kyyyk...',
    '...kyyyk....k....kyyyk..',
    '..kyyyk..........kyyyk..',
    '..kyyyk...........kyyk..',
    '..kyyyk...........kyyk..',
    '..kyyyk..........kyyyk..',
    '..kyyyk..........kyyyk..',
    '..kyyyk..........kyyyk..',
    '..kyyyk....k.....kyyk...',
    '...kyyyk..kyk...kyyyk...',
    '...kyyyykkyyykkkyyyk....',
    '....kyyykyyyyyyyyyyk....',
    '.....kkkyyyyyyyyyyk.....',
    '........kyyyyyyykk......',
    '.........kyyykkk........',
    '..........kyk...........',
    '...........k............',
  ],
  // pó: montinho lilás com brilhos
  dust: [
    '............', '.....w......', '....kvk.....', '...kvpvk..w.', '....kpk..kvk', '.w...k....k.',
    '.....kk.....', '...kkvvkk...', '..kvvwvvpk..', '.kvpvvvppPk.', 'kppppPpPPPPk', 'kkkkkkkkkkkk',
  ],
  coin: [
    '............', '...kkkkkk...', '..kyyyyyyk..', '.kyywyyyyok.', '.kywyooyyok.', '.kyyyoyyyok.',
    '.kyyyoyyyok.', '.kyyooyyyok.', '.kyyyyyyook.', '..kooooook..', '...kkkkkk...', '............',
  ],
  chest: [
    '............', '..kkkkkkkk..', '.kbbbbbbbbk.', '.kbBbbbbBbk.', 'kkkkkkkkkkkk', 'kbbbkyykbbbk',
    'kbbbkyykbbbk', 'kBbbbkkbbbBk', 'kbbbbbbbbbbk', 'kBbbbbbbbbBk', 'kkkkkkkkkkkk', '............',
  ],
  basket: [
    '....kkkk....', '...k....k...', '..k......k..', 'kkkkkkkkkkkk', 'kyyyyyyyyyyk', '.kbBbBbBbBk.',
    '.kBbBbBbBbk.', '.kbBbBbBbBk.', '..kBbBbBbk..', '..kbBbBbBk..', '..kkkkkkkk..', '............',
  ],
  bag: [
    '............', '....kkkk....', '...kbkkbk...', '....kyyk....', '..kkbbbbkk..', '.kbbbbbbbbk.',
    'kbbbkkkkbbbk', 'kbbbkyykbbbk', 'kbbbbkkbbbbk', 'kBbbbbbbbbBk', '.kBBBBBBBBk.', '..kkkkkkkk..',
  ],
  gear: [
    '....kkkk....', '.kk.kssk.kk.', '.kskssssksk.', '..kssggssk..', 'kkssgddgsskk', 'ksssd..dsssk',
    'ksssd..dsssk', 'kkssgddgsskk', '..kssggssk..', '.kskssssksk.', '.kk.kssk.kk.', '....kkkk....',
  ],
  heart: [
    '............', '..kk....kk..', '.krrk..krrk.', 'krwrrkkrrrrk', 'krwrrrrrrrRk', 'krrrrrrrrrRk',
    '.krrrrrrrRk.', '..krrrrrRk..', '...krrrRk...', '....krRk....', '.....kk.....', '............',
  ],
  star: [
    '.....kk.....', '....kyyk....', '....kyyk....', 'kkkkkyykkkkk', 'kyyyyyyyyyyk', '.kyyywwyyyk.',
    '..kyyyyyyk..', '..kyyyyyyk..', '.kyyykkyyyk.', '.kyyk..kyyk.', 'kyyk....kyyk', 'kkk......kkk',
  ],
  skull: [
    '............', '...kkkkkk...', '..kwwwwwwk..', '.kwwwwwwwwk.', '.kwkkwwkkwk.', '.kwkkwwkkwk.',
    '.kwwwkkwwwk.', '..kwwwwwwk..', '...kwkkwk...', '....kkkk....', '............', '............',
  ],
  lock: [
    '............', '....kkkk....', '...kggggk...', '...kg..gk...', '...kg..gk...', '..kkkkkkkk..',
    '..kyyyyyyk..', '..kyykkyyk..', '..kyykkyyk..', '..kooooook..', '..kkkkkkkk..', '............',
  ],
  up: [
    '.....kk.....', '....kGGk....', '...kGGGGk...', '..kGGwGGGk..', '.kGGGGGGGGk.', 'kkkkGGGGkkkk',
    '...kGGGGk...', '...kGGGGk...', '...kGGGGk...', '...kGGGGk...', '...kkkkkk...', '............',
  ],
  sword: [
    '.........kkk', '........kwsk', '.......kwsk.', '......kwsk..', '.....kwsk...', '.kk.kwsk....',
    '.kykwsk.....', '..kyyk......', '..kbyyk.....', '.kbk.kyk....', 'kbk...kk....', 'kk..........',
  ],
  hammer: [
    '.kkkkkkk....', 'ksswsssgk...', 'ksssssggk...', '.kkkbkkk....', '...kbk......', '...kbk......',
    '...kbk......', '...kbk......', '...kbk......', '...kbk......', '...kBk......', '...kkk......',
  ],
  trash: [
    '....kggk....', '.kkkkkkkkkk.', '.kssssssssk.', '.kkkkkkkkkk.', '..ksgsgsgk..', '..ksgsgsgk..',
    '..ksgsgsgk..', '..ksgsgsgk..', '..ksgsgsgk..', '..ksgsgsgk..', '..kkkkkkkk..', '............',
  ],
  download: [
    '....kkkk....', '....kuuk....', '....kuuk....', '....kuuk....', '..kkkuukkk..', '..kuuuuuuk..',
    '...kuuuuk...', '....kuuk....', '.k...kk...k.', '.ksk....ksk.', '.kssssssssk.', '.kkkkkkkkkk.',
  ],
  upload: [
    '.....kk.....', '....kuuk....', '...kuuuuk...', '..kuuuuuuk..', '..kkkuukkk..', '....kuuk....',
    '....kuuk....', '....kuuk....', '.k..kkkk..k.', '.ksk....ksk.', '.kssssssssk.', '.kkkkkkkkkk.',
  ],
  hourglass: [
    '.kkkkkkkkkk.', '.kBBBBBBBBk.', '..kyyyyyyk..', '..kyyyyyyk..', '...kyyyyk...', '....kyyk....',
    '....kcck....', '...kcccck...', '..kcyyyyck..', '..kyyyyyyk..', '.kBBBBBBBBk.', '.kkkkkkkkkk.',
  ],
  clover: [
    '............', '..kkk..kkk..', '.kGGGkkGGGk.', '.kGwGGGGGGk.', '.kGGGGGGGGk.', '..kkGGGGkk..',
    '.kGGGGGGGGk.', '.kGGGGGGGGk.', '.kGGGkkGGGk.', '..kkkkbkkk..', '......kbk...', '.......kk...',
  ],
  bolt: [
    '......kkkk..', '.....kyyyk..', '....kyyyk...', '...kyyyk....', '..kyyyyyyk..', '..kkkkyyyk..',
    '.....kyyk...', '....kyyk....', '...kyyk.....', '...kyk......', '..kk........', '............',
  ],
  map: [
    '............', 'kkkkkkkkkkkk', 'kwnnbnnbRnRk', 'knnnbnnbnRnk', 'knnnbnrbRnRk', 'knnnbrnbnnnk',
    'knnrbnnbnnnk', 'knrnbnnbnnBk', 'knnnbnnbnBBk', 'knnnbnnbBBBk', 'kkkkkkkkkkkk', '............',
  ],
  flag: [
    'kk..........', 'kgkkkkkk....', 'kgkrrrrrkk..', 'kgkrrwrrrrk.', 'kgkrrrrrrrk.', 'kgkrrrrrkk..',
    'kgkkkkkk....', 'kgk.........', 'kgk.........', 'kgk.........', 'kgk.........', 'kkk.........',
  ],
  // alto-falante com ondas (w) = som ligado
  sound: [
    '............', '.....kk.....', '....ksk.....', '...kskk.....', '..kskkk.....', 'kkkskwk.w...',
    'kkkskkk..w..', '..kskkk.w...', '...kskk.....', '....ksk.....', '.....kk.....', '............',
  ],
  // alto-falante com X vermelho = mudo
  mute: [
    '............', '.....kk.....', '....ksk.....', '...kskk.....', '..kskkk.....', 'kkkskk.r.r..',
    'kkkskkkrkr..', '..kskk.r.r..', '...kskk.....', '....ksk.....', '.....kk.....', '............',
  ],
  // casinha (voltar ao menu): telhado vermelho, parede de madeira, porta escura
  home: [
    '.....kk.....', '....krrk....', '...kwrrRk...', '..krrrrrRk..', '.krrrrrrrRk.', 'kkkkkkkkkkkk',
    '.kbbbbbbbBk.', '.kbbkkkkbBk.', '.kbbkddkbBk.', '.kbbkdykbBk.', '.kBBkddkBBk.', '.kkkkkkkkkk.',
  ],
  // picture-in-picture: janela grande + janelinha dourada no canto inferior direito
  pip: [
    '............', '.kkkkkkkkkk.', '.kswsssssgk.', '.ksssssssgk.', '.kssskkkkkk.', '.kssskyyyok.',
    '.kssskyyyok.', '.kssskyyyok.', '.kkkkkyyyok.', '.....kyyyok.', '.....kkkkkk.', '............',
  ],
};

const RARE_CHEST = { b: '#3c9cff', B: '#1f5fa8' };
const LEGENDARY_CHEST = { b: '#e8b030', B: '#7a4a10', y: '#ff3050' };

const cache = new Map<string, string>();

/** data URL do ícone (renderizado 1:1, o CSS escala com pixelated). */
export function iconUrl(name: string, override?: Record<string, string>): string {
  const key = override ? `${name}|${JSON.stringify(override)}` : name;
  const hit = cache.get(key);
  if (hit) return hit;
  const rows = ICONS[name] ?? ICONS.skull;
  const w = Math.max(...rows.map((r) => r.length));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = rows.length;
  const ctx = cv.getContext('2d')!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      ctx.fillStyle = override?.[ch] ?? PALETTE[ch] ?? '#ff00ff';
      ctx.fillRect(x, y, 1, 1);
    }
  });
  const url = cv.toDataURL();
  cache.set(key, url);
  return url;
}

/** <img> pixelado. size = múltiplo do tamanho nativo (12 p/ UI, 32 p/ itens). */
export function icon(name: string, size = 24, override?: Record<string, string>, cls = ''): string {
  return `<img class="px-icon ${cls}" src="${iconUrl(name, override)}" width="${size}" height="${size}" alt="" draggable="false">`;
}

/** Chave do sprite (`<set>_<art>`) e ajuste dele (data/itemData.json → art). */
export function itemArtKey(item: { base: string; set: string }): string {
  const art = ITEM_BASES.find((b) => b.id === item.base)?.art ?? item.base;
  return `${item.set}_${art}`;
}

/** Sprite do item: tipo (base) + set → public/assets/items/<set>_<tipo>.png. */
export function itemArtUrl(item: { base: string; set: string }): string {
  const key = itemArtKey(item);
  return `assets/items/${ITEM_ART[key]?.src ?? key}.png`;
}

/** transform do ajuste fino (deslocamento em % do quadro, inclinação, escala) */
export function artTransform(t: ArtTune | undefined): string {
  if (!t || (!t.x && !t.y && !t.rot && (t.scale ?? 1) === 1)) return '';
  return `transform:translate(${t.x ?? 0}%,${t.y ?? 0}%) rotate(${t.rot ?? 0}deg) scale(${t.scale ?? 1})`;
}

/** <img> do item (arte nativa x8, o CSS reduz suave: .px-icon.item-art). */
export function itemIcon(item: { base: string; set: string }, size = 64): string {
  const tf = artTransform(ITEM_ART[itemArtKey(item)]);
  return `<img class="px-icon item-art" src="${itemArtUrl(item)}" width="${size}" height="${size}" alt="" draggable="false"${tf ? ` style="${tf}"` : ''}>`;
}

export function chestIcon(kind: 'common' | 'rare' | 'legendary', size = 36): string {
  return icon('chest', size, kind === 'rare' ? RARE_CHEST : kind === 'legendary' ? LEGENDARY_CHEST : undefined);
}
