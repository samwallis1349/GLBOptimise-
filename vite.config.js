import { defineConfig } from 'vite';
import { seoPages } from './scripts/seo-pages.mjs';
import { layoutSave } from './scripts/layout-save.mjs';
import { adsense } from './scripts/adsense.mjs';
import { keepOldAssets } from './scripts/keep-old-assets.mjs';
import { buildVersion } from './scripts/build-version.mjs';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

// Embedded React/Three.js standalone apps live under /tools/<id>/ so they NEVER collide with
// the site's top-level SPA route (/<id>.html).
function palmBakeApp() {
  return {
    name: 'asset-bench-palm-bake-app',
    apply: 'build',
    closeBundle() {
      const src = 'palm-bake/dist';
      if (existsSync(src)) cpSync(src, 'dist/tools/palm-bake', { recursive: true });
    },
  };
}

function modelSplitterApp() {
  return {
    name: 'asset-bench-model-splitter-app',
    apply: 'build',
    closeBundle() {
      const src = 'splitfit/dist';
      const dst = 'dist/tools/model-splitter';
      if (!existsSync(src)) return;
      cpSync(src, dst, { recursive: true });
      const idx = `${dst}/index.html`;
      if (existsSync(idx)) {
        let html = readFileSync(idx, 'utf8').replaceAll('/model-splitter/assets/', './assets/');
        if (!html.includes('noindex, indexifembedded')) {
          html = html.replace('<head>', '<head>\n    <meta name="robots" content="noindex, indexifembedded">');
        }
        writeFileSync(idx, html);
      }
    },
  };
}

// Asset Bench is a single-page app with client-side routing, so every
// unknown path must fall through to index.html (handled automatically by
// Vite's dev server and by most static hosts in "SPA fallback" mode).
export default defineConfig({
  root: '.',
  // seoPages writes a per-tool HTML file and sitemap.xml after each build.
  // layoutSave lets the F8 editor write src/editor/layout.json under `npm run dev`.
  // adsense adds the AdSense verification tag and ads.txt (see src/shared/config/ads.js).
  // keepOldAssets keeps earlier builds' chunks online so open tabs survive a deploy.
  // buildVersion writes /version.json so open tabs can show the update notice.
  plugins: [adsense(), seoPages(), layoutSave(), keepOldAssets(), buildVersion(), palmBakeApp(), modelSplitterApp()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    // 16 Nov (user: "our news and banners have gone"): `npm run dev` has no Worker, so /api/banner fell through to
    // index.html and every advert card hid itself. Borrow the live site's banners (reading only needs no key).
    proxy: {
      '/api/banner': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
      '/api/usage': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
    },
  },
});
