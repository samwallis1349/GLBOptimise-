import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../public/tools/studio-bench');

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'copy-studio-bench-media',
      apply: 'build',
      closeBundle(error?: Error) {
        if (error) return;
        const srcImages = path.resolve(__dirname, 'src/assets/images');
        const dstMedia = path.join(OUT_DIR, 'media');
        if (!fs.existsSync(srcImages)) return;
        fs.mkdirSync(dstMedia, { recursive: true });
        for (const name of fs.readdirSync(srcImages)) {
          if (name.startsWith('gamedev_') && /\.(jpg|jpeg|png|webp)$/i.test(name)) {
            fs.copyFileSync(path.join(srcImages, name), path.join(dstMedia, name));
          }
        }
      },
    },
  ],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
  },
});
