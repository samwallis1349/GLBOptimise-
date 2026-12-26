/**
 * Asset Bench Indie Game Hosting Pipeline — Cloudflare Worker Backend
 *
 * Native Cloudflare adaptation of the £5 Indie Game Hosting MVP:
 * - Storage: Cloudflare KV (env.TRIALS under `games:*`) + R2 (env.PACKS under `games-media/*`)
 * - Payments: £5.00 GBP one-off Stripe Checkout (reuses env.STRIPE_SECRET_KEY + /api/stripe/webhook)
 * - Auth: Passwordless 30-min single-use SHA-256 magic links via Resend -> 2h HttpOnly HMAC cookie
 * - Admin: Bearer token auth via env.API_ADMIN_KEY / env.ADMIN_KEY
 * - Security: AES-256-GCM encrypted external build URLs (never leaked in any JSON/HTML),
 *   SSRF/shortener URL guard, salted IP-hashed hourly download rate limits (20/h), safe 302 /dl/ gateway
 */

const SITE_ORIGIN = 'https://www.assetbench.co.uk';
const STRIPE_API = 'https://api.stripe.com/v1';
import { withSeller } from '../src/shared/config/seller.js';

const RESEND_API = 'https://api.resend.com/emails';
const STORE_KEY = 'games:store:v1';
const SESSION_COOKIE = '__ab_games_dev';
const SESSION_TTL_S = 2 * 60 * 60; // 2 hours
const MAGIC_TTL_S = 30 * 60; // 30 minutes
const DL_LIMIT_PER_HOUR = 20;
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const ALLOWED_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export const GAME_PLATFORMS = ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID', 'WEB'];
export const GAME_GENRES = [
  'Action', 'Adventure', 'Tactics', 'Puzzle', 'RPG', 'Roguelike',
  'Platformer', 'Simulation', 'Horror', 'Strategy', 'Visual Novel',
];
export const GAME_AGE_RATINGS = ['Everyone', 'PEGI 7', 'PEGI 12', 'PEGI 16', 'PEGI 18'];
export const GAME_RELEASE_STATUSES = ['PROTOTYPE', 'EARLY_ACCESS', 'RELEASED'];
const REPORT_REASONS = new Set(['MALWARE', 'BROKEN_LINK', 'COPYRIGHT_DMCA', 'INAPPROPRIATE', 'IMPERSONATION', 'OTHER']);
const SHORTENER_HOSTS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
  'cutt.ly', 'rb.gy', 'shorturl.at', 'tiny.cc', 'rebrand.ly', 'adf.ly',
]);

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function slugify(raw, maxLen = 60) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen) || 'item';
}

function hex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(str) {
  const clean = String(str || '').replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return hex(buf);
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(message)));
  return hex(sig);
}

async function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(a)),
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(b)),
  ]);
  const ba = new Uint8Array(da);
  const bb = new Uint8Array(db);
  let diff = a.length ^ b.length;
  for (let i = 0; i < ba.length; i += 1) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

async function deriveAesKey(env) {
  const secret = env.BUILD_URL_ENCRYPTION_KEY || env.STRIPE_SECRET_KEY || env.API_ADMIN_KEY || 'assetbench-games-dev-aes-key-v1';
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ab-games-url:${secret}`));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptBuildUrl(env, plainUrl) {
  const key = await deriveAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(String(plainUrl)),
  );
  return `v1:${hex(iv)}:${hex(ct)}`;
}

export async function decryptBuildUrl(env, token) {
  const parts = String(token || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('Invalid encrypted build URL');
  const key = await deriveAesKey(env);
  const iv = fromHex(parts[1]);
  const ct = fromHex(parts[2]);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return new TextDecoder().decode(pt);
}

/** Validate external build URLs: HTTPS only, no private/localhost SSRF, no URL shorteners. */
export function validateExternalBuildUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || '').trim());
  } catch {
    return { ok: false, error: 'Enter a valid HTTPS external download URL.' };
  }
  if (u.protocol !== 'https:') {
    return { ok: false, error: 'Build links must use HTTPS.' };
  }
  if (u.username || u.password) {
    return { ok: false, error: 'Credentials inside download URLs are not allowed.' };
  }
  const host = u.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    host.includes(':')
  ) {
    return { ok: false, error: 'Private or loopback hosts are not allowed.' };
  }
  if (SHORTENER_HOSTS.has(host)) {
    return { ok: false, error: `URL shortener "${host}" is blocked. Link directly to your release host (GitHub Releases, itch.io, Cloudflare R2, S3, etc.).` };
  }
  return { ok: true, url: u.href, host };
}

function parseCookies(header) {
  const map = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

function sessionSecret(env) {
  return env.SESSION_SECRET || env.STRIPE_WEBHOOK_SECRET || env.API_ADMIN_KEY || 'assetbench-games-session-dev';
}

async function signDevSession(env, submitterId) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_S;
  const payload = `${submitterId}.${exp}`;
  const sig = await hmacHex(sessionSecret(env), payload);
  return `${payload}.${sig}`;
}

async function verifyDevSession(request, env) {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [submitterId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!submitterId || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const expected = await hmacHex(sessionSecret(env), `${submitterId}.${expStr}`);
  if (!(await timingSafeEqual(sig, expected))) return null;
  return submitterId;
}

function sessionCookieHeader(token, maxAge = SESSION_TTL_S) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAge}`;
}

async function isAdminAuthorized(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const headerKey = bearer || (request.headers.get('x-admin-key') || request.headers.get('x-api-key') || '').trim();
  if (!headerKey) return false;
  const candidates = [env.API_ADMIN_KEY, env.ADMIN_KEY, env.STATS_KEY, env.BANNER_SECRET].filter(Boolean);
  for (const c of candidates) {
    if (await timingSafeEqual(headerKey, c)) return true;
  }
  return false;
}

async function sendEmail(env, { to, subject, text, html }) {
  if (!env.RESEND_API_KEY || !to) return false;
  try {
    const res = await (env.fetch ?? fetch)(RESEND_API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.MAIL_FROM || 'Asset Bench <keys@assetbench.co.uk>',
        to: [to],
        subject,
        ...withSeller({ text: text || '', html }),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function createSeedStore(env) {
  const now = new Date();
  const daysAgo = (d) => new Date(now.getTime() - d * 86400e3).toISOString();
  const nowIso = now.toISOString();

  const [
    minRel, spdRel, esRel, stkRel, thrRel, wesRel,
    zeroAdRel, velRel, xonRel, ottdRel, uncivRel, luantiRel,
  ] = await Promise.all([
    encryptBuildUrl(env, 'https://github.com/Anuken/Mindustry/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/00-Evan/shattered-pixel-dungeon/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/endless-sky/endless-sky/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/supertuxkart/stk-code/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/Revolutionary-Games/Thrive/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/wesnoth/wesnoth/releases/latest'),
    encryptBuildUrl(env, 'https://play0ad.com/download/'),
    encryptBuildUrl(env, 'https://veloren.net/download'),
    encryptBuildUrl(env, 'https://xonotic.org/download/'),
    encryptBuildUrl(env, 'https://github.com/OpenTTD/OpenTTD/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/yairm210/Unciv/releases/latest'),
    encryptBuildUrl(env, 'https://github.com/luanti-org/luanti/releases/latest'),
  ]);

  return {
    version: 3,
    studios: [
      { id: 'sub_anuken', email: 'open-source@anuken.assetbench.invalid', studioName: 'Anuken', studioSlug: 'anuken', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(45) },
      { id: 'sub_shattered_pixel', email: 'open-source@shatteredpixel.assetbench.invalid', studioName: 'Shattered Pixel', studioSlug: 'shattered-pixel', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(40) },
      { id: 'sub_endless_sky', email: 'open-source@endlesssky.assetbench.invalid', studioName: 'Endless Sky Team', studioSlug: 'endless-sky-team', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(36) },
      { id: 'sub_supertuxkart', email: 'open-source@supertuxkart.assetbench.invalid', studioName: 'SuperTuxKart Team', studioSlug: 'supertuxkart-team', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(32) },
      { id: 'sub_revolutionary_games', email: 'open-source@thrive.assetbench.invalid', studioName: 'Revolutionary Games', studioSlug: 'revolutionary-games', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(28) },
      { id: 'sub_wesnoth_project', email: 'open-source@wesnoth.assetbench.invalid', studioName: 'The Wesnoth Project', studioSlug: 'wesnoth-project', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(24) },
      { id: 'sub_wildfire_games', email: 'open-source@wildfiregames.assetbench.invalid', studioName: 'Wildfire Games', studioSlug: 'wildfire-games', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(20) },
      { id: 'sub_veloren', email: 'open-source@veloren.assetbench.invalid', studioName: 'Veloren Project', studioSlug: 'veloren-project', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(16) },
      { id: 'sub_xonotic', email: 'open-source@xonotic.assetbench.invalid', studioName: 'Team Xonotic', studioSlug: 'team-xonotic', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(12) },
      { id: 'sub_openttd', email: 'open-source@openttd.assetbench.invalid', studioName: 'OpenTTD Team', studioSlug: 'openttd-team', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(9) },
      { id: 'sub_unciv', email: 'open-source@unciv.assetbench.invalid', studioName: 'Yair Morgenstern & Contributors', studioSlug: 'unciv-contributors', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(6) },
      { id: 'sub_luanti', email: 'open-source@luanti.assetbench.invalid', studioName: 'Luanti Project', studioSlug: 'luanti-project', trustLevel: 'TRUSTED', strikes: 0, banned: false, createdAt: daysAgo(3) },
    ],
    games: [
      {
        id: 'game_0ad',
        submitterId: 'sub_wildfire_games',
        slug: '0-ad',
        title: '0 A.D. — Empires Ascendant',
        pitch: 'Full 3D historical real-time strategy across antiquity. Command Romans, Athenians, Carthaginians, Spartans, and 13 civilisations.',
        description:
          '## Build empires and clash across the ancient world\n\n**0 A.D.** is a flagship open-source 3D historical RTS built by Wildfire Games with stunning Mediterranean architecture, citizen-soldiers, naval warfare, and ranked multiplayer.\n\n- 100% free & open-source (**GPL-2.0+** engine, **CC-BY-SA 3.0** art & audio)\n- 13 distinct ancient civilisations with unique units, wonders, and technologies\n- Skirmish vs AI, LAN/online multiplayer, scenario editor, and mod browser',
        genre: 'Strategy',
        tags: ['RTS', 'Historical', '3D', 'Multiplayer', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'Pyrogenesis 3D',
        ageRating: 'PEGI 12',
        version: '0.27',
        sizeBytes: 1580000000,
        sysReqs: '64-bit Windows, macOS, or Linux, 4 GB RAM, OpenGL 2.1+ GPU, 3 GB disk space.',
        releaseStatus: 'EARLY_ACCESS',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-2.0+ · CC-BY-SA',
        sourceUrl: 'https://gitea.wildfiregames.com/0ad/0ad',
        featured: true,
        reviewNotes: [],
        downloadsTotal: 540,
        coverUrl: '/games/seed/0-ad-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(20),
        createdAt: daysAgo(20),
        updatedAt: nowIso,
      },
      {
        id: 'game_veloren',
        submitterId: 'sub_veloren',
        slug: 'veloren',
        title: 'Veloren',
        pitch: 'Open-world multiplayer voxel action-RPG built in Rust. Hang-glide across endless procedural continents, raid dungeons, and craft gear.',
        description:
          '## Explore a living voxel world with friends\n\n**Veloren** is a community-built multiplayer voxel RPG written in Rust, inspired by Cube World, Breath of the Wild, and Dwarf Fortress.\n\n- Licensed under **GPL-3.0** — free official Airshipper launcher on veloren.net\n- Gliders, airships, procedural towns, boss dungeons, skill trees, and weapon crafting\n- Play solo locally or join public multiplayer servers with zero pay-to-win',
        genre: 'RPG',
        tags: ['Voxel', 'Open World', 'Multiplayer', 'Rust', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'Custom (Rust / wgpu)',
        ageRating: 'PEGI 7',
        version: '0.17',
        sizeBytes: 620000000,
        sysReqs: '64-bit Windows, macOS, or Linux, 4 GB RAM, Vulkan / DX12 / Metal GPU.',
        releaseStatus: 'EARLY_ACCESS',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0 · Open Source',
        sourceUrl: 'https://gitlab.com/veloren/veloren',
        featured: true,
        reviewNotes: [],
        downloadsTotal: 492,
        coverUrl: '/games/seed/veloren-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(16),
        createdAt: daysAgo(16),
        updatedAt: nowIso,
      },
      {
        id: 'game_xonotic',
        submitterId: 'sub_xonotic',
        slug: 'xonotic',
        title: 'Xonotic',
        pitch: 'Blazing-fast open-source arena FPS with bunny-hopping, rocket jumps, 16 game modes, and ultra-responsive crisp gunplay.',
        description:
          '## Pure old-school arena shooter speed, modernised\n\n**Xonotic** is a fast-paced, addictive arena first-person shooter built on the DarkPlaces engine with crisp movement physics and zero microtransactions.\n\n- Free & open-source under **GPL-3.0+** — full desktop zip with zero installer bloat\n- 16 modes including Capture the Flag, Instagib, Clan Arena, Race, and Deathmatch\n- Built-in server browser, ranked stats, bots, and full competitive HUD customisation',
        genre: 'Action',
        tags: ['Arena FPS', 'Shooter', 'Multiplayer', 'Fast-Paced', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'DarkPlaces (C)',
        ageRating: 'PEGI 12',
        version: '0.8.6',
        sizeBytes: 1200000000,
        sysReqs: '64-bit Windows, macOS, or Linux, 2 GB RAM, OpenGL 3.2+ GPU, 1.5 GB disk space.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0+ · Open Source',
        sourceUrl: 'https://gitlab.com/xonotic/xonotic',
        featured: true,
        reviewNotes: [],
        downloadsTotal: 468,
        coverUrl: '/games/seed/xonotic-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(12),
        createdAt: daysAgo(12),
        updatedAt: nowIso,
      },
      {
        id: 'game_mindustry',
        submitterId: 'sub_anuken',
        slug: 'mindustry',
        title: 'Mindustry',
        pitch: 'Open-source factory-building tower defense & RTS. Route conveyor supply chains, power laser turrets, and conquer two planets.',
        description:
          '## Automate supply chains and defend your core\n\n**Mindustry** blends deep factory automation with real-time tower defense and planetary conquest across two full campaigns (Serpulo & Erekir).\n\n- 100% free & open-source under **GPL-3.0** — official GitHub releases\n- Intricate conveyor, pipeline, and power logistics with logic processors\n- Solo campaigns, cross-platform co-op, PvP servers, and built-in map editor',
        genre: 'Strategy',
        tags: ['Factory', 'Tower Defense', 'Open Source', 'Co-op', 'Automation'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID'],
        engine: 'Arc / Java',
        ageRating: 'PEGI 7',
        version: '146',
        sizeBytes: 98000000,
        sysReqs: '64-bit Windows, macOS, Linux or Android, 2 GB RAM, OpenGL 2.1+ GPU.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0 · Open Source',
        sourceUrl: 'https://github.com/Anuken/Mindustry',
        featured: true,
        reviewNotes: [],
        downloadsTotal: 412,
        coverUrl: '/games/seed/mindustry-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(28),
        createdAt: daysAgo(28),
        updatedAt: nowIso,
      },
      {
        id: 'game_supertuxkart',
        submitterId: 'sub_supertuxkart',
        slug: 'supertuxkart',
        title: 'SuperTuxKart',
        pitch: 'Fast, colourful 3D arcade kart racer with drift boosts, wild tracks, split-screen multiplayer, and online leagues.',
        description:
          '## Drift, boost, and battle across 20+ wild tracks\n\n**SuperTuxKart** brings classic couch split-screen and online kart racing with a full story mode, soccer mode, battle arenas, and community track add-ons.\n\n- Free & open-source under **GPL-3.0** (assets **CC-BY 4.0**)\n- Up to 4-player local split-screen plus online servers & time trials\n- Full gamepad, keyboard, and Android touch controls',
        genre: 'Action',
        tags: ['Kart Racer', '3D Arcade', 'Split-Screen', 'Open Source', 'Multiplayer'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID'],
        engine: 'Antarctica 3D',
        ageRating: 'Everyone',
        version: '1.4',
        sizeBytes: 640000000,
        sysReqs: '64-bit OS, 2 GB RAM, OpenGL 3.3 / Vulkan GPU, 1 GB free space.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0 · CC-BY-4.0',
        sourceUrl: 'https://github.com/supertuxkart/stk-code',
        featured: true,
        reviewNotes: [],
        downloadsTotal: 358,
        coverUrl: '/games/seed/supertuxkart-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(10),
        createdAt: daysAgo(10),
        updatedAt: nowIso,
      },
      {
        id: 'game_shattered_pixel_dungeon',
        submitterId: 'sub_shattered_pixel',
        slug: 'shattered-pixel-dungeon',
        title: 'Shattered Pixel Dungeon',
        pitch: 'Tactical turn-based pixel roguelike with 6 heroes, procedurally generated depths, alchemy, and razor-sharp item synergies.',
        description:
          '## Every run is a fresh subterranean puzzle\n\n**Shattered Pixel Dungeon** is one of the highest-rated open-source traditional roguelikes — easy to learn in two minutes, endlessly deep to master.\n\n- Licensed under **GPL-3.0** — free official desktop & Android builds on GitHub\n- 6 playable heroes, 12 subclasses, 25+ dungeon floors, and 150+ items\n- Offline, zero ads, zero microtransactions, crisp pixel art',
        genre: 'Roguelike',
        tags: ['Dungeon Crawler', 'Turn-Based', 'Pixel Art', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID'],
        engine: 'LibGDX',
        ageRating: 'PEGI 7',
        version: '3.0.2',
        sizeBytes: 54000000,
        sysReqs: 'Windows, macOS, Linux or Android, 1 GB RAM, 120 MB free space.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0 · Open Source',
        sourceUrl: 'https://github.com/00-Evan/shattered-pixel-dungeon',
        featured: true,
        reviewNotes: [],
        downloadsTotal: 329,
        coverUrl: '/games/seed/shattered-pixel-dungeon-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(21),
        createdAt: daysAgo(21),
        updatedAt: nowIso,
      },
      {
        id: 'game_openttd',
        submitterId: 'sub_openttd',
        slug: 'openttd',
        title: 'OpenTTD',
        pitch: 'The iconic transport empire simulator. Engineer vast railway networks, freight ports, highways, and airports across sprawling maps.',
        description:
          '## Build the ultimate rail, sea, and air logistics empire\n\n**OpenTTD** is the beloved open-source evolution of Transport Tycoon Deluxe — endlessly deep, fast on any PC, and packed with community NewGRF mods.\n\n- Licensed under **GPL-2.0** — official cross-platform builds on GitHub\n- Complex multi-track rail signalling, massive multiplayer maps, and smart AI competitors\n- Built-in in-game content browser for graphics, sound, and scenario packs',
        genre: 'Simulation',
        tags: ['Tycoon', 'Trains', 'Isometric', 'Multiplayer', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'Custom C++',
        ageRating: 'Everyone',
        version: '14.1',
        sizeBytes: 38000000,
        sysReqs: 'Any 64-bit Windows, macOS, or Linux machine, 512 MB RAM, 100 MB storage.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-2.0 · Open Source',
        sourceUrl: 'https://github.com/OpenTTD/OpenTTD',
        featured: false,
        reviewNotes: [],
        downloadsTotal: 384,
        coverUrl: '/games/seed/openttd-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(9),
        createdAt: daysAgo(9),
        updatedAt: nowIso,
      },
      {
        id: 'game_unciv',
        submitterId: 'sub_unciv',
        slug: 'unciv',
        title: 'Unciv',
        pitch: 'Fast, lightweight open-source 4X civilization strategy inspired by Civ V — build wonders, research tech trees, and wage hex wars.',
        description:
          '## Full turn-based 4X empire building on desktop & mobile\n\n**Unciv** recreates classic hex-grid 4X civilization strategy in a super-clean, ultra-fast open-source engine with full mod support.\n\n- Licensed under **MPL-2.0** — free official desktop & Android builds on GitHub\n- Diplomacy, culture, science, domination victories, and asynchronous multiplayer\n- Huge built-in mod library with custom civilisations, maps, and total conversions',
        genre: 'Strategy',
        tags: ['4X', 'Turn-Based', 'Hex Strategy', 'Civilization', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID'],
        engine: 'Kotlin / LibGDX',
        ageRating: 'PEGI 7',
        version: '4.14',
        sizeBytes: 42000000,
        sysReqs: 'Windows, macOS, Linux, or Android, 1 GB RAM, 80 MB storage.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'MPL-2.0 · Open Source',
        sourceUrl: 'https://github.com/yairm210/Unciv',
        featured: false,
        reviewNotes: [],
        downloadsTotal: 318,
        coverUrl: '/games/seed/unciv-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(6),
        createdAt: daysAgo(6),
        updatedAt: nowIso,
      },
      {
        id: 'game_luanti',
        submitterId: 'sub_luanti',
        slug: 'luanti',
        title: 'Luanti (formerly Minetest)',
        pitch: 'Open-source voxel sandbox platform with infinite worlds, Lua modding, survival adventures, and hundreds of free community games.',
        description:
          '## Infinite voxel worlds with one-click community games & mods\n\n**Luanti** (formerly Minetest) is a blazing-fast C++ voxel sandbox engine featuring built-in ContentDB access to full survival, skyblock, RPG, and creative games.\n\n- Licensed under **LGPL-2.1+** (assets **CC-BY-SA**) — zero accounts or paywalls\n- 62,000 × 62,000 × 62,000 block worlds with deep caverns and custom biomes\n- Runs smoothly even on older laptops, Linux, macOS, Windows, and Android',
        genre: 'Adventure',
        tags: ['Voxel', 'Sandbox', 'Modding', 'Multiplayer', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID'],
        engine: 'Luanti / IrrlichtMt',
        ageRating: 'Everyone',
        version: '5.10',
        sizeBytes: 68000000,
        sysReqs: '64-bit Windows, macOS, Linux or Android, 2 GB RAM, OpenGL 2.0+ GPU.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'LGPL-2.1 · CC-BY-SA',
        sourceUrl: 'https://github.com/luanti-org/luanti',
        featured: false,
        reviewNotes: [],
        downloadsTotal: 342,
        coverUrl: '/games/seed/luanti-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(3),
        createdAt: daysAgo(3),
        updatedAt: nowIso,
      },
      {
        id: 'game_battle_for_wesnoth',
        submitterId: 'sub_wesnoth_project',
        slug: 'battle-for-wesnoth',
        title: 'The Battle for Wesnoth',
        pitch: 'Legendary hex-grid fantasy tactics with 17 handcrafted campaigns, day/night terrain strategy, and veteran unit progression.',
        description:
          '## Classic turn-based hex tactics with huge replayability\n\n**The Battle for Wesnoth** lets you raise armies of humans, elves, dwarves, drakes, and undead across richly written campaigns and competitive multiplayer maps.\n\n- Open-source under **GPL-2.0+** — completely free with zero DLC paywalls\n- Terrain defense, time-of-day alignment bonuses, and persistent veteran recall\n- Built-in add-on browser with hundreds of community campaigns and eras',
        genre: 'Tactics',
        tags: ['Hex Strategy', 'Fantasy', 'Turn-Based', 'Campaigns', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'C++ / SDL2',
        ageRating: 'PEGI 12',
        version: '1.18.3',
        sizeBytes: 485000000,
        sysReqs: '64-bit Windows, macOS, or Linux, 2 GB RAM, 800 MB disk space.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-2.0+ · Open Source',
        sourceUrl: 'https://github.com/wesnoth/wesnoth',
        featured: false,
        reviewNotes: [],
        downloadsTotal: 295,
        coverUrl: '/games/seed/battle-for-wesnoth-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(24),
        createdAt: daysAgo(24),
        updatedAt: nowIso,
      },
      {
        id: 'game_endless_sky',
        submitterId: 'sub_endless_sky',
        slug: 'endless-sky',
        title: 'Endless Sky',
        pitch: '2D sandbox space trading, fleet combat, and galactic storytelling across hundreds of star systems and alien factions.',
        description:
          '## Start with a humble shuttle, command a starfleet\n\n**Endless Sky** lets you trade freight, escort convoys, hunt pirates, or uncover deep branching storylines across the Milky Way.\n\n- **GPL-3.0** code + **CC-BY-SA / Public Domain** artwork & writing\n- Buy, outfit, and capture hundreds of ships with modular weapon & reactor slots\n- Lightweight native C++ engine with rich community plug-in support',
        genre: 'Adventure',
        tags: ['Space Sim', 'Sandbox', 'Trading', 'Open Source', 'Sci-Fi'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'C++ / SDL2',
        ageRating: 'PEGI 12',
        version: '0.10.10',
        sizeBytes: 145000000,
        sysReqs: '64-bit Windows, macOS, or Linux, 2 GB RAM, OpenGL 3.0 GPU.',
        releaseStatus: 'RELEASED',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0 · CC-BY-SA',
        sourceUrl: 'https://github.com/endless-sky/endless-sky',
        featured: false,
        reviewNotes: [],
        downloadsTotal: 274,
        coverUrl: '/games/seed/endless-sky-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(14),
        createdAt: daysAgo(14),
        updatedAt: nowIso,
      },
      {
        id: 'game_thrive',
        submitterId: 'sub_revolutionary_games',
        slug: 'thrive',
        title: 'Thrive',
        pitch: 'Scientifically grounded open-source evolution simulator built in Godot 4 — evolve from a single microbe to complex life.',
        description:
          '## Design your own organism from the first cell up\n\n**Thrive** puts you in an alien primordial ocean where you gather compounds, mutate organelles, adapt to shifting biomes, and evolve multicellular life.\n\n- Built with **Godot 4** and licensed under **GPL-3.0** + Creative Commons assets\n- Deep cellular editor with realistic ATP metabolism, membranes, and toxins\n- Active community roadmap spanning Microbe, Multicellular, Aware, and Society stages',
        genre: 'Simulation',
        tags: ['Evolution', 'Godot 4', 'Science', 'Sandbox', 'Open Source'],
        platforms: ['WINDOWS', 'MACOS', 'LINUX'],
        engine: 'Godot 4',
        ageRating: 'Everyone',
        version: '0.7.2',
        sizeBytes: 310000000,
        sysReqs: '64-bit Windows, macOS, or Linux, 4 GB RAM, Vulkan / OpenGL 3.3 GPU.',
        releaseStatus: 'EARLY_ACCESS',
        status: 'LIVE',
        paymentStatus: 'PAID',
        license: 'GPL-3.0 · Open Source',
        sourceUrl: 'https://github.com/Revolutionary-Games/Thrive',
        featured: false,
        reviewNotes: [],
        downloadsTotal: 216,
        coverUrl: '/games/seed/thrive-cover.webp',
        screenshots: [],
        publishedAt: daysAgo(8),
        createdAt: daysAgo(8),
        updatedAt: nowIso,
      },
    ],
    buildLinks: [
      { id: 'bl_0ad_win', gameId: 'game_0ad', platform: 'WINDOWS', urlEncrypted: zeroAdRel, host: 'play0ad.com', sha256: null, sizeBytes: 1580000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 295, lastCheckedAt: nowIso },
      { id: 'bl_0ad_mac', gameId: 'game_0ad', platform: 'MACOS', urlEncrypted: zeroAdRel, host: 'play0ad.com', sha256: null, sizeBytes: 1620000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 112, lastCheckedAt: nowIso },
      { id: 'bl_0ad_lin', gameId: 'game_0ad', platform: 'LINUX', urlEncrypted: zeroAdRel, host: 'play0ad.com', sha256: null, sizeBytes: 1540000000, contentType: 'application/x-xz', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 133, lastCheckedAt: nowIso },
      { id: 'bl_vel_win', gameId: 'game_veloren', platform: 'WINDOWS', urlEncrypted: velRel, host: 'veloren.net', sha256: null, sizeBytes: 620000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 268, lastCheckedAt: nowIso },
      { id: 'bl_vel_mac', gameId: 'game_veloren', platform: 'MACOS', urlEncrypted: velRel, host: 'veloren.net', sha256: null, sizeBytes: 635000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 94, lastCheckedAt: nowIso },
      { id: 'bl_vel_lin', gameId: 'game_veloren', platform: 'LINUX', urlEncrypted: velRel, host: 'veloren.net', sha256: null, sizeBytes: 605000000, contentType: 'application/gzip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 130, lastCheckedAt: nowIso },
      { id: 'bl_xon_win', gameId: 'game_xonotic', platform: 'WINDOWS', urlEncrypted: xonRel, host: 'xonotic.org', sha256: null, sizeBytes: 1200000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 244, lastCheckedAt: nowIso },
      { id: 'bl_xon_mac', gameId: 'game_xonotic', platform: 'MACOS', urlEncrypted: xonRel, host: 'xonotic.org', sha256: null, sizeBytes: 1200000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 86, lastCheckedAt: nowIso },
      { id: 'bl_xon_lin', gameId: 'game_xonotic', platform: 'LINUX', urlEncrypted: xonRel, host: 'xonotic.org', sha256: null, sizeBytes: 1200000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 138, lastCheckedAt: nowIso },
      { id: 'bl_min_win', gameId: 'game_mindustry', platform: 'WINDOWS', urlEncrypted: minRel, host: 'github.com', sha256: null, sizeBytes: 98000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 196, lastCheckedAt: nowIso },
      { id: 'bl_min_mac', gameId: 'game_mindustry', platform: 'MACOS', urlEncrypted: minRel, host: 'github.com', sha256: null, sizeBytes: 98000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 68, lastCheckedAt: nowIso },
      { id: 'bl_min_lin', gameId: 'game_mindustry', platform: 'LINUX', urlEncrypted: minRel, host: 'github.com', sha256: null, sizeBytes: 96000000, contentType: 'application/gzip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 92, lastCheckedAt: nowIso },
      { id: 'bl_min_and', gameId: 'game_mindustry', platform: 'ANDROID', urlEncrypted: minRel, host: 'github.com', sha256: null, sizeBytes: 76000000, contentType: 'application/vnd.android.package-archive', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 56, lastCheckedAt: nowIso },
      { id: 'bl_spd_win', gameId: 'game_shattered_pixel_dungeon', platform: 'WINDOWS', urlEncrypted: spdRel, host: 'github.com', sha256: null, sizeBytes: 54000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 142, lastCheckedAt: nowIso },
      { id: 'bl_spd_mac', gameId: 'game_shattered_pixel_dungeon', platform: 'MACOS', urlEncrypted: spdRel, host: 'github.com', sha256: null, sizeBytes: 56000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 49, lastCheckedAt: nowIso },
      { id: 'bl_spd_lin', gameId: 'game_shattered_pixel_dungeon', platform: 'LINUX', urlEncrypted: spdRel, host: 'github.com', sha256: null, sizeBytes: 52000000, contentType: 'application/gzip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 61, lastCheckedAt: nowIso },
      { id: 'bl_spd_and', gameId: 'game_shattered_pixel_dungeon', platform: 'ANDROID', urlEncrypted: spdRel, host: 'github.com', sha256: null, sizeBytes: 34000000, contentType: 'application/vnd.android.package-archive', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 77, lastCheckedAt: nowIso },
      { id: 'bl_es_win', gameId: 'game_endless_sky', platform: 'WINDOWS', urlEncrypted: esRel, host: 'github.com', sha256: null, sizeBytes: 145000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 148, lastCheckedAt: nowIso },
      { id: 'bl_es_mac', gameId: 'game_endless_sky', platform: 'MACOS', urlEncrypted: esRel, host: 'github.com', sha256: null, sizeBytes: 152000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 54, lastCheckedAt: nowIso },
      { id: 'bl_es_lin', gameId: 'game_endless_sky', platform: 'LINUX', urlEncrypted: esRel, host: 'github.com', sha256: null, sizeBytes: 140000000, contentType: 'application/gzip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 72, lastCheckedAt: nowIso },
      { id: 'bl_stk_win', gameId: 'game_supertuxkart', platform: 'WINDOWS', urlEncrypted: stkRel, host: 'github.com', sha256: null, sizeBytes: 640000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 164, lastCheckedAt: nowIso },
      { id: 'bl_stk_mac', gameId: 'game_supertuxkart', platform: 'MACOS', urlEncrypted: stkRel, host: 'github.com', sha256: null, sizeBytes: 650000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 58, lastCheckedAt: nowIso },
      { id: 'bl_stk_lin', gameId: 'game_supertuxkart', platform: 'LINUX', urlEncrypted: stkRel, host: 'github.com', sha256: null, sizeBytes: 620000000, contentType: 'application/x-xz', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 86, lastCheckedAt: nowIso },
      { id: 'bl_stk_and', gameId: 'game_supertuxkart', platform: 'ANDROID', urlEncrypted: stkRel, host: 'github.com', sha256: null, sizeBytes: 580000000, contentType: 'application/vnd.android.package-archive', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 50, lastCheckedAt: nowIso },
      { id: 'bl_thr_win', gameId: 'game_thrive', platform: 'WINDOWS', urlEncrypted: thrRel, host: 'github.com', sha256: null, sizeBytes: 310000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 121, lastCheckedAt: nowIso },
      { id: 'bl_thr_mac', gameId: 'game_thrive', platform: 'MACOS', urlEncrypted: thrRel, host: 'github.com', sha256: null, sizeBytes: 318000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 38, lastCheckedAt: nowIso },
      { id: 'bl_thr_lin', gameId: 'game_thrive', platform: 'LINUX', urlEncrypted: thrRel, host: 'github.com', sha256: null, sizeBytes: 298000000, contentType: 'application/gzip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 57, lastCheckedAt: nowIso },
      { id: 'bl_wes_win', gameId: 'game_battle_for_wesnoth', platform: 'WINDOWS', urlEncrypted: wesRel, host: 'github.com', sha256: null, sizeBytes: 485000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 152, lastCheckedAt: nowIso },
      { id: 'bl_wes_mac', gameId: 'game_battle_for_wesnoth', platform: 'MACOS', urlEncrypted: wesRel, host: 'github.com', sha256: null, sizeBytes: 496000000, contentType: 'application/octet-stream', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 63, lastCheckedAt: nowIso },
      { id: 'bl_wes_lin', gameId: 'game_battle_for_wesnoth', platform: 'LINUX', urlEncrypted: wesRel, host: 'github.com', sha256: null, sizeBytes: 470000000, contentType: 'application/x-xz', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 80, lastCheckedAt: nowIso },
      { id: 'bl_ottd_win', gameId: 'game_openttd', platform: 'WINDOWS', urlEncrypted: ottdRel, host: 'github.com', sha256: null, sizeBytes: 38000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 212, lastCheckedAt: nowIso },
      { id: 'bl_ottd_mac', gameId: 'game_openttd', platform: 'MACOS', urlEncrypted: ottdRel, host: 'github.com', sha256: null, sizeBytes: 41000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 78, lastCheckedAt: nowIso },
      { id: 'bl_ottd_lin', gameId: 'game_openttd', platform: 'LINUX', urlEncrypted: ottdRel, host: 'github.com', sha256: null, sizeBytes: 36000000, contentType: 'application/x-xz', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 94, lastCheckedAt: nowIso },
      { id: 'bl_unciv_win', gameId: 'game_unciv', platform: 'WINDOWS', urlEncrypted: uncivRel, host: 'github.com', sha256: null, sizeBytes: 42000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 154, lastCheckedAt: nowIso },
      { id: 'bl_unciv_mac', gameId: 'game_unciv', platform: 'MACOS', urlEncrypted: uncivRel, host: 'github.com', sha256: null, sizeBytes: 44000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 42, lastCheckedAt: nowIso },
      { id: 'bl_unciv_lin', gameId: 'game_unciv', platform: 'LINUX', urlEncrypted: uncivRel, host: 'github.com', sha256: null, sizeBytes: 40000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 48, lastCheckedAt: nowIso },
      { id: 'bl_unciv_and', gameId: 'game_unciv', platform: 'ANDROID', urlEncrypted: uncivRel, host: 'github.com', sha256: null, sizeBytes: 29000000, contentType: 'application/vnd.android.package-archive', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 74, lastCheckedAt: nowIso },
      { id: 'bl_lua_win', gameId: 'game_luanti', platform: 'WINDOWS', urlEncrypted: luantiRel, host: 'github.com', sha256: null, sizeBytes: 68000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 162, lastCheckedAt: nowIso },
      { id: 'bl_lua_mac', gameId: 'game_luanti', platform: 'MACOS', urlEncrypted: luantiRel, host: 'github.com', sha256: null, sizeBytes: 72000000, contentType: 'application/zip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 52, lastCheckedAt: nowIso },
      { id: 'bl_lua_lin', gameId: 'game_luanti', platform: 'LINUX', urlEncrypted: luantiRel, host: 'github.com', sha256: null, sizeBytes: 64000000, contentType: 'application/gzip', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 76, lastCheckedAt: nowIso },
      { id: 'bl_lua_and', gameId: 'game_luanti', platform: 'ANDROID', urlEncrypted: luantiRel, host: 'github.com', sha256: null, sizeBytes: 48000000, contentType: 'application/vnd.android.package-archive', scanStatus: 'CLEAN', health: 'HEALTHY', downloads: 52, lastCheckedAt: nowIso },
    ],
    reports: [],
    subscribers: [],
    auditLogs: [],
  };
}

// In-memory fallback for local tests when KV is not bound
let memStore = null;

const RETIRED_DEMO_GAMES = new Set(['game_cinder_relay', 'game_hollow_tide', 'game_kiln_architect']);
const RETIRED_DEMO_STUDIOS = new Set(['sub_northlight_foundry', 'sub_kiln_and_loom']);

async function mergeSeedCatalog(env, existing) {
  if ((existing.version || 1) >= 3) return { store: existing, changed: false };
  const seed = await createSeedStore(env);
  existing.games = (existing.games || []).filter((g) => !RETIRED_DEMO_GAMES.has(g.id));
  existing.buildLinks = (existing.buildLinks || []).filter((b) => !RETIRED_DEMO_GAMES.has(b.gameId));
  existing.studios = (existing.studios || []).filter((s) => !RETIRED_DEMO_STUDIOS.has(s.id));
  const studioIds = new Set(existing.studios.map((s) => s.id));
  const gameIds = new Set(existing.games.map((g) => g.id));
  const linkIds = new Set(existing.buildLinks.map((b) => b.id));
  for (const s of seed.studios) {
    if (!studioIds.has(s.id)) existing.studios.push(s);
  }
  for (const g of seed.games) {
    if (!gameIds.has(g.id)) existing.games.push(g);
  }
  for (const b of seed.buildLinks) {
    if (!linkIds.has(b.id)) existing.buildLinks.push(b);
  }
  existing.version = seed.version;
  return { store: existing, changed: true };
}

async function readStore(env) {
  if (!env.TRIALS) {
    if (!memStore) memStore = await createSeedStore(env);
    return memStore;
  }
  const existing = await env.TRIALS.get(STORE_KEY, 'json');
  if (existing && Array.isArray(existing.games)) {
    const { store, changed } = await mergeSeedCatalog(env, existing);
    if (changed) await env.TRIALS.put(STORE_KEY, JSON.stringify(store));
    return store;
  }
  const seeded = await createSeedStore(env);
  await env.TRIALS.put(STORE_KEY, JSON.stringify(seeded));
  return seeded;
}

async function writeStore(env, store) {
  if (!env.TRIALS) {
    memStore = store;
    return;
  }
  await env.TRIALS.put(STORE_KEY, JSON.stringify(store));
}

/** Safe public/dev/admin projection — NEVER exposes urlEncrypted or plaintext build URLs! */
function safeBuildLink(bl) {
  return {
    id: bl.id,
    platform: bl.platform,
    host: bl.host,
    sha256: bl.sha256 || null,
    sizeBytes: bl.sizeBytes || 0,
    contentType: bl.contentType || 'application/octet-stream',
    scanStatus: bl.scanStatus || 'PENDING',
    health: bl.health || 'HEALTHY',
    downloads: Number(bl.downloads) || 0,
    lastCheckedAt: bl.lastCheckedAt || null,
  };
}

function projectGame(store, game, { includePrivate = false } = {}) {
  const studio = store.studios.find((s) => s.id === game.submitterId);
  const links = store.buildLinks.filter((b) => b.gameId === game.id).map(safeBuildLink);
  const totalDownloads = links.reduce((sum, l) => sum + l.downloads, 0) || Number(game.downloadsTotal) || 0;
  return {
    id: game.id,
    slug: game.slug,
    title: game.title,
    pitch: game.pitch,
    description: game.description,
    genre: game.genre,
    tags: game.tags || [],
    platforms: game.platforms || [],
    engine: game.engine || '',
    ageRating: game.ageRating || 'Everyone',
    version: game.version || '1.0.0',
    sizeBytes: Number(game.sizeBytes) || 0,
    sysReqs: game.sysReqs || '',
    releaseStatus: game.releaseStatus || 'RELEASED',
    status: game.status,
    license: game.license || 'Free Indie Showcase',
    sourceUrl: game.sourceUrl || null,
    featured: Boolean(game.featured),
    coverUrl: game.coverUrl || '',
    screenshots: game.screenshots || [],
    downloadsTotal: totalDownloads,
    publishedAt: game.publishedAt,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
    studio: studio
      ? {
          id: studio.id,
          studioName: studio.studioName,
          studioSlug: studio.studioSlug,
          trustLevel: studio.trustLevel,
          ...(includePrivate ? { email: studio.email, strikes: studio.strikes, banned: studio.banned } : {}),
        }
      : null,
    buildLinks: links,
    ...(includePrivate
      ? {
          paymentStatus: game.paymentStatus || 'PENDING',
          reviewNotes: game.reviewNotes || [],
        }
      : {}),
  };
}

/** 26 Dec 2026: the £5 fee isn't taken until its form asks for the right agreement. GAME_SUBMISSIONS=on opens it again. */
const PAUSED_TEXT = 'Paid game submissions are paused at the moment. Nothing has been charged.';
const submissionsPaused = (env) => env.GAME_SUBMISSIONS !== 'on';

async function createStripeGameCheckout(env, origin, { email, game, studio }) {
  if (!env.STRIPE_SECRET_KEY) return null;
  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('currency', 'gbp');
  params.set('customer_email', email);
  params.set('line_items[0][quantity]', '1');
  params.set('line_items[0][price_data][currency]', 'gbp');
  params.set('line_items[0][price_data][unit_amount]', '500');
  params.set('line_items[0][price_data][product_data][name]', `Asset Bench Indie Games Admin Fee — ${game.title}`);
  params.set('line_items[0][price_data][product_data][description]', `One-off £5.00 admin & review fee for ${game.title} by ${studio.studioName}.`);
  params.set('metadata[kind]', 'game_hosting');
  params.set('metadata[gameId]', game.id);
  params.set('metadata[submitterId]', studio.id);
  params.set('success_url', `${origin}/games/manage?paid=1&game=${encodeURIComponent(game.slug)}&session_id={CHECKOUT_SESSION_ID}`);
  params.set('cancel_url', `${origin}/games/submit?cancelled=1`);

  const res = await (env.fetch ?? fetch)(`${STRIPE_API}/checkout/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    throw new Error(data.error?.message || `Stripe Checkout failed (${res.status})`);
  }
  return { sessionId: data.id, checkoutUrl: data.url };
}

/** Called from /api/stripe/webhook when a £5 game_hosting checkout completes. */
export async function markGameSubmissionPaid(env, gameId, session = {}) {
  const store = await readStore(env);
  const game = store.games.find((g) => g.id === gameId);
  if (!game) return false;
  if (game.paymentStatus === 'PAID') return true;

  const studio = store.studios.find((s) => s.id === game.submitterId);
  const nowIso = new Date().toISOString();
  game.paymentStatus = 'PAID';
  game.stripeSessionId = session.id || game.stripeSessionId || null;
  // Trusted studios publish live immediately; new studios enter human review queue
  if (studio && studio.trustLevel === 'TRUSTED' && !studio.banned) {
    game.status = 'LIVE';
    game.publishedAt = game.publishedAt || nowIso;
  } else {
    game.status = 'IN_REVIEW';
  }
  game.updatedAt = nowIso;
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actor: 'stripe:webhook',
    action: 'GAME_PAID',
    entityId: game.id,
    meta: { status: game.status, sessionId: session.id || null },
    at: nowIso,
  });
  store.auditLogs = store.auditLogs.slice(0, 200);
  await writeStore(env, store);

  if (studio?.email) {
    const rawToken = hex(crypto.getRandomValues(new Uint8Array(24)));
    if (env.TRIALS) {
      await env.TRIALS.put(`games:magic:${await sha256Hex(rawToken)}`, studio.id, { expirationTtl: MAGIC_TTL_S });
    }
    const manageLink = `${SITE_ORIGIN}/games/auth/magic?token=${rawToken}`;
    await sendEmail(env, {
      to: studio.email,
      subject: `£5.00 admin fee received — ${game.title} is ${game.status === 'LIVE' ? 'live' : 'in review'}`,
      text: `Thanks for submitting ${game.title} to Asset Bench Games.\n\nYour £5.00 admin fee has been received.\nStatus: ${game.status === 'LIVE' ? 'LIVE' : 'IN REVIEW'}\nManage your game, upload screenshots & add build links:\n${manageLink}\n\n(This single-use link expires in 30 minutes.)`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:540px;margin:auto"><h2>${game.title} — £5.00 Admin Fee Confirmed</h2><p>Your game status is now <strong>${game.status === 'LIVE' ? 'LIVE' : 'IN REVIEW'}</strong>.</p><p><a href="${manageLink}" style="display:inline-block;padding:10px 18px;background:#f59e0b;color:#0b101d;font-weight:700;border-radius:8px;text-decoration:none">Open Developer Portal →</a></p><p style="color:#64748b;font-size:13px">Single-use magic link valid for 30 minutes.</p></div>`,
    });
  }
  return true;
}

/** Serve SPA shell for /games and /games/* deep links so hard reloads never 404. */
export async function serveGames(request, env, url) {
  const direct = await env.ASSETS.fetch(request);
  if (direct.status !== 404) return direct;
  const fallback = new URL('/index.html', url.origin);
  const res = await env.ASSETS.fetch(new Request(fallback, { method: 'GET', headers: request.headers }));
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'public, max-age=60');
  return new Response(res.body, { status: 200, headers });
}

/** Safe /dl/:gameSlug/:platform redirect gateway — decrypts external URL strictly in memory! */
export async function handleGamesDownload(request, env, url) {
  const m = /^\/dl\/([a-z0-9-]+)\/([a-z0-9_-]+)\/?$/i.exec(url.pathname);
  if (!m) return json({ error: 'Invalid download path' }, 404);
  const gameSlug = m[1].toLowerCase();
  const platform = m[2].toUpperCase();

  const store = await readStore(env);
  const game = store.games.find((g) => g.slug === gameSlug && g.status === 'LIVE');
  if (!game) return json({ error: 'Game not found or unavailable' }, 404);
  const link = store.buildLinks.find((b) => b.gameId === game.id && b.platform === platform);
  if (!link) return json({ error: `No ${platform} build available for this game` }, 404);
  if (link.scanStatus === 'MALICIOUS' || link.health === 'BROKEN') {
    return json({ error: 'This build link is currently quarantined for safety review.' }, 423);
  }

  // Salted per-IP hourly download rate limit (20/hour)
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (env.TRIALS) {
    const hourBucket = Math.floor(Date.now() / 3600e3);
    const ipHash = await sha256Hex(`${env.IP_HASH_SALT || env.TRIAL_SALT || 'ab-dl'}|${ip}|${hourBucket}`);
    const rlKey = `games:dlrl:${ipHash}`;
    const count = Number(await env.TRIALS.get(rlKey)) || 0;
    if (count >= DL_LIMIT_PER_HOUR) {
      return json({ error: 'Hourly download limit reached (20/hour). Please try again shortly.' }, 429);
    }
    await env.TRIALS.put(rlKey, String(count + 1), { expirationTtl: 3700 });
  }

  let targetUrl;
  try {
    targetUrl = await decryptBuildUrl(env, link.urlEncrypted);
  } catch {
    return json({ error: 'Could not unlock build link.' }, 500);
  }

  // Increment anonymous download count
  link.downloads = (Number(link.downloads) || 0) + 1;
  game.downloadsTotal = store.buildLinks.filter((b) => b.gameId === game.id).reduce((s, b) => s + (Number(b.downloads) || 0), 0);
  await writeStore(env, store);

  return new Response(null, {
    status: 302,
    headers: {
      Location: targetUrl,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

/** Main /api/games/* router. */
export async function handleGamesApi(request, env, url) {
  const pathname = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-key',
      },
    });
  }

  // 1. Public R2 media delivery: GET /api/games/media/<key>
  if (pathname.startsWith('/api/games/media/') && (method === 'GET' || method === 'HEAD')) {
    const key = pathname.slice('/api/games/media/'.length).replace(/[^a-zA-Z0-9/_.-]/g, '');
    if (!key || !env.PACKS) return json({ error: 'Media not found' }, 404);
    const obj = await env.PACKS.get(`games-media/${key}`);
    if (!obj) return json({ error: 'Media not found' }, 404);
    return new Response(method === 'HEAD' ? null : obj.body, {
      status: 200,
      headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // 2. Public catalog: GET /api/games
  if (pathname === '/api/games' && method === 'GET') {
    const store = await readStore(env);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const genre = (url.searchParams.get('genre') || '').trim().toLowerCase();
    const platform = (url.searchParams.get('platform') || '').trim().toUpperCase();
    const releaseStatus = (url.searchParams.get('release') || '').trim().toUpperCase();

    let live = store.games
      .filter((g) => g.status === 'LIVE')
      .map((g) => projectGame(store, g));

    if (genre) live = live.filter((g) => g.genre.toLowerCase() === genre);
    if (platform) live = live.filter((g) => g.platforms.includes(platform));
    if (releaseStatus) live = live.filter((g) => g.releaseStatus === releaseStatus);
    if (q) {
      live = live.filter((g) =>
        `${g.title} ${g.pitch} ${g.genre} ${g.tags.join(' ')} ${g.studio?.studioName || ''} ${g.engine}`.toLowerCase().includes(q),
      );
    }

    live.sort((a, b) => (b.downloadsTotal - a.downloadsTotal) || String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    return json({
      ok: true,
      count: live.length,
      genres: GAME_GENRES,
      platforms: GAME_PLATFORMS,
      games: live,
    }, 200, { 'Cache-Control': 'public, max-age=20' });
  }

  // 3. Public single game: GET /api/games/by-slug/:studioSlug/:gameSlug
  {
    const m = /^\/api\/games\/by-slug\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(pathname);
    if (m && method === 'GET') {
      const store = await readStore(env);
      const studio = store.studios.find((s) => s.studioSlug === m[1]);
      const game = store.games.find((g) => g.slug === m[2] && (!studio || g.submitterId === studio.id));
      if (!game || game.status !== 'LIVE') return json({ error: 'Game not found' }, 404);
      return json({ ok: true, game: projectGame(store, game) });
    }
  }

  // 4. Public studio profile: GET /api/games/studios/:studioSlug
  {
    const m = /^\/api\/games\/studios\/([a-z0-9-]+)$/.exec(pathname);
    if (m && method === 'GET') {
      const store = await readStore(env);
      const studio = store.studios.find((s) => s.studioSlug === m[1] && !s.banned);
      if (!studio) return json({ error: 'Studio not found' }, 404);
      const studioGames = store.games
        .filter((g) => g.submitterId === studio.id && g.status === 'LIVE')
        .map((g) => projectGame(store, g));
      return json({
        ok: true,
        studio: {
          id: studio.id,
          studioName: studio.studioName,
          studioSlug: studio.studioSlug,
          trustLevel: studio.trustLevel,
          createdAt: studio.createdAt,
        },
        games: studioGames,
      });
    }
  }

  // 5. Public follow updates: POST /api/games/subscribe
  if (pathname === '/api/games/subscribe' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const gameId = String(body.gameId || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
    const store = await readStore(env);
    const game = store.games.find((g) => g.id === gameId && g.status === 'LIVE');
    if (!game) return json({ error: 'Game not found.' }, 404);
    const exists = store.subscribers.some((s) => s.gameId === gameId && s.email === email);
    if (!exists) {
      store.subscribers.push({ id: crypto.randomUUID(), gameId, email, confirmed: true, createdAt: new Date().toISOString() });
      await writeStore(env, store);
    }
    return json({ ok: true, message: `You're subscribed to release updates for ${game.title}.` });
  }

  // 6. Public abuse / broken link report: POST /api/games/report
  if (pathname === '/api/games/report' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const gameId = String(body.gameId || '').trim();
    const reason = String(body.reason || '').trim().toUpperCase();
    const details = String(body.details || '').trim().slice(0, 1500);
    const reporterEmail = String(body.reporterEmail || '').trim().slice(0, 160);
    if (!REPORT_REASONS.has(reason)) return json({ error: 'Select a valid report reason.' }, 400);
    if (details.length < 5) return json({ error: 'Please include brief details (at least 5 characters).' }, 400);
    const store = await readStore(env);
    const game = store.games.find((g) => g.id === gameId);
    if (!game) return json({ error: 'Game not found.' }, 404);
    store.reports.unshift({
      id: crypto.randomUUID(),
      gameId: game.id,
      gameTitle: game.title,
      reason,
      details,
      reporterEmail,
      status: 'OPEN',
      createdAt: new Date().toISOString(),
    });
    store.reports = store.reports.slice(0, 200);
    await writeStore(env, store);
    return json({ ok: true, message: 'Report submitted for review. Thank you.' });
  }

  // 7. Submit a new game + start £5 Stripe Checkout: POST /api/games/submit
  if (pathname === '/api/games/submit' && method === 'POST') {
    if (submissionsPaused(env)) return json({ error: PAUSED_TEXT }, 503);
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const studioName = String(body.studioName || '').trim().slice(0, 60);
    const gameTitle = String(body.gameTitle || '').trim().slice(0, 80);
    const pitch = String(body.pitch || '').trim().slice(0, 140);
    const genre = GAME_GENRES.includes(body.genre) ? body.genre : 'Action';
    const engine = String(body.engine || '').trim().slice(0, 50);
    const version = String(body.version || '1.0.0').trim().slice(0, 24);
    const releaseStatus = GAME_RELEASE_STATUSES.includes(body.releaseStatus) ? body.releaseStatus : 'RELEASED';
    const platforms = Array.isArray(body.platforms)
      ? body.platforms.filter((p) => GAME_PLATFORMS.includes(p))
      : ['WINDOWS'];
    const buildUrl = String(body.buildUrl || '').trim();
    const buildPlatform = GAME_PLATFORMS.includes(body.buildPlatform) ? body.buildPlatform : (platforms[0] || 'WINDOWS');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: 'Enter a valid developer email address.' }, 400);
    if (studioName.length < 2) return json({ error: 'Studio name must be at least 2 characters.' }, 400);
    if (gameTitle.length < 2) return json({ error: 'Game title must be at least 2 characters.' }, 400);

    let validatedBuild = null;
    if (buildUrl) {
      validatedBuild = validateExternalBuildUrl(buildUrl);
      if (!validatedBuild.ok) return json({ error: validatedBuild.error }, 400);
    }

    const store = await readStore(env);
    const nowIso = new Date().toISOString();
    let studio = store.studios.find((s) => s.email === email);
    if (studio?.banned) return json({ error: 'This studio account has been suspended.' }, 403);
    if (!studio) {
      let baseSlug = slugify(studioName, 48);
      let candidate = baseSlug;
      let n = 2;
      while (store.studios.some((s) => s.studioSlug === candidate)) candidate = `${baseSlug}-${n++}`;
      studio = {
        id: `sub_${crypto.randomUUID().slice(0, 12)}`,
        email,
        studioName,
        studioSlug: candidate,
        trustLevel: 'NEW',
        strikes: 0,
        banned: false,
        createdAt: nowIso,
      };
      store.studios.push(studio);
    }

    let baseGameSlug = slugify(gameTitle, 52);
    let gameSlug = baseGameSlug;
    let gn = 2;
    while (store.games.some((g) => g.slug === gameSlug)) gameSlug = `${baseGameSlug}-${gn++}`;

    const game = {
      id: `game_${crypto.randomUUID().slice(0, 12)}`,
      submitterId: studio.id,
      slug: gameSlug,
      title: gameTitle,
      pitch: pitch || `${gameTitle} — indie release by ${studio.studioName}.`,
      description: String(body.description || '').trim().slice(0, 12000) || `## ${gameTitle}\n\nPublished by **${studio.studioName}**.`,
      genre,
      tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim().slice(0, 24)).filter(Boolean).slice(0, 8) : [],
      platforms: platforms.length ? platforms : ['WINDOWS'],
      engine,
      ageRating: GAME_AGE_RATINGS.includes(body.ageRating) ? body.ageRating : 'Everyone',
      version,
      sizeBytes: Math.max(0, Math.min(4 * 1024 * 1024 * 1024, Number(body.sizeBytes) || 0)),
      sysReqs: String(body.sysReqs || '').trim().slice(0, 1000),
      releaseStatus,
      status: 'DRAFT',
      paymentStatus: 'PENDING',
      reviewNotes: [],
      downloadsTotal: 0,
      coverUrl: '',
      screenshots: [],
      publishedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.games.push(game);

    if (validatedBuild) {
      store.buildLinks.push({
        id: `bl_${crypto.randomUUID().slice(0, 12)}`,
        gameId: game.id,
        platform: buildPlatform,
        urlEncrypted: await encryptBuildUrl(env, validatedBuild.url),
        host: validatedBuild.host,
        sha256: null,
        sizeBytes: game.sizeBytes,
        contentType: 'application/octet-stream',
        scanStatus: 'CLEAN',
        health: 'HEALTHY',
        downloads: 0,
        lastCheckedAt: nowIso,
      });
    }

    await writeStore(env, store);

    // Issue developer session cookie straight away so they land authenticated in /games/manage after £5 Stripe Checkout
    const sessionToken = await signDevSession(env, studio.id);
    const cookieHdr = { 'Set-Cookie': sessionCookieHeader(sessionToken) };

    if (env.STRIPE_SECRET_KEY) {
      try {
        const checkout = await createStripeGameCheckout(env, url.origin, { email, game, studio });
        game.stripeSessionId = checkout.sessionId;
        await writeStore(env, store);
        return json({ ok: true, gameId: game.id, slug: game.slug, checkoutUrl: checkout.checkoutUrl }, 200, cookieHdr);
      } catch (err) {
        return json({ error: err.message || 'Could not start £5 Stripe Checkout.' }, 502);
      }
    }

    // Local dev fallback when Stripe isn't bound
    return json({
      ok: true,
      gameId: game.id,
      slug: game.slug,
      checkoutUrl: `/games/manage?paid=dev&game=${encodeURIComponent(game.slug)}`,
      devMode: true,
    }, 200, cookieHdr);
  }

  // 8. Verify Stripe Checkout return: GET /api/games/checkout-verify?session_id=...
  if (pathname === '/api/games/checkout-verify' && method === 'GET') {
    const sid = (url.searchParams.get('session_id') || '').trim();
    if (!sid || !env.STRIPE_SECRET_KEY) return json({ ok: false }, 400);
    const res = await (env.fetch ?? fetch)(`${STRIPE_API}/checkout/sessions/${encodeURIComponent(sid)}`, {
      headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
    });
    const session = await res.json().catch(() => ({}));
    if (!res.ok) return json({ ok: false, error: 'Could not verify Stripe session.' }, 400);
    if (session.payment_status === 'paid' && session.metadata?.kind === 'game_hosting' && session.metadata?.gameId) {
      await markGameSubmissionPaid(env, session.metadata.gameId, session);
      return json({ ok: true, paid: true, gameId: session.metadata.gameId });
    }
    return json({ ok: true, paid: false });
  }

  // 9. Passwordless Developer Magic Link Request: POST /api/games/auth/request
  if (pathname === '/api/games/auth/request' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
    const store = await readStore(env);
    const studio = store.studios.find((s) => s.email === email && !s.banned);
    if (studio) {
      const rawToken = hex(crypto.getRandomValues(new Uint8Array(24)));
      if (env.TRIALS) {
        await env.TRIALS.put(`games:magic:${await sha256Hex(rawToken)}`, studio.id, { expirationTtl: MAGIC_TTL_S });
      }
      const magicUrl = `${url.origin}/games/auth/magic?token=${rawToken}`;
      await sendEmail(env, {
        to: studio.email,
        subject: 'Your Asset Bench Games sign-in link',
        text: `Sign in to manage your games for ${studio.studioName}:\n\n${magicUrl}\n\nThis single-use link expires in 30 minutes.`,
        html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto"><h2>Sign in to Asset Bench Games</h2><p>Click below to open the developer studio portal for <strong>${studio.studioName}</strong>:</p><p><a href="${magicUrl}" style="display:inline-block;padding:10px 18px;background:#f59e0b;color:#0b101d;font-weight:700;border-radius:8px;text-decoration:none">Open Developer Portal →</a></p><p style="color:#64748b;font-size:13px">Single-use link · expires in 30 minutes.</p></div>`,
      });
    }
    return json({ ok: true, message: 'If that studio email exists, a single-use magic sign-in link has been sent.' });
  }

  // 10. Exchange Magic Link Token -> HttpOnly Cookie: POST /api/games/auth/verify
  if (pathname === '/api/games/auth/verify' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const token = String(body.token || '').trim();
    if (!token || !env.TRIALS) return json({ error: 'Invalid or expired sign-in link.' }, 400);
    const key = `games:magic:${await sha256Hex(token)}`;
    const submitterId = await env.TRIALS.get(key);
    if (!submitterId) return json({ error: 'This magic link has expired or was already used.' }, 400);
    await env.TRIALS.delete(key); // Single-use!
    const sessionToken = await signDevSession(env, submitterId);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookieHeader(sessionToken) });
  }

  // 11. Sign Out: POST /api/games/auth/logout
  if (pathname === '/api/games/auth/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookieHeader('', 0) });
  }

  // 12. Developer Manage Portal — Current Studio & Games: GET /api/games/manage/me
  if (pathname === '/api/games/manage/me' && method === 'GET') {
    const submitterId = await verifyDevSession(request, env);
    if (!submitterId) return json({ authenticated: false }, 200);
    const store = await readStore(env);
    const studio = store.studios.find((s) => s.id === submitterId && !s.banned);
    if (!studio) return json({ authenticated: false }, 200);
    const myGames = store.games
      .filter((g) => g.submitterId === studio.id)
      .map((g) => projectGame(store, g, { includePrivate: true }));
    return json({
      authenticated: true,
      studio: {
        id: studio.id,
        email: studio.email,
        studioName: studio.studioName,
        studioSlug: studio.studioSlug,
        trustLevel: studio.trustLevel,
      },
      games: myGames,
    });
  }

  // 13. Developer Update Game Metadata: PUT /api/games/manage/:gameId
  {
    const m = /^\/api\/games\/manage\/([a-z0-9_-]+)$/.exec(pathname);
    if (m && method === 'PUT') {
      const submitterId = await verifyDevSession(request, env);
      if (!submitterId) return json({ error: 'Sign in via magic link first.' }, 401);
      const store = await readStore(env);
      const game = store.games.find((g) => g.id === m[1] && g.submitterId === submitterId);
      if (!game) return json({ error: 'Game not found.' }, 404);
      const body = await request.json().catch(() => ({}));
      if (typeof body.title === 'string' && body.title.trim().length >= 2) game.title = body.title.trim().slice(0, 80);
      if (typeof body.pitch === 'string' && body.pitch.trim().length >= 10) game.pitch = body.pitch.trim().slice(0, 140);
      if (typeof body.description === 'string' && body.description.trim().length >= 20) game.description = body.description.trim().slice(0, 12000);
      if (GAME_GENRES.includes(body.genre)) game.genre = body.genre;
      if (Array.isArray(body.tags)) game.tags = body.tags.map((t) => String(t).trim().slice(0, 24)).filter(Boolean).slice(0, 8);
      if (Array.isArray(body.platforms)) {
        const valid = body.platforms.filter((p) => GAME_PLATFORMS.includes(p));
        if (valid.length) game.platforms = valid;
      }
      if (typeof body.engine === 'string') game.engine = body.engine.trim().slice(0, 50);
      if (GAME_AGE_RATINGS.includes(body.ageRating)) game.ageRating = body.ageRating;
      if (typeof body.version === 'string' && body.version.trim()) game.version = body.version.trim().slice(0, 24);
      if (body.sizeBytes !== undefined) game.sizeBytes = Math.max(0, Math.min(4 * 1024 * 1024 * 1024, Number(body.sizeBytes) || 0));
      if (typeof body.sysReqs === 'string') game.sysReqs = body.sysReqs.trim().slice(0, 1000);
      if (GAME_RELEASE_STATUSES.includes(body.releaseStatus)) game.releaseStatus = body.releaseStatus;
      game.updatedAt = new Date().toISOString();
      await writeStore(env, store);
      return json({ ok: true, game: projectGame(store, game, { includePrivate: true }) });
    }
  }

  // 14. Developer Add/Update Encrypted External Build Link: POST /api/games/manage/:gameId/build-link
  {
    const m = /^\/api\/games\/manage\/([a-z0-9_-]+)\/build-link$/.exec(pathname);
    if (m && method === 'POST') {
      const submitterId = await verifyDevSession(request, env);
      if (!submitterId) return json({ error: 'Sign in via magic link first.' }, 401);
      const store = await readStore(env);
      const game = store.games.find((g) => g.id === m[1] && g.submitterId === submitterId);
      if (!game) return json({ error: 'Game not found.' }, 404);
      const body = await request.json().catch(() => ({}));
      const platform = String(body.platform || '').toUpperCase();
      if (!GAME_PLATFORMS.includes(platform)) return json({ error: 'Invalid platform.' }, 400);
      const check = validateExternalBuildUrl(body.url);
      if (!check.ok) return json({ error: check.error }, 400);

      // Lightweight HEAD probe to verify link reachability & content-length
      let sizeBytes = Number(body.sizeBytes) || game.sizeBytes || 0;
      let contentType = 'application/octet-stream';
      let health = 'HEALTHY';
      try {
        const headRes = await (env.fetch ?? fetch)(check.url, { method: 'HEAD', redirect: 'follow' });
        if (!headRes.ok && headRes.status !== 405) health = 'DEGRADED';
        const cl = Number(headRes.headers.get('content-length'));
        if (Number.isFinite(cl) && cl > 0) sizeBytes = cl;
        const ct = headRes.headers.get('content-type');
        if (ct) contentType = ct.split(';')[0].trim();
      } catch {
        health = 'DEGRADED';
      }

      const encrypted = await encryptBuildUrl(env, check.url);
      const nowIso = new Date().toISOString();
      const existing = store.buildLinks.find((b) => b.gameId === game.id && b.platform === platform);
      if (existing) {
        existing.urlEncrypted = encrypted;
        existing.host = check.host;
        existing.sizeBytes = sizeBytes;
        existing.contentType = contentType;
        existing.health = health;
        existing.scanStatus = 'CLEAN';
        existing.lastCheckedAt = nowIso;
      } else {
        store.buildLinks.push({
          id: `bl_${crypto.randomUUID().slice(0, 12)}`,
          gameId: game.id,
          platform,
          urlEncrypted: encrypted,
          host: check.host,
          sha256: body.sha256 ? String(body.sha256).trim().slice(0, 64) : null,
          sizeBytes,
          contentType,
          scanStatus: 'CLEAN',
          health,
          downloads: 0,
          lastCheckedAt: nowIso,
        });
      }
      if (!game.platforms.includes(platform)) game.platforms.push(platform);
      game.updatedAt = nowIso;
      await writeStore(env, store);
      return json({ ok: true, game: projectGame(store, game, { includePrivate: true }) });
    }
  }

  // 15. Developer Upload Cover or Screenshot to R2: POST /api/games/manage/:gameId/media?kind=cover|screenshot
  {
    const m = /^\/api\/games\/manage\/([a-z0-9_-]+)\/media$/.exec(pathname);
    if (m && method === 'POST') {
      const submitterId = await verifyDevSession(request, env);
      if (!submitterId) return json({ error: 'Sign in via magic link first.' }, 401);
      if (!env.PACKS) return json({ error: 'Media storage unavailable.' }, 503);
      const store = await readStore(env);
      const game = store.games.find((g) => g.id === m[1] && g.submitterId === submitterId);
      if (!game) return json({ error: 'Game not found.' }, 404);
      const kind = url.searchParams.get('kind') === 'screenshot' ? 'screenshot' : 'cover';
      const contentType = String(request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_MEDIA_TYPES.has(contentType)) {
        return json({ error: 'Unsupported image format. Upload JPEG, PNG, WebP, or GIF.' }, 415);
      }
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > MAX_MEDIA_BYTES) {
        return json({ error: 'Image must be between 1 byte and 8 MB.' }, 413);
      }
      const ext = contentType.split('/')[1].replace('jpeg', 'jpg');
      const fileKey = `${game.id}/${kind}-${crypto.randomUUID().slice(0, 10)}.${ext}`;
      await env.PACKS.put(`games-media/${fileKey}`, bytes, { httpMetadata: { contentType } });
      const publicUrl = `/api/games/media/${fileKey}`;
      if (kind === 'cover') {
        game.coverUrl = publicUrl;
      } else {
        game.screenshots = [...(game.screenshots || []), publicUrl].slice(0, 12);
      }
      game.updatedAt = new Date().toISOString();
      await writeStore(env, store);
      return json({ ok: true, mediaUrl: publicUrl, game: projectGame(store, game, { includePrivate: true }) });
    }
  }

  // 15b. Developer Resubmit a CHANGES_NEEDED game back to IN_REVIEW (no second £5 fee): POST /api/games/manage/:gameId/resubmit
  {
    const m = /^\/api\/games\/manage\/([a-z0-9_-]+)\/resubmit$/.exec(pathname);
    if (m && method === 'POST') {
      const submitterId = await verifyDevSession(request, env);
      if (!submitterId) return json({ error: 'Sign in via magic link first.' }, 401);
      const store = await readStore(env);
      const game = store.games.find((g) => g.id === m[1] && g.submitterId === submitterId);
      if (!game) return json({ error: 'Game not found.' }, 404);
      if (game.paymentStatus !== 'PAID') return json({ error: 'Complete the £5.00 admin fee before submitting for review.' }, 402);
      if (game.status !== 'CHANGES_NEEDED') return json({ error: `Game status is ${game.status} and cannot be resubmitted.` }, 400);
      game.status = 'IN_REVIEW';
      game.updatedAt = new Date().toISOString();
      store.auditLogs.unshift({ id: crypto.randomUUID(), actor: submitterId, action: 'GAME_RESUBMITTED', entityId: game.id, meta: { title: game.title }, at: game.updatedAt });
      await writeStore(env, store);
      return json({ ok: true, game: projectGame(store, game, { includePrivate: true }) });
    }
  }

  // 15c. Developer Complete £5.00 Admin Fee Checkout for an unpaid DRAFT: POST /api/games/manage/:gameId/pay
  {
    const m = /^\/api\/games\/manage\/([a-z0-9_-]+)\/pay$/.exec(pathname);
    if (m && method === 'POST') {
      const submitterId = await verifyDevSession(request, env);
      if (!submitterId) return json({ error: 'Sign in via magic link first.' }, 401);
      const store = await readStore(env);
      const game = store.games.find((g) => g.id === m[1] && g.submitterId === submitterId);
      const studio = store.studios.find((s) => s.id === submitterId);
      if (!game || !studio) return json({ error: 'Game not found.' }, 404);
      if (game.paymentStatus === 'PAID') return json({ ok: true, alreadyPaid: true });
      if (submissionsPaused(env)) return json({ error: PAUSED_TEXT }, 503);
      if (!env.STRIPE_SECRET_KEY) return json({ ok: true, checkoutUrl: `/games/manage?paid=dev&game=${encodeURIComponent(game.slug)}` });
      const checkout = await createStripeGameCheckout(env, url.origin, { email: studio.email, game, studio });
      game.stripeSessionId = checkout.sessionId;
      await writeStore(env, store);
      return json({ ok: true, checkoutUrl: checkout.checkoutUrl });
    }
  }

  // 16. Admin Review Queue & Reports: GET /api/games/admin/queue
  if (pathname === '/api/games/admin/queue' && method === 'GET') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Admin key required.' }, 401);
    const store = await readStore(env);
    return json({
      ok: true,
      games: store.games.map((g) => projectGame(store, g, { includePrivate: true })),
      studios: store.studios,
      reports: store.reports,
      auditLogs: store.auditLogs.slice(0, 40),
    });
  }

  // 17. Admin Decision (APPROVE / CHANGES_NEEDED / REJECT / DMCA_TAKEDOWN): POST /api/games/admin/decision
  if (pathname === '/api/games/admin/decision' && method === 'POST') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Admin key required.' }, 401);
    const body = await request.json().catch(() => ({}));
    const gameId = String(body.gameId || '').trim();
    const decision = String(body.decision || '').trim().toUpperCase();
    const note = String(body.note || '').trim().slice(0, 600);
    if (!['APPROVE', 'CHANGES_NEEDED', 'REJECT', 'DMCA_TAKEDOWN'].includes(decision)) {
      return json({ error: 'Invalid decision.' }, 400);
    }
    const store = await readStore(env);
    const game = store.games.find((g) => g.id === gameId);
    if (!game) return json({ error: 'Game not found.' }, 404);
    const studio = store.studios.find((s) => s.id === game.submitterId);
    const nowIso = new Date().toISOString();

    if (decision === 'APPROVE') {
      game.status = 'LIVE';
      game.publishedAt = game.publishedAt || nowIso;
    } else if (decision === 'CHANGES_NEEDED') {
      game.status = 'CHANGES_NEEDED';
    } else if (decision === 'REJECT') {
      game.status = 'REJECTED';
    } else if (decision === 'DMCA_TAKEDOWN') {
      game.status = 'UNPUBLISHED';
    }
    if (note) {
      game.reviewNotes = [...(game.reviewNotes || []), { field: 'review', note, at: nowIso }];
    }
    game.updatedAt = nowIso;
    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      actor: 'admin',
      action: `DECISION_${decision}`,
      entityId: game.id,
      meta: { title: game.title, note },
      at: nowIso,
    });
    await writeStore(env, store);

    if (studio?.email) {
      await sendEmail(env, {
        to: studio.email,
        subject: `Asset Bench Games review update: ${game.title} (${game.status})`,
        text: `Your game "${game.title}" status is now ${game.status}.${note ? `\n\nReviewer note: ${note}` : ''}\n\nView your games: ${SITE_ORIGIN}/games/manage`,
        html: `<p>Your game <strong>${game.title}</strong> status is now <strong>${game.status}</strong>.</p>${note ? `<p>Reviewer note: ${note}</p>` : ''}<p><a href="${SITE_ORIGIN}/games/manage">Open Developer Portal →</a></p>`,
      });
    }

    return json({ ok: true, game: projectGame(store, game, { includePrivate: true }) });
  }

  // 18. Admin Studio Trust Level: POST /api/games/admin/studio-trust
  if (pathname === '/api/games/admin/studio-trust' && method === 'POST') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Admin key required.' }, 401);
    const body = await request.json().catch(() => ({}));
    const studioId = String(body.studioId || '').trim();
    const trustLevel = String(body.trustLevel || '').toUpperCase();
    const store = await readStore(env);
    const studio = store.studios.find((s) => s.id === studioId);
    if (!studio) return json({ error: 'Studio not found.' }, 404);
    if (trustLevel === 'TRUSTED' || trustLevel === 'NEW') {
      studio.trustLevel = trustLevel;
      studio.banned = false;
    } else if (trustLevel === 'BANNED') {
      studio.banned = true;
      for (const g of store.games) {
        if (g.submitterId === studio.id && g.status === 'LIVE') g.status = 'UNPUBLISHED';
      }
    } else {
      return json({ error: 'Invalid trustLevel (TRUSTED, NEW, BANNED).' }, 400);
    }
    await writeStore(env, store);
    return json({ ok: true, studio });
  }

  // 19. Admin Resolve Player Report: POST /api/games/admin/report-resolve
  if (pathname === '/api/games/admin/report-resolve' && method === 'POST') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Admin key required.' }, 401);
    const body = await request.json().catch(() => ({}));
    const reportId = String(body.reportId || '').trim();
    const store = await readStore(env);
    const rep = store.reports.find((r) => r.id === reportId);
    if (!rep) return json({ error: 'Report not found.' }, 404);
    rep.status = 'RESOLVED';
    rep.resolvedAt = new Date().toISOString();
    await writeStore(env, store);
    return json({ ok: true, report: rep });
  }

  return json({ error: 'Not found' }, 404);
}
