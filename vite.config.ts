import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

const apiPort = process.env.API_PORT ?? '8787';

export default defineConfig({
  plugins: [preact()],
  resolve: {
    // The practice page's bots are the scripts' bots; only how they load the games' rules differs in a page.
    alias: [{ find: /^(?:\.\.?\/)+game-logic\.mjs$/, replacement: fileURLToPath(new URL('./src/practice/game-logic.ts', import.meta.url)) }],
  },
  server: {
    port: process.env.PORT ? Number(process.env.PORT) : 5173,
    proxy: {
      '/api': { target: `http://localhost:${apiPort}`, ws: true, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        practice: fileURLToPath(new URL('./practice.html', import.meta.url)),
        stage: fileURLToPath(new URL('./stage.html', import.meta.url)),
      },
    },
  },
});
