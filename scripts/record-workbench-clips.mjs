// Universal 1280x720 Studio Workbench hover-clip recorder (Simple Physics palette).
// Usage: node scripts/record-workbench-clips.mjs --tools retopolab,reduce-polys,optimise-glb,inspect-glb,compress-textures,generate-lods
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};

const TOOLS = arg('tools', 'retopolab,reduce-polys,optimise-glb,inspect-glb,compress-textures,generate-lods')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const DIST = path.resolve('dist');
const PUBLIC = path.resolve('public');
const BENCHBOT = path.resolve('public/vault/models/opt/benchbot.glb');
const SAMPLE_PNG = path.resolve('public/branding/asset-bench-logo.png');
const TMP_DIR = path.join(os.tmpdir(), `ab-wb-clips-${Date.now()}-${process.pid}`);
const CLIPS_DIR = path.resolve('public/media/clips');
const DIST_CLIPS_DIR = path.resolve('dist/media/clips');

fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(CLIPS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const u = (req.url || '/').split('?')[0];
  if (u.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
    return;
  }
  // Prefer public/tools/* for freshly rebuilt iframe sub-apps like retopolab
  let fp = u.startsWith('/tools/') ? path.join(PUBLIC, u) : path.join(DIST, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(fp)) fp = path.join(PUBLIC, u);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp) && !path.extname(fp) && fs.existsSync(`${fp}.html`)) fp = `${fp}.html`;
  if (!fs.existsSync(fp)) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const probeDur = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
]).toString().trim()) || 0;

async function safeClick(loc) {
  try { await loc.first().click({ timeout: 2200 }); return true; } catch { return false; }
}

async function orbitCanvas(page, selector = 'canvas', dx = 120, steps = 14) {
  const c = page.locator(selector).first();
  if (!(await c.count())) return;
  const box = await c.boundingBox();
  if (!box || box.width < 40) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy - Math.sin((i / steps) * Math.PI) * 18);
    await page.waitForTimeout(25);
  }
  await page.mouse.up();
}

async function prepareWorkbenchPage(page, toolId, { loadBenchbot = true, route = null, selector = '.ab-wb' } = {}) {
  await page.addInitScript((tid) => {
    localStorage.setItem('ab_splash_v1', '1');
    localStorage.setItem('ab_what_is_seen', '1');
    localStorage.setItem('ab_ext_launch_seen', '1');
    localStorage.setItem('ab_extension_promo_seen', '1');
    localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
    localStorage.setItem('ab_all_tools_popup_dismissed_at', String(Date.now()));
    localStorage.setItem('assetbench_consent_v1', JSON.stringify({ v: 1, analytics: true, advertising: false, at: '2026-12-20' }));
    localStorage.setItem(`ab-tour-${tid}-v1`, 'done');
    localStorage.setItem('ab-icon-generator-tour-v1', 'done');
    sessionStorage.setItem('ab_promo_modal_shown', '1');
  }, toolId);
  const urlPath = route || `/${toolId}`;
  await page.goto(`${BASE}${urlPath}?nosplash=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(selector, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.addStyleTag({
    content: `
      header.ab-header, .ab-header, header.site-header, .site-header, .trial-banner,
      .tool-prelude, .tool-after, .tool-next, .tool-guide, .tool-news, .tool-clip, .tool-advert,
      footer.ab-footer, .ab-footer, footer.site-footer, .site-footer,
      .ab-info-rail, .ab-studio-tour, .ab-tour-popover, .ab-tour-overlay,
      .consent, [class^="consent"], .consent-banner, .ab-consent, .ab-splash,
      [class*="promo-bot"], [class*="site-info"], .welcome-modal-overlay, .ab-widget-dock {
        display: none !important;
      }
      .ab-studio-tour-target { box-shadow: none !important; outline: none !important; }
      html, body { background: #0b0e15 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
      main#page-root, #app { padding: 0 !important; margin: 0 !important; max-width: none !important; }
      .ab-wb {
        position: fixed !important;
        inset: 0 !important;
        margin: 0 !important;
        max-width: none !important;
        width: 1280px !important;
        height: 720px !important;
        border-radius: 0 !important;
        border: 0 !important;
        z-index: 50 !important;
      }
      @keyframes abRecPulse { 0% { opacity: 0.01; } 50% { opacity: 0.03; } 100% { opacity: 0.01; } }
      #ab-rec-keepalive {
        position: fixed; right: 0; bottom: 0; width: 2px; height: 2px;
        background: #f59e0b; pointer-events: none; z-index: 999999;
        animation: abRecPulse 0.1s linear infinite;
      }
    `,
  });
  await page.evaluate(() => {
    document.querySelectorAll('.ab-splash, .ab-studio-tour, .ab-tour-popover, .ab-tour-overlay, .consent, .consent-banner, .ab-consent, .ab-info-rail').forEach((n) => n.remove());
    if (!document.getElementById('ab-rec-keepalive') && document.body) {
      const d = document.createElement('div');
      d.id = 'ab-rec-keepalive';
      document.body.appendChild(d);
    }
    window.scrollTo(0, 0);
  });
  if (loadBenchbot) {
    const fileInput = page.locator('.ab-wb input[type="file"]').first();
    if (await fileInput.count()) {
      await fileInput.setInputFiles(BENCHBOT);
      await page.waitForTimeout(2600);
    }
  }
}

async function prepareStandalonePage(page, urlPath, { waitSel = 'body' } = {}) {
  await page.addInitScript(() => {
    localStorage.setItem('ab_splash_v1', '1');
    localStorage.setItem('assetbench_consent_v1', JSON.stringify({ v: 1, analytics: true, advertising: false, at: '2026-12-20' }));
  });
  await page.goto(`${BASE}${urlPath}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(waitSel, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1600);
  await page.addStyleTag({
    content: `
      @keyframes abRecPulse { 0% { opacity: 0.01; } 50% { opacity: 0.03; } 100% { opacity: 0.01; } }
      #ab-rec-keepalive {
        position: fixed; right: 0; bottom: 0; width: 2px; height: 2px;
        background: #f59e0b; pointer-events: none; z-index: 999999;
        animation: abRecPulse 0.1s linear infinite;
      }
    `,
  });
  await page.evaluate(() => {
    if (!document.getElementById('ab-rec-keepalive') && document.body) {
      const d = document.createElement('div');
      d.id = 'ab-rec-keepalive';
      document.body.appendChild(d);
    }
  });
}

const ACTIONS = {
  async retopolab(page) {
    await page.goto(`${BASE}/tools/retopolab/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('canvas', { timeout: 25000 });
    await page.waitForTimeout(2600);
    const t0 = Date.now();
    await orbitCanvas(page, 'canvas', 140, 16);
    await page.waitForTimeout(450);
    await safeClick(page.getByRole('button', { name: /Robot/i }));
    await page.waitForTimeout(1100);
    await orbitCanvas(page, 'canvas', -130, 14);
    await safeClick(page.getByRole('button', { name: /Wireframe/i }));
    await page.waitForTimeout(900);
    await safeClick(page.getByRole('button', { name: /Retopologize|Generate|Run/i }));
    await page.waitForTimeout(1600);
    await orbitCanvas(page, 'canvas', 110, 12);
    await page.waitForTimeout(500);
    return (Date.now() - t0) / 1000;
  },

  async 'reduce-polys'(page) {
    await prepareWorkbenchPage(page, 'reduce-polys');
    const t0 = Date.now();
    await orbitCanvas(page, '#rp-viewport-original canvas', 130, 14);
    await safeClick(page.locator('[data-shade="both"]'));
    await page.waitForTimeout(750);
    await safeClick(page.locator('[data-preset="heavy"]'));
    await page.waitForTimeout(550);
    await safeClick(page.locator('#rp-run'));
    await page.waitForSelector('#rp-compare-seg:not(.hidden)', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await safeClick(page.locator('[data-compare="split"]'));
    await page.waitForTimeout(850);
    await orbitCanvas(page, '#rp-viewport-reduced canvas', -110, 12);
    await page.waitForTimeout(500);
    return (Date.now() - t0) / 1000;
  },

  async 'optimise-glb'(page) {
    await prepareWorkbenchPage(page, 'optimise-glb');
    const t0 = Date.now();
    await orbitCanvas(page, '#original-preview-stage canvas', 120, 12);
    await safeClick(page.locator('#preset-options [data-preset="gameReady"]'));
    await page.waitForTimeout(500);
    await safeClick(page.locator('#optimise-btn'));
    await page.waitForFunction(() => {
      const btn = document.getElementById('og-header-export');
      const canvas = document.querySelector('#optimised-preview-stage canvas');
      return btn && !btn.disabled && canvas;
    }, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1800);
    await orbitCanvas(page, '#optimised-preview-stage canvas', -120, 14);
    await page.waitForTimeout(700);
    return (Date.now() - t0) / 1000;
  },

  async 'inspect-glb'(page) {
    await prepareWorkbenchPage(page, 'inspect-glb');
    const t0 = Date.now();
    await orbitCanvas(page, '#ig-stage canvas', 130, 14);
    await safeClick(page.locator('.ig-tab[data-tab="meshes"]'));
    await page.waitForTimeout(750);
    await safeClick(page.locator('[data-view="wireframe"]'));
    await page.waitForTimeout(850);
    await safeClick(page.locator('.ig-tab[data-tab="textures"]'));
    await page.waitForTimeout(800);
    await safeClick(page.locator('[data-view="normals"]'));
    await page.waitForTimeout(800);
    await safeClick(page.locator('.ig-tab[data-tab="overview"]'));
    await safeClick(page.locator('[data-view="shaded"]'));
    await orbitCanvas(page, '#ig-stage canvas', -110, 12);
    await page.waitForTimeout(500);
    return (Date.now() - t0) / 1000;
  },

  async 'compress-textures'(page) {
    await prepareWorkbenchPage(page, 'compress-textures');
    const t0 = Date.now();
    await orbitCanvas(page, '#ct-viewport-original canvas', 120, 12);
    await safeClick(page.locator('#ct-resolutions [data-res="512"]'));
    await page.waitForTimeout(550);
    await safeClick(page.locator('#ct-run'));
    await page.waitForSelector('#ct-compare-seg:not(.hidden)', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await safeClick(page.locator('[data-compare="split"]'));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '#ct-viewport-compressed canvas', -110, 12);
    await page.waitForTimeout(500);
    return (Date.now() - t0) / 1000;
  },

  async 'generate-lods'(page) {
    await prepareWorkbenchPage(page, 'generate-lods');
    const t0 = Date.now();
    await orbitCanvas(page, '#gl-viewport-original canvas', 120, 12);
    await safeClick(page.locator('[data-shade="both"]'));
    await page.waitForTimeout(600);
    await safeClick(page.locator('#gl-run'));
    await page.waitForSelector('#gl-lod-tabs:not(.hidden)', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1000);
    await safeClick(page.locator('#gl-lod-tabs button').nth(2));
    await page.waitForTimeout(900);
    await safeClick(page.locator('#gl-lod-tabs button').nth(3));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '#gl-viewport-lod canvas', -110, 12);
    await page.waitForTimeout(500);
    return (Date.now() - t0) / 1000;
  },

  async 'strip-animations'(page) {
    await prepareWorkbenchPage(page, 'strip-animations');
    const t0 = Date.now();
    await orbitCanvas(page, '#sa-stage canvas', 120, 12);
    await safeClick(page.locator('.sa-clip-item').nth(1));
    await page.waitForTimeout(700);
    await safeClick(page.locator('.sa-clip-item input[type="checkbox"]').nth(1));
    await safeClick(page.locator('.sa-clip-item input[type="checkbox"]').nth(2));
    await page.waitForTimeout(600);
    await safeClick(page.locator('#sa-run'));
    await page.waitForTimeout(1600);
    await orbitCanvas(page, '#sa-stage canvas', -120, 12);
    await page.waitForTimeout(600);
    return (Date.now() - t0) / 1000;
  },

  async 'animation-optimiser'(page) {
    await prepareWorkbenchPage(page, 'animation-optimiser');
    const t0 = Date.now();
    await orbitCanvas(page, '#ao-stage canvas', 120, 12);
    await safeClick(page.locator('[data-preset="balanced"]'));
    await page.waitForTimeout(550);
    await safeClick(page.locator('#ao-run'));
    await page.waitForFunction(() => {
      const btn = document.getElementById('ao-header-export');
      return btn && !btn.disabled;
    }, null, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await safeClick(page.locator('[data-variant="optimised"]'));
    await page.waitForTimeout(750);
    await orbitCanvas(page, '#ao-stage canvas', -120, 12);
    await page.waitForTimeout(550);
    return (Date.now() - t0) / 1000;
  },

  async 'rig-inspector'(page) {
    await prepareWorkbenchPage(page, 'rig-inspector');
    const t0 = Date.now();
    await orbitCanvas(page, '#ri-stage canvas', 130, 14);
    await safeClick(page.locator('[data-shade="both"]'));
    await page.waitForTimeout(700);
    await safeClick(page.locator('#ri-tree [data-joint]').nth(3));
    await page.waitForTimeout(750);
    await safeClick(page.locator('#ri-tree [data-joint]').nth(7));
    await page.waitForTimeout(750);
    await safeClick(page.locator('[data-shade="wireframe"]'));
    await orbitCanvas(page, '#ri-stage canvas', -120, 12);
    await page.waitForTimeout(550);
    return (Date.now() - t0) / 1000;
  },

  async 'animation-inspector'(page) {
    await prepareWorkbenchPage(page, 'animation-inspector');
    const t0 = Date.now();
    await orbitCanvas(page, '#ai-stage canvas', 120, 12);
    await safeClick(page.locator('.ai-clip-row').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ai-clip-row').nth(2));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '#ai-stage canvas', -120, 12);
    await safeClick(page.locator('.ai-clip-row').nth(3));
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'asset-compare'(page) {
    await prepareWorkbenchPage(page, 'asset-compare', { loadBenchbot: false });
    await page.locator('#ac-file-a').setInputFiles(BENCHBOT);
    await page.waitForTimeout(1600);
    await page.locator('#ac-file-b').setInputFiles(BENCHBOT);
    await page.waitForTimeout(2400);
    const t0 = Date.now();
    await orbitCanvas(page, '#ac-stage canvas', 130, 14);
    await page.waitForTimeout(700);
    await safeClick(page.locator('[data-layout="slider"]'));
    await page.waitForTimeout(900);
    await safeClick(page.locator('[data-layout="side"]'));
    await page.waitForTimeout(700);
    await orbitCanvas(page, '#ac-stage canvas', -120, 12);
    await page.waitForTimeout(600);
    return (Date.now() - t0) / 1000;
  },

  async 'asset-report'(page) {
    await prepareWorkbenchPage(page, 'asset-report');
    const t0 = Date.now();
    await page.waitForTimeout(1000);
    await safeClick(page.locator('#ar-results tbody tr').first());
    await page.waitForTimeout(1000);
    await safeClick(page.locator('[data-view="table"], .ab-wb__vbtn').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('[data-view="summary"], .ab-wb__vbtn').first());
    await page.waitForTimeout(1100);
    return (Date.now() - t0) / 1000;
  },

  async 'pack-pbr'(page) {
    await prepareWorkbenchPage(page, 'pack-pbr', { loadBenchbot: false });
    const t0 = Date.now();
    await page.waitForTimeout(700);
    await safeClick(page.locator('.ab-wb__strip-card, [data-preset]').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__strip-card, [data-preset]').nth(2));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__vbtn').first());
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'texture-resizer'(page) {
    await prepareWorkbenchPage(page, 'texture-resizer', { loadBenchbot: false });
    const fi = page.locator('.ab-wb input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(SAMPLE_PNG);
      await page.waitForTimeout(1400);
    }
    const t0 = Date.now();
    await safeClick(page.locator('.tr-size, .ab-wb__strip-card').nth(2));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.tr-size, .ab-wb__strip-card').nth(3));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__vbtn').first());
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'thumbnail-maker'(page) {
    await prepareWorkbenchPage(page, 'thumbnail-maker');
    const t0 = Date.now();
    await orbitCanvas(page, '#tm-viewer canvas', 130, 14);
    await safeClick(page.locator('[data-angle], .ab-wb__vbtn').nth(1));
    await page.waitForTimeout(850);
    await safeClick(page.locator('[data-angle], .ab-wb__vbtn').nth(2));
    await page.waitForTimeout(850);
    await orbitCanvas(page, '#tm-viewer canvas', -120, 12);
    await page.waitForTimeout(700);
    return (Date.now() - t0) / 1000;
  },

  async '3d-model-viewer'(page) {
    await prepareWorkbenchPage(page, '3d-model-viewer', { route: '/glb-viewer', loadBenchbot: false });
    const fi = page.locator('.ab-wb input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(BENCHBOT);
      await page.waitForTimeout(2600);
    }
    const t0 = Date.now();
    await orbitCanvas(page, '.ab-wb canvas', 140, 14);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '.ab-wb canvas', -130, 14);
    await safeClick(page.locator('.ab-wb__vbtn').nth(2));
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'asset-pipeline'(page) {
    await prepareWorkbenchPage(page, 'asset-pipeline');
    const t0 = Date.now();
    await orbitCanvas(page, '.ab-wb canvas', 130, 14);
    await safeClick(page.locator('[data-ap-engine], .ab-wb__strip-card').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('[data-ap-engine], .ab-wb__strip-card').nth(2));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '.ab-wb canvas', -120, 12);
    await page.waitForTimeout(800);
    return (Date.now() - t0) / 1000;
  },

  async 'iso-scene-builder'(page) {
    await prepareWorkbenchPage(page, 'iso-scene-builder', { loadBenchbot: false });
    const t0 = Date.now();
    await page.waitForTimeout(800);
    await safeClick(page.locator('.ab-wb__strip-card').nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__vbtn').nth(2));
    await page.waitForTimeout(900);
    await safeClick(page.locator('.ab-wb__strip-card').nth(2));
    await page.waitForTimeout(1000);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(800);
    return (Date.now() - t0) / 1000;
  },

  async 'image-to-vector'(page) {
    await prepareWorkbenchPage(page, 'image-to-vector', { loadBenchbot: false });
    const fi = page.locator('.ab-wb input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(SAMPLE_PNG);
      await page.waitForTimeout(2600);
    }
    const t0 = Date.now();
    await page.waitForTimeout(1000);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(1100);
    await safeClick(page.locator('.ab-wb__vbtn').nth(2));
    await page.waitForTimeout(1100);
    await safeClick(page.locator('.ab-wb__vbtn').first());
    await page.waitForTimeout(1000);
    return (Date.now() - t0) / 1000;
  },

  async 'app-icon-generator'(page) {
    await prepareWorkbenchPage(page, 'app-icon-generator', { loadBenchbot: false });
    const t0 = Date.now();
    await page.waitForTimeout(900);
    await safeClick(page.locator('[data-sample], .ab-wb__strip-card').nth(1));
    await page.waitForTimeout(1000);
    await safeClick(page.locator('[data-sample], .ab-wb__strip-card').nth(2));
    await page.waitForTimeout(1000);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(1100);
    return (Date.now() - t0) / 1000;
  },

  async 'glb-builder'(page) {
    await prepareWorkbenchPage(page, 'glb-builder');
    const t0 = Date.now();
    await orbitCanvas(page, '.ab-wb canvas', 135, 14);
    await safeClick(page.locator('.ab-wb__vbtn').nth(1));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '.ab-wb canvas', -130, 14);
    await safeClick(page.locator('.ab-wb__strip-card').nth(1));
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'fbx-retarget-animation'(page) {
    await prepareWorkbenchPage(page, 'fbx-retarget-animation');
    const t0 = Date.now();
    await orbitCanvas(page, '.ab-wb canvas', 135, 14);
    await safeClick(page.locator('[data-lib-cat]').nth(1));
    await page.waitForTimeout(900);
    await orbitCanvas(page, '.ab-wb canvas', -120, 12);
    await safeClick(page.locator('[data-lib-cat]').nth(2));
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'character-equipment-animator'(page) {
    await prepareWorkbenchPage(page, 'character-equipment-animator');
    const t0 = Date.now();
    await orbitCanvas(page, '.ab-wb canvas', 140, 14);
    await safeClick(page.locator('.ab-wb__strip-card').nth(1));
    await page.waitForTimeout(1000);
    await orbitCanvas(page, '.ab-wb canvas', -130, 14);
    await safeClick(page.locator('.ab-wb__strip-card').nth(2));
    await page.waitForTimeout(1000);
    return (Date.now() - t0) / 1000;
  },

  async 'ai-game-ready-optimiser'(page) {
    await prepareStandalonePage(page, '/ai-game-ready-optimiser?widget=1&embedded=1', { waitSel: '.agro-frame' });
    await page.frameLocator('.agro-frame').locator('.ab-wb__file-name').waitFor({ timeout: 25000 });
    await page.waitForTimeout(1500);
    const t0 = Date.now();
    await orbitCanvas(page, '.agro-frame', 140, 15);
    await page.waitForTimeout(900);
    await orbitCanvas(page, '.agro-frame', -130, 14);
    await page.waitForTimeout(1100);
    return (Date.now() - t0) / 1000;
  },

  async 'model-splitter'(page) {
    await prepareStandalonePage(page, '/tools/model-splitter/index.html', { waitSel: 'canvas' });
    const t0 = Date.now();
    await orbitCanvas(page, 'canvas', 140, 15);
    await page.waitForTimeout(900);
    await orbitCanvas(page, 'canvas', -130, 14);
    await page.waitForTimeout(1100);
    return (Date.now() - t0) / 1000;
  },

  async 'palm-bake'(page) {
    await prepareStandalonePage(page, '/tools/palm-bake/index.html', { waitSel: 'canvas' });
    await safeClick(page.locator('button[aria-label*="Close"], button[title*="Close"], button:has(svg.lucide-x)'));
    await page.waitForTimeout(400);
    const t0 = Date.now();
    await orbitCanvas(page, 'canvas', 140, 15);
    await safeClick(page.getByRole('button', { name: /Position|Fingers|Preview/i }));
    await page.waitForTimeout(900);
    await orbitCanvas(page, 'canvas', -130, 14);
    await page.waitForTimeout(900);
    return (Date.now() - t0) / 1000;
  },

  async 'character-workshop'(page) {
    await prepareStandalonePage(page, '/tools/character-workshop/index.html?standalone=true', { waitSel: 'canvas' });
    const fi = page.locator('input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(BENCHBOT).catch(() => {});
      await page.waitForTimeout(2400);
    } else {
      await safeClick(page.getByRole('button', { name: /Load the Runestone Guardian/i }));
      await page.waitForTimeout(2400);
    }
    const t0 = Date.now();
    await orbitCanvas(page, 'canvas', 140, 15);
    await page.waitForTimeout(900);
    await orbitCanvas(page, 'canvas', -130, 14);
    await page.waitForTimeout(1100);
    return (Date.now() - t0) / 1000;
  },

  async 'ktx2-texture-encoder'(page) {
    await prepareStandalonePage(page, '/tools/ktx2-texture-encoder/index.html?standalone=true');
    const fi = page.locator('input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(SAMPLE_PNG).catch(() => {});
      await page.waitForTimeout(1200);
    }
    const t0 = Date.now();
    await page.waitForTimeout(1400);
    await page.evaluate(() => window.scrollBy(0, 180));
    await page.waitForTimeout(1400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1400);
    return (Date.now() - t0) / 1000;
  },

  async 'mobile-ready-checker'(page) {
    await prepareStandalonePage(page, '/tools/mobile-ready-checker/index.html?standalone=true');
    const fi = page.locator('input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(BENCHBOT).catch(() => {});
      await page.waitForTimeout(2200);
    }
    const t0 = Date.now();
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.scrollBy(0, 220));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1200);
    return (Date.now() - t0) / 1000;
  },

  async 'motion-forge'(page) {
    await prepareStandalonePage(page, '/tools/motion-forge/index.html?standalone=true', { waitSel: 'canvas' });
    const t0 = Date.now();
    await orbitCanvas(page, 'canvas', 140, 15);
    await page.waitForTimeout(1000);
    await orbitCanvas(page, 'canvas', -130, 14);
    await page.waitForTimeout(1000);
    return (Date.now() - t0) / 1000;
  },

  async 'xcassets-generator'(page) {
    await prepareStandalonePage(page, '/tools/xcassets-generator/index.html?standalone=true');
    const fi = page.locator('input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(SAMPLE_PNG).catch(() => {});
      await page.waitForTimeout(1400);
    }
    const t0 = Date.now();
    await page.waitForTimeout(1400);
    await page.evaluate(() => window.scrollBy(0, 200));
    await page.waitForTimeout(1400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1400);
    return (Date.now() - t0) / 1000;
  },

  async 'line-studio'(page) {
    await prepareStandalonePage(page, '/tools/line-studio/index.html?standalone=true');
    const fi = page.locator('input[type="file"]').first();
    if (await fi.count()) {
      await fi.setInputFiles(SAMPLE_PNG).catch(() => {});
      await page.waitForTimeout(1400);
    }
    const t0 = Date.now();
    await page.waitForTimeout(1400);
    await safeClick(page.locator('.chip').nth(1));
    await page.waitForTimeout(1400);
    await safeClick(page.locator('.chip').nth(2));
    await page.waitForTimeout(1400);
    return (Date.now() - t0) / 1000;
  },

  async 'convert-files'(page) {
    await prepareWorkbenchPage(page, 'convert-files', { loadBenchbot: false, selector: 'iframe.model-convertor-frame' });
    await page.addStyleTag({
      content: `
        .tool-column { margin: 0 !important; padding: 0 !important; max-width: none !important; width: 1280px !important; }
        iframe.model-convertor-frame { position: fixed !important; inset: 0 !important; width: 1280px !important; height: 720px !important; border: 0 !important; z-index: 60 !important; }
      `,
    });
    await page.waitForTimeout(1400);
    const frame = page.frameLocator('iframe.model-convertor-frame');
    await frame.locator('input[type="file"]').first().setInputFiles(BENCHBOT).catch(() => {});
    await page.waitForTimeout(2200);
    const t0 = Date.now();
    await page.waitForTimeout(1400);
    await frame.locator('.fmt').nth(1).click().catch(() => {});
    await page.waitForTimeout(1400);
    await frame.locator('.fmt').nth(2).click().catch(() => {});
    await page.waitForTimeout(1400);
    return (Date.now() - t0) / 1000;
  },
};

try {
  for (const id of TOOLS) {
    const fn = ACTIONS[id];
    if (!fn) {
      console.warn('No clip choreography for:', id);
      continue;
    }
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    const activeSec = await fn(page);
    if (errs.length) console.error(`PAGEERROR ${id}:`, errs);
    const video = page.video();
    await ctx.close();
    const webm = await video.path();

    const totalDur = probeDur(webm);
    const clipLen = Math.min(6.8, Math.max(4.5, Math.min(activeSec, totalDur - 0.5)));
    const startSec = Math.max(0.4, totalDur - clipLen - 0.1);
    const outMp4 = path.join(CLIPS_DIR, `${id}.mp4`);
    const outPoster = path.join(CLIPS_DIR, `${id}.webp`);

    execFileSync('ffmpeg', [
      '-y', '-ss', startSec.toFixed(2), '-i', webm, '-t', clipLen.toFixed(2),
      '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30', outMp4,
    ], { stdio: 'ignore' });

    execFileSync('ffmpeg', [
      '-y', '-ss', Math.min(2.2, clipLen * 0.45).toFixed(2), '-i', outMp4, '-vframes', '1',
      '-c:v', 'libwebp', '-quality', '90', outPoster,
    ], { stdio: 'ignore' });

    if (fs.existsSync(DIST_CLIPS_DIR)) {
      fs.copyFileSync(outMp4, path.join(DIST_CLIPS_DIR, `${id}.mp4`));
      fs.copyFileSync(outPoster, path.join(DIST_CLIPS_DIR, `${id}.webp`));
    }

    const kb = Math.round(fs.statSync(outMp4).size / 1024);
    console.log(`RECORDED ${id}: ${kb} KB · ${probeDur(outMp4).toFixed(2)}s (1280x720)`);
  }
} finally {
  await browser.close();
  server.close();
  try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch {}
}
