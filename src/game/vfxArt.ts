// ─────────────────────────────────────────────────────────────────────────────
// VFX em pixel art 32x32 (PIXEL_ART.md, seção 4.2): cada quadro de cada efeito
// é uma RECEITA de formas (elipse, polígono, cápsula, recortes) com material,
// rasterizada pelo mesmo motor dos itens: rampa de 5 tons por peça (luz em cima
// à esquerda, sombra embaixo à direita), contorno k e retoques w.
// Efeitos de energia (fogo, magia) usam peças aninhadas: borda escura → miolo
// claro → núcleo branco, que dá o brilho "16-bit".
// Projéteis apontam para a ESQUERDA (o inimigo atira da direita no herói).
// ─────────────────────────────────────────────────────────────────────────────

import { rasterize, ellipse, poly, capsule, and, not, or, rect, dots, type Mat, type Recipe, type Layer, type Shape } from '../ui/itemArt';
import { PALETTE } from '../ui/pixelIcons';

type P = [number, number];
const TAU = Math.PI * 2;

/** Polígono estrela: n pontas, raio externo r1 e interno r2, girada `rot`. */
const starPts = (cx: number, cy: number, n: number, r1: number, r2: number, rot = -Math.PI / 2): P[] =>
  Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? r2 : r1, a = rot + (i * Math.PI) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as P;
  });

/** Anel (rosca) elíptico. */
const ring = (cx: number, cy: number, rx: number, ry: number, w: number): Shape =>
  and(ellipse(cx, cy, rx, ry), not(ellipse(cx, cy, Math.max(0.1, rx - w), Math.max(0.1, ry - w))));

/** Gota: ponta em cima, bojo embaixo. */
const drop = (x: number, y: number, s = 1): Shape =>
  or(ellipse(x, y + 3 * s, 3 * s, 3.2 * s), poly([x, y - 3 * s], [x + 2.6 * s, y + 2 * s], [x - 2.6 * s, y + 2 * s]));

/** Material de cada elemento (rampa principal). */
const EL: Record<string, Mat> = {
  fire: 'red', ice: 'blue', poison: 'green', blood: 'red', arcane: 'purple', void: 'purple',
  hit: 'gold', crit: 'gold', storm: 'blue', shield: 'blue', aoe: 'gold', stone: 'leather', rage: 'red', stun: 'gold',
};
const mat = (el: string): Mat => EL[el] ?? 'gold';

/** Núcleo branco liso (sem sombra): brilho de energia. */
const core = (s: Shape): Layer => ({ shape: s, mat: 'bone', flat: 0 });

// ── projéteis ────────────────────────────────────────────────────────────────

/** Esfera de energia com cauda ondulando (ranged comum, veneno, sangue). */
function orb(el: string, f: number): Recipe {
  const m = mat(el), w = f % 2 ? 1 : -1;
  return {
    layers: [
      { shape: poly([9, 10], [20, 12 + w], [30, 15 + w], [30, 17 + w], [20, 20 + w], [9, 22]), mat: m },
      { shape: poly([12, 14], [26, 15.5 + w], [26, 16.5 + w], [12, 18]), mat: m, flat: 1 },
      { shape: ellipse(10, 16, 7.5), mat: m },
      { shape: ellipse(9, 15, 4.5), mat: m, flat: 1 },
      core(ellipse(8.5, 14.5, 2.2)),
    ],
    details: dots('w', f % 2 ? [[22, 9], [27, 23]] : [[24, 22], [19, 8]]),
  };
}

/** Bola de fogo: chama externa vermelha, miolo dourado, núcleo branco; línguas tremulam. */
function fireball(f: number): Recipe {
  const a = [0, 1.5, -1][f % 3];
  return {
    layers: [
      { shape: poly([5, 16], [9, 8], [17, 6 + a], [22, 9], [31, 7 - a], [26, 13], [31, 16 + a], [26, 19], [30, 25 + a],
        [21, 23], [16, 27 - a], [9, 24]), mat: 'red' },
      { shape: poly([6, 16], [10, 11], [18, 10 + a], [25, 13], [21, 16], [26, 20 - a], [17, 22], [10, 21]), mat: 'gold' },
      { shape: ellipse(10.5, 16, 5, 4.6), mat: 'gold', flat: 1 },
      core(ellipse(9.5, 15.5, 2.6, 2.4)),
    ],
    details: dots('y', [[28, 11 + f], [24, 26 - f]]),
  };
}

/** Estilhaço de gelo: cristal comprido facetado + lascas atrás. */
function iceShard(f: number): Recipe {
  const t = f % 2;
  return {
    layers: [
      { shape: poly([24 + t, 9], [29 + t, 11], [26 + t, 13]), mat: 'blue' },
      { shape: poly([23 - t, 21], [28 - t, 23], [25 - t, 24]), mat: 'blue' },
      { shape: poly([2, 16], [9, 11], [26, 12.5], [29, 16], [26, 19.5], [9, 21]), mat: 'blue' },
      { shape: poly([3, 16], [9, 11.5], [26, 13], [28.5, 16]), mat: 'blue', flat: 1 },
      { shape: poly([5, 16], [24, 15.2], [24, 16]), mat: 'metal', flat: 0 },
    ],
    details: dots('w', t ? [[8, 13], [16, 13]] : [[11, 13], [20, 14]]),
  };
}

// ── impacto / golpe ──────────────────────────────────────────────────────────

/** Faísca de impacto: clarão → estrela de 8 pontas → anel de lascas → restos. */
function spark(el: string, f: number): Recipe {
  const m = mat(el);
  if (f === 0) return { layers: [{ shape: poly(...starPts(16, 16, 4, 8, 3)), mat: m }, core(ellipse(16, 16, 2.5))] };
  if (f === 1) {
    return {
      layers: [
        { shape: poly(...starPts(16, 16, 8, 14, 5)), mat: m },
        { shape: poly(...starPts(16, 16, 4, 9, 3.5)), mat: m, flat: 1 },
        core(ellipse(16, 16, 3.2)),
      ],
    };
  }
  const r = f === 2 ? 11 : 13.5, s = f === 2 ? 2.6 : 1.6;
  const shards: Layer[] = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * TAU + 0.2;
    const x = 16 + Math.cos(a) * r, y = 16 + Math.sin(a) * r;
    return { shape: poly([x + Math.cos(a) * s * 1.6, y + Math.sin(a) * s * 1.6], [x - Math.sin(a) * s * 0.7, y + Math.cos(a) * s * 0.7],
      [x - Math.cos(a) * s, y - Math.sin(a) * s], [x + Math.sin(a) * s * 0.7, y - Math.cos(a) * s * 0.7]), mat: m };
  });
  return { layers: f === 2 ? [{ shape: ring(16, 16, 8, 8, 1.5), mat: m, flat: 1 }, ...shards] : shards };
}

/** Rastro do corte: meia-lua de aço que nasce, brilha e afina. */
function slash(f: number): Recipe {
  const th = [5, 6.5, 3][f];
  return {
    layers: [
      { shape: and(ellipse(9, 16, 19, 15), not(ellipse(9 - th, 16, 19, 15))), mat: 'metal' },
      { shape: and(ellipse(9, 16, 19, 15), not(ellipse(10.5 - th * 0.4, 16, 19, 15))), mat: 'metal', flat: 0 },
    ],
    details: dots('w', f === 1 ? [[27, 15], [27, 16], [26, 10], [26, 22]] : []),
  };
}

// ── status (auras presas no corpo) ───────────────────────────────────────────

/** Chama (queimadura / fúria): 3 línguas, miolo dourado, núcleo branco. */
function flame(_el: string, f: number): Recipe {
  const a = [0, 2, -1.5][f % 3], b = [1.5, -1, 0][f % 3];
  return {
    layers: [
      { shape: poly([6, 26], [5, 17], [9, 11 + b], [10, 17], [13, 6 + a], [16, 1 + a], [19, 7], [21, 14], [24, 9 - b],
        [27, 17], [26, 26], [16, 30]), mat: 'red' },
      { shape: poly([9, 26], [9, 19], [13, 13 + a], [16, 7 + a], [19, 13], [23, 18 - b], [23, 26], [16, 28]), mat: 'gold' },
      core(ellipse(16, 24, 4, 3.6)),
    ],
    details: dots('y', [[8 + f, 4 - (f % 2)], [24 - f, 3 + (f % 2)]]),
  };
}

/** Veneno: bolhas subindo; a de cima estoura em anel. */
function bubbles(el: string, f: number): Recipe {
  const m = mat(el), up = f * 5;
  const b = (x: number, y: number, r: number): Layer => ({ shape: ellipse(x, y, r), mat: m });
  return {
    layers: [
      b(9, 25 - up, 4.5), b(21, 20 - up, 5.5), b(15, 29 - up * 0.6, 2.5),
      f === 2 ? { shape: ring(14, 6, 5, 4, 1.3), mat: m, flat: 1 } : b(13, 10 - up * 0.5, 3),
    ],
    details: dots('w', [[7, 23 - up], [19, 17 - up], [14, 28 - Math.round(up * 0.6)]]),
  };
}

/** Sangramento: duas gotas escorrendo e respingo no fim. */
function bleed(f: number): Recipe {
  const fall = f * 6;
  const splash: Layer[] = f === 2 ? [{ shape: ellipse(9, 29, 6, 2), mat: 'red' }, { shape: ellipse(24, 29, 3, 1.5), mat: 'red' }] : [];
  return {
    layers: [{ shape: drop(10, 6 + fall, 1.3), mat: 'red' }, { shape: drop(22, 2 + fall * 0.8, 1), mat: 'red' }, ...splash],
    details: dots('w', [[8, 8 + fall], [21, 4 + Math.round(fall * 0.8)]]),
  };
}

/** Floco de gelo de 6 braços com ramos, girando + cristalzinho. */
function snowflake(f: number): Recipe {
  const rot = f * 0.35, cx = 13, cy = 15;
  const arms: Layer[] = [];
  for (let i = 0; i < 6; i++) {
    const a = rot + (i / 6) * TAU;
    const tip: P = [cx + Math.cos(a) * 11, cy + Math.sin(a) * 11];
    const mid: P = [cx + Math.cos(a) * 6.5, cy + Math.sin(a) * 6.5];
    arms.push({ shape: or(
      capsule([cx, cy], tip, 1.3),
      capsule(mid, [mid[0] + Math.cos(a + 0.9) * 3.5, mid[1] + Math.sin(a + 0.9) * 3.5], 1),
      capsule(mid, [mid[0] + Math.cos(a - 0.9) * 3.5, mid[1] + Math.sin(a - 0.9) * 3.5], 1),
    ), mat: 'blue' });
  }
  return {
    layers: [...arms, core(ellipse(cx, cy, 2.5)), { shape: poly(...starPts(27, 6 + f * 2, 4, 3.5, 1.2)), mat: 'blue', flat: 1 }],
  };
}

/** Atordoado: 3 estrelas douradas orbitando (as de trás menores). */
function stunStars(f: number): Recipe {
  const stars = [0, 1, 2].map((i) => {
    const a = (f / 6 + i / 3) * TAU;
    return { x: 16 + Math.cos(a) * 11, y: 16 + Math.sin(a) * 4.5, back: Math.sin(a) < 0 };
  }).sort((p, q) => p.y - q.y);
  return {
    layers: [
      { shape: ring(16, 16, 12.5, 5.5, 1), mat: 'gold', flat: 3 },
      ...stars.map((s): Layer => ({ shape: poly(...starPts(s.x, s.y, 5, s.back ? 4.5 : 6.5, s.back ? 2 : 2.8)), mat: 'gold' })),
    ],
    details: stars.filter((s) => !s.back).map((s) => [Math.round(s.x) - 1, Math.round(s.y) - 1, 'w'] as [number, number, string]),
  };
}

/** Escudo mágico: brasão com aro dourado e emblema, com reflexo que corre. */
function shield(f: number): Recipe {
  const inner = poly([7, 7], [25, 7], [25, 15], [16, 26], [7, 15]);
  return {
    layers: [
      { shape: poly([4, 4], [28, 4], [28, 15], [16, 30], [4, 15]), mat: 'gold' },
      { shape: inner, mat: 'blue' },
      { shape: poly(...starPts(16, 14, 4, 6, 2.2)), mat: 'metal' },
      { shape: and(inner, capsule([8 + f * 8, 6], [2 + f * 8, 20], 1.2)), mat: 'blue', flat: 0 },
    ],
    details: dots('w', [[5, 5], [6, 5]]),
  };
}

// ── especiais / explosões ────────────────────────────────────────────────────

/** Borda irregular (determinística) para explosões, pedras e nuvens. */
const blob = (cx: number, cy: number, r: number, seed: number, amp = 0.18): Shape => (px, py) => {
  const x = px + 0.5 - cx, y = py + 0.5 - cy, a = Math.atan2(y, x);
  const rr = r * (1 + amp * Math.sin(a * 5 + seed) + amp * 0.6 * Math.sin(a * 9 + seed * 2));
  return x * x + y * y <= rr * rr;
};

/** Explosão: clarão → bola de fogo → anel de fogo → fumaça. 6 quadros. */
function blast(f: number): Recipe {
  switch (f) {
    case 0: return { layers: [{ shape: blob(16, 16, 6, 1), mat: 'gold' }, core(ellipse(16, 16, 3.5))] };
    case 1: return { layers: [{ shape: blob(16, 16, 10, 2), mat: 'red' }, { shape: blob(16, 16, 7, 3), mat: 'gold' }, core(blob(15, 15, 4, 4))] };
    case 2: return { layers: [{ shape: blob(16, 16, 14, 3), mat: 'red' }, { shape: blob(16, 16, 10, 5), mat: 'gold' }, { shape: blob(15, 15, 6, 6), mat: 'gold', flat: 1 }, core(ellipse(14, 14, 2.5))] };
    case 3: return { layers: [{ shape: and(blob(16, 16, 15, 4), not(blob(16, 16, 7, 7))), mat: 'red' }, { shape: and(blob(16, 16, 11, 5), not(blob(16, 16, 7.5, 8))), mat: 'gold' }] };
    case 4: return { layers: [{ shape: and(blob(16, 15, 15, 6, 0.25), not(blob(16, 15, 10, 9))), mat: 'metal' }, { shape: and(blob(16, 16, 12, 7), not(blob(16, 16, 10, 2))), mat: 'red', flat: 3 }] };
    default: return { layers: [{ shape: and(blob(16, 14, 15, 8, 0.3), not(blob(16, 14, 12, 3, 0.3))), mat: 'dark' }] };
  }
}

/** Onda de choque: anel achatado no chão abrindo, com poeira. 4 quadros. */
function wave(el: string, f: number): Recipe {
  const m = mat(el), rx = 6 + f * 3.3, ry = rx * 0.32, w = f === 3 ? 1.2 : 2.4;
  const dust: Layer[] = f > 0 ? [{ shape: or(ellipse(16 - rx, 18, 2), ellipse(16 + rx, 17, 1.6)), mat: 'leather' }] : [];
  return {
    layers: [{ shape: ring(16, 20, rx, ry, w), mat: m }, { shape: and(ring(16, 20, rx, ry, w), rect(0, 0, 32, 20)), mat: m, flat: 1 }, ...dust],
  };
}

/** Escombros: 3 pedras saltam em parábola + poeira. 4 quadros. */
function rubble(f: number): Recipe {
  const t = f / 3;
  const rock = (x0: number, vx: number, h: number, r: number, seed: number): Layer =>
    ({ shape: blob(x0 + vx * t, 26 - h * 4 * t * (1 - t), r, seed, 0.25), mat: 'leather' });
  return {
    layers: [
      { shape: ellipse(16, 29, 6 + f * 3, 2), mat: 'leather', flat: 3 },
      rock(13, -10, 16, 3.5, 1), rock(16, 1, 22, 4.5, 2), rock(19, 10, 14, 3, 3),
    ],
  };
}

/** Círculo de invocação: dois anéis achatados, estrela e runas girando. 3 quadros. */
function rune(el: string, f: number): Recipe {
  const m = mat(el);
  const glyphs: Layer[] = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6 + f / 18) * TAU, x = 16 + Math.cos(a) * 11.5, y = 18 + Math.sin(a) * 4.2;
    return { shape: rect(Math.round(x) - 1, Math.round(y) - 1, 2, 2), mat: m, flat: 0 };
  });
  return {
    layers: [
      { shape: ring(16, 18, 15, 6, 1.6), mat: m },
      { shape: ring(16, 18, 9, 3.6, 1.2), mat: m, flat: 1 },
      { shape: poly(...starPts(16, 18, 5, 8, 3, -Math.PI / 2 + f * 0.2).map(([x, y]) => [x, 18 + (y - 18) * 0.42] as P)), mat: m, flat: 3 },
      ...glyphs,
    ],
  };
}

/** Nuvem tóxica: bolhas de nuvem e gotas caindo. 2 quadros. */
function cloud(el: string, f: number): Recipe {
  const m = mat(el);
  return {
    layers: [
      { shape: or(blob(9, 14, 6.5, 1), blob(17, 10 + f, 8, 2), blob(24, 14 - f, 6, 3), blob(14, 17, 6, 4), blob(21, 17, 5.5, 5)), mat: m },
      { shape: drop(10, 26 + f * 2, 0.7), mat: m },
      { shape: drop(21, 24 + (1 - f) * 3, 0.7), mat: m },
    ],
    details: dots('w', [[12, 6 + f], [7, 10]]),
  };
}

/** Raio: zigue-zague grosso do topo ao chão, núcleo branco, galho. 2 quadros. */
function bolt(f: number): Recipe {
  const xs = f ? [14, 19, 12, 18, 13, 17] : [17, 12, 19, 13, 18, 15];
  const pts: P[] = xs.map((x, i) => [x, i * 6.2]);
  const segs = pts.slice(1).map((p, i) => capsule(pts[i], p, 2.2));
  const inner = pts.slice(1).map((p, i) => capsule(pts[i], p, 0.9));
  return {
    layers: [
      { shape: or(...segs, capsule(pts[2], [pts[2][0] + (f ? 8 : -8), pts[2][1] + 6], 1.2)), mat: 'blue' },
      core(or(...inner)),
    ],
  };
}

// ── catálogo ─────────────────────────────────────────────────────────────────

/** arte → [nº de quadros, gerador(elemento, quadro)] */
const GEN: Record<string, [number, (el: string, f: number) => Recipe]> = {
  orb: [2, orb], fire: [3, (_e, f) => fireball(f)], ice: [2, (_e, f) => iceShard(f)],
  spark: [4, spark], slash: [3, (_e, f) => slash(f)],
  burn: [3, flame], poison: [3, bubbles], bleed: [3, (_e, f) => bleed(f)], chill: [3, (_e, f) => snowflake(f)],
  stun: [6, (_e, f) => stunStars(f)], shield: [2, (_e, f) => shield(f)],
  blast: [6, (_e, f) => blast(f)], wave: [4, wave], rubble: [4, (_e, f) => rubble(f)],
  rune: [3, rune], cloud: [2, cloud], bolt: [2, (_e, f) => bolt(f)],
};

/** Todas as artes (para testes e galerias). */
export const VFX_ARTS = Object.keys(GEN);

const cache = new Map<string, string[][]>();
/** Quadros 32x32 (texto) de uma arte num elemento. */
export function vfxFrames(art: string, element: string): string[][] {
  const key = `${art}.${element}`;
  let frames = cache.get(key);
  if (!frames) {
    const [n, gen] = GEN[art];
    frames = Array.from({ length: n }, (_, f) => rasterize(gen(element, f)));
    cache.set(key, frames);
  }
  return frames;
}

/** Qual desenho de projétil cada tipo de golpe ranged usa. */
export function projectileArt(attack: string): { art: string; element: string } {
  if (attack === 'burn') return { art: 'fire', element: 'fire' };
  if (attack === 'chill') return { art: 'ice', element: 'ice' };
  if (attack === 'poison') return { art: 'orb', element: 'poison' };
  if (attack === 'bleed') return { art: 'orb', element: 'blood' };
  return { art: 'orb', element: 'arcane' };
}

/** Desenha os quadros lado a lado (1 char = 1 px) com a paleta do jogo. */
export function vfxSheetCanvas(art: string, element: string): HTMLCanvasElement {
  const frames = vfxFrames(art, element);
  const cv = document.createElement('canvas');
  cv.width = 32 * frames.length;
  cv.height = 32;
  const ctx = cv.getContext('2d')!;
  frames.forEach((rows, f) => rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue;
      ctx.fillStyle = PALETTE[row[x]] ?? '#ff00ff';
      ctx.fillRect(f * 32 + x, y, 1, 1);
    }
  }));
  return cv;
}
