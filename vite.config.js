import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    manifest: true,
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
  },
});
