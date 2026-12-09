/**
 * Só no `npm run dev`: ajuste de sprite nas telas de dev (items.html, monsters.html).
 *
 *   POST /__dev/sprite/preview {kind, id, res?}  roda o script numa pasta temporária
 *   POST /__dev/sprite/apply   {kind, id}        copia a prévia para o jogo
 *   POST /__dev/sprite/restore {kind, id}        volta o sprite original
 *   GET  /__dev/sprite/file/<preview|original>/<kind>/<id>.png
 *   GET  /__dev/sprite/original-meta/<monster|hero>  JSON original
 *
 * kind 'item': id = arquivo de public/assets/items (sem .png), tools/items/regrid_items.py.
 * kind 'monster': id do monstro, tools/monsters/build.py (todas as animações + monsters.json).
 * kind 'hero': id do herói, script em HERO_SCRIPTS (folha + retrato + heroes.json).
 * Os originais (antes da reconstrução) ficam em tools/pixelfix/original e nunca mudam.
 */
import type { Plugin } from 'vite';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Kind = 'item' | 'monster' | 'hero';
const root = process.cwd(); // npm run dev roda na raiz do projeto
const ORIG = join(root, 'tools', 'pixelfix', 'original');
const TMP = join(tmpdir(), 'endless-march-sprite');

/** script de cada herói (heroes.json): novo herói = nova linha aqui */
const HERO_SCRIPTS: Record<string, string> = { knight: 'tools/knight/build_v2.py' };

interface KindCfg {
  live: string;           // pasta servida ao jogo (public/assets/...)
  orig: string;           // pasta dos originais
  json?: string;          // dados do sprite no jogo (src/assets/*.json)
  origJson?: string;      // dados originais
  extra: string[];        // outros arquivos do mesmo sprite (<id><sufixo>.png)
  args: (id: string, res: number, out: string) => string[];
}
const KINDS: Record<Kind, KindCfg> = {
  item: {
    live: join(root, 'public', 'assets', 'items'), orig: join(ORIG, 'items'), extra: [],
    args: (id, _r, out) => ['tools/items/regrid_items.py', '--only', id, '--out', out],
  },
  monster: {
    live: join(root, 'public', 'assets', 'monsters'), orig: join(ORIG, 'monsters'), extra: [],
    json: join(root, 'src', 'assets', 'monsters.json'), origJson: join(ORIG, 'monsters.json'),
    args: (id, res, out) => ['tools/monsters/build.py', '--only', id, '--res', String(res), '--out', out],
  },
  hero: {
    live: join(root, 'public', 'assets', 'heroes'), orig: join(ORIG, 'heroes'), extra: ['_portrait'],
    json: join(root, 'src', 'assets', 'heroes.json'), origJson: join(ORIG, 'heroes.json'),
    args: (id, res, out) => {
      if (!HERO_SCRIPTS[id]) throw new Error(`herói sem script: ${id}`);
      return [HERO_SCRIPTS[id], '--res', String(res), '--out', out];
    },
  },
};

const readJson = (p: string): Record<string, unknown> => JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;

function run(args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    const p = spawn('python', args, { cwd: root });
    let err = '';
    p.stderr.on('data', (c) => { err += c; });
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? ok() : fail(new Error(err.trim().split('\n').slice(-3).join('\n') || `python saiu com ${code}`))));
  });
}

/** Grava a entrada do sprite no JSON do jogo (chaves em ordem). */
function setMeta(file: string, id: string, meta: unknown): void {
  const all = readJson(file);
  all[id] = meta;
  const sorted = Object.fromEntries(Object.keys(all).sort().map((k) => [k, all[k]]));
  writeFileSync(file, JSON.stringify(sorted, null, 1));
}

async function handle(action: string, body: { kind?: string; id?: string; res?: number }): Promise<unknown> {
  const kind = body.kind as Kind;
  const cfg = KINDS[kind];
  const id = String(body.id ?? '');
  if (!cfg || !/^[a-z0-9_]+$/.test(id)) throw new Error('kind/id inválido');
  const tmp = join(TMP, kind);
  mkdirSync(tmp, { recursive: true });
  const files = ['', ...cfg.extra].map((x) => `${id}${x}.png`);
  if (action === 'preview') {
    const res = Number(body.res ?? 1.5);
    if (!(res > 0 && res <= 4)) throw new Error('resolução inválida');
    await run(cfg.args(id, res, tmp));
    if (!files.every((f) => existsSync(join(tmp, f)))) throw new Error('o script não gerou o sprite');
    return { meta: cfg.json ? readJson(join(tmp, `${id}.json`)) : null };
  }
  if (action === 'apply') {
    if (!files.every((f) => existsSync(join(tmp, f)))) throw new Error('gere a prévia antes');
    for (const f of files) copyFileSync(join(tmp, f), join(cfg.live, f));
    if (cfg.json) setMeta(cfg.json, id, readJson(join(tmp, `${id}.json`)));
    return { ok: true };
  }
  if (action === 'restore') {
    if (!files.every((f) => existsSync(join(cfg.orig, f)))) throw new Error('sem original para esse sprite');
    for (const f of files) copyFileSync(join(cfg.orig, f), join(cfg.live, f));
    if (cfg.json && cfg.origJson) setMeta(cfg.json, id, readJson(cfg.origJson)[id]);
    return { ok: true };
  }
  throw new Error('ação desconhecida');
}

export function spriteFix(): Plugin {
  return {
    name: 'sprite-fix',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/sprite', (req, res) => {
        const url = (req.url ?? '').split('?')[0];
        const file = /^\/file\/(preview|original)\/(item|monster|hero)\/([a-z0-9_]+\.png)$/.exec(url);
        if (req.method === 'GET' && file) {
          const [, which, kind, name] = file;
          const p = join(which === 'preview' ? join(TMP, kind) : KINDS[kind as Kind].orig, name);
          if (!existsSync(p)) { res.statusCode = 404; res.end(); return; }
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', 'no-store');
          createReadStream(p).pipe(res);
          return;
        }
        const om = /^\/original-meta\/(monster|hero)$/.exec(url);
        if (req.method === 'GET' && om) {
          res.setHeader('Content-Type', 'application/json');
          res.end(readFileSync(KINDS[om[1] as Kind].origJson!));
          return;
        }
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          handle(url.slice(1), JSON.parse(body || '{}'))
            .then((r) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(r)); })
            .catch((e: unknown) => { res.statusCode = 400; res.end(e instanceof Error ? e.message : String(e)); });
        });
      });
    },
  };
}
