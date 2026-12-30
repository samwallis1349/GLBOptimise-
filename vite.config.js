import { defineConfig } from 'vite';
import { seoPages } from './scripts/seo-pages.mjs';
import { layoutSave } from './scripts/layout-save.mjs';
import { adsense } from './scripts/adsense.mjs';
import { keepOldAssets } from './scripts/keep-old-assets.mjs';
import { buildVersion } from './scripts/build-version.mjs';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { build as esbuild } from 'esbuild';

// Bundle Line Studio's shared Colouring Page Web Worker (reuses VectorForge's 3-stream engine).
function lineStudioWorker() {
  async function bundle() {
    if (!existsSync('src/tools/line-studio/colouring-worker.js')) return;
    await esbuild({
      entryPoints: ['src/tools/line-studio/colouring-worker.js'],
      outfile: 'public/tools/line-studio/colouring-worker.js',
      bundle: true,
      format: 'iife',
      minify: true,
      target: ['es2020'],
    });
  }
  return {
    name: 'asset-bench-line-studio-worker',
    async buildStart() { await bundle(); },
    async configureServer() { await bundle(); },
  };
}

// Embedded React/Three.js standalone apps live under /tools/<id>/ so they NEVER collide with
// the site's top-level SPA route (/<id>.html).
function palmBakeApp() {
  return {
    name: 'asset-bench-palm-bake-app',
    apply: 'build',
    closeBundle() {
      const src = 'palm-bake/dist';
      if (existsSync(src)) { cpSync(src, 'dist/tools/palm-bake', { recursive: true }); keepExportCheck('dist/tools/palm-bake'); }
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
        if (!html.includes('data-ab-sharp')) {
          html = html.replace('</head>', '<style data-ab-sharp>*,*::before,*::after{border-radius:0!important}input[type=range]::-webkit-slider-thumb,input[type=range]::-moz-range-thumb{border-radius:50%!important}</style>\n</head>');
        }
        writeFileSync(idx, html);
        keepExportCheck(dst);
      }
    },
  };
}

// 30 Dec 2026: draft Assets files (library-drafts/vault/..., library-drafts/python-scripts/...) answer at their future addresses in `npm run dev`
// only. They are outside public/, so no build or deploy can include them.
function libraryDrafts() {
  const types = { glb: 'model/gltf-binary', py: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', zip: 'application/zip' };
  return {
    name: 'asset-bench-library-drafts',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/((?:free-files|python-scripts)\/(?:[\w-]+\/)?[\w-]+\.(glb|py|txt|zip))(?:\?|$)/.exec(req.url ?? '');
        const file = m && `library-drafts/${m[1].replace('free-files/', 'free/')}`;
        if (!file || !existsSync(file)) return next();
        res.setHeader('Content-Type', types[m[2]]);
        res.end(readFileSync(file));
      });
    },
  };
}

// Asset Bench is a single-page app with client-side routing, so every
// unknown path must fall through to index.html (handled automatically by
// Vite's dev server and by most static hosts in "SPA fallback" mode).
/** Older prebuilt copies of these tools load run-beacon.js with the export check switched off (found 26 Dec 2026). */
function keepExportCheck(dir) {
  const file = `${dir}/index.html`;
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(run-beacon\.js")\s+data-runs-only/, '$1'));
}

export default defineConfig({
  root: '.',
  // seoPages writes a per-tool HTML file and sitemap.xml after each build.
  // layoutSave lets the F8 editor write src/editor/layout.json under `npm run dev`.
  // adsense adds the AdSense verification tag and ads.txt (see src/shared/config/ads.js).
  // keepOldAssets keeps earlier builds' chunks online so open tabs survive a deploy.
  // buildVersion writes /version.json so open tabs can show the update notice.
  plugins: [libraryDrafts(), adsense(), seoPages(), layoutSave(), keepOldAssets(), buildVersion(), lineStudioWorker(), palmBakeApp(), modelSplitterApp()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    // 16 Nov (user: "our news and banners have gone"): `npm run dev` has no Worker, so /api/banner fell through to
    // index.html and every advert card hid itself. Borrow the live site's banners (reading only needs no key).
    proxy: {
      // 23 Dec (user: "locally host it"): the optimiser's auto-rig goes to your local Worker (npx wrangler dev, port 8787).
      // Listed before '/api/ai' so it wins; the live site has no /api/ai/autorig until you deploy.
      '/api/ai/autorig': { target: 'http://127.0.0.1:8787', changeOrigin: true },
      '/api/ai/asset-identify': { target: 'http://127.0.0.1:8787', changeOrigin: true }, // Arranger AI names & sizes (local Worker)
      '/api/ai': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
      '/api/lair-inbox': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
      '/api/banner': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
      '/api/stats': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
      '/api/usage': { target: 'https://www.assetbench.co.uk', changeOrigin: true },
    },
  },
});
