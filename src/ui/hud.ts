// ─────────────────────────────────────────────────────────────────────────────
// HUD em DOM (fora do canvas): fase + ondas, barras de vida/XP, ouro, nível
// (com aviso de pontos de atributo), inventário/config, velocidade e toasts.
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';
import type { CoreEvent } from '../core/events';
import { BALANCE } from '../config/balance';
import { xpToNext } from '../core/formulas';
import { stageBiomeName, stageLabel, isEndless, STANDARD_TOTAL } from '../core/stageGen';
import { RARITY_ORDER } from '../core/types';
import { icon, itemIcon, chestIcon } from './pixelIcons';
import { itemName } from '../core/items';
import { setMuted } from './audio';

export class Hud {
  private q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
  private speedButtons: HTMLElement[] = [];
  private elToasts: HTMLElement;
  private lastKey = '';
  /** já anunciamos o desbloqueio do infinito? (não repete a cada refresh) */
  private endlessAnnounced = false;

  constructor(
    private root: HTMLElement,
    private core: GameCore,
    onToggleInventory?: () => void,
    onToggleSettings?: () => void,
    onToggleMap?: () => void,
    onTogglePrestige?: () => void,
    onTogglePip?: () => void,
    onMenu?: () => void,
  ) {
    root.innerHTML = `
      <div class="hud">
        <div class="hud-left">
          ${icon('flag', 36)}
          <div class="hud-stage-box">
            <span class="hud-stage"></span>
            <span class="hud-biome"></span>
            <div class="hud-waves"></div>
          </div>
        </div>
        <div class="hud-center">
          <div class="bar-row">${icon('heart', 24)}<div class="bar hp"><div class="bar-fill"></div><span class="bar-text"></span></div></div>
          <div class="bar-row">${icon('star', 24)}<div class="bar xp"><div class="bar-fill"></div><span class="bar-text"></span></div></div>
        </div>
        <div class="hud-right">
          <div class="hud-money">
            <span class="hud-gold">${icon('coin', 24)}<span></span></span>
            <span class="hud-gold hud-dust" title="Pó: vem de itens repetidos dos baús">${icon('dust', 24)}<span></span></span>
          </div>
          <button class="hud-level" data-act="inv" title="Herói / atributos (I)">NV <span></span><span class="badge pulse"></span></button>
          <button class="hud-btn icon-btn" data-act="inv" title="Inventário (I)">${icon('bag', 24)}<span class="badge hud-chests"></span></button>
          <button class="hud-btn icon-btn" data-act="map" title="Mapa das fases (M)">${icon('map', 24)}</button>
          <button class="hud-btn icon-btn" data-act="prestige" title="Prestígio — renascer com bônus permanente">${icon('skull', 24)}</button>
          <button class="hud-btn icon-btn" data-act="pip" title="Luta em janela flutuante (picture-in-picture)">${icon('pip', 24)}</button>
          <button class="hud-btn icon-btn" data-act="mute" title="Som liga/desliga">${icon(core.state.settings.muted ? 'mute' : 'sound', 24)}</button>
          <button class="hud-btn icon-btn" data-act="settings" title="Configurações">${icon('gear', 24)}</button>
          <button class="hud-btn icon-btn" data-act="menu" title="Voltar ao menu inicial">${icon('home', 24)}</button>
          <div class="hud-speed"></div>
        </div>
      </div>
      <div class="hud-toasts"></div>
    `;
    this.elToasts = this.q('.hud-toasts');
    this.endlessAnnounced = core.state.progress.highestStage >= STANDARD_TOTAL;
    root.querySelectorAll<HTMLElement>('[data-act]').forEach((btn) => {
      const act = btn.dataset.act;
      btn.addEventListener('click', () => {
        if (act === 'mute') {
          core.state.settings.muted = !core.state.settings.muted;
          setMuted(core.state.settings.muted);
          btn.innerHTML = icon(core.state.settings.muted ? 'mute' : 'sound', 24);
        } else if (act === 'settings') onToggleSettings?.();
        else if (act === 'inv') { this.clearBag(); onToggleInventory?.(); }
        else if (act === 'map') onToggleMap?.();
        else if (act === 'prestige') onTogglePrestige?.();
        else if (act === 'pip') onTogglePip?.();
        else if (act === 'menu') onMenu?.();
        else onToggleInventory?.();
      });
    });

    const speedBox = this.q('.hud-speed');
    for (const s of BALANCE.speeds) {
      const btn = document.createElement('button');
      btn.textContent = `${s}x`;
      btn.title = `Velocidade ${s}x (tecla ${s})`;
      btn.addEventListener('click', () => { core.state.settings.speed = s; this.refresh(); });
      speedBox.appendChild(btn);
      this.speedButtons.push(btn);
    }
    this.refresh();
  }

  /** Atualiza os números (chamado a cada ~250ms e em eventos). */
  refresh(): void {
    const { hero, economy, progress, settings } = this.core.state;
    const world = this.core.world;
    const maxHp = this.core.getStats().maxHp;

    this.q('.hud-stage').textContent = this.core.inLab() ? 'TREINO' : `FASE ${stageLabel(progress.stage)}`;
    this.q('.hud-biome').textContent =
      stageBiomeName(progress.stage)
      + (this.core.getStageDef().isBoss ? ' · Chefão' : '')
      + (isEndless(progress.stage) && progress.endlessBest > 0 ? ` · rec ∞-${progress.endlessBest}` : '');

    // desbloqueio do mapa infinito (uma vez só)
    if (!this.endlessAnnounced && progress.highestStage >= STANDARD_TOTAL) {
      this.endlessAnnounced = true;
      this.toast(`${icon('skull', 24)} <b>Mapas padrão concluídos!</b> Modo infinito liberado (aba ∞ no mapa)`, 'level');
    }
    this.q('.hud-gold span').textContent = formatNum(economy.gold);
    this.q('.hud-level span').textContent = String(hero.level);
    // pontos sobrando sem atributo abaixo do teto não acendem o selo
    const canSpend = Object.values(hero.attributes).some((v) => v < BALANCE.xp.maxAttribute);
    this.q('.hud-level .badge').textContent = hero.statPoints > 0 && canSpend ? `+${hero.statPoints}` : '';
    // só conta os itens novos que AINDA estão no inventário: auto-venda,
    // auto-equipar, venda/desmanche manual tiram o item da conta sozinhos
    const inv = new Set(this.core.state.inventory.items.map((i) => i.id));
    for (const id of this.bagNew) if (!inv.has(id)) this.bagNew.delete(id);
    this.q('.hud-chests').textContent = this.bagNew.size > 0 ? String(this.bagNew.size) : '';
    this.q('.hud-dust span').textContent = formatNum(economy.dust);

    const hpPct = Math.max(0, Math.min(100, (hero.hp / maxHp) * 100));
    this.q('.bar.hp .bar-fill').style.transform = `scaleX(${hpPct / 100})`;
    this.q('.bar.hp').classList.toggle('low', hpPct < 30 && hpPct > 0);
    this.q('.bar.hp .bar-text').textContent = `${Math.ceil(hero.hp)}/${maxHp}`;
    const need = xpToNext(hero.level);
    const maxed = hero.level >= BALANCE.xp.maxLevel;
    this.q('.bar.xp .bar-fill').style.transform = `scaleX(${maxed ? 1 : Math.min(1, hero.xp / need)})`;
    this.q('.bar.xp .bar-text').textContent = maxed ? 'NÍVEL MÁX' : `${formatNum(hero.xp)}/${formatNum(need)}`;

    // bolinhas de onda: só re-renderiza quando muda
    const key = `${world.wave}/${world.totalWaves}/${world.phase === 'stage_pause'}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      const cleared = world.phase === 'stage_pause';
      this.q('.hud-waves').innerHTML = Array.from({ length: world.totalWaves }, (_, i) =>
        `<i class="${cleared || i < world.wave ? 'done' : i === world.wave ? 'now' : ''}"></i>`).join('');
    }

    this.speedButtons.forEach((btn, i) => btn.classList.toggle('active', BALANCE.speeds[i] === settings.speed));
  }

  /** itens que chegaram na mochila desde a última vez que ela foi aberta */
  private bagNew = new Set<string>();

  /** Item(ns) dos baús chegando na mochila: badge sobe, mochila pula e brilha. */
  bagArrive(ids: readonly string[]): void {
    for (const id of ids) this.bagNew.add(id);
    this.refresh();
    const bag = this.q('.hud-btn[data-act="inv"]');
    bag.classList.remove('bump');
    void bag.offsetWidth; // reinicia a animação
    bag.classList.add('bump');
  }

  /** Ponto de chegada dos itens voando (px CSS, centro do ícone da mochila). */
  bagPoint(): { x: number; y: number } {
    const r = this.q('.hud-btn[data-act="inv"]').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  clearBag(): void {
    this.bagNew.clear();
    this.refresh();
  }

  toast(html: string, kind: 'gold' | 'chest' | 'level' | 'death' | 'info' | 'loot' = 'info'): void {
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.innerHTML = html;
    this.elToasts.appendChild(el);
    setTimeout(() => {
      el.classList.add('fade');
      setTimeout(() => el.remove(), 300);
    }, 2400);
    while (this.elToasts.children.length > 5) this.elToasts.firstChild?.remove();
  }

  /** Converte eventos do core em toasts + refresh. */
  onEvents(events: CoreEvent[]): void {
    let dirty = false;
    for (const ev of events) {
      switch (ev.type) {
        case 'chest.dropped':
          this.toast(`${chestIcon(ev.kind, 24)} Baú ${ev.kind === 'legendary' ? 'LENDÁRIO' : ev.kind === 'rare' ? 'RARO' : 'comum'}!`, 'chest');
          dirty = true;
          break;
        case 'hero.leveledUp':
          this.toast(`${icon('up', 24)} Nível ${ev.level}! +${ev.pointsGained} pontos`, 'level');
          dirty = true;
          break;
        case 'hero.died':
          this.toast(isEndless(ev.stage)
            ? `${icon('skull', 24)} Você morreu — recorde <b>∞-${this.core.state.progress.endlessBest}</b> salvo`
            : `${icon('skull', 24)} Você morreu — recomeçando a fase`, 'death');
          dirty = true;
          break;
        case 'loot.arrived':
          // só anuncia o que vale a pena (épico+), quando o item de fato chega
          for (const it of ev.items) {
            if (RARITY_ORDER.indexOf(it.rarity) >= RARITY_ORDER.indexOf('epic')) {
              this.toast(`${itemIcon(it, 32)} <span class="t-${it.rarity}">${itemName(it)}</span>`, 'loot');
            }
          }
          dirty = true;
          break;
        case 'stage.completed':
        case 'stage.started':
          dirty = true;
          break;
        case 'upgrade.bought':
          dirty = true;
          break;
        case 'prestige.done':
          this.toast(`${icon('skull', 24)} <b>Prestígio ${ev.level}!</b> +${ev.tokens} token${ev.tokens > 1 ? 's' : ''} — você está mais forte`, 'level');
          dirty = true;
          break;
        default:
          break;
      }
    }
    if (dirty) this.refresh();
  }
}

export function formatNum(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(1)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.floor(n));
}
