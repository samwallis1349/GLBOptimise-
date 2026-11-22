// End-to-end check: the /palm-bake tool page on the main site serves the branded
// standalone app inside its iframe (viewport boots, knight + items, verify bake).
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
    let data = await readFile(f).catch(() => null);
    if (!data && (p.endsWith('/') || !extname(f))) f = join('dist', p.replace(/\/$/, ''), 'index.html'); // directory → its own index, not the SPA shell
    if (!data) { f = `${f}.html`; data = await readFile(f).catch(() => null); }
    if (!data) { f = 'dist/index.html'; data = await readFile(f); }
    await route.fulfill({ status: 200, contentType: MIME[extname(f)] || 'application/octet-stream', body: data });
  } catch { await route.fulfill({ status: 404, body: '' }); }
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('requestfailed', (r) => errors.push(`REQFAIL ${r.url().slice(-60)}`));

await page.goto(`${ORIGIN}/palm-bake`, { waitUntil: 'load' });
await page.waitForSelector('.pb-frame', { timeout: 10000 });
console.log('tool page title:', await page.title());

// The iframe is a separate page — wait for its canvas
const frame = page.frames().find((fr) => fr.url().includes('/palm-bake/'));
console.log('frame url:', frame?.url());
// WebGL + boot can be slow under SwiftShader; poll rather than waitForSelector
await frame.waitForTimeout(9000);
const boot = await frame.evaluate(() => ({
  canvases: document.querySelectorAll('#root canvas').length,
  brand: document.querySelector('header a')?.textContent?.trim(),
  spec: document.querySelector('.pointer-events-none.fixed')?.textContent?.replace(/\s+/g, ' ').trim(),
}));
console.log('iframe boot:', JSON.stringify(boot));
await frame.waitForTimeout(3000);

const brand = await frame.evaluate(() => document.querySelector('header a')?.textContent?.trim());
console.log('iframe brand:', brand);
const spec = await frame.evaluate(() => document.querySelector('.pointer-events-none.fixed')?.textContent?.replace(/\s+/g, ' ').trim());
console.log('iframe spec line:', spec);

// Verify bake inside the iframe
await frame.click('header nav button:has-text("Verify")').catch(() => { });
await frame.waitForTimeout(500);
await frame.locator('button:has-text("Verify")').last().click().catch(() => { });
await frame.waitForTimeout(2500);
const notice = await frame.evaluate(() => document.querySelector('[role="status"]')?.textContent?.trim());
console.log('verify notice:', notice ?? '(none)');

await page.screenshot({ path: 'tmp-processing/palm-bake-site.png' });
console.log('errors:', errors.length ? errors.slice(0, 3).join(' | ') : 'none');
await browser.close();
console.log('DONE');
