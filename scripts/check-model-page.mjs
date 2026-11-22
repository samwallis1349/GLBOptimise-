// Headless check (17 Nov): the Brass Knight product sheet — turntable spin, pause, clip chips, and all 10 required sections.
import { chromium } from 'playwright';

// Serve dist locally so pushState works (file:// origin blocks it).
const { createServer } = await import('node:http');
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.gif': 'image/gif', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm' };
const ORIGIN = 'http://assetbench.local';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.route(`${ORIGIN}/**`, async (route) => {
  try {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    let f = join('dist', p);
    let data = await readFile(f).catch(() => null);
    if (!data) { f = `${f}.html`; data = await readFile(f).catch(() => null); }
    if (!data) { f = 'dist/index.html'; data = await readFile(f); }
    await route.fulfill({
      status: 200,
      contentType: f.endsWith('.html') ? 'text/html' : MIME[extname(f)] || 'application/octet-stream',
      body: data,
    });
  } catch {
    await route.fulfill({ status: 404, body: '' });
  }
});

page.on('pageerror', (e) => console.error('pageerror:', e.message));
page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('[console]', m.text().slice(0, 200)); });
await page.goto(`${ORIGIN}/vault/models/brass-knight`, { waitUntil: 'load' });
await page.waitForSelector('.vmp-viewer', { timeout: 15000 });
await page.waitForTimeout(3000);
console.log('viewer mode:', await page.evaluate(() => document.querySelector('.vmp-viewer')?.dataset.mode));
console.log('title:', await page.title());
console.log('hero h1:', await page.textContent('h1').catch(() => 'none'));

// Turntable: sample the canvas twice a second apart; a spinning model changes the picture.
const shot = () => page.locator('.vmp-viewer canvas').screenshot();
const { PNG } = await import('pngjs');
const diff = (a, b) => { const A = PNG.sync.read(a), B = PNG.sync.read(b); let n = 0; for (let i = 0; i < A.data.length; i += 16) if (Math.abs(A.data[i] - B.data[i]) > 8) n++; return n / (A.width * A.height / 16); };
const s1 = await shot(); await page.waitForTimeout(1000); const s2 = await shot();
console.log('canvas changed while spinning:', diff(s1, s2) > 0.02);

// Pause via the badge
await page.click('.vmp-viewer__badge');
const badge = await page.textContent('.vmp-viewer__badge');
console.log('badge after pause:', badge.trim());
const p1 = await shot(); await page.waitForTimeout(1000); const p2 = await shot();
console.log('canvas still when paused:', diff(p1, p2) < 0.005);

// Action thumbnails: click Victory — the chip activates and the badge stays interactive
await page.click('.vmp-clip[data-clip="Victory"]');
await page.waitForTimeout(300);
const playing = await page.evaluate(() => [...document.querySelectorAll('[data-clip].is-playing')].map((b) => b.dataset.clip));
console.log('playing clips:', playing.join(', '));

// All 10 clips listed
const clips = await page.evaluate(() => [...document.querySelectorAll('.vmp-clip')].map((b) => b.dataset.clip));
console.log('clip list:', clips.join(', '));
const thumbs = await page.evaluate(() => [...document.querySelectorAll('.vmp-action__card')].map((b) => b.dataset.clip));
console.log('action thumbs:', thumbs.join(', '));
console.log('turnaround views:', await page.locator('.vmp-art__item').count());
console.log('vector schematics:', await page.locator('.vmp-vec-panel').count());
console.log('specs rows:', await page.locator('.vmp-spec').count());
console.log('tags count:', await page.locator('.vmp-kw-tag').count());
await browser.close();
