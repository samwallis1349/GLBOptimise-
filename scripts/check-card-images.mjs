// Verify: every tool card on the homepage renders its thumbnail <img>.
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const ORIGIN = 'http://assetbench.local';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.route(`${ORIGIN}/**`, async (route) => {
  try {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    let f = join('dist', p);
    let data = await readFile(f).catch(() => null);
    if (!data && (p.endsWith('/') || !extname(f))) f = join('dist', p.replace(/\/$/, ''), 'index.html');
    if (!data) { f = 'dist/index.html'; data = await readFile(f); }
    await route.fulfill({ status: 200, contentType: MIME[extname(f)] || 'application/octet-stream', body: data });
  } catch { await route.fulfill({ status: 404, body: '' }); }
});
await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const result = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('a[href^="/"]')].filter(a => a.className && a.className.includes('tool-card') || a.classList?.contains('tool-card'));
  const imgs = [...document.querySelectorAll('img')];
  const broken = imgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src'));
  return { cardCount: cards.length, imgCount: imgs.length, cardImgs: imgs.filter(i => i.className.includes('tool-card')).map(i => ({ src: i.getAttribute('src'), ok: !i.complete || i.naturalWidth > 0 })), broken };
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
