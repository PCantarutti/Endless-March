// ─────────────────────────────────────────────────────────────────────────────
// Sprites pixel art gerados em código para os placeholders do manifesto.
// Cada inimigo usa um "molde" da sua família (slime, fera, morcego...) tingido
// pela cor do manifesto: m = cor, M = escura, L = clara. Escala inteira,
// pé no chão. Arte real (spritesheet no manifesto) continua tendo prioridade.
// Moldes de inimigo estão desenhados olhando para a ESQUERDA e são espelhados
// aqui, porque a view vira (flipX) quem tem facing -1.
// ─────────────────────────────────────────────────────────────────────────────

const FIXED: Record<string, string> = {
  k: '#1a1220', w: '#f4f4f4', e: '#1a1220', r: '#ff3b3b', s: '#c7cfdd', g: '#7d8597',
  d: '#464c5c', y: '#ffd23f', b: '#8a5a2b', u: '#3c9cff', U: '#1f5fa8', n: '#e8b796',
};


const FAMILIES: Record<string, string[]> = {
  slime: [
    '....kkkk....', '..kkLLmmkk..', '.kLLmmmmmmk.', '.kLmmwkmwkmk',
    'kmmmmmmmmmMk', 'kmmmmmmmmmMk', 'kMmmmmmmmMMk', '.kkkkkkkkkk.',
  ],
  beast: [
    '.kk..kk.........', '.kmkkmk.........', 'kmmmmmmk......kk', 'kmwemmmmkkkkkkmk', 'kmmmmmmmmmmmmmk.',
    'kkkmmmmmmmmmmMk.', '..kmMmmmmmmmMMk.', '..kmkkmMMMkkmk..', '..kmk.kmk.kmk...', '..kk..kk..kk....',
  ],
  flyer: [
    'kk....kk....kk', 'kmk..kmmk..kmk', 'kmmkkmmmmkkmmk', 'kmmmmrmmrmmmmk',
    '.kMmmmmmmmmMk.', '..kMk.kk.kMk..', '...k......k...',
  ],
  spider: [
    '....kkkkk.....', '..kkmmmmmkk...', '.kmmrmrmmmmk..', 'kkkmmmmmmmMkkk',
    'k.kkMmmmMMkk.k', '.k.k.kkkk.k.k.', 'k..k......k..k',
  ],
  worm: [
    '.kkkk...........', 'kmmmmk..........', 'kwemmk..........', 'kmmmmmk...kkkk..',
    '.kMmmmmkkkmmmmk.', '..kMmmmmmmmMMmmk', '...kkMMMMMMkkMMk', '.....kkkkkk..kk.',
  ],
  mushroom: [
    '...kkkkkk...', '.kkmmLmmmkk.', 'kmmLLmmmLmmk', 'kmwmmmmmmwmk', 'kMMmmmmmmMMk', '.kkkkkkkkkk.',
    '...kwwwwk...', '...kwewek...', '...kwwwwk...', '..kwwwwwwk..', '..kkkkkkkk..',
  ],
  shard: [
    '....kk....', '...kLmk...', '..kLLmmk..', '..kLmmmk..', '.kLLmmmMk.', '.kLmmmmMk.', 'kLmmememMk',
    'kLmmmmmmMk', '.kLmmmmMk.', '.kLmmmMMk.', '..kLmmMk..', '..kmmMMk..', '...kmMk...', '....kk....',
  ],
  brute: [
    '....kkkkkk....', '...kmmmmmmk...', '...kmememmk...', '...kmmmmmMk...', '.kkkMmmmmMkkk.',
    'kmmmkmmmmkmmmk', 'kmLmmmmmmmmLmk', 'kmmmmmmmmmmmmk', 'kmmkMmmmmMkmmk', 'kMMkmmmmmmkMMk',
    '.kk.kmmmmk.kk.', '....kMmmMk....', '...kmmkkmmk...', '...kmmk.kmmk..', '..kMMMk.kMMMk.',
    '..kkkkk.kkkkk.',
  ],
  humanoid: [
    '....kkkk....', '...kmmmmk...', '..kmmmmmmk..', '..kLLLLmmk..', '..kLeLeLmk..', '..kLLLLmmk..',
    '...kkkkkk...', '..kMmmmmMk..', '.kMmmmmmmMk.', 'kmkmmmmmmkmk', 'kmkmmyymmkmk', '.kkMmmmmMkk.',
    '..kmmmmmmk..', '..kmmkkmmk..', '..kMMk.kMMk.', '..kkkk.kkkk.',
  ],
};

export function familyOf(id: string): string {
  const rules: [RegExp, string][] = [
    [/slime/, 'slime'], [/wolf/, 'beast'], [/bat/, 'flyer'], [/spider|scorpion/, 'spider'],
    [/cobra|worm/, 'worm'], [/mushroom/, 'mushroom'], [/shard/, 'shard'],
    [/golem|yeti|titan|demon|elemental/, 'brute'],
  ];
  return rules.find(([re]) => re.test(id))?.[1] ?? 'humanoid';
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Desenha o sprite num canvas com escala inteira ≈ altura pedida.
 * Devolve null se não houver molde (cai no retângulo antigo).
 */
export function pixelSpriteCanvas(id: string, color: string, targetH: number): HTMLCanvasElement | null {
  const rows = FAMILIES[familyOf(id)];
  if (!rows) return null;
  const pal: Record<string, string> = { ...FIXED, m: color, M: shade(color, -0.4), L: shade(color, 0.35) };
  const tw = Math.max(...rows.map((r) => r.length));
  // inimigos 2x a caixa do manifesto: as caixas eram pequenas demais perto do herói
  const s = Math.max(1, Math.round((targetH * 2) / rows.length));
  const cv = document.createElement('canvas');
  cv.width = tw * s;
  cv.height = rows.length * s;
  const ctx = cv.getContext('2d')!;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch] ?? '#ff00ff';
      const dx = tw - 1 - x; // moldes olham pra esquerda: espelha
      ctx.fillRect(dx * s, y * s, s, s);
    }
  });
  return cv;
}
