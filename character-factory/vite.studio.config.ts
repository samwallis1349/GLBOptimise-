import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// The paid Character Factory: the page is static; accounts, payment and Meshy are in worker/api/factory.js.
// Built into the site: `npm run build:studio` -> ../public/tools/character-factory/
export default defineConfig({
  root: path.resolve(__dirname, 'studio'),
  base: './',
  publicDir: false,
  assetsInclude: ['**/*.glb'],
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
  server: { fs: { allow: [path.resolve(__dirname, '..')] } },
  build: { outDir: path.resolve(__dirname, '../public/tools/character-factory'), emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
