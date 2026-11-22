// Focused diagnosis: load /palm-bake tool page, capture ALL console + errors from
// every frame, dump iframe root HTML and any uncaught rejections.
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.zip': 'application/zip', '.glb': 'model/gltf-binary' };
const ORIGIN = 'http://assetbench.local';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
page.on('console', (m) => console.log(`[${m.type()}]`, m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message.slice(0, 300)));
page.on('requestfailed', (r) => console.log('REQFAIL:', r.url().slice(-90)));

await page.goto(`${ORIGIN}/palm-bake`, { waitUntil: 'load' });
await page.waitForTimeout(10000);
const frame = page.frames().find((fr) => fr.url().includes('/palm-bake/'));
if (frame) {
  const info = await frame.evaluate(() => ({
    canvases: document.querySelectorAll('canvas').length,
    rootChildren: document.getElementById('root')?.children.length,
    header: document.querySelector('header')?.textContent?.slice(0, 80),
    specLine: document.querySelector('.pointer-events-none.fixed')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    notice: document.querySelector('[role="status"]')?.textContent?.trim() ?? null,
    bodySample: document.body.innerText.slice(0, 200),
  })).catch((e) => ({ err: e.message }));
  console.log('IFRAME:', JSON.stringify(info, null, 1));
}
await page.screenshot({ path: 'tmp-processing/palm-bake-diag.png' });
await browser.close();
console.log('DONE');
