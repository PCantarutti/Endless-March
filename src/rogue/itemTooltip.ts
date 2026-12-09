// ─────────────────────────────────────────────────────────────────────────────
// Dica rica de item do Roguelike (mesmo visual da dica do inventário do idle):
// nome na cor da raridade, ícone, tipo, atributos (principal + afixos, com a
// Forja aplicada), GEMAS encrustadas e o que cada uma dá, edição rara,
// comparação com o vestido no mesmo lugar e o bônus do conjunto.
// Qualquer elemento com `data-rtip="<chave>"` mostra a dica; a UI registra o
// resolvedor (chave → HTML) com `setTipResolver`.
// ─────────────────────────────────────────────────────────────────────────────

import { itemIcon } from '../ui/pixelIcons';
import { setById } from '../data/sets';
import type { Slot } from '../core/types';
import {
  type RunItem, type RunGem, type Substat, GEM_KINDS, EDITIONS, STAT_LABEL,
  itemName, itemStats, statText, catOf, setBonuses, setCounts, itemPower,
} from './items';
import type { RelicDef, SkillDef } from './content';
import type { Edition } from './items';
import { amuletArt } from './amulets';
import { placeholderUrl } from './art/shopScene';
import { TAG_COLOR } from './art/scenePreview';
import { ROGUE } from '../config/rogue';

const RARITY_PT = { common: 'Comum', uncommon: 'Incomum', rare: 'Raro', epic: 'Épico', legendary: 'Lendário' };
const SLOT_PT: Record<Slot, string> = {
  weapon: 'Arma', offhand: 'Mão secundária', helm: 'Cabeça', chest: 'Peito', gloves: 'Mãos', boots: 'Pés',
  ring1: 'Anel', ring2: 'Anel', amulet: 'Amuleto', bracelet: 'Bracelete',
};
const CAT_PT = { weapon: 'arma', armor: 'armadura', jewel: 'joias' };

const gemSwatch = (g: RunGem, size = 10): string =>
  `<i class="rg-gembig" style="width:${size}px;height:${size}px;background:${GEM_KINDS[g.kind].color}"></i>`;

/** Dica de um item. `worn`: o vestido no mesmo lugar (compara); `equipment`: pra contar o conjunto. */
export function itemTipHtml(it: RunItem, worn: RunItem | undefined, equipment: Partial<Record<Slot, RunItem>>, extra = ''): string {
  const stats = itemStats(it);
  // ordem de itemStats: principal, afixos, (Amaldiçoado: −vida), gemas
  const ownN = 1 + it.affixes.length + (it.edition === 'cursed' ? 1 : 0);
  const own = stats.slice(0, ownN), fromGems = stats.slice(ownN);
  const cat = catOf(it.slot);
  const out: string[] = [
    `<div class="tt-head r-${it.rarity}"><span class="t-${it.rarity}">${itemName(it)}</span></div>`,
    `<div class="tt-top"><div class="tt-icon r-${it.rarity}">${itemIcon(it, 40)}</div><div class="tt-topinfo">`
      + `<div class="tt-rarity t-${it.rarity}">${RARITY_PT[it.rarity]} · ${SLOT_PT[it.slot]}</div>`
      + `<div class="tt-mainrow"><span>${STAT_LABEL[own[0].stat]}</span><b>${statText(own[0]).split(' ')[0]}</b></div>`
      + `<div class="tt-power">Poder ${Math.round(itemPower(it))}${worn && worn.uid !== it.uid ? ` <span class="dim">vs ${Math.round(itemPower(worn))}</span>` : ''}</div>`
      + '</div></div>',
    '<div class="tt-band">Atributos</div>',
    `<div class="tt-body">${own.slice(1).map((s) => `<div class="tt-affix">${statText(s)}</div>`).join('') || '<div class="dim">nenhum extra</div>'}`
      + (it.plus ? `<div class="tt-affix dim">Forja +${it.plus} (já somado)</div>` : '') + '</div>',
  ];
  // gemas encrustadas: cada uma com o atributo que dá NESTE tipo de item
  if (it.gems.length) {
    out.push(`<div class="tt-band">Gemas ${it.gems.filter(Boolean).length}/${it.gems.length}</div><div class="tt-body">`
      + it.gems.map((g, i) => (g
        ? `<div class="tt-gem">${gemSwatch(g)} <b>${GEM_KINDS[g.kind].name}</b> <span class="dim">(${GEM_KINDS[g.kind].tag})</span>: ${statText(fromGems[it.gems.slice(0, i).filter(Boolean).length])}</div>`
        : '<div class="tt-gem dim">◇ encaixe vazio</div>')).join('')
      + '</div>');
  }
  if (it.edition) out.push(`<div class="tt-band">${EDITIONS[it.edition].name}</div><div class="tt-body"><div class="tt-affix">${EDITIONS[it.edition].item}</div></div>`);
  // comparação com o vestido (soma dos atributos)
  if (worn && worn.uid !== it.uid) {
    const delta = new Map<string, number>();
    for (const s of itemStats(it)) delta.set(s.stat, (delta.get(s.stat) ?? 0) + s.value);
    for (const s of itemStats(worn)) delta.set(s.stat, (delta.get(s.stat) ?? 0) - s.value);
    const rows = [...delta].filter(([, v]) => Math.abs(v) > 0.0005).map(([stat, v]) => {
      const txt = statText({ stat, value: Math.abs(v) } as Substat).replace('+', v > 0 ? '+' : '−');
      return `<div class="tt-stat ${v > 0 ? 'up' : 'down'}">${txt} ${v > 0 ? '▲' : '▼'}</div>`;
    });
    out.push(`<div class="tt-compare">vs <b>${itemName(worn)}</b>:</div><div class="tt-body">${rows.join('') || '<div class="dim">igual</div>'}</div>`);
  }
  // conjunto
  const have = setCounts(equipment).get(it.set) ?? 0;
  out.push(`<div class="tt-band">Conjunto ${setById(it.set).name} <span class="dim">(${have}/6)</span></div><div class="tt-body">`
    + setBonuses(it.set).map((b) => `<div class="tt-set ${have >= b.pieces ? 'on' : ''}">${b.pieces} peças: ${b.desc}</div>`).join('') + '</div>');
  if (extra) out.push(`<div class="tt-foot">${extra}</div>`);
  return out.join('');
}

/** Dica de uma gema solta: o atributo que ela dá em cada tipo de item. */
export function gemTipHtml(g: RunGem, extra = ''): string {
  const k = GEM_KINDS[g.kind];
  return `<div class="tt-head"><span style="color:${k.color}">${k.name}</span></div>`
    + `<div class="tt-top"><div class="tt-icon">${gemSwatch(g, 22)}</div><div class="tt-topinfo"><div class="tt-rarity">Gema · tag ${k.tag}</div>`
    + '<div class="dim">Arraste até um item com encaixe livre</div></div></div>'
    + `<div class="tt-band">Ao encrustar</div><div class="tt-body">${(['weapon', 'armor', 'jewel'] as const)
      .map((c) => `<div class="tt-affix">Na ${CAT_PT[c]}: ${statText(g.rolls[c])}</div>`).join('')}</div>`
    + (extra ? `<div class="tt-foot">${extra}</div>` : '');
}

/** Dica simples (habilidade, amuleto, poção...) no mesmo formato. */
export function simpleTipHtml(title: string, sub: string, body: string, color = 'var(--gold)', extra = ''): string {
  return `<div class="tt-head"><span style="color:${color}">${title}</span></div>`
    + `<div class="tt-body"><div class="tt-rarity">${sub}</div><div class="tt-affix">${body}</div></div>`
    + (extra ? `<div class="tt-foot">${extra}</div>` : '');
}

// ── elemento único da dica ───────────────────────────────────────────────────

let resolver: (key: string) => string | null = () => null;
let el: HTMLDivElement | null = null;

export function setTipResolver(fn: (key: string) => string | null): void {
  resolver = fn;
  if (el) return;
  el = document.createElement('div');
  el.className = 'inv-tooltip rg-rtip';
  el.hidden = true;
  document.body.appendChild(el);
  const place = (e: MouseEvent): void => {
    if (!el || el.hidden) return;
    const x = Math.min(e.clientX + 16, innerWidth - el.offsetWidth - 8);
    const y = Math.min(e.clientY + 12, innerHeight - el.offsetHeight - 8);
    el.style.left = `${Math.max(8, x)}px`;
    el.style.top = `${Math.max(8, y)}px`;
  };
  document.addEventListener('mouseover', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-rtip]');
    if (!t || !el) { if (el) el.hidden = true; return; }
    const html = resolver(t.dataset.rtip!);
    if (!html) { el.hidden = true; return; }
    el.innerHTML = html;
    el.hidden = false;
    place(e);
  });
  document.addEventListener('mousemove', place);
  document.addEventListener('dragstart', () => { if (el) el.hidden = true; });
  document.addEventListener('pointerdown', () => { if (el) el.hidden = true; });
}

/** esconde a dica (o elemento sob o mouse sumiu, ex.: re-render) */
export function hideRichTip(): void { if (el) el.hidden = true; }

// ── amuletos e habilidades ───────────────────────────────────────────────────

const FAMILY_PT = { soma: '+ Soma', mult: '× Multiplica', regra: '! Regra' };
const RELIC_RAR = { common: ['Comum', '#c8c8c8'], rare: ['Raro', '#3c9cff'], legendary: ['Lendário', '#ffa040'] } as const;

/** Dica de amuleto: nome na cor da raridade, ícone, família e efeito. */
export function amuletTipHtml(r: RelicDef, extra = ''): string {
  const [rar, col] = RELIC_RAR[r.rarity];
  return `<div class="tt-head"><span style="color:${col}">${r.name}</span></div>`
    + `<div class="tt-top"><div class="tt-icon">${itemIcon(amuletArt(r.id), 40)}</div><div class="tt-topinfo">`
    + `<div class="tt-rarity">Amuleto ${rar}</div><div class="tt-mainrow"><span>${FAMILY_PT[r.family]}</span></div></div></div>`
    + `<div class="tt-band">Efeito</div><div class="tt-body"><div class="tt-affix">${r.desc}</div></div>`
    + '<div class="tt-band">Ordem</div><div class="tt-body"><div class="dim">Os amuletos ativam da esquerda pra direita: somas antes das multiplicações rendem mais.</div></div>'
    + (extra ? `<div class="tt-foot">${extra}</div>` : '');
}

const KIND_PT = { damage: 'Golpe no alvo mais próximo', aoe: 'Atinge todos por perto', multi: 'Atinge os mais próximos', heal: 'Cura o herói' };

/** Dica de habilidade: custo, recarga, alvo, força no nível, efeito, edição. `next` mostra o nível seguinte (melhoria). */
export function skillTipHtml(s: SkillDef, lvl: number, edition?: Edition, extra = '', next = false): string {
  const col = TAG_COLOR[s.tag];
  const L = ROGUE.skillLevel;
  const force = (l: number): string => `${Math.round(s.mult * (1 + L.mult * (l - 1)) * 100)}%${s.kind === 'heal' ? ' da vida máxima' : ' do dano'}`;
  const cd = (l: number): string => `${(s.cooldown * Math.max(0.5, 1 - L.cooldown * (l - 1))).toFixed(1).replace('.', ',')}s`;
  const arrow = (a: string, b: string): string => (next ? `${a} <span class="tt-up">▲ ${b}</span>` : a);
  const kind = s.kind === 'multi' ? `${KIND_PT.multi} (${s.targets ?? 2})` : KIND_PT[s.kind];
  const img = `<img class="px-icon" style="width:40px;height:40px;image-rendering:pixelated" src="${placeholderUrl({ kind: 'scroll', color: col, price: 0 })}">`;
  return `<div class="tt-head"><span style="color:${col}">${s.name}${edition ? ` (${EDITIONS[edition].name})` : ''}</span></div>`
    + `<div class="tt-top"><div class="tt-icon">${img}</div><div class="tt-topinfo">`
    + `<div class="tt-rarity">Habilidade · ${s.tag}${s.evolvedFrom ? ' · evoluída' : ''}</div>`
    + `<div class="tt-mainrow"><span>Nível ${arrow('★'.repeat(lvl), '★'.repeat(lvl + 1))}</span></div></div></div>`
    + '<div class="tt-band">Uso</div><div class="tt-body">'
    + `<div class="tt-affix">Custo: ${s.wild ? '? (o que a Corrente pede)' : `${'◆'.repeat(s.cost)} ${s.cost}`}</div>`
    + `<div class="tt-affix">Recarga: ${arrow(cd(lvl), cd(lvl + 1))}</div>`
    + `<div class="tt-affix">${kind}</div>`
    + (s.mult > 0 ? `<div class="tt-affix">Força: ${arrow(force(lvl), force(lvl + 1))}</div>` : '') + '</div>'
    + `<div class="tt-band">Efeito</div><div class="tt-body"><div class="tt-affix">${s.desc}</div>`
    + (edition ? `<div class="tt-affix" style="color:var(--gold)">${EDITIONS[edition].name}: ${EDITIONS[edition].skill}</div>` : '')
    + '</div>'
    + (extra ? `<div class="tt-foot">${extra}</div>` : '');
}
