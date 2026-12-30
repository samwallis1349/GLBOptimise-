/**
 * 💷 Paid character packs (21 Nov 2026, user: "thats a 3.00 payment link from stripe for the model purchasing, how can
 * that trigger an auto download" -> "Build it").
 *
 * The £3 Stripe payment link (PACK_LINK) is shared by every character; the product page adds
 * ?client_reference_id=<model id>, so Stripe hands back which model was bought. After paying, Stripe sends the buyer to
 * /vault/thanks?session_id={CHECKOUT_SESSION_ID}; that page asks GET /api/vault/purchase, which checks the session with
 * Stripe (paid, from this payment link, £3.00 before any tax, a known model whose pack is stored) and answers with a
 * signed download link that works for 24 hours. The ZIPs live in the private R2 bucket assetbench-packs (binding
 * PACKS) as packs/<id>.zip - too big for KV (18-82 MB). The Vault Keeper / Vault Artist put them there.
 *
 *   PUT  /api/vault/pack?id=<id>          <- the ZIP as the body (Authorization: Bearer API_ADMIN_KEY)
 *   POST /api/vault/pack-part?id&name&action=start | PUT ?id&upload&part=N | POST ?id&upload&action=complete|abort
 *        <- packs over 100 MB in pieces (R2 multipart), same Authorization
 *   GET  /api/vault/purchase?session_id=  -> { ok, id, name, url, expires } | { ok: false, pending | error }
 *   GET  /api/vault/pack-download?id&exp&sig  -> the ZIP (a valid, unexpired signature only)
 * GET /api/vault/listings also lists `packs` (the ids with a stored ZIP), so pages only offer what can be delivered.
 */
import { authorised } from './vault.js';
import { stripe, hmac } from './stripe.js';
import { bump } from './api/stats.js';
import { alertOwner, isPastOrder, isRefunded, REFUNDED, sendOrderEmail } from './orderMail.js';
import { IMAGE_PACK_PREFIX, getImagePack } from '../src/shared/config/imagePacks.js';
import { getShopProduct } from '../src/shared/config/shopProducts.js';
import { getLibraryPack } from '../src/shared/config/libraryPacks.js';
import { ASSETS } from '../src/pages/vault/vaultCatalog.js';

async function recordPackDownload(env, { item, name, category, statMetric }) {
  try {
    const ops = [];
    if (statMetric) ops.push(bump(env, statMetric));
    if (env.USAGE) {
      const stub = env.USAGE.get(env.USAGE.idFromName('site'));
      ops.push(stub.fetch('https://usage/hit', {
        method: 'POST',
        body: JSON.stringify({ kind: 'item_download', item, name, category }),
      }));
    }
    if (ops.length) await Promise.allSettled(ops);
  } catch { /* counting must never break a download */ }
}

export const PACK_LINK = 'https://buy.stripe.com/5kQ4gzcTT9vO6rXfZzaVa07';
export const PACK_LINK_ID = 'plink_1UeH6nDI4yFTZUk4lm1SyRvO';
export const PACK_PENCE = 300; // £3.00, before any tax Stripe adds
const TTL_MS = 24 * 3600 * 1000;
const ID = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const SESSION = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;
const MAX_PACK = 100 * 1024 * 1024; // a Worker request body tops out at 100 MB
const keyOf = (id) => `packs/${id}.zip`;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const secretOf = (env) => env.LICENSE_SECRET || env.STRIPE_SECRET_KEY || env.API_ADMIN_KEY || '';

/** A download link for one pack, good until `exp` (ms). */
async function signed(env, id, exp, order) {
  const sig = await hmac(secretOf(env), `pack:${id}:${exp}:${order}`);
  return `/api/vault/pack-download?${new URLSearchParams({ id, exp: String(exp), order, sig })}`;
}

/** The ids with a ZIP in the bucket (for the listings). */
export async function packIds(env) {
  if (!env.PACKS) return [];
  const ids = [];
  let cursor;
  do {
    const page = await env.PACKS.list({ prefix: 'packs/', cursor });
    for (const o of page.objects) { const m = /^packs\/([a-z0-9-]+)\.zip$/.exec(o.key); if (m) ids.push(m[1]); }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return ids;
}

async function putPack(request, env, url) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  if (!env.PACKS) return json({ error: 'The pack bucket (PACKS) is not bound' }, 503);
  const id = url.searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'id: lower-case letters, digits and dashes' }, 400);
  const size = Number(request.headers.get('Content-Length') || 0);
  if (size > MAX_PACK) return json({ error: 'Over 100 MB' }, 413);
  const name = String(url.searchParams.get('name') || id).replace(/[^\w .-]+/g, '').trim().slice(0, 60) || id;
  const obj = await env.PACKS.put(keyOf(id), request.body, {
    httpMetadata: { contentType: 'application/zip' },
    customMetadata: { name, at: new Date().toISOString() },
  });
  return json({ ok: true, id, bytes: obj?.size ?? size });
}

/**
 * A pack over the 100 MB a Worker request can carry, sent in pieces (2 Dec 2026, user: "habitat didnt push the robot
 * arm pack to the website says coming soon why" - its ZIP was 156 MB). R2 multipart upload: start, PUT each piece
 * (every piece but the last the same size, at least 5 MB), then complete with the piece list. The ZIP only appears
 * at packs/<id>.zip, and so in `packs`, once complete succeeds.
 */
async function packPart(request, env, url) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  if (!env.PACKS) return json({ error: 'The pack bucket (PACKS) is not bound' }, 503);
  const id = url.searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'id: lower-case letters, digits and dashes' }, 400);
  const action = url.searchParams.get('action') || '';
  const uploadId = url.searchParams.get('upload') || '';
  if (request.method === 'POST' && action === 'start') {
    const name = String(url.searchParams.get('name') || id).replace(/[^\w .-]+/g, '').trim().slice(0, 60) || id;
    const up = await env.PACKS.createMultipartUpload(keyOf(id), {
      httpMetadata: { contentType: 'application/zip' },
      customMetadata: { name, at: new Date().toISOString() },
    });
    return json({ ok: true, upload: up.uploadId });
  }
  if (!uploadId) return json({ error: 'upload needed' }, 400);
  const up = env.PACKS.resumeMultipartUpload(keyOf(id), uploadId);
  if (request.method === 'PUT') {
    const part = Number(url.searchParams.get('part'));
    if (!Number.isInteger(part) || part < 1 || part > 10000) return json({ error: 'part: 1-10000' }, 400);
    const size = Number(request.headers.get('Content-Length') || 0);
    if (size > MAX_PACK) return json({ error: 'A piece must be under 100 MB' }, 413);
    const done = await up.uploadPart(part, request.body);
    return json({ ok: true, part: done.partNumber, etag: done.etag });
  }
  if (request.method === 'POST' && action === 'complete') {
    const body = await request.json().catch(() => ({}));
    const parts = Array.isArray(body.parts) ? body.parts.map((p) => ({ partNumber: Number(p.part), etag: String(p.etag) })) : [];
    if (!parts.length) return json({ error: 'parts needed' }, 400);
    const obj = await up.complete(parts.sort((a, b) => a.partNumber - b.partNumber));
    return json({ ok: true, id, bytes: obj?.size ?? 0 });
  }
  if (request.method === 'POST' && action === 'abort') {
    await up.abort().catch(() => {});
    return json({ ok: true });
  }
  return json({ error: 'Unknown pack-part action' }, 400);
}

/** Checks a Stripe Checkout Session for a pack and hands back the signed link. */
async function purchase(request, env, url) {
  const sessionId = url.searchParams.get('session_id') || '';
  if (!SESSION.test(sessionId)) return json({ ok: false, error: 'That link is missing its payment reference.' }, 400);
  // A session already checked needs only the refund check, and works without it if Stripe is down.
  if (await isRefunded(env, sessionId)) return json(REFUNDED, 410);
  const cached = env.TRIALS ? await env.TRIALS.get(`packsession:${sessionId}`, 'json').catch(() => null) : null;
  let id = cached?.id;
  let name = cached?.name;
  if (cached && await isRefunded(env, sessionId, await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent.latest_charge`).catch(() => null))) return json(REFUNDED, 410);
  if (!id) {
    let s;
    try { s = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent.latest_charge`); } catch (e) { return json({ ok: false, error: `Stripe: ${e.message}` }, 502); }
    const link = typeof s.payment_link === 'string' ? s.payment_link : s.payment_link?.id;
    if (link !== PACK_LINK_ID) return json({ ok: false, error: 'That payment was not for a character pack.' }, 403);
    const pence = Number(s.amount_subtotal ?? s.amount_total);
    if (String(s.currency).toLowerCase() !== 'gbp' || pence !== PACK_PENCE) return json({ ok: false, error: 'That payment does not match the pack price.' }, 403);
    if (s.payment_status !== 'paid') return json({ ok: false, pending: true, error: 'Stripe has not confirmed the payment yet.' }, 202);
    if (await isRefunded(env, sessionId, s)) return json(REFUNDED, 410);
    id = String(s.client_reference_id || '');
    if (!ID.test(id)) return json({ ok: false, error: 'The payment does not say which character it was for. Reply to your Stripe receipt and we will send the pack.' }, 409);
    // SEC-02: The £3 payment link may only unlock £3 character/colouring packs, never £5 AI image packs, Studio orders, or higher-priced packs.
    if (id.startsWith(IMAGE_PACK_PREFIX) || getImagePack(id) || getShopProduct(id)) {
      return json({ ok: false, error: 'That item cannot be unlocked with the £3 character pack payment link.' }, 403);
    }
    const liveListings = env.TRIALS ? await env.TRIALS.get('vault_listings', 'json').catch(() => []) : [];
    const catalogueItem = (Array.isArray(liveListings) ? liveListings.find((a) => a && a.id === id) : null)
      || ASSETS.find((a) => a && a.id === id)
      || null;
    if (catalogueItem && Number.isFinite(Number(catalogueItem.price)) && Number(catalogueItem.price) > PACK_PENCE / 100) {
      return json({ ok: false, error: 'That pack is priced higher than the £3 character pack payment link.' }, 403);
    }
    if (!env.PACKS || !(await env.PACKS.head(keyOf(id)))) {
      return json({ ok: false, id, name: id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '), error: 'Your payment went through, but this pack is not uploaded yet. Reply to your Stripe receipt and we will send it.' }, 404);
    }
    if (!catalogueItem) {
      return json({ ok: false, error: 'That pack is not an authorised £3 character pack.' }, 403);
    }
    name = catalogueItem.name || id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    if (env.TRIALS) {
      await env.TRIALS.put(`packsession:${sessionId}`, JSON.stringify({ id, name, at: Date.now() }), { expirationTtl: 400 * 86400 });
      if (s.livemode) {
        const sale = { productId: `pack:${id}`, source: 'stripe', cents: Number(s.amount_total) || 0, currency: 'GBP', at: new Date().toISOString() };
        await env.TRIALS.put(`site-sale:${sessionId}`, JSON.stringify(sale), { metadata: sale });
      }
    }
  }
  if (!env.PACKS || !(await env.PACKS.head(keyOf(id)))) return json({ ok: false, id, name, error: 'Your payment went through, but this pack is not uploaded yet. Reply to your Stripe receipt and we will send it.' }, 404);
  const exp = Date.now() + TTL_MS;
  return json({ ok: true, id, name, url: await signed(env, id, exp, sessionId), expires: exp });
}

/**
 * The webhook's side of the £3 pack link (26 Dec 2026): emails the buyer their thank-you page, so closing it loses
 * nothing. A payment that can't be matched to a pack goes to the owner. Throws if neither worked, so Stripe tries again.
 */
export async function deliverPackOrder(env, session) {
  const path = `/api/vault/purchase?session_id=${encodeURIComponent(session.id)}`;
  const url = new URL(path, 'https://www.assetbench.co.uk');
  const res = await purchase(new Request(url), env, url);
  const pack = await res.json();
  if (res.status === 502) throw new Error(pack.error); // couldn't ask Stripe
  if (pack.refunded) return { ok: true, action: 'pack_order', refunded: true };
  const to = isPastOrder(session) ? null : session.customer_details?.email;
  if (pack.ok && to && await sendOrderEmail(env, { session, to, names: [pack.name], path: `/vault/thanks?session_id=${encodeURIComponent(session.id)}` })) {
    return { ok: true, action: 'pack_order' };
  }
  const why = !pack.ok ? pack.error : isPastOrder(session) ? 'An older order came through again. The buyer was not emailed.' : 'The email to the buyer was refused. Their address is on the payment in Stripe.';
  if (!await alertOwner(env, `pack-${session.id}`, 'a £3 pack order needs you', [`Checkout: ${session.id}`, `Item: ${session.client_reference_id || 'not given'}`, why])) {
    throw new Error('the owner could not be alerted about this pack order');
  }
  return { ok: true, action: 'pack_order', needsAttention: true };
}

/** For "Your keys and orders": { names, path } of a paid £3 pack, or null. */
export async function packOrderLink(env, session) {
  if ((session?.payment_link?.id ?? session?.payment_link) !== PACK_LINK_ID || await isRefunded(env, session.id, session)) return null;
  const url = new URL(`/api/vault/purchase?session_id=${encodeURIComponent(session.id)}`, 'https://www.assetbench.co.uk');
  const pack = await (await purchase(new Request(url), env, url)).json();
  return pack.ok ? { names: [pack.name], path: `/vault/thanks?session_id=${encodeURIComponent(session.id)}` } : null;
}

async function download(request, env, url) {
  const id = url.searchParams.get('id') || '';
  const exp = Number(url.searchParams.get('exp') || 0);
  const sig = url.searchParams.get('sig') || '';
  if (!ID.test(id) || !Number.isFinite(exp) || !sig) return new Response('Bad link', { status: 400 });
  if (Date.now() > exp) return new Response('This download link has expired. Open the link from your thank-you page again for a fresh one.', { status: 410 });
  const order = url.searchParams.get('order') || '';
  const want = await hmac(secretOf(env), `pack:${id}:${exp}${order ? `:${order}` : ''}`);
  if (want.length !== sig.length || want !== sig) return new Response('Bad link', { status: 403 });
  if (order && await isRefunded(env, order)) return new Response(REFUNDED.error, { status: 410 });
  const obj = env.PACKS ? await env.PACKS.get(keyOf(id)) : null;
  if (!obj) return new Response('Not found', { status: 404 });
  const suffix = id.endsWith('-colouring-page') ? 'ColouringPage.zip' : 'GameReady.zip';
  // AI Image Packs & Character Kits download cleanly under their slug, e.g. modular-hero-kit.zip
  const isKit = Boolean(ASSETS.find((a) => a.id === id && a.kind === 'character-kit'));
  const file = (id.startsWith(IMAGE_PACK_PREFIX) || isKit || getLibraryPack(id)) ? `${id}.zip` : `${(obj.customMetadata?.name || id).replace(/[^\w.-]+/g, '_')}_${suffix}`;
  await recordPackDownload(env, {
    item: `pack:${id}`,
    name: obj.customMetadata?.name || id,
    category: id.startsWith(IMAGE_PACK_PREFIX) ? 'Image Pack' : id.endsWith('-colouring-page') ? 'Colouring Pack' : 'Paid Pack',
    statMetric: 'pack_download',
  });
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(obj.size),
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

/** Free instant-download ZIP for £0 live colouring page listings (published via Shop Agent Lister). */
async function freeDownload(request, env, url) {
  const id = url.searchParams.get('id') || '';
  if (!ID.test(id)) return new Response('Bad id', { status: 400 });
  const list = env.TRIALS ? await env.TRIALS.get('vault_listings', 'json').catch(() => []) : [];
  const item = Array.isArray(list) ? list.find((a) => a && a.id === id) : null;
  if (!item || (item.price ?? 0) !== 0) return new Response('Not a free pack', { status: 403 });
  const obj = env.PACKS ? await env.PACKS.get(keyOf(id)) : null;
  if (!obj) return new Response('Pack not found', { status: 404 });
  const suffix = id.endsWith('-colouring-page') ? 'ColouringPage.zip' : 'FreePack.zip';
  const file = `${(obj.customMetadata?.name || item.name || id).replace(/[^\w.-]+/g, '_')}_${suffix}`;
  await recordPackDownload(env, {
    item: `free-pack:${id}`,
    name: obj.customMetadata?.name || item.name || id,
    category: id.endsWith('-colouring-page') ? 'Free Colouring Page' : 'Free Pack',
    statMetric: 'free_pack_download',
  });
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(obj.size),
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}

/**
 * GET /free-files/<id>.zip|glb: the free downloads on /free-assets (30 Dec 2026). They're in the PACKS bucket under free/,
 * because the ZIPs are too many and too big for the site build. Only free/ can be reached here, never the paid packs/.
 */
export async function serveFreeFile(request, env, url) {
  const name = /^\/free-files\/([a-z0-9][a-z0-9-]*\.(?:zip|glb))$/.exec(url.pathname)?.[1];
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const obj = name && env.PACKS ? await env.PACKS[request.method === 'HEAD' ? 'head' : 'get'](`free/${name}`) : null;
  if (!obj) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return new Response(request.method === 'HEAD' ? null : obj.body, {
    headers: {
      'Content-Type': name.endsWith('.zip') ? 'application/zip' : 'model/gltf-binary',
      'Content-Length': String(obj.size),
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}

/** /api/vault/pack, /api/vault/purchase, /api/vault/pack-download, /api/vault/free-pack - or null when it isn't one of these. */
export function handlePacks(request, env, url) {
  if (url.pathname === '/api/vault/pack' && request.method === 'PUT') return putPack(request, env, url);
  if (url.pathname === '/api/vault/pack-part' && (request.method === 'POST' || request.method === 'PUT')) return packPart(request, env, url);
  if (url.pathname === '/api/vault/purchase' && request.method === 'GET') return purchase(request, env, url);
  if (url.pathname === '/api/vault/pack-download' && request.method === 'GET') return download(request, env, url);
  if (url.pathname === '/api/vault/free-pack' && request.method === 'GET') return freeDownload(request, env, url);
  return null;
}
