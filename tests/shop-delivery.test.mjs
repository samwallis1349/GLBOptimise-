import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';

const SECRET = 'whsec_test';
const CS = 'cs_live_basket1234567890';
const REF = 'b5b0f7c2-0000-4000-8000-000000000001';
const PACK = { id: 'funny-tinkerer', kind: 'pack', name: 'Funny Tinkerer', unitPence: 250, qty: 1 };
const MUG = { id: 'mug', kind: 'merch', name: 'Bench Mug', unitPence: 1500, qty: 2 };
const STUDIO = { id: 'icon-set', kind: 'studio', name: 'Icon set', unitPence: 1000, qty: 1 };
const after = Date.UTC(2026, 11, 27) / 1000;

function site(items = [PACK], { mail = () => 200 } = {}) {
  const m = new Map([[`basket:${REF}`, JSON.stringify({ ref: REF, paidItems: items, freeItems: [], totalPence: 250, email: 'buyer@example.com' })]]);
  const sent = [];
  const sessions = [];
  const env = {
    TRIALS: { async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } },
    PACKS: { head: async () => ({ size: 3 }), get: async () => ({ size: 3, body: 'zip', httpEtag: '"x"', writeHttpMetadata() {} }) },
    STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: SECRET, AUTH_RESEND_API_KEY: 're_test',
    fetch: async (url, init) => {
      const u = new URL(url);
      if (u.host === 'api.resend.com') {
        const e = { ...JSON.parse(init.body), id: init.headers['Idempotency-Key'] };
        const status = mail(e);
        if (status === 200) sent.push(e);
        return Response.json({}, { status });
      }
      if (u.pathname === '/v1/checkout/sessions') return Response.json({ data: sessions });
      const one = sessions.find((s) => u.pathname === `/v1/checkout/sessions/${s.id}`);
      return one ? Response.json(one) : Response.json({ error: { message: 'No such thing' } }, { status: 404 });
    },
  };
  const order = (over = {}) => { const s = { id: CS, object: 'checkout.session', mode: 'payment', created: after, payment_status: 'paid', payment_intent: 'pi_1', livemode: true, amount_total: 250, currency: 'gbp', customer_details: { email: 'buyer@example.com' }, metadata: { source: 'shop_basket', basket_ref: REF }, ...over }; sessions.splice(0, 9, s); return s; };
  const post = async (type, object, id = `evt_${type}`) => {
    const body = JSON.stringify({ id, type, livemode: true, created: after, data: { object } });
    const t = Math.floor(Date.now() / 1000);
    const sig = `t=${t},v1=${crypto.createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}`;
    return worker.fetch(new Request('https://www.assetbench.co.uk/api/stripe/webhook', { method: 'POST', body, headers: { 'Stripe-Signature': sig } }), env, { waitUntil() {} });
  };
  const get = (path, init) => worker.fetch(new Request(`https://www.assetbench.co.uk${path}`, init), env, { waitUntil() {} });
  const again = (email) => get('/api/licence/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  return { env, m, sent, sessions, order, post, get, again };
}
const DONE = 'checkout.session.completed';
const quiet = (t) => { for (const k of ['warn', 'error']) t.mock.method(console, k, () => {}); };
const toBuyer = (s) => s.sent.filter((e) => e.to[0] === 'buyer@example.com');
const toOwner = (s) => s.sent.filter((e) => e.to[0] === 'sam@assetbench.co.uk');

test('closed page: the paid order is saved without the buyer’s email, and still opens after the basket has expired', async () => {
  const s = site();
  assert.equal((await s.post(DONE, s.order())).status, 200);
  assert.equal(toBuyer(s).length, 1);
  assert.match(toBuyer(s)[0].from, /<orders@mail\.assetbench\.co\.uk>/);
  assert.match(toBuyer(s)[0].text, /works for 24 hours\. Open the page again/);
  assert.doesNotMatch(s.m.get(`basket-order:${CS}`), /buyer@example/);
  s.m.delete(`basket:${REF}`);
  const got = await (await s.get(`/api/basket/result?session_id=${CS}`)).json();
  assert.equal((await s.get(got.items[0].downloadUrl)).status, 200, 'the file downloads');
});

test('delayed payment: nothing goes out until the money arrives, then it is delivered once', async () => {
  const s = site();
  await s.post(DONE, s.order({ payment_status: 'unpaid' }));
  assert.equal(s.sent.length, 0);
  assert.equal((await s.post('checkout.session.async_payment_succeeded', s.order())).status, 200);
  await s.post('checkout.session.async_payment_succeeded', s.order(), 'evt_repeat');
  assert.equal(toBuyer(s).length, 1);
});

test('mixed basket: the buyer is emailed only the download, and the owner is told what to make', async (t) => {
  quiet(t);
  const s = site([PACK, MUG, STUDIO]);
  assert.equal((await s.post(DONE, s.order())).status, 200);
  await s.post(DONE, s.order(), 'evt_again');
  assert.equal(toBuyer(s).length, 1);
  assert.match(toBuyer(s)[0].text, /Funny Tinkerer/);
  assert.doesNotMatch(toBuyer(s)[0].text, /Bench Mug|Icon set/);
  assert.match(toBuyer(s)[0].text, /rest of your order is handled separately/);
  assert.equal(toOwner(s).length, 1);
  assert.match(toOwner(s)[0].text, /by hand: 2 × Bench Mug[^]*by hand: Icon set/);
});

test('only merchandise: the owner is alerted and no download email is sent', async (t) => {
  quiet(t);
  const s = site([MUG]);
  assert.equal((await s.post(DONE, s.order())).status, 200);
  assert.equal(toBuyer(s).length, 0);
  assert.equal(toOwner(s).length, 1);
});

test('failed email: Stripe is asked to retry, the owner is told, and the retry delivers once', async (t) => {
  quiet(t);
  let bad = 422;
  const s = site([PACK], { mail: (e) => (e.to[0] === 'buyer@example.com' ? bad : 200) });
  assert.equal((await s.post(DONE, s.order())).status, 500);
  assert.ok(toOwner(s).length);
  bad = 503;
  assert.equal((await s.post(DONE, s.order())).status, 500);
  bad = 200;
  assert.equal((await s.post(DONE, s.order())).status, 200);
  assert.equal((await s.post(DONE, s.order(), 'evt_later')).status, 200);
  assert.equal(toBuyer(s).length, 1);
});

test('refund: a part refund changes nothing; a full one stops the page, old links and the "email me" form', async () => {
  const s = site();
  await s.post(DONE, s.order());
  const link = (await (await s.get(`/api/basket/result?session_id=${CS}`)).json()).items[0].downloadUrl;
  await s.post('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: false }, 'evt_part');
  assert.equal((await s.get(link)).status, 200);
  assert.equal((await (await s.post('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: true }, 'evt_full')).json()).action, 'shop_refund');
  assert.equal((await s.get(link)).status, 410, 'a link made before the refund');
  const page = await s.get(`/api/basket/result?session_id=${CS}`);
  assert.equal(page.status, 410);
  assert.equal((await page.json()).refunded, true);
  await s.again('buyer@example.com');
  assert.equal(toBuyer(s).length, 1);
});

test('refund: stops downloads even if Stripe never sent the refund event, and before the order was delivered', async () => {
  const s = site();
  s.order({ payment_intent: { id: 'pi_1', latest_charge: { refunded: true } } });
  assert.equal((await s.get(`/api/basket/result?session_id=${CS}`)).status, 410);
  const early = site();
  early.order();
  await early.post('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: true });
  await early.post(DONE, early.order());
  assert.equal(early.sent.length, 0);
});

test('the order in a download link cannot be changed or removed to get round a refund', async () => {
  const s = site();
  await s.post(DONE, s.order());
  const link = (await (await s.get(`/api/basket/result?session_id=${CS}`)).json()).items[0].downloadUrl;
  const u = new URL(link, 'https://x.test');
  u.searchParams.set('order', 'cs_live_other1234567890');
  assert.equal((await s.get(u.pathname + u.search)).status, 403);
  u.searchParams.delete('order');
  assert.equal((await s.get(u.pathname + u.search)).status, 403);
});

test('"email me my keys and downloads" sends a working link only to the address that bought, and says the same either way', async () => {
  const s = site([PACK, MUG]);
  s.order({ customer_details: { email: 'Buyer@Example.com' } });
  const yes = await (await s.again('buyer@example.com')).json();
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0].text, new RegExp(`Funny Tinkerer: https://www\\.assetbench\\.co\\.uk/basket/thanks\\?session_id=${CS}`));
  assert.doesNotMatch(s.sent[0].text, /Bench Mug/);
  const no = await (await s.again('someone@else.com')).json();
  assert.deepEqual(no, yes);
  assert.equal(s.sent.length, 1);
});

test('past customers are never emailed: an old order that comes through again only alerts the owner', async (t) => {
  quiet(t);
  const s = site();
  assert.equal((await s.post(DONE, s.order({ created: Date.UTC(2026, 11, 21, 16, 23) / 1000 }))).status, 200);
  assert.equal(toBuyer(s).length, 0);
  assert.match(toOwner(s)[0].text, /older order/);
});

test('/basket/thanks is published as a real page, hidden from search', () => {
  const src = readFileSync(new URL('../scripts/seo-pages.mjs', import.meta.url), 'utf8');
  assert.match(src, /UNLISTED_ROUTES = \[[^\]]*'\/basket\/thanks'/);
});

test('a refunded £3 pack stops too, page and old link', async () => {
  const s = site();
  s.m.set('vault_listings', JSON.stringify([{ id: 'brass-knight', name: 'Brass Knight', price: 3 }]));
  const id = 'cs_live_packgood123456';
  await s.post(DONE, s.order({ id, payment_link: 'plink_1UeH6nDI4yFTZUk4lm1SyRvO', client_reference_id: 'brass-knight', amount_total: 300, amount_subtotal: 300, metadata: {} }));
  const { url } = await (await s.get(`/api/vault/purchase?session_id=${id}`)).json();
  assert.equal((await s.get(url)).status, 200);
  await s.post('charge.refunded', { id: 'ch_1', payment_intent: 'pi_1', refunded: true });
  assert.equal((await s.get(url)).status, 410);
  assert.equal((await s.get(`/api/vault/purchase?session_id=${id}`)).status, 410);
});
