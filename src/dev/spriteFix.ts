// ─────────────────────────────────────────────────────────────────────────────
// Ajuste de sprite nas telas de dev (itens e monstros): reconstrói a pixel art
// da IA (tools/pixelfix) e mostra Original | Atual | Prévia lado a lado.
// Gerar não mexe no jogo; Aplicar pede confirmação e copia a prévia; Restaurar
// volta o original (guardado em tools/pixelfix/original, nunca muda).
// Servidor: tools/pixelfix/vitePlugin.ts (só no `npm run dev`).
// ─────────────────────────────────────────────────────────────────────────────

import './spriteFix.css';
import monsters from '../assets/monsters.json';
import heroes from '../assets/heroes.json';

export type SpriteKind = 'item' | 'monster' | 'hero';
/** sprites animados (folha de quadros + entrada num JSON do jogo) */
type SheetKind = Exclude<SpriteKind, 'item'>;
const LIVE_META: Record<SheetKind, Record<string, Meta>> = { monster: monsters, hero: heroes };
const DIR: Record<SpriteKind, string> = { item: 'items', monster: 'monsters', hero: 'heroes' };
interface Meta { fw: number; fh: number; res?: number }
interface Job { busy?: string; err?: string; preview?: number; meta?: Meta | null; res: number }

/** resolução da reconstrução: px da textura por unidade de arte (2 = 100%) */
export const RES_OPTIONS: [number, string][] = [[2, '100%'], [1.5, '75% (padrão)'], [1, '50%']];
const DEFAULT_RES = 1.5;

const jobs = new Map<string, Job>();
const bust = new Map<string, number>();
const origMeta: Partial<Record<SheetKind, Record<string, Meta>>> = {};
const origLoading = new Set<SheetKind>();

const job = (kind: SpriteKind, id: string): Job => {
  const k = `${kind}:${id}`;
  if (!jobs.has(k)) jobs.set(k, { res: DEFAULT_RES });
  return jobs.get(k)!;
};

/** ?v= para a URL do sprite do jogo depois de aplicar/restaurar (o navegador guarda a antiga) */
export const spriteBust = (kind: SpriteKind, id: string): string => {
  const v = bust.get(`${kind}:${id}`);
  return v ? `?v=${v}` : '';
};

const liveUrl = (kind: SpriteKind, id: string): string =>
  `assets/${DIR[kind]}/${id}.png${spriteBust(kind, id)}`;
const devUrl = (which: 'preview' | 'original', kind: SpriteKind, id: string, v = 0): string =>
  `/__dev/sprite/file/${which}/${kind}/${id}.png${v ? `?v=${v}` : ''}`;

/** Folha (monstro/herói) no tamanho em que aparece no combate (2 px do jogo por unidade de arte). */
function sheetImg(url: string, m: Meta | undefined): string {
  if (!m) return '<span class="dim">—</span>';
  const res = m.res ?? 1;
  const h = Math.round((m.fh * 2) / res);
  // pixelated = como o Phaser desenha (vizinho mais próximo)
  return `<div class="sfx-strip"><img src="${url}" style="height:${h}px;image-rendering:pixelated" alt=""></div>
    <div class="dim mono">quadro ${m.fw}×${m.fh} · ${res} px/unidade · ×${+(2 / res).toFixed(3)} na tela</div>`;
}

function itemImg(url: string, original: boolean): string {
  // original: 64x64 nativo (o jogo mostrava com pixelated); reconstruído: x8, reduz suave
  return `<div class="sfx-item"><img src="${url}" width="96" height="96" style="image-rendering:${original ? 'pixelated' : 'auto'}" alt=""></div>`;
}

/** HTML da seção. id = arquivo do sprite (sem .png): item <set>_<tipo>, id do monstro ou do herói. */
export function spriteFixHtml(kind: SpriteKind, id: string): string {
  const j = job(kind, id);
  if (kind !== 'item' && !origMeta[kind] && !origLoading.has(kind)) {
    origLoading.add(kind);
    void fetch(`/__dev/sprite/original-meta/${kind}`).then((r) => r.json()).then((m: Record<string, Meta>) => {
      origMeta[kind] = m;
      document.dispatchEvent(new Event('spritefix:update'));
    });
  }
  const cur = kind === 'item' ? undefined : LIVE_META[kind][id];
  const show = (title: string, body: string): string => `<div class="sfx-col"><div class="sfx-t">${title}</div>${body}</div>`;
  const cols = kind === 'item'
    ? [show('Original', itemImg(devUrl('original', kind, id), true)),
      show('Atual (no jogo)', itemImg(liveUrl(kind, id), false)),
      show('Prévia', j.preview ? itemImg(devUrl('preview', kind, id, j.preview), false) : '<span class="dim">gere uma prévia</span>')]
    : [show('Original', sheetImg(devUrl('original', kind, id), origMeta[kind]?.[id])),
      show('Atual (no jogo)', sheetImg(liveUrl(kind, id), cur)),
      show('Prévia', j.preview && j.meta ? sheetImg(devUrl('preview', kind, id, j.preview), j.meta) : '<span class="dim">gere uma prévia</span>')];
  const resSel = kind !== 'item'
    ? `<label>Resolução <select data-sfx-res="${id}">${RES_OPTIONS.map(([v, l]) =>
        `<option value="${v}" ${v === j.res ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
  return `<div class="sfx" data-sfx-kind="${kind}" data-sfx-id="${id}">
    <p class="hint">Reconstrói a pixel art a partir da arte de IA (tools/pixelfix)${kind === 'item' ? '' : kind === 'hero' ? ', todas as animações e o retrato' : ', todas as animações'}.
      Gerar não muda o jogo; aplicar pede confirmação. O original fica guardado.</p>
    <div class="sfx-cols ${kind}">${cols.join('')}</div>
    <div class="btns">${resSel}
      <button data-sfx="preview" ${j.busy ? 'disabled' : ''}>${j.busy === 'preview' ? 'Gerando…' : 'Gerar prévia'}</button>
      <button data-sfx="apply" ${j.busy || !j.preview ? 'disabled' : ''}>Aplicar prévia</button>
      <button data-sfx="restore" ${j.busy ? 'disabled' : ''}>Restaurar original</button>
    </div>
    ${j.err ? `<p class="sfx-err">${j.err.replace(/</g, '&lt;')}</p>` : ''}
  </div>`;
}

async function post(action: string, body: object): Promise<{ meta?: Meta | null }> {
  const r = await fetch(`/__dev/sprite/${action}`, { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ meta?: Meta | null }>;
}

/** Trata clique/mudança dentro da seção. Devolve true se era dela. rerender redesenha a tela. */
export function spriteFixEvent(el: HTMLElement, rerender: () => void): boolean {
  const box = el.closest<HTMLElement>('.sfx');
  if (!box) return false;
  const kind = box.dataset.sfxKind as SpriteKind, id = box.dataset.sfxId!;
  const j = job(kind, id);
  if (el.dataset.sfxRes !== undefined) { j.res = Number((el as HTMLSelectElement).value); return true; }
  const act = el.dataset.sfx;
  if (!act) return false;
  const label = kind === 'item' ? `o item ${id}` : `o ${kind === 'hero' ? 'herói' : 'monstro'} ${id} (todas as animações)`;
  if (act === 'apply' && !confirm(`Aplicar o sprite novo em ${label}?\nO original continua guardado e pode ser restaurado.`)) return true;
  if (act === 'restore' && !confirm(`Voltar ${label} para o sprite original?`)) return true;
  j.busy = act; j.err = undefined;
  rerender();
  post(act, { kind, id, res: j.res })
    .then((r) => {
      if (act === 'preview') { j.preview = Date.now(); j.meta = r.meta; } else bust.set(`${kind}:${id}`, Date.now());
    })
    .catch((e: unknown) => { j.err = e instanceof Error ? e.message : String(e); })
    .finally(() => { j.busy = undefined; rerender(); });
  return true;
}
