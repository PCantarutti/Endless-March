// ─────────────────────────────────────────────────────────────────────────────
// Abrir/fechar dos modais (.modal-overlay) com animação. A entrada é só CSS (a
// animação roda quando o overlay sai de display:none); a saída precisa esperar
// a animação antes de esconder/remover, então todo modal fecha por aqui.
// ─────────────────────────────────────────────────────────────────────────────

/** duração da saída (igual a .modal-overlay.closing no style.css); o timer de
 *  segurança espera um pouco mais que isso */
const CLOSE_MS = 220;
const pending = new WeakMap<HTMLElement, number>();
const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Mostra o overlay (cancela uma saída em andamento, se houver). */
export function openOverlay(el: HTMLElement): void {
  clearTimeout(pending.get(el));
  pending.delete(el);
  el.classList.remove('closing');
  el.hidden = false;
}

/** Anima a saída e esconde o overlay; `done` roda no fim (ex.: remover do DOM). */
export function closeOverlay(el: HTMLElement, done?: () => void): void {
  if (el.hidden || pending.has(el)) return;
  // mapa embutido no inventário (não é overlay) e movimento reduzido: na hora
  if (!el.classList.contains('modal-overlay') || reduced()) {
    el.hidden = true;
    done?.();
    return;
  }
  el.classList.add('closing');
  const finish = (): void => {
    if (!pending.has(el)) return;
    clearTimeout(pending.get(el));
    pending.delete(el);
    el.removeEventListener('animationend', onEnd);
    el.classList.remove('closing');
    el.hidden = true;
    done?.();
  };
  // esconde quando a saída do overlay termina de fato; o timer só cobre o caso
  // de o evento não vir (aba em segundo plano, animação desligada no sistema)
  const onEnd = (e: AnimationEvent): void => { if (e.target === el && e.animationName === 'modal-fade-out') finish(); };
  el.addEventListener('animationend', onEnd);
  pending.set(el, window.setTimeout(finish, CLOSE_MS + 200));
}
