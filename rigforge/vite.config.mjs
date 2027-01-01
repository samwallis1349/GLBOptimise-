import { defineConfig } from 'vite';

// RigForge is framed by /rigforge (src/tools/rigforge). Its build is committed under public/, like the other framed
// tools: `npm run build:rigforge` after changing anything here. It uses the site's own copy of three.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  build: { outDir: '../public/tools/rigforge', emptyOutDir: true },
});
