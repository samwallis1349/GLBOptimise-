/**
 * 👕 Merch Studio designs (20 Nov 2026, user: "Vault Artist ... pushing T-shirt and merchandise designs directly into
 * the website's Merch Studio tool").
 *
 * The Vault Artist (Habitat server/vaultArtist.js) sends a finished design here; the Merch Studio
 * (public/tools/mockup-studio, source in mockup-studio/) lists these first, beside its built-in designs. Live in
 * seconds, no build or deploy. Kept in the TRIALS KV namespace, like the live Vault listings (worker/vault.js):
 *   merch_designs        JSON array of { id, name, dimensions, collection, at, type }
 *   merch_file:<id>      the design picture (PNG or WebP, transparent), metadata { type }
 *
 *   GET    /api/merch/designs            -> { designs }   (public, cached 30 s; src = /api/merch/file/<id>)
 *   GET    /api/merch/file/<id>          -> the picture
 *   POST   /api/merch/design             <- multipart: design (JSON { id, name, dimensions?, collection? }), image
 *   DELETE /api/merch/design?id=<id>     -> removes it
 * POST and DELETE need the API_ADMIN_KEY secret, the same key the Vault Keeper uses.
 */
import { authorised } from './vault.js';

const INDEX = 'merch_designs';
// Designs kept in storage but not shown anywhere (homepage "Our Merchandise", Shop, Merch Studio).
// 4 Dec 2026 (user: "remove the santa from it"): 'up-r-dee1ce' is the Santa design ("R").
const HIDDEN = new Set(['up-r-dee1ce']);
const FILE = 'merch_file:';
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_DESIGNS = 200;
const ID = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const TYPES = new Set(['image/png', 'image/webp']);

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
const text = (v, n) => String(v ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, n);

async function readIndex(env) {
  try { return (await env.TRIALS.get(INDEX, 'json')) ?? []; } catch { return []; }
}
const view = (d) => ({ id: d.id, name: d.name, dimensions: d.dimensions, collection: d.collection, at: d.at, src: `/api/merch/file/${d.id}?v=${d.at}` });

async function add(request, env) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  let form;
  try { form = await request.formData(); } catch { return json({ error: 'Send multipart/form-data' }, 400); }
  let meta;
  try { meta = JSON.parse(String(form.get('design') || '{}')); } catch { return json({ error: 'design is not JSON' }, 400); }
  const id = String(meta.id || '');
  if (!ID.test(id)) return json({ error: 'id: lower-case letters, digits and dashes' }, 400);
  const name = text(meta.name, 60);
  if (!name) return json({ error: 'name is needed' }, 400);
  const image = form.get('image');
  if (!image || typeof image === 'string' || !image.size) return json({ error: 'image (PNG or WebP) is needed' }, 400);
  if (!TYPES.has(image.type)) return json({ error: 'image must be PNG or WebP' }, 400);
  if (image.size > MAX_BYTES) return json({ error: 'image is over 20 MB' }, 413);
  const list = (await readIndex(env)).filter((d) => d.id !== id);
  if (list.length >= MAX_DESIGNS) return json({ error: `Merch Mockup Generator holds ${MAX_DESIGNS} designs; remove one first` }, 409);
  await env.TRIALS.put(FILE + id, await image.arrayBuffer(), { metadata: { type: image.type } });
  const design = { id, name, dimensions: text(meta.dimensions, 40), collection: text(meta.collection, 40) || 'Vault Artist', at: Date.now(), type: image.type };
  await env.TRIALS.put(INDEX, JSON.stringify([design, ...list]));
  return json({ ok: true, design: view(design), url: `/tools/mockup-studio/?design=${id}` });
}

async function remove(request, env, url) {
  if (!(await authorised(request, env))) return json({ error: 'Unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'id needed' }, 400);
  const list = await readIndex(env);
  if (!list.some((d) => d.id === id)) return json({ error: 'No such design' }, 404);
  await env.TRIALS.put(INDEX, JSON.stringify(list.filter((d) => d.id !== id)));
  await env.TRIALS.delete(FILE + id);
  return json({ ok: true });
}

export async function handleMerchApi(request, env, url) {
  if (!env.TRIALS) return json({ error: 'Storage is not set up' }, 503);
  const { pathname } = url;
  const method = request.method;
  if (pathname === '/api/merch/designs' && method === 'GET') {
    return json({ designs: (await readIndex(env)).filter((d) => !HIDDEN.has(d.id)).map(view) }, 200, { 'Cache-Control': 'public, max-age=30' });
  }
  const file = pathname.match(/^\/api\/merch\/file\/([a-z0-9-]+)$/);
  if (file && (method === 'GET' || method === 'HEAD')) {
    const { value, metadata } = await env.TRIALS.getWithMetadata(FILE + file[1], 'arrayBuffer');
    if (!value) return new Response('Not found', { status: 404 });
    return new Response(method === 'HEAD' ? null : value, { headers: { 'Content-Type': metadata?.type || 'image/png', 'Cache-Control': 'public, max-age=86400' } });
  }
  if (pathname === '/api/merch/design' && method === 'POST') return add(request, env);
  if (pathname === '/api/merch/design' && method === 'DELETE') return remove(request, env, url);
  return json({ error: 'Not found' }, 404);
}
