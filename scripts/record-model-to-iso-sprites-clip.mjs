// Records a fresh 1280x720 hover preview clip for Model -> Isometric Sprites
// showcasing the new Carbon Gold colour palette (#0a0a0b / #151516 / #d4a640):
//   - public/media/clips/model-to-iso-sprites.mp4  (1280x720, 30fps, H.264, silent, faststart)
//   - public/media/clips/model-to-iso-sprites.webp (poster frame)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const PUBLIC_DIR = path.resolve('public');
const THREE_DIR = path.resolve('node_modules/three');
const TMP_DIR = path.resolve('scripts/.tmp-iso-clip');
const SHOT_DIR = path.resolve('C:/Users/samwa/.gemini/antigravity-cli/brain/171e343c-41e8-4aa6-a27e-f4e31803556f/scratch/iso-clip-check');
const OUT_MP4 = path.resolve('public/media/clips/model-to-iso-sprites.mp4');
const OUT_POSTER = path.resolve('public/media/clips/model-to-iso-sprites.webp');

fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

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
  let fp = path.join(PUBLIC_DIR, u === '/' ? 'tools/model-to-iso-sprites/index.html' : u);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const FONT_CSS = `
@font-face { font-family: 'Inter'; src: url('${BASE}/fonts/inter-latin-wght-normal.woff2') format('woff2'); font-weight: 100 900; }
@font-face { font-family: 'Plus Jakarta Sans'; src: url('${BASE}/fonts/inter-latin-wght-normal.woff2') format('woff2'); font-weight: 100 900; }
@font-face { font-family: 'JetBrains Mono'; src: url('${BASE}/fonts/jetbrains-mono-latin-wght-normal.woff2') format('woff2'); font-weight: 100 900; }
`;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function setupRoutes(page) {
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (route) => {
    const rel = route.request().url().replace('https://cdn.jsdelivr.net/npm/three@0.170.0/', '').split('?')[0];
    const fp = path.join(THREE_DIR, rel);
    if (fp.startsWith(THREE_DIR) && fs.existsSync(fp)) {
      return route.fulfill({ contentType: MIME[path.extname(fp)] || 'text/javascript', body: fs.readFileSync(fp) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css; charset=utf-8', body: FONT_CSS }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) => route.fulfill({ status: 204, body: '' }));
}

async function waitLoaded(page, expectedMatch) {
  await page.waitForSelector('#previewCanvas', { timeout: 30000 });
  await page.waitForFunction((pat) => {
    const btn = document.getElementById('makeBtn');
    const chip = document.getElementById('chipModel');
    const empty = document.getElementById('emptyMsg');
    if (!btn || btn.disabled) return false;
    if (!chip || !chip.textContent || /no model/i.test(chip.textContent)) return false;
    if (empty && !empty.hidden) return false;
    return !pat || new RegExp(pat, 'i').test(chip.textContent);
  }, expectedMatch, { timeout: 60000 });
  await page.waitForTimeout(500);
}

async function tidyFrame(page) {
  await page.addStyleTag({
    content: `
      #toasts { display: none !important; }
      body { overflow: hidden !important; }
    `,
  });
}

async function safeClick(locator) {
  try { await locator.first().click({ timeout: 3000 }); return true; } catch { return false; }
}

const probeDur = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
]).toString().trim()) || 0;

let segAWebm, segADurActive;
let segBWebm, segBDurActive;

try {
  // ── Segment A: Runestone Guardian in new Carbon Gold UI (~2.6s) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    await setupRoutes(page);
    await page.goto(`${BASE}/tools/model-to-iso-sprites/index.html?standalone=true`, { waitUntil: 'domcontentloaded' });
    await waitLoaded(page, 'runestone');
    await tidyFrame(page);

    // Ensure Walk clip is playing smoothly and all thumbnails have finished drawing
    await page.evaluate(() => {
      const sel = document.getElementById('previewClip');
      if (sel) {
        const opt = [...sel.options].find((o) => /walk/i.test(o.textContent || ''));
        if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    });
    await page.waitForTimeout(1400);

    const t0 = Date.now();
    await page.waitForTimeout(600);
    await safeClick(page.locator('#thumbs button').nth(0)); // S
    await page.waitForTimeout(650);
    await safeClick(page.locator('#thumbs button').nth(1)); // SW
    await page.waitForTimeout(650);
    await safeClick(page.locator('#thumbs button').nth(2)); // W
    await page.waitForTimeout(650);
    segADurActive = (Date.now() - t0) / 1000;

    const video = page.video();
    await ctx.close();
    segAWebm = await video.path();
  }

  // ── Segment B: BenchBot (Our Robot) via Model Chooser + Directions + Exact Sprite + Pixel Style (~4.4s) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    await setupRoutes(page);
    await page.goto(`${BASE}/tools/model-to-iso-sprites/index.html?standalone=true`, { waitUntil: 'domcontentloaded' });
    await waitLoaded(page, 'runestone');
    await tidyFrame(page);

    // Switch to BenchBot in the Square Card Model Chooser and wait until model + thumbs fully redraw
    await safeClick(page.locator('#mcNext'));
    await waitLoaded(page, 'benchbot');

    // Pick Walk for crisp looping locomotion and wait for direction & frame thumbs to finish drawing
    await page.evaluate(() => {
      const sel = document.getElementById('previewClip');
      if (sel) {
        const opt = [...sel.options].find((o) => /walk/i.test(o.textContent || ''));
        if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    });
    await page.waitForTimeout(2600);

    const t0 = Date.now();
    await page.waitForTimeout(650);
    await safeClick(page.locator('#thumbs button').nth(0)); // S
    await page.waitForTimeout(650);
    await safeClick(page.locator('#thumbs button').nth(1)); // SW
    await page.waitForTimeout(650);
    await safeClick(page.locator('#showSprite')); // Exact sprite ON
    await page.waitForTimeout(750);
    await page.selectOption('#styleSel', 'pixel').catch(() => {}); // Pixel-Aligned
    await page.waitForTimeout(1150);
    await page.selectOption('#styleSel', 'clean').catch(() => {});
    await safeClick(page.locator('#showSprite')); // Back to live stage
    await page.waitForTimeout(550);
    segBDurActive = (Date.now() - t0) / 1000;

    const video = page.video();
    await ctx.close();
    segBWebm = await video.path();
  }
} finally {
  await browser.close();
  server.close();
}

const durA = probeDur(segAWebm);
const durB = probeDur(segBWebm);
const startA = Math.max(0.15, durA - segADurActive);
const startB = Math.max(0.15, durB - segBDurActive);
const lenA = Math.min(2.5, Math.max(1.8, durA - startA));
const lenB = Math.min(4.4, Math.max(3.0, durB - startB));

const clipA = path.join(TMP_DIR, 'a.mp4');
const clipB = path.join(TMP_DIR, 'b.mp4');
const concatTxt = path.join(TMP_DIR, 'list.txt');

execFileSync('ffmpeg', [
  '-y', '-ss', startA.toFixed(2), '-i', segAWebm, '-t', lenA.toFixed(2),
  '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
  '-pix_fmt', 'yuv420p', '-r', '30', clipA,
], { stdio: 'ignore' });

execFileSync('ffmpeg', [
  '-y', '-ss', startB.toFixed(2), '-i', segBWebm, '-t', lenB.toFixed(2),
  '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
  '-pix_fmt', 'yuv420p', '-r', '30', clipB,
], { stdio: 'ignore' });

fs.writeFileSync(concatTxt, `file '${clipA.replace(/\\/g, '/')}'\nfile '${clipB.replace(/\\/g, '/')}'\n`);

execFileSync('ffmpeg', [
  '-y', '-f', 'concat', '-safe', '0', '-i', concatTxt,
  '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30', OUT_MP4,
], { stdio: 'ignore' });

// Poster frame at ~3.2s (showing BenchBot in Carbon Gold UI)
execFileSync('ffmpeg', [
  '-y', '-ss', (lenA + 0.6).toFixed(2), '-i', OUT_MP4, '-vframes', '1',
  '-c:v', 'libwebp', '-quality', '90', OUT_POSTER,
], { stdio: 'ignore' });

// Extract verification frames across the full clip
for (const [label, ts] of [['01-start', 0.5], ['02-dir', 1.8], ['03-benchbot', lenA + 0.5], ['04-pixel', lenA + 2.8], ['05-end', lenA + lenB - 0.3]]) {
  execFileSync('ffmpeg', [
    '-y', '-ss', Math.max(0, ts).toFixed(2), '-i', OUT_MP4, '-vframes', '1',
    path.join(SHOT_DIR, `${label}.png`),
  ], { stdio: 'ignore' });
}

const finalDur = probeDur(OUT_MP4);
const sizeKB = Math.round(fs.statSync(OUT_MP4).size / 1024);
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`DONE: ${OUT_MP4} (${sizeKB} KB, ${finalDur.toFixed(2)}s) + poster ${OUT_POSTER}`);
