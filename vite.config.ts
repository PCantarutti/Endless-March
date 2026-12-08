import { defineConfig, normalizePath, type Plugin } from 'vite';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ITEM_DATA = normalizePath(resolve(__dirname, 'src/data/itemData.json'));

/**
 * Só no `npm run dev`: a tela de itens (items.html) faz POST /__dev/item-data
 * com o JSON inteiro e ele é gravado em src/data/itemData.json. A mudança no
 * arquivo invalida o cache do módulo mas não recarrega a página (a tela já
 * aplica o valor ao vivo); o jogo lê o arquivo novo no próximo reload.
 */
function itemDataWriter(): Plugin {
  return {
    name: 'item-data-writer',
    apply: 'serve',
    // sem HMR para o JSON: o vite já invalidou o módulo, o reload pega o novo
    handleHotUpdate: ({ file }) => (normalizePath(file) === ITEM_DATA ? [] : undefined),
    configureServer(server) {
      server.middlewares.use('/__dev/item-data', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          try {
            const data = JSON.parse(body) as Record<string, unknown>;
            if (!Array.isArray(data.bases) || !Array.isArray(data.sets) || typeof data.art !== 'object') {
              throw new Error('formato inválido');
            }
            writeFileSync(ITEM_DATA, JSON.stringify(data, null, 2) + '\n');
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

// base relativa para funcionar em subpasta (GitHub Pages, nginx em /jogo/, etc.)
export default defineConfig({
  base: './',
  plugins: [itemDataWriter()],
});
