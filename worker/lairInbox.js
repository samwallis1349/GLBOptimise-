/**
 * 🤖 Robot Lair -> 🛍 Shop Agent Inbox relay (6 Dec 2026).
 *
 * Until 26 Dec 2026 every picture made in the Robot Lair was saved here without asking. That has stopped: nothing new
 * is accepted. What's left lets the owner look at, and delete, what was saved before.
 *
 *   POST   /api/lair-inbox/submit                -> 410, stores nothing
 *   GET    /api/lair-inbox/items                 -> { ok, items }                [API_ADMIN_KEY]
 *   GET    /api/lair-inbox/file/<id>/<role>      -> file bytes (colouring|master|zip) [API_ADMIN_KEY]
 *   DELETE /api/lair-inbox/item?id=<id>          -> removes item & its blobs     [API_ADMIN_KEY]
 */
import { authorised } from './vault.js';

const INDEX = 'lair_inbox_items';
const R2_PREFIX = 'lair-inbox/';
const KV_PREFIX = 'lair_inbox_file:';
const ID_RE = /^[a-z0-9](?:[a-z0-9-]{2,78}[a-z0-9])?$/;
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

async function readIndex(env) {
  try { return (await env.TRIALS.get(INDEX, 'json')) ?? []; } catch { return []; }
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

const toView = (item) => ({
  ...item,
  files: {
    colouring: `/api/lair-inbox/file/${item.id}/colouring`,
    ...(item.hasMaster ? { master: `/api/lair-inbox/file/${item.id}/master` } : {}),
    ...(item.hasZip ? { zip: `/api/lair-inbox/file/${item.id}/zip` } : {}),
  },
});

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
  // Pages opened before this change may still try to send their pictures: refuse, and store nothing.
  if (pathname === '/api/lair-inbox/submit') return json({ ok: false, error: 'Pictures are no longer collected' }, 410);
  if (pathname === '/api/lair-inbox/items' && request.method === 'GET') return listItems(request, env);
  if (pathname === '/api/lair-inbox/item' && request.method === 'DELETE') return removeItem(request, env, url);
  const m = pathname.match(/^\/api\/lair-inbox\/file\/([a-z0-9-]+)\/(colouring|master|zip)$/);
  if (m && (request.method === 'GET' || request.method === 'HEAD')) return serveFile(request, env, m[1], m[2]);
  return json({ ok: false, error: 'Not found' }, 404);
}
