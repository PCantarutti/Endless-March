// ─────────────────────────────────────────────────────────────────────────────
// Painel do Campo de treino: botão "LAB" ou o Mapa abrem a fase 900,
// lista todos os inimigos (nome + sprite) para spawnar sob demanda e liga/
// desliga vida infinita, ataque do herói e ataque dos inimigos.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import type { BossSpecial } from '../core/types';
import { ENEMIES } from '../data/enemies';
import { manifest } from '../assets/manifest';

const THUMB = 52;

type BoolOpt = 'infiniteHp' | 'heroAttacks' | 'enemiesAttack' | 'heroWalks';

const SPECIALS: [BossSpecial, string][] = [
  ['slam', 'Golpe Esmagador'], ['quake', 'Terremoto'], ['summon', 'Invocação'], ['drain', 'Dreno Vital'],
  ['plague', 'Praga'], ['inferno', 'Chuva de Fogo'], ['frostNova', 'Nevasca'], ['enrage', 'Fúria'],
  ['iceRain', 'Chuva de Gelo'], ['meteor', 'Meteoro'], ['acidRain', 'Chuva Ácida'], ['lightning', 'Relâmpago'],
];

/** Miniatura do inimigo: frame parado da spritesheet, arte estática ou cor. */
export function thumb(spriteId: string, tint: string, size = THUMB): string {
  const ch = manifest.characters[spriteId];
  const src = ch?.source;
  if (ch?.image) return `<img src="${ch.image}" alt="" style="max-width:${size}px;max-height:${size}px;image-rendering:pixelated">`;
  if (src?.kind === 'spritesheet') {
    const f = ch.animations.idle?.frames[0] ?? 0;
    const k = Math.min(size / src.frameWidth, size / src.frameHeight);
    // ponytail: assume sheet em 1 linha (verdade p/ monstros e golem)
    return `<div style="width:${src.frameWidth * k}px;height:${src.frameHeight * k}px;overflow:hidden">`
      + `<div style="width:${src.frameWidth}px;height:${src.frameHeight}px;background:url(${src.file}) -${f * src.frameWidth}px 0;`
      + `transform:scale(${k});transform-origin:0 0;image-rendering:pixelated"></div></div>`;
  }
  return `<div style="width:28px;height:28px;background:${tint}"></div>`;
}

export function mountDevLabPanel(core: GameCore): void {
  const btn = document.createElement('button');
  btn.className = 'devlab-toggle';
  btn.textContent = 'LAB';
  btn.title = 'Campo de treino (dev)';

  const panel = document.createElement('div');
  panel.className = 'devlab';
  panel.hidden = true;
  const enemies = Object.values(ENEMIES).sort((a, b) => Number(!!a.boss) - Number(!!b.boss) || a.name.localeCompare(b.name));
  panel.innerHTML = `
    <div class="devlab-head"><b>CAMPO DE TREINO</b><button data-act="exit">Sair</button></div>
    <div class="devlab-opts">
      <label><input type="checkbox" data-opt="infiniteHp"> Vida infinita</label>
      <label><input type="checkbox" data-opt="heroAttacks"> Herói ataca</label>
      <label><input type="checkbox" data-opt="enemiesAttack"> Inimigos atacam</label>
      <label><input type="checkbox" data-opt="heroWalks"> Herói anda</label>
    </div>
    <div class="devlab-actions">Vel. movimento:
      ${[0, 50, 100, 200, 300].map((p) => `<button data-move="${p}">+${p}%</button>`).join('')}
    </div>
    <div class="devlab-actions">
      <button data-act="roster">Roster (1 de cada golpe)</button>
      <button data-act="ranged">Só ranged</button>
      <button data-act="kill">Matar todos</button>
    </div>
    <details class="devlab-specials" open><summary>Especiais de chefão</summary>
      <div class="devlab-actions">${SPECIALS.map(([k, n]) => `<button data-special="${k}">${n}</button>`).join('')}</div>
      <div class="devlab-msg muted"></div>
    </details>
    <input class="devlab-filter" placeholder="filtrar nome / tipo de ataque">
    <div class="devlab-grid">
      ${enemies.map((e) => `
        <button class="devlab-enemy" data-id="${e.id}" data-q="${(e.name + ' ' + e.id + ' ' + e.attack + (e.ranged ? ' ranged' : '')).toLowerCase()}"
          title="${e.id} · ${e.attack}${e.ranged ? ' (ranged)' : ''}">
          <span class="devlab-thumb">${thumb(e.spriteId, e.tint)}</span>
          <span class="devlab-name">${e.name}</span>
          <span class="devlab-kind${e.ranged ? ' ranged' : ''}">${e.ranged && e.attack !== 'ranged' ? 'ranged·' : ''}${e.attack}</span>
        </button>`).join('')}
    </div>`;
  // botão LAB só no dev; em produção o campo de treino abre pelo Mapa
  document.body.append(panel);
  if (import.meta.env.DEV) document.body.append(btn);

  // tela de dev dos itens (items.html): só no npm run dev, que é onde ela grava
  if (import.meta.env.DEV) {
    const items = document.createElement('button');
    items.className = 'devlab-toggle devlab-items';
    items.textContent = 'ITENS';
    items.title = 'Tela de dev dos itens';
    items.addEventListener('click', () => { location.href = './items.html'; });
    document.body.append(items);

    const mons = document.createElement('button');
    mons.className = 'devlab-toggle devlab-monsters';
    mons.textContent = 'MONSTROS';
    mons.title = 'Tela de dev dos monstros';
    mons.addEventListener('click', () => { location.href = './monsters.html'; });
    document.body.append(mons);

    // gerar baús (caem na pilha com física): hover no botão mostra a lista em cima
    const wrap = document.createElement('div');
    wrap.className = 'devlab-chests';
    const chests = document.createElement('button');
    chests.className = 'devlab-toggle';
    chests.textContent = 'BAÚS';
    chests.title = 'Gerar baús (dev)';
    const menu = document.createElement('div');
    menu.className = 'devlab-chest-menu';
    const PRESETS: [string, [string, number][]][] = [
      ['+5 comuns', [['common', 5]]],
      ['+3 raros', [['rare', 3]]],
      ['+1 lendário', [['legendary', 1]]],
      ['+20 mix', [['common', 14], ['rare', 6]]],
    ];
    menu.innerHTML = PRESETS.map(([label], i) => `<button class="devlab-toggle" data-i="${i}">${label}</button>`).join('')
      + '<button class="devlab-toggle" data-trinca="1" title="Baú lendário com as 3 faixas iguais (70% Épica, 30% Lendária)">Trinca (teste)</button>';
    const drop = (core as unknown as { dropChest(k: string, ev: unknown[]): void }).dropChest.bind(core);
    menu.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-trinca]')) { core.devTrincaChest(); return; }
      const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
      if (i === undefined) return;
      for (const [kind, n] of PRESETS[Number(i)][1]) for (let k = 0; k < n; k++) drop(kind, []);
    });
    wrap.append(menu, chests);
    document.body.append(wrap);
  }

  const opts = panel.querySelectorAll<HTMLInputElement>('[data-opt]');
  const sync = (): void => {
    for (const cb of opts) cb.checked = !!core.labOpts[cb.dataset.opt as BoolOpt];
  };
  for (const cb of opts) {
    cb.addEventListener('change', () => { core.labOpts[cb.dataset.opt as BoolOpt] = cb.checked; });
  }

  // o painel segue a fase: aparece no campo de treino (entrou pelo botão ou
  // pelo Mapa) e some ao sair por qualquer caminho
  const follow = (): void => {
    panel.hidden = !core.inLab();
    if (!panel.hidden) sync();
  };
  setInterval(follow, 250);
  btn.addEventListener('click', () => { if (core.inLab()) core.exitDevLab(); else core.enterDevLab(); follow(); });

  panel.addEventListener('click', (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act],[data-id],[data-special],[data-move]');
    if (!el) return;
    if (el.dataset.move) {
      core.labSetMoveBonus(Number(el.dataset.move));
      core.labOpts.heroWalks = true;
      return;
    }
    if (el.dataset.special) {
      // sem chefão em campo: chama um (o golpe sai quando ele chegar)
      const ok = core.labSpecial(el.dataset.special as BossSpecial);
      if (!ok) core.labSpawn('boss_void_demon');
      panel.querySelector('.devlab-msg')!.textContent = ok ? '' : 'Nenhum chefão em campo: chamei o Demônio do Vazio, clique de novo quando ele chegar.';
    } else if (el.dataset.id) core.labSpawn(el.dataset.id);
    else if (el.dataset.act === 'roster') core.labSpawnRoster();
    else if (el.dataset.act === 'ranged') enemies.filter((e) => e.ranged).forEach((e) => core.labSpawn(e.id));
    else if (el.dataset.act === 'kill') core.labKillAll();
    else if (el.dataset.act === 'exit') { core.exitDevLab(); follow(); }
  });

  const filter = panel.querySelector<HTMLInputElement>('.devlab-filter')!;
  filter.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    for (const b of panel.querySelectorAll<HTMLElement>('.devlab-enemy')) b.hidden = !!q && !b.dataset.q!.includes(q);
  });

  // "testar no jogo" da tela de dev dos monstros: index.html?lab=<id>&role=normal|elite|boss
  const qs = new URLSearchParams(location.search);
  const labId = qs.get('lab');
  if (labId && ENEMIES[labId]) {
    core.enterDevLab();
    core.labOpts.heroAttacks = true;
    const role = qs.get('role');
    core.labSpawn(labId, role === 'normal' || role === 'elite' || role === 'boss' ? role : undefined);
    history.replaceState(null, '', location.pathname);
  }

  follow();
}
