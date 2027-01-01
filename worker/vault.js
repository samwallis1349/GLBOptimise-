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
import { getImagePack, imagePackDescription } from '../src/shared/config/imagePacks.js';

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
  if (out.price > 0 && Number(raw.was) > out.price) out.was = Math.min(1000, Number(raw.was)); // on sale: the price it was sold at straight before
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
  // 🗺 16 Dec 2026: watermarked gallery previews (a map pack shows every map on its page): gallery1..gallery25
  // (18 Dec 2026: 6 -> 25 for the news art packs of 25 pictures)
  const gallery = [];
  for (let n = 1; n <= 25; n++) {
    const f = form.get(`gallery${n}`);
    if (!f || typeof f === 'string' || !f.size) continue;
    if (f.size > MAX_BYTES) return json({ error: `gallery${n} is over 100 MB` }, 413);
    const name = `${listing.id}-g${gallery.length + 1}.webp`;
    put.push([name, f]);
    gallery.push(`/vault/${name}`);
  }
  let storage = 'kv';
  for (const [name, f] of put) storage = await putFile(env, name, await f.arrayBuffer(), TYPES[name.split('.').pop()]);
  const version = Date.now();
  if (put.some(([n]) => n.endsWith('.glb'))) listing.model = `/vault/models/${listing.id}.glb`;
  else delete listing.model;
  if (put.some(([n]) => n.endsWith('-master.webp'))) listing.master = `/vault/${listing.id}-master.webp`;
  if (gallery.length) listing.gallery = gallery;
  else delete listing.gallery;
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
  await Promise.all([`${id}.webp`, `${id}-sm.webp`, `${id}-master.webp`, `models/${id}.glb`, ...[1, 2, 3, 4, 5, 6].map((n) => `${id}-g${n}.webp`)].map((n) => deleteFile(env, n)));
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

const SITE_ORIGIN = 'https://www.assetbench.co.uk';
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function isTestingListing(item) {
  if (!item) return true;
  if (item.testing === true || item.liveEnabled === false || item.defaultLiveEnabled === false) return true;
  if (String(item.status || '').toLowerCase() === 'testing') return true;
  if (/\btesting\b/i.test(String(item.name || ''))) return true;
  return false;
}

function setHeadMeta(html, attr, key, val) {
  const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`, 'i');
  return re.test(html) ? html.replace(re, `$1${escHtml(val)}$2`) : html;
}

/** Build an indexable SEO HTML page from dist/index.html for a live /shop/<slug> listing (isometric map pack, art pack, etc.). */
async function renderLiveShopSeoHtml(env, request, slug, { title, description, keywords, image, price, specs = [], gallery = [], isMap = false, tags = [] }) {
  const indexRes = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url), { method: 'GET' }));
  if (!indexRes.ok) return null;
  let html = await indexRes.text();
  const canonicalUrl = `${SITE_ORIGIN}/shop/${slug}`;
  const fullImage = image.startsWith('http') ? image : `${SITE_ORIGIN}${image}`;
  const priceNum = Number(price) || 0;
  const priceLabel = priceNum === 0 ? 'Free' : `£${priceNum.toFixed(2)}`;

  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escHtml(title)}</title>`);
  html = html.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, '<meta name="robots" content="index, follow" />');
  html = html.replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/i, `$1${escHtml(canonicalUrl)}$2`);
  html = setHeadMeta(html, 'name', 'description', description);
  if (keywords) html = setHeadMeta(html, 'name', 'keywords', keywords);
  html = setHeadMeta(html, 'property', 'og:type', 'product');
  html = setHeadMeta(html, 'property', 'og:title', title);
  html = setHeadMeta(html, 'property', 'og:description', description);
  html = setHeadMeta(html, 'property', 'og:url', canonicalUrl);
  html = setHeadMeta(html, 'property', 'og:image', fullImage);
  html = setHeadMeta(html, 'name', 'twitter:card', 'summary_large_image');
  html = setHeadMeta(html, 'name', 'twitter:title', title);
  html = setHeadMeta(html, 'name', 'twitter:description', description);
  html = setHeadMeta(html, 'name', 'twitter:image', fullImage);

  const productLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: title.replace(/\s*[—|·].*$/, '').trim(),
    description,
    image: [fullImage, ...gallery.map((g) => (g.startsWith('http') ? g : `${SITE_ORIGIN}${g}`))],
    category: isMap ? '30° Isometric Game Maps' : 'Game Assets',
    brand: { '@type': 'Brand', name: 'Asset Bench' },
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: 'GBP',
      price: priceNum.toFixed(2),
      availability: 'https://schema.org/InStock',
    },
  };
  const ldJson = JSON.stringify(productLd).replace(/</g, '\\u003c');
  html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i, () => `<script type="application/ld+json">${ldJson}</script>`);

  const ssrMain = `<div id="app"><main data-prerender>
    <nav aria-label="Breadcrumb"><a href="/shop">Asset Bench Shop</a> &rsaquo; <a href="/shop?tab=${isMap ? 'maps' : 'images'}">${isMap ? 'Isometric Game Maps' : 'Asset Packs'}</a> &rsaquo; ${escHtml(title)}</nav>
    <h1>${escHtml(title.replace(/\s*·\s*Asset Bench.*$/i, ''))}</h1>
    <p><strong>${escHtml(priceLabel)}</strong> — ${escHtml(description)}</p>
    <img src="${escHtml(fullImage)}" alt="${escHtml(title)}" />
    ${specs.length ? `<h2>Specifications</h2><ul>${specs.map(([k, v]) => `<li><strong>${escHtml(k)}:</strong> ${escHtml(v)}</li>`).join('')}</ul>` : ''}
    ${isMap ? `<p>Turn your own 3D characters into matching 30° isometric &amp; pixel art sprites with <a href="/model-to-iso-sprites">Model &rarr; Isometric Sprites</a>, or animate water &amp; lights in <a href="/isometric-world-animator">Isometric World Animator</a>.</p>` : ''}
    ${tags.length ? `<p>Tags: ${tags.map(escHtml).join(', ')}</p>` : ''}
    <p><a href="/shop">Browse all 30° Isometric Game Maps on Asset Bench Shop</a></p>
  </main></div>`;
  html = html.replace(/<div id="app">[\s\S]*?<\/div>\s*(?=<script)/i, () => `${ssrMain}\n    `);

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=120',
    },
  });
}

/** /sitemap.xml: serves the built sitemap enriched dynamically with every live KV shop listing (all 30° isometric map packs!). */
export async function serveSitemap(request, env) {
  const built = await env.ASSETS.fetch(request);
  if (!built.ok || !env.TRIALS) return built;
  const xml = await built.text();
  if (!xml.includes('</urlset>')) {
    return new Response(xml, { status: built.status, headers: built.headers });
  }
  const existingLocs = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()));
  const live = (await readIndex(env)).filter((item) => item && item.id && !isTestingListing(item));
  const extra = [];
  for (const item of live) {
    const isModelOnly = Boolean(item.model) && item.cat !== 'maps';
    const path = isModelOnly ? `/vault/models/${item.id}` : `/shop/${item.id}`;
    const loc = `${SITE_ORIGIN}${path}`;
    if (existingLocs.has(loc)) continue;
    existingLocs.add(loc);
    const lastmod = item.live ? new Date(Number(item.live)).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
    const priority = item.cat === 'maps' ? '0.8' : '0.7';
    extra.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priority}</priority>\n  </url>`);
  }
  const merged = extra.length ? xml.replace('</urlset>', `${extra.join('\n')}\n</urlset>`) : xml;
  return new Response(merged, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}

/** /shop/*: serves prerendered static pages first; falls back to an indexable SEO HTML shell (200) for live listings & AI image packs. */
export async function serveShop(request, env, url) {
  const built = await env.ASSETS.fetch(request);
  if (built.status !== 404 || !['GET', 'HEAD'].includes(request.method)) return built;
  const slug = /^\/shop\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1];
  if (!slug) return built;

  const imgPack = getImagePack(slug);
  if (imgPack) {
    const seoRes = await renderLiveShopSeoHtml(env, request, slug, {
      title: `${imgPack.name} — ${imgPack.count} AI Images (£${Number(imgPack.priceGbp).toFixed(0)}) · Asset Bench Shop`,
      description: imagePackDescription(imgPack).slice(0, 160),
      keywords: `${imgPack.name}, AI art pack, game art, Asset Bench`,
      image: imgPack.cover,
      price: imgPack.priceGbp,
      isMap: false,
    });
    if (seoRes) return request.method === 'HEAD' ? new Response(null, { status: 200, headers: seoRes.headers }) : seoRes;
  }

  if (env.TRIALS) {
    const item = (await readIndex(env)).find((a) => a.id === slug && !isTestingListing(a));
    if (item) {
      const isMap = item.cat === 'maps' && item.sub === 'maps';
      const priceNum = Number(item.price) || 0;
      const priceLabel = priceNum === 0 ? 'Free' : `£${priceNum.toFixed(2)}`;
      const title = isMap
        ? `${item.name} — 30° Isometric Game Map (${priceLabel}) · Asset Bench Shop`
        : `${item.name} (${priceLabel}) · Asset Bench Shop`;
      const desc = String(item.description || item.tagline || `${item.name} — 30° true isometric edgeless game map pack ready to animate.`).slice(0, 160);
      const specs = item.specs && typeof item.specs === 'object' ? Object.entries(item.specs) : [];
      const seoRes = await renderLiveShopSeoHtml(env, request, slug, {
        title,
        description: desc,
        keywords: [
          ...(Array.isArray(item.tags) ? item.tags : []),
          ...(isMap ? ['30 degree isometric map', 'isometric game map', 'edgeless isometric map pack', '2D RPG map', 'TTRPG isometric map'] : []),
        ].join(', '),
        image: `/vault/${item.id}.webp`,
        price: priceNum,
        specs,
        gallery: Array.isArray(item.gallery) ? item.gallery : [],
        isMap,
        tags: Array.isArray(item.tags) ? item.tags : [],
      });
      if (seoRes) return request.method === 'HEAD' ? new Response(null, { status: 200, headers: seoRes.headers }) : seoRes;
    }
  }
  return built;
}
