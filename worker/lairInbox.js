/**
 * 🤖 Robot Lair -> 🛍 Shop Agent Inbox relay (6 Dec 2026).
 *
 * Every image / 8-colour action pack generated in the Robot Lair on /shop is
 * uploaded here so Habitat's Shop Agent (server/shopAgent.js) automatically
 * pulls it into its Inbox for review & 1-click publishing to /shop.
 *
 *   POST   /api/lair-inbox/submit                <- public multipart: meta (JSON), colouring (PNG/WebP/JPG), master? (PNG/WebP/JPG), zip? (ZIP)
 *   GET    /api/lair-inbox/items                 -> { ok, items }                [API_ADMIN_KEY]
 *   GET    /api/lair-inbox/file/<id>/<role>      -> file bytes (colouring|master|zip) [API_ADMIN_KEY]
 *   DELETE /api/lair-inbox/item?id=<id>          -> removes item & its blobs     [API_ADMIN_KEY]
 */
import { authorised } from './vault.js';

const INDEX = 'lair_inbox_items';
const R2_PREFIX = 'lair-inbox/';
const KV_PREFIX = 'lair_inbox_file:';
const RATE_PREFIX = 'lair_inbox_rl:';
const MAX_ITEMS = 80;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_BYTES = 24 * 1024 * 1024;
const MAX_PER_HOUR = 40;
const ID_RE = /^[a-z0-9](?:[a-z0-9-]{2,78}[a-z0-9])?$/;
const IMG_TYPES = new Set(['image/png', 'image/webp', 'image/jpeg']);
const ROLES = new Set(['colouring', 'master', 'zip']);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...extra },
  });

const cleanText = (v, max) => String(v ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, max);

async function readIndex(env) {
  try { return (await env.TRIALS.get(INDEX, 'json')) ?? []; } catch { return []; }
}

async function putBlob(env, id, role, buf, contentType) {
  const key = `${id}/${role}`;
  if (env.PACKS) {
    await env.PACKS.put(R2_PREFIX + key, buf, { httpMetadata: { contentType } });
    return 'r2';
  }
  await env.TRIALS.put(KV_PREFIX + key, buf, { metadata: { type: contentType } });
  return 'kv';
}

async function getBlob(env, id, role) {
  const key = `${id}/${role}`;
  if (env.PACKS) {
    const obj = await env.PACKS.get(R2_PREFIX + key);
    if (obj) return { body: obj.body, type: obj.httpMetadata?.contentType, size: obj.size };
  }
  if (env.TRIALS) {
    const { value, metadata } = await env.TRIALS.getWithMetadata(KV_PREFIX + key, 'arrayBuffer');
    if (value) return { body: value, type: metadata?.type, size: value.byteLength };
  }
  return null;
}

async function deleteItemBlobs(env, id) {
  const ops = [];
  for (const role of ROLES) {
    const key = `${id}/${role}`;
    if (env.PACKS) ops.push(env.PACKS.delete(R2_PREFIX + key).catch(() => {}));
    if (env.TRIALS) ops.push(env.TRIALS.delete(KV_PREFIX + key).catch(() => {}));
  }
  await Promise.all(ops);
}

async function checkRateLimit(request, env) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !env.TRIALS) return true;
  const hourBucket = Math.floor(Date.now() / 3_600_000);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${env.TRIAL_SALT || 'lair'}|${ip}|${hourBucket}`));
  const hash = [...new Uint8Array(digest)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
  const key = `${RATE_PREFIX}${hash}`;
  const count = Number(await env.TRIALS.get(key)) || 0;
  if (count >= MAX_PER_HOUR) return false;
  await env.TRIALS.put(key, String(count + 1), { expirationTtl: 7200 });
  return true;
}

function makeId(name) {
  const slug = String(name || 'lair-art')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'lair-art';
  const rand = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `lair-${slug}-${Date.now().toString(36)}-${rand}`.slice(0, 76).replace(/-+$/, '');
}

const toView = (item) => ({
  ...item,
  files: {
    colouring: `/api/lair-inbox/file/${item.id}/colouring`,
    ...(item.hasMaster ? { master: `/api/lair-inbox/file/${item.id}/master` } : {}),
    ...(item.hasZip ? { zip: `/api/lair-inbox/file/${item.id}/zip` } : {}),
  },
});

async function verifyTurnstileIfConfigured(request, env, token) {
  if (!env?.TURNSTILE_SECRET_KEY) return true;
  const t = String(token || request.headers.get('CF-Turnstile-Token') || '').trim();
  if (!t) return false;
  try {
    const fd = new FormData();
    fd.append('secret', env.TURNSTILE_SECRET_KEY);
    fd.append('response', t);
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) fd.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
    const data = await r.json().catch(() => null);
    return Boolean(data?.success);
  } catch {
    return false;
  }
}

async function submit(request, env) {
  if (!(await checkRateLimit(request, env))) {
    return json({ ok: false, error: 'Too many lair submissions this hour' }, 429);
  }
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: 'Send multipart/form-data' }, 400); }
  if (!(await verifyTurnstileIfConfigured(request, env, form.get('cf-turnstile-response')))) {
    return json({ ok: false, error: 'Verification required before submitting.' }, 403);
  }

  let meta = {};
  try { meta = JSON.parse(String(form.get('meta') || '{}')) || {}; } catch { meta = {}; }

  const colouring = form.get('colouring');
  if (!colouring || typeof colouring === 'string' || !colouring.size) {
    return json({ ok: false, error: 'colouring image is required' }, 400);
  }
  const colType = IMG_TYPES.has(colouring.type) ? colouring.type : 'image/png';
  if (colouring.size > MAX_IMAGE_BYTES) return json({ ok: false, error: 'colouring image is over 15 MB' }, 413);

  const master = form.get('master');
  const hasMaster = Boolean(master && typeof master !== 'string' && master.size > 0);
  if (hasMaster && master.size > MAX_IMAGE_BYTES) return json({ ok: false, error: 'master image is over 15 MB' }, 413);

  const zip = form.get('zip');
  const hasZip = Boolean(zip && typeof zip !== 'string' && zip.size > 0);
  if (hasZip && zip.size > MAX_ZIP_BYTES) return json({ ok: false, error: 'zip pack is over 24 MB' }, 413);

  const name = cleanText(meta.name || meta.sourceName, 80) || 'Robot Lair Action Colouring Page';
  const id = makeId(name);

  let storage = await putBlob(env, id, 'colouring', await colouring.arrayBuffer(), colType);
  if (hasMaster) {
    const mType = IMG_TYPES.has(master.type) ? master.type : 'image/png';
    storage = await putBlob(env, id, 'master', await master.arrayBuffer(), mType);
  }
  if (hasZip) {
    storage = await putBlob(env, id, 'zip', await zip.arrayBuffer(), 'application/zip');
  }

  const palette = Array.isArray(meta.palette)
    ? meta.palette.map((c) => cleanText(c, 16)).filter(Boolean).slice(0, 12)
    : [];
  const formats = Array.isArray(meta.formats)
    ? meta.formats.map((f) => cleanText(f, 24)).filter(Boolean).slice(0, 10)
    : [...(hasMaster ? ['8-Colour Master'] : []), 'PNG', 'SVG', ...(hasZip ? ['ZIP'] : [])];

  const record = {
    id,
    name,
    sourceName: cleanText(meta.sourceName, 80),
    source: cleanText(meta.source, 32) || 'lair-8colour',
    palette,
    uniqueColorCount: Number.isFinite(Number(meta.uniqueColorCount)) ? Math.max(0, Math.min(32, Number(meta.uniqueColorCount))) : palette.length,
    analysis: cleanText(meta.analysis, 400),
    prompt: cleanText(meta.prompt, 400),
    formats,
    hasMaster,
    hasZip,
    colouringType: colType,
    masterType: hasMaster ? (IMG_TYPES.has(master.type) ? master.type : 'image/png') : '',
    at: Date.now(),
  };

  const list = await readIndex(env);
  const next = [record, ...list];
  const evicted = next.slice(MAX_ITEMS);
  await env.TRIALS.put(INDEX, JSON.stringify(next.slice(0, MAX_ITEMS)));
  if (evicted.length) {
    await Promise.all(evicted.map((x) => deleteItemBlobs(env, x.id).catch(() => {})));
  }

  return json({ ok: true, id, storage, item: toView(record) });
}

async function listItems(request, env) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const list = await readIndex(env);
  return json({ ok: true, items: list.map(toView) });
}

async function serveFile(request, env, id, role) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  if (!ID_RE.test(id) || !ROLES.has(role)) return json({ ok: false, error: 'Invalid file request' }, 400);
  const found = await getBlob(env, id, role);
  if (!found) return new Response('Not found', { status: 404, headers: CORS });
  const fallbackType = role === 'zip' ? 'application/zip' : 'image/png';
  return new Response(request.method === 'HEAD' ? null : found.body, {
    headers: {
      'Content-Type': found.type || fallbackType,
      'Cache-Control': 'private, max-age=300',
      ...CORS,
    },
  });
}

async function removeItem(request, env, url) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  if (!ID_RE.test(id)) return json({ ok: false, error: 'Invalid id' }, 400);
  const list = await readIndex(env);
  const next = list.filter((x) => x.id !== id);
  await env.TRIALS.put(INDEX, JSON.stringify(next));
  await deleteItemBlobs(env, id);
  return json({ ok: true, removed: id });
}

export async function handleLairInboxApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!env.TRIALS) return json({ ok: false, error: 'Storage unavailable' }, 503);
  const { pathname } = url;
  if (pathname === '/api/lair-inbox/submit' && request.method === 'POST') return submit(request, env);
  if (pathname === '/api/lair-inbox/items' && request.method === 'GET') return listItems(request, env);
  if (pathname === '/api/lair-inbox/item' && request.method === 'DELETE') return removeItem(request, env, url);
  const m = pathname.match(/^\/api\/lair-inbox\/file\/([a-z0-9-]+)\/(colouring|master|zip)$/);
  if (m && (request.method === 'GET' || request.method === 'HEAD')) return serveFile(request, env, m[1], m[2]);
  return json({ ok: false, error: 'Not found' }, 404);
}
