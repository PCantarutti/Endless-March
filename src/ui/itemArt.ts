// ─────────────────────────────────────────────────────────────────────────────
// Arte dos itens 32x32 por "receita": cada item é uma lista de formas
// (polígono, elipse, cápsula, retângulo) com um material. O rasterizador:
//   1. pinta cada forma como uma PEÇA separada (ordem = profundidade);
//   2. sombreia cada peça com a rampa de 5 tons do material
//      (luz de cima/esquerda, sombra embaixo/direita, 2px em peças grossas);
//   3. contorna tudo com 1px de 'k';
//   4. aplica detalhes à mão (brilhos, costuras, rebites) por coordenada.
// O resultado são grades de texto 32x32 (1 char = 1 pixel), iguais aos outros
// ícones. Para criar item novo: ver PIXEL_ART.md, seção "Itens 32x32".
// ─────────────────────────────────────────────────────────────────────────────

export const N = 32;

/** Cores extras usadas pelas rampas dos itens (somadas à PALETTE). */
export const ITEM_PALETTE: Record<string, string> = {
  '1': '#e2e8f0', '2': '#fff09a', '3': '#9a8a5a', j: '#3a2410', z: '#5a1420', Z: '#0f2f5a',
  J: '#1a4a1a', Q: '#3a1050', a: '#efe6c8', A: '#c9b98a', D: '#2c3040', i: '#ff8a8a', X: '#9e2835',
};

/** Rampas: [brilho, luz, base, sombra, sombra profunda]. */
export const RAMPS = {
  metal: ['w', '1', 's', 'g', 'd'],
  gold: ['w', '2', 'y', 'o', 'O'],
  leather: ['n', 'l', 'b', 'B', 'j'],
  red: ['w', 'q', 'r', 'R', 'z'],
  blue: ['w', 'c', 'u', 'U', 'Z'],
  green: ['w', 'h', 'G', 'H', 'J'],
  purple: ['w', 'v', 'p', 'P', 'Q'],
  bone: ['w', 'w', 'a', 'A', '3'],
  dark: ['d', 'd', 'D', 'k', 'k'],
  gem: ['w', 'i', 'x', 'X', 'X'],
} as const;
export type Mat = keyof typeof RAMPS;

// ── formas = predicados no centro do pixel ─────────────────────────────────
export type Shape = (x: number, y: number) => boolean;
type P = [number, number];

export const rect = (x: number, y: number, w: number, h: number): Shape =>
  (px, py) => px >= x && px < x + w && py >= y && py < y + h;
export const ellipse = (cx: number, cy: number, rx: number, ry = rx): Shape =>
  (px, py) => ((px + 0.5 - cx) / rx) ** 2 + ((py + 0.5 - cy) / ry) ** 2 <= 1;
export const poly = (...pts: P[]): Shape => (px, py) => {
  const x = px + 0.5, y = py + 0.5;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** Segmento grosso (raio r) de a até b. */
export const capsule = (a: P, b: P, r: number): Shape => (px, py) => {
  const x = px + 0.5, y = py + 0.5;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return (x - a[0] - t * dx) ** 2 + (y - a[1] - t * dy) ** 2 <= r * r;
};
export const and = (...s: Shape[]): Shape => (x, y) => s.every((f) => f(x, y));
export const not = (s: Shape): Shape => (x, y) => !s(x, y);
export const or = (...s: Shape[]): Shape => (x, y) => s.some((f) => f(x, y));

export interface Layer { shape: Shape; mat?: Mat; erase?: boolean; flat?: number }
export interface Recipe {
  layers: Layer[];
  /** retoques finais: [x, y, char] — '.' apaga, qualquer char da paleta pinta */
  details?: [number, number, string][];
}

/** Atalho para listas de detalhes: mesmo char em vários pontos. */
export const dots = (ch: string, pts: P[]): [number, number, string][] => pts.map(([x, y]) => [x, y, ch]);

export function rasterize(r: Recipe): string[] {
  // id da peça por pixel (-1 = vazio)
  const piece: number[][] = Array.from({ length: N }, () => Array(N).fill(-1));
  r.layers.forEach((l, id) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (l.shape(x, y)) piece[y][x] = l.erase ? -1 : id;
    }
  });
  const same = (x: number, y: number, id: number): boolean => piece[y]?.[x] === id;
  const run = (x: number, y: number, dx: number, dy: number, id: number): number => {
    let d = 0;
    while (same(x + dx * (d + 1), y + dy * (d + 1), id)) d++;
    return d + 1; // distância até sair da peça
  };

  const out: string[][] = Array.from({ length: N }, () => Array(N).fill('.'));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const id = piece[y][x];
    if (id < 0) continue;
    const l = r.layers[id];
    const ramp = RAMPS[l.mat ?? 'metal'];
    if (l.flat !== undefined) { out[y][x] = ramp[l.flat]; continue; }
    const up = run(x, y, 0, -1, id), left = run(x, y, -1, 0, id);
    const down = run(x, y, 0, 1, id), right = run(x, y, 1, 0, id);
    const tl = Math.min(up, left), br = Math.min(down, right), thick = tl + br;
    let t = 2;
    if (down === 1 && right === 1) t = 4;
    else if (br === 1) t = 3;
    else if (up === 1 && left === 1) t = 0;
    else if (tl === 1) t = 1;
    else if (br === 2 && thick >= 7) t = 3;
    else if (tl === 2 && thick >= 9) t = 1;
    out[y][x] = ramp[t];
  }
  // contorno 1px
  const filled = (x: number, y: number): boolean => out[y]?.[x] !== undefined && out[y][x] !== '.' && out[y][x] !== '#';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (out[y][x] !== '.') continue;
    if (filled(x, y - 1) || filled(x, y + 1) || filled(x - 1, y) || filled(x + 1, y)) out[y][x] = '#';
  }
  for (const row of out) for (let x = 0; x < N; x++) if (row[x] === '#') row[x] = 'k';
  for (const [x, y, ch] of r.details ?? []) if (out[y]?.[x] !== undefined) out[y][x] = ch;
  return out.map((row) => row.join(''));
}
