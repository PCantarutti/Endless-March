// ─────────────────────────────────────────────────────────────────────────────
// Tela de dev dos itens (items.html, só no `npm run dev`).
// Edita src/data/itemData.json: atributos dos tipos, sets (bioma, raridades,
// bônus) e o ajuste de cada sprite no quadro (escala, posição, imagem).
// Todo valor digitado vale na hora aqui e é gravado no JSON (POST pro
// plugin do vite.config.ts); o jogo lê o arquivo novo no próximo reload.
// ─────────────────────────────────────────────────────────────────────────────

import '@fontsource/vt323';
import '@fontsource/press-start-2p';
import './itemEditor.css';
import itemData from '../data/itemData.json';
import type { ItemBaseDef, ArtTune } from '../data/items';
import { SET_MIN_RARITY, type SetDef } from '../data/sets';
import type { Rarity, Slot } from '../core/types';
import { RARITY_ORDER, SLOTS } from '../core/types';
import { BIOMES } from '../data/biomes';
import { mainStatValue } from '../core/items';
import { artTransform } from '../ui/pixelIcons';
import { spriteBust, spriteFixEvent, spriteFixHtml } from './spriteFix';

const data = itemData as unknown as {
  bases: ItemBaseDef[]; itemStats: Record<string, number>; level100: number; mainScale: Record<Rarity, number>;
  pctLevel100: number; pctScale: Record<Rarity, number>; homeBiomeWeight: number; sets: SetDef[]; art: Record<string, ArtTune>; names: Record<string, string>;
};
data.names ??= {};

const STATS: [string, string][] = [
  ['damage', 'Dano'], ['damagePct', 'Dano %'], ['hp', 'Vida'], ['armor', 'Armadura'], ['critChance', 'Crítico %'],
  ['critMult', 'Dano crítico %'], ['dodge', 'Esquiva %'], ['attackSpeed', 'Vel. ataque %'], ['lifeSteal', 'Roubo de vida %'],
  ['goldFind', 'Ouro %'], ['chestChance', 'Chance de baú %'], ['luck', 'Sorte'], ['moveSpeed', 'Vel. movimento %'],
  ['xpGain', 'XP %'], ['poisonRes', 'Res. veneno %'], ['burnRes', 'Res. fogo %'], ['chillRes', 'Res. gelo %'],
  ['bleedRes', 'Res. sangramento %'], ['stunRes', 'Res. atordoamento %'],
];
const SLOT_NAMES: Record<Slot | 'ring', string> = {
  weapon: 'Arma principal', offhand: 'Arma secundária', helm: 'Cabeça', chest: 'Peito', gloves: 'Mãos',
  boots: 'Pés', ring: 'Anel', ring1: 'Anel', ring2: 'Anel', amulet: 'Amuleto', bracelet: 'Bracelete',
};
const BASE_SLOTS: (Slot | 'ring')[] = [...SLOTS.filter((s) => !s.startsWith('ring')), 'ring'];
const RARITY_NAMES: Record<Rarity, string> = { common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };

// ── estado da tela ──────────────────────────────────────────────────────────
type Tab = 'sprites' | 'types' | 'sets';
const ui = {
  tab: 'sprites' as Tab,
  q: '', slot: 'all', set: 'all', art: 'all', rarity: 'all' as Rarity | 'all', stat: 'all',
  bg: 'legendary' as Rarity,
  sel: '' as string, // chave <set>_<art> do sprite aberto
  pvLevel: 100, // nível usado na prévia "valor por raridade"
  typesView: 'types' as 'types' | 'items', // aba Tipos: por tipo ou itens de cada set
  picked: new Set<string>(), // itens marcados (<set>_<base>) na visão por set
  visible: [] as string[], // itens listados na visão por set (p/ "selecionar todos")
};

const arts = (): string[] => [...new Set(data.bases.map((b) => b.art))];
const artName = (art: string): string => {
  const bs = data.bases.filter((b) => b.art === art);
  return bs.length > 1 ? (SLOT_NAMES[bs[0].slot] ?? art) : bs[0]?.name ?? art;
};
const setOf = (id: string): SetDef | undefined => data.sets.find((s) => s.id === id);
const file = (key: string): string => data.art[key]?.src ?? key;
const src = (key: string): string => `assets/items/${file(key)}.png${spriteBust('item', file(key))}`;
const sprite = (key: string, size: number): string =>
  `<img class="spr" data-key="${key}" src="${src(key)}" width="${size}" height="${size}" style="${artTransform(data.art[key])}" alt="">`;
const opt = (v: string, label: string, cur: string): string => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// ── gravação (debounce) ─────────────────────────────────────────────────────
let saveTimer = 0;
function save(): void {
  setStatus('editando…', '');
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    try {
      const r = await fetch('/__dev/item-data', { method: 'POST', body: JSON.stringify(data) });
      if (!r.ok) throw new Error(await r.text());
      setStatus('salvo em src/data/itemData.json', 'ok');
    } catch (e) {
      setStatus(`erro ao salvar: ${e instanceof Error ? e.message : e}`, 'err');
    }
  }, 350);
}
function setStatus(text: string, cls: string): void {
  const el = document.getElementById('status');
  if (el) { el.textContent = text; el.className = `status ${cls}`; }
}

// ── caminho "bases.3.base" → leitura/escrita no objeto ──────────────────────
function setPath(path: string, value: unknown): void {
  const keys = path.split('.');
  let o = data as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) {
    if (o[k] === undefined) o[k] = {};
    o = o[k] as Record<string, unknown>;
  }
  o[keys[keys.length - 1]] = value;
}

/** limpa ajustes padrão (scale 1, x/y 0) para o JSON só guardar o que muda */
function tidyArt(key: string): void {
  const t = data.art[key];
  if (!t) return;
  if (t.scale === 1) delete t.scale;
  if (!t.x) delete t.x;
  if (!t.y) delete t.y;
  if (!t.rot) delete t.rot;
  if (!t.src || t.src === key) delete t.src;
  if (!Object.keys(t).length) delete data.art[key];
}

// ── filtros ─────────────────────────────────────────────────────────────────
function matchesQ(...texts: string[]): boolean {
  const q = ui.q.trim().toLowerCase();
  return !q || texts.some((t) => t.toLowerCase().includes(q));
}
function setVisible(s: SetDef): boolean {
  return (ui.set === 'all' || s.id === ui.set)
    && (ui.rarity === 'all' || s.rarities.includes(ui.rarity))
    && (ui.stat === 'all' || s.bonuses.some((b) => b.stat === ui.stat) || ui.tab !== 'sets');
}
function baseVisible(b: ItemBaseDef): boolean {
  return (ui.slot === 'all' || b.slot === ui.slot)
    && (ui.art === 'all' || b.art === ui.art)
    && (ui.stat === 'all' || b.mainStat === ui.stat);
}

function filtersHtml(): string {
  return `<div class="tabfilters">
    <input id="f-q" type="search" placeholder="Buscar item, set ou tipo" aria-label="buscar" value="${esc(ui.q)}">
    <select data-f="slot">${opt('all', 'Todos os slots', ui.slot)}${BASE_SLOTS.map((s) => opt(s, SLOT_NAMES[s], ui.slot)).join('')}</select>
    <select data-f="art">${opt('all', 'Todos os tipos', ui.art)}${arts().map((a) => opt(a, artName(a), ui.art)).join('')}</select>
    <select data-f="set">${opt('all', 'Todos os sets', ui.set)}${data.sets.map((s) => opt(s.id, s.name, ui.set)).join('')}</select>
    <select data-f="rarity">${opt('all', 'Qualquer raridade', ui.rarity)}${RARITY_ORDER.map((r) => opt(r, `Cai em ${RARITY_NAMES[r]}`, ui.rarity)).join('')}</select>
    <select data-f="stat">${opt('all', 'Qualquer atributo', ui.stat)}${STATS.map(([k, l]) => opt(k, l, ui.stat)).join('')}</select>
    <button data-act="clear">Limpar filtros</button>
  </div>`;
}

// ── aba Sprites ─────────────────────────────────────────────────────────────
function spritesHtml(): string {
  const cards: string[] = [];
  const artsShown = arts().filter((a) => {
    const bs = data.bases.filter((b) => b.art === a);
    return bs.some(baseVisible);
  });
  for (const s of data.sets.filter(setVisible)) {
    for (const a of artsShown) {
      const key = `${s.id}_${a}`;
      if (!matchesQ(s.name, s.id, artName(a), a, data.names[key] ?? '')) continue;
      const tuned = data.art[key] ? ' tuned' : '';
      cards.push(`<button class="card r-${ui.bg}${key === ui.sel ? ' sel' : ''}${tuned}" data-sel="${key}" title="${esc(key)}">
        <span class="frame">${sprite(key, 64)}</span>
        <span class="cap"><b data-name="${key}">${esc(data.names[key] ?? artName(a))}</b><br>${esc(s.name)}</span></button>`);
    }
  }
  return `<div class="split">
    <div class="grid-wrap">
      <div class="row-info">${cards.length} sprites · fundo:
        ${RARITY_ORDER.map((r) => `<button class="chip r-${r} ${ui.bg === r ? 'on' : ''}" data-bg="${r}">${RARITY_NAMES[r]}</button>`).join('')}
        <span class="dim">· borda dourada = sprite com ajuste</span>
        <button data-act="reset-all" ${Object.keys(data.art).length ? '' : 'disabled'}>Resetar todos os ajustes (${Object.keys(data.art).length})</button></div>
      <div class="cards">${cards.join('') || '<p class="dim">nada com esses filtros</p>'}</div>
    </div>
    <aside class="side">${detailHtml()}</aside>
  </div>`;
}

function detailHtml(): string {
  if (!ui.sel) return '<p class="hint empty">Escolha um sprite na grade pra ajustar o tamanho, a posição e a imagem dele.</p>';
  const key = ui.sel;
  const [setId, ...rest] = key.split('_');
  const art = rest.join('_');
  const s = setOf(setId);
  const t = data.art[key] ?? {};
  const all = data.sets.flatMap((x) => arts().map((a) => `${x.id}_${a}`));
  const bases = data.bases.filter((b) => b.art === art);
  const slider = (field: 'scale' | 'x' | 'y' | 'rot', label: string, min: number, max: number, step: number, def: number): string => {
    const v = t[field] ?? def;
    return `<label class="sl"><span>${label}</span><span class="slrow">
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-art="${field}">
      <input type="number" min="${min}" max="${max}" step="${step}" value="${v}" data-art="${field}"></span></label>`;
  };
  return `<header class="ihead">
      <div class="pv big r-${ui.bg}">${sprite(key, 128)}</div>
      <div class="ititle">
        <h3>${esc(data.names[key] ?? artName(art))}</h3>
        <div class="mid">${esc(artName(art))} do set ${esc(s?.name ?? setId)}</div>
        <div class="mid mono">${key}.png${t.src ? ` → ${t.src}.png` : ''}</div>
        <div class="previews">${RARITY_ORDER.map((r) => `<div class="pv r-${r}" title="${RARITY_NAMES[r]}">${sprite(key, 40)}</div>`).join('')}</div>
      </div>
    </header>
    <label class="sl">Nome do item
      <input data-name-input value="${esc(data.names[key] ?? '')}" placeholder="${esc(`${artName(art)} ${s?.name ?? ''}`)}"></label>
    <h4>Ajuste no quadro</h4>
    <p class="hint">Tamanho, posição e inclinação do desenho dentro do slot.</p>
    ${slider('scale', 'Tamanho', 0.3, 2, 0.01, 1)}
    ${slider('x', 'Posição X (%)', -50, 50, 0.5, 0)}
    ${slider('y', 'Posição Y (%)', -50, 50, 0.5, 0)}
    ${slider('rot', 'Inclinação (graus)', -180, 180, 1, 0)}
    <label class="sl">Imagem deste set/tipo
      <select data-art="src">${all.map((k) => opt(k, k === key ? `${k} (padrão)` : k, t.src ?? key)).join('')}</select></label>
    <div class="btns">
      <button data-act="reset-art">Resetar ajuste</button>
      <button data-act="apply-type" title="copia tamanho, posição e inclinação">Copiar pra todos os sets deste tipo</button>
      <button data-act="apply-set" title="copia tamanho, posição e inclinação">Copiar pra todos os tipos deste set</button>
    </div>
    <h4>Set ${esc(s?.name ?? setId)}</h4>
    <div class="dim">Bioma: ${BIOMES.find((b) => b.id === s?.biome)?.name ?? s?.biome} · cai em: ${s?.rarities.map((r) => RARITY_NAMES[r]).join(', ') || 'nenhuma raridade'}</div>
    ${s?.bonuses.map((b) => `<div>${b.pieces} peças: ${STATS.find(([k]) => k === b.stat)?.[1] ?? b.stat} +${b.value}</div>`).join('') ?? ''}
    <button data-act="goto-set" data-id="${setId}">Editar set</button>
    <h4>Tipos que usam este sprite</h4>
    ${bases.map((b) => `<div>${esc(b.name)} <span class="dim">· ${STATS.find(([k]) => k === b.mainStat)?.[1]} comum Nv1 ${data.itemStats[`${setId}_${b.id}`]}</span></div>`).join('')}
    <button data-act="goto-type" data-id="${art}">Editar tipo</button>
    <h4>Reconstruir sprite <span class="dim mono">${file(key)}.png</span></h4>
    ${spriteFixHtml('item', file(key))}`;
}

// ── aba Tipos (bases) ───────────────────────────────────────────────────────
/** valores do principal por raridade (mesmo arredondamento do jogo) */
function previewVals(b: ItemBaseDef, set: string): string {
  return RARITY_ORDER.map((r) =>
    `<span class="t-${r}" title="${RARITY_NAMES[r]}">${mainStatValue(b, ui.pvLevel, r, set)}</span>`).join(' ');
}
/** redesenha todas as prévias visíveis (tipo ou item de set) */
function refreshPreviews(): void {
  for (const pv of root.querySelectorAll<HTMLElement>('[data-pv]')) {
    pv.innerHTML = previewVals(data.bases[Number(pv.dataset.pv)], pv.dataset.pvset!);
  }
  for (const lb of root.querySelectorAll('[data-pvlabel]')) lb.textContent = String(ui.pvLevel);
}

/** escalas globais + prévia de nível + troca de visualização (topo da aba) */
function scalesHtml(): string {
  return `<div class="scale">
      <b>Dano, vida e armadura</b> <span class="dim">· raridade (× o valor do comum)</span>
      ${RARITY_ORDER.map((r) => `<label class="chip r-${r}">${RARITY_NAMES[r]} ×
        <input type="number" step="0.05" min="0" data-num data-bind="mainScale.${r}" value="${data.mainScale[r]}"></label>`).join('')}
    </div>
    <div class="scale"><b>Escala por nível</b> <span class="dim">(linear)</span>
      Nível 100 = <input type="number" step="1" min="1" data-num data-bind="level100" value="${data.level100}"> × o nível 1
    </div>
    <div class="scale pct"><b>Atributos em % e sorte</b> <span class="dim">(escala suave, não usam as de cima)</span>
      Nível 100 = <input type="number" step="0.5" min="1" data-num data-bind="pctLevel100" value="${data.pctLevel100}"> × o nível 1 ·
      ${RARITY_ORDER.map((r) => `<label class="chip r-${r}">${RARITY_NAMES[r]} ×
        <input type="number" step="0.05" min="0" data-num data-bind="pctScale.${r}" value="${data.pctScale[r]}"></label>`).join('')}
    </div>
    <div class="scale"><b>Prévia no nível</b>
      <input type="range" min="1" max="100" step="1" value="${ui.pvLevel}" data-pvlevel>
      <input type="number" min="1" max="999" step="1" value="${ui.pvLevel}" data-pvlevel>
    </div>
    <div class="scale"><b>Ver</b>
      <button class="chip ${ui.typesView === 'types' ? 'on' : ''}" data-tview="types">Por tipo</button>
      <button class="chip ${ui.typesView === 'items' ? 'on' : ''}" data-tview="items">Itens de cada set</button>
      <span class="dim">· use o filtro de tipo para ver, por exemplo, todas as espadas</span>
    </div>`;
}

function typesHtml(): string {
  if (ui.typesView === 'items') return scalesHtml() + setItemsHtml();
  const shownSet = ui.set !== 'all' ? ui.set : data.sets[0].id;
  const rows = data.bases.map((b, i) => {
    if (!baseVisible(b) || !matchesQ(b.name, b.id, b.art)) return '';
    const p = `bases.${i}`;
    return `<tr>
      <td>${sprite(`${shownSet}_${b.art}`, 40)}</td>
      <td class="mono dim">${b.id}</td>
      <td><input data-bind="${p}.name" value="${esc(b.name)}"></td>
      <td><select data-bind="${p}.slot">${BASE_SLOTS.map((s) => opt(s, SLOT_NAMES[s], b.slot)).join('')}</select></td>
      <td><select data-bind="${p}.mainStat">${STATS.map(([k, l]) => opt(k, l, b.mainStat)).join('')}</select></td>
      <td><input type="number" step="0.01" min="0" data-ov="${shownSet}_${b.id}" value="${data.itemStats[`${shownSet}_${b.id}`] ?? 0}"></td>
      <td class="pvals" data-pv="${i}" data-pvset="${shownSet}">${previewVals(b, shownSet)}</td>
    </tr>`;
  }).join('');
  return `${scalesHtml()}
    <p class="dim">Mostrando os itens do set <b>${esc(setOf(shownSet)?.name ?? shownSet)}</b> ${ui.set === 'all' ? '(troque no filtro de set)' : ''}.
      É o mesmo valor da visão "Itens de cada set". Principal = comum Nv1 × escala do nível × escala da raridade. Mudanças valem para itens novos.</p>
    <table class="tbl"><thead><tr><th></th><th>id</th><th>Nome</th><th>Slot</th><th>Atributo principal</th>
      <th>Comum Nv1 · ${esc(setOf(shownSet)?.name ?? shownSet)}</th>
      <th>Valor por raridade (Nv <span data-pvlabel>${ui.pvLevel}</span>) · ${esc(setOf(shownSet)?.name ?? shownSet)}</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

/** sets na ordem do mapa (bioma); no mesmo bioma, o da espada mais fraca primeiro */
function setsByMap(): SetDef[] {
  const biomeIdx = (s: SetDef): number => {
    const i = BIOMES.findIndex((b) => b.id === s.biome);
    return i < 0 ? BIOMES.length : i;
  };
  const sword = (s: SetDef): number => data.itemStats[`${s.id}_espada`] ?? 0;
  return [...data.sets].sort((a, b) => biomeIdx(a) - biomeIdx(b) || sword(a) - sword(b));
}

/** uma linha por item de cada set: valor próprio do comum Nv1 + seleção em massa */
function setItemsHtml(): string {
  const sets = setsByMap().filter((s) => ui.set === 'all' || s.id === ui.set);
  const visible: string[] = [];
  const groups = data.bases.map((b, i) => {
    if (!baseVisible(b)) return '';
    const rows = sets.map((s) => {
      const key = `${s.id}_${b.id}`;
      const name = data.names[`${s.id}_${b.art}`] ?? `${b.name} ${s.name}`;
      if (!matchesQ(name, b.name, b.id, s.name, s.id)) return '';
      visible.push(key);
      return `<tr>
        <td><input type="checkbox" data-pick="${key}" ${ui.picked.has(key) ? 'checked' : ''}></td>
        <td>${sprite(`${s.id}_${b.art}`, 40)}</td>
        <td>${esc(name)}</td>
        <td class="dim">${esc(s.name)} <span class="dim">· ${esc(BIOMES.find((x) => x.id === s.biome)?.name ?? s.biome)}</span></td>
        <td><input type="number" step="0.01" min="0" data-ov="${key}" value="${data.itemStats[key] ?? 0}"></td>
        <td class="pvals" data-pv="${i}" data-pvset="${s.id}">${previewVals(b, s.id)}</td>
      </tr>`;
    }).join('');
    return rows && `<tr class="grp"><td colspan="6">${esc(b.name)} <span class="dim">· ${STATS.find(([k]) => k === b.mainStat)?.[1]}</span></td></tr>${rows}`;
  }).join('');
  ui.visible = visible;
  const n = ui.picked.size;
  return `<div class="bulk">
      <button data-act="pick-all">Selecionar todos visíveis (${visible.length})</button>
      <button data-act="pick-none" ${n ? '' : 'disabled'}>Limpar seleção</button>
      <b>${n} selecionado(s)</b> · comum Nv1 =
      <input type="number" step="0.01" min="0" id="bulk-val">
      <button data-act="bulk-set" ${n ? '' : 'disabled'}>Aplicar aos selecionados</button>
    </div>
    <p class="dim">Mesmo valor da visão "Por tipo", só que mostrando todos os sets de cada tipo.</p>
    <table class="tbl"><thead><tr><th></th><th></th><th>Item</th><th>Set</th><th>Comum Nv1</th>
      <th>Valor por raridade (Nv <span data-pvlabel>${ui.pvLevel}</span>)</th></tr></thead>
    <tbody>${groups || '<tr><td colspan="6" class="dim">nada com esses filtros</td></tr>'}</tbody></table>`;
}

// ── aba Sets ────────────────────────────────────────────────────────────────
function setsHtml(): string {
  const cards = data.sets.map((s, i) => {
    if (!setVisible(s) || !matchesQ(s.name, s.id)) return '';
    const p = `sets.${i}`;
    const shownArts = arts().filter((a) => data.bases.some((b) => b.art === a && baseVisible(b)));
    return `<section class="setcard" id="set-${s.id}">
      <header><b class="mono">${s.id}</b>
        <label>Nome <input data-bind="${p}.name" value="${esc(s.name)}"></label>
        <label>Bioma <select data-bind="${p}.biome">${BIOMES.map((b) => opt(b.id, b.name, s.biome)).join('')}</select></label>
      </header>
      <div class="rar">Pode cair em:
        ${RARITY_ORDER.map((r) => `<label class="chip r-${r}"><input type="checkbox" data-rar="${i}" value="${r}" ${s.rarities.includes(r) ? 'checked' : ''}> ${RARITY_NAMES[r]}</label>`).join('')}
      </div>
      <div class="bonuses">
        ${s.bonuses.map((b, j) => `<div class="bonus">
          <input type="number" min="1" max="10" data-num data-bind="${p}.bonuses.${j}.pieces" value="${b.pieces}"> peças:
          <select data-bind="${p}.bonuses.${j}.stat">${STATS.map(([k, l]) => opt(k, l, b.stat)).join('')}</select>
          + <input type="number" step="0.1" data-num data-bind="${p}.bonuses.${j}.value" value="${b.value}">
          <button data-act="del-bonus" data-i="${i}" data-j="${j}" title="Remover">✕</button></div>`).join('')}
        <button data-act="add-bonus" data-i="${i}">+ bônus</button>
      </div>
      <div class="strip">${shownArts.map((a) => `<button class="mini" data-sel="${s.id}_${a}" title="${artName(a)}">${sprite(`${s.id}_${a}`, 40)}</button>`).join('')}</div>
    </section>`;
  }).join('');
  return `<div class="scale"><b>Baús</b> <span class="dim">· um set só cai no bioma dele e nos seguintes do mapa (no ∞, todos).</span>
      Sets do bioma da fase pesam <input type="number" step="0.5" min="1" data-num data-bind="homeBiomeWeight" value="${data.homeBiomeWeight}"> × os outros
    </div>
    <p class="dim">Se nenhum set liberado aceitar a raridade sorteada, o baú usa um set liberado mesmo assim.
    Só peças ${RARITY_NAMES[SET_MIN_RARITY]} ou melhores contam para o bônus (SET_MIN_RARITY em data/sets.ts).</p>
    <div class="sets">${cards || '<p class="dim">nada com esses filtros</p>'}</div>`;
}

// ── render ──────────────────────────────────────────────────────────────────
const root = document.getElementById('editor')!;
function render(): void {
  const scroll = root.querySelector('.body')?.scrollTop ?? 0;
  root.innerHTML = `<header class="top">
      <h1>Itens <span class="dim">(dev)</span></h1>
      <span id="status" class="status">${import.meta.env.DEV ? 'pronto' : 'só funciona no npm run dev'}</span>
      <nav class="links"><a href="./monsters.html">Monstros</a><a href="./heroes.html">Heróis</a><a href="./index.html">Voltar ao jogo</a></nav>
    </header>
    <main class="body">
      <div class="tabbar">
        <nav class="tabs" role="tablist">${(['sprites', 'types', 'sets'] as Tab[]).map((t) =>
          `<button role="tab" aria-selected="${ui.tab === t}" data-tab="${t}" class="${ui.tab === t ? 'on' : ''}">${{ sprites: 'Sprites', types: 'Tipos e atributos', sets: 'Sets' }[t]}</button>`).join('')}</nav>
        ${filtersHtml()}
      </div>
      <div class="tabpanel" role="tabpanel">${ui.tab === 'sprites' ? spritesHtml() : ui.tab === 'types' ? typesHtml() : setsHtml()}</div>
    </main>`;
  const body = root.querySelector('.body');
  if (body) body.scrollTop = scroll;
}

/** atualiza as imagens de um sprite sem re-renderizar a tela (mantém o foco) */
function refreshSprite(key: string): void {
  for (const img of root.querySelectorAll<HTMLImageElement>(`img.spr[data-key="${key}"]`)) {
    img.src = src(key);
    img.style.cssText = artTransform(data.art[key]);
  }
  root.querySelector(`.card[data-sel="${key}"]`)?.classList.toggle('tuned', !!data.art[key]);
}

root.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.id === 'f-q') {
    ui.q = el.value;
    const pos = (el as HTMLInputElement).selectionStart;
    render();
    const q = document.getElementById('f-q') as HTMLInputElement;
    q.focus();
    q.setSelectionRange(pos, pos);
    return;
  }
  if (el.dataset.pvlevel !== undefined) {
    const lv = Math.max(1, Math.round(Number(el.value) || 1));
    ui.pvLevel = lv;
    for (const twin of root.querySelectorAll<HTMLInputElement>('[data-pvlevel]')) if (twin !== el) twin.value = String(lv);
    for (const lb of root.querySelectorAll('[data-pvlabel]')) lb.textContent = String(lv);
    refreshPreviews();
    return;
  }
  if (el.dataset.ov) {
    const v = Number(el.value);
    if (el.value.trim() === '' || !Number.isFinite(v)) return;
    data.itemStats[el.dataset.ov] = v;
    refreshPreviews();
    save();
    return;
  }
  if (el.dataset.bind) {
    const v = el.dataset.num !== undefined ? Number(el.value) : el.value;
    if (el.dataset.num !== undefined && !Number.isFinite(v)) return;
    setPath(el.dataset.bind, v);
    refreshPreviews();
    save();
    return;
  }
  if (el.dataset.nameInput !== undefined && ui.sel) {
    const v = el.value.trim();
    if (v) data.names[ui.sel] = v; else delete data.names[ui.sel];
    const cap = root.querySelector(`[data-name="${ui.sel}"]`);
    if (cap) cap.textContent = v || cap.textContent;
    save();
    return;
  }
  if (el.dataset.art && ui.sel) {
    const field = el.dataset.art as keyof ArtTune;
    const t = (data.art[ui.sel] ??= {});
    if (field === 'src') t.src = el.value;
    else {
      t[field] = Number(el.value);
      // espelha slider ↔ número
      for (const twin of root.querySelectorAll<HTMLInputElement>(`[data-art="${field}"]`)) if (twin !== el) twin.value = el.value;
    }
    tidyArt(ui.sel);
    refreshSprite(ui.sel);
    save();
  }
});

root.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.dataset.f) {
    (ui as unknown as Record<string, unknown>)[el.dataset.f] = el.value;
    render();
  } else if (el.dataset.pick) {
    if ((el as HTMLInputElement).checked) ui.picked.add(el.dataset.pick); else ui.picked.delete(el.dataset.pick);
    render();
  } else if (el.dataset.rar !== undefined) {
    const s = data.sets[Number(el.dataset.rar)];
    const checked = new Set(s.rarities);
    if ((el as HTMLInputElement).checked) checked.add(el.value as Rarity); else checked.delete(el.value as Rarity);
    s.rarities = RARITY_ORDER.filter((r) => checked.has(r));
    save();
  } else if (el.dataset.bind?.endsWith('.art') || el.dataset.bind?.endsWith('.slot') || el.dataset.bind?.includes('.name')) {
    render(); // nomes/sprites/filtros dependem disso
  }
});

root.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest('button, [data-sel]') as HTMLElement | null;
  if (!el) return;
  if (spriteFixEvent(el, render)) return;
  if (el.dataset.tab) { ui.tab = el.dataset.tab as Tab; render(); return; }
  if (el.dataset.bg) { ui.bg = el.dataset.bg as Rarity; render(); return; }
  if (el.dataset.tview) { ui.typesView = el.dataset.tview as 'types' | 'items'; render(); return; }
  if (el.dataset.sel) { ui.sel = el.dataset.sel; ui.tab = 'sprites'; render(); return; }
  const act = el.dataset.act;
  if (act === 'clear') {
    Object.assign(ui, { q: '', slot: 'all', set: 'all', art: 'all', rarity: 'all', stat: 'all' });
    render();
  } else if (act === 'pick-all') {
    for (const k of ui.visible) ui.picked.add(k);
    render();
  } else if (act === 'pick-none') {
    ui.picked.clear();
    render();
  } else if (act === 'bulk-set') {
    const inp = document.getElementById('bulk-val') as HTMLInputElement;
    const v = Number(inp.value);
    if (inp.value.trim() === '' || !Number.isFinite(v)) return;
    for (const k of ui.picked) data.itemStats[k] = v;
    save(); render();
  } else if (act === 'reset-all') {
    if (!confirm(`Zerar tamanho, posição, inclinação e imagem de ${Object.keys(data.art).length} sprites?`)) return;
    data.art = {};
    save(); render();
  } else if (act === 'reset-art') {
    delete data.art[ui.sel];
    save(); render();
  } else if (act === 'apply-type' || act === 'apply-set') {
    const [setId, ...rest] = ui.sel.split('_');
    const art = rest.join('_');
    const t = data.art[ui.sel] ?? {};
    const keys = act === 'apply-type' ? data.sets.map((s) => `${s.id}_${art}`) : arts().map((a) => `${setId}_${a}`);
    for (const k of keys) {
      const cur = data.art[k] ?? {};
      data.art[k] = { ...cur, scale: t.scale, x: t.x, y: t.y, rot: t.rot };
      tidyArt(k);
    }
    save(); render();
  } else if (act === 'goto-set') {
    Object.assign(ui, { tab: 'sets', set: el.dataset.id });
    render();
  } else if (act === 'goto-type') {
    Object.assign(ui, { tab: 'types', art: el.dataset.id });
    render();
  } else if (act === 'add-bonus') {
    const s = data.sets[Number(el.dataset.i)];
    const last = s.bonuses[s.bonuses.length - 1];
    s.bonuses.push({ pieces: (last?.pieces ?? 0) + 2, stat: last?.stat ?? 'damagePct', value: last?.value ?? 5 });
    save(); render();
  } else if (act === 'del-bonus') {
    data.sets[Number(el.dataset.i)].bonuses.splice(Number(el.dataset.j), 1);
    save(); render();
  }
});

render();
