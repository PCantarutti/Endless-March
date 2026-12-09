/// <reference types="node" />
// Regra do projeto: nenhuma barra de rolagem nativa (a branca do navegador)
// aparece no jogo. Ver o comentário "REGRA" no topo de src/ui/style.css.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name), ext)) : ext.test(e.name) ? [join(dir, e.name)] : []);

const CSS = ['src/ui/style.css', 'src/dev/itemEditor.css'];

describe('sem barra de rolagem nativa', () => {
  it('as folhas de estilo escondem a scrollbar em todo elemento', () => {
    for (const f of CSS) {
      const css = readFileSync(f, 'utf8');
      expect(css, f).toMatch(/\*\s*\{\s*scrollbar-width:\s*none;\s*\}/);
      expect(css, f).toMatch(/\*::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/);
    }
  });

  it('nenhum lugar reativa a scrollbar (CSS, TS ou HTML)', () => {
    const all = [...files('src', /\.(css|ts)$/), 'index.html', 'items.html'];
    for (const f of all) {
      const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); // ignora comentários
      expect(src, f).not.toMatch(/scrollbar-width:\s*(auto|thin)/);
      expect(src, f).not.toMatch(/scrollbar-color\s*:/);
      expect(src, f).not.toMatch(/scrollbar-gutter\s*:/);
      // ::-webkit-scrollbar só pode aparecer para esconder
      for (const m of src.matchAll(/::-webkit-scrollbar[^{]*\{([^}]*)\}/g)) expect(m[1], f).toMatch(/display:\s*none/);
    }
  });
});
