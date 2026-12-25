// Records the Simple Physics promo clip & poster/thumbnail featuring BenchBot:
//   - public/media/clips/small-physics-engine.mp4   (1280x720, 30fps, H.264, silent, faststart)
//   - public/media/clips/small-physics-engine.webp  (hero poster with BenchBot + SIMPLE PHYSICS header)
//   - public/thumbnails/small-physics-engine.webp   (tool card thumbnail)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const requireAB = createRequire(path.resolve('package.json'));
const { chromium } = requireAB('playwright');

const PUBLIC_DIR = path.resolve('public');
const BENCHBOT_GLB = path.resolve('public/vault/models/benchbot.glb');
const TMP_DIR = path.resolve('scripts/.tmp-simple-physics-video');
const SHOT_DIR = path.resolve('scripts/.tmp-simple-physics-video/frames');
const OUT_MP4 = path.resolve('public/media/clips/small-physics-engine.mp4');
const OUT_CLIP_POSTER = path.resolve('public/media/clips/small-physics-engine.webp');
const OUT_THUMB = path.resolve('public/thumbnails/small-physics-engine.webp');

fs.rmSync(TMP_DIR, { recursive: true, force: true });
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
  let fp = path.join(PUBLIC_DIR, u === '/' ? 'tools/small-physics-engine/index.html' : u);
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
const port = server.address().port;
const URL = `http://127.0.0.1:${port}/tools/small-physics-engine/index.html`;

const browser = await chromium.launch({
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});

const dragOrbit = async (page, dx, dy, steps = 20, waitMs = 20) => {
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  if (!box) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'left' });
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
    await page.waitForTimeout(waitMs);
  }
  await page.mouse.up({ button: 'left' });
};

const clickBtn = async (page, text, exact = false) => {
  const btn = page.getByRole('button', { name: text, exact }).first();
  if (await btn.count()) {
    await btn.click();
    return true;
  }
  return false;
};

const waitLoadedBenchbot = async (page) => {
  await page.locator('input[type="file"]').setInputFiles(BENCHBOT_GLB);
  await page.waitForFunction(
    () => {
      const aside = document.querySelector('aside')?.innerText || '';
      return aside.includes('benchbot.glb') && aside.includes('47 Bones');
    },
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(1000);
};

// 1. Capture crisp hero poster & thumbnail: BenchBot with clean Capsule colliders + SIMPLE PHYSICS header
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await waitLoadedBenchbot(page);
  await clickBtn(page, 'Capsule', true);
  await page.waitForTimeout(350);
  await clickBtn(page, /Walk/i);
  await page.waitForTimeout(550);
  const heroPng = path.join(SHOT_DIR, 'hero-poster.png');
  await page.screenshot({ path: heroPng });
  execFileSync('ffmpeg', ['-y', '-i', heroPng, '-c:v', 'libwebp', '-quality', '92', OUT_CLIP_POSTER], { stdio: 'inherit' });
  fs.copyFileSync(OUT_CLIP_POSTER, OUT_THUMB);
  await ctx.close();
}

// 2. Record continuous high-motion BenchBot showcase across Character Ragdoll, Equipment Combat & Rigid-Body Arranger
const recDir = path.join(TMP_DIR, 'raw-main');
fs.mkdirSync(recDir, { recursive: true });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  recordVideo: { dir: recDir, size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
const recEpoch = Date.now();
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await waitLoadedBenchbot(page);
await clickBtn(page, 'Capsule', true);
await page.waitForTimeout(350);
await clickBtn(page, /Walk/i);
await page.waitForTimeout(350);

// Clean footage starts right here (BenchBot already loaded & walking with clean Capsule colliders!)
const trimStartSec = (Date.now() - recEpoch) / 1000;

// Beat 1: BenchBot walking with clean Capsule -> Box colliders + smooth 3D orbit
await dragOrbit(page, 85, -10, 22, 26);
await clickBtn(page, 'Box', true);
await page.waitForTimeout(450);
await clickBtn(page, 'Capsule', true);
await page.waitForTimeout(350);

// Beat 2: Trigger 6-DOF Ragdoll + Impulse Hit on BenchBot!
await clickBtn(page, /Trigger 6-DOF Ragdoll/i);
await page.waitForTimeout(650);
await clickBtn(page, /Impulse Hit/i);
await page.waitForTimeout(800);
await dragOrbit(page, -55, 8, 14, 26);

// Beat 3: Switch to 2 Equipment — BenchBot armed with sword & shield, swinging Melee Attack!
await clickBtn(page, /Equipment/i);
await page.waitForTimeout(550);
await clickBtn(page, /Melee Attack/i);
await page.waitForTimeout(700);
await dragOrbit(page, 60, -8, 16, 26);
await page.waitForTimeout(450);

// Beat 4: Switch to 3 Arranger — drop BenchBot onto the crate pyramid + Fire Wrecking Sphere!
await clickBtn(page, /Arranger/i);
await page.waitForTimeout(550);
await clickBtn(page, /Drop benchbot\.glb/i);
await page.waitForTimeout(750);
await clickBtn(page, /Fire Wrecking Sphere/i);
await page.waitForTimeout(1150);

const trimEndSec = (Date.now() - recEpoch) / 1000;
const video = page.video();
await ctx.close();
const rawWebm = await video.path();
await browser.close();
server.close();

const rawDur = Math.max(4, trimEndSec - trimStartSec);
const targetDur = 7.8;
const speedFactor = rawDur > targetDur ? rawDur / targetDur : 1.0;

console.log({
  trimStartSec: +trimStartSec.toFixed(2),
  trimEndSec: +trimEndSec.toFixed(2),
  rawDur: +rawDur.toFixed(2),
  speedFactor: +speedFactor.toFixed(2),
});

execFileSync('ffmpeg', [
  '-y',
  '-ss', trimStartSec.toFixed(3),
  '-to', trimEndSec.toFixed(3),
  '-i', rawWebm,
  '-an',
  '-vf', `setpts=PTS/${speedFactor.toFixed(4)},scale=1280:720:flags=lanczos,fps=30`,
  '-c:v', 'libx264',
  '-preset', 'slow',
  '-crf', '22',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  OUT_MP4,
], { stdio: 'inherit' });

// Extract 4 verification frames from the final MP4
for (const [label, ts] of [['final-01', '0.5'], ['final-02', '2.5'], ['final-03', '4.7'], ['final-04', '6.9']]) {
  execFileSync('ffmpeg', [
    '-y', '-ss', ts, '-i', OUT_MP4, '-frames:v', '1', '-update', '1',
    path.join(SHOT_DIR, `${label}.png`),
  ], { stdio: 'inherit' });
}

console.log('Done:', OUT_MP4, (fs.statSync(OUT_MP4).size / 1024).toFixed(0) + 'KB');
