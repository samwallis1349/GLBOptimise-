// Shared helpers for the Vault Artist scripts: a headless Chromium page with the
// particle engine loaded, and file helpers. Needs Playwright on this machine:
//   npm i -D playwright && npx playwright install chromium
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const BRAND = JSON.parse(await readFile(resolve(ROOT, 'agents/vault-artist/brand.json'), 'utf8'));

export async function launch({ width = 1280, height = 720 } = {}) {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.error('Playwright is missing. Run: npm i -D playwright && npx playwright install chromium');
    process.exit(1);
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><body style="margin:0;background:transparent"></body></html>');
  // The page engine is an ES module; load it as a classic script so it works from about:blank.
  const engine = await readFile(resolve(ROOT, 'src/shared/effects/VaultParticles.js'), 'utf8');
  await page.addScriptTag({ content: engine.replace(/^export /gm, '') });
  return { browser, page };
}

/** Read an image file as a data: URL (webp, png, jpg). */
export async function dataUrl(file) {
  const buf = await readFile(file);
  const ext = file.toLowerCase().split('.').pop();
  const type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
  return `data:${type};base64,${buf.toString('base64')}`;
}

/** Write a data: URL (from canvas.toDataURL) or bytes to disk, making folders as needed. */
export async function save(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const bytes = typeof data === 'string' ? Buffer.from(data.split(',')[1], 'base64') : data;
  await writeFile(file, bytes);
  console.log(`  wrote ${file.replace(ROOT, '.')} (${(bytes.length / 1024).toFixed(0)} KB)`);
}

/** Tiny --flag value parser. */
export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}
