import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const proxy = { '/api': { target: 'http://127.0.0.1:3445', changeOrigin: false } };

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@rcpa/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) },
  },
  server: { port: 5445, strictPort: true, host: '127.0.0.1', proxy },
  preview: { port: 4445, strictPort: true, host: '127.0.0.1', proxy },
});
