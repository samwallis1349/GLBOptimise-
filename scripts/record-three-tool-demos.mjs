// Records updated site promo clips (public/media/clips/<id>.mp4 + .webp)
// AND captioned ~15s usage walkthrough demos (<id>-usage-demo.mp4) for:
//   1) model-to-iso-sprites
//   2) alpha-cutout
//   3) app-icon-generator
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const DIST = path.resolve('dist');
const TMP_DIR = path.resolve('scripts/.tmp-three-videos');
const SHOT_DIR = path.resolve('C:/Users/samwa/.gemini/antigravity-cli/brain/21092f41-640c-4f87-873c-af6d34e64dba/scratch/three-tool-videos');
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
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
  let fp = path.join(DIST, u === '/' ? 'index.html' : u);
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

const suppressOverlays = () => {
  try {
    localStorage.setItem('ab_what_is_seen', '1');
    localStorage.setItem('ab_ext_launch_seen', '1');
    localStorage.setItem('ab_extension_promo_seen', '1');
    localStorage.setItem('assetbench_ext_launch_v1', String(Date.now()));
    localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
    localStorage.setItem('ab_all_tools_popup_dismissed_at', String(Date.now()));
    sessionStorage.setItem('ab_promo_modal_shown', '1');
  } catch {}
};

async function injectCaptionBar(page, initialText) {
  await page.evaluate((txt) => {
    const old = document.getElementById('ab-demo-caption');
    if (old) old.remove();
    const bar = document.createElement('div');
    bar.id = 'ab-demo-caption';
    bar.style.cssText = [
      'position:fixed', 'left:22px', 'bottom:16px', 'z-index:999999',
      'display:flex', 'align-items:center', 'gap:11px',
      'padding:9px 16px', 'border-radius:10px',
      'background:rgba(7,9,15,0.92)', 'border:1px solid rgba(245,158,11,0.72)',
      'box-shadow:0 12px 32px rgba(0,0,0,0.68)', 'backdrop-filter:blur(8px)',
      'color:#f4f6fb', 'font:600 14px/1.35 "Plus Jakarta Sans",system-ui,sans-serif',
      'pointer-events:none', 'max-width:860px',
    ].join(';');
    bar.innerHTML = '<span style="padding:3px 9px;border-radius:6px;background:rgba(245,158,11,0.18);color:#FBBF24;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;">AssetBench</span><span id="ab-demo-text"></span>';
    bar.querySelector('#ab-demo-text').textContent = txt;
    document.body.appendChild(bar);
  }, initialText);
}

async function setCaption(page, txt) {
  await page.evaluate((t) => {
    const el = document.getElementById('ab-demo-text');
    if (el) el.textContent = t;
  }, txt);
}

async function safeClick(locator, timeout = 3000) {
  try {
    await locator.first().click({ timeout });
    return true;
  } catch {
    return false;
  }
}

async function waitIsoReady(page) {
  await page.waitForSelector('#previewCanvas', { timeout: 25000 });
  await page.waitForFunction(() => {
    const btn = document.getElementById('makeBtn');
    const chip = document.getElementById('chipModel');
    return btn && !btn.disabled && chip && chip.textContent && !/no model/i.test(chip.textContent);
  }, { timeout: 30000 });
  await page.waitForTimeout(700);
}

async function waitAlphaReady(page) {
  await page.waitForSelector('canvas', { timeout: 25000 });
  await page.waitForFunction(() => document.querySelectorAll('canvas').length >= 1 && /Cutout/i.test(document.body.innerText || ''), { timeout: 25000 });
  await page.waitForTimeout(900);
}

async function waitIconsReady(page) {
  await page.waitForSelector('.aig-stage-canvas', { timeout: 25000 });
  await page.waitForTimeout(800);
  // Frame the studio card cleanly at 1280x720 and strip ALL site chrome, tour popovers & floating cards
  await page.addStyleTag({
    content: `
      header, .site-header, .trial-banner, .site-notice, .site-info-popup, .promo-bot, .ab-alltools-pop,
      .tool-identity, .tool-offer, .tool-after, .tool-prelude, .tool-guide, .tool-news, .tool-clip,
      .tool-next, .tool-advert, footer, .share-banner, .consent-banner,
      .welcome-modal-overlay, .spp-overlay, .ab-tour-overlay, .ab-tour-popover,
      [aria-label="How to use tutorial"], .ab-site-info, .ab-siteinfo { display: none !important; }
      body, html { background: #07090f !important; overflow: hidden !important; }
      main#page-root { padding: 8px 14px !important; margin: 0 !important; max-width: 1280px !important; }
      .ab-studio-page { padding: 0 !important; margin: 0 !important; max-width: 1252px !important; }
      .ab-studio-card { margin: 0 !important; min-height: 700px !important; }
    `,
  });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    document.querySelectorAll('button[aria-label="Close tutorial"]').forEach((b) => b.click());
    // Remove floating direct children of body (SiteInfoPopup, PromoBot, tutorial modals) while keeping #app
    for (const el of [...document.querySelectorAll('body > *')]) {
      if (el.id === 'app' || el.id === 'ab-demo-caption' || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
      el.remove();
    }
    document.querySelectorAll('[class*="tour-highlight"], [class*="tutorial"], .ab-tut-highlight').forEach((el) => {
      el.style.outline = 'none';
      el.style.boxShadow = 'none';
    });
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(450);
}

const recordings = {};

async function recordSession(key, fn) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await ctx.newPage();
  await page.addInitScript(suppressOverlays);
  const video = page.video();
  const activeStart = await fn(page);
  await ctx.close();
  const webm = await video.path();
  recordings[key] = { webm, activeStart };
}

const ONLY = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1] || null;
const want = (k) => !ONLY || ONLY === k;

try {
  // ════════════════════════════════════════════════════════════════════════
  // 1. MODEL -> ISOMETRIC SPRITES
  // ════════════════════════════════════════════════════════════════════════
  if (want('iso')) {
  await recordSession('iso-clip', async (page) => {
    await page.goto(`${BASE}/tools/model-to-iso-sprites/index.html?standalone=true`, { waitUntil: 'load' });
    await waitIsoReady(page);
    const t0 = Date.now();
    await safeClick(page.locator('#playBtn'));
    await page.waitForTimeout(1000);
    await safeClick(page.locator('#thumbs button').nth(1));
    await page.waitForTimeout(950);
    await safeClick(page.locator('#thumbs button').nth(2));
    await page.waitForTimeout(950);
    await safeClick(page.locator('#thumbs button').nth(4));
    await page.waitForTimeout(950);
    await safeClick(page.locator('#showSprite'));
    await page.waitForTimeout(900);
    await page.selectOption('#styleSel', 'pixel').catch(() => {});
    await page.waitForTimeout(1100);
    await safeClick(page.locator('#showSprite'));
    await page.waitForTimeout(800);
    return Date.now() - t0;
  });

  await recordSession('iso-demo', async (page) => {
    await page.goto(`${BASE}/tools/model-to-iso-sprites/index.html?standalone=true`, { waitUntil: 'load' });
    await waitIsoReady(page);
    await injectCaptionBar(page, 'Model → Isometric Sprites — 3D Model to 2D Game Sprite Sheets');
    const t0 = Date.now();

    await setCaption(page, '1. Drop any GLB, FBX or OBJ — auto-framed on a true 2:1 isometric tile');
    await safeClick(page.locator('#playBtn'));
    await page.waitForTimeout(2400);

    await setCaption(page, '2. Preview all 8 compass directions with loop-safe animation frames');
    for (const idx of [1, 2, 3, 5, 7]) {
      await safeClick(page.locator('#thumbs button').nth(idx));
      await page.waitForTimeout(680);
    }

    await setCaption(page, '3. Toggle Exact Sprite & switch Standard, Pixel-Aligned or Soft shading');
    await safeClick(page.locator('#showSprite'));
    await page.waitForTimeout(1100);
    await page.selectOption('#styleSel', 'pixel').catch(() => {});
    await page.waitForTimeout(1400);
    await page.selectOption('#styleSel', 'clean').catch(() => {});
    await safeClick(page.locator('#showSprite'));
    await page.waitForTimeout(900);

    await setCaption(page, '4. Switch between multi-frame Animation Loops and crisp Single Images');
    await safeClick(page.locator('#tabSingle'));
    await page.waitForTimeout(1600);
    await safeClick(page.locator('#tabAnim'));
    await page.waitForTimeout(1100);

    await setCaption(page, '5. Export sprite sheets, JSON metadata & PNG frames in one ZIP — assetbench.co.uk/model-to-iso-sprites');
    await safeClick(page.locator('#thumbs button').nth(0));
    await page.waitForTimeout(2400);
    return Date.now() - t0;
  });
  }

  // ════════════════════════════════════════════════════════════════════════
  // 2. ALPHA CUTOUT STUDIO
  // ════════════════════════════════════════════════════════════════════════
  if (want('alpha')) {
  await recordSession('alpha-clip', async (page) => {
    await page.goto(`${BASE}/tools/alpha-cutout/index.html?standalone=true`, { waitUntil: 'load' });
    await waitAlphaReady(page);
    const t0 = Date.now();
    await safeClick(page.getByRole('button', { name: 'Split', exact: true }));
    await page.waitForTimeout(1100);
    await safeClick(page.getByRole('button', { name: 'Cutout', exact: true }).nth(1));
    await page.waitForTimeout(900);
    await safeClick(page.getByRole('button', { name: '02', exact: true }));
    await page.waitForTimeout(950);
    await safeClick(page.getByRole('button', { name: 'Matte', exact: true }).first());
    await page.waitForTimeout(850);
    await safeClick(page.getByRole('button', { name: 'Animate', exact: true }));
    await page.waitForTimeout(1600);
    return Date.now() - t0;
  });

  await recordSession('alpha-demo', async (page) => {
    await page.goto(`${BASE}/tools/alpha-cutout/index.html?standalone=true`, { waitUntil: 'load' });
    await waitAlphaReady(page);
    await injectCaptionBar(page, 'Alpha Cutout Studio — Instant Sprite Sheet Background Remover');
    const t0 = Date.now();

    await setCaption(page, '1. Drop any sprite sheet or artwork — instant local background removal');
    await page.waitForTimeout(1700);
    await safeClick(page.getByRole('button', { name: 'Split', exact: true }));
    await page.waitForTimeout(1700);

    await setCaption(page, '2. Inspect Original, Cutout, Matte & Fringe alpha edges with zero halos');
    await safeClick(page.getByRole('button', { name: 'Matte', exact: true }).first());
    await page.waitForTimeout(1200);
    await safeClick(page.getByRole('button', { name: 'Fringe', exact: true }));
    await page.waitForTimeout(1200);
    await safeClick(page.getByRole('button', { name: 'Cutout', exact: true }).nth(1));
    await page.waitForTimeout(1000);

    await setCaption(page, '3. Test multiple sheets & refine with Auto, Flood or Global colour keying');
    await safeClick(page.getByRole('button', { name: '02', exact: true }));
    await page.waitForTimeout(1100);
    await safeClick(page.getByRole('button', { name: '03', exact: true }));
    await page.waitForTimeout(1100);
    await safeClick(page.getByRole('button', { name: '01', exact: true }));
    await page.waitForTimeout(900);

    await setCaption(page, '4. Auto-detect sprite frames & preview looping animations live');
    await safeClick(page.getByRole('button', { name: 'Frames', exact: true }));
    await page.waitForTimeout(1400);
    await safeClick(page.getByRole('button', { name: 'Animate', exact: true }));
    await page.waitForTimeout(2100);

    await setCaption(page, '5. Export clean transparent PNGs or sliced frame ZIP — assetbench.co.uk/alpha-cutout');
    await safeClick(page.getByRole('button', { name: 'Export', exact: true }));
    await page.waitForTimeout(2200);
    return Date.now() - t0;
  });
  }

  // ════════════════════════════════════════════════════════════════════════
  // 3. APP ICON GENERATOR
  // ════════════════════════════════════════════════════════════════════════
  if (want('icons')) {
  await recordSession('icons-clip', async (page) => {
    await page.goto(`${BASE}/app-icon-generator`, { waitUntil: 'load' });
    await waitIconsReady(page);
    const t0 = Date.now();
    await safeClick(page.getByRole('button', { name: 'Grid', exact: true }));
    await page.waitForTimeout(600);
    await safeClick(page.getByText('Fire Sword', { exact: false }));
    await page.waitForTimeout(800);
    await safeClick(page.getByText('Crystal Core', { exact: false }));
    await page.waitForTimeout(800);
    await safeClick(page.getByRole('button', { name: 'iPhone', exact: true }));
    await page.waitForTimeout(950);
    await safeClick(page.getByRole('button', { name: 'Store', exact: true }));
    await page.waitForTimeout(950);
    await safeClick(page.getByRole('button', { name: 'Game', exact: true }));
    await page.waitForTimeout(950);
    await safeClick(page.getByRole('button', { name: 'Live', exact: true }));
    await safeClick(page.getByRole('button', { name: 'Shield', exact: true }));
    await page.waitForTimeout(900);
    return Date.now() - t0;
  });

  await recordSession('icons-demo', async (page) => {
    await page.goto(`${BASE}/app-icon-generator`, { waitUntil: 'load' });
    await waitIconsReady(page);
    await injectCaptionBar(page, 'App Icon Generator — iOS, Android, Web & Game UI Icon Studio');
    const t0 = Date.now();

    await setCaption(page, '1. Start with built-in icon examples or upload any PNG, WebP or SVG artwork');
    await page.waitForTimeout(1400);
    await safeClick(page.getByRole('button', { name: 'Grid', exact: true }));
    await page.waitForTimeout(800);
    await safeClick(page.getByText('Fire Sword', { exact: false }));
    await page.waitForTimeout(950);
    await safeClick(page.getByText('Crystal Core', { exact: false }));
    await page.waitForTimeout(950);

    await setCaption(page, '2. Preview live on iPhone Home Screen, App Store & Game UI HUD mockups');
    await safeClick(page.getByRole('button', { name: 'iPhone', exact: true }));
    await page.waitForTimeout(1200);
    await safeClick(page.getByRole('button', { name: 'Store', exact: true }));
    await page.waitForTimeout(1200);
    await safeClick(page.getByRole('button', { name: 'Game', exact: true }));
    await page.waitForTimeout(1200);
    await safeClick(page.getByRole('button', { name: 'Live', exact: true }));
    await page.waitForTimeout(650);

    await setCaption(page, '3. Switch Apple Squircle, Circle, Shield & Rounded masks + 1-click BG cutout');
    for (const shape of ['Circle', 'Shield', 'Rounded', 'Squircle']) {
      await safeClick(page.getByRole('button', { name: shape, exact: true }));
      await page.waitForTimeout(750);
    }

    await setCaption(page, '4. Inspect every size from 16px favicon to 2048px Ultra HD in All Sizes Sheet');
    await safeClick(page.getByRole('button', { name: 'All Sizes Sheet', exact: true }));
    await page.waitForTimeout(2100);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await setCaption(page, '5. Export iOS Xcode, Android, Web & Game icon packs in 1 ZIP — assetbench.co.uk/app-icon-generator');
    await safeClick(page.getByRole('button', { name: /Export & SVG/i }));
    await page.waitForTimeout(2200);
    return Date.now() - t0;
  });
  }
} finally {
  await browser.close();
  server.close();
}

const probeDur = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
]).toString().trim()) || 0;

const TOOLS = [
  { key: 'iso', id: 'model-to-iso-sprites' },
  { key: 'alpha', id: 'alpha-cutout' },
  { key: 'icons', id: 'app-icon-generator' },
];

for (const { key, id } of TOOLS.filter((t) => want(t.key))) {
  const clipRec = recordings[`${key}-clip`];
  const demoRec = recordings[`${key}-demo`];
  const clipDur = probeDur(clipRec.webm);
  const demoDur = probeDur(demoRec.webm);
  const clipActiveSec = clipRec.activeStart / 1000;
  const demoActiveSec = demoRec.activeStart / 1000;

  const outClip = path.resolve(`public/media/clips/${id}.mp4`);
  const outPoster = path.resolve(`public/media/clips/${id}.webp`);
  const outDemo = path.resolve(`${id}-usage-demo.mp4`);

  const clipStart = Math.max(0.2, clipDur - Math.min(6.6, clipActiveSec + 0.3));
  execFileSync('ffmpeg', [
    '-y', '-ss', clipStart.toFixed(2), '-i', clipRec.webm, '-t', '6.4',
    '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30', outClip,
  ], { stdio: 'ignore' });

  execFileSync('ffmpeg', [
    '-y', '-ss', '1.4', '-i', outClip, '-vframes', '1', '-c:v', 'libwebp', '-quality', '88', outPoster,
  ], { stdio: 'ignore' });

  const demoStart = Math.max(0.2, demoDur - Math.min(18.0, demoActiveSec + 0.4));
  execFileSync('ffmpeg', [
    '-y', '-ss', demoStart.toFixed(2), '-i', demoRec.webm, '-t', '16.5',
    '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30', outDemo,
  ], { stdio: 'ignore' });

  // Extract 2 verification frames per tool
  execFileSync('ffmpeg', ['-y', '-ss', '1.5', '-i', outClip, '-vframes', '1', path.join(SHOT_DIR, `${id}-clip-1s.png`)], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-ss', '4.8', '-i', outClip, '-vframes', '1', path.join(SHOT_DIR, `${id}-clip-5s.png`)], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-ss', '3.5', '-i', outDemo, '-vframes', '1', path.join(SHOT_DIR, `${id}-demo-3s.png`)], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-ss', '11.0', '-i', outDemo, '-vframes', '1', path.join(SHOT_DIR, `${id}-demo-11s.png`)], { stdio: 'ignore' });

  console.log(`ENCODED ${id}: clip=${(fs.statSync(outClip).size / 1048576).toFixed(2)}MB (${probeDur(outClip).toFixed(1)}s) | demo=${(fs.statSync(outDemo).size / 1048576).toFixed(2)}MB (${probeDur(outDemo).toFixed(1)}s)`);
}

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('ALL THREE TOOL VIDEOS RECORDED & ENCODED!');
