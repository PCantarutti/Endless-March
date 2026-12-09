// ─────────────────────────────────────────────────────────────────────────────
// Tela de dev dos heróis (heroes.html, só no `npm run dev`).
// Lista os heróis de src/assets/heroes.json e, para o escolhido, a reconstrução
// do sprite (src/dev/spriteFix.ts): Original | Atual | Prévia, resolução,
// aplicar com confirmação e restaurar o original. Novo herói: entrada em
// heroes.json (gerada pelo script dele) + script em HERO_SCRIPTS
// (tools/pixelfix/vitePlugin.ts) + nome em NAMES abaixo.
// ─────────────────────────────────────────────────────────────────────────────

import '@fontsource/vt323';
import '@fontsource/press-start-2p';
import './itemEditor.css';
import { HEROES, heroSheetUrl, manifest } from '../assets/manifest';
import { spriteBust, spriteFixEvent, spriteFixHtml } from './spriteFix';

const NAMES: Record<string, string> = { knight: 'Cavaleiro' };
const ids = Object.keys(HEROES);
let sel = ids[0] ?? '';

/** quadro 0 (parado) no tamanho do combate, recortado da folha */
function thumb(id: string, h = 72): string {
  const m = HEROES[id];
  const k = h / m.fh;
  return `<div style="width:${m.fw * k}px;height:${h}px;background:url(${heroSheetUrl(id)}${spriteBust('hero', id)}) 0 0 / auto ${h}px no-repeat;image-rendering:pixelated"></div>`;
}

function detailHtml(): string {
  if (!sel) return '<p class="hint empty">Nenhum herói em src/assets/heroes.json.</p>';
  const m = HEROES[sel];
  const ch = manifest.characters[`hero.${sel}`];
  return `<h3>${NAMES[sel] ?? sel} <span class="dim mono">hero.${sel} · assets/heroes/${sel}.png</span></h3>
    <div class="dim">Quadro ${m.fw}×${m.fh} · ${m.res} px por unidade de arte · escala ${ch?.scale ?? 1}
      · corpo ${ch?.hitbox.w}×${ch?.hitbox.h} unidades · retrato ${m.portrait.w}×${m.portrait.h}</div>
    <h4>Reconstruir sprite</h4>
    ${spriteFixHtml('hero', sel)}`;
}

const root = document.getElementById('editor')!;
function render(): void {
  root.innerHTML = `<header class="top">
      <h1>Heróis <span class="dim">(dev)</span></h1>
      <span id="status" class="status">${import.meta.env.DEV ? 'pronto' : 'só funciona no npm run dev'}</span>
      <nav class="links"><a href="./items.html">Itens</a><a href="./monsters.html">Monstros</a><a href="./index.html">Voltar ao jogo</a></nav>
    </header>
    <main class="body">
      <div class="hero-layout">
        <div class="cards">${ids.map((id) => `<div class="card ${id === sel ? 'sel' : ''}" data-sel="${id}">
          ${thumb(id)}<b>${NAMES[id] ?? id}</b></div>`).join('')}</div>
        <aside class="side">${detailHtml()}</aside>
      </div>
    </main>`;
}

root.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest('button, [data-sel]') as HTMLElement | null;
  if (!el) return;
  if (spriteFixEvent(el, render)) return;
  if (el.dataset.sel) { sel = el.dataset.sel; render(); }
});
root.addEventListener('change', (e) => { spriteFixEvent(e.target as HTMLElement, render); });
document.addEventListener('spritefix:update', render);
render();
