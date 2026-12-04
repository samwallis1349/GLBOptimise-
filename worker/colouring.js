/**
 * 🎨 ColouringStudio live gallery (Vault Artist automation -> ColouringStudio).
 *
 * Stores generated colouring pages in Cloudflare R2 (env.PACKS under `colouring-studio/<id>`)
 * with KV index `colouring_pages` (fallback to KV if R2 unavailable).
 *
 *   GET    /api/colouring/pages         -> { pages }
 *   GET    /api/colouring/file/<id>     -> image bytes (PNG / WebP)
 *   POST   /api/colouring/page          <- multipart: meta (JSON), image (PNG / WebP)  [API_ADMIN_KEY]
 *   DELETE /api/colouring/page?id=<id>  -> removes it                                  [API_ADMIN_KEY]
 */
import { authorised } from './vault.js';

const INDEX = 'colouring_pages';
const R2_PREFIX = 'colouring-studio/';
const KV_PREFIX = 'colouring_file:';
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_PAGES = 300;
const ID = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const TYPES = new Set(['image/png', 'image/webp', 'image/jpeg']);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra } });
const text = (v, n) => String(v ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, n);

async function readIndex(env) {
  try { return (await env.TRIALS.get(INDEX, 'json')) ?? []; } catch { return []; }
}

const view = (p) => ({
  id: p.id,
  name: p.name,
  prompt: p.prompt || '',
  style: p.style || 'clean',
  model: p.model || '',
  formats: Array.isArray(p.formats) ? p.formats : ['PNG'],
  at: p.at,
  src: `/api/colouring/file/${p.id}?v=${p.at}`,
});

async function putFile(env, id, buf, type) {
  if (env.PACKS) {
    await env.PACKS.put(R2_PREFIX + id, buf, { httpMetadata: { contentType: type } });
    return 'r2';
  }
  await env.TRIALS.put(KV_PREFIX + id, buf, { metadata: { type } });
  return 'kv';
}

async function getFile(env, id) {
  if (env.PACKS) {
    const obj = await env.PACKS.get(R2_PREFIX + id);
    if (obj) return { body: obj.body, type: obj.httpMetadata?.contentType };
  }
  if (env.TRIALS) {
    const { value, metadata } = await env.TRIALS.getWithMetadata(KV_PREFIX + id, 'arrayBuffer');
    if (value) return { body: value, type: metadata?.type };
  }
  return null;
}

async function delFile(env, id) {
  const ops = [];
  if (env.PACKS) ops.push(env.PACKS.delete(R2_PREFIX + id).catch(() => {}));
  if (env.TRIALS) ops.push(env.TRIALS.delete(KV_PREFIX + id).catch(() => {}));
  await Promise.all(ops);
}

async function add(request, env) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Send multipart/form-data' }, 400); }
  let meta;
  try { meta = JSON.parse(String(form.get('meta') || '{}')); } catch { return json({ error: 'meta is not JSON' }, 400); }
  const id = String(meta.id || '');
  if (!ID.test(id)) return json({ error: 'id: lower-case letters, digits and dashes' }, 400);
  const name = text(meta.name, 80);
  if (!name) return json({ error: 'name is needed' }, 400);
  const image = form.get('image');
  if (!image || typeof image === 'string' || !image.size) return json({ error: 'image (PNG/WebP/JPG) is needed' }, 400);
  if (!TYPES.has(image.type)) return json({ error: 'image must be PNG, WebP or JPEG' }, 400);
  if (image.size > MAX_BYTES) return json({ error: 'image is over 25 MB' }, 413);

  const list = (await readIndex(env)).filter((p) => p.id !== id);
  const storage = await putFile(env, id, await image.arrayBuffer(), image.type);
  const page = {
    id,
    name,
    prompt: text(meta.prompt, 240),
    style: text(meta.style, 32) || 'clean',
    model: text(meta.model, 40),
    formats: Array.isArray(meta.formats) ? meta.formats.slice(0, 8).map((f) => text(f, 16)) : ['PNG'],
    at: Date.now(),
    type: image.type,
  };
  await env.TRIALS.put(INDEX, JSON.stringify([page, ...list].slice(0, MAX_PAGES)));
  return json({ ok: true, storage, page: view(page), url: `/colouring-studio?page=${id}` });
}

async function remove(request, env, url) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'id needed' }, 400);
  const list = await readIndex(env);
  if (!list.some((p) => p.id === id)) return json({ error: 'No such page' }, 404);
  await env.TRIALS.put(INDEX, JSON.stringify(list.filter((p) => p.id !== id)));
  await delFile(env, id);
  return json({ ok: true });
}

export async function handleColouringApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!env.TRIALS) return json({ error: 'Storage is not set up' }, 503);
  const { pathname } = url;
  const method = request.method;
  if (pathname === '/api/colouring/pages' && method === 'GET') {
    return json({ pages: (await readIndex(env)).map(view) }, 200, { 'Cache-Control': 'public, max-age=30' });
  }
  const file = pathname.match(/^\/api\/colouring\/file\/([a-z0-9-]+)$/);
  if (file && (method === 'GET' || method === 'HEAD')) {
    const found = await getFile(env, file[1]);
    if (!found) return new Response('Not found', { status: 404, headers: CORS });
    return new Response(method === 'HEAD' ? null : found.body, {
      headers: { 'Content-Type': found.type || 'image/png', 'Cache-Control': 'public, max-age=86400', ...CORS },
    });
  }
  if (pathname === '/api/colouring/page' && method === 'POST') return add(request, env);
  if (pathname === '/api/colouring/page' && method === 'DELETE') return remove(request, env, url);
  return json({ error: 'Not found' }, 404);
}
