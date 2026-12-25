import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmCheckout, forgetPlans, holdFounderPlace, passEnd, planOf, plansOnSale, startCheckout } from '../worker/accountPlans.js';
import { handleCheckout, handleStripeWebhook, hmac } from '../worker/stripe.js';
import { testD1 } from './helpers/d1.mjs';

const DAY = 86_400_000;
const SECRET = 'whsec_test';
const ORIGIN = 'https://www.assetbench.co.uk';

/** Stripe in memory: enough of checkouts, subscriptions, invoices and refunds for the code to talk to. */
function shop(over = {}) {
  const kv = new Map();
  const S = { customers: 0, sessions: new Map(), subs: new Map(), invoices: new Map(), pis: new Map(), down: false, n: 0 };
  const env = {
    DB: testD1(), NEW_PLANS: 'on', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET,
    PRICE_PASS_7DAY: 'price_pass', PRICE_PRO_MONTHLY: 'price_month', PRICE_PRO_YEARLY: 'price_year', PRICE_FOUNDER_YEARLY: 'price_founder',
    TRIALS: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); } },
    fetch: async (url, init = {}) => {
      const p = decodeURIComponent(String(url).replace('https://api.stripe.com/v1', ''));
      const f = new URLSearchParams(init.body ?? '');
      const no = (s) => Response.json({ error: { message: 'no' } }, { status: s });
      await new Promise((r) => { setTimeout(r, Math.random() * 3); });
      if (S.down) return no(500);
      let m;
      if (init.method === 'POST') {
        if (p === '/customers') return Response.json({ id: `cus_${++S.customers}` });
        if (p === '/checkout/sessions') {
          const meta = Object.fromEntries(['kind', 'plan', 'user_id', 'founder'].flatMap((k) => (f.get(`metadata[${k}]`) ? [[k, f.get(`metadata[${k}]`)]] : [])));
          const s = { id: `cs_test_${String(++S.n).padStart(12, '0')}`, url: 'https://checkout.stripe.com/x', status: 'open', payment_status: 'unpaid', mode: f.get('mode'), customer: f.get('customer'), metadata: meta, price: f.get('line_items[0][price]'), livemode: false, form: f };
          S.sessions.set(s.id, s); return Response.json(s);
        }
        if ((m = p.match(/^\/checkout\/sessions\/(.+)\/expire$/))) { const s = S.sessions.get(m[1]); if (s?.status !== 'open') return no(400); s.status = 'expired'; return Response.json(s); }
      }
      const [, kind, id] = p.match(/^\/(checkout\/sessions|subscriptions|invoices|payment_intents)\/([^?]+)$/) ?? [];
      const from = { 'checkout/sessions': S.sessions, subscriptions: S.subs, invoices: S.invoices, payment_intents: S.pis }[kind];
      if (from) return from.has(id) ? Response.json(from.get(id)) : no(404);
      if ((m = p.match(/^\/invoice_payments\?.*=(pi_\w+)$/))) return Response.json({ data: [...S.invoices.values()].filter((i) => i.pi === m[1]).map((i) => ({ invoice: i.id })) });
      throw new Error(`unexpected ${init.method} ${p}`);
    },
    ...over,
  };
  let e = 0;
  const event = async (type, object, { created = Date.now(), id = `evt_${++e}`, secret = SECRET } = {}) => {
    const raw = JSON.stringify({ id, type, created: Math.floor(created / 1000), livemode: false, data: { object } });
    const t = Math.floor(Date.now() / 1000);
    return handleStripeWebhook(new Request(`${ORIGIN}/api/stripe/webhook`, { method: 'POST', headers: { 'Stripe-Signature': `t=${t},v1=${await hmac(secret, `${t}.${raw}`)}` }, body: raw }), env);
  };
  const user = (id) => ({ id, email: `${id}@example.org` });
  const buy = (id, plan) => startCheckout(env, user(id), plan, { origin: ORIGIN });
  const last = () => [...S.sessions.values()].at(-1);
  const invoice = (sub, start, end) => { const i = { id: `in_${++S.n}`, pi: `pi_${S.n}`, parent: { subscription_details: { subscription: sub.id, metadata: sub.metadata } }, lines: { data: [{ period: { start: start / 1000, end: end / 1000 } }] } }; S.invoices.set(i.id, i); S.pis.set(i.pi, { id: i.pi, customer: sub.customer }); return i; };
  /** The buyer pays the open checkout. */
  const pay = (s = last(), at = Date.now()) => {
    if (s.status !== 'open') throw new Error('this checkout is closed');
    s.status = 'complete'; s.payment_status = 'paid';
    if (s.mode === 'payment') { s.payment_intent = `pi_${++S.n}`; S.pis.set(s.payment_intent, { id: s.payment_intent, customer: s.customer }); } else {
      const year = s.price !== 'price_month'; const sub = { id: `sub_${++S.n}`, customer: s.customer, status: 'active', metadata: s.metadata, cancel_at_period_end: false, items: { data: [{ current_period_end: Math.floor(at / 1000) + (year ? 365 : 30) * 86400, price: { id: s.price, recurring: { interval: year ? 'year' : 'month' } } }] } };
      S.subs.set(sub.id, sub); s.subscription = sub.id; s.invoice = invoice(sub, at, sub.items.data[0].current_period_end * 1000);
    }
    return s;
  };
  const plan = (id, now) => planOf(env, id, now);
  return { env, S, kv, event, buy, last, pay, plan, user, invoice };
}

test('pass time: 7 days from payment, another adds 7, a refund takes its own 7 back', () => {
  const p = (d, r) => ({ paid_at: d * DAY, refunded_at: r ? 1 : null });
  assert.equal(passEnd([]), 0);
  assert.equal(passEnd([p(100)]), 107 * DAY);
  assert.equal(passEnd([p(102), p(100)]), 114 * DAY);
  assert.equal(passEnd([p(100), p(120)]), 127 * DAY, 'after a gap it starts from its payment');
  assert.equal(passEnd([p(100), p(102, true)]), 107 * DAY);
});

test('pass: bought, repeated events count once, expires, extends, refunded', async () => {
  const s = shop(); const t = Date.now();
  assert.equal((await s.plan('a')).id, 'free');
  assert.ok((await s.buy('a', 'pass')).url);
  assert.equal(s.last().price, 'price_pass'); assert.equal(s.last().mode, 'payment');
  assert.equal((await s.plan('a')).id, 'free', 'not before it is paid');
  assert.equal(await confirmCheckout(s.env, s.user('a'), s.last().id), false);
  const first = s.pay();
  await Promise.all([s.event('checkout.session.completed', first, { id: 'evt_same', created: t }), s.event('checkout.session.completed', first, { id: 'evt_other', created: t }), confirmCheckout(s.env, s.user('a'), first.id)]);
  assert.equal(await confirmCheckout(s.env, s.user('b'), first.id), false, 'someone else’s checkout');
  let p = await s.plan('a', t);
  assert.equal(p.id, 'pass'); assert.ok(Math.abs(p.until - t - 7 * DAY) < 5000); assert.equal(p.renews, false);
  assert.equal((await s.plan('a', t + 7 * DAY + 5000)).id, 'free');
  await s.buy('a', 'pass'); const second = s.pay();
  await s.event('checkout.session.completed', second);
  assert.ok(Math.abs((await s.plan('a')).until - t - 14 * DAY) < 5000);
  await s.event('charge.refunded', { refunded: false, payment_intent: second.payment_intent, customer: second.customer });
  assert.ok((await s.plan('a')).until > t + 13 * DAY, 'a part refund changes nothing');
  await s.event('charge.refunded', { refunded: true, payment_intent: second.payment_intent, customer: second.customer });
  assert.ok(Math.abs((await s.plan('a')).until - t - 7 * DAY) < 5000);
  await s.event('charge.refunded', { refunded: true, payment_intent: first.payment_intent, customer: first.customer });
  assert.equal((await s.plan('a')).id, 'free');
  assert.equal(s.S.customers, 1);
});

test('Pro monthly: renews, failed payment keeps 7 days, cancelling keeps the paid time', async () => {
  const s = shop(); const t = Date.now();
  await s.buy('a', 'pro-month'); const co = s.pay(); await s.event('checkout.session.completed', co);
  const sub = s.S.subs.get(co.subscription);
  assert.deepEqual((({ id, renews, term }) => ({ id, renews, term }))(await s.plan('a')), { id: 'pro', renews: true, term: 'month' });
  assert.equal((await s.buy('a', 'pro-year')).status, 409, 'not sold twice');
  assert.equal((await s.buy('a', 'pass')).status, 409);
  sub.status = 'past_due';
  await s.event('invoice.payment_failed', { ...co.invoice }, { created: t });
  assert.equal((await s.plan('a', t + 6 * DAY)).paymentProblem, true);
  assert.equal((await s.plan('a', t + 6 * DAY)).id, 'pro');
  await s.event('invoice.payment_failed', { ...co.invoice }, { created: t + 3 * DAY });
  assert.equal((await s.plan('a', t + 7 * DAY + 2000)).id, 'free', 'a second failure does not restart the 7 days');
  sub.status = 'active'; await s.event('invoice.paid', { ...co.invoice });
  assert.equal((await s.plan('a')).paymentProblem, false);
  sub.cancel_at_period_end = true; await s.event('customer.subscription.updated', sub);
  const p = await s.plan('a'); assert.equal(p.renews, false); assert.equal(p.id, 'pro');
  sub.status = 'canceled'; await s.event('customer.subscription.deleted', sub);
  assert.equal((await s.plan('a')).id, 'free');
  assert.ok((await s.buy('a', 'pass')).url, 'can buy again');
});

test('Pro: events out of order, a missed renewal, and a Stripe outage', async () => {
  const s = shop();
  await s.buy('a', 'pro-month'); const co = s.pay(); const sub = s.S.subs.get(co.subscription);
  await s.event('invoice.paid', co.invoice); // before the checkout event
  assert.equal((await s.plan('a')).id, 'pro');
  await s.event('checkout.session.completed', co);
  const end = sub.items.data[0].current_period_end * 1000;
  sub.items.data[0].current_period_end += 30 * 86400;
  assert.equal((await s.plan('a', end + DAY)).until, end + 30 * DAY, 'asks Stripe when no event came');
  s.S.down = true;
  assert.equal((await s.event('customer.subscription.updated', sub, { id: 'evt_retry' })).status, 500);
  s.S.down = false; sub.status = 'canceled';
  assert.equal((await s.event('customer.subscription.updated', sub, { id: 'evt_retry' })).status, 200);
  assert.equal((await s.plan('a')).id, 'free');
});

test('Pro refund: ends at once, a later paid period works, refunding an old one changes nothing', async () => {
  const s = shop();
  await s.buy('a', 'pro-month'); const co = s.pay(); await s.event('checkout.session.completed', co);
  const sub = s.S.subs.get(co.subscription); const refund = (i) => s.event('charge.refunded', { refunded: true, payment_intent: i.pi });
  assert.equal((await refund(co.invoice)).status, 200);
  assert.equal((await s.plan('a')).id, 'free');
  const old = sub.items.data[0].current_period_end * 1000; sub.items.data[0].current_period_end += 30 * 86400;
  const next = s.invoice(sub, old, old + 30 * DAY); await s.event('invoice.paid', next);
  assert.equal((await s.plan('a')).id, 'pro');
  await refund(co.invoice); assert.equal((await s.plan('a')).id, 'pro');
  await s.event('charge.dispute.created', { payment_intent: next.pi }); assert.equal((await s.plan('a')).id, 'free');
});

test('founder: 60 buyers at once, exactly 50 get it, and a cancelled place is not resold', async () => {
  const s = shop();
  assert.equal((await plansOnSale(s.env)).founderLeft, 50);
  const got = await Promise.all(Array.from({ length: 60 }, (_, i) => s.buy(`u${i}`, 'pro-year')));
  assert.equal(got.filter((r) => r.url && r.founder).length, 50);
  assert.equal(got.filter((r) => r.url && !r.founder).length, 10);
  for (const x of [...s.S.sessions.values()]) await s.event('checkout.session.completed', s.pay(x));
  const prices = [...s.S.sessions.values()].map((x) => x.price);
  assert.equal(prices.filter((p) => p === 'price_founder').length, 50); assert.equal(prices.filter((p) => p === 'price_year').length, 10);
  assert.equal((await plansOnSale(s.env)).founderLeft, 0);
  const one = [...s.S.sessions.values()].find((x) => x.price === 'price_founder'); const sub = s.S.subs.get(one.subscription);
  assert.equal((await s.plan(one.metadata.user_id)).term, 'founder');
  sub.status = 'canceled'; await s.event('customer.subscription.deleted', sub);
  assert.equal((await plansOnSale(s.env)).founderLeft, 0);
  await s.buy(one.metadata.user_id, 'pro-year'); assert.equal(s.last().price, 'price_year', 'not even to the same person');
  await assert.rejects(async () => s.env.DB.prepare('INSERT INTO founder_places (place) VALUES (51)').run());
});

test('founder: unfinished checkouts give the place back, finished ones never do', async () => {
  const s = shop(); const later = Date.now() + 3600_000;
  for (let i = 0; i < 50; i++) await s.buy(`u${i}`, 'pro-year');
  const [left, paid] = [...s.S.sessions.values()];
  s.pay(paid); // paid, but its event has not arrived
  assert.equal(await holdFounderPlace(s.env, 'z', Date.now()), null, 'still being paid');
  s.S.down = true; await assert.rejects(holdFounderPlace(s.env, 'z', later)); s.S.down = false;
  await s.event('checkout.session.expired', Object.assign(left, { status: 'expired' }));
  assert.equal(await holdFounderPlace(s.env, 'y'), 1);
  assert.ok(await holdFounderPlace(s.env, 'z', later));
  assert.equal(paid.status, 'complete');
  assert.equal(await s.env.DB.prepare('SELECT subscription_id FROM founder_places WHERE user_id = ?1').bind('u1').first('subscription_id'), paid.subscription);
  assert.equal((await s.plan('u1')).term, 'founder');
});

test('founder: reopening checkout keeps one place, and the old checkout’s late event cannot free it', async () => {
  const s = shop();
  await s.buy('a', 'pro-year'); const old = s.last(); await s.buy('a', 'pro-year');
  assert.equal(old.status, 'expired'); assert.equal((await plansOnSale(s.env)).founderLeft, 49);
  await s.event('checkout.session.expired', old); assert.equal((await plansOnSale(s.env)).founderLeft, 49);
  const both = await Promise.all([s.buy('a', 'pro-year'), s.buy('a', 'pro-month')]);
  assert.equal([...s.S.sessions.values()].filter((x) => x.status === 'open').length, 1, 'only one can be paid');
  assert.ok(both.some((r) => r.url));
});

test('a payment is counted once, however often Stripe or the buyer reports it', async () => {
  const s = shop(); let paid = 0;
  s.env.USAGE = { idFromName: (n) => n, get: () => ({ fetch: async (url, init) => { if (JSON.parse(init.body).step === 'payment_completed') paid += 1; return Response.json({ ok: true }); } }) };
  await s.buy('a', 'pass'); const done = s.pay();
  await Promise.all([s.event('checkout.session.completed', done), confirmCheckout(s.env, { id: 'a' }, done.id), s.event('checkout.session.async_payment_succeeded', done)]);
  await confirmCheckout(s.env, { id: 'a' }, done.id);
  assert.equal(paid, 1);
});

test('the £4.99 unlock stays on sale for browser extensions only', async () => {
  const s = shop(); s.env.PRICE_SINGLE_TOOL = 'price_tool';
  const go = async (query) => (await handleCheckout(new Request(`${ORIGIN}/checkout?${query}`), s.env, new Set(['reduce-polys', 'inspect-glb', 'retarget-baker']))).headers.get('Location');
  assert.equal(await go('plan=tool&tool=reduce-polys&from=extension'), 'https://checkout.stripe.com/x');
  for (const q of ['plan=tool&tool=reduce-polys', 'plan=tool&tool=reduce-polys&from=/reduce-polys', 'plan=tool&tool=retarget-baker&from=extension', 'plan=allaccess&tool=reduce-polys&from=extension']) assert.match(await go(q), /\/account\?plans=1$/, q);
});

test('switching the new plans off restores the old checkout and keeps what was bought', async () => {
  const s = shop(); await s.buy('a', 'pass'); await s.event('checkout.session.completed', s.pay());
  const old = (env, plan) => handleCheckout(new Request(`${ORIGIN}/checkout?plan=${plan}&tool=x`), env);
  for (const p of ['tool', 'fullaccess', 'lifetime', 'sitepack']) assert.match((await old(s.env, p)).headers.get('Location'), /\/account\?plans=1$/);
  s.env.NEW_PLANS = undefined;
  assert.equal((await s.buy('b', 'pass')).status, 503); assert.deepEqual(await plansOnSale(s.env), { on: false, founderLeft: 0 });
  assert.equal((await s.plan('a')).id, 'pass');
  s.env.NEW_PLANS = 'on'; s.env.PRICE_PASS_7DAY = ''; assert.equal((await s.buy('b', 'pass')).status, 503, 'a missing price turns them off');
});

test('claimed keys count for the account; a refunded key does not; forged events change nothing', async () => {
  const s = shop();
  const claim = (h, rec) => { s.kv.set(`lic:${h}`, JSON.stringify(rec)); return s.env.DB.prepare('INSERT INTO licence_claims VALUES (?1, ?2, ?3, 1)').bind(h, 'a', '1234').run(); };
  await claim('h1', { plan: 'tool', tool: 'glb-builder', status: 'active' });
  let p = await s.plan('a'); assert.deepEqual([p.id, p.unlimited, p.tools], ['free', false, ['glb-builder']]);
  await claim('h2', { plan: 'allaccess', status: 'active' }); p = await s.plan('a'); assert.deepEqual([p.id, p.name, p.unlimited], ['licence', 'Lifetime', true]);
  s.kv.set('lic:h2', JSON.stringify({ plan: 'allaccess', status: 'refunded' })); assert.equal((await s.plan('a')).unlimited, false);
  await s.buy('b', 'pass'); assert.equal((await s.event('checkout.session.completed', s.pay(), { secret: 'whsec_wrong' })).status, 400); assert.equal((await s.plan('b')).id, 'free');
  await s.buy('c', 'pass'); const open = s.last(); assert.equal(await forgetPlans(s.env, 'c'), true); assert.equal(open.status, 'expired', 'deleting an account closes its checkout');
  assert.equal((await s.buy('c', 'constructor')).status, 400);
});
