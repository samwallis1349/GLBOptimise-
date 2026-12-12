/**
 * 🏪 Live Vault listings (20 Nov 2026, user: "live without deploy is best").
 *
 * The Vault Keeper (Habitat server/vaultAgent.js) publishes a listing straight to the site instead of writing it into
 * src/pages/vault/vaultCatalog.js, so it is live in seconds with no build or deploy. Everything is kept in the
 * TRIALS KV namespace beside the banner media (same 25 MiB per-value limit):
 *   vault_listings          JSON array of listing objects (the same shape as a vaultCatalog.js ASSETS entry)
 *   vault_file:<file>       the listing's files: <id>.webp, <id>-sm.webp, models/<id>.glb (metadata: { type })
 *
 *   GET    /api/vault/listings              -> { listings }                      (public, cached 30 s)
 *   POST   /api/vault/listing               <- multipart: listing (JSON), image, thumb (WebP), glb (optional)
 *   DELETE /api/vault/listing?id=<id>       -> removes it and its files
 *   POST   /api/vault/art                   <- multipart: id, labels (JSON array), image0..image11 (WebP)
 *   DELETE /api/vault/art?id=<id>
 * 🖼 Character art (21 Nov, user: "on our 3D character listing ... i need the character art we make for the model on
 * show as well"): the Character Factory's artwork for a listing - built-in or live - kept as vault_art (JSON
 * { id: { at, items: [{ file, label }] } }) and vault_file:<id>-art-<n>.webp, listed with GET /api/vault/listings
 * as `art`, so the product sheet shows it with no deploy.
 * POST and DELETE need the API_ADMIN_KEY secret (Authorization: Bearer <key>); with no secret set they are refused.
 *
 * /vault/* runs through the Worker first (wrangler.jsonc run_worker_first): the built file is served when there is
 * one; when there isn't, a live listing's file comes from KV at the same address (/vault/<id>.webp,
 * /vault/models/<id>.glb), and /vault/models/<id> answers 200 with the app shell so its product sheet renders.
 */

import { handlePacks, packIds, PACK_LINK } from './packs.js';

const INDEX = 'vault_listings';
const ART = 'vault_art';
const MAX_ART = 12;
const FILE = 'vault_file:';
const R2_PREFIX = 'vault-files/';
const MAX_BYTES = 100 * 1024 * 1024; // R2 supports large GLBs cleanly (KV fallback still capped at 24 MB)
const KV_MAX_BYTES = 24 * 1024 * 1024;
const ID = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const TYPES = { webp: 'image/webp', glb: 'model/gltf-binary' };
// Fields a listing may carry (the Vault page and product sheet read these); anything else is dropped.
const STRINGS = ['id', 'name', 'pack', 'cat', 'sub', 'style', 'genre', 'tagline', 'model', 'master', 'downloadZip', 'hook', 'description', 'credit', 'license'];

async function putFile(env, name, buffer, contentType) {
  if (env.PACKS) {
    await env.PACKS.put(R2_PREFIX + name, buffer, { httpMetadata: { contentType } });
    return 'r2';
  }
  if (buffer.byteLength > KV_MAX_BYTES) throw new Error(`${name} is over 24 MB and R2 is unavailable`);
  await env.TRIALS.put(FILE + name, buffer, { metadata: { type: contentType } });
  return 'kv';
}

async function getFile(env, name) {
  if (env.PACKS) {
    const obj = await env.PACKS.get(R2_PREFIX + name);
    if (obj) return { body: obj.body, type: obj.httpMetadata?.contentType, size: obj.size };
  }
  if (env.TRIALS) {
    const { value, metadata } = await env.TRIALS.getWithMetadata(FILE + name, 'arrayBuffer');
    if (value) return { body: value, type: metadata?.type, size: value.byteLength };
  }
  return null;
}

async function deleteFile(env, name) {
  const ops = [];
  if (env.PACKS) ops.push(env.PACKS.delete(R2_PREFIX + name).catch(() => {}));
  if (env.TRIALS) ops.push(env.TRIALS.delete(FILE + name).catch(() => {}));
  await Promise.all(ops);
}

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });

async function same(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const u = new Uint8Array(x), w = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ w[i];
  return d === 0;
}
export async function authorised(request, env) {
  const secret = env.API_ADMIN_KEY;
  if (!secret) return false; // never open: this writes to the public site
  const h = request.headers.get('Authorization') || '';
  return (await same(h, `Bearer ${secret}`)) || (await same(h, secret));
}

async function readIndex(env) {
  try { return (await env.TRIALS.get(INDEX, 'json')) ?? []; } catch { return []; }
}

/** Only known fields, plain values, short strings - it is rendered into the site's pages. */
function clean(raw) {
  const out = {};
  for (const k of STRINGS) if (raw[k] != null && raw[k] !== '') out[k] = String(raw[k]).replace(/[\r\n]+/g, ' ').slice(0, k === 'description' || k === 'hook' ? 2000 : 200);
  out.angle = Number.isFinite(Number(raw.angle)) ? Number(raw.angle) : 30;
  if (Number.isFinite(Number(raw.price))) out.price = Math.max(0, Math.min(1000, Number(raw.price)));
  // 2 Dec 2026 (user: vault artist must accept models with any number of animations): clips kept up to 200 (was 30).
  for (const k of ['clips', 'tags', 'badges', 'formats']) if (Array.isArray(raw[k])) out[k] = raw[k].slice(0, k === 'clips' ? 200 : 30).map((v) => String(v).slice(0, 60));
  if (raw.specs && typeof raw.specs === 'object') {
    out.specs = {};
    for (const [k, v] of Object.entries(raw.specs).slice(0, 16)) if (/^[A-Za-z_]\w{0,30}$/.test(k)) out.specs[k] = typeof v === 'number' ? v : String(v).slice(0, 120);
  }
  return out;
}

async function publish(request, env) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Send multipart/form-data' }, 400); }
  let listing;
  try { listing = clean(JSON.parse(String(form.get('listing') || '{}'))); } catch { return json({ error: 'listing is not JSON' }, 400); }
  if (!ID.test(listing.id || '')) return json({ error: 'id: lower-case letters, digits and dashes' }, 400);
  if (!listing.name || !listing.pack || !listing.cat) return json({ error: 'name, pack and cat are needed' }, 400);
  const files = [['image', `${listing.id}.webp`], ['thumb', `${listing.id}-sm.webp`], ['master', `${listing.id}-master.webp`], ['glb', `models/${listing.id}.glb`]];
  const put = [];
  for (const [field, name] of files) {
    const f = form.get(field);
    if (!f || typeof f === 'string') {
      if (field !== 'glb' && field !== 'master') return json({ error: `${field} (a WebP) is needed` }, 400);
      continue;
    }
    if (!f.size) return json({ error: `${field} is empty` }, 400);
    if (f.size > MAX_BYTES) return json({ error: `${field} is over 100 MB` }, 413);
    put.push([name, f]);
  }
  let storage = 'kv';
  for (const [name, f] of put) storage = await putFile(env, name, await f.arrayBuffer(), TYPES[name.split('.').pop()]);
  const version = Date.now();
  if (put.some(([n]) => n.endsWith('.glb'))) listing.model = `/vault/models/${listing.id}.glb`;
  else delete listing.model;
  if (put.some(([n]) => n.endsWith('-master.webp'))) listing.master = `/vault/${listing.id}-master.webp`;
  listing.live = version; // when it went live (and a marker that it came from here, not the build)
  const list = (await readIndex(env)).filter((a) => a.id !== listing.id);
  list.unshift(listing);
  await env.TRIALS.put(INDEX, JSON.stringify(list));
  return json({ ok: true, listing, storage, url: listing.model ? `/vault/models/${listing.id}` : '/vault' });
}

async function unpublish(request, env, url) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'id needed' }, 400);
  const list = await readIndex(env);
  if (!list.some((a) => a.id === id)) return json({ error: 'Not a live listing' }, 404);
  await env.TRIALS.put(INDEX, JSON.stringify(list.filter((a) => a.id !== id)));
  await Promise.all([`${id}.webp`, `${id}-sm.webp`, `${id}-master.webp`, `models/${id}.glb`].map((n) => deleteFile(env, n)));
  return json({ ok: true });
}

async function readArt(env) {
  try { return (await env.TRIALS.get(ART, 'json')) ?? {}; } catch { return {}; }
}
/** { id: [{ src, label }] } for the pages. */
const artView = (map) => Object.fromEntries(Object.entries(map).map(([id, v]) => [id, (v.items ?? []).map((x) => ({ src: `/vault/${x.file}?v=${v.at}`, label: x.label }))]));

async function putArt(request, env) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Send multipart/form-data' }, 400); }
  const id = String(form.get('id') || '');
  if (!ID.test(id)) return json({ error: 'id: lower-case letters, digits and dashes' }, 400);
  let labels = [];
  try { labels = JSON.parse(String(form.get('labels') || '[]')); } catch { /* plain labels */ }
  const items = [];
  for (let i = 0; i < MAX_ART; i++) {
    const f = form.get(`image${i}`);
    if (!f || typeof f === 'string') break;
    if (f.type !== 'image/webp') return json({ error: `image${i} must be WebP` }, 400);
    if (!f.size || f.size > MAX_BYTES) return json({ error: `image${i} is empty or over 24 MB` }, 400);
    const file = `${id}-art-${i + 1}.webp`;
    await putFile(env, file, await f.arrayBuffer(), 'image/webp');
    items.push({ file, label: String(labels[i] ?? '').replace(/[\r\n<>]+/g, ' ').slice(0, 60) || 'Character art' });
  }
  if (!items.length) return json({ error: 'No pictures sent' }, 400);
  const map = await readArt(env);
  const old = map[id]?.items ?? [];
  await Promise.all(old.filter((x) => !items.some((y) => y.file === x.file)).map((x) => deleteFile(env, x.file)));
  map[id] = { at: Date.now(), items };
  await env.TRIALS.put(ART, JSON.stringify(map));
  return json({ ok: true, id, art: artView({ [id]: map[id] })[id] });
}
async function dropArt(request, env, url) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  const map = await readArt(env);
  if (!map[id]) return json({ error: 'No art for that id' }, 404);
  await Promise.all(map[id].items.map((x) => deleteFile(env, x.file)));
  delete map[id];
  await env.TRIALS.put(ART, JSON.stringify(map));
  return json({ ok: true });
}

/** /api/vault/* */
export async function handleVaultApi(request, env, url) {
  if (!env.TRIALS) return json({ error: 'KV unavailable' }, 503);
  const pack = handlePacks(request, env, url); // 💷 £3 character packs (worker/packs.js)
  if (pack) return pack;
  if (url.pathname === '/api/vault/listings' && request.method === 'GET') {
    const packs = await packIds(env).catch(() => []);
    return json({ listings: await readIndex(env), art: artView(await readArt(env)), packs, packLink: PACK_LINK }, 200, { 'Cache-Control': 'public, max-age=30' });
  }
  if (url.pathname === '/api/vault/art' && request.method === 'POST') return putArt(request, env);
  if (url.pathname === '/api/vault/art' && request.method === 'DELETE') return dropArt(request, env, url);
  if (url.pathname === '/api/vault/listing' && request.method === 'POST') return publish(request, env);
  if (url.pathname === '/api/vault/listing' && request.method === 'DELETE') return unpublish(request, env, url);
  return json({ error: 'Not found' }, 404);
}

/** /vault/*: the built file first; a live listing's file or product page when the build has none. */
export async function serveVault(request, env, url) {
  const built = await env.ASSETS.fetch(request);
  if (built.status !== 404 || !env.TRIALS || !['GET', 'HEAD'].includes(request.method)) return built;
  const file = /^\/vault\/((?:models\/(?:opt\/)?)?[a-z0-9-]+(?:-(?:sm|master))?\.(?:webp|glb))$/.exec(url.pathname)?.[1];
  if (file) {
    const found = await getFile(env, file);
    if (!found) return built;
    return new Response(request.method === 'HEAD' ? null : found.body, {
      headers: {
        'Content-Type': found.type || TYPES[file.split('.').pop()],
        'Content-Length': String(found.size),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
  const page = /^\/vault\/models\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1];
  if (page && (await readIndex(env)).some((a) => a.id === page && a.model)) {
    // The 404 response's body is the app shell (dist/404.html); with a 200 the router renders the product sheet.
    const headers = new Headers(built.headers);
    headers.set('Cache-Control', 'public, max-age=60');
    return new Response(built.body, { status: 200, headers });
  }
  return built;
}

/** /shop/*: serves prerendered static pages first; falls back to the app shell (200) for live listings so /shop/[slug] works without redeploy. */
export async function serveShop(request, env, url) {
  const built = await env.ASSETS.fetch(request);
  if (built.status !== 404 || !['GET', 'HEAD'].includes(request.method)) return built;
  const slug = /^\/shop\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1];
  if (slug && env.TRIALS && (await readIndex(env)).some((a) => a.id === slug)) {
    const headers = new Headers(built.headers);
    headers.set('Cache-Control', 'public, max-age=60');
    return new Response(built.body, { status: 200, headers });
  }
  return built;
}
