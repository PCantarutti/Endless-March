// ─────────────────────────────────────────────────────────────────────────────
// Coleção (menu inicial): todos os itens do jogo (um por sprite: set + tipo) e
// todos os monstros. O que ainda não foi obtido/abatido aparece como silhueta
// preta com o nome "???". Lê só o save: meta.stats (found_*, kill_*) e os
// itens que o jogador tem agora (saves anteriores aos contadores).
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import type { Rarity } from '../core/types';
import { RARITY_ORDER } from '../core/types';
import { ITEM_BASES, ITEM_NAMES, type ItemBaseDef } from '../data/items';
import { SETS, setById, type SetDef } from '../data/sets';
import { BIOMES } from '../data/biomes';
import { ENEMIES, type EnemyDef } from '../data/enemies';
import { foundKey, killKey, mainStatValue, affixPoolFor, affixRange } from '../core/items';
import { LOOT, sellValue } from '../config/loot';
import { proceduralEnemyHp, proceduralEnemyDamage, bossMultiplier } from '../core/formulas';
import { STANDARD_TOTAL, STAGES_PER_BIOME, stageLabel, getStageDef } from '../core/stageGen';
import { formatNum } from './hud';
import { RARITY_NAMES, SLOT_NAMES, STAT_LABELS, PERCENT_STATS, statText } from './inventoryModal';
import { manifest } from '../assets/manifest';
import { pixelSpriteCanvas } from '../game/pixelSprites';
import { thumb } from './devLabPanel';
import { icon, itemIcon } from './pixelIcons';
import { closeOverlay } from './modalFx';

type Tab = 'items' | 'monsters';

/** sets na ordem em que aparecem no mapa: bioma de origem, depois a menor raridade */
const SETS_IN_MAP_ORDER = [...SETS].sort((a, b) =>
  BIOMES.findIndex((x) => x.id === a.biome) - BIOMES.findIndex((x) => x.id === b.biome)
  || minRarity(a) - minRarity(b));
function minRarity(s: SetDef): number {
  return Math.min(...s.rarities.map((r) => RARITY_ORDER.indexOf(r)));
}
const bestRarity = (s: SetDef): Rarity => RARITY_ORDER[Math.max(...s.rarities.map((r) => RARITY_ORDER.indexOf(r)))];
const itemLabel = (b: ItemBaseDef, set: SetDef): string => ITEM_NAMES[`${set.id}_${b.art}`] ?? `${b.name} ${set.name}`;

/** um tipo por arte (bases que compartilham sprite contam uma vez) */
const ARTS = ITEM_BASES.filter((b, i) => ITEM_BASES.findIndex((o) => o.art === b.art) === i);

function monsterThumb(e: EnemyDef, size = 52): string {
  const ch = manifest.characters[e.spriteId];
  if (ch?.image) return `<img src="${ch.image}" alt="" style="max-width:${size}px;max-height:${size}px;image-rendering:pixelated">`;
  if (ch?.source?.kind === 'spritesheet') return thumb(e.spriteId, e.tint, size);
  const cv = pixelSpriteCanvas(e.spriteId, e.tint, size - 4);
  return cv ? `<img src="${cv.toDataURL()}" alt="" style="max-width:${size}px;max-height:${size}px;image-rendering:pixelated">` : thumb(e.spriteId, e.tint);
}

/** `open`: atributos do botão que abre o detalhe (só itens já descobertos) */
const cell = (known: boolean, art: string, name: string, rarity: Rarity | 'boss' | null, sub = '', open = ''): string =>
  `<div class="coll-cell ${known ? '' : 'unknown'} ${rarity ? `c-${rarity}` : ''}" ${known ? `data-tip="${name}" ${open}` : ''}>
    <div class="coll-art">${art}</div>
    <span class="coll-name">${known ? name : '???'}</span>
    ${known && sub ? `<em>${sub}</em>` : ''}
  </div>`;

export function openCollection(core: GameCore): void {
  const stats = core.state.meta.stats;
  const owned = new Set([
    ...core.state.inventory.items, ...core.state.pendingLoot ?? [],
    ...Object.values(core.state.equipment).filter((x) => x !== null),
  ].map(foundKey));
  const hasItem = (k: string): boolean => (stats[k] ?? 0) > 0 || owned.has(k);

  const itemsHtml = SETS_IN_MAP_ORDER.map((set) => {
    const best = bestRarity(set);
    const cells = ARTS.map((b) => {
      const k = foundKey({ base: b.id, set: set.id });
      return cell(hasItem(k), itemIcon({ base: b.id, set: set.id }, 48), itemLabel(b, set), best, '',
        `data-item="${b.id}" data-set="${set.id}"`);
    });
    const got = ARTS.filter((b) => hasItem(foundKey({ base: b.id, set: set.id }))).length;
    return `<section class="coll-group"><h3 style="color:var(--r-${best})">${set.name} <small>${got}/${ARTS.length}</small></h3>
      <div class="coll-grid">${cells.join('')}</div></section>`;
  }).join('');
  const itemTotal = SETS.length * ARTS.length;
  const itemGot = SETS.reduce((n, s) => n + ARTS.filter((b) => hasItem(foundKey({ base: b.id, set: s.id }))).length, 0);

  const enemies = Object.values(ENEMIES);
  const kills = (e: EnemyDef): number => stats[killKey(e.id)] ?? 0;
  const monsterGroup = (title: string, list: EnemyDef[], boss: boolean): string =>
    `<section class="coll-group"><h3>${title} <small>${list.filter((e) => kills(e) > 0).length}/${list.length}</small></h3>
      <div class="coll-grid">${list.map((e) => cell(kills(e) > 0, monsterThumb(e), e.name, boss ? 'boss' : null, `${kills(e)} abates`, `data-monster="${e.id}"`)).join('')}</div></section>`;
  const monstersHtml = monsterGroup('Monstros', enemies.filter((e) => !e.boss), false)
    + monsterGroup('Chefões', enemies.filter((e) => e.boss), true);
  const monsterGot = enemies.filter((e) => kills(e) > 0).length;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-panel coll">
      <header class="inv-head">
        <h2>${icon('chest', 24)} Coleção</h2>
        <div class="inv-tabs">
          <button data-tab="items" class="active">Itens ${itemGot}/${itemTotal}</button>
          <button data-tab="monsters">Monstros ${monsterGot}/${enemies.length}</button>
        </div>
        <button data-act="close" class="inv-close" title="Fechar (Esc)">X</button>
      </header>
      <div class="coll-body" data-body="items">${itemsHtml}</div>
      <div class="coll-body" data-body="monsters" hidden>${monstersHtml}</div>
    </div>`;
  document.body.appendChild(overlay);

  const close = (): void => { closeOverlay(overlay, () => overlay.remove()); removeEventListener('keydown', onKey); };
  // Esc fecha só a janela de cima (o detalhe do item, se aberto)
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !document.querySelector('.coll-detail')) close(); };
  addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el === overlay || el.closest('[data-act="close"]')) { close(); return; }
    const it = el.closest<HTMLElement>('[data-item]');
    if (it) { openItemDetail(it.dataset.item!, it.dataset.set!); return; }
    const mo = el.closest<HTMLElement>('[data-monster]');
    if (mo) { openMonsterDetail(mo.dataset.monster!, stats[killKey(mo.dataset.monster!)] ?? 0); return; }
    const tab = el.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined;
    if (!tab) return;
    overlay.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    overlay.querySelectorAll<HTMLElement>('[data-body]').forEach((b) => { b.hidden = b.dataset.body !== tab; });
  });
}

/** Abre uma ficha no estilo do tooltip do inventário por cima da coleção.
 *  Esc / clique fora / X fecham só a ficha. */
function showCard(inner: string, extraClass = ''): { card: HTMLElement } {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay coll-detail';
  overlay.innerHTML = `<div class="cd-card ${extraClass}">${inner}</div>`;
  document.body.appendChild(overlay);
  const close = (): void => { closeOverlay(overlay, () => overlay.remove()); removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el === overlay || el.closest('[data-act="close"]')) close();
  });
  return { card: overlay.querySelector('.cd-card')! };
}

const head = (name: string): string =>
  `<div class="tt-head cd-head"><span data-name>${name}</span><button class="inv-close cd-x" data-act="close" title="Fechar (Esc)">X</button></div>`;

/** Ficha do item: arte grande, raridades do set e slider de nível com o
 *  atributo principal e as faixas dos atributos aleatórios. */
function openItemDetail(baseId: string, setId: string): void {
  const base = ITEM_BASES.find((b) => b.id === baseId)!;
  const set = setById(setId);
  const rarities = RARITY_ORDER.filter((r) => set.rarities.includes(r));
  let rarity: Rarity = rarities[rarities.length - 1];
  let level = 1;
  const pool = affixPoolFor(base).filter((a) => a.stat !== base.mainStat);
  const slot = SLOT_NAMES[base.slot === 'ring' ? 'ring1' : base.slot].replace(' 1', '');
  const pct = (stat: string, v: number): string => (PERCENT_STATS.has(stat) ? `${v}%` : String(v));

  const { card } = showCard(`
    ${head(itemLabel(base, set))}
    <div class="tt-top cd-top">
      <div class="tt-icon cd-icon" data-icon>${itemIcon({ base: base.id, set: set.id }, 96)}</div>
      <div class="tt-topinfo">
        <div class="tt-rarity" data-rline></div>
        <div class="tt-mainrow"><span>${STAT_LABELS[base.mainStat] ?? base.mainStat}</span><b data-main></b></div>
        <div class="tt-power">Conjunto ${set.name}</div>
      </div>
    </div>
    <div class="tt-band">Raridade e nível</div>
    <div class="tt-body cd-ctrl">
      <div class="cd-rar">${rarities.map((r) => `<button data-rar="${r}" class="t-${r}" style="--rc: var(--r-${r})">${RARITY_NAMES[r]}</button>`).join('')}</div>
      <label class="cd-lvl">Nv <b data-lvl></b><input type="range" min="1" max="100" step="1" value="1" data-act="lvl"></label>
    </div>
    <div class="tt-band">Atributos aleatórios</div>
    <div class="tt-body" data-affixes></div>
    ${set.bonuses.length ? `<div class="tt-band">Conjunto ${set.name} <span class="dim">(épico ou lendário)</span></div>
      <div class="tt-body">${set.bonuses.map((b) => `<div class="tt-set on">${b.pieces} peças: ${statText(b.stat, b.value)}</div>`).join('')}</div>` : ''}
    <div class="tt-foot"><span data-sell></span><span data-foot></span></div>`);

  const $ = (sel: string): HTMLElement => card.querySelector<HTMLElement>(sel)!;
  const render = (): void => {
    card.className = `cd-card r-${rarity}`;
    $('[data-name]').className = `t-${rarity}`;
    $('[data-icon]').className = `tt-icon cd-icon r-${rarity}`;
    $('[data-rline]').innerHTML = `<span class="t-${rarity}">${RARITY_NAMES[rarity]}</span> · ${slot}`;
    const main = mainStatValue(base, level, rarity, set.id);
    $('[data-main]').textContent = `+${pct(base.mainStat, main)}`;
    $('[data-lvl]').textContent = String(level);
    card.querySelectorAll<HTMLElement>('[data-rar]').forEach((b) => b.classList.toggle('active', b.dataset.rar === rarity));
    $('[data-affixes]').innerHTML = LOOT.affixesByRarity[rarity] > 0
      ? pool.map((a) => {
        const [lo, hi] = affixRange(a, level, rarity);
        return `<div class="tt-affix cd-range"><span>${STAT_LABELS[a.stat] ?? a.stat}</span><b>+${pct(a.stat, lo)} ~ ${pct(a.stat, hi)}</b></div>`;
      }).join('')
      : '<div class="dim">nenhum nesta raridade</div>';
    $('[data-sell]').innerHTML = `${icon('coin', 12)} ${sellValue(level, rarity)}`;
    $('[data-foot]').textContent = `Nv ${level}`;
  };
  render();
  card.addEventListener('click', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('[data-rar]')?.dataset.rar as Rarity | undefined;
    if (r) { rarity = r; render(); }
  });
  card.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.act === 'lvl') { level = Number(el.value); render(); }
  });
}

const SPECIAL_NAMES: Record<string, string> = {
  slam: 'Golpe Esmagador', quake: 'Terremoto', summon: 'Invocação', drain: 'Dreno Vital',
  plague: 'Praga', inferno: 'Chuva de Fogo', frostNova: 'Nevasca', enrage: 'Fúria',
  iceRain: 'Chuva de Gelo', meteor: 'Meteoro', acidRain: 'Chuva Ácida', lightning: 'Relâmpago',
};

/** Ficha do monstro: arte, bioma, abates e slider de fase (vida e dano escalam). */
function openMonsterDetail(id: string, kills: number): void {
  const e = ENEMIES[id];
  const boss = !!e.boss;
  // fases dos mapas padrão em que ele entra nas ondas (o sorteio das ondas é fixo por fase)
  const stages: number[] = [];
  for (let st = 1; st <= STANDARD_TOTAL; st++) {
    if (getStageDef(st).waves.some((w) => w.enemies.some((x) => x.typeId === id))) stages.push(st);
  }
  const biomeIdx = BIOMES.findIndex((b) => b.enemyPool.includes(id) || b.bossId === id);
  const biome = BIOMES[biomeIdx];
  if (!stages.length) stages.push(biomeIdx >= 0 ? biomeIdx * STAGES_PER_BIOME + 1 : 1);
  let stage = stages[0];
  const mult = bossMultiplier(boss, false);
  const pctv = (v: number): string => `${Math.round(v * 1000) / 10}%`;

  const { card } = showCard(`
    ${head(e.name)}
    <div class="tt-top cd-top">
      <div class="tt-icon cd-icon ${boss ? 'r-legendary' : 'r-common'}">${monsterThumb(e, 88)}</div>
      <div class="tt-topinfo">
        <div class="tt-rarity ${boss ? 't-legendary' : ''}">${boss ? 'Chefão' : 'Monstro'} · ${biome?.name ?? '—'}</div>
        <div class="tt-mainrow"><span>Vida</span><b data-hp></b></div>
        <div class="tt-mainrow cd-dmg"><span>Dano</span><b data-dmg></b></div>
      </div>
    </div>
    <div class="tt-band">Fases em que aparece <span class="dim" data-count></span></div>
    <div class="tt-body cd-ctrl">
      <label class="cd-lvl"><b data-stage></b><input type="range" min="0" max="${stages.length - 1}" step="1" value="0" data-act="stage" ${stages.length < 2 ? 'disabled' : ''}></label>
    </div>
    <div class="tt-band">Atributos</div>
    <div class="tt-body">
      <div class="tt-affix cd-range"><span>Ataque</span><b>${e.ranged ? 'À distância' : 'Corpo a corpo'}</b></div>
      <div class="tt-affix cd-range"><span>Vel. ataque</span><b>${(1 / e.attackInterval).toFixed(2)}/s</b></div>
      <div class="tt-affix cd-range"><span>Movimento</span><b>${e.speed}</b></div>
      <div class="tt-affix cd-range"><span>Armadura</span><b>${e.armor}</b></div>
      <div class="tt-affix cd-range"><span>Esquiva</span><b>${pctv(e.dodge)}</b></div>
      <div class="tt-affix cd-range"><span>Crítico</span><b>${pctv(e.critChance)}</b></div>
    </div>
    ${e.specials?.length ? `<div class="tt-band">Golpes especiais</div>
      <div class="tt-body">${e.specials.map((sp) => `<div class="tt-set on">${SPECIAL_NAMES[sp] ?? sp}</div>`).join('')}</div>` : ''}
    <div class="tt-foot"><span>${icon('skull', 12)} ${kills} abates</span><span data-foot></span></div>`,
  `${boss ? 'r-legendary' : 'r-common'}`);

  const $ = (sel: string): HTMLElement => card.querySelector<HTMLElement>(sel)!;
  const render = (): void => {
    $('[data-hp]').textContent = formatNum(Math.round(proceduralEnemyHp(e.hp, stage) * mult.hp));
    $('[data-dmg]').textContent = formatNum(Math.round(proceduralEnemyDamage(e.damage, stage) * mult.dmg));
    $('[data-stage]').textContent = `Fase ${stageLabel(stage)}`;
    $('[data-count]').textContent = `${stages.indexOf(stage) + 1} de ${stages.length} fase${stages.length > 1 ? 's' : ''}`;
    $('[data-foot]').textContent = `Fase ${stageLabel(stage)}`;
  };
  render();
  card.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.dataset.act === 'stage') { stage = stages[Number(el.value)]; render(); }
  });
}
