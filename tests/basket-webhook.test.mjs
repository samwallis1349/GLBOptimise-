import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import worker from '../worker/index.js';

const SECRET = 'whsec_test';
/** Set up like the live site: no database, and only the sign-in email key. `mail` answers Resend. */
function site({ mail = () => 200, zip = true, extra = {} } = {}) {
  const m = new Map();
  const sent = [];
  const env = {
    TRIALS: { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } },
    PACKS: { head: async () => (zip ? { size: 1 } : null) },
    STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: SECRET, AUTH_RESEND_API_KEY: 're_test',
    fetch: async (url, init) => {
      if (String(url).startsWith('https://api.resend.com/')) {
        const email = { ...JSON.parse(init.body), id: init.headers['Idempotency-Key'] };
        const status = mail(email);
        if (status === 200) sent.push(email);
        return Response.json({}, { status });
      }
      return Response.json({ error: { message: 'No such thing' } }, { status: 404 });
    },
    ...extra,
  };
  return { env, sent, m };
}
const REF = 'b5b0f7c2-0000-4000-8000-000000000001';
const basket = (items) => JSON.stringify({ ref: REF, paidItems: items ?? [{ id: 'funny-tinkerer', kind: 'pack', name: 'Funny Tinkerer', unitPence: 250, qty: 1 }], freeItems: [], totalPence: 250, email: '', createdAt: '2026-12-21T16:23:45.066Z' });
/** The same shape as the real £2.50 event that was answered with "ignored". */
const event = (over = {}) => ({
  id: 'evt_basket', type: 'checkout.session.completed', livemode: true, created: 1797870240,
  data: { object: { id: 'cs_live_basket1234567890', object: 'checkout.session', mode: 'payment', payment_status: 'paid', livemode: true, amount_total: 250, currency: 'gbp', customer_details: { email: 'buyer@example.com' }, metadata: { source: 'shop_basket', basket_ref: REF, item_count: '1' }, ...over } },
});
const post = (env, e) => {
  const body = JSON.stringify(e);
  const t = Math.floor(Date.now() / 1000);
  const sig = `t=${t},v1=${crypto.createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex')}`;
  return worker.fetch(new Request('https://www.assetbench.co.uk/api/stripe/webhook', { method: 'POST', body, headers: { 'Stripe-Signature': sig } }), env, { waitUntil() {} });
};
const quiet = (t) => { const logs = []; for (const k of ['warn', 'error']) t.mock.method(console, k, (...a) => logs.push(a.join(' '))); return logs; };

test('a paid £2.50 basket is delivered and emailed by the webhook, though the buyer never saw the thank-you page', async () => {
  const { env, sent, m } = site();
  m.set(`basket:${REF}`, basket());
  const res = await post(env, event());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, action: 'basket_order' });
  assert.equal(sent.length, 1, 'the buyer is emailed, and the owner is not bothered');
  assert.deepEqual(sent[0].to, ['buyer@example.com']);
  assert.match(sent[0].text, /You paid £2\.50/);
  assert.match(sent[0].text, /https:\/\/www\.assetbench\.co\.uk\/basket\/thanks\?session_id=cs_live_basket1234567890/);
  assert.ok(m.has('site-sale:basket:cs_live_basket1234567890'), 'the sale is counted');

  await post(env, event());
  await post(env, { ...event(), id: 'evt_basket_again' });
  assert.equal(sent.length, 1, 'repeats never send a second email');
});

test('the link in that email gives a working download', async () => {
  const { env, sent, m } = site();
  m.set(`basket:${REF}`, basket());
  await post(env, event());
  const link = new URL(/https:\S+/.exec(sent[0].text)[0]);
  const resend = env.fetch;
  env.fetch = async (url, init) => (String(url).includes('/checkout/sessions/cs_live_basket') ? Response.json(event().data.object) : resend(url, init));
  const got = await (await worker.fetch(new Request(`${link.origin}/api/basket/result${link.search}`), env, { waitUntil() {} })).json();
  assert.equal(got.paid, true);
  assert.match(got.items[0].downloadUrl, /^\/api\/vault\/pack-download\?id=funny-tinkerer&exp=\d+&order=cs_live_basket1234567890&sig=/);
});

test('a paid basket we have no record of is retried, logged and the owner is told once', async (t) => {
  const logs = quiet(t);
  const { env, sent } = site();
  assert.equal((await post(env, event())).status, 500);
  assert.equal((await post(env, event())).status, 500, 'not marked as handled, so Stripe keeps trying');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ['sam@assetbench.co.uk']);
  assert.match(sent[0].text, /cs_live_basket1234567890/);
  assert.ok(logs.some((l) => l.includes('PAID ORDER NEEDS ATTENTION')));
  assert.doesNotMatch(logs.join('\n'), /buyer@example\.com/, 'no customer details in the log');
});

test('if the email service is down the order fails loudly, then goes through on the retry', async (t) => {
  quiet(t);
  let up = false;
  const { env, sent, m } = site({ mail: () => (up ? 200 : 503) });
  m.set(`basket:${REF}`, basket());
  assert.equal((await post(env, event())).status, 500);
  up = true;
  assert.equal((await post(env, event())).status, 200);
  assert.deepEqual(sent.map((x) => x.to[0]), ['buyer@example.com']);
});

test('with no email key at all, a paid basket is still not marked as handled', async (t) => {
  quiet(t);
  const { env, m } = site({ extra: { AUTH_RESEND_API_KEY: undefined } });
  m.set(`basket:${REF}`, basket());
  assert.equal((await post(env, event())).status, 500);
  assert.equal(m.has('stripe-event:evt_basket'), false);
});

test('a refused address, a missing file or something to post by hand alerts the owner', async (t) => {
  quiet(t);
  const refused = site({ mail: (e) => (e.to[0] === 'buyer@example.com' ? 422 : 200) });
  refused.m.set(`basket:${REF}`, basket());
  assert.equal((await post(refused.env, event())).status, 500, 'Stripe tries again');
  assert.equal((await post(refused.env, event())).status, 500);
  assert.equal(refused.sent.filter((x) => /needs you/.test(x.subject)).length, 1, 'the owner is told once');
  assert.match(refused.sent[0].text, /email to the buyer was refused/);

  const other = site({ zip: false });
  other.m.set(`basket:${REF}`, basket([{ id: 'map-one', kind: 'pack', name: 'Map One', unitPence: 250, qty: 1, zipOnly: true }, { id: 'mug', kind: 'merch', name: 'Bench Mug', unitPence: 1500, qty: 2 }]));
  assert.equal((await post(other.env, event())).status, 200);
  const alert = other.sent.find((x) => x.to[0] === 'sam@assetbench.co.uk');
  assert.match(alert.text, /No download file for: Map One/);
  assert.match(alert.text, /by hand: 2 × Bench Mug/);
});

test('money for something we do not recognise is never ignored quietly', async (t) => {
  quiet(t);
  const { env, sent } = site();
  const res = await post(env, event({ metadata: {}, id: 'cs_live_mystery1234567' }));
  assert.deepEqual(await res.json(), { ok: true, action: 'needs_attention' });
  assert.match(sent[0].subject, /not recognised/);
  const free = await post(env, { ...event({ metadata: {}, amount_total: 0 }), id: 'evt_free' });
  assert.equal((await free.json()).ignored, 'nothing was paid');

  const broken = site({ mail: () => 500 });
  assert.equal((await post(broken.env, event({ metadata: {} }))).status, 500, 'if the alert cannot go, Stripe tries again');
});

test('a new tool key and a monthly subscription are both made and emailed without the thank-you page', async () => {
  const { env, sent, m } = site();
  const buy = (id, metadata, extra = {}) => ({ ...event({ id, metadata, payment_intent: `pi_${id}`, customer: `cus_${id}`, ...extra }), id: `evt_${id}` });
  assert.equal((await (await post(env, buy('cs_live_tool12345678', { plan: 'tool', tool: 'reduce-polys', licence_ref: 'r1' }))).json()).action, 'licence');
  assert.equal((await (await post(env, buy('cs_live_month1234567', { plan: 'fullaccess', licence_ref: 'r2' }, { mode: 'subscription', subscription: 'sub_1' }))).json()).action, 'licence');
  assert.equal(sent.length, 2);
  for (const mail of sent) { assert.equal(mail.subject, 'Your Asset Bench licence key'); assert.match(mail.from, /@mail\.assetbench\.co\.uk>/); }
  const key = m.get('licsub:sub_1');
  const status = () => JSON.parse(m.get(`lic:${key}`)).status;
  assert.equal(status(), 'active');
  await post(env, { id: 'evt_end', type: 'customer.subscription.deleted', livemode: true, created: 1797870999, data: { object: { id: 'sub_1', status: 'canceled' } } });
  assert.equal(status(), 'inactive', 'ending the subscription ends the key');
});

const LINK = 'plink_1UeH6nDI4yFTZUk4lm1SyRvO';
test('the £3 pack link: the buyer is emailed their download page, and an unknown pack goes to the owner', async (t) => {
  quiet(t);
  const { env, sent, m } = site();
  m.set('vault_listings', JSON.stringify([{ id: 'brass-knight', name: 'Brass Knight', price: 3 }]));
  const paid = (id, item) => event({ id, payment_link: LINK, client_reference_id: item, amount_total: 300, amount_subtotal: 300, metadata: {} });
  const mail = env.fetch;
  env.fetch = async (url, init) => (String(url).includes('/checkout/sessions/cs_live_packgood') ? Response.json(paid('cs_live_packgood123456', 'brass-knight').data.object)
    : String(url).includes('/checkout/sessions/cs_live_packbad') ? Response.json(paid('cs_live_packbad1234567', '').data.object) : mail(url, init));
  assert.equal((await (await post(env, { ...paid('cs_live_packgood123456', 'brass-knight'), id: 'evt_p1' })).json()).action, 'pack_order');
  assert.match(sent[0].text, /Brass Knight[^]*\/vault\/thanks\?session_id=cs_live_packgood123456/);
  assert.equal((await (await post(env, { ...paid('cs_live_packbad1234567', ''), id: 'evt_p2' })).json()).needsAttention, true);
  assert.deepEqual(sent[1].to, ['sam@assetbench.co.uk']);
});

test('a made-to-order buyer is emailed their order link, once', async (t) => {
  quiet(t);
  const { env, sent, m } = site();
  const { handleShopOrdersApi } = await import('../worker/shopOrders.js');
  const id = 'AB-TEST0001-ABCDEF12';
  const { readFileSync } = await import('node:fs');
  const prefix = /const ORDER\w* = '([^']+)'/.exec(readFileSync(new URL('../worker/shopOrders.js', import.meta.url), 'utf8'))[1];
  m.set(`${prefix}${id}`, JSON.stringify({ orderId: id, nonce: 'abc', productName: 'Icon set', customerEmail: 'buyer@example.com', status: 'awaiting_payment', inputFiles: [], deliverables: [] }));
  const e = event({ id: 'cs_live_studio12345678', metadata: { kind: 'shop_order', orderId: id } });
  assert.equal((await post(env, { ...e, id: 'evt_s1' })).status, 200);
  await post(env, { ...e, id: 'evt_s2' });
  assert.equal(sent.length, 1);
  const link = new URL(/https:\S+/.exec(sent[0].text)[0]);
  const url = new URL(`https://www.assetbench.co.uk/api/shop-orders/status?orderId=${link.searchParams.get('order')}&token=${link.searchParams.get('token')}`);
  assert.equal((await handleShopOrdersApi(new Request(url), env, url)).status, 200, 'the emailed link opens the order');
});
