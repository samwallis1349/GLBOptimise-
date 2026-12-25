// Character Factory media (25 Dec 2026). Run with the factory server up (cd character-factory && npm run dev, port 3000):
//   node scripts/record-character-factory-demo.mjs
// Makes, from the real app with the Asset Bench robot loaded:
//   1) thumbnail candidates  -> tmp-processing/cf-thumbs/<name>-{square,wide}.png  (review, then the chosen pair is copied to public/thumbnails/)
//   2) public/media/clips/character-factory.mp4 + .webp poster, character-factory-ad.mp4 (~6s silent loop)
//   3) character-factory-usage-demo.mp4 (captioned walkthrough, 1280x720) in the workspace root
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import sharp from 'sharp';

const BASE = process.env.CF_URL || 'http://localhost:3000/';
const TMP = path.resolve('scripts/.tmp-cf-video');
const THUMBS = path.resolve('tmp-processing/cf-thumbs');
const OUT_CLIP = path.resolve('public/media/clips/character-factory.mp4');
const OUT_POSTER = path.resolve('public/media/clips/character-factory.webp');
const OUT_AD = path.resolve('character-factory-ad.mp4');
const OUT_DEMO = path.resolve('character-factory-usage-demo.mp4');
for (const d of [TMP, THUMBS]) fs.mkdirSync(d, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const open = async (ctx) => {
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('canvas', { timeout: 30000 });
  await page.getByRole('button', { name: /Idle/ }).first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(3500); // the robot GLB streams in
  return page;
};
const clip = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
const orbit = async (page, dx, dy = 0, steps = 24) => {
  const box = await page.locator('canvas').first().boundingBox();
  if (!box) return;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps); await page.waitForTimeout(24); }
  await page.mouse.up();
};

// ── 1. thumbnail candidates (2x, so they stay sharp on cards)
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
  const page = await open(ctx);
  const states = [
    ['idle', async () => {}],
    ['walk', async () => { await clip(page, 'Walk'); await page.waitForTimeout(1300); }],
    ['run', async () => { await clip(page, 'Run'); await page.waitForTimeout(1000); }],
    ['rig', async () => { await clip(page, 'Idle'); await page.getByRole('button', { name: /Rig/ }).first().click(); await page.waitForTimeout(900); }],
  ];
  for (const [name, go] of states) {
    await go();
    const shot = await page.screenshot();
    // square: the card around the robot; wide: the whole card
    await sharp(shot).extract({ left: 900, top: 240, width: 1400, height: 1400 }).resize(720, 720).webp({ quality: 88 }).toFile(path.join(THUMBS, `${name}-square.webp`));
    await sharp(shot).extract({ left: 160, top: 112, width: 2880, height: 1620 }).resize(1376, 768).webp({ quality: 88 }).toFile(path.join(THUMBS, `${name}-wide.webp`));
    console.log('thumb', name);
  }
  await ctx.close();
} catch (e) { console.error('thumbs failed', e.message); }

// ── 2/3. videos
const recordCtx = () => browser.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: TMP, size: { width: 1600, height: 900 } } });
let adWebm = '', demoWebm = '';

{ // ad loop: robot cycles its animations and turns
  const ctx = await recordCtx();
  const page = await open(ctx);
  const video = page.video();
  await orbit(page, 120, -6, 26);
  await clip(page, 'Walk'); await page.waitForTimeout(900);
  await clip(page, 'Run'); await orbit(page, -140, 4, 26);
  await clip(page, 'Attack'); await page.waitForTimeout(1100);
  await clip(page, 'Hit'); await page.waitForTimeout(900);
  await clip(page, 'Idle'); await orbit(page, 90, 0, 20);
  await ctx.close();
  adWebm = await video.path();
}

{ // usage walkthrough
  const ctx = await recordCtx();
  const page = await open(ctx);
  const video = page.video();
  await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:24px;bottom:18px;z-index:999999;display:flex;align-items:center;gap:12px;padding:10px 18px;border-radius:10px;background:rgba(7,9,15,0.92);border:1px solid rgba(245,158,11,0.68);box-shadow:0 12px 32px rgba(0,0,0,0.68);color:#f4f6fb;font:600 16px/1.35 system-ui,sans-serif;pointer-events:none;max-width:1100px';
    bar.innerHTML = '<span style="padding:3px 9px;border-radius:6px;background:rgba(245,158,11,0.18);color:#FBBF24;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap">AssetBench</span><span id="ab-cap"></span>';
    document.body.appendChild(bar);
  });
  const cap = (t) => page.evaluate((x) => { document.getElementById('ab-cap').textContent = x; }, t);

  await cap('Character Factory: the AssetBench robot is already loaded, rigged and animated');
  await orbit(page, 120, -6, 30); await page.waitForTimeout(600);
  await cap('1. Make a character from an image or a line of text');
  await page.getByRole('button', { name: /Text/ }).first().click();
  await page.waitForTimeout(500);
  await page.locator('textarea').first().click();
  await page.keyboard.type('Armoured space ranger, stylised 3D, neutral T-pose', { delay: 35 });
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Image/ }).first().click();
  await cap('2. It is auto-rigged. Toggle the skeleton to check the bones');
  await page.getByRole('button', { name: /Rig/ }).first().click(); await page.waitForTimeout(1400);
  await orbit(page, -100, 0, 24);
  await page.getByRole('button', { name: /Rig/ }).first().click();
  await cap('3. Preview every animation: idle, walk, run, attack, hit');
  for (const n of ['Walk', 'Run', 'Attack', 'Hit', 'Idle']) { await clip(page, n); await page.waitForTimeout(1300); }
  await cap('4. Pick a pack: Starter, or Game Ready for all 8 clips, sprites and FBX');
  await page.getByText('Game Ready').first().hover(); await page.waitForTimeout(1200);
  await page.getByText('Starter').first().hover(); await page.waitForTimeout(900);
  await cap('5. Export GLB, FBX, pixel sprites, isometric frames, GIFs and a ZIP');
  await page.waitForTimeout(1800);
  await ctx.close();
  demoWebm = await video.path();
}
await browser.close();

const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', f]).toString().trim()) || 0;
const enc = (src, out, { ss = 0, t, crf = 21 } = {}) => execFileSync('ffmpeg', [
  '-y', '-ss', String(ss), '-i', src, ...(t ? ['-t', String(t)] : []), '-an',
  '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf),
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30', out,
], { stdio: 'ignore' });

const adDur = probe(adWebm), demoDur = probe(demoWebm);
console.log(`raw: ad=${adDur.toFixed(1)}s demo=${demoDur.toFixed(1)}s`);
// skip the load: the app opens after ~4s
enc(adWebm, OUT_AD, { ss: Math.min(4.2, Math.max(0, adDur - 6)), t: 6.4 });
fs.mkdirSync(path.dirname(OUT_CLIP), { recursive: true });
fs.copyFileSync(OUT_AD, OUT_CLIP);
execFileSync('ffmpeg', ['-y', '-ss', '1.5', '-i', OUT_CLIP, '-vframes', '1', '-c:v', 'libwebp', '-quality', '88', OUT_POSTER], { stdio: 'ignore' });
enc(demoWebm, OUT_DEMO, { ss: Math.min(4.2, Math.max(0, demoDur - 20)), crf: 19 });
fs.rmSync(TMP, { recursive: true, force: true });
console.log('AD', OUT_AD, (fs.statSync(OUT_AD).size / 1048576).toFixed(2), 'MB');
console.log('DEMO', OUT_DEMO, (fs.statSync(OUT_DEMO).size / 1048576).toFixed(2), 'MB');
