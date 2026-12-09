// ─────────────────────────────────────────────────────────────────────────────
// Interface do Roguelike: HUD (corações, vida, nível, ouro, relíquias), barra
// de habilidades (energia, Corrente, cooldowns, pausa tática, 0,5×), mapa do
// ato, escolhas 1 de 3, equipamento (boneco, bolsa, gemas, conjuntos), saque,
// loja, Forja, eventos, tela inicial e de fim. Só desenha; regras em session.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { icon, itemIcon } from '../ui/pixelIcons';
import { ROGUE } from '../config/rogue';
import { SLOTS, type Slot } from '../core/types';
import { setById } from '../data/sets';
import { SKILLS, RELICS, REACTIONS, type EventDef, type SkillDef } from './content';
import { RogueChestPlayer } from './chestPlayer';
import { DOLL_POS, SLOT_GHOST } from '../ui/inventoryModal';
import { itemTipHtml, gemTipHtml, simpleTipHtml, setTipResolver, hideRichTip, amuletTipHtml, skillTipHtml } from './itemTooltip';
import { ShopStage, SELL_MIME } from './art/shopStage';
import { RestStage } from './art/restStage';
import { MapWindow } from './mapWindow';
import { amuletArt } from './amulets';
import { HEROES, heroSheetUrl } from '../assets/manifest';
import { pedestalOf, TAG_COLOR } from './art/scenePreview';
import { placeholderUrl, RARITY_AURA } from './art/shopScene';
import { Particles } from '../ui/chestFx';
import { tone } from '../ui/audio';
import {
  LOCKED, CHALLENGES, CLASSES, DUST_SHOP, SEALS, lockedName, buyUnlock, buyDustItem, toggleDustItem, chainColor, chestHue,
} from './meta';
import { RogueSession, NODE_NAMES } from './session';
import {
  type Pick, type RunState, type ShopOffer, maxHp, xpToNext, reachable, nodeById, loadMeta, saveRun, interest,
  skillSlots, relicPrice, itemSellPrice, STAT_BONUS, bagLayout, restOptions, applyPick,
} from './run';
import {
  type RunItem, type RunGem, GEM_KINDS, EDITIONS, itemName, itemStats, statText, catOf, setBonuses, setCounts, itemPower,
} from './items';

const fmtMult = (m: number): string => String(m).replace('.', ',');
const FAMILY = { soma: { sign: '+', name: 'Soma' }, mult: { sign: '×', name: 'Multiplica' }, regra: { sign: '!', name: 'Regra' } };
const RARITY_PT = { common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
const RELIC_RARITY_PT = { common: 'comum', rare: 'raro', legendary: 'lendário' };
const STAT_NAMES = { damage: 'Dano', hp: 'Vida máxima', speed: 'Velocidade de ataque', crit: 'Chance de crítico' };
const SLOT_PT: Record<Slot, string> = {
  weapon: 'Arma', offhand: 'Mão secundária', helm: 'Cabeça', chest: 'Peito', gloves: 'Mãos', boots: 'Pés',
  ring1: 'Anel', ring2: 'Anel', amulet: 'Amuleto', bracelet: 'Bracelete',
};
const CAT_PT = { weapon: 'na arma', armor: 'na armadura', jewel: 'nas joias' };

/** Texto de dica de um item (nome, raridade, atributos, gemas, conjunto). */
function itemTip(it: RunItem): string {
  const lines = [`${itemName(it)} · ${RARITY_PT[it.rarity]} · ${SLOT_PT[it.slot]}`, ...itemStats(it).map(statText)];
  const free = it.gems.filter((g) => !g).length;
  if (it.gems.length) lines.push(`Encaixes: ${it.gems.length - free}/${it.gems.length}`);
  lines.push(`Conjunto ${setById(it.set).name}`);
  if (it.edition) lines.push(`${EDITIONS[it.edition].name}: ${EDITIONS[it.edition].item}`);
  return lines.join(' · ');
}

function gemTip(g: RunGem): string {
  const k = GEM_KINDS[g.kind];
  return `${k.name} (${k.tag}) · ${(['weapon', 'armor', 'jewel'] as const).map((c) => `${CAT_PT[c]}: ${statText(g.rolls[c])}`).join(' · ')}`;
}

const gemDot = (g: RunGem | null): string => g
  ? `<i class="rg-gemdot" style="background:${GEM_KINDS[g.kind].color}"></i>`
  : '<i class="rg-gemdot empty"></i>';

const RAR_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;

function itemCell(it: RunItem, attrs = ''): string {
  return `<div class="rg-item r-${it.rarity}${it.edition ? ` ed-${it.edition}` : ''}" data-rtip="item:${it.uid}" ${attrs}>${itemIcon(it, 40)}
    <span class="rg-item-gems">${it.gems.map(gemDot).join('')}</span>${it.plus ? `<b class="rg-plus">+${it.plus}</b>` : ''}</div>`;
}

export class RogueUi {
  private hud: HTMLElement;
  private bar: HTMLElement;
  private overlay: HTMLElement;
  private toasts: HTMLElement;
  /** a faixa de relíquias só é refeita quando muda (senão o arrastar quebra) */
  private relicKey = '';
  /** painel de equipamento aberto por cima de uma luta: volta a correr ao fechar */
  private gearFromFight = false;
  private gearSel: { item?: string; slot?: Slot; gem?: string } = {};
  private chests = new RogueChestPlayer(() => this.s.core.state.settings.flashIntensity);
  /** cosmético: cor da Corrente */
  private chainCol = chainColor();

  constructor(private s: RogueSession, private onMenu: () => void, private onNewRun: () => void) {
    const root = document.getElementById('hud-root')!;
    root.innerHTML = `
      <div class="hud rogue-hud">
        <div class="hud-left">
          <div class="rg-hearts"></div>
          <div class="hud-stage-box"><span class="hud-stage">ATO 1</span><span class="hud-biome rg-where"></span></div>
          <div class="hud-money rg-money">
            <span class="hud-gold rg-gold" data-tip="Ouro da run: loja e eventos. Ao vencer uma luta rende juros (+1 a cada 5 guardados).">${icon('coin', 24)}<span></span></span>
            <span class="hud-gold hud-dust rg-dust" data-tip="Pó: moeda permanente do roguelike (desbloqueios e opções). Vem ao fim de cada run.">${icon('dust', 24)}<span></span></span>
          </div>
        </div>
        <div class="hud-center">
          <div class="bar-row">${icon('heart', 24)}<div class="bar hp"><div class="bar-fill"></div><span class="bar-text"></span></div></div>
          <div class="bar-row">${icon('star', 24)}<div class="bar xp"><div class="bar-fill"></div><span class="bar-text"></span></div></div>
        </div>
        <div class="hud-right">
          <div class="rg-relics"></div>
          <button class="hud-btn icon-btn" data-act="gear" data-tip="Equipamento (E)">${icon('bag', 24)}</button>
          <button class="hud-btn icon-btn" data-act="map" data-tip="Ver o mapa do ato">${icon('map', 24)}</button>
          <button class="hud-btn icon-btn" data-act="menu" data-tip="Voltar ao menu (a run fica salva)">${icon('home', 24)}</button>
        </div>
      </div>
      <div class="hud-toasts"></div>`;
    this.hud = root.querySelector('.rogue-hud')!;
    this.toasts = root.querySelector('.hud-toasts')!;
    // relíquias disparam da esquerda pra direita: arrastar troca a ordem
    let dragFrom = -1;
    root.addEventListener('dragstart', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-relic]');
      if (!el) return;
      dragFrom = Number(el.dataset.relic);
      e.dataTransfer?.setData('text/plain', el.dataset.relic!);
      e.dataTransfer?.setData(SELL_MIME, `amulet:${el.dataset.id}`); // soltar no vendedor vende
    });
    root.addEventListener('dragover', (e) => { if ((e.target as HTMLElement).closest('[data-relic]')) e.preventDefault(); });
    root.addEventListener('drop', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-relic]');
      if (!el || dragFrom < 0) return;
      e.preventDefault();
      const to = Number(el.dataset.relic), list = this.s.run.relics;
      const [moved] = list.splice(dragFrom, 1);
      list.splice(to, 0, moved);
      dragFrom = -1;
      saveRun(this.s.run);
      this.relicKey = '';
      this.refresh();
    });
    root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'menu') this.onMenu();
      else if (act === 'map') this.peekMap();
      else if (act === 'gear') this.openGear();
    });
    this.mapWin.body.addEventListener('click', (e) => this.onMapClick(e));

    this.bar = document.createElement('div');
    this.bar.className = 'rg-skillbar';
    document.body.appendChild(this.bar);
    this.bar.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      const i = t.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      if (i !== undefined) { e.preventDefault(); this.s.cast(Number(i)); return; }
      if (t.closest('[data-pause]')) { e.preventDefault(); this.togglePause(); }
      else if (t.closest('[data-slow]')) { e.preventDefault(); this.toggleSlow(); }
      else if (t.closest('[data-dev-auto]')) { e.preventDefault(); this.s.auto = !this.s.auto; this.refresh(); }
      else if (t.closest('[data-dev-fast]')) {
        e.preventDefault();
        const st = this.s.core.state.settings as { speed: number };
        st.speed = st.speed === 4 ? 1 : 4;
        this.refresh();
      }
    });

    // dica rica de item/gema/oferta em qualquer lugar do roguelike
    setTipResolver((k) => this.richTip(k));

    this.overlay = document.createElement('div');
    this.overlay.className = 'modal-overlay rg-overlay';
    this.overlay.hidden = true;
    document.getElementById('modal-root')!.appendChild(this.overlay);

    // DEV: gerar eventos (igual ao botão BAÚS do idle: hover mostra a lista)
    if (import.meta.env.DEV) {
      const wrap = document.createElement('div');
      wrap.className = 'devlab-chests';
      wrap.innerHTML = `<div class="devlab-chest-menu"><button class="devlab-toggle" data-ev="shop">Loja</button><button class="devlab-toggle" data-ev="rest">Descanso</button></div>
        <button class="devlab-toggle" title="Gerar eventos (dev)">EVENTOS</button>`;
      wrap.addEventListener('click', (e) => {
        const ev = (e.target as HTMLElement).closest<HTMLElement>('[data-ev]')?.dataset.ev;
        if (ev === 'shop') {
          // descanso na tela: some antes (volta ao estado de antes dele)
          if (this.restStage.open) { this.restStage.hide(() => {}); this.s.paused = this.restFrom === 'fight' ? false : this.s.paused; }
          this.s.devShop();
        } else if (ev === 'rest') this.devRest();
      });
      document.body.appendChild(wrap);
    }

    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const n = Number(e.key);
      if (n >= 1 && n <= 5) { e.preventDefault(); this.s.cast(n - 1); }
      else if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
      else if (e.key === 'e' || e.key === 'E') this.openGear();
      else if (e.key === 'Escape' && this.gearEl) this.closeGear();
    });
    if (localStorage.getItem('EM_rogue_slow') === '1') (s.core.state.settings as { speed: number }).speed = 0.5;
    setInterval(() => this.refresh(), 100);
    this.refresh();
  }

  // ── Pausa tática e 0,5× (acessibilidade) ───────────────────────────────────

  private togglePause(): void {
    if (this.s.paused) return; // só no meio da luta
    this.s.tactical = !this.s.tactical;
    this.refresh();
  }

  private toggleSlow(): void {
    const st = this.s.core.state.settings as { speed: number };
    st.speed = st.speed === 0.5 ? 1 : 0.5;
    localStorage.setItem('EM_rogue_slow', st.speed === 0.5 ? '1' : '0');
    this.refresh();
  }

  // ── HUD e barra (a cada 100 ms) ────────────────────────────────────────────

  refresh(): void {
    const { run, core } = this.s;
    const live = !this.s.paused;
    // a luta voltou a correr: o mapa sai da janela (transição)
    if (this.mapWin.visible && !this.s.paused && this.mapMode !== 'peek') this.mapWin.hide();
    const hp = this.hpHold ?? (live ? core.state.hero.hp : run.hp), max = live ? core.getStats().maxHp : maxHp(run);
    const h = this.hud;
    h.querySelector('.rg-hearts')!.innerHTML = Array.from({ length: run.maxHearts }, (_, i) =>
      `<span class="rg-heart${i < run.hearts ? '' : ' lost'}">${icon('heart', 36)}</span>`).join('');
    const node = this.s.node ?? (run.at ? nodeById(run, run.at) : undefined);
    h.querySelector('.hud-stage')!.textContent = run.act > 3 ? `SEM FIM ${run.act - 3}` : `ATO ${run.act}`;
    h.querySelector('.rg-where')!.textContent = node ? (node.kind === 'boss' ? 'Chefão' : `Andar ${node.layer + 1} · ${NODE_NAMES[node.kind]}`) : 'Largada';
    h.querySelector('.rg-gold span')!.textContent = String(run.gold);
    h.querySelector('.rg-dust span')!.textContent = String(loadMeta().dust);
    const hpBar = h.querySelector<HTMLElement>('.bar.hp')!;
    hpBar.querySelector<HTMLElement>('.bar-fill')!.style.transform = `scaleX(${Math.max(0, Math.min(1, hp / max))})`;
    hpBar.querySelector('.bar-text')!.textContent = `${Math.max(0, Math.round(hp))} / ${max}`;
    hpBar.classList.toggle('low', hp / max < 0.3);
    const need = xpToNext(run.level);
    const xpBar = h.querySelector<HTMLElement>('.bar.xp')!;
    xpBar.querySelector<HTMLElement>('.bar-fill')!.style.transform = `scaleX(${Math.min(1, run.xp / need)})`;
    xpBar.querySelector('.bar-text')!.textContent = `NV ${run.level} · ${run.xp}/${need}`;

    const strip = h.querySelector<HTMLElement>('.rg-relics')!;
    const key = run.relics.join(',');
    if (key !== this.relicKey) {
      this.relicKey = key;
      strip.innerHTML = Array.from({ length: ROGUE.relicSlots }, (_, i) => {
        const r = RELICS[run.relics[i]];
        if (!r) return '<span class="rg-relic empty"></span>';
        return `<span class="rg-relic f-${r.family} rr-${r.rarity}" draggable="true" data-relic="${i}" data-id="${r.id}" data-rtip="amu:${r.id}">
          <i>${FAMILY[r.family].sign}</i>${itemIcon(amuletArt(r.id), 24)}</span>`;
      }).join('');
    }
    const now = Date.now();
    for (const el of strip.querySelectorAll<HTMLElement>('[data-id]')) el.classList.toggle('pop', now - (this.s.relicFlash[el.dataset.id!] ?? 0) < 350);

    // barra de habilidades
    const pips = Array.from({ length: this.s.energyMax() }, (_, i) => `<i style="--f:${Math.max(0, Math.min(1, this.s.energy - i))}"></i>`).join('');
    const chain = this.s.chain.len;
    const slots = Array.from({ length: skillSlots(run) }, (_, i) => {
      const st = this.s.slot(i);
      if (!st) return `<div class="rg-slot empty"><span class="rg-key">${i + 1}</span></div>`;
      const sk = SKILLS[st.id];
      const lvl = run.skills[i].lvl;
      const cdPct = st.cdMax ? (st.cd / st.cdMax) * 100 : 0;
      const ed = run.skills[i].edition;
      return `<button class="rg-slot tag-${sk.tag}${st.ready ? ' ready' : ''}${st.next ? ' next' : ''}${ed ? ` ed-${ed}` : ''}" data-slot="${i}"
          data-rtip="skill:${sk.id}">
        <span class="rg-cd" style="height:${cdPct}%"></span>
        <span class="rg-key">${i + 1}</span>
        <span class="rg-cost">${st.wild ? `?${'◆'.repeat(st.cost)}` : '◆'.repeat(st.cost)}</span>
        <span class="rg-name">${sk.name}</span>
        <span class="rg-lvl">${'★'.repeat(lvl)}</span>
      </button>`;
    }).join('');
    const slow = (core.state.settings as { speed: number }).speed === 0.5;
    this.bar.innerHTML = `
      <div class="rg-energy"><span>ENERGIA</span><div class="rg-pips">${pips}</div>
        <b class="rg-chain${chain > 1 && !this.s.paused ? ' on' : ''}" style="--chain:${this.chainCol}">CORRENTE ×${fmtMult(this.s.paused ? 1 : this.s.chainMult(Math.max(1, chain)))}</b>
        <button class="rg-mini${this.s.tactical ? ' on' : ''}" data-pause data-tip="Pausa tática (Espaço): para a luta pra planejar">${this.s.tactical ? 'PAUSADO' : 'PAUSA'}</button>
        <button class="rg-mini${slow ? ' on' : ''}" data-slow data-tip="Velocidade 0,5× (mais tempo pra montar a Corrente)">0,5×</button>
        ${import.meta.env.DEV ? `<button class="rg-mini rg-dev${this.s.auto ? ' on' : ''}" data-dev-auto data-tip="DEV: usa as habilidades sozinho (cura com vida baixa, monta a Corrente 1→2→3→4)">AUTO</button>
        <button class="rg-mini rg-dev${(core.state.settings as { speed: number }).speed === 4 ? ' on' : ''}" data-dev-fast data-tip="DEV: combate 4× mais rápido">4×</button>` : ''}</div>
      <div class="rg-slots">${slots}</div>`;
    document.body.classList.toggle('rg-tactical', this.s.tactical);
  }

  toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast toast-info';
    el.textContent = msg;
    this.toasts.appendChild(el);
    setTimeout(() => el.classList.add('fade'), 1800);
    setTimeout(() => el.remove(), 2200);
  }

  // ── Descanso (cena do acampamento) ───────────────────────────────────────────

  /** escolhas do descanso: [0] = curar (fogueira), o resto = melhorias (pergaminhos nos tocos) */
  private restPicks: Pick[] = [];
  private restStage = new RestStage({
    scrolls: () => [0, 1].map((i) => { const p = this.restPicks[i + 1]; return p?.kind === 'upgrade' ? TAG_COLOR[SKILLS[p.id].tag] : null; }),
    tips: () => ({ fire: 'rest:fire', scrolls: [0, 1].map((i) => { const p = this.restPicks[i + 1]; return p?.kind === 'upgrade' ? `up:${p.id}` : null; }) }),
    pick: (choice) => {
      const p = choice === 'fire' ? this.restPicks[0] : this.restPicks[choice + 1];
      if (!p) return;
      const from = this.restStage.point(choice);
      const hpBefore = this.s.run.hp;
      this.restApply(p);
      // a escolha voa: a cura pra barra de vida (que pisca), o pergaminho pra habilidade na barra
      if (from && p.kind === 'heal') {
        this.hpHold = hpBefore;
        this.fly(`<span class="rg-fly-heart">${icon('heart', 36)}</span>`, from, 'hp:', '#ff5a5a', 1);
      } else if (from && p.kind === 'upgrade') {
        const col = TAG_COLOR[SKILLS[p.id].tag];
        this.fly(`<img class="px-icon" src="${placeholderUrl({ kind: 'scroll', color: col, up: true, price: 0 })}">`, from, `skill:${p.id}`, col, 2);
      }
      this.refresh();
      // a fogueira aviva um instante e a cena desce
      setTimeout(() => this.restStage.hide(() => this.restDone()), 650);
    },
  });
  private restFrom: 'fight' | 'map' | 'shop' = 'fight';
  private restApply: (p: Pick) => void = () => {};
  private restDone: () => void = () => {};

  /** Descanso (nó do mapa): cena do acampamento; fogueira = picks[0], pergaminhos = melhorias */
  showRest(picks: Pick[], apply: (p: Pick) => void, done: () => void): void {
    this.close();
    this.renderMap('event');
    if (this.gearEl) this.closeGear();
    this.restPicks = picks;
    this.restApply = apply;
    this.restDone = done;
    this.restStage.show();
  }

  /** DEV: mostra a cena do descanso (de novo se já estiver na tela); tira o mapa e a loja da frente */
  private devRest(): void {
    if (!this.restStage.open) {
      this.restFrom = this.s.shop ? 'shop' : this.s.paused ? 'map' : 'fight';
      this.s.paused = true;
    }
    this.close();
    this.renderMap('event');
    if (this.gearEl) this.closeGear();
    if (this.shopStage.open) this.shopStage.hide(() => document.body.classList.remove('rg-shopping'));
    // dev: a escolha vale de verdade; depois volta pra onde estava (luta, mapa ou loja)
    this.restPicks = restOptions(this.s.run);
    this.restApply = (p) => { applyPick(this.s.run, p); saveRun(this.s.run); };
    this.restDone = () => {
      if (this.restFrom === 'fight') { this.s.paused = false; this.refresh(); }
      else if (this.restFrom === 'shop') this.showShop();
      else this.showMap();
    };
    this.restStage.show();
  }

  // ── Voo de item comprado (pedestal → inventário / ícone da bolsa) ──────────

  /** voos em andamento; o destino é recalculado a cada quadro (fechar o inventário no meio do
   *  voo desvia pro ícone da bolsa no HUD) */
  private flights: { el: HTMLElement; from: { x: number; y: number }; t0: number; key: string; col: string; rar: number }[] = [];
  /** partículas do voo (rastro e estouro na chegada), como na abertura de baús; canvas em 1/3 da tela */
  private fxCv: HTMLCanvasElement | null = null;
  private fx = new Particles();
  private fxLast = 0;
  /** vida mostrada na HUD enquanto a poção voa (a barra só enche quando ela chega) */
  private hpHold: number | undefined;
  /** chaves cujo lugar no inventário fica escondido até o voo pousar */
  private incoming = new Set<string>();
  private flyRaf = 0;

  private fly(html: string, from: { x: number; y: number }, key: string, col = '#ffd23f', rar = 0): void {
    if (!this.fxCv) {
      this.fxCv = document.createElement('canvas');
      this.fxCv.className = 'rg-flight-fx';
      document.body.appendChild(this.fxCv);
    }
    const el = document.createElement('div');
    el.className = 'rg-flight';
    el.innerHTML = html;
    document.body.appendChild(el);
    this.flights.push({ el, from, t0: performance.now(), key, col, rar });
    this.fxLast = performance.now();
    this.incoming.add(key);
    if (!this.flyRaf) this.flyRaf = requestAnimationFrame((t) => this.stepFlights(t));
  }

  /** onde o item tem que chegar agora */
  private flightTarget(key: string): { x: number; y: number; slot: boolean } {
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const center = (el: Element | null | undefined): { x: number; y: number } | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    };
    if (kind === 'hp') return { ...(center(this.hud.querySelector('.bar.hp')) ?? { x: 40, y: 40 }), slot: true };
    if (kind === 'skill') {
      const i = this.s.run.skills.findIndex((x) => x.id === id);
      const p = center(this.bar.querySelector(`[data-slot="${i}"]`));
      if (p) return { ...p, slot: true };
    }
    if (this.gearEl) {
      const sel = kind === 'bag' ? `[data-bag="${id}"]` : kind === 'gem' ? `[data-gem="${id}"]` : `[data-amu-id="${id}"]`;
      const p = center(this.gearEl.querySelector(sel));
      if (p) return { ...p, slot: true };
    }
    // inventário fechado: ícone da bolsa no HUD (amuleto: o lugar dele na faixa do HUD)
    const hud = kind === 'amu' ? this.hud.querySelector(`.rg-relic[data-id="${id}"]`) : this.hud.querySelector('[data-act="gear"]');
    const p = center(hud ?? this.hud.querySelector('[data-act="gear"]'));
    return { ...(p ?? { x: 40, y: 40 }), slot: false };
  }

  private stepFlights(now: number): void {
    const DUR = 750, S = 3;
    const cv = this.fxCv!;
    const W = Math.ceil(innerWidth / S), H = Math.ceil(innerHeight / S);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const dt = Math.min(0.05, (now - this.fxLast) / 1000);
    this.fxLast = now;
    this.flights = this.flights.filter((f) => {
      const t = Math.min(1, (now - f.t0) / DUR);
      const k = t * t * (3 - 2 * t); // suave no começo e no fim
      const to = this.flightTarget(f.key);
      // curva: sobe um pouco antes de descer no destino
      const cx = (f.from.x + to.x) / 2, cy = Math.min(f.from.y, to.y) - 90;
      const x = (1 - k) * (1 - k) * f.from.x + 2 * (1 - k) * k * cx + k * k * to.x;
      const y = (1 - k) * (1 - k) * f.from.y + 2 * (1 - k) * k * cy + k * k * to.y;
      const scale = to.slot ? 1 : 1 - 0.55 * k; // indo pro ícone, encolhe
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
      // rastro de brilho (como o voo dos itens dos baús)
      this.fx.glint(x / S + (Math.random() - 0.5) * 4, y / S + (Math.random() - 0.5) * 4, f.col, 0, 0.35);
      if (t < 1) return true;
      this.fx.spark(to.x / S, to.y / S, 10 + f.rar * 3, [f.col, '#fff6c0'], 40, 60, 0.5);
      const [fk] = f.key.split(':');
      if (fk === 'hp') this.healLanded();
      else {
        // mesmo som do item chegando na bolsa na abertura de baús
        tone(1000 + f.rar * 150, 0.05, 'square', 0.03);
        if (fk === 'skill') this.bar.querySelector(`[data-slot="${this.s.run.skills.findIndex((x) => x.id === f.key.slice(6))}"]`)?.classList.add('landed');
        setTimeout(() => this.bar.querySelectorAll('.landed').forEach((e) => e.classList.remove('landed')), 400);
      }
      // pousou: revela o lugar no inventário (com um pulinho) ou pisca o ícone da bolsa
      f.el.remove();
      this.incoming.delete(f.key);
      if (this.gearEl) {
        const [kind, id] = [f.key.slice(0, f.key.indexOf(':')), f.key.slice(f.key.indexOf(':') + 1)];
        const sel = kind === 'bag' ? `[data-bag="${id}"]` : kind === 'gem' ? `[data-gem="${id}"]` : `[data-amu-id="${id}"]`;
        const cell = this.gearEl.querySelector<HTMLElement>(sel);
        if (cell) { cell.classList.remove('incoming'); cell.classList.add('landed'); setTimeout(() => cell.classList.remove('landed'), 400); }
      }
      if (!to.slot && fk !== 'skill') {
        const icon = this.hud.querySelector<HTMLElement>('[data-act="gear"]');
        icon?.classList.add('bag-pulse');
        setTimeout(() => icon?.classList.remove('bag-pulse'), 450);
      }
      return false;
    });
    this.fx.update(dt);
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    this.fx.draw(ctx);
    this.flyRaf = this.flights.length || this.fx.list.length ? requestAnimationFrame((t) => this.stepFlights(t)) : 0;
  }

  /** a poção chegou na barra de vida: enche e pisca de vermelho a parte curada, com som de cura */
  private healLanded(): void {
    const max = maxHp(this.s.run);
    const from = this.hpHold ?? this.s.run.hp;
    this.hpHold = undefined;
    this.refresh();
    const bar = this.hud.querySelector<HTMLElement>('.bar.hp');
    if (bar && this.s.run.hp > from) {
      const flash = document.createElement('div');
      flash.className = 'rg-heal-flash';
      flash.style.left = `${(from / max) * 100}%`;
      flash.style.width = `${((this.s.run.hp - from) / max) * 100}%`;
      bar.appendChild(flash);
      setTimeout(() => flash.remove(), 900);
    }
    // acorde subindo (cura)
    tone(523, 0.09, 'triangle', 0.04);
    tone(659, 0.09, 'triangle', 0.04, 0, 0.07);
    tone(784, 0.14, 'triangle', 0.04, 0, 0.14);
    tone(1046, 0.2, 'sine', 0.03, 0, 0.21);
  }

  // ── Telas por cima ─────────────────────────────────────────────────────────

  private open(html: string, cls: string): HTMLElement {
    this.overlay.innerHTML = `<div class="modal-panel rg-panel ${cls}">${html}</div>`;
    this.overlay.hidden = false;
    return this.overlay.querySelector('.modal-panel')!;
  }

  close(): void { this.overlay.hidden = true; this.overlay.innerHTML = ''; }

  /** Mapa do ato. `choose`: clicar num nó alcançável começa ele. */
  /** Mapa do ato (na janela de combate). `choose`: clicar num nó alcançável começa ele. */
  showMap(choose = true): void { this.renderMap(choose ? 'choose' : 'event'); }

  // ── Mapa dentro da janela de combate ──────────────────────────────────────

  private mapWin = new MapWindow();
  /** 'choose': escolher o caminho · 'event': só olhar, por baixo de um evento · 'peek': aberto pelo HUD na luta */
  private mapMode: 'choose' | 'event' | 'peek' = 'event';
  private peekWasPaused = false;

  private renderMap(mode: 'choose' | 'event' | 'peek'): void {
    const { run } = this.s;
    this.mapMode = mode;
    const can = new Set(mode === 'choose' ? reachable(run).map((n) => n.id) : []);
    const top = ROGUE.map.layers; // camada do chefe
    const pos = (n: { layer: number; x: number }): { x: number; y: number } => ({ x: 6 + n.x * 88, y: 95 - (n.layer / top) * 90 });
    const lines = run.nodes.flatMap((n) => n.next.map((id) => {
      const a = pos(n), b = pos(nodeById(run, id)!);
      const walked = run.visited.includes(n.id) && (run.visited.includes(id) || can.has(id));
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${walked ? 'walked' : ''}"/>`;
    })).join('');
    const ICON = { fight: 'sword', elite: 'skull', rest: 'heart', shop: 'coin', forge: 'hammer', event: 'clover', sanctuary: 'star', boss: 'skull' };
    const here = this.s.node?.id ?? run.at;
    const nodes = run.nodes.map((n) => {
      const p = pos(n);
      const state = (run.visited.includes(n.id) ? ' done' : can.has(n.id) ? ' can' : '') + (n.id === here ? ' here' : '');
      return `<button class="rg-node k-${n.kind}${state}" style="left:${p.x}%;top:${p.y}%" data-node="${n.id}"
        data-tip="${NODE_NAMES[n.kind]}" ${can.has(n.id) ? '' : 'tabindex="-1"'}>${icon(ICON[n.kind], n.kind === 'boss' ? 48 : 24)}</button>`;
    }).join('');
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas')?.getBoundingClientRect();
    const mapH = Math.max(Math.round((game?.height ?? 360) * 1.6), (top + 1) * 62);
    const act = run.act > 3 ? `Sem fim ${run.act - 3}` : `Ato ${run.act}`;
    const node = this.s.node;
    const hint = mode === 'choose' ? 'Escolha o próximo caminho' : mode === 'peek' ? 'Mapa do ato' : node ? NODE_NAMES[node.kind] : 'Mapa do ato';
    this.mapWin.body.innerHTML = `
      <header class="rg-mapwin-head"><b>Mapa · ${act} · ${this.s.biome.name}</b><span class="dim">${hint}</span>
        ${mode === 'peek' ? '<button class="rg-btn" data-close>Voltar à luta</button>' : ''}</header>
      <div class="rg-map" style="height:${mapH}px"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${nodes}</div>
      <div class="rg-legend">${icon('sword', 12)} Luta · ${icon('skull', 12)} Elite · ${icon('heart', 12)} Descanso · ${icon('coin', 12)} Loja · ${icon('hammer', 12)} Forja · ${icon('clover', 12)} Evento · ${icon('star', 12)} Santuário</div>`;
    const wasVisible = this.mapWin.visible;
    this.mapWin.show(`${act} · ${this.s.biome.name}`, hint);
    // começa centrado no que importa: os caminhos possíveis ou onde o herói está
    if (!wasVisible || mode === 'choose') requestAnimationFrame(() => this.mapWin.center(this.mapWin.body.querySelector('.rg-node.can') ?? this.mapWin.body.querySelector('.rg-node.here')));
  }

  private onMapClick(e: Event): void {
    const t = e.target as HTMLElement;
    if (t.closest('[data-close]')) { this.closePeek(); return; }
    if (this.mapMode !== 'choose') return;
    const id = t.closest<HTMLElement>('.rg-node.can')?.dataset.node;
    if (!id) return;
    this.renderMap('event'); // escolheu: o mapa para de aceitar clique
    this.s.choose(id);       // luta: a sessão despausa e o refresh tira o mapa da janela
  }

  /** Mapa pelo botão do HUD: na luta, pausa e mostra na janela; de novo (ou "Voltar"), fecha. */
  private peekMap(): void {
    if (this.mapWin.visible) { if (this.mapMode === 'peek') this.closePeek(); return; }
    this.peekWasPaused = this.s.paused;
    this.s.paused = true;
    this.renderMap('peek');
  }

  private closePeek(): void {
    this.mapWin.hide();
    this.s.paused = this.peekWasPaused;
    this.refresh();
  }

  private pickCard(p: Pick, i: number): string {
    let name = '', desc = '', kind = '', art = '';
    switch (p.kind) {
      case 'skill': {
        const s = SKILLS[p.id]; name = s.name; kind = `Nova habilidade · ${s.wild ? 'custo ?' : `custo ${s.cost}`} · ${s.tag}`; desc = s.desc;
        if (p.edition) { name += ` (${EDITIONS[p.edition].name})`; desc += ` ${EDITIONS[p.edition].skill}`; }
        break;
      }
      case 'upgrade': {
        const s = SKILLS[p.id], lvl = this.s.run.skills.find((x) => x.id === p.id)?.lvl ?? 1;
        name = `${s.name} ${'★'.repeat(lvl + 1)}`; kind = 'Melhorar habilidade';
        desc = `+${Math.round(ROGUE.skillLevel.mult * 100)}% de força e −${Math.round(ROGUE.skillLevel.cooldown * 100)}% de recarga.`;
        break;
      }
      case 'stat': name = STAT_NAMES[p.stat]; kind = 'Atributo'; desc = `+${Math.round(STAT_BONUS[p.stat] * 100)}${p.stat === 'crit' ? ' pontos' : '%'} até o fim da run.`; break;
      case 'relic': { const r = RELICS[p.id]; name = r.name; kind = `Amuleto ${RELIC_RARITY_PT[r.rarity]} · ${FAMILY[r.family].sign} ${FAMILY[r.family].name}`; desc = r.desc; art = itemIcon(amuletArt(p.id), 32); break; }
      case 'discard': { const r = RELICS[p.id]; name = r.name; kind = `Vender este (+${Math.floor(relicPrice(p.id) / 2)} de ouro)`; desc = r.desc; art = itemIcon(amuletArt(p.id), 32); break; }
      case 'keep': name = 'Ficar com os meus'; kind = 'Recusar'; desc = 'O amuleto novo vai embora.'; break;
      case 'skipGold': name = 'Pular'; kind = 'Ouro'; desc = `Não escolher nada e levar +${ROGUE.levelSkipGold} de ouro.`; break;
      case 'heal': name = 'Descansar'; kind = 'Cura'; desc = `Recupera ${Math.round(ROGUE.restHeal * 100)}% da vida máxima.`; break;
      case 'dropItem': {
        const g = this.s.findGem(p.uid);
        if (g) { const k = GEM_KINDS[g.kind]; name = k.name; kind = 'Descartar · Gema'; desc = gemTip(g).split(' · ').slice(1).join(' · '); break; }
        const it = this.s.findItem(p.uid);
        if (it) { name = itemName(it); kind = `Descartar · ${RARITY_PT[it.rarity]}`; desc = itemStats(it).map(statText).join(', '); art = itemIcon(it, 32); }
        break;
      }
      case 'chestItem': {
        const it = this.s.findItem(p.uid);
        if (it) { name = itemName(it); kind = `Item ${RARITY_PT[it.rarity]} · ${SLOT_PT[it.slot]}`; desc = itemStats(it).map(statText).join(', '); art = itemIcon(it, 32); }
        break;
      }
      case 'gemPick': {
        const g = this.s.gemChoice.find((x) => x.uid === p.uid);
        if (g) { const k = GEM_KINDS[g.kind]; name = k.name; kind = `Gema · ${k.tag}`; desc = gemTip(g).split(' · ').slice(1).join(' · '); }
        break;
      }
    }
    const rr = p.kind === 'relic' ? ` rr-${RELICS[p.id].rarity}` : p.kind === 'chestItem' ? ` ri-${this.s.findItem(p.uid)?.rarity}` : '';
    const rtip = p.kind === 'chestItem' ? `item:${p.uid}` : p.kind === 'gemPick' ? `gem:${p.uid}`
      : p.kind === 'dropItem' ? (this.s.findGem(p.uid) ? `gem:${p.uid}` : `item:${p.uid}`)
      : p.kind === 'relic' || p.kind === 'discard' ? `amu:${p.id}` : p.kind === 'skill' ? `skill:${p.id}` : p.kind === 'upgrade' ? `up:${p.id}` : '';
    return `<button class="rg-card k-${p.kind}${rr}" data-i="${i}"${rtip ? ` data-rtip="${rtip}"` : ''}>${art}<em>${kind}</em><b>${name}</b><span>${desc}</span></button>`;
  }

  showPicks(title: string, picks: Pick[], onPick: (p: Pick) => void): void {
    const panel = this.open(`
      <header class="inv-head center"><h2>${title}</h2></header>
      <p class="dim center">Escolha 1.</p>
      <div class="rg-cards">${picks.map((p, i) => this.pickCard(p, i)).join('')}</div>`, 'rg-pick-panel');
    panel.addEventListener('click', (e) => {
      const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
      if (i === undefined) return;
      this.close();
      onPick(picks[Number(i)]);
      this.refresh();
    });
  }

  /** Saque de uma vitória (itens já na bolsa; gemas na bolsa de gemas). */
  showLoot(items: RunItem[], gems: RunGem[], onDone: () => void): void {
    const panel = this.open(`
      <header class="inv-head center"><h2>Saque</h2></header>
      <div class="rg-loot">
        ${items.map((it) => `<div class="rg-loot-row" data-rtip="item:${it.uid}">${itemCell(it)}<span><b class="t-${it.rarity}">${itemName(it)}</b><br>${RARITY_PT[it.rarity]} · ${SLOT_PT[it.slot]} · ${itemStats(it).map(statText).join(', ')}</span></div>`).join('')}
        ${gems.map((g) => `<div class="rg-loot-row" data-rtip="gem:${g.uid}"><i class="rg-gembig" style="background:${GEM_KINDS[g.kind].color}"></i><span><b>${GEM_KINDS[g.kind].name}</b><br>${gemTip(g).split(' · ').slice(1).join(' · ')}</span></div>`).join('')}
      </div>
      <div class="rg-actions"><button class="rg-btn" data-gear>${icon('bag', 12)} Equipar agora</button><button class="rg-btn gold" data-go>Continuar</button></div>`, 'rg-loot-panel');
    panel.querySelector('[data-go]')!.addEventListener('click', () => { this.close(); onDone(); });
    panel.querySelector('[data-gear]')!.addEventListener('click', () => this.openGear(onDone));
  }

  // ── Equipamento (painel no estilo do inventário do idle, preso à esquerda) ──

  /** painel aberto (fica no espaço livre à esquerda da janela de combate, sem escurecer) */
  private gearEl: HTMLElement | null = null;
  /** Ctrl+clique: vários itens marcados (descartar/vender juntos) */
  private gearMulti = new Set<string>();
  /** o que está sendo arrastado dentro do painel */
  private drag: { src: 'bag' | 'worn' | 'gem'; uid: string; slot?: Slot } | null = null;

  get gearOpen(): boolean { return !!this.gearEl; }

  /** Abre/fecha o equipamento. No meio da luta, a luta pausa enquanto ele está aberto. */
  openGear(_back?: () => void): void {
    if (this.gearEl) { this.closeGear(); return; }
    this.gearFromFight = !this.s.paused;
    if (this.gearFromFight) this.s.paused = true;
    this.gearSel = {};
    this.gearMulti.clear();
    const el = document.createElement('div');
    el.className = 'modal-panel inv rg-inv';
    document.body.appendChild(el);
    this.gearEl = el;
    this.bindGear(el);
    this.renderGear();
    this.placeGear();
    this.animHero();
  }

  private closeGear(): void {
    this.gearEl?.remove();
    this.gearEl = null;
    this.gearMulti.clear();
    hideRichTip();
    if (this.gearFromFight) { this.s.paused = false; this.gearFromFight = false; }
  }

  /** ocupa o espaço livre à esquerda da janela de combate; o tamanho dos slots acompanha */
  private placeGear(): void {
    const el = this.gearEl;
    if (!el) return;
    const game = document.querySelector<HTMLCanvasElement>('#game-container canvas');
    const hud = document.getElementById('hud-root')?.getBoundingClientRect().bottom ?? 0;
    const free = game ? game.getBoundingClientRect().left - 8 - 16 : 460;
    const w = Math.max(380, Math.min(760, free - 8));
    el.style.width = `${w}px`;
    el.style.left = `${Math.max(8, (free - w) / 2 + 8)}px`;
    el.style.top = `${hud + 8}px`;
    el.style.maxHeight = `${innerHeight - hud - 16}px`;
    el.style.setProperty('--s', `${Math.max(48, Math.min(80, Math.floor((w - 70) / 8.2)))}px`);
  }

  /** herói animado (idle do jogo: frames 0–3 da folha do cavaleiro, 5 fps) no retrato */
  private heroImg: HTMLImageElement | null = null;
  private animHero(): void {
    this.heroImg ??= Object.assign(new Image(), { src: heroSheetUrl('knight') });
    const step = (now: number): void => {
      if (!this.gearEl) return;
      requestAnimationFrame(step);
      const cv = this.gearEl.querySelector<HTMLCanvasElement>('.rg-hero-anim');
      const img = this.heroImg!;
      if (!cv || !img.complete || !img.naturalWidth) return;
      const ctx = cv.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      const f = Math.floor(now / 200) % 4; // 5 fps
      ctx.clearRect(0, 0, cv.width, cv.height);
      // recorte do corpo dentro do frame (altura toda: a cabeça não corta); proporções
      // medidas no frame 142x111, valem para qualquer resolução (heroes.json)
      const { fw, fh } = HEROES.knight;
      ctx.drawImage(img, f * fw + fw * 26 / 142, 0, fw * 90 / 142, fh, 0, 0, cv.width, cv.height);
    };
    requestAnimationFrame(step);
  }

  /** item por uid (bolsa ou vestido) */
  private gearItem(uid: string): RunItem | undefined {
    return this.s.run.bag.find((x) => x.uid === uid) ?? Object.values(this.s.run.equipment).find((x) => x?.uid === uid) ?? undefined;
  }

  /** onde o item pode entrar no boneco (anel: os dois anéis) */
  private fitSlots(it: RunItem): Slot[] {
    return it.slot === 'ring1' || it.slot === 'ring2' ? ['ring1', 'ring2'] : [it.slot];
  }

  /** melhor que o vestido no mesmo lugar? (seta verde, como no idle) */
  private isUpgrade(it: RunItem): boolean {
    const worn = this.fitSlots(it).map((sl) => this.s.run.equipment[sl]);
    if (worn.some((w) => !w)) return true;
    return itemPower(it) > Math.min(...worn.map((w) => itemPower(w!)));
  }

  private clearDropMarks(): void {
    this.gearEl?.querySelectorAll('.drop-fit').forEach((x) => x.classList.remove('drop-fit'));
  }

  private bindGear(el: HTMLElement): void {
    window.addEventListener('resize', () => this.placeGear());
    let amuFrom = -1;
    el.addEventListener('dragstart', (e) => {
      const t = e.target as HTMLElement;
      const dt = e.dataTransfer!;
      const bagEl = t.closest<HTMLElement>('[data-bag]');
      const wornEl = t.closest<HTMLElement>('.doll-slot[draggable="true"]');
      const gemEl = t.closest<HTMLElement>('[data-gem]');
      const amu = t.closest<HTMLElement>('[data-amu]');
      if (bagEl || wornEl) {
        const slot = wornEl?.dataset.slot as Slot | undefined;
        const uid = bagEl?.dataset.bag ?? (slot ? this.s.run.equipment[slot]?.uid : undefined);
        if (!uid) return;
        this.drag = { src: bagEl ? 'bag' : 'worn', uid, slot };
        // vários marcados (Ctrl): vende todos juntos no vendedor
        const group = bagEl && this.gearMulti.has(uid) && this.gearMulti.size > 1 ? [...this.gearMulti] : null;
        dt.setData(SELL_MIME, group ? `items:${group.join(',')}` : `item:${uid}`);
        dt.setData('text/plain', uid);
        // destaca onde ele encaixa (como no idle)
        const it = this.gearItem(uid);
        if (it && bagEl) for (const sl of this.fitSlots(it)) el.querySelector(`.doll-slot[data-slot="${sl}"]`)?.classList.add('drop-fit');
        if (wornEl) el.querySelector('.rg-bag-grid')?.classList.add('drop-fit');
        return;
      }
      if (gemEl) {
        this.drag = { src: 'gem', uid: gemEl.dataset.gem! };
        dt.setData(SELL_MIME, `gem:${gemEl.dataset.gem}`);
        dt.setData('text/plain', gemEl.dataset.gem!);
        // destaca os itens com encaixe livre
        for (const cell of el.querySelectorAll<HTMLElement>('[data-bag], .doll-slot.filled')) {
          const uid = cell.dataset.bag ?? this.s.run.equipment[cell.dataset.slot as Slot]?.uid;
          const it = uid ? this.gearItem(uid) : undefined;
          if (it?.gems.some((g) => !g)) cell.classList.add('drop-fit');
        }
        return;
      }
      if (amu) {
        amuFrom = Number(amu.dataset.amu);
        dt.setData('text/plain', amu.dataset.amu!);
        const id = this.s.run.relics[amuFrom];
        if (id) dt.setData(SELL_MIME, `amulet:${id}`);
      }
    });
    el.addEventListener('dragend', () => { this.drag = null; this.clearDropMarks(); });
    el.addEventListener('dragover', (e) => {
      if ((e.target as HTMLElement).closest('[data-amu], .doll-slot, [data-cell], .rg-bag-grid')) e.preventDefault();
    });
    el.addEventListener('drop', (e) => {
      const t = e.target as HTMLElement;
      const d = this.drag;
      this.drag = null;
      this.clearDropMarks();
      const amu = t.closest<HTMLElement>('[data-amu]');
      if (amu && amuFrom >= 0) {
        e.preventDefault();
        const list = this.s.run.relics;
        const [moved] = list.splice(amuFrom, 1);
        list.splice(Number(amu.dataset.amu), 0, moved);
        amuFrom = -1;
        saveRun(this.s.run);
        this.relicKey = '';
        this.renderGear();
        return;
      }
      if (!d) return;
      e.preventDefault();
      const slotEl = t.closest<HTMLElement>('.doll-slot');
      const bagEl = t.closest<HTMLElement>('[data-bag]');
      const cellEl = t.closest<HTMLElement>('[data-cell]');
      const cell = cellEl ? Number(cellEl.dataset.cell) : -1;
      if (d.src === 'gem') {
        // gema solta num item: encrusta; numa célula vazia/outra gema: muda de lugar
        const uid = bagEl?.dataset.bag ?? (slotEl ? this.s.run.equipment[slotEl.dataset.slot as Slot]?.uid : undefined);
        if (uid) this.s.socket(d.uid, uid);
        else if (cell >= 0) this.s.moveBag(d.uid, cell);
      } else if (d.src === 'bag' && slotEl) {
        this.s.equip(d.uid);
      } else if (d.src === 'bag' && cell >= 0) {
        this.s.moveBag(d.uid, cell); // qualquer célula da bolsa (ocupada: troca)
      } else if (d.src === 'worn' && d.slot && (cell >= 0 || t.closest('.rg-bag-grid'))) {
        if (cell >= 0 && !bagEl && !cellEl!.dataset.gem) this.s.unequipTo(d.slot, cell); else this.s.unequip(d.slot);
      }
      this.gearSel = {};
      this.renderGear();
    });
    el.addEventListener('dblclick', (e) => {
      const t = e.target as HTMLElement;
      const bag = t.closest<HTMLElement>('[data-bag]')?.dataset.bag;
      if (bag) { this.s.equip(bag); this.gearSel = {}; this.renderGear(); return; }
      const slot = t.closest<HTMLElement>('.doll-slot')?.dataset.slot as Slot | undefined;
      if (slot && this.s.run.equipment[slot]) { this.s.unequip(slot); this.gearSel = {}; this.renderGear(); }
    });
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const me = e as MouseEvent;
      const sel = this.gearSel, run = this.s.run;
      if (t.closest('[data-close]')) { this.closeGear(); return; }
      if (t.closest('[data-equip]') && sel.item) { this.s.equip(sel.item); this.gearSel = {}; this.renderGear(); return; }
      if (t.closest('[data-discard]') && sel.item) { this.s.discardItem(sel.item); this.gearSel = {}; this.renderGear(); return; }
      if (t.closest('[data-unequip]') && sel.slot) { this.s.unequip(sel.slot); this.gearSel = {}; this.renderGear(); return; }
      if (t.closest('[data-multi-discard]')) { for (const uid of this.gearMulti) this.s.discardItem(uid); this.gearMulti.clear(); this.renderGear(); return; }
      if (t.closest('[data-multi-clear]')) { this.gearMulti.clear(); this.renderGear(); return; }
      const gem = t.closest<HTMLElement>('[data-gem]')?.dataset.gem;
      if (gem) { this.gearSel = sel.gem === gem ? {} : { gem }; this.gearMulti.clear(); this.renderGear(); return; }
      const bagUid = t.closest<HTMLElement>('[data-bag]')?.dataset.bag;
      const slot = t.closest<HTMLElement>('.doll-slot')?.dataset.slot as Slot | undefined;
      const wornUid = slot ? run.equipment[slot]?.uid : undefined;
      const uid = bagUid ?? wornUid;
      if (sel.gem && uid) { this.s.socket(sel.gem, uid); this.gearSel = {}; this.renderGear(); return; }
      if (!uid) return;
      if (me.shiftKey) {                       // Shift: veste/tira rápido
        if (bagUid) this.s.equip(bagUid); else if (slot) this.s.unequip(slot);
        this.gearSel = {};
      } else if (me.altKey) {                  // Alt: trava/destrava
        this.s.toggleLock(uid);
      } else if ((me.ctrlKey || me.metaKey) && bagUid) { // Ctrl: marca vários
        if (this.gearMulti.has(bagUid)) this.gearMulti.delete(bagUid); else this.gearMulti.add(bagUid);
        this.gearSel = {};
      } else {
        this.gearSel = bagUid ? { item: bagUid } : { slot };
        this.gearMulti.clear();
      }
      this.renderGear();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.gearEl) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        for (const it of this.s.run.bag) this.gearMulti.add(it.uid);
        this.renderGear();
      }
    }, true);
  }

  /** dica rica de qualquer coisa do roguelike (data-rtip) */
  private richTip(key: string): string | null {
    const [kind, id] = key.split(':');
    const run = this.s.run;
    if (kind === 'item') {
      const it = this.gearItem(id) ?? this.s.findItem(id) ?? this.s.shop?.offers.find((o) => o.item?.uid === id)?.item
        ?? this.s.chestChoice.find((x) => x.uid === id);
      if (!it) return null;
      const worn = this.fitSlots(it).map((sl) => run.equipment[sl]).find((w) => w && w.uid !== it.uid);
      const foot = `${it.locked ? '🔒 travado · ' : ''}vende por ${itemSellPrice(it)} de ouro`;
      return itemTipHtml(it, worn ?? undefined, run.equipment, foot);
    }
    if (kind === 'rest') {
      const heal = Math.round(maxHp(run) * ROGUE.restHeal);
      return simpleTipHtml('Descansar', 'Fogueira', `Recupera ${Math.round(ROGUE.restHeal * 100)}% da vida máxima (+${heal}).`, '#ff7a80',
        `vida ${run.hp} → ${Math.min(maxHp(run), run.hp + heal)} / ${maxHp(run)}`);
    }
    if (kind === 'amu') {
      const r = RELICS[id];
      if (!r) return null;
      const own = run.relics.includes(id);
      return amuletTipHtml(r, own ? `vende por ${Math.floor(relicPrice(id) / 2)} de ouro · arraste pra mudar a ordem` : '');
    }
    if (kind === 'skill' || kind === 'up') {
      const def = SKILLS[id];
      if (!def) return null;
      const own = run.skills.find((x) => x.id === id);
      return skillTipHtml(def, own?.lvl ?? 1, own?.edition, own && kind === 'skill' ? `tecla ${run.skills.indexOf(own) + 1}` : '', kind === 'up');
    }
    if (kind === 'gem') {
      const g = this.s.findGem(id) ?? this.s.shop?.offers.find((o) => o.gem?.uid === id)?.gem;
      return g ? gemTipHtml(g) : null;
    }
    if (kind === 'shop') {
      const i = Number(id);
      const offers = this.s.shop ? [{ potion: true, price: this.s.potionPrice(), sold: this.s.shop.potion }, ...this.s.shop.offers] : [];
      const o = offers[i] as ShopOffer | undefined;
      if (!o || o.sold) return simpleTipHtml('Vendido', '', 'Esse pedestal está vazio.');
      const price = `${o.price} de ouro${run.gold < o.price ? ' · ouro insuficiente' : ''}`;
      if (o.item) return this.richTip(`item:${o.item.uid}`)!.replace(/<div class="tt-foot">[\s\S]*<\/div>$/, '') + `<div class="tt-foot">${price}</div>`;
      if (o.gem) return gemTipHtml(o.gem, price);
      if (o.potion) return simpleTipHtml('Poção', 'Cura', `Recupera ${Math.round(ROGUE.shop.potionHeal * 100)}% da vida.`, '#ff7a80', price);
      const p = o.pick;
      if (p?.kind === 'relic') return amuletTipHtml(RELICS[p.id], price);
      if (p?.kind === 'skill') return skillTipHtml(SKILLS[p.id], 1, p.edition, price);
      if (p?.kind === 'upgrade') return skillTipHtml(SKILLS[p.id], run.skills.find((x) => x.id === p.id)?.lvl ?? 1, undefined, price, true);
      const [n, k, d] = this.offerInfo(o);
      return simpleTipHtml(n, k, d, 'var(--gold)', price);
    }
    return null;
  }

  private renderGear(): void {
    const el = this.gearEl;
    if (!el) return;
    hideRichTip();
    const { run } = this.s;
    const sel = this.gearSel;
    const scroll = el.scrollTop;
    const extras = (it: RunItem): string => `<span class="rg-item-gems">${it.gems.map(gemDot).join('')}</span>`
      + `${it.plus ? `<b class="rg-plus">+${it.plus}</b>` : ''}${it.locked ? `<span class="lock">${icon('lock', 12)}</span>` : ''}`;
    // boneco (como no idle: 2 colunas de cada lado do retrato), arrastável
    const doll = [
      ...DOLL_POS.map(([slot, col, row]) => {
        const it = run.equipment[slot];
        const on = sel.slot === slot ? ' sel' : '';
        return `<div class="doll-slot ${it ? `r-${it.rarity} filled` : ''}${it?.edition ? ` ed-${it.edition}` : ''}${on}" data-slot="${slot}"
          ${it ? `draggable="true" data-rtip="item:${it.uid}"` : `data-tip="${SLOT_PT[slot]}"`} style="grid-column:${col};grid-row:${row}">
          ${it ? `${itemIcon(it, 48)}${extras(it)}` : icon(SLOT_GHOST[slot], 48, undefined, 'ghost')}</div>`;
      }),
      `<div class="portrait"><canvas class="rg-hero-anim" width="90" height="111"></canvas><div class="portrait-lv">Nv ${run.level}</div></div>`,
    ].join('');
    // bolsa: itens e gemas dividem os espaços
    const itemCell = (it: RunItem, n: number): string => `<div data-cell="${n}" class="item-cell r-${it.rarity}${it.edition ? ` ed-${it.edition}` : ''}${sel.item === it.uid ? ' sel' : ''}${this.gearMulti.has(it.uid) ? ' multi' : ''}${it.locked ? ' locked' : ''}${this.incoming.has(`bag:${it.uid}`) ? ' incoming' : ''}"
      data-bag="${it.uid}" draggable="true" data-rtip="item:${it.uid}">${itemIcon(it, 48)}${extras(it)}${this.isUpgrade(it) ? `<span class="new-up">${icon('up', 12)}</span>` : ''}</div>`;
    const gemCell = (g: RunGem, n: number): string => `<div data-cell="${n}" class="item-cell rg-gem-cell${sel.gem === g.uid ? ' sel' : ''}${this.incoming.has(`gem:${g.uid}`) ? ' incoming' : ''}" data-gem="${g.uid}" draggable="true" data-rtip="gem:${g.uid}">
      <i class="rg-gembig" style="width:22px;height:22px;background:${GEM_KINDS[g.kind].color}"></i></div>`;
    // posição livre: cada coisa fica na célula onde foi posta (como no idle)
    const layout = bagLayout(run);
    const used = layout.filter(Boolean).length;
    const cells = layout.map((x, n) => (!x ? `<div class="item-cell empty" data-cell="${n}"></div>` : 'slot' in x ? itemCell(x, n) : gemCell(x, n))).join('');
    const amulets = Array.from({ length: ROGUE.relicSlots }, (_, i) => {
      const id = run.relics[i], r = id ? RELICS[id] : undefined;
      return r ? `<div class="rg-amulet f-${r.family} rr-${r.rarity}${this.incoming.has(`amu:${id}`) ? ' incoming' : ''}" draggable="true" data-amu="${i}" data-amu-id="${id}" data-rtip="amu:${id}">
        <i>${FAMILY[r.family].sign}</i>${itemIcon(amuletArt(id), 40)}</div>`
        : '<div class="rg-amulet empty"></div>';
    }).join('');
    const counts = setCounts(run.equipment);
    const sets = [...counts.entries()].map(([id, n]) => `<div class="rg-set"><b>${setById(id).name} (${n})</b>${setBonuses(id).map((b) =>
      `<span class="${n >= b.pieces ? 'on' : ''}">${b.pieces}: ${b.desc}</span>`).join('')}</div>`).join('') || '<span class="dim">Vista peças do mesmo conjunto pra ligar bônus (2, 4 e 6).</span>';
    // detalhe do selecionado (como o painel de detalhe do idle)
    const chosen = sel.item ? run.bag.find((x) => x.uid === sel.item) : sel.slot ? run.equipment[sel.slot] : undefined;
    let detail = '<span class="dim">Clique: detalhes · duplo clique, Shift+clique ou arrastar pro boneco: veste · arrastar o vestido pra bolsa: tira · Ctrl+clique: marca vários (Ctrl+A: todos) · Alt+clique: trava · arraste a gema até o item pra encrustar.</span>';
    if (this.gearMulti.size) {
      detail = `<b>${this.gearMulti.size} marcados</b><div class="detail-actions"><button data-multi-discard>Descartar</button><button data-multi-clear>X</button></div>
        ${this.s.shop ? '<span class="dim">Arraste um dos marcados até o vendedor pra vender todos.</span>' : ''}`;
    } else if (sel.gem) {
      const g = run.gemBag.find((x) => x.uid === sel.gem);
      if (g) detail = `<b>${GEM_KINDS[g.kind].name}</b> · ${gemTip(g).split(' · ').slice(1).join(' · ')}<br><span class="dim">Arraste até um item com encaixe livre (ou clique no item).</span>`;
    } else if (chosen) {
      const cat = catOf(chosen.slot);
      detail = `<div class="detail-item r-${chosen.rarity}">${itemIcon(chosen, 48)}<div class="detail-info">
        <div class="detail-name t-${chosen.rarity}">${itemName(chosen)}${chosen.locked ? ` ${icon('lock', 12)}` : ''}</div>
        <div class="detail-sub">${RARITY_PT[chosen.rarity]} · ${SLOT_PT[chosen.slot]} · Conjunto ${setById(chosen.set).name}</div>
        <div class="detail-stats">${itemStats(chosen).map(statText).join(' · ')}</div>
        <div class="detail-sub">Encaixes: ${chosen.gems.map((g) => (g ? `${GEM_KINDS[g.kind].name} (${statText(g.rolls[cat])})` : 'vazio')).join(', ') || 'nenhum'}</div>
        </div></div>
        <div class="detail-actions">${sel.item
          ? '<button class="gold" data-equip>Vestir</button><button data-discard>Descartar</button>'
          : '<button data-unequip>Tirar</button>'}</div>`;
    }
    const full = used >= ROGUE.items.bagSize;
    el.innerHTML = `
      <header class="inv-head">
        <h2>${icon('bag', 24)} Equipamento</h2>
        <button data-close class="inv-close" data-tip="Fechar (E)" aria-label="Fechar">X</button>
      </header>
      <div class="inv-body">
        <div class="doll">${doll}</div>
        <div class="inv-right">
          <div class="inv-toolbar"><h3 class="inv-title">${icon('bag', 12)} Bolsa <span class="inv-cap ${full ? 'full' : ''}">${used}/${ROGUE.items.bagSize}</span></h3></div>
          ${this.s.shop ? '<div class="rg-sell-hint">Arraste um item, gema ou amuleto até o vendedor pra vender.</div>' : ''}
          <div class="inv-grid rg-bag-grid">${cells}</div>
          <div class="inv-detail">${detail}</div>
          <h3 class="inv-title">Amuletos <span class="dim">(ativam da esquerda pra direita)</span></h3>
          <div class="rg-amulets">${amulets}</div>
          <h3 class="inv-title">Conjuntos</h3><div class="rg-sets">${sets}</div>
        </div>
      </div>`;
    el.scrollTop = scroll;
  }

  // ── Forja ──────────────────────────────────────────────────────────────────

  showForge(onDone: () => void): void {
    const { run } = this.s;
    let mode: 'upgrade' | 'socket' | 'fuse' = 'upgrade';
    const render = (): void => {
      const items = [...Object.values(run.equipment).filter((x): x is RunItem => !!x), ...run.bag];
      const pairs = this.s.fusePairs();
      let body = '';
      if (mode === 'fuse') {
        body = pairs.length ? pairs.map(([a, b], i) => `<button class="rg-forge-row" data-pair="${i}">${itemCell(a)}${itemCell(b)}
          <span>${itemName(a)} ×2 → <b>${RARITY_PT[a.rarity]} vira o próximo</b></span></button>`).join('')
          : '<p class="dim center">Nenhum par igual na bolsa (mesma base e raridade).</p>';
      } else {
        const ok = (it: RunItem): boolean => (mode === 'upgrade' ? it.plus < ROGUE.items.plusMax : it.gems.length < 2);
        body = items.length ? `<div class="rg-bag">${items.map((it) => `<div class="rg-bag-cell${ok(it) ? '' : ' off'}" data-forge="${it.uid}">${itemCell(it)}</div>`).join('')}</div>`
          : '<p class="dim center">Você ainda não tem itens.</p>';
      }
      const tab = (m: typeof mode, label: string): string => `<button class="rg-btn${mode === m ? ' gold' : ''}" data-mode="${m}">${label}</button>`;
      const panel = this.open(`
        <header class="inv-head center"><h2>Forja</h2></header>
        <p class="center dim">Uma ação por visita.</p>
        <div class="rg-actions">${tab('upgrade', `Melhorar item (+${Math.round(ROGUE.items.plusMult * 100)}%)`)}${tab('socket', 'Abrir encaixe')}${tab('fuse', 'Fundir 2 iguais')}</div>
        <div class="rg-forge">${body}</div>
        <div class="rg-actions"><button class="rg-btn" data-leave>Sair sem usar</button></div>`, 'rg-forge-panel');
      panel.addEventListener('click', (e) => {
        const t = e.target as HTMLElement;
        const m = t.closest<HTMLElement>('[data-mode]')?.dataset.mode as typeof mode | undefined;
        if (m) { mode = m; render(); return; }
        if (t.closest('[data-leave]')) { this.close(); onDone(); return; }
        const uid = t.closest<HTMLElement>('[data-forge]:not(.off)')?.dataset.forge;
        if (uid && (mode === 'upgrade' ? this.s.forgeUpgrade(uid) : this.s.forgeSocket(uid))) { this.close(); onDone(); return; }
        const pair = t.closest<HTMLElement>('[data-pair]')?.dataset.pair;
        if (pair !== undefined) {
          const [a, b] = pairs[Number(pair)];
          if (this.s.forgeFuse(a.uid, b.uid)) { this.close(); onDone(); }
        }
      });
    };
    render();
  }

  // ── Loja ───────────────────────────────────────────────────────────────────

  /** [nome, tipo, descrição] de uma oferta da loja (dica do pedestal). */
  private offerInfo(o: ShopOffer): [string, string, string] {
    if (o.item) return [itemName(o.item), `Item ${RARITY_PT[o.item.rarity]} · ${SLOT_PT[o.item.slot]}`, itemStats(o.item).map(statText).join(', ')];
    if (o.gem) { const g = GEM_KINDS[o.gem.kind]; return [g.name, `Gema · ${g.tag}`, gemTip(o.gem).split(' · ').slice(1).join(' · ')]; }
    const p = o.pick;
    if (p?.kind === 'skill') { const s = SKILLS[p.id]; return [s.name + (p.edition ? ` (${EDITIONS[p.edition].name})` : ''), `Habilidade · ${s.wild ? 'custo ?' : `custo ${s.cost}`} · ${s.tag}`, s.desc]; }
    if (p?.kind === 'relic') { const r = RELICS[p.id]; return [r.name, `Amuleto ${RELIC_RARITY_PT[r.rarity]} · ${FAMILY[r.family].sign} ${FAMILY[r.family].name}`, r.desc]; }
    if (p?.kind === 'upgrade') { const s = SKILLS[p.id]; return [`${s.name} +1`, 'Melhorar habilidade', `+${Math.round(ROGUE.skillLevel.mult * 100)}% de força.`]; }
    return ['', '', ''];
  }

  /** Palco da loja (cenário interativo acima da janela de combate). */
  private shopStage = new ShopStage({
    // a poção fica sempre no 1º pedestal; as 4 ofertas vêm depois
    offers: () => (this.s.shop ? [{ potion: true, price: this.s.potionPrice(), sold: this.s.shop.potion }, ...this.s.shop.offers] : []),
    tip: (o) => {
      const [n, k, d] = o.potion ? ['Poção', 'Cura', `Recupera ${Math.round(ROGUE.shop.potionHeal * 100)}% da vida.`] : this.offerInfo(o);
      const poor = this.s.run.gold < o.price ? ' · ouro insuficiente' : '';
      return `${n} · ${k} · ${d} · ${o.price} de ouro${poor}`;
    },
    buy: (i) => {
      const o = i === 0 ? null : this.s.shop?.offers[i - 1];
      const price = i === 0 ? this.s.potionPrice() : o?.price ?? 0;
      if (this.s.run.gold < price) { this.toast('Ouro insuficiente'); return; }
      const from = this.shopStage.spotPoint(i);
      const spr = pedestalOf(i === 0 ? { potion: true, price } : o!);
      const hpBefore = this.s.run.hp, wasSold = i === 0 ? !!this.s.shop?.potion : !!o?.sold;
      if (i === 0) this.s.buyPotion(); else this.s.buy(i - 1);
      const bought = i === 0 ? !!this.s.shop?.potion : !!o?.sold;
      // comprou: voa do pedestal pro lugar dele (inventário aberto / barra de habilidades / vida) ou pro ícone da bolsa
      if (bought && !wasSold && from && spr) {
        const art = spr.kind === 'item' ? itemIcon(o?.item ?? amuletArt((o?.pick as { id: string }).id), 48) : `<img class="px-icon" src="${placeholderUrl(spr)}">`;
        const col = spr.kind === 'item' ? RARITY_AURA[spr.rarity ?? 'common'] : spr.kind === 'potion' ? '#ff5a5a' : spr.color;
        const rar = spr.kind === 'item' ? RAR_ORDER.indexOf(spr.rarity ?? 'common') : 1;
        if (i === 0) { this.hpHold = hpBefore; this.fly(art, from, 'hp:', col, rar); }
        else if (o?.item) this.fly(art, from, `bag:${o.item.uid}`, col, rar);
        else if (o?.gem) this.fly(art, from, `gem:${o.gem.uid}`, col, rar);
        else if (o?.pick?.kind === 'relic') this.fly(art, from, `amu:${o.pick.id}`, col, rar);
        else if (o?.pick?.kind === 'skill' || o?.pick?.kind === 'upgrade') this.fly(art, from, `skill:${o.pick.id}`, col, rar);
      }
      if (this.gearEl) this.renderGear();
      this.refresh();
    },
    rerollPrice: () => this.s.rerollPrice(),
    reroll: () => {
      if (this.s.run.gold < this.s.rerollPrice()) { this.toast('Ouro insuficiente'); return; }
      this.s.reroll();
      this.refresh();
    },
    next: () => {
      if (this.gearEl) this.closeGear();
      this.shopStage.hide(() => { document.body.classList.remove('rg-shopping'); this.s.leaveShop(); });
    },
    sell: (data) => {
      const [kind, id] = data.split(':');
      let gold = 0;
      if (kind === 'item') gold = this.s.sellItem(id);
      else if (kind === 'items') { for (const uid of id.split(',')) gold += this.s.sellItem(uid); this.gearMulti.clear(); }
      else if (kind === 'gem') gold = this.s.sellGem(id);
      else if (kind === 'amulet' && this.s.run.relics.includes(id)) {
        gold = Math.floor(relicPrice(id) / 2);
        this.s.sellRelic(id);
        this.relicKey = '';
      }
      if (gold) this.toast(`Vendido: +${gold} de ouro`);
      if (this.gearEl) this.renderGear();
      this.refresh();
      return gold;
    },
  });

  /** Loja: cena interativa acima da janela de combate (sem modal). */
  showShop(replay = false): void {
    if (!this.s.shop) return;
    this.renderMap('event'); // a loja fica em cima; o mapa ocupa a janela de combate
    // equipamento aberto na loja fica encostado embaixo (dá pra arrastar até o vendedor)
    document.body.classList.add('rg-shopping');
    if (replay) this.shopStage.replay();
    else this.shopStage.show();
    this.shopStage.refresh();
  }

  showEvent(ev: EventDef, onChoose: (i: number) => void): void {
    const gold = this.s.run.gold;
    const panel = this.open(`
      <header class="inv-head center"><h2>${ev.title}</h2></header>
      <div class="rg-start"><p>${ev.text}</p></div>
      <div class="rg-cards">${ev.options.map((o, i) => `<button class="rg-card k-event" data-i="${i}" ${o.off || (o.cost && gold < o.cost) ? 'disabled' : ''}>
        <b>${o.label}</b><span>${o.desc}</span></button>`).join('')}</div>`, 'rg-event-panel');
    panel.addEventListener('click', (e) => {
      const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]:not(:disabled)')?.dataset.i;
      if (i === undefined) return;
      this.close();
      onChoose(Number(i));
      this.refresh();
    });
  }

  /** Abertura de baú com a animação do idle (o palco fica por cima de tudo). */
  playChest(tier: 'common' | 'rare' | 'legendary', items: RunItem[], onDone: () => void): void {
    this.close();
    this.chests.hue = chestHue();
    this.chests.play(tier, items, this.s.run.act, (it) => this.s.run.equipment[it.slot], onDone);
  }

  showEvolution(from: SkillDef, to: SkillDef, onDone: () => void): void {
    const panel = this.open(`
      <header class="inv-head center"><h2>EVOLUÇÃO!</h2></header>
      <div class="rg-evo">
        <div class="rg-card"><em>${from.tag}</em><b>${from.name}</b><span>${from.desc}</span></div>
        <b class="rg-evo-arrow">→</b>
        <div class="rg-card k-evo"><em>${to.tag} · custo ${to.cost}</em><b>${to.name}</b><span>${to.desc}</span></div>
      </div>
      <div class="rg-actions"><button class="rg-btn gold" data-go>Continuar</button></div>`, 'rg-evo-panel');
    panel.querySelector('[data-go]')!.addEventListener('click', () => { this.close(); onDone(); this.refresh(); });
  }

  showActChoice(onEndless: () => void, onEnd: () => void): void {
    const m = loadMeta();
    const panel = this.open(`
      <header class="inv-head center"><h2>Vitória!</h2></header>
      <div class="rg-start">
        <p class="center">Os três atos caíram. A run já conta como vitória.</p>
        <p>Você pode <b>encerrar</b> agora e levar o pó, ou seguir no <b>modo sem fim</b>: atos cada vez mais fortes,
        valendo pontuação (recorde: ${m.bestEndlessAct ? `sem fim ${m.bestEndlessAct}` : 'nenhum'}). Os corações que sobraram continuam contando.</p>
      </div>
      <div class="rg-actions"><button class="rg-btn gold" data-endless>Continuar sem fim</button><button class="rg-btn" data-end>Encerrar run</button></div>`, 'rg-end-panel');
    panel.querySelector('[data-endless]')!.addEventListener('click', () => { this.close(); onEndless(); });
    panel.querySelector('[data-end]')!.addEventListener('click', () => { this.close(); onEnd(); });
  }

  /**
   * Tela inicial do modo: abas Jogar (personagem, selo, opções de início),
   * Loja de pó, Compêndio e Desafios. `onStart(selo)` começa a run.
   */
  showStart(onStart: (seal: number) => void, tab: 'play' | 'shop' | 'book' | 'quests' = 'play', seal = -1): void {
    const m = loadMeta();
    const chosenSeal = seal >= 0 ? seal : m.maxSeal;
    const tabs = (['play', 'shop', 'book', 'quests'] as const).map((t) => `<button class="rg-btn${t === tab ? ' gold' : ''}" data-tab="${t}">${
      { play: 'Jogar', shop: 'Loja de pó', book: 'Compêndio', quests: 'Desafios' }[t]}</button>`).join('');
    let body = '';
    if (tab === 'play') {
      const classes = CLASSES.map((c) => {
        const unlocked = !c.unlock || m.done.includes(c.unlock);
        const state = c.playable ? 'Jogável' : unlocked ? 'Liberado · em breve' : `Bloqueado: ${CHALLENGES.find((q) => q.id === c.unlock)?.desc ?? ''}`;
        return `<div class="rg-card rg-class-card${c.playable ? ' on' : ' off'}"><em>${state}</em><b>${c.name}</b><span>${c.start} · ${c.affinity}</span></div>`;
      }).join('');
      const seals = [0, ...SEALS.map((x) => x.n)].map((n) => `<button class="rg-seal${n === chosenSeal ? ' on' : ''}" data-seal="${n}" ${n > m.maxSeal ? 'disabled' : ''}
        data-tip="${n === 0 ? 'Normal' : SEALS.filter((x) => x.n <= n).map((x) => x.desc).join(' · ')}">${n === 0 ? '—' : n}</button>`).join('');
      const opts = DUST_SHOP.filter((d) => d.kind === 'start' && m.owned.includes(d.id)).map((d) =>
        `<button class="rg-btn${m.active.includes(d.id) ? ' gold' : ''}" data-toggle="${d.id}" data-tip="${d.desc}">${d.name}: ${m.active.includes(d.id) ? 'ligada' : 'desligada'}</button>`).join('') || '<span class="dim">Compre na Loja de pó.</span>';
      body = `
        <div class="rg-start">
          <p>Atravesse <b>3 atos</b>, cada um com um <b>Chefão</b> no fim (vencer o chefe sem perder coração devolve um).
          Você tem <b>3 corações</b>: perder uma luta custa um e segue para o próximo nó com pouca vida. Perder o
          último encerra a run e tudo recomeça do zero. Depois do ato 3, dá pra seguir no <b>modo sem fim</b>.</p>
          <p>O herói ataca sozinho. <b>As habilidades são suas</b> (teclas 1–4): cada uma gasta energia, e usar
          uma que custa exatamente <b>1 a mais</b> que a anterior sobe a <b>Corrente</b> (até ×4). Levar um golpe
          forte quebra a Corrente. <b>Espaço</b> pausa a luta; <b>E</b> abre o equipamento.</p>
          <h3>Personagem</h3><div class="rg-cards">${classes}</div>
          <h3>Selo (dificuldade)</h3><div class="rg-seals">${seals}</div>
          <p class="dim">${chosenSeal === 0 ? 'Normal.' : SEALS.filter((x) => x.n <= chosenSeal).map((x) => x.desc).join(' ')} ${chosenSeal ? `· +${chosenSeal * 10}% de pó` : ''} Vencer com um selo libera o próximo.</p>
          <h3>Opções de início</h3><div class="rg-actions rg-wrap">${opts}</div>
        </div>`;
    } else if (tab === 'shop') {
      const unlocks = LOCKED.map((l) => {
        const has = m.unlocked.includes(l.id);
        const what = { skill: 'Habilidade', relic: 'Amuleto', gem: 'Gema' }[l.kind];
        const btn = has ? '<strong>Liberado</strong>' : l.challenge ? `<strong>Desafio: ${CHALLENGES.find((q) => q.id === l.challenge)?.name}</strong>`
          : `<strong>${icon('dust', 12)} ${l.price}</strong>`;
        return `<button class="rg-card${has ? ' sold' : ''}" data-unlock="${l.id}" ${has || l.challenge || m.dust < l.price ? 'disabled' : ''}><em>${what}</em><b>${lockedName(l)}</b>${btn}</button>`;
      }).join('');
      const items = DUST_SHOP.map((d) => {
        const has = m.owned.includes(d.id);
        const using = d.kind === 'chain' ? m.chainColor === d.id : d.kind === 'chest' ? m.chestTint === d.id : m.active.includes(d.id);
        return `<button class="rg-card${has ? ' owned' : ''}" data-dust="${d.id}" ${!has && m.dust < d.price ? 'disabled' : ''}>
          <em>${{ start: 'Opção de início', chain: 'Cosmético', chest: 'Cosmético' }[d.kind]}</em><b>${d.name}</b><span>${d.desc}</span>
          <strong>${has ? (using ? 'Em uso' : 'Usar') : `${icon('dust', 12)} ${d.price}`}</strong></button>`;
      }).join('');
      body = `<p class="center rg-shop-gold">${icon('dust', 24)} <b>${m.dust}</b> de pó · compra conteúdo e opções, nunca dano ou vida</p>
        <h3 class="center">Conteúdo (passa a aparecer nas runs)</h3><div class="rg-cards">${unlocks}</div>
        <h3 class="center">Opções e cosméticos</h3><div class="rg-cards">${items}</div>`;
    } else if (tab === 'book') {
      const has = (k: string): boolean => m.seen.includes(k);
      const cell = (k: string, name: string, desc: string): string => has(k)
        ? `<div class="rg-book-cell" data-tip="${desc}"><b>${name}</b></div>` : '<div class="rg-book-cell unknown"><b>???</b></div>';
      const skills = Object.values(SKILLS).filter((x) => !x.evolvedFrom).map((x) => cell(`skill:${x.id}`, x.name, x.desc)).join('');
      const evos = Object.values(SKILLS).filter((x) => x.evolvedFrom).map((x) => cell(`evo:${x.id}`, x.name, `${SKILLS[x.evolvedFrom!].name} + ${RELICS[x.evolveRelic!].name}: ${x.desc}`)).join('');
      const relics = Object.values(RELICS).map((x) => cell(`relic:${x.id}`, x.name, x.desc)).join('');
      const gems = Object.values(GEM_KINDS).map((g) => cell(`gem:${g.id}`, g.name, `Tag ${g.tag}`)).join('');
      const reacts = (Object.entries(REACTIONS) as [string, { name: string; desc: string }][]).map(([id, x]) => cell(`reaction:${id}`, x.name, x.desc)).join('');
      const count = (p: string, total: number): string => `${m.seen.filter((k) => k.startsWith(p)).length}/${total}`;
      body = `<div class="rg-book">
        <h3>Habilidades ${count('skill:', Object.values(SKILLS).filter((x) => !x.evolvedFrom).length)}</h3><div class="rg-book-grid">${skills}</div>
        <h3>Evoluções ${count('evo:', Object.values(SKILLS).filter((x) => x.evolvedFrom).length)}</h3><div class="rg-book-grid">${evos}</div>
        <h3>Amuletos ${count('relic:', Object.keys(RELICS).length)}</h3><div class="rg-book-grid">${relics}</div>
        <h3>Gemas ${count('gem:', Object.keys(GEM_KINDS).length)}</h3><div class="rg-book-grid">${gems}</div>
        <h3>Reações ${count('reaction:', Object.keys(REACTIONS).length)}</h3><div class="rg-book-grid">${reacts}</div></div>`;
    } else {
      body = `<div class="rg-quests">${CHALLENGES.map((c) => `<div class="rg-quest${m.done.includes(c.id) ? ' done' : ''}">
        <b>${m.done.includes(c.id) ? '✓ ' : ''}${c.name}</b><span>${c.desc}</span><em>${c.reward}</em></div>`).join('')}</div>`;
    }
    const panel = this.open(`
      <header class="inv-head center"><h2>Roguelike</h2></header>
      <div class="rg-actions">${tabs}</div>
      ${body}
      <div class="rg-meta center">${icon('dust', 24)} <b>${m.dust}</b> de pó · ${m.runs} runs · ${m.wins} vitórias${m.bestEndlessAct ? ` · recorde sem fim ${m.bestEndlessAct}` : ''}</div>
      <div class="rg-actions"><button class="rg-btn gold" data-go>Começar run</button><button class="rg-btn" data-menu>Menu</button></div>`, 'rg-start-panel rg-hub');
    const again = (t = tab, sl = chosenSeal): void => this.showStart(onStart, t, sl);
    panel.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const tb = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as typeof tab | undefined;
      if (tb) { again(tb); return; }
      const sl = t.closest<HTMLElement>('[data-seal]:not(:disabled)')?.dataset.seal;
      if (sl !== undefined) { again('play', Number(sl)); return; }
      const tg = t.closest<HTMLElement>('[data-toggle]')?.dataset.toggle;
      if (tg) { toggleDustItem(tg); again(); return; }
      const un = t.closest<HTMLElement>('[data-unlock]:not(:disabled)')?.dataset.unlock;
      if (un) { buyUnlock(un); again(); return; }
      const du = t.closest<HTMLElement>('[data-dust]:not(:disabled)')?.dataset.dust;
      if (du) {
        if (m.owned.includes(du)) toggleDustItem(du); else buyDustItem(du);
        this.chainCol = chainColor();
        again();
        return;
      }
      if (t.closest('[data-go]')) { this.close(); onStart(chosenSeal); return; }
      if (t.closest('[data-menu]')) this.onMenu();
    });
  }

  showEnd(run: RunState, dust: number): void {
    const won = run.over === 'won';
    const m = loadMeta();
    const panel = this.open(`
      <header class="inv-head center"><h2>${won ? 'Vitória!' : 'Fim da run'}</h2></header>
      <div class="rg-start">
        <p class="center">${won ? (run.act > 3 ? `Vitória, e você foi até o sem fim ${run.act - 3}.` : 'Os três atos caíram.') : `O último coração se foi no ato ${run.act}. Tudo volta ao começo.`}</p>
        <ul class="rg-stats">
          <li>Nível <b>${run.level}</b></li><li>Lutas vencidas <b>${run.stats.fights}</b></li>
          <li>Elites <b>${run.stats.elites}</b></li><li>Abates <b>${run.stats.kills}</b></li>
          <li>Dano máximo <b>${run.stats.maxHit}</b></li>
          <li>Maior Corrente <b>×${fmtMult(this.s.chainMult(Math.max(1, run.stats.bestChain)))}</b></li>
          <li>Amuletos <b>${run.relics.length}</b></li>
          <li>Itens <b>${Object.values(run.equipment).filter(Boolean).length + run.bag.length}</b></li>
          ${!won && run.deathCause ? `<li class="wide">Derrubado por <b>${run.deathCause}</b></li>` : ''}
        </ul>
        <div class="rg-meta">${icon('dust', 24)} <b>+${dust}</b> de pó · total ${m.dust}</div>
      </div>
      ${run.wonAct3 && run.seal < 8 ? `<p class="center dim">Selo ${run.seal + 1} liberado.</p>` : ''}
      <div class="rg-actions"><button class="rg-btn gold" data-go>Nova run</button><button class="rg-btn" data-menu>Menu</button></div>`, 'rg-end-panel');
    panel.querySelector('[data-go]')!.addEventListener('click', () => this.onNewRun());
    panel.querySelector('[data-menu]')!.addEventListener('click', () => this.onMenu());
    this.refresh();
  }
}
