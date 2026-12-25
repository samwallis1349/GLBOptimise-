import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  publicDir: 'public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0, // keep CSP strict: no data: scripts/styles
  },
  server: {
    // `npm run dev` runs Vite with the Worker (wrangler dev) behind /api
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
