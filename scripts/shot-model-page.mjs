// Screenshot the model listing (desktop + mobile) and /vault 3D Characters section so the redesign can be looked at, not guessed at.
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.gif': 'image/gif', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm' };
const ORIGIN = 'http://assetbench.local';

async function attachDistRouter(page) {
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
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [name, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await attachDistRouter(page);
  page.on('pageerror', (e) => console.error('pageerror:', e.message.slice(0, 160)));
  await page.goto(`${ORIGIN}/vault/models/brass-knight`, { waitUntil: 'load' });
  await page.waitForSelector('.vmp-viewer', { timeout: 15000 });
  await page.waitForTimeout(4500); // let the 3D preview go live
  await page.locator('button:has-text("Opt out"), .cookie-banner button').first().click({ timeout: 1000 }).catch(() => {});
  // Ensure every lazy image on the page is loaded before full-page screenshot
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
    await Promise.all([...document.querySelectorAll('img')].map((img) => img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; setTimeout(r, 3000); })));
  });
  await page.screenshot({ path: `audit-model-${name}.png`, fullPage: true });
  console.log(name, 'mode:', await page.evaluate(() => document.querySelector('.vmp-viewer')?.dataset.mode));
  await page.close();
}

// Also screenshot /vault scrolled to #vlt-characters
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await attachDistRouter(page);
  await page.goto(`${ORIGIN}/vault`, { waitUntil: 'load' });
  await page.waitForSelector('#vlt-characters', { timeout: 15000 });
  await page.locator('button:has-text("Opt out"), .cookie-banner button').first().click({ timeout: 1000 }).catch(() => {});
  await page.locator('#vlt-characters').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'audit-vault-characters.png' });
  await page.close();
}

await browser.close();
