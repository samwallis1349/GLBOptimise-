import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as S from '../worker/stripe.js';
import { markShopOrderPaid } from '../worker/shopOrders.js';
import { claimEvent } from '../worker/stripeEvents.js';
import { testD1 } from './helpers/d1.mjs';

const SECRET = 'whsec_test';
function kv() {
  const m = new Map();
  return { m, failPut: null, async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { if (this.failPut?.test(k)) throw new Error('KV is down'); m.set(k, v); }, async delete(k) { m.delete(k); } };
}
const envOf = (extra = {}) => ({ DB: testD1(), TRIALS: kv(), STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET, fetch: async () => Response.json({ error: { message: 'No such thing' } }, { status: 404 }), ...extra });
const sign = (body, secret = SECRET, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
const post = (env, event, { deliver, secret, body = JSON.stringify(event) } = {}) => S.handleStripeWebhook(new Request('https://x/api/stripe/webhook', { method: 'POST', body, headers: { 'Stripe-Signature': sign(body, secret) } }), env, deliver);
const status = (env, id) => env.DB.raw.prepare('SELECT status, attempts, error FROM stripe_events WHERE id = ?').get(id);
const lifetime = (id = 'cs_test_1', extra = {}) => ({ id, payment_status: 'paid', metadata: { plan: 'allaccess', licence_ref: `ref-${id}` }, payment_intent: `pi_${id}`, customer: `cus_${id}`, ...extra });
const licence = async (env, session) => env.TRIALS.get(`lic:${await S.sha256(await S.keyForSession(env, session))}`, 'json');
const quiet = (t) => { t.mock.method(console, 'warn', () => {}); t.mock.method(console, 'error', () => {}); };

test('the signature covers the exact raw bytes, and a secret pasted with a newline still works', async (t) => {
  quiet(t);
  const spaced = '{ "id": "evt_raw",\n  "type": "x.y", "note": "£ é" }';
  assert.equal((await post(envOf(), null, { body: spaced })).status, 200);
  assert.equal((await post(envOf({ STRIPE_WEBHOOK_SECRET: `${SECRET}\n` }), null, { body: spaced })).status, 200);
  const reserialised = JSON.stringify(JSON.parse(spaced));
  const r = await S.handleStripeWebhook(new Request('https://x', { method: 'POST', body: reserialised, headers: { 'Stripe-Signature': sign(spaced) } }), envOf());
  assert.equal(r.status, 400);
});

test('invalid events: wrong secret, no header, old timestamp; nothing is stored and no secret is logged', async (t) => {
  const logs = []; t.mock.method(console, 'warn', (...a) => logs.push(a.join(' ')));
  const env = envOf(); const body = '{"id":"evt_bad","type":"x"}';
  const send = (headers) => S.handleStripeWebhook(new Request('https://x', { method: 'POST', body, headers }), env);
  assert.equal((await send({ 'Stripe-Signature': sign(body, 'whsec_other') })).status, 400);
  assert.equal((await send({})).status, 400);
  assert.equal((await send({ 'Stripe-Signature': sign(body, SECRET, Math.floor(Date.now() / 1000) - 1000) })).status, 400);
  assert.equal(status(env, 'evt_bad'), undefined);
  assert.match(logs[0], /secret does not match this endpoint/);
  assert.doesNotMatch(logs.join('\n'), /whsec_/);
});

test('a test-mode event cannot unlock anything on the live site', async (t) => {
  quiet(t);
  const env = envOf({ STRIPE_SECRET_KEY: 'sk_live_x' }); const s = lifetime();
  assert.equal((await post(env, { id: 'evt_t', type: 'checkout.session.completed', livemode: false, data: { object: s } })).status, 400);
  assert.equal(await licence(env, s), null);
});

test('a repeated event is delivered once, even when both copies arrive together', async () => {
  const env = envOf(); let delivered = 0;
  const event = { id: 'evt_dup', type: 'checkout.session.completed', data: { object: { id: 'cs_test_shop', payment_status: 'paid', metadata: { kind: 'shop_order', orderId: 'o1' } } } };
  const deliver = { onShopOrderPaid: async () => { delivered += 1; await new Promise((r) => setTimeout(r, 20)); } };
  const codes = (await Promise.all([post(env, event, { deliver }), post(env, event, { deliver })])).map((r) => r.status).sort();
  assert.deepEqual(codes, [200, 409]);
  assert.deepEqual(await (await post(env, event, { deliver })).json(), { ok: true, duplicate: true });
  assert.equal(delivered, 1);
});

test('without D1 repeats are still skipped', async () => {
  const env = envOf({ DB: undefined }); let delivered = 0;
  const event = { id: 'evt_kv', type: 'checkout.session.completed', data: { object: { id: 'cs_x', payment_status: 'paid', metadata: { kind: 'shop_order', orderId: 'o1' } } } };
  for (let i = 0; i < 3; i++) await post(env, event, { deliver: { onShopOrderPaid: async () => { delivered += 1; } } });
  assert.equal(delivered, 1);
});

test('failed delivery answers 500, and the retry finishes the whole licence', async (t) => {
  quiet(t);
  for (const broken of [/^lic:/, /^licpi:/, /^apikey:/, /^licsession:/]) {
    const env = envOf(); const s = lifetime(); const event = { id: 'evt_retry', type: 'checkout.session.completed', data: { object: s } };
    env.TRIALS.failPut = broken;
    assert.equal((await post(env, event)).status, 500, String(broken));
    assert.equal(status(env, 'evt_retry').status, 'failed');
    env.TRIALS.failPut = null;
    assert.equal((await post(env, event)).status, 200);
    assert.deepEqual([status(env, 'evt_retry').status, status(env, 'evt_retry').attempts], ['done', 2]);
    const key = await S.keyForSession(env, s); const hash = await S.sha256(key);
    assert.equal((await licence(env, s)).status, 'active');
    assert.equal(await env.TRIALS.get(`licpi:${s.payment_intent}`), hash);
    assert.equal((await env.TRIALS.get(`apikey:${hash}`, 'json')).revoked, false);
  }
});

test('when Stripe cannot be asked which plan was bought, the event is retried, not dropped', async (t) => {
  quiet(t);
  const env = envOf({ fetch: async () => Response.json({ error: { message: 'down' } }, { status: 503 }) });
  assert.equal((await post(env, { id: 'evt_q', type: 'checkout.session.completed', data: { object: { id: 'cs_q', payment_status: 'paid', metadata: {} } } })).status, 500);
});

test('an abandoned claim can be taken again after two minutes', async () => {
  const env = envOf(); const e = { id: 'evt_stale', type: 'x' };
  assert.equal(await claimEvent(env, e, 1_000_000), 'claimed');
  assert.equal(await claimEvent(env, e, 1_060_000), 'busy');
  assert.equal(await claimEvent(env, e, 1_130_000), 'claimed');
});

test('a paid shop order the workshop refused is handed over on the retry, once', async (t) => {
  quiet(t);
  let up = false; let pushes = 0;
  const env = envOf({ HABITAT_ORDER_WEBHOOK_URL: 'https://workshop.test', HABITAT_ORDER_SECRET: 's', fetch: async () => { pushes += 1; return new Response('', { status: up ? 200 : 503 }); } });
  await env.TRIALS.put('shop-order:o9', '{}');
  const { default: worker } = await import('../worker/index.js');
  const prefix = (await import('node:fs')).readFileSync(new URL('../worker/shopOrders.js', import.meta.url), 'utf8').match(/ORDER_PREFIX = '([^']+)'/)[1];
  await env.TRIALS.put(`${prefix}o9`, JSON.stringify({ orderId: 'o9', status: 'awaiting_payment', brief: 'x' }));
  const event = { id: 'evt_shop', type: 'checkout.session.completed', data: { object: { id: 'cs_s', payment_status: 'paid', metadata: { kind: 'shop_order', orderId: 'o9' } } } };
  const send = () => { const body = JSON.stringify(event); return worker.fetch(new Request('https://www.assetbench.co.uk/api/stripe/webhook', { method: 'POST', body, headers: { 'Stripe-Signature': sign(body) } }), env, { waitUntil() {} }); };
  assert.equal((await send()).status, 500);
  up = true;
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200);
  assert.equal(pushes, 2);
  const order = await env.TRIALS.get(`${prefix}o9`, 'json');
  assert.equal(order.status, 'queued_for_habitat'); assert.ok(order.habitatNotifiedAt);
  await assert.rejects(markShopOrderPaid(env, 'missing', null, { strict: true }), /not found/);
});

test('refunding a subscription payment turns its licence off; a later payment turns it on', async () => {
  const env = envOf(); const s = lifetime('cs_test_sub', { metadata: { plan: 'fullaccess', licence_ref: 'r' }, payment_intent: null, subscription: 'sub_1' });
  await post(env, { id: 'e1', type: 'checkout.session.completed', created: 100, data: { object: s } });
  await post(env, { id: 'e2', type: 'charge.refunded', created: 200, data: { object: { refunded: true, payment_intent: 'pi_unknown', customer: s.customer, created: 150 } } });
  assert.equal((await licence(env, s)).status, 'inactive');
  await post(env, { id: 'e3', type: 'invoice.paid', created: 300, data: { object: { parent: { subscription_details: { subscription: 'sub_1' } } } } });
  assert.equal((await licence(env, s)).status, 'active');
});

test('refunding an earlier month does not end a subscription that has renewed', async () => {
  const env = envOf({ fetch: async (url) => url.includes('/subscriptions/') ? Response.json({ id: 'sub_1', items: { data: [{ current_period_start: 500 }] } }) : Response.json({}, { status: 404 }) });
  const s = lifetime('cs_test_sub', { metadata: { plan: 'fullaccess', licence_ref: 'r' }, payment_intent: null, subscription: 'sub_1' });
  await post(env, { id: 'e1', type: 'checkout.session.completed', data: { object: s } });
  await post(env, { id: 'e2', type: 'charge.refunded', created: 600, data: { object: { refunded: true, customer: s.customer, created: 150 } } });
  assert.equal((await licence(env, s)).status, 'active');
});

test('an old event retried late does not undo a newer cancellation', async () => {
  const env = envOf(); const s = lifetime('cs_test_sub', { metadata: { plan: 'fullaccess', licence_ref: 'r' }, payment_intent: null, subscription: 'sub_1' });
  await post(env, { id: 'e1', type: 'checkout.session.completed', data: { object: s } });
  await post(env, { id: 'e2', type: 'customer.subscription.deleted', created: 900, data: { object: { id: 'sub_1', status: 'canceled' } } });
  await post(env, { id: 'e3', type: 'customer.subscription.updated', created: 800, data: { object: { id: 'sub_1', status: 'active' } } });
  assert.equal((await licence(env, s)).status, 'inactive');
});

test('a refunded one-off licence stays off', async () => {
  const env = envOf(); const s = lifetime();
  await post(env, { id: 'e1', type: 'checkout.session.completed', data: { object: s } });
  await post(env, { id: 'e2', type: 'charge.refunded', created: 5, data: { object: { refunded: true, payment_intent: s.payment_intent } } });
  await post(env, { id: 'e3', type: 'checkout.session.async_payment_succeeded', data: { object: s } });
  assert.equal((await licence(env, s)).status, 'refunded');
});
