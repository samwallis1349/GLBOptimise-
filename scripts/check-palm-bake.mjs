// Headless check of the branded Asset Bench Palm Bake build (palm-bake/dist).
// Serves dist statically, loads the page, waits for the WebGL viewport, attaches
// a preset item, runs a verify bake and captures a screenshot.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname || '/');
    let f = join('palm-bake/dist', p === '/' ? 'index.html' : p.replace(/^\//, ''));
    let data = await readFile(f).catch(() => null);
    if (!data || extname(f) === '.html' && !p.endsWith('.html')) { f = join('palm-bake/dist', 'index.html'); data = await readFile(f); }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'text/html; charset=utf-8' });
    res.end(data);
  } catch { res.writeHead(404); res.end(''); }
});
await new Promise((r) => server.listen(4173, r));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://localhost:4173/#top', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#root canvas', { timeout: 20000 });
await page.waitForTimeout(2500);

// Brand check
const title = await page.title();
const brand = await page.evaluate(() => document.querySelector('header a')?.textContent?.trim());
console.log('title:', title);
console.log('topbar brand:', brand);

// Spec line: character · bone · items · clip
const spec = await page.evaluate(() => document.querySelector('.pointer-events-none.fixed')?.textContent?.replace(/\s+/g, ' ').trim());
console.log('spec line:', spec);

// Dock tabs exist
const tabs = await page.evaluate(() => [...document.querySelectorAll('header nav button')].map((b) => b.textContent.trim()));
console.log('dock tabs:', tabs.join(', '));

// Attach another preset item (staff) via the Files tab
await page.click('header nav button:has-text("Files")').catch(() => { });
await page.waitForTimeout(600);
const staffBtn = page.locator('button:has-text("Arcane Staff")').first();
if (await staffBtn.count()) { await staffBtn.click(); await page.waitForTimeout(800); console.log('attached Arcane Staff'); }

// Verify bake (Verify tab)
await page.click('header nav button:has-text("Verify")').catch(() => { });
await page.waitForTimeout(500);
const verifyBtn = page.locator('button:has-text("Verify")').last();
if (await verifyBtn.count()) { await verifyBtn.click(); await page.waitForTimeout(2500); }
const notice = await page.evaluate(() => document.querySelector('[role="status"]')?.textContent?.trim());
console.log('verify notice:', notice ?? '(none)');

await page.screenshot({ path: 'tmp-processing/palm-bake-check.png' });
console.log('page errors:', errors.length ? errors.slice(0, 5).join(' | ') : 'none');
await browser.close();
server.close();
console.log('DONE');
