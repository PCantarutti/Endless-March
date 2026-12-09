// ─────────────────────────────────────────────────────────────────────────────
// Fundo animado do menu inicial (canvas 2D, sem Phaser), em ciclo:
//   1. acampamento à noite: herói parado ao lado da fogueira e da barraca,
//      tela escura e iluminada só pelo fogo;
//   2. o herói começa a andar, o acampamento sai pela esquerda e a escuridão
//      clareia aos poucos até sobrar a floresta ou a caverna (alternam a cada
//      marcha; mesmo parallax do jogo). A caverna começa e termina numa parede
//      de rocha em pixel art que esconde a costura entre os dois cenários;
//   3. a escuridão volta, o próximo acampamento entra pela direita, o herói
//      desacelera até a fogueira e para. Recomeça.
// Durante a marcha caem baús (só enfeite: desenhados no canvas, sem clique),
// com física do Matter.js: colidem entre si e com o chão. O título é um
// trampolim: o baú que cai nele é lançado para a borda mais próxima.
// Fogueira, barraca e tronco são grades de texto (1 char = 1 px, PIXEL_ART.md)
// geradas por máscara: contorno k, luz em cima à esquerda, sombra embaixo à direita.
// ─────────────────────────────────────────────────────────────────────────────

import { manifest, HEROES, heroSheetUrl } from '../assets/manifest';
import { BIOMES } from '../data/biomes';
import { sceneryCanvas, LAYERS } from '../game/sceneryArt';
import { GROUND_H } from '../game/AssetLoader';
import { PALETTE } from './pixelIcons';
import { shade } from '../game/pixelSprites';
import Matter from 'matter-js';
import { drawChestBody } from './chestFx';
import type { ChestTier } from '../config/chests';

/** cenário do acampamento e cenários da marcha (alternam a cada ciclo) */
const CAMP_BG = 'biome.forest';
const MARCH_BGS = ['biome.forest', 'biome.cave'];
/** 1 px de arte = S px de "jogo" (mesma escala do cenário e do herói) */
const S = 2;
/** distância entre acampamentos (px de jogo) e tempos do ciclo (s) */
const CAMP_GAP = 3200;
const REST = 6;
const MARCH = 28;
/** px de jogo, a partir do acampamento, em que a noite some / o cenário troca */
const NIGHT_FADE = 520;
/** px de jogo entre o acampamento e a parede da caverna */
const CAVE_IN = 760;
/** herói: frames da spritesheet v2 (70x55) */
const HERO = { file: heroSheetUrl('knight'), ...HEROES.knight, idle: [0, 1, 2, 3], walk: [4, 5, 6, 7] };

// ── arte do acampamento (grades de texto) ───────────────────────────────────

type Grid = string[];

/** Máscara → grade com contorno k de 1px por fora. `paint(x, y)` dá o char do miolo. */
function outlined(w: number, h: number, inside: (x: number, y: number) => boolean, paint: (x: number, y: number) => string): Grid {
  const rows: Grid = [];
  for (let y = -1; y <= h; y++) {
    let row = '';
    for (let x = -1; x <= w; x++) {
      if (inside(x, y)) row += paint(x, y);
      else row += [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => inside(x + dx, y + dy)) ? 'k' : '.';
    }
    rows.push(row);
  }
  return rows;
}

/** barraca de lona vermelha: face esquerda clara, direita sombra, porta escura */
const TENT: Grid = (() => {
  const w = 49, h = 30, mid = 24;
  const inside = (x: number, y: number): boolean => y >= 0 && y < h && Math.abs(x - mid) <= (y + 1) * (mid / h);
  return outlined(w, h, inside, (x, y) => {
    const d = Math.abs(x - mid);
    if (y > 12 && d <= (y - 12) * 0.45) return x === mid ? 'R' : 'k'; // porta
    if (x === mid) return 'R';                                        // costura
    if (x < mid) return d > (y + 1) * (mid / h) - 2 ? 'q' : 'r';      // borda iluminada
    return 'R';
  });
})();

/** tronco deitado (banco): topo claro, base sombra, ponta com anéis */
const LOG: Grid = outlined(22, 5, (x, y) => x >= 0 && x < 22 && y >= 0 && y < 5, (x, y) =>
  x >= 19 ? (y === 2 && x === 20 ? 'B' : 'n') : y === 0 ? 'l' : y === 4 ? 'B' : (x * 7 + y * 3) % 11 === 0 ? 'B' : 'b');

/** pedras da fogueira + lenha cruzada (base fixa) */
const FIRE_BASE: Grid = outlined(20, 4, (x, y) => y >= 0 && y < 4 && x >= 0 && x < 20 && !(y === 0 && (x % 5 === 4)),
  (x, y) => (y >= 2 ? (x % 5 === 0 ? 's' : x % 5 === 4 ? 'd' : 'g') : (x + y) % 4 === 0 ? 'B' : 'b'));

/** chama: 4 quadros; altura por coluna oscila, cor por profundidade (r → o → y → w) */
const FLAMES: Grid[] = [0, 1, 2, 3].map((f) => {
  const w = 14, h = 20;
  const top = (x: number): number => {
    const c = (x - 6.5) / 7;
    const hh = (1 - c * c) * h * (0.7 + 0.3 * Math.sin(f * 1.6 + x * 1.9));
    return h - Math.round(hh);
  };
  const inside = (x: number, y: number): boolean => x >= 0 && x < w && y >= 0 && y < h && y >= top(x);
  const depth = (x: number, y: number): number => {
    let d = 0;
    while (d < 4 && [[-1, 0], [1, 0], [0, -1]].every(([dx, dy]) => inside(x + dx * (d + 1), y + dy * (d + 1)))) d++;
    return d;
  };
  return outlined(w, h, inside, (x, y) => 'roy'[depth(x, y)] ?? 'w');
});

// ── render ───────────────────────────────────────────────────────────────────

/** largura da parede da caverna (px de arte) e coluna do miolo, onde fica a costura */
const WALL_W = 76;
const WALL_CORE = 18;

/** Parede de rocha da boca da caverna, altura inteira da tela (`h` px de arte):
 *  lado de dentro reto e irregular; lado de fora (floresta) desce em encosta.
 *  `flip`: encosta à direita (saída da caverna). Luz à esquerda, sombra à
 *  direita, rachaduras e cristais. Cores m/M/L = rocha da caverna. */
function caveWall(h: number, flip: boolean): Grid {
  const w = WALL_W;
  const noise = (y: number, seed: number): number => {
    const v = Math.sin(Math.floor(y / 5) * 12.9898 + seed * 78.233) * 43758.5453;
    return Math.floor((v - Math.floor(v)) * 5);
  };
  // encosta: começa a 45% da altura e abre até ~44px na base, em degraus de 3 linhas
  const slope = (y: number): number => {
    const t = Math.max(0, (Math.floor(y / 3) * 3) / h - 0.45) / 0.55;
    return Math.round(t * t * 44);
  };
  const coreL = (y: number): number => 6 + noise(y, 1);
  const coreR = (y: number): number => 30 - noise(y, 2);
  // miolo no lado de dentro; encosta cresce para fora
  const left = (y: number): number => (flip ? coreL(y) : w - 36 + coreL(y) - slope(y));
  const right = (y: number): number => (flip ? coreR(y) + slope(y) : w - 36 + coreR(y));
  const inside = (x: number, y: number): boolean => y >= 0 && y < h && x >= left(y) && x < right(y);
  return outlined(w, h, inside, (x, y) => {
    if (x < left(y) + 2 || (y > 0 && !inside(x, y - 2))) return 'L';   // borda iluminada
    if (x >= right(y) - 3) return 'M';
    if ((x * 5 + Math.floor(y / 7) * 3) % 13 === 0 && y % 7 < 4) return 'M'; // rachaduras
    if (y % 37 === 20 && x % 23 === 5) return 'c';                        // cristais
    if (y % 37 === 21 && (x % 23 === 5 || x % 23 === 6)) return 'u';
    return 'm';
  });
}

function gridCanvas(g: Grid, extra: Record<string, string> = {}): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = g[0].length * S;
  cv.height = g.length * S;
  const ctx = cv.getContext('2d')!;
  g.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    ctx.fillStyle = extra[ch] ?? PALETTE[ch] ?? '#ff00ff';
    ctx.fillRect(x * S, y * S, S, S);
  }));
  return cv;
}

/** baú: caixa de colisão igual à da pilha (sprite 32x26, desenhado em escala 1) */
type ChestBody = Matter.Body & { tier?: ChestTier };
const CHEST_W = 30, CHEST_H = 25;
/** passo fixo da física (ms) */
const STEP = 1000 / 60;
/** trampolim do título: pulo (px por passo) e alcance horizontal mín/máx */
const BOUNCE_VY = -4.5;
const BOUNCE_VX = [1.5, 5.5];

function rollTier(): ChestTier {
  const r = Math.random();
  return r < 0.06 ? 'legendary' : r < 0.28 ? 'rare' : 'common';
}

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** posição na marcha (0..1) com aceleração e frenagem suaves */
const ease = (t: number): number => 0.5 - Math.cos(Math.PI * t) / 2;
const mod = (x: number, n: number): number => ((x % n) + n) % n;

/** Monta o fundo animado em `host`. Devolve a função que para e remove. */
export function mountMenuScene(host: HTMLElement): () => void {
  const scenes = new Map([CAMP_BG, ...MARCH_BGS].map((id) => {
    const bg = manifest.backgrounds[id];
    return [id, {
      palette: BIOMES.find((b) => b.backgroundId === id)!.palette,
      layers: bg.layers.map((l, i) => ({
        cv: sceneryCanvas(id, i, l.texture.kind === 'placeholder' ? l.texture.h : 120),
        speed: l.speed,
      })),
      ground: sceneryCanvas(id, LAYERS, GROUND_H),
    }];
  }));
  const tent = gridCanvas(TENT), log = gridCanvas(LOG), base = gridCanvas(FIRE_BASE);
  const flames = FLAMES.map((g) => gridCanvas(g));
  const hero = new Image();
  hero.src = HERO.file;

  const cv = document.createElement('canvas');
  cv.className = 'mm-scene';
  host.prepend(cv); // atrás do logo e dos botões
  const ctx = cv.getContext('2d')!;
  // escuridão com o buraco de luz da fogueira (desenhada à parte e colada)
  const dark = document.createElement('canvas');
  const dctx = dark.getContext('2d')!;

  const rock = scenes.get('biome.cave')!.palette.near;
  const rockPal = { m: rock, M: shade(rock, -0.4), L: shade(rock, 0.35) };
  let walls = [false, true].map((f) => gridCanvas(caveWall(10, f), rockPal));

  let W = 0, H = 0, groundY = 0, scale = 1;
  const resize = (): void => {
    // escala inteira: cada px de jogo vira k px de tela (pixel art nítida)
    const k = Math.max(1, Math.floor(innerHeight / 300));
    scale = k;
    W = Math.ceil(innerWidth / k);
    H = Math.ceil(innerHeight / k);
    groundY = Math.round(H * 0.7);
    cv.width = dark.width = W;
    cv.height = dark.height = H;
    cv.style.width = `${W * k}px`;
    cv.style.height = `${H * k}px`;
    // redimensionar zera o contexto: sem isto o herói ampliado sai borrado
    ctx.imageSmoothingEnabled = false;
    walls = [false, true].map((f) => gridCanvas(caveWall(Math.ceil(H / S), f), rockPal));
  };
  resize();
  addEventListener('resize', resize);

  // brasas que sobem da fogueira (px soltos, como faíscas)
  const embers: { x: number; y: number; v: number; life: number }[] = [];
  // física dos baús: x = mundo (desenha em x - cam), y = tela
  const { Engine, Bodies, Body, Composite, Events } = Matter;
  const engine = Engine.create();
  const ground = Bodies.rectangle(0, 0, 4000, 40, { isStatic: true, friction: 0.8 });
  Composite.add(engine.world, ground);
  const chests: ChestBody[] = [];
  let letterBodies: { el: HTMLElement; body: Matter.Body }[] = [];
  const launch = new Set<ChestBody>(); // baús que tocaram o título neste passo
  Events.on(engine, 'collisionStart', (ev) => {
    for (const { bodyA, bodyB } of ev.pairs) {
      const letter = letterBodies.find((l) => l.body === bodyA || l.body === bodyB);
      if (!letter) continue;
      const chest = (letter.body === bodyA ? bodyB : bodyA) as ChestBody;
      if (!chest.tier) continue;
      launch.add(chest);
      letter.el.classList.remove('mm-hit');
      void letter.el.offsetWidth; // reinicia a animação de impacto
      letter.el.classList.add('mm-hit');
    }
  });
  let nextChest = 1.5, physAcc = 0;
  // fim do impacto: a letra volta a quicar normal
  const unHit = (e: AnimationEvent): void => { if (e.animationName === 'mm-hit') (e.target as HTMLElement).classList.remove('mm-hit'); };
  host.addEventListener('animationend', unHit);

  const t0 = performance.now();
  let walkDist = 0, lastCam = 0, lastT = 0, raf = 0;

  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame);
    const t = (now - t0) / 1000;
    const dt = Math.min(0.1, t - lastT);
    lastT = t;

    // ciclo: descanso, depois marcha até o próximo acampamento
    const cycle = REST + MARCH;
    const n = Math.floor(t / cycle), ct = t - n * cycle;
    const marchT = Math.max(0, ct - REST) / MARCH;
    const cam = (n + ease(marchT)) * CAMP_GAP;
    const speed = dt > 0 ? (cam - lastCam) / dt : 0;
    walkDist += cam - lastCam;
    lastCam = cam;

    const heroX = Math.round(W * 0.42);
    // escuridão: 1 no acampamento, 0 longe dele
    const camDist = Math.min(mod(cam, CAMP_GAP), CAMP_GAP - mod(cam, CAMP_GAP));
    const night = 1 - smooth(camDist / NIGHT_FADE);
    const paintScene = (id: string): void => {
      const sc = scenes.get(id)!;
      const sky = ctx.createLinearGradient(0, 0, 0, groundY);
      sky.addColorStop(0, sc.palette.sky);
      sky.addColorStop(1, sc.palette.horizon);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, groundY);
      // parallax (camadas encostam no chão, como no jogo)
      for (const { cv: lc, speed: sp } of sc.layers) {
        if (!lc) continue;
        for (let x = -mod(Math.round(cam * sp), lc.width); x < W; x += lc.width) ctx.drawImage(lc, x, groundY - lc.height);
      }
      ctx.fillStyle = sc.palette.ground;
      ctx.fillRect(0, groundY, W, H - groundY);
      const g = sc.ground;
      if (g) for (let x = -mod(Math.round(cam), g.width); x < W; x += g.width) ctx.drawImage(g, x, groundY);
    };
    paintScene(CAMP_BG);
    const wallXs: number[] = []; // costuras: paredes vão por cima do herói
    // marcha pela caverna: o trecho entre as duas paredes usa o cenário dela
    // (todas as camadas cortadas no mesmo x; a parede cobre a costura)
    for (const i of [n - 1, n, n + 1]) {
      const bgId = MARCH_BGS[mod(i, MARCH_BGS.length)];
      if (bgId === CAMP_BG) continue;
      const x0 = Math.round(i * CAMP_GAP + CAVE_IN - cam + heroX);
      const x1 = Math.round((i + 1) * CAMP_GAP - CAVE_IN - cam + heroX);
      // margem da parede inteira (a encosta passa ~WALL_W px da costura): nada surge na tela
      if (x1 + WALL_W * S < 0 || x0 - WALL_W * S > W) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, x1 - x0, H);
      ctx.clip();
      paintScene(bgId);
      ctx.restore();
      wallXs.push(x0, x1);
    }

    // acampamentos visíveis (o atual e o próximo)
    const feet = groundY + 6;
    let fireX = -9999;
    for (const i of [n - 1, n, n + 1]) {
      const sx = Math.round(i * CAMP_GAP - cam + heroX);
      if (sx < -300 || sx > W + 300) continue;
      ctx.drawImage(tent, sx - 190, feet - tent.height);
      ctx.drawImage(log, sx + 104, feet - log.height + 2);
      const fx = sx + 70;
      ctx.drawImage(base, fx - base.width / 2, feet - base.height);
      const fl = flames[Math.floor(t * 8) % flames.length];
      ctx.drawImage(fl, fx - fl.width / 2, feet - base.height - fl.height + 6);
      if (Math.abs(fx - heroX) < Math.abs(fireX - heroX)) fireX = fx;
      if (Math.random() < dt * 6) embers.push({ x: fx + (Math.random() - 0.5) * 16, y: feet - 30, v: 14 + Math.random() * 18, life: 1.6 });
    }

    // baús: nascem acima da tela, à frente do herói, enquanto ele anda
    if (Math.abs(speed) > 40 && (nextChest -= dt) <= 0 && chests.length < 14) {
      nextChest = 0.9 + Math.random() * 1.8;
      const b: ChestBody = Bodies.rectangle(
        cam + heroX + 50 + Math.random() * Math.max(40, W - heroX - 80), -30, CHEST_W, CHEST_H,
        { restitution: 0.3, friction: 0.7, frictionAir: 0.01, density: 0.002, angle: (Math.random() - 0.5) * 2 },
      );
      b.tier = rollTier();
      Body.setVelocity(b, { x: (Math.random() - 0.5) * 3, y: 0 });
      Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.3);
      chests.push(b);
      Composite.add(engine.world, b);
    }

    // chão acompanha a câmera; letras do título viram corpos parados na tela
    Body.setPosition(ground, { x: cam + W / 2, y: feet + 20 });
    const letterEls = [...host.querySelectorAll<HTMLElement>('.mm-logo span span')];
    const rects = letterEls.map((el) => el.getBoundingClientRect());
    if (letterBodies.length !== letterEls.length
      || letterBodies.some((l, i) => Math.abs(l.body.bounds.max.x - l.body.bounds.min.x - rects[i].width / scale) > 1)) {
      for (const l of letterBodies) Composite.remove(engine.world, l.body);
      letterBodies = letterEls.map((el, i) => ({
        el, body: Bodies.rectangle(0, 0, rects[i].width / scale, rects[i].height / scale - 4, { isStatic: true }),
      }));
      Composite.add(engine.world, letterBodies.map((l) => l.body));
    }
    letterBodies.forEach((l, i) => Body.setPosition(l.body, {
      x: (rects[i].left + rects[i].right) / 2 / scale + cam,
      y: (rects[i].top + rects[i].bottom) / 2 / scale + 2,
    }));
    const logo = host.querySelector('.mm-logo')!.getBoundingClientRect();

    for (physAcc = Math.min(physAcc + dt * 1000, STEP * 4); physAcc >= STEP; physAcc -= STEP) {
      Engine.update(engine, STEP);
      // trampolim: depois da colisão resolvida, lança para a borda mais próxima do título
      for (const c of launch) {
        const sx = c.position.x - cam;
        const l = logo.left / scale, r = logo.right / scale;
        const toLeft = sx - l < r - sx;
        const dist = (toLeft ? sx - l : r - sx) + CHEST_W;
        const vx = Math.min(BOUNCE_VX[1], Math.max(BOUNCE_VX[0], dist / 30)); // ~30 passos no ar com BOUNCE_VY
        // velocidade no mundo = na tela + a da câmera (o título fica parado na tela)
        Body.setVelocity(c, { x: (toLeft ? -vx : vx) + speed * STEP / 1000, y: BOUNCE_VY });
        Body.setAngularVelocity(c, (toLeft ? -1 : 1) * 0.12);
      }
      launch.clear();
    }

    for (const c of chests) drawChestBody(ctx, c.position.x - cam, c.position.y, c.angle, c.tier!);
    for (let i = chests.length - 1; i >= 0; i--) {
      if (chests[i].position.x - cam < -60) Composite.remove(engine.world, chests.splice(i, 1)[0]);
    }

    // herói: anda pela distância percorrida (sem deslizar), parado = respira
    if (hero.complete && hero.naturalWidth) {
      const walking = Math.abs(speed) > 6;
      const seq = walking ? HERO.walk : HERO.idle;
      const f = walking ? seq[Math.floor(walkDist / 14) % seq.length] : seq[Math.floor(t * 5) % seq.length];
      const k = S / HERO.res; // textura com res px por unidade de arte
      ctx.drawImage(hero, f * HERO.fw, 0, HERO.fw, HERO.fh, heroX - HERO.fw * k / 2, feet - HERO.fh * k, HERO.fw * k, HERO.fh * k);
    }

    // paredes da caverna na frente do herói (ele passa por trás da rocha);
    // entrada: encosta para a floresta (esquerda); saída: espelhada
    for (let j = 0; j < wallXs.length; j += 2) {
      ctx.drawImage(walls[0], wallXs[j] - (WALL_W - WALL_CORE) * S, 0);
      ctx.drawImage(walls[1], wallXs[j + 1] - WALL_CORE * S, 0);
    }

    // brasas
    for (const e of embers) {
      e.y -= e.v * dt;
      e.x += Math.sin(e.y * 0.15) * 0.3 - speed * dt;
      e.life -= dt;
      ctx.fillStyle = e.life > 0.8 ? PALETTE.y : PALETTE.o;
      ctx.fillRect(Math.round(e.x), Math.round(e.y), S, S);
    }
    for (let i = embers.length - 1; i >= 0; i--) if (embers[i].life <= 0) embers.splice(i, 1);

    // noite: véu escuro com luz da fogueira em anéis (degraus, sem degradê liso)
    if (night > 0.01) {
      dctx.globalCompositeOperation = 'source-over';
      dctx.clearRect(0, 0, W, H);
      dctx.fillStyle = `rgba(6, 4, 14, ${0.72 * night})`;
      dctx.fillRect(0, 0, W, H);
      dctx.globalCompositeOperation = 'destination-out';
      const flick = Math.floor(t * 6) % 2 ? 0 : 3;
      const cy = feet - 16;
      for (const [r, a] of [[150, 0.35], [110, 0.35], [75, 0.4]] as const) {
        dctx.fillStyle = `rgba(0,0,0,${a})`;
        dctx.beginPath();
        dctx.ellipse(fireX, cy, r + flick, (r + flick) * 0.62, 0, 0, Math.PI * 2);
        dctx.fill();
      }
      ctx.drawImage(dark, 0, 0);
      // calor alaranjado perto do fogo
      ctx.fillStyle = `rgba(228, 120, 40, ${0.1 * night})`;
      ctx.beginPath();
      ctx.ellipse(fireX, cy, 90 + flick, (90 + flick) * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    host.removeEventListener('animationend', unHit);
    Engine.clear(engine);
    cv.remove();
  };
}
