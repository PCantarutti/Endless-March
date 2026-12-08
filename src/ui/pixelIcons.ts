// ─────────────────────────────────────────────────────────────────────────────
// Ícones pixel art definidos como texto (1 char = 1 pixel) e convertidos em
// data URL via canvas na primeira vez que são usados. Zero arquivos de imagem.
// UI: 12x12, 3 tons. Itens (i_*): 32x32 gerados por receita em itemRecipes.ts. Ver PIXEL_ART.md.
// '.' = transparente; demais chars → PALETTE (ou override por ícone).
// ─────────────────────────────────────────────────────────────────────────────

import { ITEM_PALETTE } from './itemArt';
import { ITEM_ICONS } from './itemRecipes';

export const PALETTE: Record<string, string> = {
  k: '#1a1220', w: '#f4f4f4', s: '#c7cfdd', g: '#7d8597', d: '#464c5c',
  y: '#ffd23f', o: '#c98a1b', b: '#8a5a2b', B: '#5a3818', r: '#e43b44',
  R: '#9e2835', G: '#63c74d', u: '#3c9cff', U: '#1f5fa8', p: '#b55dd8',
  c: '#7fe3ff', n: '#e8b796', x: '#e43b44',
  // tons extras das rampas de item (ver itemArt.ts)
  l: '#b07a45', O: '#7a4f10', q: '#ff8a8a', h: '#a8e66b', H: '#2f7a2a', v: '#e0a0ff', P: '#6a2a8a',
  ...ITEM_PALETTE,
};

export const ICONS: Record<string, string[]> = {
  ...ITEM_ICONS,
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
  // picture-in-picture: janela grande + janelinha dourada no canto inferior direito
  pip: [
    '............', '.kkkkkkkkkk.', '.kswsssssgk.', '.ksssssssgk.', '.kssskkkkkk.', '.kssskyyyok.',
    '.kssskyyyok.', '.kssskyyyok.', '.kkkkkyyyok.', '.....kyyyok.', '.....kkkkkk.', '............',
  ],
};

/** Ícone + override de paleta por base de item (data/items.ts). */
/** Recolorações (override) — trocam a rampa inteira do material. */
type Ov = Record<string, string>;
const IRON: Ov = { n: '#f4f4f4', l: '#e2e8f0', b: '#c7cfdd', B: '#7d8597', j: '#464c5c' };
const BLACK_LEATHER: Ov = { n: '#9aa3b5', l: '#5a6070', b: '#363a48', B: '#22242e', j: '#121318' };
const RED_LEATHER: Ov = { n: '#ffb0a0', l: '#d0604a', b: '#9e3a2a', B: '#6a2018', j: '#3a1010' };
const GREEN_CLOTH: Ov = { n: '#c8f0a0', l: '#7fc85a', b: '#4a8a3a', B: '#2f5a28', j: '#1a3a18' };
const PURPLE_CLOTH: Ov = { n: '#e8c0ff', l: '#a070d0', b: '#6a3a9a', B: '#45246a', j: '#26123d' };
const SILVER: Ov = { 2: '#e2e8f0', y: '#c7cfdd', o: '#7d8597', O: '#464c5c' };
const COPPER: Ov = { 2: '#f5b07a', y: '#e08a4a', o: '#b0602a', O: '#7a3a18' };
const GEM_BLUE: Ov = { i: '#7fe3ff', x: '#3c9cff', X: '#1f5fa8' };
const GEM_GREEN: Ov = { i: '#a8e66b', x: '#63c74d', X: '#2f7a2a' };
const GEM_PURPLE: Ov = { i: '#e0a0ff', x: '#b55dd8', X: '#6a2a8a' };
const GREEN_TO_BLUE: Ov = { h: '#7fe3ff', G: '#3c9cff', H: '#1f5fa8', J: '#0f2f5a' };
const GREEN_TO_RED: Ov = { h: '#ff8a8a', G: '#e43b44', H: '#9e2835', J: '#5a1420' };
const GREEN_TO_PURPLE: Ov = { h: '#e0a0ff', G: '#b55dd8', H: '#6a2a8a', J: '#3a1050' };
const BLUE_TO_RED: Ov = { c: '#ff8a8a', u: '#e43b44', U: '#9e2835', Z: '#5a1420' };
const BLUE_TO_GREEN: Ov = { c: '#a8e66b', u: '#63c74d', U: '#2f7a2a', Z: '#1a4a1a' };
const PURPLE_TO_RED: Ov = { v: '#ff8a8a', p: '#e43b44', P: '#9e2835', Q: '#5a1420' };
const PURPLE_TO_BLUE: Ov = { v: '#7fe3ff', p: '#3c9cff', P: '#1f5fa8', Q: '#0f2f5a' };
const OBSIDIAN: Ov = { w: '#9aa3b5', a: '#464c5c', A: '#2c3040', 3: '#121318' };

type Variant = [string, Ov?];
/**
 * Aparências possíveis por base de item (data/items.ts). Cada item instanciado
 * usa sempre a mesma, escolhida pelo hash do id (ver itemIcon).
 */
export const ITEM_ICON: Record<string, Variant[]> = {
  sword_iron: [['i_sword'], ['i_sword_broad'], ['i_sword_curved'], ['i_sword_cursed']],
  axe_battle: [['i_axe'], ['i_axe_double'], ['i_axe_hatchet']],
  dagger_sharp: [['i_dagger'], ['i_dagger_kris'], ['i_dagger_bone']],
  cap_leather: [['i_hood'], ['i_wizard_hat', PURPLE_CLOTH], ['i_hunter_cap'], ['i_hood', GREEN_CLOTH]],
  helm_iron: [['i_helm'], ['i_helm_horned'], ['i_helm_plumed'], ['i_helm_nasal']],
  circlet_study: [['i_crown'], ['i_tiara'], ['i_laurel']],
  vest_leather: [['i_vest'], ['i_brigandine'], ['i_cloak']],
  plate_iron: [['i_plate'], ['i_scale'], ['i_plate_spiked'], ['i_plate_royal']],
  robe_walk: [['i_robe'], ['i_robe_long', GREEN_TO_BLUE], ['i_robe_long', GREEN_TO_PURPLE], ['i_robe', GREEN_TO_RED]],
  gloves_leather: [['i_gloves'], ['i_bracer'], ['i_gloves', BLACK_LEATHER]],
  gloves_spiked: [['i_claw'], ['i_gloves', IRON]],
  boots_leather: [['i_boots'], ['i_shoes'], ['i_boots', BLACK_LEATHER]],
  boots_plate: [['i_greaves'], ['i_boots', IRON]],
  ring_copper: [['i_ring', COPPER], ['i_ring_signet', COPPER]],
  ring_gold: [['i_ring', GEM_BLUE], ['i_ring_signet', GEM_PURPLE], ['i_ring_twin']],
  ring_vital: [['i_ring', { ...SILVER, ...GEM_GREEN }], ['i_ring_twin', GEM_GREEN]],
  amulet_bone: [['i_fang'], ['i_skull'], ['i_fang', OBSIDIAN]],
  amulet_luck: [['i_eye'], ['i_sun'], ['i_eye', BLUE_TO_GREEN]],
  amulet_chest: [['i_gem'], ['i_gem_square'], ['i_gem', PURPLE_TO_RED]],
};

/** Hash estável (FNV-1a) para sortear a aparência pelo id do item. */
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

const RARE_CHEST = { b: '#3c9cff', B: '#1f5fa8' };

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

/** Ícone do item; `seed` (id do item) escolhe a variante — sem seed, a primeira. */
export function itemIcon(baseId: string, size = 64, seed?: string): string {
  const variants = ITEM_ICON[baseId] ?? [['skull']];
  const [name, ov] = variants[seed ? hash(seed) % variants.length : 0];
  return icon(name, size, ov);
}

export function chestIcon(kind: 'common' | 'rare', size = 36): string {
  return icon('chest', size, kind === 'rare' ? RARE_CHEST : undefined);
}
