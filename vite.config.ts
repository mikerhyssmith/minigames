import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { resolve } from 'node:path';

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
        index: resolve(__dirname, 'index.html'),
        stage: resolve(__dirname, 'stage.html'),
      },
    },
  },
});
