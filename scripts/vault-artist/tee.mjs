// Build a print-ready Vault tee from a Vault graphic, in blue and gold.
//
//   node scripts/vault-artist/tee.mjs --art drone-hangar --title "Drone Port" --layout badge
//   node scripts/vault-artist/tee.mjs --art garden-coin --title "Greenfolk" --layout stack --shirt sand
//
// --art     a Vault asset id (reads public/vault/<id>.webp) or a path to any PNG/WebP
// --title   the big line of lettering (keep it short: 1-3 words)
// --sub     small line under it (default "ASSET BENCH · THE VAULT")
// --layout  badge  = round gold emblem around the art (chest or full front)
//           stack  = art on top, lettering underneath (full front)
// --shirt   navy | black | royal | sand (only changes the mockup; the print file is transparent)
// --id      merch id (default tee-<art>)
//
// Writes:
//   vault-prints/<id>-print.png         4500 × 5400 transparent PNG (15 × 18 in at 300 dpi) for the print shop
//                                       (kept out of public/ so full-size print files aren't served by the site)
//   public/vault/merch/<id>.webp        1400 px mockup on the shirt colour, for the Vault page
//   public/vault/merch/<id>-sm.webp     560 px mockup
// and prints the MERCH line to paste into src/pages/vault/vaultCatalog.js.
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { ROOT, BRAND, launch, save, args, dataUrl } from './lib/browser.mjs';

const a = args();
if (!a.art) { console.error('Pass --art <vault id or image path>'); process.exit(1); }
const artPath = existsSync(resolve(ROOT, a.art)) ? resolve(ROOT, a.art) : resolve(ROOT, `public/vault/${a.art}.webp`);
const artId = String(a.art).split(/[\\/]/).pop().replace(/\.\w+$/, '');
const id = a.id || `tee-${artId}`;
const title = String(a.title || 'The Vault').toUpperCase();
const sub = String(a.sub || 'Asset Bench · The Vault').toUpperCase();
const layout = a.layout === 'stack' ? 'stack' : 'badge';
const shirtKey = a.shirt || 'navy';
const shirt = BRAND.shirts[shirtKey] || shirtKey;
const C = BRAND.colours;
const P = BRAND.specs.tee_print;
const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

// The print as SVG at 4500 × 5400. Solid colours and hard edges print best on DTG; the only soft
// edge is the art's own alpha. Gold "metal" is a stepped gradient, not a glow.
function printSvg(art) {
  const W = P.width, H = P.height, cx = W / 2;
  const metal = `<linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">${BRAND.gradients['gold-metal'].map((c, i, l) => `<stop offset="${i / (l.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const defs = `<defs>${metal}<clipPath id="disc"><circle cx="${cx}" cy="2050" r="1480"/></clipPath>
    <path id="arcTop" d="M ${cx - 1780} 2050 A 1780 1780 0 0 1 ${cx + 1780} 2050"/>
    <path id="arcBot" d="M ${cx - 1880} 2050 A 1880 1880 0 0 0 ${cx + 1880} 2050"/></defs>`;
  const type = (y, size, text, fill = 'url(#metal)', track = 0.12) =>
    `<text x="${cx}" y="${y}" text-anchor="middle" font-family="${BRAND.type.display}" font-weight="900" font-size="${size}" letter-spacing="${size * track}" fill="${fill}" stroke="${C['navy-950']}" stroke-width="${size * 0.06}" paint-order="stroke">${esc(text)}</text>`;
  if (layout === 'badge') {
    const stars = [-1, 1].map((s) => `<path transform="translate(${cx + s * 1660} 2050) scale(5)" d="M0-24 6-6 24 0 6 6 0 24-6 6-24 0-6-6Z" fill="url(#metal)"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}
      <circle cx="${cx}" cy="2050" r="2050" fill="${C['navy-900']}"/>
      <circle cx="${cx}" cy="2050" r="1990" fill="none" stroke="url(#metal)" stroke-width="70"/>
      <circle cx="${cx}" cy="2050" r="1540" fill="none" stroke="url(#metal)" stroke-width="40"/>
      <circle cx="${cx}" cy="2050" r="1480" fill="${C['royal-700']}"/>
      <g clip-path="url(#disc)">${[...Array(12)].map((_, i) => `<path transform="rotate(${i * 30} ${cx} 2050)" d="M ${cx} 2050 L ${cx - 260} 500 L ${cx + 260} 500 Z" fill="${C['royal-500']}" opacity="0.45"/>`).join('')}
        <image href="${art}" x="${cx - 1300}" y="${2050 - 1300}" width="2600" height="2600" preserveAspectRatio="xMidYMid meet"/></g>
      <text font-family="${BRAND.type.display}" font-weight="900" font-size="230" letter-spacing="40" fill="url(#metal)"><textPath href="#arcTop" startOffset="50%" text-anchor="middle">${esc(title)}</textPath></text>
      <text font-family="${BRAND.type.display}" font-weight="800" font-size="130" letter-spacing="34" fill="${C['gold-300']}"><textPath href="#arcBot" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">${esc(sub)}</textPath></text>
      ${stars}
      ${type(4700, 300, 'EST. 2026', C['gold-300'], 0.3)}
    </svg>`;
  }
  // stack
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}
    <path d="M ${cx} 200 L ${cx + 1900} 1400 L ${cx} 3400 L ${cx - 1900} 1400 Z" fill="${C['royal-700']}"/>
    <path d="M ${cx} 200 L ${cx + 1900} 1400 L ${cx} 3400 L ${cx - 1900} 1400 Z" fill="none" stroke="url(#metal)" stroke-width="60"/>
    <image href="${art}" x="${cx - 1500}" y="250" width="3000" height="3000" preserveAspectRatio="xMidYMid meet"/>
    <rect x="${cx - 2100}" y="3560" width="4200" height="24" fill="url(#metal)"/>
    ${type(4180, title.length > 10 ? 440 : 560, title)}
    ${type(4560, 170, sub, C['gold-300'], 0.3)}
    <rect x="${cx - 2100}" y="4720" width="4200" height="24" fill="url(#metal)"/>
  </svg>`;
}

const art = await dataUrl(artPath);
const svg = printSvg(art);
const { browser, page } = await launch({ width: 1400, height: 1400 });
console.log(`Building ${id} (${layout}) from ${artId}`);

const result = await page.evaluate(async ({ svg, P, shirt, mock, small }) => {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const print = Object.assign(document.createElement('canvas'), { width: P.width, height: P.height });
  print.getContext('2d').drawImage(img, 0, 0);
  // Mockup: the site's tee outline (VaultPage.js TEE) with the print on the chest.
  const tee = 'M62 18 30 34 8 74l30 14 10-16v112h104V72l10 16 30-14-22-40-32-16c-4 14-18 22-38 22S66 32 62 18Z';
  const out = {};
  for (const w of [mock, small]) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: w });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#060a13'; ctx.fillRect(0, 0, w, w);
    const s = w / 200;
    ctx.save(); ctx.scale(s, s);
    const path = new Path2D(tee);
    ctx.fillStyle = shirt; ctx.fill(path);
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5; ctx.stroke(path);
    // Fold shading so it reads as fabric.
    const g = ctx.createLinearGradient(48, 0, 152, 0);
    g.addColorStop(0, 'rgba(0,0,0,.22)'); g.addColorStop(0.5, 'rgba(255,255,255,.04)'); g.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = g; ctx.fill(path);
    ctx.restore();
    // Print area: 12 in wide on a 20 in-wide body ≈ 60 units of 104 between the side seams.
    const pw = 64 * s, ph = pw * (P.height / P.width);
    ctx.drawImage(print, (w - pw) / 2, 50 * s, pw, ph);
    out[w] = c.toDataURL('image/webp', 0.9);
  }
  return { print: print.toDataURL('image/png'), ...out };
}, { svg, P, shirt, mock: BRAND.specs.tee_mockup.width, small: BRAND.specs.vault_grid.width });

const dir = resolve(ROOT, a.out || 'public/vault/merch');
await save(resolve(ROOT, a['print-out'] || 'vault-prints', `${id}-print.png`), result.print);
await save(resolve(dir, `${id}.webp`), result[BRAND.specs.tee_mockup.width]);
await save(resolve(dir, `${id}-sm.webp`), result[BRAND.specs.vault_grid.width]);
await browser.close();

console.log('\nAdd to MERCH in src/pages/vault/vaultCatalog.js:');
console.log(`  { id: '${id}', name: '${a.title || 'The Vault'} Tee', kind: 'T-shirt', art: '${artId}', shirt: '${shirt}', mockup: 'merch/${id}' },`);
