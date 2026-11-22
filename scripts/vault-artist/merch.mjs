// Vault merch: print file + studio mockups for any product in lib/products.mjs, in blue and gold.
//
//   node scripts/vault-artist/merch.mjs --product hoodie --art drone-hangar --title "Drone Port"
//   node scripts/vault-artist/merch.mjs --product mug --art garden-coin --title "Greenfolk" --colour black
//   node scripts/vault-artist/merch.mjs --all --art drone-hangar --title "Drone Port"     every product, one go
//   node scripts/vault-artist/merch.mjs --list                                            the products as JSON
//
// --art      a Vault asset id (public/vault/<id>.webp) or a path to any PNG/WebP
// --title    the big lettering (1-3 words);  --sub  the small line (default "ASSET BENCH · THE VAULT")
// --layout   one the product takes (default its first);  --colour  one of its colours (default its first)
// --id       merch id (default <product>-<art>, e.g. hoodie-drone-hangar)
//
// Writes, per product:
//   vault-prints/<id>-print.png        the print file at the size the shop needs (kept out of public/)
//   public/vault/merch/<id>.webp       1400 px studio mockup;  <id>-sm.webp  560 px
// and prints the MERCH line for src/pages/vault/vaultCatalog.js.
import { resolve, dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ROOT, BRAND, launch, save, args, dataUrl } from './lib/browser.mjs';
import { PRODUCTS, merchId } from './lib/products.mjs';
import { designSvg } from './lib/design.mjs';

const a = args();
if (a.list) { console.log(JSON.stringify(PRODUCTS, null, 2)); process.exit(0); }
if (!a.art) { console.error('Pass --art <vault id or image path>'); process.exit(1); }
const list = a.all ? Object.keys(PRODUCTS) : [a.product || 'tee'];
for (const p of list) if (!PRODUCTS[p]) { console.error(`No product '${p}'. Products: ${Object.keys(PRODUCTS).join(', ')}`); process.exit(1); }
const artPath = existsSync(resolve(ROOT, a.art)) ? resolve(ROOT, a.art) : resolve(ROOT, `public/vault/${a.art}.webp`);
if (!existsSync(artPath)) { console.error(`No art at ${artPath}`); process.exit(1); }
const artId = String(a.art).split(/[\\/]/).pop().replace(/\.\w+$/, '');
const title = String(a.title || 'The Vault');
const sub = String(a.sub || 'Asset Bench · The Vault');
const art = await dataUrl(artPath);

const { browser, page } = await launch({ width: 1400, height: 1400 });
await page.addScriptTag({ content: await readFile(resolve(dirname(fileURLToPath(import.meta.url)), 'lib/mockups.browser.js'), 'utf8') });

for (const product of list) {
  const P = PRODUCTS[product];
  const layout = P.layouts.includes(a.layout) ? a.layout : P.layouts[0];
  const colourKey = Object.hasOwn(P.colours, a.colour) ? a.colour : Object.keys(P.colours)[0];
  const id = list.length === 1 && a.id ? a.id : merchId(product, artId);
  const [W, H] = P.print;
  console.log(`Building ${id}: ${P.name}, ${layout}, ${colourKey}`);
  const svg = designSvg(layout, { art, title, sub, W, H, brand: BRAND });
  const out = await page.evaluate(async ({ svg, W, H, product, colour }) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const print = Object.assign(document.createElement('canvas'), { width: W, height: H });
    print.getContext('2d').drawImage(img, 0, 0, W, H);
    // the mockups draw from a lighter copy (the full print can be 39 MP)
    const k = Math.min(1, 1600 / Math.max(W, H));
    const lite = Object.assign(document.createElement('canvas'), { width: Math.round(W * k), height: Math.round(H * k) });
    const lg = lite.getContext('2d'); lg.imageSmoothingQuality = 'high'; lg.drawImage(print, 0, 0, lite.width, lite.height);
    const big = window.MOCKUP(product, colour, lite, 1400);
    const small = window.MOCKUP(product, colour, lite, 560);
    return { print: print.toDataURL('image/png'), big: big.toDataURL('image/webp', 0.9), small: small.toDataURL('image/webp', 0.9) };
  }, { svg, W, H, product, colour: P.colours[colourKey] });
  await save(resolve(ROOT, a['print-out'] || 'vault-prints', `${id}-print.png`), out.print);
  const dir = resolve(ROOT, a.out || 'public/vault/merch');
  await save(resolve(dir, `${id}.webp`), out.big);
  await save(resolve(dir, `${id}-sm.webp`), out.small);
  console.log(`  MERCH line: { id: '${id}', name: '${title} ${P.name}', kind: '${P.kind}', art: '${artId}', colour: '${P.colours[colourKey]}', mockup: 'merch/${id}' },`);
}
await browser.close();
console.log('Done.');
