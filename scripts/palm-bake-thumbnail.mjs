// Palm Bake tool graphic: renders the live app in headless Chromium (knight + staff
// attached, dock open, verify report showing), frames it in the house style, and
// writes public/thumbnails/palm-bake.webp (720×720) + palm-bake-wide.webp (1376×768).
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import sharp from 'sharp';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const ORIGIN = 'http://assetbench.local';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await page.route(`${ORIGIN}/**`, async (route) => {
  try {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    let f = join('dist', p);
    if (p.endsWith('/')) f = join('dist', p, 'index.html');
    let data = await readFile(f).catch(() => null);
    if (!data && !extname(f)) { f = `${f}.html`; data = await readFile(f).catch(() => null); }
    if (!data) { f = 'dist/index.html'; data = await readFile(f); }
    await route.fulfill({ status: 200, contentType: MIME[extname(f)] || 'application/octet-stream', body: data });
  } catch { await route.fulfill({ status: 404, body: '' }); }
});

await page.goto(`${ORIGIN}/palm-bake`, { waitUntil: 'load' });
let frame;
for (let i = 0; i < 40 && !frame; i++) {
  await page.waitForTimeout(250);
  frame = page.frames().find((fr) => fr.url().includes('/palm-bake/'));
}
if (!frame) throw new Error('iframe never appeared');
await frame.waitForTimeout(9000);
// Attach the staff too (second item), then run verify so the report panel shows
await frame.click('header nav button:has-text("Files")').catch(() => { });
await frame.waitForTimeout(500);
const staffBtn = frame.locator('button:has-text("Arcane Staff")').first();
if (await staffBtn.count()) { await staffBtn.click(); await frame.waitForTimeout(1200); }
await frame.click('header nav button:has-text("Verify")').catch(() => { });
await frame.waitForTimeout(600);
await frame.locator('button:has-text("Verify")').last().click().catch(() => { });
await frame.waitForTimeout(3000);
// Collapse the dock a touch for a cleaner hero? Keep it: the panels show the workflow.
await page.screenshot({ path: 'tmp-processing/palm-bake-raw.png' });
await browser.close();

// Square 720×720: crop around the character (left half of the capture) with the verify report below
const src = sharp('tmp-processing/palm-bake-raw.png');
const meta = await src.metadata();
const square = await src
  .extract({ left: 0, top: 0, width: Math.round(meta.width * 0.55), height: meta.height })
  .resize(720, 720, { fit: 'cover', position: 'top' })
  .modulate({ saturation: 1.05 })
  .webp({ quality: 88 })
  .toBuffer();
await sharp(square).toFile('public/thumbnails/palm-bake.webp');

// Wide 1376×768: full capture, framed
const wide = await sharp('tmp-processing/palm-bake-raw.png')
  .resize(1376, 768, { fit: 'cover', position: 'top' })
  .modulate({ saturation: 1.05 })
  .webp({ quality: 88 })
  .toBuffer();
await sharp(wide).toFile('public/thumbnails/palm-bake-wide.webp');

for (const f of ['palm-bake', 'palm-bake-wide']) {
  const m = await sharp(`public/thumbnails/${f}.webp`).metadata();
  console.log(f, `${m.width}x${m.height}`);
}
console.log('DONE');
