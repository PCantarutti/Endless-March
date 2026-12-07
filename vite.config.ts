import { defineConfig } from 'vite';

// base relativa para funcionar em subpasta (GitHub Pages, nginx em /jogo/, etc.)
export default defineConfig({
  base: './',
});