// ─────────────────────────────────────────────────────────────────────────────
// Tooltip de UI único para o jogo inteiro (estilo pixel do mapa/fechar).
// Vale para todo elemento com [data-tip] OU [title] (o title vira data-tip no
// primeiro hover, pra o balão nativo do navegador não aparecer).
// Mora fora dos painéis: se o painel por baixo é redesenhado (o modal do herói
// re-renderiza com o combate), o tooltip não some nem pisca — com o mesmo
// texto ele só se reposiciona no elemento novo.
// ─────────────────────────────────────────────────────────────────────────────

const GAP = 11; // distância do elemento (espaço da setinha)

let tip: HTMLDivElement;
let text = '';
let anchor: HTMLElement | null = null;
/** onde o elemento estava (um elemento já removido mede zero) */
let lastRect: DOMRect | null = null;

function tipOf(el: Element | null): HTMLElement | null {
  const t = el?.closest<HTMLElement>('[data-tip], [title]') ?? null;
  if (t?.hasAttribute('title')) {
    // title nativo → data-tip (sem o balão branco do navegador)
    const v = t.getAttribute('title') ?? '';
    t.removeAttribute('title');
    if (v && !t.dataset.tip) t.dataset.tip = v;
    if (!t.hasAttribute('aria-label') && v) t.setAttribute('aria-label', v);
  }
  return t?.dataset.tip ? t : null;
}

function place(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  lastRect = r;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  // embaixo do elemento; sem espaço, em cima
  const below = r.bottom + GAP + h <= innerHeight - 4;
  const top = below ? r.bottom + GAP : r.top - GAP - h;
  const cx = r.left + r.width / 2;
  const left = Math.max(4, Math.min(innerWidth - w - 4, cx - w / 2));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
  tip.classList.toggle('up', !below);
  // setinha aponta pro centro do elemento mesmo com o balão empurrado pra dentro da tela
  tip.style.setProperty('--arrow-x', `${Math.round(Math.max(8, Math.min(w - 8, cx - left)))}px`);
}

function show(el: HTMLElement): void {
  const t = el.dataset.tip ?? '';
  anchor = el;
  if (t !== text || tip.hidden) {
    const fresh = tip.hidden;
    text = t;
    tip.textContent = t;
    tip.hidden = false;
    // só anima quando aparece de verdade (trocar de botão com tooltip aberto não pisca)
    if (fresh) { tip.classList.remove('pop'); void tip.offsetWidth; tip.classList.add('pop'); }
  }
  place(el);
}

function hide(): void {
  tip.hidden = true;
  text = '';
  anchor = null;
}

/** Liga o tooltip global (uma vez, no boot). */
export function mountTooltips(): void {
  tip = document.createElement('div');
  tip.className = 'ui-tip';
  tip.hidden = true;
  document.body.appendChild(tip);

  const update = (x: number, y: number): void => {
    const el = tipOf(document.elementFromPoint(x, y));
    if (el) show(el);
    else hide();
  };
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') update(e.clientX, e.clientY); });
  document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') update(e.clientX, e.clientY); });
  document.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (e) => { const el = tipOf(e.target as Element); if (el && el.matches(':focus-visible')) show(el); });
  document.addEventListener('focusout', hide);
  window.addEventListener('scroll', () => { if (anchor) place(anchor); }, true);
  // redesenho do painel trocou o elemento debaixo do mouse: segue no elemento novo
  // (mesmo texto = sem piscar); se ele saiu de vez, o próximo movimento esconde
  new MutationObserver(() => {
    if (!anchor || anchor.isConnected || !lastRect) return;
    const r = lastRect;
    const el = tipOf(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    if (el) show(el);
  }).observe(document.body, { childList: true, subtree: true });
}
