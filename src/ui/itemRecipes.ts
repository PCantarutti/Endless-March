// ─────────────────────────────────────────────────────────────────────────────
// Receitas dos ícones de item 32x32 (ver itemArt.ts e PIXEL_ART.md).
// Coordenadas em pixels (0–31), luz vindo de cima/esquerda.
// Ordem das camadas = profundidade: a última fica por cima.
// ─────────────────────────────────────────────────────────────────────────────

import {
  rect, ellipse, poly, capsule, and, or, not, dots, rasterize, type Recipe, type Layer, type Mat,
} from './itemArt';

type P = [number, number];

/** Corrente de amuleto: dois fios dos cantos até o pino central. */
const chain = (cx: number, cy: number): Layer[] => [
  { shape: capsule([3, 1], [cx - 2, cy], 0.75), mat: 'metal' },
  { shape: capsule([28, 1], [cx + 2, cy], 0.75), mat: 'metal' },
];

const RECIPES: Record<string, Recipe> = {
  i_sword: {
    layers: [
      { shape: poly([9, 19], [23, 5], [29.8, 2.2], [27, 9], [13, 23]), mat: 'metal' },
      { shape: capsule([11.5, 20.5], [24.5, 7.5], 0.6), mat: 'metal', flat: 3 }, // sulco
      { shape: capsule([9, 23], [5, 27], 1.4), mat: 'leather' },
      { shape: capsule([6, 17], [15, 26], 1.7), mat: 'gold' },
      { shape: ellipse(10.5, 21.5, 1.6), mat: 'red' },
      { shape: ellipse(4, 28.2, 2.3), mat: 'gold' },
    ],
    details: [
      ...dots('w', [[22, 6], [21, 7], [20, 8], [19, 9], [27, 4]]),
      ...dots('B', [[7, 25], [8, 24]]),
      [10, 20, 'w'],
    ],
  },

  i_axe: {
    layers: [
      { shape: capsule([18, 3], [18, 29], 1.6), mat: 'leather' },
      // lâmina em crescente: pontas em cima/embaixo + gume convexo (uma peça só)
      { shape: or(
        poly([18, 6], [13, 4], [8, 1.5], [3, 2], [1.5, 7], [1.5, 16], [3, 21.5], [8, 22], [13, 19], [18, 15]),
        and(ellipse(-3, 11.5, 9.5, 11), rect(1, 0, 31, 32)),
      ), mat: 'metal' },
      { shape: poly([19, 7], [27, 10], [19, 13.5]), mat: 'metal' },
      { shape: rect(15, 4, 7, 2), mat: 'gold' },
      { shape: rect(15, 15, 7, 2), mat: 'gold' },
      { shape: rect(16, 21, 4, 6), mat: 'red' },
      { shape: ellipse(18, 2.5, 2, 1.6), mat: 'metal' },
      { shape: ellipse(18, 29.5, 2.2, 1.6), mat: 'gold' },
    ],
    details: [
      ...dots('w', [[2, 8], [2, 9], [2, 10], [2, 11], [2, 12], [2, 13], [3, 6], [3, 15]]),
      ...dots('g', [[11, 9], [12, 10], [12, 13], [11, 14]]),
      ...dots('R', [[16, 23], [17, 23], [18, 23], [19, 23], [16, 25], [17, 25], [18, 25], [19, 25]]),
    ],
  },

  i_dagger: {
    layers: [
      { shape: poly([16, 1.5], [19.5, 6], [19.5, 18], [12.5, 18], [12.5, 6]), mat: 'metal' },
      { shape: rect(15.5, 6, 1, 11), mat: 'metal', flat: 3 },
      { shape: capsule([8, 19.5], [24, 19.5], 1.7), mat: 'gold' },
      { shape: ellipse(6.5, 19.5, 2.2), mat: 'gold' },
      { shape: ellipse(25.5, 19.5, 2.2), mat: 'gold' },
      { shape: rect(14, 21, 4, 6), mat: 'leather' },
      { shape: ellipse(16, 28.5, 2.8, 2.3), mat: 'gold' },
      { shape: ellipse(16, 28.5, 1.2), mat: 'red' },
    ],
    details: [
      ...dots('w', [[14, 6], [14, 7], [14, 8], [14, 9], [14, 10], [14, 11], [15, 3]]),
      ...dots('B', [[14, 22], [15, 23], [16, 22], [17, 23], [14, 24], [15, 25], [16, 24], [17, 25]]),
    ],
  },

  i_hood: {
    layers: [
      { shape: poly([16, 1], [22, 4.5], [27, 11], [28.5, 19], [27, 26], [21, 30], [11, 30], [5, 26], [3.5, 19], [5, 11], [10, 4.5]), mat: 'leather' },
      { shape: ellipse(16, 18.5, 7.5, 8.5), mat: 'dark' },
      { shape: and(rect(0, 26, 32, 6), poly([5, 26], [27, 26], [21, 30.5], [11, 30.5])), mat: 'red' },
    ],
    details: [
      ...dots('B', [[16, 2], [16, 3], [16, 4], [16, 5], [16, 6], [16, 7], [16, 8]]),
      ...dots('r', [[12, 18], [13, 18], [19, 18], [20, 18]]),
      ...dots('i', [[12, 17], [19, 17]]),
      ...dots('y', [[16, 27], [16, 28]]),
    ],
  },

  i_helm: {
    layers: [
      { shape: and(ellipse(16, 16, 12.5, 14), rect(0, 0, 32, 28)), mat: 'metal' },
      { shape: and(ellipse(16, 16, 12.5, 14), rect(0, 12, 32, 2)), mat: 'gold' },
      { shape: capsule([16, 2.5], [16, 11.5], 1.2), mat: 'gold' },
      { shape: rect(7, 15, 18, 2), mat: 'dark', flat: 4 },
      { shape: poly([12, 18], [20, 18], [19, 28], [13, 28]), erase: true },
      { shape: capsule([16, 15], [16, 26], 0.9), mat: 'metal' },
    ],
    details: [
      ...dots('w', [[8, 6], [7, 7], [6, 8], [9, 5]]),
      ...dots('k', [[8, 20], [8, 22], [10, 21], [23, 20], [23, 22], [21, 21]]),
      ...dots('w', [[6, 13], [10, 13], [21, 13], [25, 13]]),
    ],
  },

  i_crown: {
    layers: [
      { shape: poly([3.5, 18], [6, 6.5], [11, 18]), mat: 'gold' },
      { shape: poly([21, 18], [26, 6.5], [28.5, 18]), mat: 'gold' },
      { shape: poly([10, 18], [16, 3.5], [22, 18]), mat: 'gold' },
      { shape: rect(4, 17, 24, 9), mat: 'gold' },
      { shape: rect(4, 24, 24, 2), mat: 'gold', flat: 3 },
      { shape: ellipse(6, 6, 1.8), mat: 'bone' },
      { shape: ellipse(26, 6, 1.8), mat: 'bone' },
      { shape: ellipse(16, 3, 2), mat: 'bone' },
      { shape: ellipse(9.5, 21, 2.2), mat: 'red' },
      { shape: ellipse(16, 21, 2.8), mat: 'blue' },
      { shape: ellipse(22.5, 21, 2.2), mat: 'green' },
    ],
    details: [
      ...dots('O', [[6, 19], [13, 19], [19, 19], [26, 19], [6, 23], [26, 23]]),
      ...dots('2', [[5, 18], [5, 19], [5, 20]]),
    ],
  },

  i_vest: {
    layers: [
      { shape: poly([9, 3], [13, 3], [16, 8], [19, 3], [23, 3], [27.5, 7], [28.5, 14], [26, 16], [26, 29], [6, 29], [6, 16], [3.5, 14], [4.5, 7]), mat: 'leather' },
      { shape: ellipse(7.5, 8, 4, 4.5), mat: 'leather' },
      { shape: ellipse(24.5, 8, 4, 4.5), mat: 'leather' },
      { shape: rect(6, 21, 20, 3), mat: 'dark' },
      { shape: rect(14, 20, 4, 5), mat: 'gold' },
      { shape: rect(15, 21, 2, 3), erase: true },
    ],
    details: [
      ...dots('y', [[15, 10], [17, 11], [15, 12], [17, 13], [15, 14], [17, 15], [15, 16], [17, 17], [15, 18]]),
      ...dots('B', [[16, 9], [16, 10], [16, 11], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16], [16, 17], [16, 18], [16, 19]]),
      ...dots('B', [[8, 26], [10, 27], [12, 26], [20, 26], [22, 27], [24, 26]]),
      ...dots('w', [[6, 7], [23, 7]]),
    ],
  },

  i_shield: {
    layers: [
      { shape: poly([3.5, 2.5], [28.5, 2.5], [28.5, 14], [24.5, 23], [16, 30.5], [7.5, 23], [3.5, 14]), mat: 'metal' },
      { shape: poly([6.5, 5.5], [25.5, 5.5], [25.5, 14], [22, 21.5], [16, 27], [10, 21.5], [6.5, 14]), mat: 'blue' },
      { shape: and(rect(14, 5.5, 4, 22), poly([6.5, 5.5], [25.5, 5.5], [25.5, 14], [22, 21.5], [16, 27], [10, 21.5], [6.5, 14])), mat: 'gold' },
      { shape: and(rect(6, 11, 20, 4), poly([6.5, 5.5], [25.5, 5.5], [25.5, 14], [22, 21.5], [16, 27], [10, 21.5], [6.5, 14])), mat: 'gold' },
      { shape: ellipse(16, 13, 2.6), mat: 'metal' },
    ],
    details: [
      ...dots('w', [[5, 4], [7, 4], [5, 6], [4, 4]]),
      ...dots('d', [[5, 9], [5, 17], [27, 9], [27, 17], [10, 3], [22, 3]]),
      ...dots('c', [[8, 7], [9, 7], [8, 8]]),
    ],
  },

  i_robe: {
    layers: [
      { shape: poly([10, 3], [22, 3], [29.5, 10], [26.5, 14.5], [23, 11], [23.5, 29.5], [8.5, 29.5], [9, 11], [5.5, 14.5], [2.5, 10]), mat: 'green' },
      { shape: poly([13, 2.5], [19, 2.5], [16, 8.5]), erase: true },
      { shape: and(rect(0, 15, 32, 3), rect(9, 0, 14, 32)), mat: 'gold' },
      { shape: and(rect(0, 27, 32, 3), poly([8.5, 26], [23.5, 26], [23.5, 29.5], [8.5, 29.5])), mat: 'gold' },
      { shape: poly([2.5, 10], [5.5, 14.5], [7, 12.5], [4, 9]), mat: 'gold' },
      { shape: poly([29.5, 10], [26.5, 14.5], [25, 12.5], [28, 9]), mat: 'gold' },
      { shape: ellipse(16, 16.5, 1.6), mat: 'red' },
    ],
    details: [
      ...dots('h', [[12, 20], [14, 22], [12, 24], [20, 20], [18, 22], [20, 24]]),
      ...dots('H', [[16, 9], [16, 10], [16, 11], [16, 12], [16, 13], [16, 14]]),
    ],
  },

  i_gloves: {
    layers: [
      { shape: capsule([9.5, 11], [9.5, 4], 1.9), mat: 'leather' },
      { shape: capsule([13.5, 10], [13.5, 2.5], 1.9), mat: 'leather' },
      { shape: capsule([17.5, 10], [17.5, 3], 1.9), mat: 'leather' },
      { shape: capsule([21.5, 11], [21.5, 5], 1.9), mat: 'leather' },
      { shape: poly([7.5, 9], [23.5, 9], [24, 19], [8, 19]), mat: 'leather' },
      { shape: capsule([23.5, 16], [28, 11], 2.1), mat: 'leather' },
      { shape: poly([7, 19], [25, 19], [27, 29], [5, 29]), mat: 'leather' },
      { shape: and(poly([7, 19], [25, 19], [27, 29], [5, 29]), rect(0, 25, 32, 2)), mat: 'gold' },
    ],
    details: [
      ...dots('B', [[8, 12], [11, 12], [12, 12], [15, 12], [16, 12], [19, 12], [20, 12], [23, 12]]),
      ...dots('n', [[9, 3], [13, 2], [17, 2], [21, 4]]),
      ...dots('B', [[10, 22], [13, 22], [16, 22], [19, 22], [22, 22]]),
    ],
  },

  i_boots: {
    layers: [
      { shape: poly([9, 4], [19, 4], [19, 19], [9, 19]), mat: 'leather' },
      { shape: poly([9, 18], [19, 18], [21.5, 20.5], [27.5, 22], [29.5, 26], [29.5, 28], [9, 28]), mat: 'leather' },
      { shape: rect(8, 2.5, 12, 4), mat: 'leather' },
      { shape: rect(9, 12, 10, 2), mat: 'dark' },
      { shape: rect(15, 11, 3, 4), mat: 'gold' },
      { shape: rect(9, 27, 21, 3), mat: 'dark' },
      { shape: rect(9, 26, 6, 4), mat: 'dark' },
    ],
    details: [
      ...dots('B', [[11, 8], [13, 9], [15, 8], [17, 9], [11, 16], [14, 16], [17, 16]]),
      ...dots('n', [[9, 3], [10, 3], [20, 21], [21, 21]]),
      ...dots('w', [[15, 11]]),
    ],
  },

  i_ring: {
    layers: [
      { shape: and(ellipse(16, 20.5, 10.5, 8.5), not(ellipse(16, 20.5, 6.5, 4.8))), mat: 'gold' },
      { shape: ellipse(16, 11, 5.5, 4.5), mat: 'gold' },
      { shape: ellipse(16, 10.5, 4, 3.6), mat: 'gem' },
    ],
    details: [
      ...dots('w', [[14, 8], [14, 9], [15, 8], [8, 15], [7, 17]]),
      ...dots('O', [[12, 13], [20, 13]]),
    ],
  },

  i_fang: {
    layers: [
      ...chain(16, 12),
      { shape: rect(12.5, 11, 7, 3.5), mat: 'gold' },
      { shape: poly([12, 14], [20, 14], [19.5, 19], [17.5, 26], [16, 30], [14.5, 26], [12.5, 19]), mat: 'bone' },
    ],
    details: [
      ...dots('A', [[15, 17], [15, 18], [16, 19], [16, 20], [15, 21]]),
      ...dots('O', [[14, 12], [16, 12], [18, 12]]),
    ],
  },

  i_eye: {
    layers: [
      ...chain(16, 10),
      { shape: ellipse(16, 19, 11, 9), mat: 'gold' },
      { shape: ellipse(16, 19, 9, 7), mat: 'blue' },
      { shape: ellipse(16, 19, 6, 4.5), mat: 'bone' },
      { shape: ellipse(16, 19, 3.6, 3), mat: 'blue' },
      { shape: ellipse(16, 19, 1.8), mat: 'dark', flat: 4 },
    ],
    details: [
      ...dots('w', [[14, 18], [11, 14], [12, 13]]),
      ...dots('O', [[6, 19], [26, 19], [16, 10], [16, 28]]),
    ],
  },

  i_gem: {
    layers: [
      ...chain(16, 9),
      { shape: rect(13, 8, 6, 3.5), mat: 'gold' },
      { shape: poly([16, 10.5], [23.5, 15], [22.5, 22], [16, 30], [9.5, 22], [8.5, 15]), mat: 'purple' },
      { shape: poly([16, 13], [20.5, 16], [16, 20], [11.5, 16]), mat: 'purple' },
    ],
    details: [
      ...dots('w', [[13, 15], [14, 14], [12, 16]]),
      ...dots('P', [[16, 21], [16, 22], [16, 23], [16, 24], [16, 25], [16, 26]]),
      ...dots('v', [[10, 18], [11, 20]]),
    ],
  },
};


// ── geradores paramétricos: um formato → várias aparências ──────────────────

/** Eixo diagonal das armas (cabo embaixo/esquerda → ponta em cima/direita). */
const DIR: P = [Math.SQRT1_2, -Math.SQRT1_2];
const NRM: P = [Math.SQRT1_2, Math.SQRT1_2];
const along = (b: P, t: number, off = 0): P => [b[0] + DIR[0] * t + NRM[0] * off, b[1] + DIR[1] * t + NRM[1] * off];
const pt = (p: P): P => [Math.round(p[0] - 0.5), Math.round(p[1] - 0.5)];

export interface SwordOpts {
  len: number; w: number; tip: number; curve?: number; guardW: number; fuller?: boolean;
  blade: Mat; guard: Mat; grip: Mat; pommel: Mat; gem?: Mat;
}
export function sword(o: SwordOpts): Recipe {
  const B: P = [11, 21];
  const c = o.curve ?? 0;
  const layers: Layer[] = [
    { shape: poly(along(B, 0, -o.w), along(B, o.len - o.tip, -o.w + c), along(B, o.len, c * 1.5),
      along(B, o.len - o.tip, o.w + c), along(B, o.len * 0.5, o.w + c * 1.2), along(B, 0, o.w)), mat: o.blade },
  ];
  if (o.fuller) layers.push({ shape: capsule(along(B, 2), along(B, o.len - o.tip - 1, c * 0.6), 0.6), mat: o.blade, flat: 3 });
  layers.push(
    { shape: capsule(along(B, -2), along(B, -6.5), 1.4), mat: o.grip },
    { shape: capsule(along(B, -0.5, -o.guardW), along(B, -0.5, o.guardW), 1.7), mat: o.guard },
    { shape: ellipse(...along(B, -8.5), 2.3), mat: o.pommel },
  );
  if (o.gem) layers.push({ shape: ellipse(...along(B, -0.5), 1.5), mat: o.gem });
  const shine: [number, number, string][] = [];
  for (let t = 3; t < o.len - o.tip; t += 1.4) shine.push([...pt(along(B, t, -o.w + 1.2 + c * (t / o.len))), 'w']);
  return { layers, details: [...shine, [...pt(along(B, -4)), 'j'] as [number, number, string]] };
}

export interface DaggerOpts { len: number; w: number; wavy?: boolean; blade: Mat; guard: Mat; grip: Mat; pommel: Mat; gem?: Mat }
export function dagger(o: DaggerOpts): Recipe {
  const top = 19 - o.len;
  const pts: P[] = [[16, top]];
  const steps = 5;
  for (let i = 1; i <= steps; i++) {
    const y = top + 4 + ((18 - top - 4) * i) / steps;
    pts.push([16 + o.w + (o.wavy && i % 2 ? 1.2 : 0), y]);
  }
  const right = pts.slice(1);
  const left = [...right].reverse().map(([x, y], i): P => [32 - x + (o.wavy && i % 2 ? 0 : 0), y]);
  return {
    layers: [
      { shape: poly([16, top], [16 + o.w, top + 4], ...right, ...left, [16 - o.w, top + 4]), mat: o.blade },
      { shape: rect(15.5, top + 5, 1, 18 - top - 6), mat: o.blade, flat: 3 },
      { shape: capsule([9, 19.5], [23, 19.5], 1.7), mat: o.guard },
      { shape: rect(14, 21, 4, 6), mat: o.grip },
      { shape: ellipse(16, 28.5, 2.8, 2.3), mat: o.pommel },
      ...(o.gem ? [{ shape: ellipse(16, 28.5, 1.2), mat: o.gem } as Layer] : []),
    ],
    details: [...dots('w', [[15, top + 4], [15, top + 6], [15, top + 8], [15, top + 10]]), ...dots('j', [[15, 23], [16, 25]])],
  };
}

/** Elmo base + extras (chifres atrás, pluma atrás). */
export function helm(o: { horns?: Mat; plume?: Mat; band: Mat; ridge: Mat }): Recipe {
  const dome = ellipse(16, 16, 12.5, 14);
  const back: Layer[] = [];
  if (o.plume) back.push({ shape: capsule([17, 7], [26.5, 3.5], 3.2), mat: o.plume }, { shape: capsule([20, 9], [29, 9.5], 2.2), mat: o.plume });
  if (o.horns) back.push(
    { shape: poly([6, 12], [1.5, 2], [5, 3], [9, 9]), mat: o.horns },
    { shape: poly([26, 12], [30.5, 2], [27, 3], [23, 9]), mat: o.horns },
  );
  return {
    layers: [
      ...back,
      { shape: and(dome, rect(0, 0, 32, 28)), mat: 'metal' },
      { shape: and(dome, rect(0, 12, 32, 2)), mat: o.band },
      { shape: capsule([16, 2.5], [16, 11.5], 1.2), mat: o.ridge },
      { shape: rect(7, 15, 18, 2), mat: 'dark', flat: 4 },
      { shape: poly([12, 18], [20, 18], [19, 28], [13, 28]), erase: true },
      { shape: capsule([16, 15], [16, 26], 0.9), mat: 'metal' },
    ],
    details: [...dots('w', [[8, 6], [7, 7], [6, 8], [9, 5]]), ...dots('k', [[8, 20], [8, 22], [10, 21], [23, 20], [23, 22], [21, 21]])],
  };
}

/** Peitoral de placas (cota): corpo + ombreiras + barrado + gema opcional. */
export function plate(o: { body: Mat; trim: Mat; gem?: Mat }): Recipe {
  const torso = poly([9, 5], [23, 5], [26.5, 12], [24.5, 26], [16, 30], [7.5, 26], [5.5, 12]);
  return {
    layers: [
      { shape: and(torso, not(ellipse(16, 4, 4.5, 3.5))), mat: o.body },
      { shape: and(torso, rect(0, 24, 32, 3)), mat: o.trim },
      { shape: capsule([16, 9], [16, 23], 0.9), mat: o.body },
      { shape: ellipse(7, 9, 5, 4.5), mat: o.body },
      { shape: ellipse(25, 9, 5, 4.5), mat: o.body },
      { shape: and(ellipse(7, 9, 5, 4.5), rect(0, 11, 32, 2)), mat: o.trim },
      { shape: and(ellipse(25, 9, 5, 4.5), rect(0, 11, 32, 2)), mat: o.trim },
      ...(o.gem ? [{ shape: ellipse(16, 14, 2.2), mat: o.gem } as Layer] : []),
    ],
    details: [
      ...dots('w', [[4, 7], [5, 6], [10, 9], [9, 11]]),
      ...dots('g', [[11, 18], [12, 18], [13, 18], [19, 18], [20, 18], [21, 18], [11, 21], [12, 21], [20, 21], [21, 21]]),
    ],
  };
}

Object.assign(RECIPES, {
  i_sword_broad: sword({ len: 23, w: 3.4, tip: 4, guardW: 6.5, fuller: true, blade: 'metal', guard: 'metal', grip: 'leather', pommel: 'metal', gem: 'blue' }),
  i_sword_curved: sword({ len: 24, w: 2.2, tip: 5, curve: 2.2, guardW: 5, blade: 'metal', guard: 'gold', grip: 'red', pommel: 'gold' }),
  i_sword_cursed: sword({ len: 25, w: 2.6, tip: 6, guardW: 7, fuller: true, blade: 'purple', guard: 'dark', grip: 'dark', pommel: 'purple', gem: 'red' }),

  i_axe_double: {
    layers: [
      { shape: capsule([16, 3], [16, 29], 1.6), mat: 'leather' },
      { shape: poly([16, 6], [11, 3.5], [6, 1.5], [2.5, 4], [2, 9], [2.5, 14], [6, 16.5], [11, 14.5], [16, 12]), mat: 'metal' },
      { shape: poly([16, 6], [21, 3.5], [26, 1.5], [29.5, 4], [30, 9], [29.5, 14], [26, 16.5], [21, 14.5], [16, 12]), mat: 'metal' },
      { shape: rect(13, 5, 6, 2), mat: 'gold' }, { shape: rect(13, 11, 6, 2), mat: 'gold' },
      { shape: ellipse(16, 8.5, 1.6), mat: 'red' },
      { shape: ellipse(16, 29.5, 2.2, 1.6), mat: 'gold' },
    ],
    details: [...dots('w', [[3, 6], [3, 7], [3, 8], [3, 9], [3, 10], [3, 11], [4, 4]]), ...dots('B', [[15, 20], [16, 21], [15, 22], [16, 23], [15, 24]])],
  },
  i_axe_hatchet: {
    layers: [
      { shape: capsule([18, 5], [13, 29], 1.5), mat: 'leather' },
      { shape: poly([18, 4.5], [10, 3], [4.5, 5], [3.5, 12], [6, 16.5], [10, 15], [18.5, 11.5]), mat: 'metal' },
      { shape: rect(18, 5, 6, 6), mat: 'metal' },
      { shape: capsule([15, 22], [14, 27], 1.7), mat: 'dark' },
    ],
    details: [...dots('w', [[4, 7], [4, 8], [4, 9], [4, 10], [4, 11], [5, 6]]), ...dots('g', [[10, 8], [10, 10]])],
  },

  i_dagger_kris: dagger({ len: 16, w: 2.6, wavy: true, blade: 'metal', guard: 'gold', grip: 'red', pommel: 'gold', gem: 'green' }),
  i_dagger_bone: dagger({ len: 13, w: 3, blade: 'bone', guard: 'leather', grip: 'leather', pommel: 'bone' }),

  i_helm_horned: helm({ horns: 'bone', band: 'leather', ridge: 'metal' }),
  i_helm_plumed: helm({ plume: 'red', band: 'gold', ridge: 'gold' }),

  i_plate: plate({ body: 'metal', trim: 'gold' }),
  i_plate_red: plate({ body: 'metal', trim: 'red', gem: 'blue' }),
  i_plate_royal: plate({ body: 'gold', trim: 'metal', gem: 'red' }),
});


// ── formas realmente diferentes por tipo de item ────────────────────────────

/** Estrela de n pontas (raios alternando r1/r2), para sóis e medalhões. */
const star = (cx: number, cy: number, n: number, r1: number, r2: number): [number, number][] =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (Math.PI * i) / n - Math.PI / 2, r = i % 2 ? r2 : r1;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
  });
const TORSO = poly([9, 5], [23, 5], [26.5, 12], [24.5, 26], [16, 30], [7.5, 26], [5.5, 12]);
const grid = (ch: string, xs: number[], ys: number[]): [number, number, string][] =>
  xs.flatMap((x) => ys.map((y) => [x, y, ch] as [number, number, string]));

Object.assign(RECIPES, {
  // cabeça (couro/pano)
  i_wizard_hat: {
    layers: [
      { shape: ellipse(16, 24, 14.5, 4.5), mat: 'leather' },
      { shape: poly([25, 2], [21, 8], [24, 22.5], [8, 22.5], [12.5, 9], [19.5, 4]), mat: 'leather' },
      { shape: and(poly([25, 2], [21, 8], [24, 22.5], [8, 22.5], [12.5, 9], [19.5, 4]), rect(0, 18, 32, 3)), mat: 'gold' },
    ],
    details: [...dots('y', [[14, 12], [18, 15], [12, 16], [19, 9]]), ...dots('2', [[14, 11]]), ...dots('w', [[22, 4]])],
  },
  i_hunter_cap: {
    layers: [
      { shape: capsule([19, 12], [28.5, 2.5], 1.9), mat: 'red' },
      { shape: and(ellipse(16, 15, 9.5, 8.5), rect(0, 0, 32, 19)), mat: 'leather' },
      { shape: ellipse(16, 20, 14.5, 3.8), mat: 'leather' },
      { shape: and(ellipse(16, 15, 9.5, 8.5), rect(0, 15, 32, 2.5)), mat: 'dark' },
    ],
    details: [...dots('R', [[21, 10], [23, 8], [25, 6], [27, 4]]), ...dots('n', [[10, 9], [11, 8]])],
  },

  // elmo de nasal com cota de malha
  i_helm_nasal: {
    layers: [
      { shape: poly([5, 15], [27, 15], [25.5, 28.5], [6.5, 28.5]), mat: 'metal', flat: 3 },
      { shape: ellipse(16, 21.5, 5.2, 5.8), erase: true },
      { shape: and(ellipse(16, 15, 11, 12.5), rect(0, 0, 32, 17)), mat: 'metal' },
      { shape: and(ellipse(16, 15, 11.5, 12.5), rect(0, 14, 32, 2.5)), mat: 'metal' },
      { shape: capsule([16, 12], [16, 23], 1.1), mat: 'metal' },
    ],
    details: [
      ...grid('d', [7, 9, 11, 21, 23, 25], [18, 20, 22, 24, 26]),
      ...dots('w', [[9, 6], [8, 7], [7, 9], [7, 15], [12, 15], [20, 15], [25, 15]]),
    ],
  },

  // diademas
  i_tiara: {
    layers: [
      { shape: and(ellipse(16, 27, 14, 14), not(ellipse(16, 28, 12, 12.5)), rect(0, 0, 32, 25)), mat: 'gold' },
      { shape: poly([16, 3.5], [19, 14], [13, 14]), mat: 'gold' },
      { shape: poly([8, 9], [10.5, 17], [6, 18]), mat: 'gold' },
      { shape: poly([24, 9], [26, 18], [21.5, 17]), mat: 'gold' },
      { shape: ellipse(16, 13.5, 2.8, 3.4), mat: 'blue' },
      { shape: ellipse(8.3, 15.5, 1.5), mat: 'red' },
      { shape: ellipse(23.7, 15.5, 1.5), mat: 'red' },
    ],
    details: dots('w', [[15, 12], [16, 6]]),
  },
  i_laurel: {
    layers: [
      ...Array.from({ length: 9 }, (_, i): Layer => {
        const a = Math.PI * (0.78 + (i / 8) * 1.44);
        return { shape: ellipse(16 + Math.cos(a) * 11, 16 + Math.sin(a) * 9.5, 3, 2.1), mat: 'green' };
      }),
      // segunda fileira (por dentro, defasada): coroa cheia
      ...Array.from({ length: 8 }, (_, i): Layer => {
        const a = Math.PI * (0.9 + (i / 7) * 1.2);
        return { shape: ellipse(16 + Math.cos(a) * 7.5, 16 + Math.sin(a) * 6.5, 2.4, 1.8), mat: 'green' };
      }),
      { shape: poly([12.5, 22.5], [19.5, 22.5], [22, 29.5], [16, 26], [10, 29.5]), mat: 'red' },
      { shape: ellipse(16, 23, 2.4), mat: 'gold' },
    ],
  },

  // torso
  i_cloak: {
    layers: [
      { shape: poly([10, 3], [22, 3], [27, 10], [30, 29.5], [2, 29.5], [5, 10]), mat: 'red' },
      { shape: poly([13.5, 9], [18.5, 9], [22, 29.5], [10, 29.5]), mat: 'dark' },
      { shape: ellipse(16, 5.5, 8.5, 3.5), mat: 'leather' },
      { shape: ellipse(16, 8.5, 2.2), mat: 'gold' },
    ],
    details: dots('R', [[6, 18], [7, 22], [25, 18], [24, 22], [5, 26], [26, 26]]),
  },
  i_brigandine: {
    layers: [
      { shape: poly([7.5, 6], [24.5, 6], [25.5, 28.5], [6.5, 28.5]), mat: 'leather' },
      { shape: rect(10, 2.5, 12, 4.5), mat: 'leather' },
      { shape: rect(6.5, 22, 19, 3), mat: 'dark' },
      { shape: rect(19, 23, 5, 5), mat: 'leather' },
      { shape: rect(14.5, 21.5, 3, 4), mat: 'gold' },
    ],
    details: grid('y', [10, 13, 19, 22], [9, 12, 15, 18]),
  },
  i_scale: {
    layers: [
      { shape: TORSO, mat: 'metal' },
      { shape: ellipse(16, 4, 4.5, 3.5), erase: true },
      { shape: ellipse(6.5, 9, 4.5, 4), mat: 'metal' },
      { shape: ellipse(25.5, 9, 4.5, 4), mat: 'metal' },
      { shape: and(TORSO, rect(0, 24, 32, 2.5)), mat: 'leather' },
    ],
    details: [
      ...[10, 13, 16, 19, 22].flatMap((y, row) => [8, 12, 16, 20, 24].map((x) => x + (row % 2 ? 2 : 0))
        .flatMap((x) => [[x - 1, y, 'g'], [x, y + 1, 'g'], [x + 1, y, 'g'], [x, y - 1, 'w']] as [number, number, string][])),
    ],
  },
  i_plate_spiked: {
    layers: [
      { shape: poly([3, 7], [1.5, 1.5], [7, 5]), mat: 'metal' },
      { shape: poly([29, 7], [30.5, 1.5], [25, 5]), mat: 'metal' },
      { shape: and(TORSO, not(ellipse(16, 4, 4.5, 3.5))), mat: 'dark' },
      { shape: capsule([16, 9], [16, 24], 1), mat: 'metal' },
      { shape: ellipse(6, 10, 6, 5.5), mat: 'metal' },
      { shape: ellipse(26, 10, 6, 5.5), mat: 'metal' },
      { shape: and(TORSO, rect(0, 24, 32, 3)), mat: 'red' },
      { shape: ellipse(16, 14, 2.4), mat: 'red' },
    ],
    details: dots('w', [[3, 8], [4, 7], [23, 7], [15, 13]]),
  },
  i_robe_long: {
    layers: [
      { shape: poly([11, 3], [21, 3], [26, 8], [30, 13.5], [27, 15.5], [24, 12.5], [28.5, 29.5], [3.5, 29.5], [8, 12.5], [5, 15.5], [2, 13.5], [6, 8]), mat: 'green' },
      { shape: ellipse(16, 4.5, 6.5, 3), mat: 'dark' },
      { shape: rect(15, 8, 2, 22), mat: 'gold' },
      { shape: and(poly([4, 26], [28, 26], [28.5, 29.5], [3.5, 29.5]), rect(0, 27, 32, 3)), mat: 'gold' },
      { shape: ellipse(16, 13, 2), mat: 'red' },
    ],
    details: dots('h', [[9, 18], [7, 22], [23, 18], [25, 22]]),
  },

  // mãos
  i_bracer: {
    layers: [
      { shape: poly([9, 6], [23, 6], [24.5, 26], [7.5, 26]), mat: 'leather' },
      { shape: ellipse(16, 6, 7.5, 2), mat: 'dark' },
      { shape: rect(7, 24, 18.5, 3), mat: 'metal' },
      { shape: and(poly([9, 6], [23, 6], [24.5, 26], [7.5, 26]), rect(0, 11, 32, 2)), mat: 'dark' },
      { shape: and(poly([9, 6], [23, 6], [24.5, 26], [7.5, 26]), rect(0, 18, 32, 2)), mat: 'dark' },
      { shape: rect(19, 10, 3, 4), mat: 'gold' },
      { shape: rect(19, 17, 3, 4), mat: 'gold' },
      { shape: ellipse(13, 15, 2.4), mat: 'gold' },
    ],
    details: dots('n', [[10, 8], [10, 9], [10, 14], [10, 21]]),
  },
  i_claw: {
    layers: [
      { shape: poly([7.5, 11], [11, 11], [8.5, 1.5]), mat: 'metal' },
      { shape: poly([12.5, 10], [16, 10], [15, 1]), mat: 'metal' },
      { shape: poly([17.5, 10], [21, 10], [21.5, 1.5]), mat: 'metal' },
      { shape: poly([7, 10], [24, 10], [24.5, 20], [7.5, 20]), mat: 'metal' },
      { shape: capsule([24, 16], [28.5, 12], 2), mat: 'metal' },
      { shape: poly([7, 20], [25, 20], [27, 29.5], [5, 29.5]), mat: 'dark' },
      { shape: and(poly([7, 20], [25, 20], [27, 29.5], [5, 29.5]), rect(0, 26, 32, 2)), mat: 'gold' },
    ],
    details: [...dots('g', [[9, 13], [13, 13], [17, 13], [21, 13]]), ...dots('w', [[8, 4], [14, 3], [20, 4]])],
  },

  // pés
  i_shoes: {
    layers: [
      { shape: poly([16, 13], [22, 13], [23, 16], [28.5, 18.5], [29.5, 23], [16, 23]), mat: 'leather' },
      { shape: rect(16, 22, 14, 2.5), mat: 'dark' },
      { shape: poly([2.5, 18], [9, 18], [10, 21], [15.5, 23.5], [16, 28], [2.5, 28]), mat: 'leather' },
      { shape: rect(2.5, 27, 14, 2.5), mat: 'dark' },
    ],
    details: [...dots('y', [[5, 20], [7, 20], [6, 21], [19, 15], [21, 15], [20, 16]]), ...dots('n', [[3, 19], [17, 14]])],
  },
  i_greaves: {
    layers: [
      { shape: poly([9.5, 3], [21.5, 3], [20.5, 19.5], [10.5, 19.5]), mat: 'metal' },
      { shape: poly([10, 19], [21, 19], [29.5, 25], [29.5, 28.5], [9.5, 28.5]), mat: 'metal' },
      { shape: ellipse(15.5, 8, 6.5, 5), mat: 'metal' },
      { shape: rect(10, 14, 11, 2), mat: 'leather' },
      { shape: rect(9.5, 27, 20.5, 2), mat: 'dark' },
    ],
    details: [...dots('g', [[15, 21], [15, 22], [19, 23], [19, 24], [23, 24], [23, 25]]), ...dots('w', [[11, 5], [12, 4], [11, 20]])],
  },

  // anéis
  i_ring_signet: {
    layers: [
      { shape: and(ellipse(16, 20, 10, 8.5), not(ellipse(16, 20, 6.5, 5)), rect(0, 12, 32, 20)), mat: 'gold' },
      { shape: rect(9, 6, 14, 9), mat: 'gold' },
      { shape: rect(11, 8, 10, 5), mat: 'gem' },
    ],
    details: [...dots('w', [[12, 9], [13, 9]]), ...dots('y', [[16, 10], [15, 11], [17, 11]])],
  },
  i_ring_twin: {
    layers: [
      { shape: and(ellipse(12.5, 18, 9, 9), not(ellipse(12.5, 18, 5.8, 5.8))), mat: 'gold' },
      { shape: and(ellipse(19.5, 18, 9, 9), not(ellipse(19.5, 18, 5.8, 5.8))), mat: 'metal' },
      { shape: ellipse(12.5, 9.5, 2.2), mat: 'gem' },
      { shape: ellipse(19.5, 9.5, 2.2), mat: 'blue' },
    ],
  },

  // amuletos
  i_skull: {
    layers: [
      ...chain(16, 10),
      { shape: ellipse(16, 17.5, 7.5, 7), mat: 'bone' },
      { shape: rect(12, 21, 8, 6), mat: 'bone' },
      { shape: ellipse(13, 17.5, 1.9, 2.2), mat: 'dark', flat: 4 },
      { shape: ellipse(19, 17.5, 1.9, 2.2), mat: 'dark', flat: 4 },
      { shape: poly([16, 20], [17.2, 22.5], [14.8, 22.5]), mat: 'dark', flat: 4 },
    ],
    details: [...dots('A', [[13, 25], [15, 25], [17, 25], [19, 25]]), ...dots('r', [[13, 17], [19, 17]])],
  },
  i_sun: {
    layers: [
      ...chain(16, 8),
      { shape: poly(...star(16, 19, 12, 10.5, 7)), mat: 'gold' },
      { shape: ellipse(16, 19, 6), mat: 'gold' },
      { shape: ellipse(16, 19, 3), mat: 'red' },
    ],
    details: dots('w', [[13, 15], [14, 14], [15, 18]]),
  },
  i_gem_square: {
    layers: [
      ...chain(16, 8),
      { shape: poly([16, 8.5], [25.5, 18.5], [16, 29.5], [6.5, 18.5]), mat: 'gold' },
      { shape: poly([16, 11.5], [22.5, 18.5], [16, 26.5], [9.5, 18.5]), mat: 'purple' },
      { shape: poly([16, 15], [19.5, 18.5], [16, 22], [12.5, 18.5]), mat: 'purple' },
    ],
    details: dots('w', [[13, 16], [14, 15]]),
  },
});

/** Ícones de item 32x32 prontos (grades de texto), por nome i_*. */
export const ITEM_ICONS: Record<string, string[]> = Object.fromEntries(
  Object.entries(RECIPES).map(([name, r]) => [name, rasterize(r)]),
);
