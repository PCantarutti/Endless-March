// ─────────────────────────────────────────────────────────────────────────────
// Modal do Mapa: progresso das fases por bioma. Uma aba por bioma; cada bioma
// é um pergaminho pixel art (gerado em código, desenhos a tinta conforme o
// bioma) que rola na vertical, com as 15 fases subindo de baixo pra cima.
// Fases já alcançadas podem ser revisitadas (core.travelToStage).
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import { BIOMES } from '../data/biomes';
import { enemyById } from '../data/enemies';
import { firstStageOfBiome, getStageDef, isEndless, endlessIndex, stageInfo, stageLabel, STAGES_PER_BIOME, STANDARD_TOTAL } from '../core/stageGen';
import { Rng } from '../core/rng';
import { icon } from './pixelIcons';
import { sepiaProp, type MapProp } from '../game/sceneryArt';
import { openOverlay, closeOverlay } from './modalFx';

/** pergaminho em pixels de arte (exibido 3x: 480px de largura) */
const PW = 160;
const STEP = 30; // distância vertical entre fases (arte)
const PH = STAGES_PER_BIOME * STEP + 40;
const PX = 3;

/** centro de cada fase no pergaminho (arte): fase 1 embaixo, 15 no topo */
const NODES = Array.from({ length: STAGES_PER_BIOME }, (_, i) => ({
  x: PW / 2 + 38 * Math.sin(i * 0.9),
  y: PH - 26 - i * STEP,
}));

// ── pergaminho ───────────────────────────────────────────────────────────────
// Paleta sépia (tons chapados, sem degradê nem dithering).
const PAPER = ['#efe0b8', '#e0c99a', '#cdb07c', '#b8955e'] as const; // claro → borda
const INK = { k: '#4a3018', s2: '#94703f', s1: '#c7a46c', s0: '#f2e4be', line: '#c4a46e', faint: '#d2b886' };
const SEPIA: Record<string, string> = { '0': INK.s0, '1': INK.s1, '2': INK.s2, k: INK.k };

type Band = 'river' | 'road' | 'chasm';
interface MapTheme { props: MapProp[]; landmarks: MapProp[]; band: Band }
const THEMES: Record<string, MapTheme> = {
  forest: { props: ['tree', 'tree', 'pine', 'pine', 'bush', 'rock'], landmarks: ['ruin', 'ruin', 'ruin'], band: 'river' },
  cave: { props: ['rock', 'rock', 'spike', 'spike', 'crystal'], landmarks: ['mountain', 'mountain', 'mountain'], band: 'chasm' },
  desert: { props: ['cactus', 'cactus', 'rock', 'ruin', 'skull'], landmarks: ['pyramid', 'pyramid', 'pillar'], band: 'road' },
  ice: { props: ['pine', 'pine', 'pine', 'rock', 'crystal'], landmarks: ['mountain', 'mountain', 'mountain'], band: 'river' },
  volcano: { props: ['spire', 'rock', 'deadTree', 'spike'], landmarks: ['mountain', 'mountain', 'mountain'], band: 'chasm' },
  swamp: { props: ['willow', 'reeds', 'reeds', 'deadTree', 'bush'], landmarks: ['ruin', 'ruin'], band: 'river' },
  graveyard: { props: ['tomb', 'tomb', 'tomb', 'cross', 'deadTree'], landmarks: ['mausoleum', 'castle'], band: 'road' },
  abyss: { props: ['crystal', 'crystal', 'rock', 'spike'], landmarks: ['island', 'island', 'island'], band: 'chasm' },
};

/** x do caminho das fases na altura y (interpolando entre as fases) */
const pathX = (y: number): number => {
  const t = (PH - 26 - y) / STEP;
  return PW / 2 + 38 * Math.sin(Math.max(0, Math.min(STAGES_PER_BIOME - 1, t)) * 0.9);
};
/** rio/estrada/fenda: serpenteia pelo mapa */
const bandX = (y: number): number => PW / 2 - 44 * Math.sin(y / 70 + 1.2) + 8 * Math.sin(y / 23);
/** rosa dos ventos */
const ROSE = { x: 34, y: PH - 92, r: 22 };

/** "N" do norte (3x... 4x4) */
const NORTH = ['k..k', 'kk.k', 'k.kk', 'k..k'];

const parchments = new Map<string, string>();
/** Pergaminho do bioma, gerado 1x: relevo em tons + curvas de nível, linhas de
 *  navegação, rosa dos ventos, rio/estrada/fenda e desenhos sépia sombreados. */
function parchment(biomeIndex: number): string {
  const b = BIOMES[biomeIndex];
  const cached = parchments.get(b.id);
  if (cached) return cached;
  const theme = THEMES[b.id] ?? THEMES.forest;
  const rng = new Rng(`map-${b.id}`);
  const rnd = (): number => rng.next();
  const cv = document.createElement('canvas');
  cv.width = PW;
  cv.height = PH;
  const ctx = cv.getContext('2d')!;
  const px = (x: number, y: number, c: string): void => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };

  // 1. relevo: ruído de valor (2 oitavas) em 3 tons + curva de nível nas trocas
  const cell = (n: number, x: number, y: number): number => (Math.imul(x * 374761 + y * 668265 + n, 1274126177) >>> 0) / 4294967296;
  const sm = (t: number): number => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, s: number, n: number): number => {
    const gx = x / s, gy = y / s, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = sm(gx - x0), fy = sm(gy - y0);
    const a = cell(n, x0, y0), c1 = cell(n, x0 + 1, y0), c2 = cell(n, x0, y0 + 1), c3 = cell(n, x0 + 1, y0 + 1);
    return (a + (c1 - a) * fx) * (1 - fy) + (c2 + (c3 - c2) * fx) * fy;
  };
  const seed = biomeIndex * 977 + 13;
  const tone: number[][] = [];
  for (let y = 0; y < PH; y++) {
    const row: number[] = [];
    for (let x = 0; x < PW; x++) {
      const n = noise(x, y, 26, seed) * 0.7 + noise(x, y, 9, seed + 1) * 0.3;
      row.push(n < 0.36 ? 2 : n < 0.62 ? 1 : 0);
    }
    tone.push(row);
  }
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const t = tone[y][x];
    const edge = (tone[y][x + 1] ?? t) > t || (tone[y + 1]?.[x] ?? t) > t;
    px(x, y, edge ? INK.line : PAPER[t]);
  }

  // 2. linhas de navegação: raios da rosa dos ventos + círculos tracejados
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2;
    for (let d = ROSE.r + 4; d < 700; d++) {
      const x = ROSE.x + Math.cos(ang) * d, y = ROSE.y + Math.sin(ang) * d;
      if (x < 0 || x >= PW || y < 0 || y >= PH) break;
      if (d % 4 < 3) px(x, y, INK.faint);
    }
  }
  for (const R of [60, 110, 170]) {
    const steps = Math.round(R * 7);
    for (let i = 0; i < steps; i++) {
      if (i % 5 > 2) continue;
      const ang = (i / steps) * Math.PI * 2;
      px(ROSE.x + Math.cos(ang) * R, ROSE.y + Math.sin(ang) * R, INK.line);
    }
  }

  // 3. rio / estrada / fenda
  for (let y = 0; y < PH; y++) {
    const cx = bandX(y), w = theme.band === 'road' ? 3 : 4 + Math.sin(y / 17);
    for (let x = Math.floor(cx - w - 1); x <= Math.ceil(cx + w + 1); x++) {
      const d = Math.abs(x - cx);
      if (d > w + 1) continue;
      const rim = d > w;
      if (theme.band === 'river') px(x, y, rim ? INK.s2 : (y + x * 3) % 11 < 2 && d < w - 1 ? INK.s1 : PAPER[2]);
      else if (theme.band === 'road') px(x, y, rim ? (y % 3 ? INK.s1 : INK.line) : PAPER[0]);
      else px(x, y, rim || d < w * 0.4 ? INK.k : INK.s2);
    }
  }

  // 4. borda gasta do pergaminho
  for (let y = 0; y < PH; y++) {
    const l = Math.round(3 + Math.sin(y * 0.21) + Math.sin(y * 0.07) * 1.5);
    for (let x = 0; x < l; x++) {
      const c = x === l - 1 ? INK.s1 : PAPER[3];
      px(x, y, c);
      px(PW - 1 - x, y, c);
    }
  }

  // 5. desenhos: marcos grandes primeiro, depois os pequenos; mapa de ocupação evita sobrepor
  const busy: boolean[][] = Array.from({ length: PH }, () => Array(PW).fill(false));
  const free = (x: number, y: number, w: number, h: number): boolean => {
    if (x < 5 || x + w > PW - 5 || y - h < 4 || y > PH - 4) return false;
    for (let yy = y - h; yy <= y; yy++) {
      const pxp = pathX(yy), bx = bandX(yy);
      if (x < pxp + 10 && x + w > pxp - 10) return false;
      if (x < bx + 7 && x + w > bx - 7) return false;
    }
    if (Math.abs(x + w / 2 - ROSE.x) < ROSE.r + w / 2 + 3 && Math.abs(y - h / 2 - ROSE.y) < ROSE.r + h / 2 + 9) return false;
    for (let yy = y - h; yy <= y; yy++) for (let xx = x; xx < x + w; xx++) if (busy[yy]?.[xx]) return false;
    return true;
  };
  const placed: { g: string[][]; x: number; y: number }[] = [];
  const tryPlace = (name: MapProp, tries: number): void => {
    const g = sepiaProp(name, rnd);
    const w = g[0].length, h = g.length;
    for (let t = 0; t < tries; t++) {
      const x = Math.round(rng.float(5, PW - 5 - w)), y = Math.round(rng.float(h + 4, PH - 4));
      if (!free(x, y, w, h)) continue;
      for (let yy = y - h - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + w; xx++) if (busy[yy]) busy[yy][xx] = true;
      placed.push({ g, x, y });
      return;
    }
  };
  for (const l of theme.landmarks) tryPlace(l, 80);
  for (let n = 0; n < 140; n++) tryPlace(theme.props[rng.int(0, theme.props.length - 1)], 12);
  placed.sort((a, c) => a.y - c.y);
  for (const { g, x, y } of placed) {
    const w = g[0].length, h = g.length;
    // sombra chapada no chão, pra direita (luz vem da esquerda)
    for (let dx = 0; dx < w; dx++) { px(x + dx + 2, y, PAPER[2]); px(x + dx + 1, y + 1, PAPER[2]); }
    g.forEach((row, dy) => row.forEach((ch, dx) => {
      if (ch !== '.') px(x + dx, y - h + 1 + dy, SEPIA[ch] ?? INK.s2);
    }));
  }

  // 6. rosa dos ventos: anéis + estrela de 8 pontas sombreada + N
  const { x: rx, y: ry, r } = ROSE;
  for (const [rad, c] of [[r, INK.k], [r - 3, INK.s2]] as const) {
    for (let i = 0; i < rad * 8; i++) {
      const a = (i / (rad * 8)) * Math.PI * 2;
      px(rx + Math.cos(a) * rad, ry + Math.sin(a) * rad, c);
    }
  }
  const star = (len: number, wid: number, rot: number): void => {
    for (let k = 0; k < 4; k++) {
      const a = rot + (k * Math.PI) / 2, ux = Math.cos(a), uy = Math.sin(a);
      for (let d = 0; d <= len; d++) {
        const half = wid * (1 - d / len);
        for (let s = -half; s <= half; s += 0.5) {
          px(rx + ux * d - uy * s, ry + uy * d + ux * s, Math.abs(s) >= half - 0.5 ? INK.k : s < 0 ? INK.s0 : INK.s1);
        }
      }
    }
  };
  star(r * 0.6, 3, Math.PI / 4);
  star(r + 4, 4, 0);
  px(rx, ry, INK.k);
  NORTH.forEach((row, dy) => [...row].forEach((ch, dx) => { if (ch === 'k') px(rx - 2 + dx, ry - r - 10 + dy, INK.k); }));

  const url = cv.toDataURL();
  parchments.set(b.id, url);
  return url;
}

// ── medalhões das fases e faixa do título (pixel art gerada) ─────────────────
type NodeState = 'done' | 'current' | 'open' | 'locked';
const NODE_COLORS: Record<NodeState, [string, string, string]> = {
  done: ['#a8e66b', '#63c74d', '#2f7a2a'],
  current: ['#fff09a', '#ffd23f', '#c98a1b'],
  open: ['#ffffff', '#e2e8f0', '#9aa3b5'],
  locked: ['#7a6450', '#5a4636', '#3a2a20'],
};
const nodeSprites = new Map<string, string>();
/** medalhão redondo: contorno, aro de metal e miolo com luz em cima à esquerda */
function nodeSprite(state: NodeState, boss: boolean): string {
  const key = state + boss;
  const hit = nodeSprites.get(key);
  if (hit) return hit;
  const n = boss ? 19 : 13, c = (n - 1) / 2, R = c;
  const rim = boss ? ['#ff8a8a', '#e43b44', '#9e2835'] : ['#e2e8f0', '#9aa3b5', '#464c5c'];
  const [l, m, d] = NODE_COLORS[state];
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d')!;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x - c, dy = y - c, dist = Math.hypot(dx, dy);
    if (dist > R + 0.3) continue;
    const lit = dx + dy < -2, dark = dx + dy > 2;
    let col: string;
    if (dist > R - 0.8) col = '#1a1220';
    else if (dist > R - 2.6) col = lit ? rim[0] : dark ? rim[2] : rim[1];
    else if (dist > R - 3.4) col = '#1a1220';
    else col = dx + dy < -3 && dist > 1 ? l : dx + dy > 2 ? d : m;
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  }
  const url = cv.toDataURL();
  nodeSprites.set(key, url);
  return url;
}

let bannerUrl = '';
/** faixa de pergaminho com pontas dobradas (96x16) */
function banner(): string {
  if (bannerUrl) return bannerUrl;
  const W = 96;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = 16;
  const ctx = cv.getContext('2d')!;
  const fill = (x: number, y: number, w: number, h: number, c: string): void => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  // pontas (atrás), mais escuras, com recorte em V
  for (const left of [true, false]) {
    const x0 = left ? 0 : W - 14;
    fill(x0, 4, 14, 11, '#1a1220');
    fill(x0 + 1, 5, 12, 9, INK.s1);
    fill(x0 + 1, 12, 12, 2, INK.s2);
    for (let i = 0; i < 4; i++) {
      const vx = left ? x0 + i : x0 + 13 - i;
      ctx.clearRect(vx, 5 + i, 1, 1);
      ctx.clearRect(vx, 13 - i, 1, 1);
    }
  }
  // corpo
  fill(9, 0, W - 18, 13, '#1a1220');
  fill(10, 1, W - 20, 11, PAPER[0]);
  fill(10, 1, W - 20, 1, '#fff8dc');
  fill(10, 10, W - 20, 2, PAPER[2]);
  fill(10, 12, 3, 2, INK.k);
  fill(W - 13, 12, 3, 2, INK.k);
  bannerUrl = cv.toDataURL();
  return bannerUrl;
}

export class StageMapModal {
  private overlay: HTMLElement;
  private open = false;
  private tab = 0;
  private selected = 1;
  /** rola até a fase selecionada no próximo render (ao abrir/trocar de aba) */
  private scrollToSel = true;

  /** host: embute o mapa num elemento (painel do inventário) em vez do overlay;
   *  onClose avisa o dono quando o próprio mapa fecha (X, viajar...). */
  constructor(private core: GameCore, host?: HTMLElement, private onClose?: () => void) {
    this.overlay = host ?? document.createElement('div');
    if (!host) this.overlay.className = 'modal-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = '<div class="modal-panel map-panel"></div>';
    if (!host) document.body.appendChild(this.overlay);
    this.overlay.addEventListener('click', (e) => this.onClick(e));
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    this.open = true;
    const cur = this.core.state.progress.stage;
    const lab = this.core.inLab();
    this.tab = lab ? -2 : isEndless(cur) ? -1 : stageInfo(cur).biomeIndex;
    this.selected = lab ? this.core.state.progress.highestStage : isEndless(cur) ? STANDARD_TOTAL : cur;
    this.scrollToSel = true;
    openOverlay(this.overlay);
    this.render();
  }

  close(): void {
    const was = this.open;
    this.open = false;
    closeOverlay(this.overlay);
    if (was) this.onClose?.();
  }

  /** volta do ciclo mostrada: a da fase atual */
  private loop(): number {
    // no ∞ o "ciclo" calculado pela fase passava de 0 e as abas de bioma levavam
    // de volta ao infinito (fase 121+) em vez dos mapas padrão
    const cur = this.core.state.progress.stage;
    return isEndless(cur) ? 0 : stageInfo(cur).loop;
  }

  private render(): void {
    const panel = this.overlay.querySelector('.map-panel')!;
    const prevScroll = panel.querySelector('.map-scroll')?.scrollTop ?? 0;
    const { stage: cur, highestStage: top } = this.core.state.progress;
    const endlessUnlocked = top >= STANDARD_TOTAL;

    const tabs = BIOMES.map((b, i) => {
      const locked = firstStageOfBiome(i, this.loop()) > top;
      return `<button data-tab="${i}" class="${i === this.tab ? 'active' : ''}" ${locked ? 'disabled' : ''}>`
        + `${locked ? icon('lock', 12) + ' ' : ''}${i + 1}. ${b.name}</button>`;
    }).join('')
      + `<button data-tab="-1" class="${this.tab === -1 ? 'active' : ''} ${endlessUnlocked ? '' : 'disabled'}">`
      + `${endlessUnlocked ? '' : icon('lock', 12) + ' '}∞. Infinito</button>`
      // campo de treino (spawn de inimigos sob demanda, painel em devLabPanel)
      + `<button data-tab="-2" class="${this.tab === -2 ? 'active' : ''}">Campo de treino</button>`;

    const header = `
      <header class="inv-head">
        <h2>${icon('map', 24)} Mapa</h2>
        <div class="inv-tabs"></div>
        <button data-act="close" class="inv-close" title="Fechar (Esc)">X</button>
      </header>
      <div class="inv-tabs map-tabs">${tabs}</div>`;

    if (this.tab === -1) {
      panel.innerHTML = header + this.endlessHtml();
      return;
    }
    if (this.tab === -2) {
      panel.innerHTML = header + `
        <div class="map-scroll"><div class="endless-box">
          <div class="map-title">Campo de treino</div>
          <p>Mapa de validação: escolha qualquer inimigo no painel e ele ataca o herói sem parar.
             Vida infinita, ataque do herói e dos inimigos ligam e desligam no painel.</p>
          <p class="muted">Nada aqui dá ouro, XP, baú ou item.</p>
          ${this.core.inLab() ? '<p class="muted">Você está no campo de treino.</p>'
            : '<button class="gold" data-act="enter-training">Ir para o campo de treino</button>'}
        </div></div>`;
      return;
    }

    const loop = this.loop();
    const first = firstStageOfBiome(this.tab, loop);
    const biome = BIOMES[this.tab];

    const pts = NODES.map((n) => `${n.x},${n.y}`);
    const doneCount = Math.max(0, Math.min(STAGES_PER_BIOME, top - first + 1));
    const pos = (n: { x: number; y: number }): string => `left:${n.x * PX}px;top:${n.y * PX}px`;
    const nodes = NODES.map((n, i) => {
      const stage = first + i;
      const boss = i === STAGES_PER_BIOME - 1;
      const state = stage === cur ? 'current' : stage < top ? 'done' : stage === top ? 'open' : 'locked';
      const inner = state === 'locked' ? icon('lock', 12) : boss ? icon('skull', 24) : '';
      return `<button class="map-node ${state}${boss ? ' boss' : ''}${stage === this.selected ? ' sel' : ''}" data-stage="${stage}"
          style="${pos(n)};background-image:url(${nodeSprite(state, boss)})" title="Fase ${stageLabel(stage)}">${inner}</button>
        ${stage === cur ? `<span class="map-flag" style="${pos(n)}">${icon('flag', 24)}</span>` : ''}
        <span class="map-label" style="${pos(n)}">${stageLabel(stage)}</span>`;
    }).join('');

    panel.innerHTML = `
      ${header}
      <div class="map-scroll">
        <div class="map-title" style="background-image:url(${banner()})">${biome.name}${loop ? ` · Ciclo ${loop + 1}` : ''}</div>
        <div class="map-sheet" style="width:${PW * PX}px;height:${PH * PX}px;background-image:url(${parchment(this.tab)})">
          <svg class="map-path" viewBox="0 0 ${PW} ${PH}" preserveAspectRatio="none">
            <polyline points="${pts.join(' ')}" class="todo"/>
            ${doneCount > 1 ? `<polyline points="${pts.slice(0, doneCount).join(' ')}" class="done"/>` : ''}
          </svg>
          ${nodes}
        </div>
      </div>
      ${this.infoHtml()}
    `;

    const scroll = panel.querySelector<HTMLElement>('.map-scroll')!;
    if (this.scrollToSel) {
      const sel = NODES[Math.max(0, Math.min(STAGES_PER_BIOME - 1, this.selected - first))];
      scroll.scrollTop = sel.y * PX - scroll.clientHeight / 2;
      this.scrollToSel = false;
    } else {
      scroll.scrollTop = prevScroll;
    }
  }

  /** Aba ∞: recorde, posição atual e entrar/voltar no mapa infinito. */
  private endlessHtml(): string {
    const { stage: cur, highestStage: top, endlessBest } = this.core.state.progress;
    const unlocked = top >= STANDARD_TOTAL;
    if (!unlocked) {
      return `
        <div class="map-scroll"><div class="endless-box">
          <div class="map-title">${icon('lock', 24)} Modo Infinito</div>
          <p>Liberado ao concluir todos os mapas padrão.</p>
          <p class="muted">Progresso: <b>${Math.min(top, STANDARD_TOTAL)}/${STANDARD_TOTAL}</b> fases</p>
        </div></div>`;
    }
    const inEndless = isEndless(cur);
    return `
      <div class="map-scroll"><div class="endless-box">
        <div class="map-title">${icon('skull', 24)} Modo Infinito</div>
        <p>Todos os inimigos dos biomas, em ondas que não param de crescer.
           Cada fase fecha com um mini-chefe; a cada 10 fases, um chefão de bioma.</p>
        <p>Recorde: <b>${endlessBest > 0 ? `∞-${endlessBest}` : '—'}</b>
           <span class="muted">(salvo em toda morte)</span></p>
        ${inEndless ? `<p class="muted">Você está em <b>∞-${endlessIndex(cur)}</b>.</p>` : ''}
        <button class="gold" data-act="enter-endless">${inEndless ? 'Recomeçar do ∞-1' : 'Entrar no modo infinito (∞-1)'}</button>
      </div></div>`;
  }

  private infoHtml(): string {
    const s = this.selected;
    const { stage: cur, highestStage: top } = this.core.state.progress;
    const def = getStageDef(s);
    const enemies = def.waves.flatMap((w) => w.enemies);
    const chief = enemies.find((e) => e.isBoss || e.elite);
    const chiefName = chief ? enemyById(chief.typeId).name : '-';
    const pool = [...new Set(enemies.filter((e) => !e.isBoss && !e.elite).map((e) => enemyById(e.typeId).name))];
    const status = s === cur ? 'Você está aqui' : s < top ? 'Concluída' : s === top ? 'Liberada' : 'Bloqueada';
    const action = s <= top && s !== cur ? `<button class="gold" data-act="go">Ir para a fase</button>` : '';
    // loop (farm): só em fase concluída; na atual liga/desliga, em outra viaja já em loop
    const looping = s === cur && this.core.loopActive();
    const loopBtn = this.core.isStageCompleted(s)
      ? `<button class="map-loop ${looping ? 'on' : ''}" data-act="loop-stage" data-tip="${looping ? 'Loop ligado: a fase recomeça ao terminar' : s === cur ? 'Repetir esta fase em loop (farm)' : 'Ir para a fase e repetir em loop (farm)'}">${icon('loop', 24)} ${looping ? 'Em loop' : 'Repetir fase'}</button>`
      : '';
    return `
      <div class="map-info">
        <div class="map-info-text">
          <div class="map-info-title">Fase ${stageLabel(s)} <span class="muted">· ${status}</span></div>
          <div>${def.waves.length} ondas · ${def.isBoss ? `<b class="t-legendary">Chefão: ${chiefName}</b>` : `Mini-chefe: <b class="t-epic">${chiefName}</b>`}</div>
          <div class="muted">Inimigos: ${pool.join(', ')}</div>
        </div>
        <div class="map-info-actions">${action}${loopBtn}</div>
      </div>`;
  }

  private onClick(e: Event): void {
    const t = e.target as HTMLElement;
    if (t === this.overlay) { this.close(); return; }
    const btn = t.closest<HTMLElement>('button');
    if (!btn) return;
    if (btn.dataset.act === 'close') { this.close(); return; }
    if (btn.dataset.act === 'go') {
      if (this.core.travelToStage(this.selected)) this.close();
      return;
    }
    if (btn.dataset.act === 'loop-stage') {
      if (this.selected === this.core.state.progress.stage) {
        this.core.setLoop(!this.core.loopActive());
        this.render();
      } else if (this.core.travelToStage(this.selected)) {
        this.core.setLoop(true);
        this.close();
      }
      return;
    }
    if (btn.dataset.act === 'enter-training') {
      if (this.core.enterDevLab()) this.close();
      return;
    }
    if (btn.dataset.act === 'enter-endless') {
      if (this.core.travelToStage(STANDARD_TOTAL + 1)) this.close();
      return;
    }
    if (btn.dataset.tab) {
      const next = Number(btn.dataset.tab);
      if (next < 0) { this.tab = next; this.render(); return; }
      this.tab = next;
      const { stage: cur, highestStage: top } = this.core.state.progress;
      const first = firstStageOfBiome(this.tab, this.loop());
      this.selected = stageInfo(cur).biomeIndex === this.tab ? cur : Math.min(top, first + STAGES_PER_BIOME - 1);
      this.scrollToSel = true;
      this.render();
      return;
    }
    if (btn.dataset.stage) {
      this.selected = Number(btn.dataset.stage);
      this.render();
    }
  }
}
