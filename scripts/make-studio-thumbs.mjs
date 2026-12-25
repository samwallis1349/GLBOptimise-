// Studio service thumbnails (16 Dec 2026, user: "make a different style image thumbnail for services 'made to order
// by the asset bench...' so they stand out more"). The made-to-order services used the very same pictures as the
// tools, so in the shop they looked like tools. This builds each one a distinct "work order" card from that art:
// warm amber blueprint board, the art pinned on as a photo, a MADE TO ORDER ribbon and the real turnaround stamp.
// Only true facts go on it: the service's name, "Made to order" and its eta. No prices (they change), no claims.
//   node scripts/make-studio-thumbs.mjs   ->  public/thumbnails/studio/<product id>.webp (1024 x 1024)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SHOP_PRODUCTS } from '../src/shared/config/shopProducts.js';

const S = 1024;
const OUT = path.resolve('public/thumbnails/studio');
fs.mkdirSync(OUT, { recursive: true });
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = "'Arial Black', 'Segoe UI Black', 'Segoe UI', Arial, sans-serif";

function board() {
  const grid = [];
  for (let i = 0; i <= S; i += 64) {
    const w = i % 256 === 0 ? 2 : 1;
    grid.push(`<line x1="${i}" y1="0" x2="${i}" y2="${S}" stroke-width="${w}"/><line x1="0" y1="${i}" x2="${S}" y2="${i}" stroke-width="${w}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ffc24d"/><stop offset="0.55" stop-color="#f08a1c"/><stop offset="1" stop-color="#b8460d"/>
      </linearGradient>
      <radialGradient id="glow" cx="0.5" cy="0.55" r="0.6">
        <stop offset="0" stop-color="#fff3d6" stop-opacity="0.45"/><stop offset="1" stop-color="#fff3d6" stop-opacity="0"/>
      </radialGradient>
      <pattern id="hz" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="14" height="28" fill="#141417"/>
      </pattern>
    </defs>
    <rect width="${S}" height="${S}" fill="url(#bg)"/>
    <g stroke="#fff4dc" stroke-opacity="0.22">${grid.join('')}</g>
    <rect width="${S}" height="${S}" fill="url(#glow)"/>
    <rect x="0" y="${S - 26}" width="${S}" height="26" fill="url(#hz)" opacity="0.9"/>
  </svg>`;
}

function overlay(name, eta) {
  const n = Math.min(60, Math.floor((S - 300 - 60) / (name.length * 0.64))); // shrink long names to fit the plate
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <!-- top ribbon -->
    <rect x="0" y="0" width="${S}" height="132" fill="#141417"/>
    <rect x="0" y="132" width="${S}" height="8" fill="#ffc24d"/>
    <text x="48" y="78" font-family="${FONT}" font-weight="900" font-size="58" fill="#ffc24d" letter-spacing="3">MADE TO ORDER</text>
    <text x="50" y="114" font-family="${FONT}" font-weight="700" font-size="24" fill="#fff4dc" letter-spacing="6">BY THE ASSET BENCH STUDIO</text>
    <!-- service name plate -->
    <g transform="translate(40 ${S - 150})">
      <rect width="${S - 300}" height="92" rx="14" fill="#141417" opacity="0.92"/>
      <text x="28" y="62" font-family="${FONT}" font-weight="900" font-size="${n}" fill="#fff4dc">${esc(name)}</text>
    </g>
    <!-- turnaround stamp -->
    <g transform="translate(${S - 150} ${S - 170}) rotate(-12)">
      <circle r="104" fill="#141417"/>
      <circle r="92" fill="none" stroke="#ffc24d" stroke-width="4" stroke-dasharray="10 7"/>
      <text y="-22" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="20" fill="#fff4dc" letter-spacing="3">DELIVERED IN</text>
      <text y="26" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="44" fill="#ffc24d">${esc(eta.replace(/\s*hr$/i, ''))}</text>
      <text y="60" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="22" fill="#fff4dc" letter-spacing="4">HOURS</text>
    </g>
  </svg>`;
}

async function photo(src) {
  // the service's own art as a pinned photo: cream border, rounded, tape on two corners, tilted, with a shadow
  const A = 640, B = 16;
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${A}" height="${A}"><rect width="${A}" height="${A}" rx="18" fill="#fff"/></svg>`);
  const art = await sharp(src).resize(A, A, { fit: 'cover' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  const W = A + B * 2;
  const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}"><rect width="${W}" height="${W}" rx="26" fill="#fff4dc"/></svg>`);
  const tape = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">
    <rect x="-30" y="22" width="150" height="40" fill="#fff8e6" opacity="0.8" transform="rotate(-35 45 42)"/>
    <rect x="${W - 120}" y="22" width="150" height="40" fill="#fff8e6" opacity="0.8" transform="rotate(35 ${W - 45} 42)"/></svg>`);
  const card = await sharp(frame).composite([{ input: art, left: B, top: B }, { input: tape }]).png().toBuffer();
  const tilted = await sharp(card).rotate(-4, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const meta = await sharp(tilted).metadata();
  const shadow = await sharp(tilted).ensureAlpha().extractChannel('alpha').toColourspace('b-w')
    .linear(0.45, 0).blur(18).toBuffer()
    .then((a) => sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: '#3a1604' } }).joinChannel(a).png().toBuffer());
  return { tilted, shadow, w: meta.width, h: meta.height };
}

const only = process.argv[2];
for (const p of SHOP_PRODUCTS) {
  if (only && p.id !== only) continue;
  const src = path.resolve('public' + p.image);
  if (!fs.existsSync(src)) { console.warn('skip (no art):', p.id); continue; }
  const { tilted, shadow, w, h } = await photo(src);
  const left = Math.round((S - w) / 2) - 40, top = 168 + Math.round((700 - h) / 2) + 6;
  await sharp(Buffer.from(board()))
    .composite([
      { input: shadow, left: left + 14, top: top + 22 },
      { input: tilted, left, top },
      { input: Buffer.from(overlay(p.name, p.eta || '1–24 hr')) },
    ])
    .webp({ quality: 84 })
    .toFile(path.join(OUT, `${p.id}.webp`));
  console.log('made', p.id);
}
