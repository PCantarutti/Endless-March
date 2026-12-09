import { defineConfig, normalizePath, type Plugin } from 'vite';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spriteFix } from './tools/pixelfix/vitePlugin';

/**
 * Só no `npm run dev`: as telas de dev (items.html, monsters.html) fazem POST
 * /__dev/<nome> com o JSON inteiro e ele é gravado em src/data/<arquivo>. A
 * mudança no arquivo invalida o cache do módulo mas não recarrega a página (a
 * tela já aplica o valor ao vivo); o jogo lê o arquivo novo no próximo reload.
 */
function jsonWriter(route: string, file: string, valid: (d: Record<string, unknown>) => boolean): Plugin {
  const path = normalizePath(resolve(__dirname, file));
  return {
    name: `json-writer:${route}`,
    apply: 'serve',
    // sem HMR para o JSON: o vite já invalidou o módulo, o reload pega o novo
    handleHotUpdate: ({ file: f }) => (normalizePath(f) === path ? [] : undefined),
    configureServer(server) {
      server.middlewares.use(`/__dev/${route}`, (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          try {
            const data = JSON.parse(body) as Record<string, unknown>;
            if (!valid(data)) throw new Error('formato inválido');
            writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end(e instanceof Error ? e.message : String(e));
          }
        });
      });
    },
  };
}

const isObj = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);

// base relativa para funcionar em subpasta (GitHub Pages, nginx em /jogo/, etc.)
export default defineConfig({
  base: './',
  plugins: [
    jsonWriter('item-data', 'src/data/itemData.json',
      (d) => Array.isArray(d.bases) && Array.isArray(d.sets) && isObj(d.art)),
    jsonWriter('monster-data', 'src/data/monsterData.json',
      (d) => ['scale', 'stats', 'spawn', 'bosses', 'elites', 'eliteScale', 'waves', 'sprite', 'summon', 'specials', 'specialMult'].every((k) => isObj(d[k]))),
    spriteFix(), // ajuste de sprite (reconstrução da pixel art) nas telas de dev
  ],
});
