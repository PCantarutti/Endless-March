// ─────────────────────────────────────────────────────────────────────────────
// Tela de dev dos monstros (monsters.html, só no `npm run dev`).
// Lista todos os monstros, edita atributos, tamanho e ajuste fino do sprite,
// onde cada um nasce, o chefe de cada fase e as ondas montadas à mão, e mostra
// vida/dano reais por fase contra o herói do save (tempo pra matar/morrer).
// A prévia é o jogo de verdade: GameCore no Campo de treino + BattleScene
// (fundo, escala, projéteis, especiais e caminhada iguais aos do jogo).
// Grava em src/data/monsterData.json (POST pro plugin do vite.config.ts); o
// jogo lê o arquivo novo no próximo reload. O save do jogador só é LIDO.
// ─────────────────────────────────────────────────────────────────────────────

import '@fontsource/vt323';
import '@fontsource/press-start-2p';
import './itemEditor.css';
import './monsterEditor.css';
import { MONSTER_DATA as data, eliteKey, SUMMON_DEFAULT, type SpriteTune, type SummonRule } from '../data/monsterData';
import { ENEMIES, BASE_STATS, type EnemyDef, type EditableStat, type Weapon } from '../data/enemies';
import { BIOMES, BASE_POOLS, BASE_BOSSES, applyMonsterSpawns } from '../data/biomes';
import { manifest, BASE_SCALE, eliteScale, applySpriteTune } from '../assets/manifest';
import { getStageDef, stageLabel, waveCountFor, firstStageOfBiome, STAGES_PER_BIOME, STANDARD_TOTAL } from '../core/stageGen';
import { proceduralEnemyHp, proceduralEnemyDamage, bossMultiplier, mitigate } from '../core/formulas';
import type { AttackKind, BossSpecial } from '../core/types';
import { BALANCE } from '../config/balance';
import { SPECIAL_BASE, specialCfg, specialMult } from '../data/specials';
import type { SpecialCfg, SpecialStatus } from '../data/monsterData';
import { GameCore } from '../core/GameCore';
import { SaveManager } from '../save/save';
import { createGame } from '../game/Game';
import { setMuted } from '../ui/audio';
import { thumb } from '../ui/devLabPanel';
import { spriteFixEvent, spriteFixHtml } from './spriteFix';
import monsterSheets from '../assets/monsters.json';

type Role = 'normal' | 'elite' | 'boss';
type View = 'monsters' | 'chiefs' | 'stages' | 'curve' | 'specials';

const ATTACKS: AttackKind[] = ['melee', 'ranged', 'aoe', 'buff', 'poison', 'bleed', 'stun', 'shield', 'deathExplode', 'burn', 'chill'];
const SPECIALS: [BossSpecial, string][] = [
  ['slam', 'Golpe Esmagador'], ['quake', 'Terremoto'], ['summon', 'Invocação'], ['drain', 'Dreno Vital'],
  ['plague', 'Praga'], ['inferno', 'Chuva de Fogo'], ['frostNova', 'Nevasca'], ['enrage', 'Fúria'],
  ['iceRain', 'Chuva de Gelo'], ['meteor', 'Meteoro'], ['acidRain', 'Chuva Ácida'], ['lightning', 'Relâmpago'],
];
/** botões "No cavaleiro" da prévia: aplica o efeito pra ver e ouvir */
const HERO_FX: [kind: 'poison' | 'bleed' | 'burn' | 'chill' | 'stun' | 'shield' | 'heroShield' | 'dodge', label: string, title: string][] = [
  ['poison', 'Veneno', 'aplica veneno no cavaleiro'], ['bleed', 'Sangramento', 'aplica sangramento no cavaleiro'],
  ['burn', 'Queimadura', 'aplica queimadura no cavaleiro'], ['chill', 'Congelar', 'aplica congelamento no cavaleiro'],
  ['stun', 'Atordoar', 'atordoa o cavaleiro'], ['dodge', 'Esquiva', 'o cavaleiro esquiva de um golpe'],
  ['heroShield', 'Escudo', 'bolha de escudo no cavaleiro (só visual: no jogo o escudo é de monstro)'],
  ['shield', 'Escudo no monstro', 'escudo no 1º monstro em campo'],
];
const WEAPON_NAMES: Record<Weapon, string> = { blunt: 'pancada', sword: 'espada', dagger: 'adaga' };
const ROLE_NAMES: Record<Role, string> = { normal: 'normal', elite: 'mini-chefe', boss: 'chefão' };

const all = (): EnemyDef[] => Object.values(ENEMIES);
const byName = (): EnemyDef[] => all().sort((a, b) => a.name.localeCompare(b.name));
const biomeName = (id: string): string => BIOMES.find((b) => b.id === id)?.name ?? id;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const opt = (v: string, label: string, cur: string): string => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
const scaleOf = (e: EnemyDef): number => manifest.characters[e.spriteId]?.scale ?? 1;
const roleOf = (en: { isBoss?: boolean; elite?: boolean }): Role => (en.isBoss ? 'boss' : en.elite ? 'elite' : 'normal');
const fmtS = (s: number): string => (!isFinite(s) ? '∞' : s < 10 ? `${s.toFixed(1)}s` : s < 600 ? `${Math.round(s)}s` : `${(s / 60).toFixed(0)}min`);
/** biomas onde o comum nasce (efetivo) ou onde o chefão é o chefe */
const biomesOf = (e: EnemyDef): string[] =>
  BIOMES.filter((b) => (e.boss ? b.bossId === e.id : b.enemyPool.includes(e.id))).map((b) => b.id);
const baseBiomesOf = (id: string): string[] => BIOMES.filter((b) => BASE_POOLS[b.id].includes(id)).map((b) => b.id);
const stageKeyOf = (stage: number): string => { const d = getStageDef(stage); return eliteKey(d.biomeId, d.local); };

// ── jogo da prévia (o save só é lido: storage sem escrita) ──────────────────
const readOnly = { getItem: (k: string) => localStorage.getItem(k), setItem: () => {}, removeItem: () => {} };
const load = new SaveManager(readOnly).load();
const core = new GameCore(load.ok ? load.data.state : undefined);
const heroLevel = core.state.hero.level;
const heroStage = core.state.progress.stage;
core.state.settings.speed = 1;
setMuted(true);

// ── estado ──────────────────────────────────────────────────────────────────
const ui = {
  q: '', biome: 'all', kind: 'all' as 'all' | 'common' | 'boss',
  sel: 'boss_goblin_king',
  view: 'monsters' as View,
  /** prévia */
  pvBiome: '', compare: '', role: 'boss' as Role, walkIn: false, heroAttacks: false, enemiesAttack: true, sound: false, summons: true,
  /** menus recolhíveis do painel abertos (sobrevivem ao redesenho) */
  open: new Set<string>(),
  wave: null as null | { stage: number; wave: number },
  /** chefe aberto pela aba "Chefes de fase": prévia mostra só ele, no fundo dessa fase */
  chief: null as null | { stage: number; wave: number },
  /** fase de referência dos números reais (null = 1ª fase onde aparece) */
  refStage: null as number | null,
  /** aba Fases: fase aberta no editor de ondas */
  edStage: 1,
  /** herói usado nas contas (começa no herói do save) */
  hero: {
    damage: Math.round(core.getStats().damage), aps: +core.getStats().attackSpeed.toFixed(2),
    crit: +(core.getStats().critChance * 100).toFixed(1), critMult: +core.getStats().critMult.toFixed(2),
    hp: Math.round(core.getStats().maxHp), armor: Math.round(core.getStats().armor), dodge: +(core.getStats().dodge * 100).toFixed(1),
  },
};

// ── gravação (debounce) ─────────────────────────────────────────────────────
let saveTimer = 0;
function save(): void {
  setStatus('editando…', '');
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    try {
      const r = await fetch('/__dev/monster-data', { method: 'POST', body: JSON.stringify(data) });
      if (!r.ok) throw new Error(await r.text());
      setStatus('salvo em src/data/monsterData.json', 'ok');
    } catch (e) {
      setStatus(`erro ao salvar: ${e instanceof Error ? e.message : e}`, 'err');
    }
  }, 350);
}
function setStatus(text: string, cls: string): void {
  const el = document.getElementById('status');
  if (el) { el.textContent = text; el.className = `status ${cls}`; }
}

// ── aplicar edições (JSON só guarda o que difere do padrão) ─────────────────
function setScale(e: EnemyDef, v: number): void {
  const def = manifest.characters[e.spriteId];
  if (!def || !(v > 0)) return;
  def.scale = v;
  if (v === BASE_SCALE[e.spriteId]) delete data.scale[e.id]; else data.scale[e.id] = v;
}
function setStat(e: EnemyDef, k: EditableStat, v: unknown): void {
  (e as unknown as Record<string, unknown>)[k] = v;
  const st = { ...data.stats[e.id], [k]: v };
  if (JSON.stringify(v ?? null) === JSON.stringify(BASE_STATS[e.id][k] ?? null)) delete st[k];
  if (Object.keys(st).length) data.stats[e.id] = st; else delete data.stats[e.id];
}
function setTune(e: EnemyDef, patch: Partial<SpriteTune>): void {
  const t: SpriteTune = { ...data.sprite[e.id], ...patch };
  if (!t.offsetY) delete t.offsetY;
  if (!t.flipX) delete t.flipX;
  if (!t.bodyW) delete t.bodyW;
  if (!t.bodyH) delete t.bodyH;
  if (Object.keys(t).length) data.sprite[e.id] = t; else delete data.sprite[e.id];
  applySpriteTune(e.id);
}
function setSpawn(e: EnemyDef, patch: Partial<Record<'from' | 'to' | 'waveFrom' | 'waveTo', number | undefined>> & { biomes?: string[] }): void {
  const r = { ...data.spawn[e.id], ...patch };
  if (r.biomes && [...r.biomes].sort().join() === baseBiomesOf(e.id).sort().join()) delete r.biomes;
  if (!r.from || r.from <= 1) delete r.from;
  if (!r.to || r.to >= STAGES_PER_BIOME) delete r.to;
  if (!r.waveFrom || r.waveFrom <= 1) delete r.waveFrom;
  if (!r.waveTo) delete r.waveTo;
  if (Object.keys(r).length) data.spawn[e.id] = r; else delete data.spawn[e.id];
  applyMonsterSpawns();
}
function setBoss(biomeId: string, bossId: string): void {
  if (bossId === BASE_BOSSES[biomeId]) delete data.bosses[biomeId]; else data.bosses[biomeId] = bossId;
  applyMonsterSpawns();
}

// ── números reais: vida/dano na fase e tempo de luta contra o herói ─────────
function scaled(e: EnemyDef, stage: number, role: Role): { hp: number; dmg: number } {
  const m = bossMultiplier(role === 'boss', role === 'elite');
  return { hp: Math.round(proceduralEnemyHp(e.hp, stage) * m.hp), dmg: Math.round(proceduralEnemyDamage(e.damage, stage) * m.dmg) };
}
/** dano por segundo do herói nesse monstro (armadura, esquiva e crítico médios) */
function heroDps(e: EnemyDef): number {
  const h = ui.hero;
  const hit = mitigate(h.damage, e.armor) * (1 + (h.crit / 100) * (h.critMult - 1)) * (1 - e.dodge);
  return Math.max(0.001, hit * h.aps);
}
/** dano por segundo do monstro no herói (crítico de inimigo = ×1.8) */
function enemyDps(e: EnemyDef, dmg: number): number {
  const h = ui.hero;
  return Math.max(0.001, mitigate(dmg, h.armor) * (1 + e.critChance * 0.8) * (1 - h.dodge / 100) / e.attackInterval);
}
function fight(e: EnemyDef, stage: number, role: Role): { hp: number; dmg: number; kill: number; die: number } {
  const s = scaled(e, stage, role);
  return { ...s, kill: s.hp / heroDps(e), die: ui.hero.hp / enemyDps(e, s.dmg) };
}

// ── onde aparece (varre a 1ª volta de todos os biomas) ──────────────────────
interface Hit { stage: number; waves: number[]; elite: boolean; boss: boolean }
function appearances(id: string): Hit[] {
  const out: Hit[] = [];
  for (let s = 1; s <= STANDARD_TOTAL; s++) {
    const def = getStageDef(s);
    const h: Hit = { stage: s, waves: [], elite: false, boss: false };
    def.waves.forEach((w, i) => {
      for (const en of w.enemies) {
        if (en.typeId !== id) continue;
        if (!h.waves.includes(i + 1)) h.waves.push(i + 1);
        if (en.elite) h.elite = true;
        if (en.isBoss) h.boss = true;
      }
    });
    if (h.waves.length) out.push(h);
  }
  return out;
}

// ── prévia: inimigos no Campo de treino ─────────────────────────────────────
function lineup(): { id: string; role: Role }[] {
  if (ui.wave) {
    const w = getStageDef(ui.wave.stage).waves[ui.wave.wave - 1];
    if (w) return w.enemies.map((en) => ({ id: en.typeId, role: roleOf(en) }));
    ui.wave = null;
  }
  const list = [{ id: ui.sel, role: ui.role }];
  if (ui.compare && ENEMIES[ui.compare]) list.push({ id: ui.compare, role: 'normal' as Role });
  return list;
}
function previewBiome(): string {
  if (ui.pvBiome) return ui.pvBiome;
  if (ui.wave) return getStageDef(ui.wave.stage).biomeId;
  if (ui.chief) return getStageDef(ui.chief.stage).biomeId;
  const e = ENEMIES[ui.sel];
  return (e && (biomesOf(e)[0] ?? baseBiomesOf(e.id)[0])) || BIOMES[0].id;
}
let snapTimer = 0;
/** recria os inimigos da prévia (toda edição de tamanho/sprite passa aqui) */
function restartPreview(): void {
  Object.assign(core.labOpts, { heroAttacks: ui.heroAttacks, enemiesAttack: ui.enemiesAttack, summons: ui.summons, infiniteHp: true, heroWalks: false });
  core.labClear();
  core.labSetBiome(previewBiome());
  for (const { id, role } of lineup()) core.labSpawn(id, role);
  clearTimeout(snapTimer);
  // sem "entrar andando": já põe cada um no lugar onde pararia (no próximo frame, depois das views antigas sumirem)
  if (!ui.walkIn) snapTimer = window.setTimeout(() => core.labSnap(), 50);
}

// ── HTML: grade de monstros ─────────────────────────────────────────────────
function visible(e: EnemyDef): boolean {
  const q = ui.q.trim().toLowerCase();
  return (!q || `${e.name} ${e.id} ${e.attack}`.toLowerCase().includes(q))
    && (ui.kind === 'all' || (ui.kind === 'boss') === !!e.boss)
    && (ui.biome === 'all' || biomesOf(e).includes(ui.biome));
}
const isTuned = (e: EnemyDef): boolean =>
  data.scale[e.id] !== undefined || !!data.stats[e.id] || !!data.spawn[e.id] || !!data.sprite[e.id] || data.eliteScale[e.id] !== undefined;

function monstersHtml(): string {
  const order = (e: EnemyDef): number => {
    const i = BIOMES.findIndex((b) => biomesOf(e).includes(b.id));
    return (i < 0 ? 99 : i) * 2 + (e.boss ? 1 : 0);
  };
  const list = all().filter(visible).sort((a, b) => order(a) - order(b));
  const cards = list.map((e) => {
    const bs = biomesOf(e);
    const warn = scaleOf(e) % 1 ? ' <span class="warn" title="escala não inteira">⚠</span>' : '';
    return `<button class="card mcard${e.id === ui.sel ? ' sel' : ''}${isTuned(e) ? ' tuned' : ''}" data-sel="${e.id}" title="${e.id}">
      <span class="mthumb">${thumb(e.spriteId, e.tint)}</span>
      <span class="cap"><b>${esc(e.name)}</b>${e.boss ? ' <span class="tag">CHEFÃO</span>' : ''}<br>
        ♥ ${e.hp} · ⚔ ${e.damage} · ×${scaleOf(e)}${warn}<br>
        <span class="${bs.length ? '' : 'bad'}">${bs.length ? bs.map(biomeName).join(', ') : 'não aparece'}</span></span></button>`;
  });
  return `<div class="row-info">${list.length} monstros <span class="dim">· borda dourada = monstro com ajuste · ⚠ = escala não inteira</span></div>
    <div class="cards mcards">${cards.join('') || '<p class="dim">nada com esses filtros</p>'}</div>`;
}

/** <select> com todos os monstros: os do bioma primeiro, depois chefões e o resto */
function monsterSelect(attr: string, cur: string, biomeId: string, emptyLabel: string): string {
  const pool = BIOMES.find((b) => b.id === biomeId)?.enemyPool ?? [];
  const group = (label: string, list: EnemyDef[]): string =>
    list.length ? `<optgroup label="${label}">${list.map((x) => opt(x.id, x.name, cur)).join('')}</optgroup>` : '';
  const sorted = byName();
  return `<select ${attr}>${emptyLabel ? opt('', emptyLabel, cur) : ''}
    ${group(`Deste bioma (${biomeName(biomeId)})`, pool.map((id) => ENEMIES[id]).filter(Boolean))}
    ${group('Chefões', sorted.filter((x) => x.boss))}
    ${group('Outros biomas', sorted.filter((x) => !x.boss && !pool.includes(x.id)))}</select>`;
}

// ── HTML: chefes de fase ────────────────────────────────────────────────────
function chiefsHtml(): string {
  return BIOMES.filter((b) => ui.biome === 'all' || b.id === ui.biome).map((b) => {
    const first = firstStageOfBiome(BIOMES.indexOf(b));
    const cells: string[] = [];
    for (let local = 1; local <= STAGES_PER_BIOME; local++) {
      const stage = first + local - 1;
      const def = getStageDef(stage);
      const key = eliteKey(b.id, local);
      const manual = !!data.waves[key];
      const w = def.waves.length;
      const chiefs = def.waves[w - 1].enemies.filter((x) => x.elite || x.isBoss);
      const chief = chiefs[0];
      const e = chief && ENEMIES[chief.typeId];
      const role: Role = chief ? roleOf(chief) : 'normal';
      const fixed = data.elites[key] ?? '';
      const f = e ? fight(e, stage, role) : null;
      const sc = e ? (role === 'elite' ? eliteScale(e.spriteId) : scaleOf(e)) : 0;
      const on = (ui.chief ?? ui.wave)?.stage === stage;
      cells.push(`<div class="ecell${on ? ' sel' : ''}${fixed || manual ? ' tuned' : ''}${role === 'boss' ? ' eboss' : ''}">
        ${e && f ? `<button class="ebtn" data-chief="${stage}:${w}" data-id="${e.id}" data-role="${role}" title="ver o chefe na prévia (a onda inteira fica num botão embaixo da prévia)">
          <span class="mthumb">${thumb(e.spriteId, e.tint)}</span>
          <b>${stageLabel(stage)}</b> ${esc(e.name)}${chiefs.length > 1 ? ` +${chiefs.length - 1}` : ''}<br>
          <span class="dim">♥ ${f.hp} · ⚔ ${f.dmg} · ×${+sc.toFixed(2)}</span><br>
          <span class="${f.die < f.kill ? 'bad' : 'dim'}">mata em ${fmtS(f.kill)} · morre em ${fmtS(f.die)}</span></button>`
        : `<button class="ebtn" data-edstage="${stage}"><b>${stageLabel(stage)}</b><br><span class="dim">sem chefe</span></button>`}
        ${manual
          ? `<button class="chip" data-edstage="${stage}">ondas à mão: editar</button>`
          : monsterSelect(`data-elite-pick="${key}"`, fixed, b.id, local === STAGES_PER_BIOME ? `chefão do bioma (${ENEMIES[b.bossId]?.name ?? b.bossId})` : 'sorteado')}
      </div>`);
    }
    return `<h4>${b.name}</h4><div class="elites">${cells.join('')}</div>`;
  }).join('') + `<p class="dim">Qualquer monstro pode ser chefe de qualquer fase: chefão escolhido numa fase 1–14 vem como chefão (com especiais).
    Pra mais de um chefe na fase, use "Fases" (ondas à mão). Tempos contra o herói do painel "Herói" (aproximados, 1 contra 1).</p>`;
}

// ── HTML: ondas à mão ───────────────────────────────────────────────────────
function stagesHtml(): string {
  const def = getStageDef(ui.edStage);
  const key = stageKeyOf(ui.edStage);
  const manual = data.waves[key];
  const b = BIOMES.find((x) => x.id === def.biomeId)!;
  const first = firstStageOfBiome(BIOMES.indexOf(b));
  const picker = `<div class="stagepick">
    <select data-ed-biome>${BIOMES.map((x) => opt(x.id, x.name, b.id)).join('')}</select>
    ${Array.from({ length: STAGES_PER_BIOME }, (_, i) => {
      const s = first + i;
      return `<button class="chip${s === ui.edStage ? ' on' : ''}${data.waves[eliteKey(b.id, i + 1)] ? ' tunedchip' : ''}" data-edstage="${s}">${stageLabel(s)}</button>`;
    }).join('')}</div>`;
  const total = def.waves.reduce((a, w) => a + w.enemies.reduce((t, en) => {
    const e = ENEMIES[en.typeId];
    return t + (e ? fight(e, ui.edStage, roleOf(en)).kill : 0);
  }, 0), 0);
  const n = def.waves.length;
  const rows = def.waves.map((w, wi) => `<div class="waverow" ${manual ? `data-wrow="${wi}"` : ''}>
      ${manual ? `<span class="grip" draggable="true" title="arraste pra mudar a onda de lugar">⠿</span>
        <span class="wmove"><button data-wmove="${wi}:-1" ${wi ? '' : 'disabled'} title="subir">▲</button><button data-wmove="${wi}:1" ${wi < n - 1 ? '' : 'disabled'} title="descer">▼</button></span>` : ''}
      <b class="wn">Onda ${wi + 1}</b>
      ${w.enemies.map((en, ei) => {
        const e = ENEMIES[en.typeId];
        if (!e) return '';
        const role = roleOf(en);
        return `<span class="wen r-${role}">
          <span class="wthumb">${thumb(e.spriteId, e.tint)}</span>${esc(e.name)}
          ${manual ? `<select data-wrole="${wi}:${ei}">${(['normal', 'elite', 'boss'] as Role[]).map((r) => opt(r, ROLE_NAMES[r], role)).join('')}</select>
            <button data-wdel="${wi}:${ei}" title="tirar">✕</button>` : role !== 'normal' ? `<span class="tag">${ROLE_NAMES[role]}</span>` : ''}
        </span>`;
      }).join('')}
      ${manual ? monsterSelect(`data-wadd="${wi}"`, '', b.id, '+ monstro') + `<button data-wdup="${wi}" title="duplicar logo abaixo">⧉</button><button data-wdelwave="${wi}">✕ onda</button>` : ''}
      <button data-wave="${ui.edStage}:${wi + 1}">▶ prévia</button>
    </div>`).join('');
  return `${picker}
    <div class="row-info"><b>${stageLabel(ui.edStage)}</b>&nbsp;${b.name} · ${def.waves.length} ondas ·
      herói limpa em ~${fmtS(total)}
      ${manual
        ? '<span class="tag">ONDAS À MÃO</span> <button data-act="waddwave">+ onda</button> <button data-act="wreset">voltar ao gerado</button>'
        : '<span class="dim">· geradas pela fase (sorteio)</span> <button data-act="wedit">Editar à mão (copia estas ondas)</button>'}</div>
    ${rows}
    <p class="dim">Ondas à mão substituem as geradas dessa fase em todas as voltas do ciclo. O mini-chefe/chefão é quem tiver o papel marcado (pode ter vários).
      Fase 15 continua contando como fase de chefão (baú lendário).</p>`;
}
/** move a onda `from` para a posição `to` (índices na lista atual) */
function moveWave(from: number, to: number): void {
  editWaves((ws) => {
    if (from === to || to < 0 || to >= ws.length) return;
    ws.splice(to, 0, ws.splice(from, 1)[0]);
  });
}

function editWaves(fn: (w: { enemies: { typeId: string; isBoss?: boolean; elite?: boolean }[] }[]) => void): void {
  const key = stageKeyOf(ui.edStage);
  const waves = data.waves[key];
  if (!waves) return;
  fn(waves);
  data.waves[key] = waves.filter((w) => w.enemies.length);
  if (!data.waves[key].length) delete data.waves[key];
}

// ── HTML: curva de dificuldade ──────────────────────────────────────────────
function curveHtml(): string {
  const stages = Array.from({ length: STANDARD_TOTAL }, (_, i) => i + 1)
    .filter((s) => ui.biome === 'all' || getStageDef(s).biomeId === ui.biome);
  const pts = stages.map((s) => {
    const def = getStageDef(s);
    let clear = 0, chiefKill = 0, chiefDie = Infinity;
    def.waves.forEach((w) => w.enemies.forEach((en) => {
      const e = ENEMIES[en.typeId];
      if (!e) return;
      const f = fight(e, s, roleOf(en));
      clear += f.kill;
      if (en.elite || en.isBoss) { chiefKill = Math.max(chiefKill, f.kill); chiefDie = Math.min(chiefDie, f.die); }
    }));
    return { s, clear, chiefKill, chiefDie };
  });
  const W = 1200, H = 320, L = 50, R = 10, T = 14, B = 26;
  const lo = 0.1, hi = 10000;
  const x = (i: number): number => L + (i + 0.5) * ((W - L - R) / pts.length);
  const y = (v: number): number => {
    const c = Math.min(hi, Math.max(lo, v));
    return T + (1 - (Math.log10(c) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (H - T - B);
  };
  const line = (k: 'clear' | 'chiefKill' | 'chiefDie', cls: string): string =>
    `<polyline class="${cls}" fill="none" points="${pts.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ')}"/>`;
  const grid = [0.1, 1, 10, 60, 600, 3600].map((v) =>
    `<line class="gl" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="gt" x="${L - 4}" y="${y(v) + 4}" text-anchor="end">${fmtS(v)}</text>`).join('');
  const seps = pts.map((p, i) => (getStageDef(p.s).local === 1
    ? `<line class="sep" x1="${x(i) - 3}" x2="${x(i) - 3}" y1="${T}" y2="${H - B}"/><text class="gt" x="${x(i)}" y="${H - 8}">${biomeName(getStageDef(p.s).biomeId)}</text>` : '')).join('');
  const danger = pts.map((p, i) => (p.chiefDie < p.chiefKill
    ? `<rect class="danger" x="${x(i) - 4}" y="${T}" width="8" height="${H - T - B}"/>` : '')).join('');
  const hover = pts.map((p, i) => `<rect class="hov" data-curve="${p.s}" x="${x(i) - 5}" y="${T}" width="10" height="${H - T - B}">
      <title>${stageLabel(p.s)} · limpar ${fmtS(p.clear)} · matar o chefe ${fmtS(p.chiefKill)} · chefe mata o herói em ${fmtS(p.chiefDie)}</title></rect>`).join('');
  return `<div class="row-info">Curva da 1ª volta contra o herói do painel "Herói" (escala log). Faixa vermelha = o chefe mata o herói antes de morrer.
      Passe o mouse numa fase; clique pra abrir as ondas dela.</div>
    <svg class="curve" viewBox="0 0 ${W} ${H}">${grid}${danger}${seps}
      ${line('clear', 'c-clear')}${line('chiefKill', 'c-kill')}${line('chiefDie', 'c-die')}${hover}</svg>
    <div class="legend"><span class="k c-clear">━ limpar a fase inteira</span> <span class="k c-kill">━ matar o chefe</span>
      <span class="k c-die">━ chefe mata o herói</span></div>`;
}

// ── HTML: painel do monstro ─────────────────────────────────────────────────
function num(attr: string, v: number | undefined, min: number, max: number, step: number, ph = ''): string {
  return `<input type="number" ${attr} min="${min}" max="${max}" step="${step}" value="${v ?? ''}" placeholder="${ph}">`;
}
const differs = (e: EnemyDef, k: EditableStat): boolean => JSON.stringify(e[k] ?? null) !== JSON.stringify(BASE_STATS[e.id][k] ?? null);

function scaleWarn(v: number, attr: string): string {
  return v % 1 ? `<div class="warn">⚠ escala não inteira (×${v}): pixels desiguais. <button data-round="${attr}">arredondar p/ ×${Math.max(1, Math.round(v))}</button></div>` : '';
}

function detailHtml(): string {
  const e = ENEMIES[ui.sel];
  if (!e) return '<p class="dim">Clique num monstro.</p>';
  const sc = scaleOf(e);
  const ch = manifest.characters[e.spriteId];
  const anim = ch?.source.kind === 'spritesheet';
  const artW = anim ? ch.hitbox.w : e.size.w, artH = anim ? ch.hitbox.h : e.size.h;
  const bodyW = ch?.body?.w ?? artW, bodyH = ch?.body?.h ?? artH;
  const hero = manifest.characters['hero.knight'];
  const b = BASE_STATS[e.id];
  const r = data.spawn[e.id] ?? {};
  const t = data.sprite[e.id] ?? {};
  const mine = biomesOf(e);
  const hits = appearances(e.id);
  const ref = ui.refStage ?? hits[0]?.stage ?? 1;
  const es = eliteScale(e.spriteId);
  const sheetId = e.spriteId.replace(/^enemy\./, ''); // public/assets/monsters/<id>.png

  const where = e.boss
    ? `<div class="dim">Chefão da 15ª fase de cada bioma marcado. Para tirar de um bioma, marque outro chefão nele (ou escolha o chefe em "Chefes de fase").</div>
       <div class="biomes">${BIOMES.map((x) => `<label><input type="checkbox" data-boss-biome="${x.id}" ${mine.includes(x.id) ? 'checked disabled' : ''}>
         ${x.name} <span class="dim">(${ENEMIES[x.bossId]?.name ?? x.bossId})</span></label>`).join('')}</div>`
    : `<div class="biomes">${BIOMES.map((x) => `<label><input type="checkbox" data-biome="${x.id}" ${mine.includes(x.id) ? 'checked' : ''}> ${x.name}</label>`).join('')}</div>
       <div class="ranges">
         <label>Fase do bioma de ${num('data-spawn="from"', r.from ?? 1, 1, STAGES_PER_BIOME, 1)} até ${num('data-spawn="to"', r.to ?? STAGES_PER_BIOME, 1, STAGES_PER_BIOME, 1)}</label>
         <label>Onda de ${num('data-spawn="waveFrom"', r.waveFrom ?? 1, 1, BALANCE.stages.maxWaves, 1)} até ${num('data-spawn="waveTo"', r.waveTo, 1, BALANCE.stages.maxWaves, 1, 'todas')}</label>
       </div>
       <div class="dim">Na 1ª volta, fase 1 tem ${waveCountFor(1, 0)} ondas e a 14 tem ${waveCountFor(14, 0)}; o mini-chefe sai da última. Se nenhum monstro do bioma puder nascer numa onda, ela usa o bioma inteiro.</div>`;

  const hitsHtml = hits.map((h) => h.waves.map((w) => {
    const on = ui.wave?.stage === h.stage && ui.wave.wave === w;
    const def = getStageDef(h.stage);
    const last = w === def.waves.length;
    const label = `${stageLabel(h.stage)}·${w}${h.boss && last ? '★' : h.elite && last ? '♦' : ''}`;
    return `<button class="chip${on ? ' on' : ''}" data-wave="${h.stage}:${w}" title="fase ${stageLabel(h.stage)} (${biomeName(def.biomeId)}), onda ${w} de ${def.waves.length}">${label}</button>`;
  }).join('')).join('');

  const realRows = (['normal', 'elite', 'boss'] as Role[]).map((role) => {
    const f = fight(e, ref, role);
    return `<tr><td>${ROLE_NAMES[role]}</td><td>${f.hp.toLocaleString('pt-BR')}</td><td>${f.dmg.toLocaleString('pt-BR')}</td>
      <td>${fmtS(f.kill)}</td><td class="${f.die < f.kill ? 'bad' : ''}">${fmtS(f.die)}</td></tr>`;
  }).join('');

  const fld = (k: EditableStat, label: string, input: string, shown: string): string =>
    `<label class="fld${differs(e, k) ? ' chg' : ''}"><span>${label}</span>${input}<small>${differs(e, k) ? `padrão ${shown}` : '&nbsp;'}</small></label>`;
  const role: Role = e.boss ? 'boss' : ui.role;
  return `<header class="mhead">
      <div class="mpic ${e.boss ? 'r-legendary' : 'r-common'}"><span class="frame">${thumb(e.spriteId, e.tint)}</span></div>
      <div class="mtitle">
        <h3>${esc(e.name)}${e.boss ? ' <span class="tag">chefão</span>' : ''}</h3>
        <div class="mid">${e.id} · ${e.attack}${e.ranged ? ', de longe' : ''}</div>
        <div class="mstats">
          <span class="st hp" title="vida base">♥ ${e.hp.toLocaleString('pt-BR')}</span>
          <span class="st dmg" title="dano base">⚔ ${e.damage.toLocaleString('pt-BR')}</span>
          <span class="st spd" title="tempo entre ataques">${String(e.attackInterval).replace('.', ',')}s</span>
          <span class="st sc" title="escala do sprite">×${sc}</span>
        </div>
      </div>
    </header>
    <div class="mactions">
      <a class="btnlink primary" href="./index.html?lab=${e.id}&role=${role}" target="_blank" title="abre o jogo numa aba nova, no Campo de treino">Testar no jogo como ${ROLE_NAMES[role]}</a>
      <button data-act="reset" title="volta todos os ajustes deste monstro ao padrão">Resetar ajustes</button>
    </div>

    <h4>Atributos</h4>
    <p class="hint">Valores base, antes da escala por fase. Campo dourado mudou do padrão.</p>
    <div class="fields">
      ${fld('hp', 'Vida', num('data-stat="hp"', e.hp, 0, 1e9, 1), String(b.hp))}
      ${fld('damage', 'Dano', num('data-stat="damage"', e.damage, 0, 1e9, 1), String(b.damage))}
      ${fld('attackInterval', 'Ataque a cada (s)', num('data-stat="attackInterval"', e.attackInterval, 0.1, 30, 0.1), String(b.attackInterval))}
      ${fld('speed', 'Velocidade', num('data-stat="speed"', e.speed, 0, 500, 1), String(b.speed))}
      ${fld('armor', 'Armadura', num('data-stat="armor"', e.armor, 0, 1e6, 1), String(b.armor))}
      ${fld('dodge', 'Esquiva %', num('data-stat="dodge" data-pct', +(e.dodge * 100).toFixed(1), 0, 95, 1), `${b.dodge * 100}`)}
      ${fld('critChance', 'Crítico %', num('data-stat="critChance" data-pct', +(e.critChance * 100).toFixed(1), 0, 100, 1), `${b.critChance * 100}`)}
      ${fld('attack', 'Tipo de ataque', `<select data-stat="attack">${ATTACKS.map((a) => opt(a, a, e.attack)).join('')}</select>`, b.attack)}
      ${fld('weapon', 'Som do golpe', `<select data-stat="weapon">${(['blunt', 'sword', 'dagger'] as const).map((w) => opt(w, WEAPON_NAMES[w], e.weapon ?? 'blunt')).join('')}</select>`, WEAPON_NAMES[b.weapon ?? 'blunt'])}
      ${fld('ranged', 'Distância', `<span class="ck"><input type="checkbox" data-stat="ranged" ${e.ranged ? 'checked' : ''}> ataca de longe</span>`, b.ranged ? 'sim' : 'não')}
    </div>

    <h4>Especiais</h4>
    ${e.boss ? '' : '<p class="hint">Só saem quando ele vem como chefão.</p>'}
    <div class="chips">${SPECIALS.map(([k, n]) => `<label class="chipck"><input type="checkbox" data-special="${k}" ${e.specials?.includes(k) ? 'checked' : ''}>${n}</label>`).join('')}</div>
    ${specialMultHtml(e, ref)}
    ${e.specials?.includes('summon') ? summonHtml(e) : ''}

    <h4>Luta na fase ${num('data-ref', ref, 1, STANDARD_TOTAL, 1)} <span class="dim">${stageLabel(ref)}</span></h4>
    <p class="hint">Contra o herói de "Herói das contas", 1 contra 1. Vermelho: o herói perde.</p>
    <table class="tbl real"><tr><th>como</th><th>vida</th><th>dano</th><th>herói mata em</th><th>mata o herói em</th></tr>${realRows}</table>

    ${fold('sprite', 'Sprite', `×${sc}${e.boss ? '' : ` · mini-chefe ×${+es.toFixed(2)}`}${data.sprite[e.id] || data.scale[e.id] !== undefined ? ' · <span class="gold">ajustado</span>' : ''}${sc % 1 ? ' · ⚠' : ''}`, `
    <label class="sl">Tamanho (escala) <span class="dim">· padrão ×${BASE_SCALE[e.spriteId]}</span>
      <span class="slrow"><input type="range" min="0.5" max="8" step="0.25" value="${sc}" data-scale>${num('data-scale', sc, 0.1, 20, 0.05)}</span></label>
    ${scaleWarn(sc, 'scale')}
    ${e.boss ? '' : `<label class="sl">Tamanho como mini-chefe <span class="dim" id="es-note">· ${data.eliteScale[e.id] !== undefined ? 'próprio' : `padrão (escala × 1.3)`}</span>
      <span class="slrow"><input type="range" min="0.5" max="10" step="0.25" value="${+es.toFixed(2)}" data-escale>${num('data-escale', +es.toFixed(2), 0.1, 20, 0.05)}</span></label>
      ${scaleWarn(+es.toFixed(2), 'escale')}`}
    <label class="sl">Subir/descer na tela (px) <span class="dim">· + desce, − sobe</span>
      <span class="slrow"><input type="range" min="-60" max="60" step="1" value="${t.offsetY ?? 0}" data-tune="offsetY">${num('data-tune="offsetY"', t.offsetY ?? 0, -200, 200, 1)}</span></label>
    <div class="stats">
      <label><input type="checkbox" data-tune="flipX" ${t.flipX ? 'checked' : ''}> espelhar (arte virada pro lado errado)</label>
    </div>
    <div class="stats">
      <label>Corpo L ${num('data-tune="bodyW"', bodyW, 1, 500, 1)}</label>
      <label>A ${num('data-tune="bodyH"', bodyH, 1, 500, 1)}</label>
      <span class="dim">px da arte (padrão ${artW}×${artH}) · barra de vida e distância de combate</span>
    </div>
    <div class="dim">Corpo na tela: ${Math.round(bodyW * sc)}×${Math.round(bodyH * sc)} px
      (herói: ${Math.round(hero.hitbox.w * (hero.scale ?? 1))}×${Math.round(hero.hitbox.h * (hero.scale ?? 1))})</div>
    `)}

    ${sheetId in monsterSheets ? fold('pixel', 'Reconstruir sprite', `${(monsterSheets as Record<string, { res?: number }>)[sheetId].res ? 'reconstruído' : 'original'}`,
      spriteFixHtml('monster', sheetId)) : ''}

    ${fold('where', 'Onde aparece', mine.length ? mine.map(biomeName).join(', ') : '<span class="bad">nenhum bioma</span>', where)}
    <h4>Fases e ondas (1ª volta) <span class="dim">· ${hits.length} fases · clique p/ ver a onda na prévia · ♦ mini-chefe ★ chefão</span></h4>
    <div class="hits">${hitsHtml || '<span class="bad">não aparece em nenhuma fase</span>'}</div>`;
}

/** menu recolhível do painel (fechado por padrão; ui.open lembra quem está aberto) */
function fold(key: string, title: string, info: string, body: string, cls = 'fold'): string {
  return `<details class="${cls}" data-fold="${key}" ${ui.open.has(key) ? 'open' : ''}>
    <summary><b>${title}</b>${info ? ` <span class="dim">· ${info}</span>` : ''}</summary>${body}</details>`;
}

/** especial Invocação: quem, quantos por vez e limite de lacaios vivos */
function summonHtml(e: EnemyDef): string {
  const r = data.summon[e.id] ?? {};
  const ids = (r.ids ?? []).filter((id) => ENEMIES[id]);
  const info = `${ids.length ? `${ids.length} na lista` : 'sorteio do bioma'} · ${r.count ?? SUMMON_DEFAULT.count} por vez · até ${r.max ?? SUMMON_DEFAULT.max} vivos`;
  return fold('summon', 'Invocação', info, `
    <div class="sumlist">${ids.length
      ? ids.map((id, i) => `<span class="wen"><span class="wthumb">${thumb(ENEMIES[id].spriteId, ENEMIES[id].tint)}</span>${esc(ENEMIES[id].name)}
          <button data-sumdel="${i}" title="tirar">✕</button></span>`).join('')
      : '<span class="dim">sorteia do bioma da fase (padrão)</span>'}
      ${monsterSelect('data-sumadd', '', biomesOf(e)[0] ?? BIOMES[0].id, '+ monstro')}</div>
    <div class="stats">
      <label>Quantos por vez ${num('data-sumnum="count"', r.count ?? SUMMON_DEFAULT.count, 1, 20, 1)}</label>
      <label>Só invoca com menos de ${num('data-sumnum="max"', r.max ?? SUMMON_DEFAULT.max, 1, 50, 1)} lacaios vivos</label>
    </div>
    <div class="dim">Cada invocação sorteia da lista (repita um monstro pra ele sair mais). Lacaio nasce como monstro normal da fase.
      Ligue "invocações" na barra da prévia e clique em Invocação pra ver.</div>`, 'summon');
}
function setSummon(e: EnemyDef, patch: Partial<SummonRule>): void {
  const r: SummonRule = { ...data.summon[e.id], ...patch };
  if (!r.ids?.length) delete r.ids;
  if (!r.count || r.count === SUMMON_DEFAULT.count) delete r.count;
  if (!r.max || r.max === SUMMON_DEFAULT.max) delete r.max;
  if (Object.keys(r).length) data.summon[e.id] = r; else delete data.summon[e.id];
}

// ── especiais: valores padrão (aba) e multiplicador por monstro (painel) ────
const STATUS_NAMES: Record<SpecialStatus['type'], string> = { poison: 'veneno', bleed: 'sangramento', burn: 'queimadura', chill: 'congelar', stun: 'atordoar' };
const specialName = (k: BossSpecial): string => SPECIALS.find(([x]) => x === k)?.[1] ?? k;

/** guarda só o que difere do padrão */
function setSpecial(k: BossSpecial, cfg: SpecialCfg): void {
  const base = SPECIAL_BASE[k];
  const diff: Partial<SpecialCfg> = {};
  for (const f of Object.keys(cfg) as (keyof SpecialCfg)[]) {
    if (JSON.stringify(cfg[f]) !== JSON.stringify(base[f])) (diff as Record<string, unknown>)[f] = cfg[f];
  }
  if (Object.keys(diff).length) data.specials[k] = diff; else delete data.specials[k];
}

/** resumo do especial com um dano de referência (o do chefão) */
function specialSummary(k: BossSpecial, dmg: number, m = 1): string {
  const c = specialCfg(k);
  const f = (v: number): string => Math.round(v).toLocaleString('pt-BR');
  const parts: string[] = [];
  if (c.hits && c.hit) parts.push(`${c.hits}× ${f(dmg * c.hit * m)} = ${f(dmg * c.hit * m * c.hits)}`);
  for (const st of c.status) {
    if (st.pct !== undefined) {
      const ticks = Math.max(1, Math.floor(st.duration / st.tick));
      parts.push(`${STATUS_NAMES[st.type]} ${f(Math.max(1, dmg * st.pct * m))}×${ticks}`);
    } else parts.push(`${STATUS_NAMES[st.type]} ${st.type === 'chill' ? `${st.power}%` : ''} ${st.duration}s`);
  }
  if (c.heal) parts.push(`cura ${Math.round(c.heal * 100)}% do dano`);
  if (k === 'enrage') parts.push(`+${f(dmg * (c.buffPct ?? 0) * m)} dano, ataque ×${c.speedMult}`);
  return parts.join(' · ') || '—';
}

function specialsHtml(): string {
  const users = (k: BossSpecial): string => all().filter((x) => x.specials?.includes(k)).map((x) => x.name).join(', ') || 'nenhum';
  const n = (attr: string, v: number | undefined, step: number, w = 64): string =>
    `<input type="number" ${attr} step="${step}" min="0" value="${v ?? ''}" style="width:${w}px">`;
  const rows = SPECIALS.map(([k, name]) => {
    const c = specialCfg(k);
    const changed = !!data.specials[k];
    if (k === 'summon') {
      return `<tr><td><b>${name}</b></td><td colspan="5" class="dim">sem dano: quem/quantos/limite ficam no painel de cada monstro</td><td class="dim">${users(k)}</td></tr>`;
    }
    const main = k === 'enrage'
      ? `<td colspan="3">+dano ${n(`data-sp="${k}:buffPct" data-pct`, Math.round((c.buffPct ?? 0) * 100), 5)}% ·
           intervalo de ataque × ${n(`data-sp="${k}:speedMult"`, c.speedMult, 0.05)} ·
           dispara abaixo de ${n(`data-sp="${k}:hpBelow" data-pct`, Math.round((c.hpBelow ?? 0) * 100), 5)}% de vida</td>`
      : `<td>${n(`data-sp="${k}:hit"`, c.hit, 0.05)}</td><td>${n(`data-sp="${k}:hits"`, c.hits, 1, 48)}</td>
         <td>${n(`data-sp="${k}:dodge" data-pct`, Math.round(c.dodge * 100), 5, 56)}%${k === 'drain' ? ` · cura ${n(`data-sp="${k}:heal" data-pct`, Math.round((c.heal ?? 0) * 100), 10, 56)}%` : ''}</td>`;
    const status = k === 'enrage' ? '<td class="dim">—</td>' : `<td>${c.status.map((st, i) => `<div class="sprow">
        <select data-spst="${k}:${i}:type">${(Object.keys(STATUS_NAMES) as SpecialStatus['type'][]).map((t) => opt(t, STATUS_NAMES[t], st.type)).join('')}</select>
        ${st.type === 'chill' || st.type === 'stun'
          ? (st.type === 'chill' ? `${n(`data-spst="${k}:${i}:power"`, st.power, 5, 48)}% lento` : '')
          : `${n(`data-spst="${k}:${i}:pct" data-pct`, Math.round((st.pct ?? 0) * 100), 5, 48)}% do dano a cada ${n(`data-spst="${k}:${i}:tick"`, st.tick, 0.1, 48)}s`}
        por ${n(`data-spst="${k}:${i}:duration"`, st.duration, 0.1, 48)}s <button data-spdel="${k}:${i}" title="tirar">✕</button></div>`).join('')}
        <button data-spadd="${k}">+ status</button></td>`;
    return `<tr class="${changed ? 'tunedrow' : ''}"><td><b>${name}</b>${changed ? ` <button data-spreset="${k}" title="voltar ao padrão">↺</button>` : ''}</td>
      ${main}${status}<td class="dim">${users(k)}<br><span class="sum">dano 100: ${specialSummary(k, 100)}</span></td></tr>`;
  }).join('');
  return `<div class="row-info">Valores padrão dos golpes especiais (todo chefão que tem o especial usa estes).
      O dano é sempre relativo ao dano do chefão naquela fase. No painel de cada monstro dá pra multiplicar o dano de um especial só pra ele.
      Linha dourada = mudou do padrão (↺ volta).</div>
    <table class="tbl sptbl"><tr><th>especial</th><th>× dano por golpe</th><th>golpes</th><th>esquiva vale</th><th>status no herói</th><th>quem usa · exemplo</th></tr>${rows}</table>`;
}

/** painel do monstro: multiplicador de dano de cada especial que ele tem */
function specialMultHtml(e: EnemyDef, ref: number): string {
  const ks = (e.specials ?? []).filter((k) => k !== 'summon');
  if (!ks.length) return '';
  const dmg = scaled(e, ref, 'boss').dmg;
  const changed = ks.filter((k) => specialMult(e.id, k) !== 1).length;
  // menu recolhido por padrão: clica no título pra abrir (não polui o painel)
  return `<details class="smult" data-fold="smult" ${ui.open.has('smult') ? 'open' : ''}>
    <summary><b>Dano dos especiais (×padrão)</b> <span class="dim">· ${ks.length} especiais${changed ? ` · <span class="gold">${changed} alterado${changed > 1 ? 's' : ''}</span>` : ''}</span></summary>
    <div class="dim">Exemplo na fase ${stageLabel(ref)} como chefão (dano ${dmg.toLocaleString('pt-BR')}):</div>
    ${ks.map((k) => {
      const m = specialMult(e.id, k);
      return `<div class="smrow${m !== 1 ? ' on' : ''}"><b>${specialName(k)}</b>
        × <input type="number" data-smult="${k}" step="0.05" min="0" value="${m}" style="width:64px">
        <span class="dim">${specialSummary(k, dmg, m)}</span></div>`;
    }).join('')}
    <div class="dim">Valores padrão de cada especial: aba "Especiais (valores padrão)".</div></details>`;
}

function heroHtml(): string {
  const h = ui.hero;
  const f = (k: keyof typeof h, label: string, step: number): string =>
    `<label>${label} <input type="number" data-hero="${k}" step="${step}" min="0" value="${h[k]}"></label>`;
  return `<details class="heropanel"><summary>Herói das contas <span class="dim">(do save: nível ${heroLevel}, fase ${stageLabel(heroStage)}) · DPS base ${Math.round(h.damage * h.aps)}</span></summary>
    <div class="stats">${f('damage', 'Dano', 1)}${f('aps', 'Ataques/s', 0.05)}${f('crit', 'Crítico %', 1)}${f('critMult', 'Mult. crítico', 0.1)}
      ${f('hp', 'Vida', 1)}${f('armor', 'Armadura', 1)}${f('dodge', 'Esquiva %', 1)}</div>
    <div class="dim">Mude pra simular outro herói (não mexe no save).</div></details>`;
}

function previewControlsHtml(): string {
  const e = ENEMIES[ui.sel];
  const lu = lineup();
  const bossOnField = lu.some((x) => x.role === 'boss');
  const sp = bossOnField ? (ENEMIES[lu.find((x) => x.role === 'boss')!.id]?.specials ?? []) : [];
  const tog = (k: 'walkIn' | 'enemiesAttack' | 'heroAttacks' | 'summons' | 'sound', label: string): string =>
    `<label class="tog"><input type="checkbox" data-pv="${k}" ${ui[k] ? 'checked' : ''}>${label}</label>`;
  return `<div class="pvbar">
    <div class="grp">
      <select data-pv="biome" title="cenário da prévia">${opt('', 'Cenário do monstro', ui.pvBiome)}${BIOMES.map((b) => opt(b.id, `Cenário: ${b.name}`, ui.pvBiome)).join('')}</select>
      ${ui.wave
        ? `<b class="ctx">Onda ${stageLabel(ui.wave.stage)}·${ui.wave.wave}</b><button data-act="solo">Mostrar só ${esc(e?.name ?? '')}</button>`
        : `${ui.chief ? `<b class="ctx">Chefe de ${stageLabel(ui.chief.stage)}</b><button data-wave="${ui.chief.stage}:${ui.chief.wave}">Ver a onda inteira</button>` : ''}
           <select data-pv="role" title="como ele entra na prévia">${(['normal', 'elite', 'boss'] as Role[]).map((r) => opt(r, `Como ${ROLE_NAMES[r]}`, ui.role)).join('')}</select>
           <select data-pv="compare" title="põe outro monstro do lado pra comparar o tamanho">${opt('', 'Comparar com…', ui.compare)}${byName().filter((x) => x.id !== ui.sel).map((x) => opt(x.id, x.name, ui.compare)).join('')}</select>`}
      <button data-act="restart" title="tira todos e chama de novo">Recomeçar</button>
    </div>
    <div class="grp toggles">
      ${tog('enemiesAttack', 'Monstros atacam')}${tog('heroAttacks', 'Herói ataca')}${tog('walkIn', 'Entrar andando')}${tog('summons', 'Invocações')}${tog('sound', 'Som')}
    </div>
    <div class="grp hfx"><span class="glabel">No cavaleiro</span>
      ${HERO_FX.map(([k, n, t]) => `<button data-hfx="${k}" title="${t}">${n}</button>`).join('')}
    </div>
    ${sp.length ? `<div class="grp fire"><span class="glabel">Disparar</span>${sp.map((k) => `<button data-fire="${k}">${SPECIALS.find(([x]) => x === k)?.[1] ?? k}</button>`).join('')}</div>` : ''}
  </div>`;
}

// ── render ──────────────────────────────────────────────────────────────────
const root = document.getElementById('editor')!;
root.innerHTML = `<header class="top">
    <h1>Monstros <span class="dim">(dev)</span></h1>
    <span id="status" class="status">${import.meta.env.DEV ? 'pronto' : 'só funciona no npm run dev'}</span>
    <nav class="links"><a href="./items.html">Itens</a><a href="./heroes.html">Heróis</a><a href="./index.html">Voltar ao jogo</a></nav>
  </header>
  <main class="body">
    <div class="mtop">
      <div class="pvcol"><div id="stage"></div><div id="pvbar"></div><div id="hero"></div></div>
      <aside class="side mside" id="detail"></aside>
    </div>
    <div class="tabbar">
      <nav class="tabs" role="tablist">
        <button role="tab" data-view="monsters">Monstros</button>
        <button role="tab" data-view="chiefs">Chefes de fase</button>
        <button role="tab" data-view="stages">Ondas à mão</button>
        <button role="tab" data-view="curve">Curva de dificuldade</button>
        <button role="tab" data-view="specials">Valores dos especiais</button>
      </nav>
      <div class="tabfilters">
        <input id="f-q" type="search" placeholder="Buscar nome, id ou ataque" aria-label="buscar monstro">
        <select data-f="biome" aria-label="bioma">${opt('all', 'Todos os biomas', 'all')}${BIOMES.map((b) => opt(b.id, b.name, '')).join('')}</select>
        <select data-f="kind" aria-label="tipo">${opt('all', 'Comuns e chefões', 'all')}${opt('common', 'Só comuns', '')}${opt('boss', 'Só chefões', '')}</select>
      </div>
    </div>
    <div id="grid" class="tabpanel" role="tabpanel"></div>
  </main>`;

function refreshCards(): void {
  const html = { monsters: monstersHtml, chiefs: chiefsHtml, stages: stagesHtml, curve: curveHtml, specials: specialsHtml }[ui.view]();
  document.getElementById('grid')!.innerHTML = html;
  for (const b of root.querySelectorAll<HTMLElement>('[data-view]')) {
    b.classList.toggle('on', b.dataset.view === ui.view);
    b.setAttribute('aria-selected', String(b.dataset.view === ui.view));
  }
  // filtros só onde agem: busca/tipo na grade de monstros, bioma também em chefes e curva
  const show = (sel: string, on: boolean): void => { (root.querySelector(sel) as HTMLElement).hidden = !on; };
  show('#f-q', ui.view === 'monsters');
  show('[data-f="kind"]', ui.view === 'monsters');
  show('[data-f="biome"]', ui.view === 'monsters' || ui.view === 'chiefs' || ui.view === 'curve');
}
function render(): void {
  refreshCards();
  document.getElementById('detail')!.innerHTML = detailHtml();
  document.getElementById('pvbar')!.innerHTML = previewControlsHtml();
  if (!document.getElementById('hero')!.innerHTML) document.getElementById('hero')!.innerHTML = heroHtml();
}
function refreshHeroSummary(): void {
  const s = root.querySelector('.heropanel summary .dim');
  if (s) s.textContent = `(do save: nível ${heroLevel}, fase ${stageLabel(heroStage)}) · DPS base ${Math.round(ui.hero.damage * ui.hero.aps)}`;
}
function selectMonster(id: string, role?: Role): void {
  const e = ENEMIES[id];
  if (!e) return;
  ui.sel = id; ui.compare = ''; ui.refStage = null; ui.chief = null;
  document.getElementById('detail')!.scrollTop = 0; // painel preso no topo: monstro novo começa do início
  ui.role = role ?? (e.boss ? 'boss' : 'normal');
}

// ── eventos ─────────────────────────────────────────────────────────────────
// abrir/fechar menu recolhível ('toggle' não borbulha: escuta na captura)
root.addEventListener('toggle', (ev) => {
  const d = ev.target as HTMLDetailsElement;
  if (!d.dataset?.fold) return;
  if (d.open) ui.open.add(d.dataset.fold); else ui.open.delete(d.dataset.fold);
}, true);

root.addEventListener('input', (ev) => {
  const el = ev.target as HTMLInputElement | HTMLSelectElement;
  const e = ENEMIES[ui.sel];
  if (el.id === 'f-q') { ui.q = el.value; refreshCards(); return; }
  if (el.dataset.hero) {
    (ui.hero as Record<string, number>)[el.dataset.hero] = Number(el.value) || 0;
    refreshHeroSummary();
    return; // contas atualizam no change (sem perder o foco a cada tecla)
  }
  if (!e) return;
  const twins = (attr: string): void => {
    for (const t of root.querySelectorAll<HTMLInputElement>(`[${attr}]`)) if (t !== el && t.type !== 'checkbox') t.value = el.value;
  };
  if (el.dataset.scale !== undefined) {
    setScale(e, Number(el.value)); twins('data-scale');
    save(); restartPreview();
  } else if (el.dataset.escale !== undefined) {
    if (Number(el.value) > 0) data.eliteScale[e.id] = Number(el.value);
    twins('data-escale');
    // o texto "próprio/padrão" só troca ao soltar (change → render): mudar durante o arraste mexia o layout
    save(); restartPreview();
  } else if (el.dataset.tune === 'offsetY') {
    setTune(e, { offsetY: Math.round(Number(el.value)) }); twins('data-tune="offsetY"');
    save(); restartPreview();
  }
});

document.addEventListener('spritefix:update', () => render());
root.addEventListener('change', (ev) => {
  const el = ev.target as HTMLInputElement | HTMLSelectElement;
  if (spriteFixEvent(el, render)) return;
  const chk = (el as HTMLInputElement).checked;
  const e = ENEMIES[ui.sel];
  if (el.dataset.f === 'biome') { ui.biome = el.value; refreshCards(); return; }
  if (el.dataset.f === 'kind') { ui.kind = el.value as typeof ui.kind; refreshCards(); return; }
  if (el.dataset.hero) { render(); return; }
  if (el.dataset.pv) {
    const k = el.dataset.pv;
    if (k === 'biome') ui.pvBiome = el.value;
    else if (k === 'compare') ui.compare = el.value;
    else if (k === 'role') ui.role = el.value as Role;
    else if (k === 'walkIn') ui.walkIn = chk;
    else if (k === 'sound') { ui.sound = chk; setMuted(!chk); return; }
    else if (k === 'enemiesAttack' || k === 'heroAttacks' || k === 'summons') { ui[k] = chk; core.labOpts[k] = chk; return; }
    render(); restartPreview();
    return;
  }
  if (el.dataset.edBiome !== undefined) {
    ui.edStage = firstStageOfBiome(BIOMES.findIndex((b) => b.id === el.value));
    refreshCards();
    return;
  }
  if (el.dataset.elitePick !== undefined) {
    if (el.value) data.elites[el.dataset.elitePick] = el.value; else delete data.elites[el.dataset.elitePick];
    save(); render(); restartPreview();
    return;
  }
  if (el.dataset.wadd !== undefined) {
    const wi = Number(el.dataset.wadd), id = el.value;
    if (!id) return;
    editWaves((ws) => ws[wi].enemies.push(ENEMIES[id]?.boss ? { typeId: id, isBoss: true } : { typeId: id }));
    save(); render();
    return;
  }
  if (el.dataset.wrole) {
    const [wi, ei] = el.dataset.wrole.split(':').map(Number);
    const role = el.value as Role;
    editWaves((ws) => { ws[wi].enemies[ei] = { typeId: ws[wi].enemies[ei].typeId, ...(role === 'boss' ? { isBoss: true } : role === 'elite' ? { elite: true } : {}) }; });
    save(); render();
    return;
  }
  if (el.dataset.ref !== undefined) {
    ui.refStage = Math.min(STANDARD_TOTAL, Math.max(1, Math.round(Number(el.value)) || 1));
    render();
    return;
  }
  if (!e) return;
  if (el.dataset.stat) {
    const k = el.dataset.stat as EditableStat;
    const v = k === 'attack' || k === 'weapon' ? el.value : k === 'ranged' ? chk
      : el.dataset.pct !== undefined ? Math.max(0, Number(el.value)) / 100 : Math.max(0, Number(el.value));
    setStat(e, k, v);
    save(); render(); restartPreview();
    return;
  }
  if (el.dataset.sumadd !== undefined) {
    if (el.value) setSummon(e, { ids: [...(data.summon[e.id]?.ids ?? []), el.value] });
    save(); render();
    return;
  }
  if (el.dataset.sp) {
    const [k, f] = el.dataset.sp.split(':') as [BossSpecial, keyof SpecialCfg];
    const v = Math.max(0, Number(el.value) || 0) / (el.dataset.pct !== undefined ? 100 : 1);
    setSpecial(k, { ...specialCfg(k), [f]: f === 'hits' ? Math.round(v) : v });
    save(); render();
    return;
  }
  if (el.dataset.spst) {
    const [k, i, f] = el.dataset.spst.split(':') as [BossSpecial, string, keyof SpecialStatus];
    const c = specialCfg(k);
    const status = c.status.map((x) => ({ ...x }));
    const st = status[Number(i)];
    if (f === 'type') {
      st.type = el.value as SpecialStatus['type'];
      // troca o jeito de medir a força: % do dano (DoT) ou fixo (congelar/atordoar)
      if (st.type === 'chill') { delete st.pct; st.power = st.power || 40; st.tick = 99; }
      else if (st.type === 'stun') { delete st.pct; st.power = 0; st.tick = 99; }
      else { delete st.power; st.pct = st.pct ?? 0.3; if (st.tick >= 99) st.tick = 1; }
    } else {
      (st as unknown as Record<string, number>)[f] = Math.max(0, Number(el.value) || 0) / (el.dataset.pct !== undefined ? 100 : 1);
    }
    setSpecial(k, { ...c, status });
    save(); render();
    return;
  }
  if (el.dataset.smult) {
    const k = el.dataset.smult;
    const v = Math.max(0, Number(el.value) || 0);
    const cur = { ...data.specialMult[e.id], [k]: v };
    if (v === 1) delete cur[k];
    if (Object.keys(cur).length) data.specialMult[e.id] = cur; else delete data.specialMult[e.id];
    save(); render();
    return;
  }
  if (el.dataset.sumnum) {
    setSummon(e, { [el.dataset.sumnum]: Math.max(1, Math.round(Number(el.value)) || 1) });
    save(); render();
    return;
  }
  if (el.dataset.special) {
    const cur = new Set(e.specials ?? []);
    if (chk) cur.add(el.dataset.special as BossSpecial); else cur.delete(el.dataset.special as BossSpecial);
    setStat(e, 'specials', SPECIALS.map(([k]) => k).filter((k) => cur.has(k)));
    save(); render();
    return;
  }
  if (el.dataset.tune && el.dataset.tune !== 'offsetY') {
    const k = el.dataset.tune as keyof SpriteTune;
    if (k === 'flipX') setTune(e, { flipX: chk });
    else {
      const ch = manifest.characters[e.spriteId];
      const art = ch?.source.kind === 'spritesheet' ? ch.hitbox : e.size;
      const v = Math.round(Number(el.value));
      // valor igual ao da arte = sem ajuste
      setTune(e, { [k]: v === (k === 'bodyW' ? art.w : art.h) ? undefined : v });
    }
    save(); render(); restartPreview();
    return;
  }
  if (el.dataset.scale !== undefined || el.dataset.escale !== undefined || el.dataset.tune === 'offsetY') {
    render(); // soltou o slider: atualiza avisos e textos
    return;
  }
  if (el.dataset.biome) {
    const cur = new Set(biomesOf(e));
    if (chk) cur.add(el.dataset.biome); else cur.delete(el.dataset.biome);
    setSpawn(e, { biomes: BIOMES.map((b) => b.id).filter((id) => cur.has(id)) });
  } else if (el.dataset.spawn) {
    const v = el.value === '' ? undefined : Math.round(Number(el.value));
    setSpawn(e, { [el.dataset.spawn]: v });
  } else if (el.dataset.bossBiome) {
    setBoss(el.dataset.bossBiome, e.id);
  } else return;
  ui.wave = null;
  save(); render(); restartPreview();
});

// arrastar onda (ondas à mão): solta em cima de outra onda → ocupa o lugar dela
let dragWave = -1;
root.addEventListener('dragstart', (ev) => {
  // só a alça ⠿ arrasta (os selects da linha continuam clicáveis)
  const row = (ev.target as HTMLElement).closest?.('.grip')?.closest<HTMLElement>('[data-wrow]');
  if (!row) return;
  dragWave = Number(row.dataset.wrow);
  row.classList.add('dragging');
  ev.dataTransfer?.setData('text/plain', row.dataset.wrow!);
  if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
});
root.addEventListener('dragover', (ev) => {
  const row = (ev.target as HTMLElement).closest<HTMLElement>('[data-wrow]');
  if (!row || dragWave < 0) return;
  ev.preventDefault();
  const to = Number(row.dataset.wrow);
  for (const r of root.querySelectorAll('.waverow')) r.classList.remove('drop-above', 'drop-below');
  if (to !== dragWave) row.classList.add(to < dragWave ? 'drop-above' : 'drop-below');
});
root.addEventListener('drop', (ev) => {
  const row = (ev.target as HTMLElement).closest<HTMLElement>('[data-wrow]');
  if (!row || dragWave < 0) return;
  ev.preventDefault();
  moveWave(dragWave, Number(row.dataset.wrow));
  dragWave = -1;
  save(); render();
});
root.addEventListener('dragend', () => {
  dragWave = -1;
  for (const r of root.querySelectorAll('.waverow')) r.classList.remove('dragging', 'drop-above', 'drop-below');
});

root.addEventListener('click', (ev) => {
  const target = ev.target as Element;
  const curve = target.closest<SVGElement>('[data-curve]');
  if (curve) { ui.edStage = Number(curve.dataset.curve); ui.view = 'stages'; refreshCards(); return; }
  const el = target.closest<HTMLElement>('button');
  if (!el) return;
  if (spriteFixEvent(el, render)) return;
  const e = ENEMIES[ui.sel];
  if (el.dataset.view) { ui.view = el.dataset.view as View; refreshCards(); return; }
  if (el.dataset.sel) { selectMonster(el.dataset.sel); ui.wave = null; render(); restartPreview(); return; }
  if (el.dataset.chief) {
    const [stage, wave] = el.dataset.chief.split(':').map(Number);
    selectMonster(el.dataset.id!, el.dataset.role as Role);
    // padrão: só o chefe (no papel e no fundo da fase); a onda inteira é um botão na barra da prévia
    ui.chief = { stage, wave }; ui.wave = null; ui.refStage = stage;
    render(); restartPreview();
    return;
  }
  if (el.dataset.edstage) { ui.edStage = Number(el.dataset.edstage); ui.view = 'stages'; refreshCards(); return; }
  if (el.dataset.wave) {
    const [stage, wave] = el.dataset.wave.split(':').map(Number);
    ui.wave = { stage, wave };
    render(); restartPreview();
    return;
  }
  if (el.dataset.hfx) {
    if (!core.labHeroEffect(el.dataset.hfx as (typeof HERO_FX)[number][0])) setStatus('escudo precisa de um monstro em campo', '');
    return;
  }
  if (el.dataset.fire) { core.labSpecial(el.dataset.fire as BossSpecial); return; }
  if (el.dataset.spadd) {
    const k = el.dataset.spadd as BossSpecial;
    const c = specialCfg(k);
    setSpecial(k, { ...c, status: [...c.status.map((x) => ({ ...x })), { type: 'poison', pct: 0.2, duration: 3, tick: 1 }] });
    save(); render();
    return;
  }
  if (el.dataset.spdel) {
    const [k, i] = el.dataset.spdel.split(':') as [BossSpecial, string];
    const c = specialCfg(k);
    setSpecial(k, { ...c, status: c.status.filter((_, j) => j !== Number(i)) });
    save(); render();
    return;
  }
  if (el.dataset.spreset) { delete data.specials[el.dataset.spreset]; save(); render(); return; }
  if (el.dataset.sumdel && e) {
    const ids = [...(data.summon[e.id]?.ids ?? [])];
    ids.splice(Number(el.dataset.sumdel), 1);
    setSummon(e, { ids });
    save(); render();
    return;
  }
  if (el.dataset.wdel) {
    const [wi, ei] = el.dataset.wdel.split(':').map(Number);
    editWaves((ws) => ws[wi].enemies.splice(ei, 1));
    save(); render();
    return;
  }
  if (el.dataset.wmove) {
    const [wi, d] = el.dataset.wmove.split(':').map(Number);
    moveWave(wi, wi + d);
    save(); render();
    return;
  }
  if (el.dataset.wdup) {
    const wi = Number(el.dataset.wdup);
    editWaves((ws) => ws.splice(wi + 1, 0, { enemies: ws[wi].enemies.map((x) => ({ ...x })) }));
    save(); render();
    return;
  }
  if (el.dataset.wdelwave) {
    editWaves((ws) => ws.splice(Number(el.dataset.wdelwave), 1));
    save(); render();
    return;
  }
  if (el.dataset.round && e) {
    if (el.dataset.round === 'scale') setScale(e, Math.max(1, Math.round(scaleOf(e))));
    else data.eliteScale[e.id] = Math.max(1, Math.round(eliteScale(e.spriteId)));
    save(); render(); restartPreview();
    return;
  }
  switch (el.dataset.act) {
    case 'solo': ui.wave = null; render(); restartPreview(); return;
    case 'restart': restartPreview(); return;
    case 'wedit': {
      // copia as ondas geradas como ponto de partida
      data.waves[stageKeyOf(ui.edStage)] = getStageDef(ui.edStage).waves.map((w) => ({ enemies: w.enemies.map((x) => ({ ...x })) }));
      save(); render();
      return;
    }
    case 'waddwave': {
      // onda nova começa com o 1º monstro do bioma (onda vazia não existe)
      const pool = BIOMES.find((b) => b.id === getStageDef(ui.edStage).biomeId)?.enemyPool ?? [];
      if (pool[0]) editWaves((ws) => ws.push({ enemies: [{ typeId: pool[0] }] }));
      save(); render();
      return;
    }
    case 'wreset': delete data.waves[stageKeyOf(ui.edStage)]; save(); render(); return;
    case 'reset': {
      if (!e) return;
      setScale(e, BASE_SCALE[e.spriteId]);
      for (const k of Object.keys(BASE_STATS[e.id]) as EditableStat[]) {
        const v = BASE_STATS[e.id][k];
        (e as unknown as Record<string, unknown>)[k] = Array.isArray(v) ? [...v] : v;
      }
      delete data.stats[e.id];
      delete data.spawn[e.id];
      delete data.sprite[e.id];
      delete data.eliteScale[e.id];
      delete data.summon[e.id];
      delete data.specialMult[e.id];
      applySpriteTune(e.id);
      for (const b of BIOMES) if (data.bosses[b.id] === e.id) delete data.bosses[b.id];
      applyMonsterSpawns();
      save(); render(); restartPreview();
    }
  }
});

render();
core.enterDevLab();
createGame('stage', core);
// a cena precisa de alguns frames pra carregar a arte antes do primeiro spawn
setTimeout(restartPreview, 400);
