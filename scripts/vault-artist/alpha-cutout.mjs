// Removes an image's background with Asset Bench's own Alpha Cutout tool (public/tools/alpha-cutout/index.html),
// run headless (21 Nov, user: "remove background from the app - use our alpha cutout tool"). The tool is opened on
// its own (not framed, so its free-download counter stays out of it), the picture is loaded the way a visitor drops
// it, Alpha Cutout detects the background and picks its method itself - Smart flood for white, dark or uneven
// backgrounds, colour-to-alpha for flat colours, "existing alpha" for a picture that is already see-through - and
// its own "Download full image" button saves the PNG.
//
//   node scripts/vault-artist/alpha-cutout.mjs --in <png|jpg|webp> --out <file.png>
// Prints one JSON line: { ok, method, status, width, height, bytes }.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ROOT, args } from './lib/browser.mjs';

const a = args();
if (!a.in || !a.out) { console.error('Pass --in <image> --out <file.png>'); process.exit(1); }
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.error('Playwright is missing. Run: npm i -D playwright && npx playwright install chromium'); process.exit(1); }

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const tool = pathToFileURL(resolve(ROOT, 'public/tools/alpha-cutout/index.html')).href;
  await page.goto(tool);
  await page.setInputFiles('#file', resolve(a.in));
  // Loaded once "Download full image" is enabled; then let the cut-out settle (it works in the background).
  await page.waitForFunction(() => !document.getElementById('save').disabled, null, { timeout: 60000 });
  // The tool's state is private (a module), so: let its background passes finish (it refines over a few frames).
  await page.waitForTimeout(2500);
  await page.selectOption('#fmt', 'png').catch(() => {});
  await page.fill('#pad', '0').catch(() => {});
  const info = await page.evaluate(() => ({
    method: document.querySelector('[data-m][aria-pressed="true"]')?.dataset.m ?? '',
    status: document.getElementById('status')?.textContent?.trim() ?? '',
  }));
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#save')]);
  await mkdir(dirname(resolve(a.out)), { recursive: true });
  await download.saveAs(resolve(a.out));
  const { createRequire } = await import('node:module');
  const sharp = createRequire(import.meta.url)('sharp');
  const meta = await sharp(resolve(a.out)).metadata();
  const size = [meta.width, meta.height];
  const bytes = (await stat(resolve(a.out))).size;
  console.log(JSON.stringify({ ok: true, ...info, width: size[0], height: size[1], bytes }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
  process.exitCode = 1;
} finally {
  await browser.close();
}
