import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

const apiPort = process.env.API_PORT ?? '8787';

export default defineConfig({
  plugins: [preact()],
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
        stage: fileURLToPath(new URL('./stage.html', import.meta.url)),
      },
    },
  },
});
