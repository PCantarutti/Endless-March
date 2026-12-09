// Fundo da página durante os eventos-cenário do Roguelike, atrás de tudo, com
// fade de entrada e saída junto com a cena:
//  - 'sky'  (descanso): céu noturno em degradê suave, estrelas cintilando devagar
//  - 'cave' (loja): parede de caverna escura com estalactites, rochas e cristais
//    roxos que pulsam, poeira brilhante subindo devagar
// Desenhado em baixa resolução (PX px CSS por pixel) e ampliado sem suavizar.

export type BackdropKind = 'sky' | 'cave';

const PX = 3;
const FADE = 600; // ms

type Star = { x: number; y: number; ph: number; sp: number; big: boolean; c: number[] };
type Crystal = { x: number; y: number; r: number; ph: number };

let cv: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D;
let kind: BackdropKind = 'sky';
let built = '';
let base: HTMLCanvasElement | null = null; // parte fixa (caverna)
let stars: Star[] = [];
let crystals: Crystal[] = [];
let raf = 0;
let stopAt = 0;
let last = 0;

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

function buildSky(w: number, h: number): void {
  stars = Array.from({ length: Math.round((w * h) / 260) }, () => ({
    x: Math.floor(Math.random() * w), y: Math.floor(Math.random() * h),
    ph: Math.random() * Math.PI * 2, sp: 0.4 + Math.random() * 1.1, big: Math.random() < 0.08,
    c: Math.random() < 0.7 ? [207, 216, 255] : [255, 236, 190],
  }));
}

/** parede de caverna (fixa): degradê, rochas com luz em cima, estalactites/estalagmites e cristais */
function buildCave(w: number, h: number): void {
  base = document.createElement('canvas');
  base.width = w; base.height = h;
  const b = base.getContext('2d')!;
  const g = b.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#08060a');
  g.addColorStop(0.5, '#120d16');
  g.addColorStop(1, '#1a131e');
  b.fillStyle = g;
  b.fillRect(0, 0, w, h);
  // rochas: blocos irregulares (polígonos) com aresta de luz em cima e sombra embaixo
  const n = Math.round((w * h) / 600);
  for (let i = 0; i < n; i++) {
    const x = rnd(0, w), y = rnd(0, h), r = rnd(5, 15), k = 0.45 + (y / h) * 0.55;
    const pts = Array.from({ length: 7 }, (_, j) => {
      const ang = (j / 7) * Math.PI * 2 + rnd(-0.3, 0.3), rr = r * rnd(0.6, 1);
      return [Math.round(x + Math.cos(ang) * rr), Math.round(y + Math.sin(ang) * rr * 0.65)] as const;
    });
    const path = (dx: number, dy: number): void => { b.beginPath(); pts.forEach(([px, py], j) => (j ? b.lineTo(px + dx, py + dy) : b.moveTo(px + dx, py + dy))); b.closePath(); };
    b.fillStyle = `rgba(6,4,8,${0.8 * k})`; path(1, 2); b.fill();      // sombra
    b.fillStyle = `rgba(44,34,52,${0.85 * k})`; path(0, -1); b.fill(); // aresta de luz
    b.fillStyle = `rgba(30,23,36,${0.95 * k})`; path(0, 0); b.fill(); // face
    // rachadura
    if (Math.random() < 0.5) { b.fillStyle = `rgba(8,6,10,${k})`; b.fillRect(Math.round(x - r * 0.3), Math.round(y), Math.round(r * 0.5), 1); }
  }
  // estalactites (de cima) e estalagmites (de baixo)
  const spike = (x: number, y: number, len: number, down: boolean): void => {
    const wd = Math.max(3, len * 0.28);
    b.fillStyle = '#0c090f';
    b.beginPath(); b.moveTo(x - wd, y); b.lineTo(x + wd, y); b.lineTo(x, y + (down ? len : -len)); b.closePath(); b.fill();
    b.fillStyle = '#231a29';
    b.beginPath(); b.moveTo(x - wd, y); b.lineTo(x - wd * 0.3, y); b.lineTo(x, y + (down ? len : -len) * 0.95); b.closePath(); b.fill();
  };
  for (let x = rnd(0, 10); x < w; x += rnd(9, 26)) spike(Math.round(x), 0, rnd(8, 34), true);
  for (let x = rnd(0, 10); x < w; x += rnd(14, 34)) spike(Math.round(x), h, rnd(6, 22), false);
  // cristais roxos (mais nas laterais e embaixo, como na loja)
  crystals = [];
  const cn = Math.round((w * h) / 5200);
  for (let i = 0; i < cn; i++) {
    const side = Math.random() < 0.7;
    const x = side ? (Math.random() < 0.5 ? rnd(0, w * 0.22) : rnd(w * 0.78, w)) : rnd(0, w);
    const y = rnd(h * 0.35, h - 4);
    const r = rnd(3, 7);
    crystals.push({ x, y, r, ph: Math.random() * Math.PI * 2 });
    // lascas
    for (let s = 0; s < 4; s++) {
      const sx = Math.round(x + rnd(-r, r)), len = Math.round(rnd(r * 0.8, r * 2.2)), lean = rnd(-0.4, 0.4);
      b.fillStyle = '#3c1a6e';
      b.beginPath(); b.moveTo(sx - 2, y); b.lineTo(sx + 2, y); b.lineTo(sx + lean * len, y - len); b.closePath(); b.fill();
      b.fillStyle = '#9a5ff0';
      b.fillRect(sx - 1, Math.round(y - len * 0.7), 1, Math.round(len * 0.6));
    }
  }
  // stars = poeira brilhante subindo devagar
  stars = Array.from({ length: Math.round((w * h) / 1400) }, () => ({
    x: rnd(0, w), y: rnd(0, h), ph: Math.random() * Math.PI * 2, sp: rnd(1.5, 4), big: false,
    c: Math.random() < 0.6 ? [201, 156, 255] : [255, 200, 120],
  }));
}

function frame(now: number): void {
  if (stopAt && now > stopAt) { raf = 0; stopAt = 0; return; }
  raf = requestAnimationFrame(frame);
  if (now - last < 50) return; // ~20 quadros/s: movimento lento
  last = now;
  const w = Math.ceil(innerWidth / PX), h = Math.ceil(innerHeight / PX);
  if (built !== `${kind}:${w}x${h}`) {
    cv!.width = w; cv!.height = h;
    if (kind === 'sky') buildSky(w, h); else buildCave(w, h);
    built = `${kind}:${w}x${h}`;
  }
  const t = now / 1000;
  if (kind === 'sky') {
    // degradê suave: noite funda em cima, azul mais claro perto do horizonte
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#070a1f');
    g.addColorStop(0.45, '#121a48');
    g.addColorStop(1, '#25316e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (const s of stars) {
      const a = (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph)) ** 2) * (1 - (s.y / h) * 0.5);
      ctx.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${a})`;
      ctx.fillRect(s.x, s.y, 1, 1);
      if (s.big && a > 0.6) {
        ctx.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${(a - 0.6) * 1.2})`;
        ctx.fillRect(s.x - 1, s.y, 1, 1); ctx.fillRect(s.x + 1, s.y, 1, 1);
        ctx.fillRect(s.x, s.y - 1, 1, 1); ctx.fillRect(s.x, s.y + 1, 1, 1);
      }
    }
    return;
  }
  // caverna: parede fixa + brilho dos cristais pulsando + poeira subindo
  ctx.drawImage(base!, 0, 0);
  for (const c of crystals) {
    const a = 0.1 + 0.08 * Math.sin(t * 1.3 + c.ph);
    const g = ctx.createRadialGradient(c.x, c.y - c.r, 0, c.x, c.y - c.r, c.r * 4);
    g.addColorStop(0, `rgba(154,95,240,${a})`);
    g.addColorStop(1, 'rgba(154,95,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(c.x - c.r * 4, c.y - c.r * 5, c.r * 8, c.r * 8);
  }
  for (const s of stars) {
    const y = (((s.y - t * s.sp) % h) + h) % h;
    const x = s.x + Math.sin(t * 0.6 + s.ph) * 3;
    const a = 0.2 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + s.ph));
    ctx.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${a})`;
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  // vinheta: bordas mais escuras
  const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

/** mostra o fundo do evento (fade-in); trocar de tipo redesenha */
export function showBackdrop(k: BackdropKind): void {
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'rg-sky';
    document.body.prepend(cv);
    ctx = cv.getContext('2d')!;
  }
  if (k !== kind) { kind = k; built = ''; }
  stopAt = 0;
  if (!raf) raf = requestAnimationFrame(frame);
  requestAnimationFrame(() => cv?.classList.add('on'));
}

/** esconde o fundo (fade-out) e para de desenhar depois */
export function hideBackdrop(): void {
  if (!cv) return;
  cv.classList.remove('on');
  stopAt = performance.now() + FADE + 50;
}
