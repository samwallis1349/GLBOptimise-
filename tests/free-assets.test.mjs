import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { FREE_PACKS, LIBRARY, LIBRARY_PATHS, PAID_PACKS } from '../src/pages/assets/librarySeo.js';
import { LIBRARY_PACKS } from '../src/shared/config/libraryPacks.js';
import { pageSeo } from '../src/shared/config/seo.js';
import { handleBasketApi } from '../worker/basketCheckout.js';
import { handlePacks, serveFreeFile } from '../worker/packs.js';

const pub = (p) => existsSync(new URL(`../public${p}`, import.meta.url));

test('every free model has its viewer file, pictures, maker, original and licence', () => {
  assert.equal(LIBRARY.length, 133);
  for (const m of LIBRARY) {
    for (const f of [m.model, `/vault/${m.id}.webp`, `/vault/${m.id}-sm.webp`]) assert.ok(pub(f), f);
    assert.ok(m.download === `/free-files/${m.id}.glb` || pub(m.download), m.download);
    assert.ok(m.source.by && m.source.licence === 'CC0' && /^https:\/\/(polyhaven\.com\/a|opengameart\.org\/content)\//.test(m.source.url), m.id);
  }
});

test('every free pack has a picture or sound samples, a maker and its original', () => {
  assert.equal(FREE_PACKS.length, 189);
  for (const p of FREE_PACKS) {
    assert.ok(p.by && /^https:\/\//.test(p.url) && p.files.length, p.id);
    for (const f of p.samples ? p.samples.map((s) => s.file) : [`${p.id}.webp`]) assert.ok(pub(`/packs/${f}`), f);
  }
});

test('every library page has its own address and title', () => {
  assert.equal(new Set(LIBRARY_PATHS).size, LIBRARY_PATHS.length);
  const titles = LIBRARY_PATHS.map((p) => { const s = pageSeo(p); assert.ok(s.url.endsWith(p) && s.description && s.title, p); return s.title; });
  assert.ok(new Set(titles).size > titles.length - 4, `${titles.length - new Set(titles).size} repeated titles`);
});

test('every pack on sale credits a maker and links an original for everything inside', () => {
  assert.equal(PAID_PACKS.length, 11);
  assert.ok(!LIBRARY_PACKS.some((p) => p.id === 'isometric-city-pack'));
  for (const p of PAID_PACKS) {
    assert.ok([3, 5].includes(p.price) && pub(`/packs/${p.id}-cover.webp`), p.id);
    for (const i of p.items) { assert.ok(i.by && /^https:\/\//.test(i.url) && i.files > 0, `${p.id}: ${i.name}`); if (i.pic) assert.ok(pub(i.pic), i.pic); }
  }
});

test('the paid ZIPs and unapproved scripts are not in the site build', () => {
  for (const p of LIBRARY_PACKS) assert.ok(!pub(`/packs/${p.id}.zip`), p.id);
  for (const d of ['/python-scripts', '/paid', '/free-files']) assert.ok(!pub(d), d);
});

function shop() {
  const kv = new Map(); let sent; const store = new Map();
  const env = {
    STRIPE_SECRET_KEY: 'sk_test_fake', LICENSE_SECRET: 'x',
    TRIALS: { get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); } },
    PACKS: { head: async (k) => (store.has(k) ? { size: store.get(k).length } : null), get: async (k) => (store.has(k) ? { size: store.get(k).length, body: store.get(k) } : null) },
    fetch: async (url, init) => {
      if (init?.method === 'POST') { sent = new URLSearchParams(init.body); return Response.json({ id: 'cs_test_library1234567890', url: 'https://checkout.stripe.com/c/pay/x' }); }
      return Response.json({ id: 'cs_test_library1234567890', payment_status: 'paid', livemode: false, amount_total: 1, currency: 'gbp', metadata: { source: 'shop_basket', basket_ref: sent.get('metadata[basket_ref]') } });
    },
  };
  return { env, store, sent: () => sent };
}

test('a pack is charged at its own price, needs the tick, and delivers only its ZIP', async () => {
  for (const p of LIBRARY_PACKS) {
    const { env, store, sent } = shop();
    store.set(`packs/${p.id}.zip`, 'the paid zip');
    const buy = (body) => { const req = new Request('https://www.assetbench.co.uk/api/basket/checkout', { method: 'POST', body: JSON.stringify(body) }); return handleBasketApi(req, env, new URL(req.url)); };
    assert.equal((await buy({ items: [{ id: p.id }] })).status, 400);
    const r = await (await buy({ items: [{ id: p.id, qty: 9, price: 0 }], digitalConsent: true })).json();
    assert.equal(r.totalPence, p.price * 100, p.id);
    assert.equal(sent().get('line_items[0][price_data][unit_amount]'), String(p.price * 100));
    assert.equal(sent().get('line_items[0][price_data][product_data][name]'), p.name);
    const u = new URL('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_library1234567890');
    const { items } = await (await handleBasketApi(new Request(u), env, u)).json();
    const link = new URL(items[0].downloadUrl, u);
    const file = await handlePacks(new Request(link), env, link);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('Content-Disposition'), `attachment; filename="${p.id}.zip"`);
    link.searchParams.set('sig', 'f'.repeat(64));
    assert.equal((await handlePacks(new Request(link), env, link)).status, 403);
  }
});

test('/free-files serves free downloads and can never reach a paid pack', async () => {
  const { env, store } = shop();
  store.set('free/flame02-free-pack.zip', 'free'); store.set('packs/furniture-3d-pack.zip', 'paid');
  const get = (path, method = 'GET') => { const u = new URL(`https://www.assetbench.co.uk${path}`); return serveFreeFile(new Request(u, { method }), env, u); };
  const ok = await get('/free-files/flame02-free-pack.zip');
  assert.equal(ok.status, 200); assert.equal(await ok.text(), 'free'); assert.equal(ok.headers.get('Content-Length'), '4');
  assert.equal((await get('/free-files/flame02-free-pack.zip', 'HEAD')).status, 200);
  for (const bad of ['/free-files/furniture-3d-pack.zip', '/free-files/../packs/furniture-3d-pack.zip', '/free-files/%2e%2e%2fpacks%2ffurniture-3d-pack.zip', '/free-files/packs/furniture-3d-pack.zip', '/free-files/']) assert.equal((await get(bad)).status, 404, bad);
  assert.equal((await get('/free-files/flame02-free-pack.zip', 'POST')).status, 405);
});
