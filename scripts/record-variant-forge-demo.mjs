// Records BOTH:
//   1) public/media/clips/variant-forge.mp4 & variant-forge-ad.mp4 — crisp ~6.5s silent looping promo/banner video (1280x720)
//   2) variant-forge-usage-demo.mp4 — ~16s captioned usage walkthrough video in workspace root (1280x720)
// Also captures crisp 16:9 studio screenshots for the Showrunner pack & visually verifies Retarget Baker Tactical Run startup!
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const DIST = path.resolve('dist');
const TMP_DIR = path.resolve('scripts/.tmp-vf-video');
const OUT_CLIP = path.resolve('public/media/clips/variant-forge.mp4');
const OUT_CLIP_POSTER = path.resolve('public/media/clips/variant-forge.webp');
const OUT_AD = path.resolve('variant-forge-ad.mp4');
const OUT_DEMO = path.resolve('variant-forge-usage-demo.mp4');
const SHOT_DIR = path.resolve('C:/Users/samwa/.gemini/antigravity-cli/brain/21092f41-640c-4f87-873c-af6d34e64dba/scratch/vf-pack');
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
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const dismissPopupsScript = () => {
  try {
    localStorage.setItem('ab_what_is_seen', '1');
    localStorage.setItem('ab_ext_launch_seen', '1');
    localStorage.setItem('ab_extension_promo_seen', '1');
    localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
    localStorage.setItem('ab_all_tools_popup_dismissed_at', String(Date.now()));
  } catch {}
};

const orbitCanvas = async (page, canvasLocator, dx, dy, steps = 22) => {
  const box = await canvasLocator.boundingBox();
  if (!box) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.52;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
    await page.waitForTimeout(24);
  }
  await page.mouse.up();
};

const waitForVariantForgeReady = async (page) => {
  await page.waitForSelector('canvas', { timeout: 25000 });
  await page.waitForFunction(() => {
    const txt = document.body.innerText || '';
    return /VARIANT FORGE/i.test(txt) && /Objects/i.test(txt);
  }, { timeout: 25000 });
  await page.waitForTimeout(600);
};

let clipWebm = '';
let demoWebm = '';

try {
  // ── 0. Quick verification: Retarget Baker opens straight into Tactical Run ──
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.addInitScript(dismissPopupsScript);
    await page.goto(`${BASE}/retarget-baker`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /tactical\s*run/i.test(b.textContent || '');
    }, { timeout: 25000 });
    const badgeText = await page.locator('#rbStageBadge').textContent();
    console.log(`RETARGET_BAKER_STARTUP_BADGE=${badgeText}`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOT_DIR, 'verify-retarget-tactical-run.png') });
    await ctx.close();
  }

  // ── 1. Record ~6.5s crisp silent looping promo / Showrunner ad video (1280x720) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    await page.addInitScript(dismissPopupsScript);
    const video = page.video();

    // Record the standalone Variant Forge studio chassis at full 1280x720 for ultra-crisp visuals
    await page.goto(`${BASE}/tools/variant-forge/index.html`, { waitUntil: 'load' });
    await waitForVariantForgeReady(page);

    const canvas = page.locator('canvas').first();
    await page.screenshot({ path: path.join(SHOT_DIR, 'shot-hero-bed.png') });

    const t0 = Date.now();
    // Orbit Studio Bed + cycle variations live
    await orbitCanvas(page, canvas, 90, -10, 20);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Accent', exact: true }).click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Grid', exact: true }).click();
    await page.waitForTimeout(550);
    await page.screenshot({ path: path.join(SHOT_DIR, 'shot-grid-variants.png') });

    // Switch to Lounge Chair + Shuffle + orbit
    await page.getByRole('button', { name: /Chair \(7\)/i }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Shuffle', exact: true }).click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await orbitCanvas(page, canvas, -110, 8, 22);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOT_DIR, 'shot-chair-shuffle.png') });

    console.log(`AD_CLIP_ACTIVE_MS=${Date.now() - t0}`);
    await ctx.close();
    clipWebm = await video.path();
  }

  // ── 2. Record ~16s captioned usage walkthrough demo (1280x720) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    await page.addInitScript(dismissPopupsScript);
    const video = page.video();

    await page.goto(`${BASE}/tools/variant-forge/index.html`, { waitUntil: 'load' });
    await waitForVariantForgeReady(page);

    // Inject sleek AssetBench bottom-left caption bar
    await page.evaluate(() => {
      const bar = document.createElement('div');
      bar.id = 'ab-demo-caption';
      bar.style.cssText = [
        'position:fixed', 'left:22px', 'bottom:16px', 'z-index:999999',
        'display:flex', 'align-items:center', 'gap:11px',
        'padding:9px 16px', 'border-radius:10px',
        'background:rgba(7,9,15,0.92)', 'border:1px solid rgba(245,158,11,0.68)',
        'box-shadow:0 12px 32px rgba(0,0,0,0.68)', 'backdrop-filter:blur(8px)',
        'color:#f4f6fb', 'font:600 14px/1.35 "Plus Jakarta Sans",system-ui,sans-serif',
        'pointer-events:none', 'max-width:780px',
      ].join(';');
      bar.innerHTML = '<span style="padding:3px 9px;border-radius:6px;background:rgba(245,158,11,0.18);color:#FBBF24;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;">AssetBench</span><span id="ab-demo-text">Variant Forge — 3D Model Variation Generator</span>';
      document.body.appendChild(bar);
    });

    const setCaption = async (txt) => {
      await page.evaluate((t) => {
        const el = document.getElementById('ab-demo-text');
        if (el) el.textContent = t;
      }, txt);
    };

    const canvas = page.locator('canvas').first();
    const demoStart = Date.now();

    // Scene 1: Auto-detect separate parts on any GLB/FBX/OBJ
    await setCaption('1. Load any GLB, glTF, FBX or OBJ — auto-detects and splits separate recolourable parts');
    await orbitCanvas(page, canvas, 110, -8, 22);
    await page.waitForTimeout(700);

    // Scene 2: Step through variations in live 3D studio
    await setCaption('2. Instant colour & material variations — preview live in 360° 3D');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Accent', exact: true }).click();
    await page.waitForTimeout(850);

    // Scene 3: Grid view & batch size up to 50 variants
    await setCaption('3. Switch Balanced, Accent or Shuffle strategies — up to 50 variations at once');
    await page.getByRole('button', { name: 'Grid', exact: true }).click();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: '20', exact: true }).click();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Shuffle', exact: true }).click();
    await page.waitForTimeout(900);

    // Scene 4: Switch model + lock parts + curate swatches
    await setCaption('4. Lock structural parts, upload PBR textures & curate your colour swatch pool');
    await page.getByRole('button', { name: /Chair \(7\)/i }).click();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Lens', exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await orbitCanvas(page, canvas, -110, 8, 24);
    await page.waitForTimeout(700);

    // Scene 5: Multi-format batch ZIP export
    await setCaption('5. Export GLB, glTF, OBJ+MTL & PNG renders in one ZIP — assetbench.co.uk/variant-forge');
    await page.getByRole('button', { name: 'GLTF', exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await orbitCanvas(page, canvas, 95, -6, 22);
    await page.waitForTimeout(1200);

    console.log(`DEMO_ACTIVE_MS=${Date.now() - demoStart}`);
    await ctx.close();
    demoWebm = await video.path();
  }
} finally {
  await browser.close();
  server.close();
}

const probeDur = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
]).toString().trim()) || 0;

const clipDur = probeDur(clipWebm);
const demoDur = probeDur(demoWebm);
console.log(`RAW DURATIONS: clip=${clipDur.toFixed(2)}s, demo=${demoDur.toFixed(2)}s`);

const clipStart = Math.max(0.4, clipDur - 6.6);
execFileSync('ffmpeg', [
  '-y',
  '-ss', clipStart.toFixed(2),
  '-i', clipWebm,
  '-t', '6.4',
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '22',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_AD,
], { stdio: 'inherit' });

fs.copyFileSync(OUT_AD, OUT_CLIP);

// Also write poster frame for public/media/clips/variant-forge.webp
execFileSync('ffmpeg', [
  '-y', '-ss', '1.2', '-i', OUT_CLIP, '-vframes', '1', '-c:v', 'libwebp', '-quality', '88', OUT_CLIP_POSTER,
], { stdio: 'ignore' });

const demoStartSec = Math.max(0.4, Math.min(2.0, demoDur - 17.5));
execFileSync('ffmpeg', [
  '-y',
  '-ss', demoStartSec.toFixed(2),
  '-i', demoWebm,
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '19',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_DEMO,
], { stdio: 'inherit' });

// Extract verification frames
execFileSync('ffmpeg', ['-y', '-ss', '1.2', '-i', OUT_AD, '-vframes', '1', path.join(SHOT_DIR, 'verify-ad-1s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '4.8', '-i', OUT_AD, '-vframes', '1', path.join(SHOT_DIR, 'verify-ad-5s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '3.0', '-i', OUT_DEMO, '-vframes', '1', path.join(SHOT_DIR, 'verify-demo-3s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '11.5', '-i', OUT_DEMO, '-vframes', '1', path.join(SHOT_DIR, 'verify-demo-11s.png')], { stdio: 'ignore' });

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`AD_VIDEO:   ${OUT_AD} (${(fs.statSync(OUT_AD).size / 1048576).toFixed(2)} MB)`);
console.log(`SITE_CLIP:  ${OUT_CLIP} (${(fs.statSync(OUT_CLIP).size / 1048576).toFixed(2)} MB)`);
console.log(`USAGE_DEMO: ${OUT_DEMO} (${(fs.statSync(OUT_DEMO).size / 1048576).toFixed(2)} MB)`);
