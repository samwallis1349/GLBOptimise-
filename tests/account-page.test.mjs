import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleAccount } from '../worker/account.js';
import { planOf } from '../worker/accountPlans.js';
import { keyForRef, sha256 } from '../worker/stripe.js';
import { testD1 } from './helpers/d1.mjs';

const ORIGIN = 'https://www.assetbench.co.uk';
const DAY = 86_400_000;

/** Two people, a and b, each signed in, with Stripe and KV in memory. */
function site() {
  const kv = new Map();
  const world = { sessions: [], calls: [], down: false };
  const env = {
    DB: testD1(), AUTH_SECRET: 'x'.repeat(48), SITE_URL: ORIGIN, STRIPE_SECRET_KEY: 'sk_test_x', LICENSE_SECRET: 'l',
    TRIALS: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } },
    fetch: async (url, init = {}) => {
      const p = decodeURIComponent(String(url).replace('https://api.stripe.com/v1', ''));
      world.calls.push([init.method, p, String(init.body ?? '')]);
      if (world.down) return Response.json({ error: { message: 'down' } }, { status: 500 });
      // like a filter that isn't exact: hands back everyone's, so the code has to check
      if (p.startsWith('/checkout/sessions?')) return Response.json({ data: world.sessions, has_more: false });
      const one = p.match(/^\/checkout\/sessions\/(cs_\w+)/);
      if (one) { const s = world.sessions.find((x) => x.id === one[1]); return s ? Response.json(s) : Response.json({ error: {} }, { status: 404 }); }
      if (p === '/billing_portal/sessions') return /flow_data/.test(String(init.body)) && world.noFlow ? Response.json({ error: {} }, { status: 400 }) : Response.json({ url: 'https://billing.stripe.com/x' });
      throw new Error(`unexpected ${init.method} ${p}`);
    },
  };
  const db = env.DB.raw;
  const join = (id) => {
    const token = `token-${id}-${Math.random()}`;
    db.prepare('INSERT OR IGNORE INTO users (id, email, email_norm, name, created_at, last_login_at) VALUES (?, ?, ?, ?, 1, 1)').run(id, `${id}@example.org`, `${id}@example.org`, id === 'a' ? 'Ada Example' : null);
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, 1, ?)').run(createHash('sha256').update(token).digest('base64url'), id, Date.now() + 29 * DAY);
    return async (path, body, origin = ORIGIN) => {
      const res = await handleAccount(new Request(`${ORIGIN}/api/account${path}`, { method: body ? 'POST' : 'GET', headers: { Cookie: `__Host-ab_session=${token}`, Origin: origin, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), env);
      return { status: res.status, headers: res.headers, ...await res.json() };
    };
  };
  const exported = (user, tool, at, state = 'done') => db.prepare('INSERT INTO exports (user_id, id, tool, month, counted, state, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)').run(user, crypto.randomUUID(), tool, new Date(at).toISOString().slice(0, 7), state, at);
  const basket = (id, email, over = {}) => {
    kv.set(`basket-order:${id}`, JSON.stringify({ paidItems: [{ id: 'hero', kind: 'pack', name: `Pack for ${email}`, unitPence: 250 }], freeItems: [] }));
    world.sessions.push({ id, created: 1_797_000_000, amount_total: 250, currency: 'gbp', payment_status: 'paid', customer_details: { email }, metadata: { source: 'shop_basket' }, payment_intent: { latest_charge: { refunded: false } }, ...over });
  };
  return { env, kv, world, db, join, exported, basket };
}

test('purchases: only this person’s, with name, price, date and the order page; refunded ones have no link', async () => {
  const s = site();
  const [a, b] = [s.join('a'), s.join('b')];
  s.basket('cs_test_aaaaaaaaaaa1', 'A@example.org');
  s.basket('cs_test_bbbbbbbbbbb1', 'b@example.org');
  s.basket('cs_test_aaaaaaaaaaa2', 'a@example.org', { created: 1_798_000_000, payment_intent: { latest_charge: { refunded: true } } });
  s.basket('cs_test_aaaaaaaaaaa3', 'a@example.org', { payment_status: 'unpaid' });
  s.world.sessions.push({ id: 'cs_test_plan', payment_status: 'paid', customer_details: { email: 'a@example.org' }, metadata: { kind: 'account_plan' } });
  const mine = (await a('/purchases')).purchases;
  assert.deepEqual(mine.map((p) => [p.name, p.pence, p.state, p.url]), [
    ['Pack for a@example.org', 250, 'refunded', null],
    ['Pack for A@example.org', 250, 'ready', '/basket/thanks?session_id=cs_test_aaaaaaaaaaa1'],
  ]);
  const theirs = await b('/purchases');
  assert.deepEqual(theirs.purchases.map((p) => p.name), ['Pack for b@example.org']);
  assert.ok(!JSON.stringify(theirs).includes('aaaa'));
});

test('if one section fails the others still answer', async () => {
  const s = site();
  const a = s.join('a');
  s.world.down = true;
  assert.equal((await a('/purchases')).status, 502);
  for (const part of ['', '/licences', '/activity', '/marketing']) assert.equal((await a(part)).status, 200, part);
});

test('exports: this person’s tools and times, newest first, failed ones left out, never a file name', async () => {
  const s = site();
  const [a, b] = [s.join('a'), s.join('b')];
  const now = Date.now();
  s.exported('a', 'reduce-polys', now - 3000); s.exported('a', 'optimise-glb', now - 2000); s.exported('a', 'reduce-polys', now - 1000); s.exported('a', 'inspect-glb', now, 'failed');
  s.exported('b', 'texture-resizer', now);
  const mine = await a('/activity');
  assert.deepEqual(mine.recent.map((e) => e.tool), ['reduce-polys', 'optimise-glb', 'reduce-polys']);
  assert.deepEqual(Object.keys(mine.recent[0]).sort(), ['at', 'tool']);
  assert.deepEqual(mine.tools, ['reduce-polys', 'optimise-glb']);
  assert.deepEqual((await b('/activity')).tools, ['texture-resizer']);
  assert.deepEqual((await s.join('new')('/activity')).recent, []);
});

test('a key is shown only to the account that claimed it, and only if it is that key', async () => {
  const s = site();
  const [a, b] = [s.join('a'), s.join('b')];
  const key = await keyForRef(s.env, 'ref-1');
  const id = await sha256(key);
  s.world.sessions.push({ id: 'cs_test_key', metadata: { licence_ref: 'ref-1' } });
  s.kv.set(`lic:${id}`, JSON.stringify({ plan: 'tool', tool: 'reduce-polys', status: 'active', sessionId: 'cs_test_key' }));
  assert.equal((await a('/reveal', { licence: id })).status, 404, 'not claimed yet');
  assert.equal((await a('/claim', { key })).status, 200);
  assert.ok(!JSON.stringify(await a('/licences')).includes(key), 'the list never holds it');
  assert.equal((await a('/reveal', { licence: id })).key, key);
  assert.equal((await b('/reveal', { licence: id })).status, 404);
  assert.deepEqual((await b('/licences')).licences, []);
  assert.equal((await a('/reveal', { licence: id }, 'https://evil.com')).status, 403);
  s.world.sessions.at(-1).metadata.licence_ref = 'ref-2';
  const wrong = await a('/reveal', { licence: id });
  assert.equal(wrong.status, 404); assert.equal(wrong.key, undefined);
});

test('news by email: off to start with, changes only their own address, gone with the account', async () => {
  const s = site();
  const [a, b] = [s.join('a'), s.join('b')];
  assert.equal((await a('/marketing')).on, false);
  assert.equal((await a('/marketing', { on: 'yes' })).status, 400);
  assert.equal((await a('/marketing', { on: true }, 'https://evil.com')).status, 403);
  await a('/marketing', { on: true, email: 'b@example.org' });
  assert.deepEqual([(await a('/marketing')).on, (await b('/marketing')).on], [true, false]);
  s.kv.set('subscriber:b@example.org', '{"source":"home"}');
  await b('/marketing', { on: true });
  assert.equal(s.kv.get('subscriber:b@example.org'), '{"source":"home"}', 'joining twice keeps the first record');
  await a('/marketing', { on: false });
  assert.equal(s.kv.has('subscriber:a@example.org'), false);
  assert.equal((await b('/delete', { confirm: 'DELETE' })).status, 200);
  assert.equal(s.kv.has('subscriber:b@example.org'), false);
});

test('sign out everywhere ends all of their sessions and nobody else’s', async () => {
  const s = site();
  const [phone, desk, b] = [s.join('a'), s.join('a'), s.join('b')];
  assert.equal((await desk('/signout-everywhere', {}, 'https://evil.com')).status, 403);
  const r = await desk('/signout-everywhere', {});
  assert.match(r.headers.get('Set-Cookie'), /ab_session=;/);
  assert.deepEqual([(await phone('')).status, (await desk('')).status, (await b('')).status], [401, 401, 200]);
});

test('download my data: their own records, without secrets or anyone else’s', async () => {
  const s = site();
  const [a, b] = [s.join('a'), s.join('b')];
  s.basket('cs_test_aaaaaaaaaaa1', 'a@example.org'); s.basket('cs_test_bbbbbbbbbbb1', 'b@example.org');
  s.exported('a', 'reduce-polys', Date.now()); s.exported('b', 'texture-resizer', Date.now());
  const { data } = await a('/data');
  assert.equal(data.account.email, 'a@example.org'); assert.equal(data.account.name, 'Ada Example');
  assert.equal(data.purchases.length, 1); assert.deepEqual(data.exports.map((e) => e.tool), ['reduce-polys']);
  const text = JSON.stringify(data);
  assert.doesNotMatch(text, /"pro"|founder/, 'no word of plans they never had');
  assert.doesNotMatch(text, /b@example|texture-resizer|cs_test|token|hash/i);
  assert.equal((await b('/data')).data.account.email, 'b@example.org');
});

test('every section needs a sign-in', async () => {
  const s = site();
  for (const path of ['', '/licences', '/purchases', '/activity', '/marketing', '/data']) assert.equal((await handleAccount(new Request(`${ORIGIN}/api/account${path}`), s.env)).status, 401, path);
  for (const path of ['/reveal', '/marketing', '/signout-everywhere', '/billing', '/delete']) assert.equal((await handleAccount(new Request(`${ORIGIN}/api/account${path}`, { method: 'POST', headers: { Origin: ORIGIN }, body: '{}' }), s.env)).status, 401, path);
});

test('the plan says its price, and when a failed payment ends it; Cancel Pro opens Stripe at that step', async () => {
  const s = site();
  const a = s.join('a');
  const now = Date.now();
  s.db.prepare("INSERT INTO subscriptions (id, user_id, term, status, period_end, past_due_since, synced_at, amount) VALUES ('sub_1', 'a', 'founder', 'past_due', ?, ?, ?, 5900)").run(now + 300 * DAY, now - DAY, now);
  s.db.prepare("INSERT INTO billing_customers (user_id, customer_id) VALUES ('a', 'cus_1')").run();
  const p = await planOf(s.env, 'a', now);
  assert.equal(p.pence, 5900); assert.equal(p.keepUntil, now + 6 * DAY); assert.equal(p.paymentProblem, true);
  assert.equal((await a('/billing', { to: 'cancel' })).status, 200);
  assert.match(decodeURIComponent(s.world.calls.at(-1)[2]), /flow_data\[subscription_cancel\]\[subscription\]=sub_1/);
  s.world.noFlow = true;
  assert.equal((await a('/billing', { to: 'card' })).url, 'https://billing.stripe.com/x', 'falls back to the ordinary page');
});
