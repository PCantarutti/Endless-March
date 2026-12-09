// ─────────────────────────────────────────────────────────────────────────────
// Modal de Inventário / Equipamento (DOM, por cima do canvas — o jogo
// continua rodando). Abre com o botão do HUD ou tecla I.
//
// Esquerda: boneco com os 8 slots + atributos totais.
// Direita: grid do inventário com filtros/ordenação, tooltip comparativo,
//         ações (equipar/vender/desmanchar/travar), venda em massa,
//         expansão e opções de automação.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import type { CoreEvent } from '../core/events';
import type { ItemInstance, Rarity, Slot } from '../core/types';
import { RARITY_ORDER } from '../core/types';
import { ITEM_BASES } from '../data/items';
import { setById, setPieces, countsForSet } from '../data/sets';
import { sellValue, dismantleValue, LOOT } from '../config/loot';
import { itemPower, acceptableSlots, itemName } from '../core/items';
import { icon, itemIcon } from './pixelIcons';
import { formatNum } from './hud';
import { BALANCE } from '../config/balance';
import { StageMapModal } from './stageMapModal';
import type { AttributeKey } from '../core/types';
import { openOverlay, closeOverlay } from './modalFx';
import { HEROES, heroPortraitUrl } from '../assets/manifest';

export const SLOT_GHOST: Record<Slot, string> = {
  weapon: 'i_sword', offhand: 'i_shield', helm: 'i_helm', chest: 'i_vest', gloves: 'i_gloves',
  boots: 'i_boots', ring1: 'i_ring', ring2: 'i_ring', amulet: 'i_eye', bracelet: 'i_bracer',
};

const ATTRS: { key: AttributeKey; name: string; icon: string; hint: string }[] = [
  { key: 'forca', name: 'Força', icon: 'sword', hint: '+2 dano' },
  { key: 'agilidade', name: 'Agilidade', icon: 'bolt', hint: '+0,2% vel. ataque, +esquiva, +vel. mov.' },
  { key: 'vitalidade', name: 'Vitalidade', icon: 'heart', hint: '+12 vida, +1 armadura' },
  { key: 'sorte', name: 'Sorte', icon: 'clover', hint: '+crítico, +raridade e trinca nos baús' },
];

const coin = (): string => icon('coin', 12);

/**
 * Retrato do herói: frame 0 (parado) do cavaleiro, recortado no corpo
 * (public/assets/heroes/knight_portrait.png, gerado por tools/knight/build_v2.py).
 * Tamanho na tela = 2 px do jogo por unidade de arte, qualquer que seja a res.
 */
export function heroPortrait(): string {
  const { portrait: p, res } = HEROES.knight;
  return '<div class="portrait-img knight" role="img" aria-label="Herói"'
    + ` style="background-image:url(${heroPortraitUrl('knight')});background-size:${(p.w * 2) / res}px ${(p.h * 2) / res}px"></div>`;
}

/** Boneco: 2 colunas de slots de cada lado do retrato (coluna 3), 3 linhas.
 *  Esquerda: armas, armadura, mãos e pés; direita: acessórios. */
export const DOLL_POS: [Slot, number, number][] = [
  ['weapon', 1, 1], ['offhand', 2, 1], ['helm', 1, 2], ['chest', 2, 2], ['gloves', 1, 3], ['boots', 2, 3],
  ['amulet', 4, 1], ['bracelet', 5, 1], ['ring1', 4, 2], ['ring2', 5, 2],
];

/** segurar pra repetir (s): espera antes de repetir, 1º intervalo, mínimo, e o
 *  fator que encurta o intervalo a cada repetição (acelera) */
const HOLD = { delay: 0.35, start: 0.16, min: 0.03, accel: 0.88 };

export const RARITY_NAMES: Record<Rarity, string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Raro',
  epic: 'Épico',
  legendary: 'Lendário',
};

export const SLOT_NAMES: Record<Slot, string> = {
  weapon: 'Arma principal', offhand: 'Arma secundária', helm: 'Cabeça', chest: 'Peito', gloves: 'Mãos',
  boots: 'Pés', ring1: 'Anel 1', ring2: 'Anel 2', amulet: 'Amuleto', bracelet: 'Bracelete',
};

export const STAT_LABELS: Record<string, string> = {
  damage: 'Dano', damagePct: 'Dano', hp: 'Vida', armor: 'Armadura', critChance: 'Crítico',
  critMult: 'Dano crítico', dodge: 'Esquiva', attackSpeed: 'Vel. ataque',
  lifeSteal: 'Roubo de vida', goldFind: 'Ouro encontrado', chestChance: 'Chance de baú',
  luck: 'Sorte', moveSpeed: 'Vel. movimento', xpGain: 'XP ganho',
  poisonRes: 'Resist. veneno', burnRes: 'Resist. fogo', chillRes: 'Resist. gelo',
  bleedRes: 'Resist. sangramento', stunRes: 'Resist. atordoamento',
};

export const PERCENT_STATS = new Set(['damagePct', 'critChance', 'critMult', 'dodge', 'attackSpeed', 'lifeSteal', 'goldFind', 'chestChance', 'moveSpeed', 'xpGain',
  'poisonRes', 'burnRes', 'chillRes', 'bleedRes', 'stunRes']);

export function statText(stat: string, value: number): string {
  const v = PERCENT_STATS.has(stat) ? `${value}%` : String(value);
  return `${STAT_LABELS[stat] ?? stat} +${v}`;
}

function glyphOf(item: ItemInstance, size = 48): string {
  return itemIcon(item, size);
}
void ITEM_BASES;

type SortMode = 'rarity' | 'ilvl' | 'power' | 'recent' | 'manual';
/** ordenação lembrada no navegador ('manual' = ordem montada arrastando) */
const SORT_KEY = 'EM_ui_inv_sort';
const SORT_MODES: SortMode[] = ['rarity', 'ilvl', 'power', 'recent', 'manual'];
/** posições livres no grid (ordem manual): id do item → índice da célula */
const POS_KEY = 'EM_ui_inv_pos';
function loadPos(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(POS_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}
function loadSort(): SortMode {
  const v = localStorage.getItem(SORT_KEY) as SortMode | null;
  return v && SORT_MODES.includes(v) ? v : 'rarity';
}

/** Níveis de auto-venda. O core guarda "vende abaixo de X" (autoSellBelow);
 *  a UI mostra o que de fato é vendido. */
const AUTO_SELL: { value: Rarity | 'none' | 'all'; label: string }[] = [
  { value: 'none', label: 'Nunca' },
  { value: 'uncommon', label: 'Comuns' },
  { value: 'rare', label: 'Até Incomuns' },
  { value: 'epic', label: 'Até Raros' },
  { value: 'legendary', label: 'Até Épicos' },
  { value: 'all', label: 'Até Lendários' },
];
/** raridades que pedem 2 cliques no "vender agora" */
const CONFIRM_SELL = new Set<Rarity>(['epic', 'legendary']);
const ON_OFF = [{ value: 'off', label: 'Desligado' }, { value: 'on', label: 'Ligado' }];

/** cartões recolhíveis (Automação / Vender agora): aberto ou fechado fica no navegador */
type CardId = 'auto' | 'sell';
const CARDS_KEY = 'EM_ui_inv_cards';
function loadCards(): Record<CardId, boolean> {
  try {
    return { auto: false, sell: false, ...JSON.parse(localStorage.getItem(CARDS_KEY) ?? '{}') };
  } catch {
    return { auto: false, sell: false };
  }
}

export class InventoryModal {
  private overlay: HTMLElement;
  private tooltip: HTMLElement;
  private open = false;
  /** painel à direita do equipamento (o equipamento fica sempre visível) */
  private extra: 'upgrades' | 'map' | null = null;
  private map!: StageMapModal;
  private selectedId: string | null = null;
  /** Ctrl+clique: vários itens marcados (vender/desmanchar/arrastar pra cesta juntos) */
  private multi = new Set<string>();
  private filterSlot = 'all';
  private filterRarity = 'all';
  private sortMode: SortMode = loadSort();
  private pos: Record<string, number> = loadPos();
  /** arrastar item: pressionado (ainda não arrastando) e arrasto em curso */
  private press: { el: HTMLElement; x: number; y: number; mouse: boolean; timer: number } | null = null;
  private drag: { item: ItemInstance; fromSlot: Slot | null; src: HTMLElement; ghost: HTMLElement; over: HTMLElement | null } | null = null;
  private suppressClick = false;
  /** segurando "+" de atributo ou comprar upgrade: repete cada vez mais rápido */
  private hold: { act: string; key: string; timer: number; n: number } | null = null;
  private basket!: HTMLElement;
  /** raridade aguardando o 2º clique de confirmação no "vender agora" */
  private confirmSell: Rarity | null = null;
  /** evento chegou com um dropdown aberto: redesenha quando ele fechar */
  private pendingRender = false;
  private cardsOpen = loadCards();

  constructor(private core: GameCore) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<div class="panel-row"><section class="modal-panel side-panel"></section><section class="modal-panel inv"></section>`
      + `<section class="modal-panel inv-extra" hidden></section><div class="map-host" hidden></div></div>`;
    // mapa embutido: mesma tela do botão do HUD, mas no painel da direita
    this.map = new StageMapModal(core, this.overlay.querySelector<HTMLElement>('.map-host')!, () => {
      if (this.extra === 'map') { this.extra = null; this.render(); }
    });
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'inv-tooltip';
    this.tooltip.hidden = true;
    document.body.appendChild(this.overlay);
    document.body.appendChild(this.tooltip);

    this.overlay.addEventListener('click', (e) => this.onClick(e));
    window.addEventListener('resize', this.onResize);
    // arrastar: segurar o item (ou mover com o mouse apertado)
    this.overlay.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    // segurar "+" de atributo / comprar upgrade: aplica de novo, cada vez mais rápido
    this.overlay.addEventListener('pointerdown', (e) => this.startHold(e));
    const stopHold = (): void => this.stopHold();
    window.addEventListener('pointerup', stopHold);
    window.addEventListener('pointercancel', stopHold);
    // o clique que encerra um arrasto não seleciona/equipa nada
    this.overlay.addEventListener('click', (e) => {
      if (!this.suppressClick) return;
      this.suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    }, true);
    this.overlay.addEventListener('contextmenu', (e) => {
      if (this.press || this.drag) e.preventDefault(); // toque longo no celular
    });
    this.basket = document.createElement('div');
    this.basket.className = 'sell-basket';
    this.basket.hidden = true;
    document.body.appendChild(this.basket);
    this.overlay.addEventListener('dblclick', (e) => this.onDblClick(e));
    window.addEventListener('keydown', this.onKey, true); // antes do Esc/teclas globais
    this.overlay.addEventListener('change', (e) => this.onChange(e));
    this.overlay.addEventListener('mousemove', (e) => this.onMouseMove(e));
    this.overlay.addEventListener('mouseleave', () => this.hideTooltip());
    // dropdown fechou sem mudar nada: aplica o redesenho que ficou pendente
    this.overlay.addEventListener('focusout', () => {
      if (!this.pendingRender) return;
      setTimeout(() => { if (this.pendingRender && this.canRender()) this.render(); });
    });
  }

  /** Redesenhar troca o HTML inteiro: com um dropdown aberto ele fecharia e
   *  a escolha se perderia. Nesse caso o redesenho espera. */
  private canRender(): boolean {
    if (this.drag) return false; // redesenhar trocaria o item arrastado
    const a = document.activeElement;
    return !(a instanceof HTMLSelectElement && this.overlay.contains(a));
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    this.open = true;
    openOverlay(this.overlay);
    this.render();
  }

  private onResize = (): void => { if (this.open) this.placeExtra(); };

  close(): void {
    this.open = false;
    closeOverlay(this.overlay);
    this.hideTooltip();
    this.multi.clear();
  }

  isOpen(): boolean {
    return this.open;
  }

  /** Re-renderiza quando chegam eventos do core (item.*, chest.*, gold...). */
  onEvents(events: CoreEvent[]): void {
    if (!this.open) return;
    const interesting = events.some((e) =>
      e.type.startsWith('item.') || e.type === 'chest.opened' || e.type === 'loot.arrived' || e.type === 'inventory.expanded'
      || e.type === 'gold.gained' || e.type === 'upgrade.bought' || e.type === 'prestige.done');
    if (!interesting) return;
    if (this.canRender()) this.render();
    else this.pendingRender = true;
  }

  // ── render ────────────────────────────────────────────────────────────────

  private render(): void {
    this.pendingRender = false;
    const gridScroll = this.overlay.querySelector('.inv-grid')?.scrollTop ?? 0;
    this.overlay.querySelector('.side-panel')!.innerHTML = this.renderStatus();
    const panel = this.overlay.querySelector('.modal-panel.inv')!;
    panel.innerHTML = `
      <header class="inv-head">
        <h2>${icon('bag', 24)} Herói</h2>
        <div class="inv-tabs">
          <button data-act="extra" data-value="upgrades" class="tab-btn ${this.extra === 'upgrades' ? 'active' : ''}" data-tip="Upgrades" aria-label="Upgrades">${icon('up', 20)}</button>
          <button data-act="extra" data-value="map" class="tab-btn ${this.extra === 'map' ? 'active' : ''}" data-tip="Mapa das fases" aria-label="Mapa das fases">${icon('map', 20)}</button>
        </div>
        <button data-act="close" class="inv-close" data-tip="Fechar (I / Esc)" aria-label="Fechar">X</button>
      </header>
      ${this.renderEquip()}
    `;
    this.renderExtra();
    const grid = panel.querySelector('.inv-grid');
    if (grid) grid.scrollTop = gridScroll;
  }

  /** Painel da direita: upgrades ou o mapa (StageMapModal embutido). */
  private renderExtra(): void {
    const extra = this.overlay.querySelector<HTMLElement>('.inv-extra')!;
    const mapHost = this.overlay.querySelector<HTMLElement>('.map-host')!;
    this.overlay.querySelector('.panel-row')!.classList.toggle('has-extra', this.extra !== null);
    extra.hidden = this.extra !== 'upgrades';
    if (!extra.hidden) {
      const scroll = extra.scrollTop;
      extra.innerHTML = `
        <header class="inv-head">
          <h2>${icon('up', 24)} Upgrades</h2>
          <button data-act="extra" data-value="${this.extra}" class="inv-close" data-tip="Fechar" aria-label="Fechar">X</button>
        </header>
        ${this.renderUpgrades()}`;
      extra.scrollTop = scroll;
    }
    if (this.extra === 'map' && mapHost.hidden) this.map.show();
    else if (this.extra !== 'map' && !mapHost.hidden) this.map.close();
    this.placeExtra();
  }

  /** Painel extra fora do fluxo: colado à direita do Herói se couber; senão
   *  gaveta na borda direita da tela (por cima). O Herói nunca se move. */
  private placeExtra(): void {
    const row = this.overlay.querySelector<HTMLElement>('.panel-row')!;
    const inv = this.overlay.querySelector<HTMLElement>('.modal-panel.inv')!;
    const el = this.extra === 'map' ? this.overlay.querySelector<HTMLElement>('.map-host')!
      : this.extra ? this.overlay.querySelector<HTMLElement>('.inv-extra')! : null;
    if (!el || this.overlay.hidden) return;
    const want = this.extra === 'map' ? 600 : 452;
    const GAP = 16, EDGE = 12; // EDGE: moldura (box-shadow) + respiro
    const rowL = row.getBoundingClientRect().left;
    const invR = inv.getBoundingClientRect().right;
    const free = window.innerWidth - invR - GAP - EDGE * 2;
    const w = free >= 320 ? Math.min(want, free) : Math.min(want, window.innerWidth - EDGE * 2);
    const left = free >= 320 ? invR + GAP + EDGE : window.innerWidth - EDGE - w;
    el.style.left = `${left - rowL}px`;
    el.style.width = `${w}px`;
    // altura: até a borda de baixo da tela (o painel começa no topo da fileira,
    // que é centralizada; 94vh a partir dali vazava com muitos baús)
    const panel = this.extra === 'map' ? el.querySelector<HTMLElement>('.map-panel') : el;
    if (panel) panel.style.maxHeight = `${Math.max(240, window.innerHeight - row.getBoundingClientRect().top - EDGE * 2)}px`;
  }

  /** Painel lateral: ficha do herói (pergaminho), atributos e status. */
  private renderStatus(): string {
    const st = this.core.getStats();
    const hero = this.core.state.hero;
    const statRows: [string, string][] = [
      ['Dano', String(st.damage)],
      ['Vida', `${Math.ceil(this.core.state.hero.hp)}/${st.maxHp}`],
      ['Armadura', String(st.armor)],
      ['Crítico', `${(st.critChance * 100).toFixed(1)}% x${st.critMult.toFixed(1)}`],
      ['Esquiva', `${(st.dodge * 100).toFixed(1)}%`],
      ['Vel. ataque', `${st.attackSpeed.toFixed(2)}/s`],
      // bônus somado (o que os itens mostram) + velocidade real depois da curva
      ['Vel. movimento', `+${Math.round((Math.pow(st.moveSpeed / BALANCE.hero.moveSpeed, 1 / BALANCE.hero.moveSpeedCurve) - 1) * 100)}% · ${Math.round(st.moveSpeed)} px/s`],
      ['Roubo de vida', `${+st.lifeSteal.toFixed(1)}%`],
      ['Ouro extra', `+${+st.goldFind.toFixed(1)}%`],
      ['Chance de baú', `+${st.chestChance.toFixed(1)}%`],
      ['Sorte', String(+st.luck.toFixed(1))],
      ['XP ganho', `+${Math.round((st.xpGain - 1) * 100)}%`],
      ['Resist. veneno', `${Math.round(st.res.poison * 100)}%`],
      ['Resist. fogo', `${Math.round(st.res.burn * 100)}%`],
      ['Resist. gelo', `${Math.round(st.res.chill * 100)}%`],
      ['Resist. sangramento', `${Math.round(st.res.bleed * 100)}%`],
      ['Resist. atordoamento', `${Math.round(st.res.stun * 100)}%`],
    ];

    return `
      <header class="inv-head center"><h2>${icon('star', 24)} Status</h2></header>
      <div class="hero-plate">
        <div class="plate-name">Cavaleiro</div>
        <div class="stat-grid one">
          <div><span>Nível</span><b>${hero.level}</b></div>
          ${statRows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}
        </div>
      </div>
      <div class="attr-box">
        <div class="attr-head"><h3>Atributos</h3>
          <span class="attr-points ${hero.statPoints > 0 ? 'has' : ''}">${hero.statPoints} pts</span></div>
        ${ATTRS.map((a) => `
          <div class="attr-row">${icon(a.icon, 24)}<span>${a.name}</span>
            <span class="val">${hero.attributes[a.key]}${hero.attributes[a.key] >= BALANCE.xp.maxAttribute ? ' (máx)' : ''}</span>
            <button data-act="attr" data-attr="${a.key}" ${hero.statPoints > 0 && hero.attributes[a.key] < BALANCE.xp.maxAttribute ? '' : 'disabled'} title="Gastar 1 ponto (segure para gastar vários)">+</button>
            <span class="hint">${a.hint}</span></div>`).join('')}
      </div>`;
  }

  private renderEquip(): string {
    const inv = this.core.state.inventory;
    const hero = this.core.state.hero;
    const slotOrder: Slot[] = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'amulet', 'bracelet', 'ring1', 'ring2'];
    const slotHtml = (slot: Slot, col: number, row: number): string => {
      const item = this.core.state.equipment[slot];
      const r = item ? item.rarity : null;
      return `<div class="doll-slot ${r ? 'r-' + r : ''} ${item ? 'filled' : ''}" data-slot="${slot}"
                title="${SLOT_NAMES[slot]}" style="grid-column:${col};grid-row:${row}">
        ${item ? glyphOf(item) : icon(SLOT_GHOST[slot], 48, undefined, 'ghost')}
      </div>`;
    };
    // boneco: 6 slots à esquerda do retrato, 4 à direita
    const doll = [
      ...DOLL_POS.map(([sl, c, r]) => slotHtml(sl, c, r)),
      `<div class="portrait">${heroPortrait()}<div class="portrait-lv">Nv ${hero.level}</div></div>`,
    ].join('');

    const cellHtml = (item: ItemInstance | null, i: number): string => {
      if (!item) return `<div class="item-cell empty" data-index="${i}"></div>`;
      const sel = (item.id === this.selectedId ? ' sel' : '') + (this.multi.has(item.id) ? ' multi' : '');
      return `<div class="item-cell r-${item.rarity}${sel}${item.locked ? ' locked' : ''}" data-id="${item.id}" data-index="${i}">
        ${glyphOf(item)}
        <span class="ilvl">${item.ilvl}</span>
        ${item.locked ? `<span class="lock">${icon('lock', 12)}</span>` : ''}
        ${this.isUpgrade(item) ? `<span class="new-up" title="Melhor que o equipado">${icon('up', 12)}</span>` : ''}
      </div>`;
    };
    // espaços vazios até a capacidade (só sem filtro, senão a contagem engana)
    const unfiltered = this.filterSlot === 'all' && this.filterRarity === 'all';
    // ordem manual: cada item na sua célula (com buracos); demais: compactado
    const layout: (ItemInstance | null)[] = unfiltered && this.sortMode === 'manual' ? this.manualLayout() : this.filteredItems();
    if (unfiltered && this.sortMode !== 'manual') while (layout.length < inv.capacity) layout.push(null);
    const cells = layout.map(cellHtml).join('');

    const expandCost = this.core.expandInventoryCost();
    const full = inv.items.length >= inv.capacity;

    return `
    <div class="inv-body">
      <div class="doll">${doll}</div>
      <div class="inv-right">
        <div class="inv-toolbar">
          <h3 class="inv-title">${icon('bag', 12)} Inventário <span class="inv-cap ${full ? 'full' : ''}">${inv.items.length}/${inv.capacity}</span></h3>
          <button data-act="expand" class="gold" title="Comprar +${LOOT.inventory.perPurchase} espaços" ${this.core.state.economy.gold < expandCost ? 'disabled' : ''}>+${LOOT.inventory.perPurchase} espaços · ${coin()} ${formatNum(expandCost)}</button>
        </div>
        <div class="inv-toolbar filters">
          <select data-act="filter-slot" title="Filtrar por slot">
            <option value="all">Todos os slots</option>
            ${slotOrder.map((s) => `<option value="${s}" ${this.filterSlot === s ? 'selected' : ''}>${SLOT_NAMES[s]}</option>`).join('')}
          </select>
          <select data-act="filter-rarity" title="Filtrar por raridade">
            <option value="all">Todas as raridades</option>
            ${RARITY_ORDER.map((r) => `<option value="${r}" ${this.filterRarity === r ? 'selected' : ''}>${RARITY_NAMES[r]}</option>`).join('')}
          </select>
          <select data-act="sort" title="Ordenar">
            <option value="rarity" ${this.sortMode === 'rarity' ? 'selected' : ''}>Ordem: raridade</option>
            <option value="ilvl" ${this.sortMode === 'ilvl' ? 'selected' : ''}>Ordem: iLvl</option>
            <option value="power" ${this.sortMode === 'power' ? 'selected' : ''}>Ordem: poder</option>
            <option value="recent" ${this.sortMode === 'recent' ? 'selected' : ''}>Ordem: mais novos</option>
            <option value="manual" ${this.sortMode === 'manual' ? 'selected' : ''}>Ordem: manual</option>
          </select>
        </div>
        <div class="inv-grid">${cells || '<div class="inv-empty">Nada com esse filtro</div>'}</div>
        <div class="inv-detail">${this.renderDetail()}</div>
        <div class="inv-cards">
          ${this.renderAutomation()}
          ${this.renderMassSell()}
        </div>
      </div>
    </div>`;
  }

  /** Botões de escolha (Ligado/Desligado ou vários níveis) — sem dropdown. */
  private seg(act: string, options: { value: string; label: string }[], current: string): string {
    return `<div class="seg">${options.map((o) =>
      `<button data-act="${act}" data-value="${o.value}" class="${o.value === current ? 'on' : ''}" aria-pressed="${o.value === current}">${o.label}</button>`).join('')}</div>`;
  }

  /** Cartão de automação: o que acontece sozinho quando um baú é aberto. */
  private renderAutomation(): string {
    const auto = this.core.state.automation;
    const below = auto.autoSellBelow;
    const sold = below === 'none' ? [] : below === 'all' ? [...RARITY_ORDER]
      : RARITY_ORDER.filter((r) => RARITY_ORDER.indexOf(r) < RARITY_ORDER.indexOf(below));
    const sellHelp = sold.length
      ? `Itens ${sold.map((r) => `<b class="t-${r}">${RARITY_NAMES[r]}</b>`).join(', ')} viram ouro na hora, sem ocupar espaço.`
        + (auto.autoEquip ? ' Antes, o que for melhor que o seu equipamento é equipado.' : '')
      : 'Todo item novo vai para o inventário.';
    const sellLabel = AUTO_SELL.find((o) => o.value === below)?.label ?? '';
    const summary = `Equipar: ${auto.autoEquip ? 'Ligado' : 'Desligado'} · Vender: ${sellLabel} · Baús: ${auto.autoOpenChests ? 'Ligado' : 'Desligado'}`;
    return `
      <details class="inv-card" ${this.cardsOpen.auto ? 'open' : ''}>
        <summary data-act="toggle-card" data-card="auto"><h3>Automação <span class="dim">· ao abrir baús</span></h3>
          <span class="card-summary">${summary}</span></summary>
        <div class="opt">
          <div class="opt-name">Equipar o que for melhor</div>
          ${this.seg('autoequip', ON_OFF, auto.autoEquip ? 'on' : 'off')}
          <div class="opt-help">Se o item novo tiver mais poder, ele substitui o equipado.</div>
        </div>
        <div class="opt">
          <div class="opt-name">Vender automaticamente</div>
          ${this.seg('autosell', AUTO_SELL, below)}
          <div class="opt-help">${sellHelp}</div>
        </div>
        <div class="opt">
          <div class="opt-name">Abrir baús sozinho</div>
          ${this.seg('autoopen', ON_OFF, auto.autoOpenChests ? 'on' : 'off')}
        </div>
      </details>`;
  }

  /** Cartão "vender agora": um botão por raridade com quantidade e ouro. */
  private renderMassSell(): string {
    const items = this.core.state.inventory.items;
    const rows = RARITY_ORDER.map((r) => {
      const list = items.filter((i) => i.rarity === r && !i.locked);
      const gold = list.reduce((t, i) => t + sellValue(i.ilvl, i.rarity), 0);
      const confirm = this.confirmSell === r;
      return `<button data-act="mass-sell" data-rarity="${r}" class="mass-btn${confirm ? ' danger' : ''}" ${list.length ? '' : 'disabled'}>
        <span class="t-${r}">${confirm ? 'Confirmar?' : RARITY_NAMES[r]}</span>
        <span class="mass-info">${list.length}x · ${coin()} ${formatNum(gold)}</span></button>`;
    }).join('');
    const sellable = items.filter((i) => !i.locked);
    const total = sellable.reduce((t, i) => t + sellValue(i.ilvl, i.rarity), 0);
    return `
      <details class="inv-card" ${this.cardsOpen.sell ? 'open' : ''}>
        <summary data-act="toggle-card" data-card="sell"><h3>Vender agora</h3>
          <span class="card-summary">${sellable.length} itens à venda · ${coin()} ${formatNum(total)}</span></summary>
        <div class="mass-grid">${rows}</div>
        <div class="opt-help">Vende de uma vez todos os itens daquela raridade. Itens travados (${icon('lock', 12)}) ficam.</div>
      </details>`;
  }

  private renderDetail(): string {
    // itens marcados que saíram do inventário (vendidos/equipados) saem da seleção
    const inInv = new Map(this.core.state.inventory.items.map((i) => [i.id, i]));
    for (const id of this.multi) if (!inInv.has(id)) this.multi.delete(id);
    if (this.multi.size) {
      const sel = [...this.multi].map((id) => inInv.get(id)!), free = sel.filter((i) => !i.locked);
      const gold = free.reduce((n, i) => n + sellValue(i.ilvl, i.rarity), 0);
      const dust = free.reduce((n, i) => n + dismantleValue(i.ilvl, i.rarity), 0);
      return `
        <div class="multi-bar">
          <b>${sel.length} selecionado${sel.length > 1 ? 's' : ''}</b>${sel.length > free.length ? ` <span class="dim">(${sel.length - free.length} travado${sel.length - free.length > 1 ? 's' : ''} fica${sel.length - free.length > 1 ? 'm' : ''})</span>` : ''}
          <button data-act="multi-sell" class="gold" ${free.length ? '' : 'disabled'}>Vender ${coin()} ${formatNum(gold)}</button>
          <button data-act="multi-dismantle" ${free.length ? '' : 'disabled'}>${icon('hammer', 12)} ${coin()}${formatNum(dust)}</button>
          <button data-act="multi-clear" data-tip="Limpar a seleção (Esc)">X</button>
        </div>
        <span class="dim">Arraste um dos marcados até a cesta pra vender todos.</span>`;
    }
    const item = this.core.state.inventory.items.find((i) => i.id === this.selectedId);
    if (!item) return '<span class="dim">Clique: ações · Duplo clique ou Shift+clique: equipa · Ctrl+clique: marca vários (Ctrl+A: todos) · Alt+clique: trava · clique no equipado pra tirar.</span>';
    const power = itemPower(item);
    return `
      <div class="detail-item r-${item.rarity}">
        ${glyphOf(item)}
        <div class="detail-info">
          <div class="detail-name t-${item.rarity}">${itemName(item)}</div>
          <div class="detail-sub">${RARITY_NAMES[item.rarity]} · iLvl ${item.ilvl} · poder ${power}</div>
          <div class="detail-stats"><b class="detail-main">${statText(item.mainStat.stat, item.mainStat.value)}</b>${
            item.affixes.length ? `<span class="detail-affixes">${item.affixes.map((a) => statText(a.stat, a.value)).join(' · ')}</span>` : ''}</div>
        </div>
        <div class="detail-actions">
          <button data-act="equip" data-id="${item.id}" class="primary">Equipar</button>
          <button data-act="lock" data-id="${item.id}">${icon('lock', 12)} ${item.locked ? 'Soltar' : 'Travar'}</button>
          <button data-act="sell" data-id="${item.id}" ${item.locked ? 'disabled' : ''}>Vender ${coin()}${formatNum(sellValue(item.ilvl, item.rarity))}</button>
          <button data-act="dismantle" data-id="${item.id}" ${item.locked ? 'disabled' : ''}>${icon('hammer', 12)} ${coin()}${formatNum(dismantleValue(item.ilvl, item.rarity))}</button>
        </div>
      </div>`;
  }

  /** Aba Upgrades: melhorias permanentes compradas com ouro. */
  private renderUpgrades(): string {
    const gold = this.core.state.economy.gold;
    const rows = this.core.upgradeDefs().map((def) => {
      const lvl = this.core.upgradeLevel(def.id);
      const maxed = this.core.isUpgradeMaxed(def.id);
      const cost = this.core.upgradeCostFor(def.id);
      const afford = !maxed && gold >= cost;
      return `
        <div class="upg-row">
          ${icon(def.icon, 32)}
          <div class="upg-info">
            <div class="upg-name">${def.name} <span class="upg-lv">Nv ${lvl}${def.maxLevel ? `/${def.maxLevel}` : ''}</span></div>
            <div class="upg-desc">${def.perLevel}</div>
          </div>
          ${maxed
            ? `<button disabled>Máximo</button>`
            : `<button data-act="buy-upgrade" data-id="${def.id}" class="${afford ? 'gold' : ''}" ${afford ? '' : 'disabled'} data-tip="Comprar (segure para comprar vários)">${coin()} ${formatNum(cost)}</button>`}
        </div>`;
    }).join('');
    return `
      <div class="inv-upgrades">
        <div class="upg-bar">
          <h3 class="inv-title">${icon('up', 12)} Upgrades <span class="dim">· permanentes para esta vida</span></h3>
          <span class="upg-gold">${coin()} ${formatNum(gold)}</span>
        </div>
        <div class="upg-list">${rows}</div>
        <div class="set-note">Os upgrades são zerados pelo <b>prestígio</b> — mas os tokens ganhos dão bônus permanente.</div>
      </div>`;
  }

  /** Item é melhor (poder) que o equipado no slot que ele ocuparia? */
  private isUpgrade(item: ItemInstance): boolean {
    const slots = acceptableSlots(item);
    if (!slots.length) return false;
    const slot = slots.length > 1 ? this.core.ringSlotFor() : slots[0];
    const eq = this.core.state.equipment[slot];
    return !eq || itemPower(item) > itemPower(eq);
  }

  private filteredItems(): ItemInstance[] {
    let items = [...this.core.state.inventory.items];
    if (this.filterSlot !== 'all') {
      items = items.filter((i) => acceptableSlots(i).includes(this.filterSlot as Slot));
    }
    if (this.filterRarity !== 'all') {
      items = items.filter((i) => i.rarity === this.filterRarity);
    }
    const byRarity = (i: ItemInstance) => RARITY_ORDER.indexOf(i.rarity);
    switch (this.sortMode) {
      case 'rarity': items.sort((a, b) => byRarity(b) - byRarity(a) || b.ilvl - a.ilvl); break;
      case 'ilvl': items.sort((a, b) => b.ilvl - a.ilvl || byRarity(b) - byRarity(a)); break;
      case 'power': items.sort((a, b) => itemPower(b) - itemPower(a)); break;
      case 'recent': items.reverse(); break;
      case 'manual': break; // ordem do array (montada arrastando)
    }
    return items;
  }

  // ── segurar pra repetir ───────────────────────────────────────────────────

  private startHold(e: PointerEvent): void {
    if (e.button !== 0) return;
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act="attr"], [data-act="buy-upgrade"]');
    if (!el || el.disabled) return;
    this.stopHold();
    const act = el.dataset.act!, key = (act === 'attr' ? el.dataset.attr : el.dataset.id) ?? '';
    // o 1º ponto vem do clique normal; segurando, repete
    this.hold = { act, key, n: 0, timer: window.setTimeout(() => this.holdTick(), HOLD.delay * 1000) };
  }

  private holdTick(): void {
    const h = this.hold;
    if (!h) return;
    const ok = h.act === 'attr' ? this.core.spendStatPoint(h.key as AttributeKey) : this.core.buyUpgrade(h.key);
    if (!ok) { this.stopHold(); return; } // acabaram os pontos / o ouro
    h.n++;
    this.suppressClick = true; // o clique ao soltar não aplica mais um
    this.render();
    const gap = Math.max(HOLD.min, HOLD.start * Math.pow(HOLD.accel, h.n));
    h.timer = window.setTimeout(() => this.holdTick(), gap * 1000);
  }

  private stopHold(): void {
    if (!this.hold) return;
    clearTimeout(this.hold.timer);
    const repeated = this.hold.n > 0;
    this.hold = null;
    if (repeated) setTimeout(() => { this.suppressClick = false; }); // só o clique deste soltar
  }

  // ── interações ────────────────────────────────────────────────────────────

  private onClick(e: Event): void {
    const target = e.target as HTMLElement;
    if (target.closest('.map-host')) return; // o mapa embutido trata os próprios cliques
    const actEl = target.closest('[data-act]') as HTMLElement | null;
    const cell = target.closest('.item-cell') as HTMLElement | null;
    const dollSlot = target.closest('.doll-slot') as HTMLElement | null;

    if (cell) {
      const id = cell.dataset.id;
      const me = e as MouseEvent;
      if (!id) return;
      if (me.shiftKey) { // equipa rápido
        if (!this.core.equipItem(id)) this.toast('Esse item não pode ser equipado');
        this.selectedId = null; this.multi.delete(id);
      } else if (me.ctrlKey || me.metaKey) { // marca/desmarca pra ação em massa
        if (this.multi.has(id)) this.multi.delete(id); else this.multi.add(id);
        this.selectedId = null;
      } else if (me.altKey) { // trava/destrava
        this.core.toggleLock(id);
      } else {
        this.selectedId = id;
        this.multi.clear();
      }
      this.render();
      return;
    }
    if (dollSlot) {
      const slot = dollSlot.dataset.slot as Slot;
      if (this.core.state.equipment[slot]) {
        if (!this.core.unequipItem(slot)) this.toast('Inventário cheio!');
        this.render();
      }
      return;
    }
    if (!actEl) return;
    const act = actEl.dataset.act!;
    const id = actEl.dataset.id;
    if (act !== 'mass-sell' && this.confirmSell) this.confirmSell = null;

    switch (act) {
      case 'close': this.close(); break;
      case 'attr': this.core.spendStatPoint(actEl.dataset.attr as AttributeKey); this.render(); break;
      case 'extra': {
        const v = actEl.dataset.value as 'upgrades' | 'map';
        this.extra = this.extra === v ? null : v;
        this.render();
        break;
      }
      case 'buy-upgrade':
        if (!this.core.buyUpgrade(actEl.dataset.id ?? '')) this.toast('Ouro insuficiente');
        this.render();
        break;
      case 'equip': if (id) { this.core.equipItem(id); this.selectedId = null; this.render(); } break;
      case 'lock': if (id) { this.core.toggleLock(id); this.render(); } break;
      case 'sell': if (id) { this.core.sellItem(id); this.selectedId = null; this.render(); } break;
      case 'dismantle': if (id) { this.core.dismantleItem(id); this.selectedId = null; this.render(); } break;
      case 'expand':
        if (!this.core.expandInventory()) this.toast('Ouro insuficiente');
        this.render();
        break;
      case 'mass-sell': {
        const r = actEl.dataset.rarity as Rarity;
        if (CONFIRM_SELL.has(r) && this.confirmSell !== r) { this.confirmSell = r; this.render(); break; }
        this.confirmSell = null;
        const total = this.core.sellByRarity(r);
        this.toast(total > 0 ? `Vendido por ${total} ouro` : 'Nada para vender');
        this.render();
        break;
      }
      case 'toggle-card': {
        e.preventDefault();
        const card = actEl.dataset.card as CardId;
        this.cardsOpen[card] = !this.cardsOpen[card];
        try { localStorage.setItem(CARDS_KEY, JSON.stringify(this.cardsOpen)); } catch { /* sem storage: só nesta sessão */ }
        this.render();
        break;
      }
      case 'autoequip': this.core.setAutoEquip(actEl.dataset.value === 'on'); this.render(); break;
      case 'autoopen': this.core.setAutoOpenChests(actEl.dataset.value === 'on'); this.render(); break;
      case 'autosell': this.core.setAutoSellBelow(actEl.dataset.value as Rarity | 'none' | 'all'); this.render(); break;
      case 'multi-sell': this.sellMulti(); break;
      case 'multi-dismantle': {
        let gold = 0;
        for (const mid of this.multi) gold += this.core.dismantleItem(mid);
        this.multi.clear();
        if (gold) this.toast(`Desmanchados por ${formatNum(gold)} de ouro`);
        this.render();
        break;
      }
      case 'multi-clear': this.multi.clear(); this.render(); break;
      default: break;
    }
  }

  private onDblClick(e: Event): void {
    const cell = (e.target as HTMLElement).closest('.item-cell') as HTMLElement | null;
    if (!cell) return;
    const id = cell.dataset.id!;
    this.core.equipItem(id);
    this.selectedId = null;
    this.render();
  }

  private onChange(e: Event): void {
    const target = e.target as HTMLElement;
    const act = target.dataset.act;
    if (act === 'filter-slot') { this.filterSlot = (target as HTMLSelectElement).value; this.render(); }
    else if (act === 'filter-rarity') { this.filterRarity = (target as HTMLSelectElement).value; this.render(); }
    else if (act === 'sort') { this.setSort((target as HTMLSelectElement).value as SortMode); this.render(); }
  }

  // ── tooltip comparativo ───────────────────────────────────────────────────

  private onMouseMove(e: Event): void {
    const cell = (e.target as HTMLElement).closest('.item-cell, .doll-slot.filled') as HTMLElement | null;
    if (!cell) { this.hideTooltip(); return; }
    const item = cell.classList.contains('item-cell')
      ? this.core.state.inventory.items.find((i) => i.id === cell.dataset.id)
      : this.core.state.equipment[cell.dataset.slot as Slot];
    if (!item) { this.hideTooltip(); return; }

    // compara com o que está equipado no slot alvo
    const slots = acceptableSlots(item);
    const targetSlot = slots.length > 1 ? this.core.ringSlotFor() : slots[0];
    const equipped = cell.classList.contains('item-cell') ? this.core.state.equipment[targetSlot] : null;

    const main = item.mainStat;
    const mainVal = PERCENT_STATS.has(main.stat) ? `+${main.value}%` : `+${main.value}`;
    const lines: string[] = [
      // cabeçalho: nome na cor da raridade
      `<div class="tt-head r-${item.rarity}"><span class="t-${item.rarity}">${itemName(item)}</span></div>`,
      // ícone (moldura da raridade) + raridade/slot + atributo principal fixo
      `<div class="tt-top">`
        + `<div class="tt-icon r-${item.rarity}">${glyphOf(item, 40)}</div>`
        + `<div class="tt-topinfo">`
        + `<div class="tt-rarity t-${item.rarity}">${RARITY_NAMES[item.rarity]} · ${SLOT_NAMES[targetSlot]}</div>`
        + `<div class="tt-mainrow"><span>${STAT_LABELS[main.stat] ?? main.stat}</span><b>${mainVal}</b></div>`
        + `<div class="tt-power">Poder ${itemPower(item)}${equipped && equipped.id !== item.id ? ` <span class="dim">vs ${itemPower(equipped)}</span>` : ''}</div>`
        + `</div></div>`,
      // afixos sorteados
      `<div class="tt-band">Atributos aleatórios</div>`,
      `<div class="tt-body">${item.affixes.length
        ? item.affixes.map((a) => `<div class="tt-affix">${statText(a.stat, a.value)}</div>`).join('')
        : '<div class="dim">nenhum</div>'}`,
    ];

    if (equipped && equipped.id !== item.id) {
      lines.push(`<div class="tt-compare">vs <b>${itemName(equipped)}</b> (Nv ${equipped.ilvl}):</div>`);
      const stats = new Map<string, number>();
      stats.set(item.mainStat.stat, item.mainStat.value);
      for (const a of item.affixes) stats.set(a.stat, (stats.get(a.stat) ?? 0) + a.value);
      stats.set(equipped.mainStat.stat, (stats.get(equipped.mainStat.stat) ?? 0) - equipped.mainStat.value);
      for (const a of equipped.affixes) stats.set(a.stat, (stats.get(a.stat) ?? 0) - a.value);
      for (const [stat, raw] of stats) {
        const delta = Math.round(raw * 10) / 10; // soma de floats (3.3999…)
        if (Math.abs(delta) < 0.05) continue;
        const cls = delta > 0 ? 'up' : 'down';
        lines.push(`<div class="tt-stat ${cls}">${delta > 0 ? '+' : ''}${statText(stat, delta).replace('+', '')} ${delta > 0 ? '▲' : '▼'}</div>`);
      }
    }
    lines.push('</div>');
    lines.push(this.setBlock(item));
    // rodapé: valor de venda e nível do item
    lines.push(`<div class="tt-foot"><span>${coin()} ${formatNum(sellValue(item.ilvl, item.rarity))}</span><span>Nv ${item.ilvl}</span></div>`);

    this.tooltip.innerHTML = lines.join('');
    this.tooltip.hidden = false;
    const x = Math.min((e as MouseEvent).clientX + 14, window.innerWidth - this.tooltip.offsetWidth - 10);
    const y = Math.min((e as MouseEvent).clientY + 10, window.innerHeight - this.tooltip.offsetHeight - 10);
    this.tooltip.style.left = `${x}px`;
    this.tooltip.style.top = `${y}px`;
  }

  /** Bloco do set no tooltip: peças equipadas e bônus (ativos acesos). */
  private setBlock(item: ItemInstance): string {
    const def = setById(item.set);
    // set sem bônus, ou item abaixo da raridade que conta no conjunto: nada a mostrar
    if (!def.bonuses.length || !countsForSet(item.rarity)) return '';
    const have = setPieces(Object.values(this.core.state.equipment)).get(def.id) ?? 0;
    return `<div class="tt-band">Conjunto ${def.name} <span class="dim">(${have}/6)</span></div>`
      + `<div class="tt-body">${def.bonuses.map((b) =>
        `<div class="tt-set ${have >= b.pieces ? 'on' : ''}">${b.pieces} peças: ${statText(b.stat, b.value)}</div>`).join('')}</div>`;
  }

  private hideTooltip(): void {
    this.tooltip.hidden = true;
  }

  /** Grid da ordem manual: célula → item (ou vazio), pelas posições salvas;
   *  item novo / sem posição válida ocupa a 1ª célula livre. */
  private manualLayout(): (ItemInstance | null)[] {
    const inv = this.core.state.inventory;
    const cells: (ItemInstance | null)[] = new Array(Math.max(inv.capacity, inv.items.length)).fill(null);
    const rest: ItemInstance[] = [];
    for (const it of inv.items) {
      const p = this.pos[it.id];
      if (p !== undefined && p >= 0 && p < cells.length && !cells[p]) cells[p] = it;
      else rest.push(it);
    }
    for (const it of rest) cells[cells.indexOf(null)] = it;
    // posições = o que está na tela (descarta itens que saíram do inventário)
    this.pos = {};
    cells.forEach((it, i) => { if (it) this.pos[it.id] = i; });
    localStorage.setItem(POS_KEY, JSON.stringify(this.pos));
    return cells;
  }

  /** Muda para a ordem manual partindo do que está na tela. */
  private toManual(): void {
    if (this.sortMode === 'manual') return;
    this.pos = {};
    this.filteredItems().forEach((it, i) => { this.pos[it.id] = i; });
    this.setSort('manual');
  }

  private setSort(mode: SortMode): void {
    this.sortMode = mode;
    localStorage.setItem(SORT_KEY, mode);
  }

  // ── arrastar e soltar ─────────────────────────────────────────────────────
  // Segurar um item (220ms) ou movê-lo com o mouse apertado começa o arrasto.
  // Soltar: slot do boneco = equipa · grid = muda a posição (ordem manual) ·
  // cesta = vende. Item equipado arrastado para o grid = desequipa.

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || this.drag) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.item-cell:not(.empty), .doll-slot.filled');
    if (!el || !this.overlay.contains(el)) return;
    const mouse = e.pointerType === 'mouse';
    this.press = { el, x: e.clientX, y: e.clientY, mouse, timer: window.setTimeout(() => this.startDrag(), 220) };
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
  }

  private onTouchMove = (e: TouchEvent): void => {
    if (this.drag) e.preventDefault(); // arrastando: o dedo não rola a página
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.drag) {
      const p = this.press;
      if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
      if (p.mouse) this.startDrag();      // mouse: mover já arrasta
      else { this.endPress(); return; }   // toque: mexeu antes do tempo = rolagem
    }
    this.moveDrag(e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const dragging = this.drag;
    if (dragging && e.type === 'pointerup') this.drop(e.clientX, e.clientY);
    this.endPress();
    if (dragging) {
      this.suppressClick = true;
      setTimeout(() => { this.suppressClick = false; }); // só o click deste soltar
    }
  };

  private endPress(): void {
    if (this.press) clearTimeout(this.press.timer);
    this.press = null;
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('touchmove', this.onTouchMove);
    if (this.drag) {
      this.drag.ghost.remove();
      this.drag.src.classList.remove('drag-src');
      this.drag.over?.classList.remove('drop-ok', 'drop-bad');
      this.overlay.querySelectorAll('.drop-fit').forEach((el) => el.classList.remove('drop-fit'));
      this.drag = null;
      this.basket.hidden = true;
      this.render();
    }
  }

  private startDrag(): void {
    const p = this.press;
    if (!p || this.drag) return;
    clearTimeout(p.timer);
    const fromSlot = p.el.classList.contains('doll-slot') ? p.el.dataset.slot as Slot : null;
    const item = fromSlot ? this.core.state.equipment[fromSlot] : this.core.state.inventory.items.find((i) => i.id === p.el.dataset.id);
    if (!item) { this.endPress(); return; }
    this.hideTooltip();
    const ghost = document.createElement('div');
    ghost.className = `item-cell r-${item.rarity} drag-ghost`;
    ghost.innerHTML = glyphOf(item);
    document.body.appendChild(ghost);
    p.el.classList.add('drag-src');
    this.drag = { item, fromSlot, src: p.el, ghost, over: null };
    // destaca no boneco onde o item encaixa (anel: os dois slots de anel)
    if (!fromSlot) {
      for (const slot of acceptableSlots(item)) {
        this.overlay.querySelector<HTMLElement>(`.doll-slot[data-slot="${slot}"]`)?.classList.add('drop-fit');
      }
    }
    // cesta de venda logo abaixo do painel do Herói, alinhada à direita
    // arrastando um dos marcados: leva o grupo (a cesta vende todos os destravados)
    const group = !fromSlot && this.multi.has(item.id) && this.multi.size > 1 ? this.groupItems() : null;
    if (group) ghost.insertAdjacentHTML('beforeend', `<span class="drag-count">${this.multi.size}</span>`);
    const sellable = group ? group.length > 0 : !fromSlot && !item.locked;
    const price = group ? group.reduce((n, i) => n + sellValue(i.ilvl, i.rarity), 0) : sellValue(item.ilvl, item.rarity);
    this.basket.className = `sell-basket${sellable ? '' : ' locked'}`;
    this.basket.innerHTML = `<span class="sb-icon">${icon('basket', 60)}</span><span class="sb-label">${fromSlot ? 'Equipado' : group ? `Vender ${group.length}` : item.locked ? 'Travado' : 'Vender'}</span>`
      + (sellable ? `<span class="sb-price">${coin()} ${formatNum(price)}</span>` : '');
    const inv = this.overlay.querySelector('.modal-panel.inv')!.getBoundingClientRect();
    this.basket.hidden = false;
    const bw = this.basket.offsetWidth, bh = this.basket.offsetHeight;
    const GAP = 20; // moldura do painel (12px) + respiro
    // sem espaço embaixo: sobe até caber (fica por cima da borda do painel)
    this.basket.style.left = `${Math.max(12, inv.right - bw)}px`;
    this.basket.style.top = `${Math.min(window.innerHeight - bh - 12, inv.bottom + GAP)}px`;
    this.moveDrag(p.x, p.y);
  }

  /** Zona sob o ponteiro e se o item pode cair nela. */
  private dropZone(x: number, y: number): { el: HTMLElement; ok: boolean } | null {
    const d = this.drag!;
    const hit = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!hit) return null;
    const basket = hit.closest<HTMLElement>('.sell-basket');
    if (basket) {
      const group = !d.fromSlot && this.multi.has(d.item.id) && this.multi.size > 1;
      return { el: basket, ok: group ? this.groupItems().length > 0 : !d.fromSlot && !d.item.locked };
    }
    const slot = hit.closest<HTMLElement>('.doll-slot');
    if (slot && this.overlay.contains(slot)) {
      return { el: slot, ok: !d.fromSlot && acceptableSlots(d.item).includes(slot.dataset.slot as Slot) };
    }
    const cell = hit.closest<HTMLElement>('.item-cell');
    if (cell && this.overlay.contains(cell)) {
      if (d.fromSlot) return { el: cell, ok: this.core.freeSlots() > 0 };
      // mover só com o grid inteiro à vista (filtro esconderia posições)
      return { el: cell, ok: this.filterSlot === 'all' && this.filterRarity === 'all' && cell !== d.src };
    }
    // equipado solto no fundo do grid: desequipa na 1ª célula livre
    const grid = hit.closest<HTMLElement>('.inv-grid');
    if (grid && d.fromSlot && this.overlay.contains(grid)) return { el: grid, ok: this.core.freeSlots() > 0 };
    return null;
  }

  private moveDrag(x: number, y: number): void {
    const d = this.drag;
    if (!d) return;
    d.ghost.style.left = `${x}px`;
    d.ghost.style.top = `${y}px`;
    const z = this.dropZone(x, y);
    if (d.over && d.over !== z?.el) d.over.classList.remove('drop-ok', 'drop-bad');
    d.over = z?.el ?? null;
    if (z) {
      z.el.classList.toggle('drop-ok', z.ok);
      z.el.classList.toggle('drop-bad', !z.ok);
    }
  }

  private drop(x: number, y: number): void {
    const d = this.drag!;
    const z = this.dropZone(x, y);
    if (!z) return;
    if (!z.ok) {
      if (z.el.classList.contains('sell-basket')) this.toast(d.fromSlot ? 'Desequipe antes de vender' : 'Item travado: destrave para vender');
      else if (z.el.classList.contains('doll-slot')) this.toast('Esse item não vai nesse slot');
      else if (d.fromSlot) this.toast('Inventário cheio!');
      return;
    }
    if (z.el.classList.contains('sell-basket') && this.multi.has(d.item.id) && this.multi.size > 1) {
      this.sellMulti();
    } else if (z.el.classList.contains('sell-basket')) {
      const gold = this.core.sellItem(d.item.id);
      if (this.selectedId === d.item.id) this.selectedId = null;
      if (gold) this.toast(`Vendido por ${formatNum(gold)} de ouro`);
    } else if (z.el.classList.contains('doll-slot')) {
      this.core.equipItem(d.item.id, z.el.dataset.slot as Slot);
      if (this.selectedId === d.item.id) this.selectedId = null;
    } else if (d.fromSlot) {
      const t = Number(z.el.dataset.index);
      if (!this.core.unequipItem(d.fromSlot)) return;
      // solto numa célula vazia: o item cai exatamente nela
      if (this.sortMode === 'manual' && z.el.classList.contains('empty') && !Number.isNaN(t)) {
        this.pos[d.item.id] = t;
        localStorage.setItem(POS_KEY, JSON.stringify(this.pos));
      }
    } else {
      // posição livre: célula vazia recebe o item; ocupada troca os dois
      const t = Number(z.el.dataset.index);
      if (Number.isNaN(t)) return;
      this.toManual();
      const layout = this.manualLayout();
      const other = layout[t];
      const from = this.pos[d.item.id];
      if (other && other.id !== d.item.id) this.pos[other.id] = from;
      this.pos[d.item.id] = t;
      localStorage.setItem(POS_KEY, JSON.stringify(this.pos));
    }
  }

  /** Marcados que podem ser vendidos (destravados e ainda no inventário). */
  private groupItems(): ItemInstance[] {
    return this.core.state.inventory.items.filter((i) => this.multi.has(i.id) && !i.locked);
  }

  private sellMulti(): void {
    let gold = 0, n = 0;
    for (const it of this.groupItems()) { gold += this.core.sellItem(it.id); n++; }
    this.multi.clear();
    this.selectedId = null;
    if (n) this.toast(`${n} vendido${n > 1 ? 's' : ''} por ${formatNum(gold)} de ouro`);
    this.render();
  }

  /** Ctrl+A: marca todos os itens à vista (respeita os filtros). Esc: limpa. */
  private onKey = (e: KeyboardEvent): void => {
    if (!this.open) return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      for (const el of this.overlay.querySelectorAll<HTMLElement>('.inv-grid .item-cell[data-id]')) this.multi.add(el.dataset.id!);
      this.selectedId = null;
      this.render();
    } else if (e.key === 'Escape' && this.multi.size) {
      e.stopImmediatePropagation(); // 1º Esc limpa a seleção; o próximo fecha o modal
      this.multi.clear();
      this.render();
    }
  };

  private toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast toast-info inv-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }
}