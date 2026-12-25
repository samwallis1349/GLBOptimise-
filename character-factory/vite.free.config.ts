import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// The free Character Factory (25 Dec 2026): everything runs in the browser, no server, Meshy or payments.
// Built into the site as static files: `npm run build:free` -> ../public/tools/character-factory/
export default defineConfig({
  root: path.resolve(__dirname, 'free'),
  base: './',
  publicDir: false,
  assetsInclude: ['**/*.glb'],
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
  build: { outDir: path.resolve(__dirname, '../public/tools/character-factory'), emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
