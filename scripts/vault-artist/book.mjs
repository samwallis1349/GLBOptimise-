// Book Vault media into the site's banner network, the same way Showrunner does:
// read the slots, upload the file, then save the banner card.
//
//   node scripts/vault-artist/book.mjs slots
//   node scripts/vault-artist/book.mjs --slot ad-vault --file public/vault/fx/blue-embers/blue-embers.webm \
//        --title "Sci-Fi Drone Port" --text "Hangars, cargo ships and an island base." --link /vault --go
//
// Without --go it only prints what it would send (a dry run).
// Key: ASSETBENCH_BANNER_KEY (the worker's BANNER_SECRET / API_ADMIN_KEY), from the env or .dev.vars.
// Site: ASSETBENCH_URL (default https://www.assetbench.co.uk).
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { ROOT, args } from './lib/browser.mjs';

const a = args();
const BASE = (process.env.ASSETBENCH_URL || 'https://www.assetbench.co.uk').replace(/\/$/, '');
const VAULT_SLOTS = ['ad-vault', 'ad-vault-2'];
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm' };

async function key() {
  if (process.env.ASSETBENCH_BANNER_KEY) return process.env.ASSETBENCH_BANNER_KEY;
  const vars = resolve(ROOT, '.dev.vars');
  if (existsSync(vars)) {
    const m = (await readFile(vars, 'utf8')).match(/^(?:BANNER_SECRET|API_ADMIN_KEY)\s*=\s*"?([^"\r\n]+)/m);
    if (m) return m[1];
  }
  return '';
}

if (a._[0] === 'slots') {
  const r = await fetch(`${BASE}/api/banner/slots`).then((x) => x.json());
  const all = [...(r.home || []), ...(r.tools || [])];
  for (const s of all.filter((s) => s.page === '/vault' || a.all)) console.log(`${s.filled ? '■' : '□'} ${s.name.padEnd(16)} ${s.where}`);
  process.exit(0);
}

const slot = a.slot;
if (!slot) { console.error('Pass --slot (ad-vault or ad-vault-2), or run "slots" to list them.'); process.exit(1); }
if (!VAULT_SLOTS.includes(slot) && !a.any) { console.error(`'${slot}' isn't a Vault slot. Add --any to book it anyway.`); process.exit(1); }

const banner = {
  name: slot,
  active: false, // never steal the site-wide active banner
  title: a.title || '',
  text: a.text || '',
  badge: a.badge || 'The Vault',
  style: a.style || 'royal-gold',
  linkUrl: a.link || '/vault',
  linkText: a['link-text'] || 'Open the Vault →',
};

let upload = null;
if (a.file) {
  const file = resolve(ROOT, a.file);
  const type = TYPES[extname(file).toLowerCase()];
  if (!type) { console.error(`Unsupported file type ${extname(file)} (PNG, JPEG, WebP, GIF, MP4 or WebM)`); process.exit(1); }
  const bytes = await readFile(file);
  if (bytes.length > 24 * 1024 * 1024) { console.error('File is over 24 MB; the banner store will refuse it.'); process.exit(1); }
  upload = { file, type, bytes };
  banner.mediaType = type.startsWith('video') ? 'video' : 'image';
}

if (!a.go) {
  console.log('Dry run. Would send:');
  if (upload) console.log(`  POST ${BASE}/api/banner/media?name=${slot}  (${upload.type}, ${(upload.bytes.length / 1024).toFixed(0)} KB)`);
  console.log(`  POST ${BASE}/api/banner`, JSON.stringify(banner, null, 2));
  console.log('Add --go to book it.');
  process.exit(0);
}

const k = await key();
if (!k) { console.error('No key. Set ASSETBENCH_BANNER_KEY or BANNER_SECRET in .dev.vars.'); process.exit(1); }
const auth = { Authorization: `Bearer ${k}` };

if (upload) {
  const r = await fetch(`${BASE}/api/banner/media?name=${encodeURIComponent(slot)}`, { method: 'POST', headers: { ...auth, 'Content-Type': upload.type }, body: upload.bytes });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('Upload failed:', r.status, j); process.exit(1); }
  banner.mediaUrl = j.mediaUrl;
  console.log('Uploaded', j.mediaUrl);
}
const r = await fetch(`${BASE}/api/banner`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(banner) });
const j = await r.json().catch(() => ({}));
if (!r.ok) { console.error('Booking failed:', r.status, j); process.exit(1); }
console.log(j.message || 'Booked.');
