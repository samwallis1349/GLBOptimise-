import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancelAndRefund, refundOffer, syncSubscription, confirmCheckout, forgetPlans, holdFounderPlace, passEnd, planOf, plansOnSale, startCheckout } from '../worker/accountPlans.js';
import { checkoutRoute, handleCheckout, handleStripeWebhook, hmac } from '../worker/stripe.js';
import { reminderDue, sendReminders } from '../worker/planMail.js';
import { cleanUpUnusedAccounts, cleanUpEnquiries } from '../worker/retention.js';
import { CONSENT } from '../src/shared/config/buyWords.js';
import { SELLER } from '../src/shared/config/seller.js';
import { sellerDetails, sellerLine, withSeller } from '../worker/seller.js';
import { testD1 } from './helpers/d1.mjs';

const DAY = 86_400_000;
const AMOUNT = { price_pass: 499, price_month: 900, price_year: 7900, price_founder: 5900 };
const SECRET = 'whsec_test';
const ORIGIN = 'https://www.assetbench.co.uk';

/** Stripe in memory: enough of checkouts, subscriptions, invoices and refunds for the code to talk to. */
function shop(over = {}) {
  const kv = new Map();
  const S = { customers: 0, sessions: new Map(), subs: new Map(), invoices: new Map(), pis: new Map(), down: false, n: 0, mails: [], refunds: new Map(), mailDown: false };
  const env = {
    DB: testD1(), NEW_PLANS: 'on', PRO_PLANS: 'on', SELLER_ADDRESS: '1 Test Street, Testville, ZZ1 1ZZ', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: SECRET,
    PRICE_PASS_7DAY: 'price_pass', PRICE_PRO_MONTHLY: 'price_month', PRICE_PRO_YEARLY: 'price_year', PRICE_FOUNDER_YEARLY: 'price_founder', AUTH_RESEND_API_KEY: 're_x',
    TRIALS: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); } },
    fetch: async (url, init = {}) => {
      const p = decodeURIComponent(String(url).replace('https://api.stripe.com/v1', ''));
      const f = new URLSearchParams(init.body ?? '');
      const no = (s) => Response.json({ error: { message: 'no' } }, { status: s });
      await new Promise((r) => { setTimeout(r, Math.random() * 3); });
      if (String(url).startsWith('https://api.resend.com')) { if (S.mailDown) return no(503); S.mails.push(JSON.parse(init.body)); return Response.json({}); }
      if (S.down) return no(500);
      let m;
      if (init.method === 'DELETE' && (m = p.match(/^\/subscriptions\/(.+)$/))) { const sub = S.subs.get(m[1]); if (!sub || sub.status === 'canceled') return no(404); sub.status = 'canceled'; return Response.json(sub); }
      if (p.startsWith('/invoices?')) return Response.json({ data: [...S.invoices.values()].filter((i) => p.includes(i.parent.subscription_details.subscription)).reverse().slice(0, 1) });
      if ((m = p.match(/^\/invoice_payments\?invoice=(in_\w+)/))) return Response.json({ data: [{ payment: { payment_intent: S.invoices.get(m[1]).pi } }] });
      if (init.method === 'POST') {
        if (p === '/refunds') { S.refunds.set(init.headers['Idempotency-Key'], { pi: f.get('payment_intent'), amount: Number(f.get('amount')) }); return Response.json({ id: 're_1' }); }
        if (p === '/customers') return Response.json({ id: `cus_${++S.customers}` });
        if (p === '/checkout/sessions') {
          if (f.get('line_items[0][price]') === 'price_typo') return no(400); // no such price
          const meta = Object.fromEntries(['kind', 'plan', 'user_id', 'founder', 'consent', 'consent_words', 'consent_at'].flatMap((k) => (f.get(`metadata[${k}]`) ? [[k, f.get(`metadata[${k}]`)]] : [])));
          const s = { id: `cs_test_${String(++S.n).padStart(12, '0')}`, url: 'https://checkout.stripe.com/x', status: 'open', payment_status: 'unpaid', mode: f.get('mode'), customer: f.get('customer'), metadata: meta, price: f.get('line_items[0][price]'), amount_total: AMOUNT[f.get('line_items[0][price]')], currency: 'gbp', ...S.wrong, livemode: false, form: f };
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
  const buy = (id, plan) => startCheckout(env, user(id), plan, { origin: ORIGIN, consent: true });
  const last = () => [...S.sessions.values()].at(-1);
  const invoice = (sub, start, end) => { const i = { id: `in_${++S.n}`, pi: `pi_${S.n}`, parent: { subscription_details: { subscription: sub.id, metadata: sub.metadata } }, amount_paid: AMOUNT[sub.items.data[0].price.id], lines: { data: [{ period: { start: start / 1000, end: end / 1000 } }] } }; S.invoices.set(i.id, i); S.pis.set(i.pi, { id: i.pi, customer: sub.customer }); return i; };
  /** The buyer pays the open checkout. */
  const pay = (s = last(), at = Date.now()) => {
    if (s.status !== 'open') throw new Error('this checkout is closed');
    s.status = 'complete'; s.payment_status = 'paid';
    if (s.mode === 'payment') { s.payment_intent = `pi_${++S.n}`; S.pis.set(s.payment_intent, { id: s.payment_intent, customer: s.customer }); } else {
      const year = s.price !== 'price_month'; const sub = { id: `sub_${++S.n}`, start_date: Math.floor(at / 1000), customer: s.customer, status: 'active', metadata: s.metadata, cancel_at_period_end: false, items: { data: [{ current_period_start: Math.floor(at / 1000), current_period_end: Math.floor(at / 1000) + (year ? 365 : 30) * 86400, price: { id: s.price, unit_amount: AMOUNT[s.price], recurring: { interval: year ? 'year' : 'month' } } }] } };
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
  assert.ok(Math.abs((await s.plan('a')).until - t - 7 * DAY) < 5000, 'a part refund (unused days) ends that pass only');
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

test('Pro refund: ends at once and stops the next payment; refunding an old month changes nothing', async () => {
  const s = shop();
  await s.buy('a', 'pro-month'); const co = s.pay(); await s.event('checkout.session.completed', co);
  const sub = s.S.subs.get(co.subscription); const refund = (i) => s.event('charge.refunded', { refunded: true, payment_intent: i.pi });
  const old = sub.items.data[0].current_period_end * 1000; sub.items.data[0].current_period_end += 30 * 86400;
  const next = s.invoice(sub, old, old + 30 * DAY); await s.event('invoice.paid', next);
  assert.equal((await s.plan('a')).id, 'pro');
  await refund(co.invoice); assert.equal((await s.plan('a')).id, 'pro'); assert.equal(sub.status, 'active');
  assert.equal((await refund(next)).status, 200);
  assert.equal((await s.plan('a')).id, 'free');
  assert.equal(sub.status, 'canceled', 'nothing more is ever taken');
  assert.ok((await s.buy('a', 'pass')).url, 'can buy again');
});

test('a dispute stops Pro and tells the owner, but leaves the subscription for them to decide', async (t) => {
  t.mock.method(console, 'error', () => {});
  const s = shop();
  await s.buy('a', 'pro-month'); const co = s.pay(); await s.event('checkout.session.completed', co);
  await s.event('charge.dispute.created', { payment_intent: co.invoice.pi });
  assert.equal((await s.plan('a')).id, 'free');
  assert.equal(s.S.subs.get(co.subscription).status, 'active');
  assert.match(s.S.mails.at(-1).subject, /disputed/);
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
  for (const q of ['plan=tool&tool=reduce-polys', 'plan=tool&tool=reduce-polys&from=/reduce-polys', 'plan=tool&tool=retarget-baker&from=extension', 'plan=allaccess&tool=reduce-polys&from=extension']) assert.match(await go(q), /\/pricing\?checkout=ended$/, q);
});

test('launch 1: with Pro off only the pass is sold, and nobody who has Pro loses it', async () => {
  const { env, S, buy, pay, plan, event } = shop();
  await buy('ann', 'pro-month');
  const ann = pay();
  await event('checkout.session.completed', ann);
  for (const off of [undefined, '', 'off', 'On', 'true']) {
    env.PRO_PLANS = off;
    assert.deepEqual(await plansOnSale(env), { on: true, pro: false, founderLeft: 0 });
    const before = S.sessions.size;
    for (const id of ['pro-month', 'pro-year']) assert.equal((await buy('bob', id)).status, 503);
    assert.equal(S.sessions.size, before, 'Stripe is never asked');
    assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM founder_places WHERE user_id = 'bob'").first('n'), 0, 'no founder place is held');
  }
  assert.equal((await plan('ann')).id, 'pro');
  for (const k of ['PRICE_PRO_MONTHLY', 'PRICE_PRO_YEARLY', 'PRICE_FOUNDER_YEARLY']) delete env[k];
  assert.ok((await buy('bob', 'pass')).url, 'the pass needs no Pro price');
  await event('checkout.session.completed', pay());
  assert.equal((await plan('bob')).id, 'pass');
  env.PRO_PLANS = 'on';
  assert.equal((await plansOnSale(env)).pro, false, 'the switch alone is not enough without the prices');
});

test('every page, email and invoice we write takes the seller from one place', async () => {
  const s = shop(); const { S, buy, pay, event, last } = s; await member(s, 'cat');
  await buy('cat', 'pass');
  assert.ok(last().form.get('invoice_creation[invoice_data][footer]').includes(sellerLine(s.env)));
  await event('checkout.session.completed', pay());
  const mail = S.mails.at(-1);
  assert.ok(mail.text.includes('1 Test Street') && mail.html.includes(SELLER.name));
  assert.match(mail.text, /doesn’t renew/);
  assert.match(mail.text, /cancel within 14 days of buying it, we’ll refund any days you haven’t used\. You keep/);
  assert.match(mail.text, /complaint/);
  assert.match(mail.text, /Model cancellation form\n\nTo Sam Wallis, trading as Workbench Labs, 1 Test Street, Testville, ZZ1 1ZZ, \S+@assetbench\.co\.uk:\n\nI\/We \[\*\] hereby give notice/);
  assert.match(mail.text, /You don’t have to use this form\./);
  const { text, html } = withSeller({ text: 'Hello', html: '<p>Hello</p>' });
  assert.ok(text.includes(SELLER.name) && html.includes(SELLER.name));
  assert.ok(!/Test Street/.test(text + html), 'other emails give the name only');
  assert.ok(withSeller({ text: 'Hi' }, s.env).text.includes('1 Test Street'));
  const shown = sellerDetails(s.env);
  assert.equal((await shown.json()).address, '1 Test Street, Testville, ZZ1 1ZZ');
  assert.match(shown.headers.get('X-Robots-Tag'), /noindex/);
  for (const bad of [undefined, '', 'Testville']) {
    assert.equal(sellerDetails({ SELLER_ADDRESS: bad }).status, 503);
    assert.equal((await startCheckout({ ...s.env, SELLER_ADDRESS: bad }, s.user('cat'), 'pass', { origin: ORIGIN, consent: true })).status, 503, 'no sale without an address');
  }
  assert.equal(withSeller({ text, html }).text, text, 'added once');
});

test('switching the new plans off restores the old checkout and keeps what was bought', async () => {
  const s = shop(); await s.buy('a', 'pass'); await s.event('checkout.session.completed', s.pay());
  const old = (env, plan) => handleCheckout(new Request(`${ORIGIN}/checkout?plan=${plan}&tool=x`), env);
  for (const p of ['tool', 'lifetime', 'sitepack']) assert.match((await old(s.env, p)).headers.get('Location'), /\/pricing\?checkout=ended$/);
  for (const p of ['fullaccess', 'team']) assert.match((await old(s.env, p)).headers.get('Location'), /checkout=monthly-paused$/);
  s.env.NEW_PLANS = undefined;
  assert.equal((await s.buy('b', 'pass')).status, 503); assert.deepEqual(await plansOnSale(s.env), { on: false, pro: false, founderLeft: 0 });
  assert.equal((await s.plan('a')).id, 'pass');
  s.env.NEW_PLANS = 'on'; s.env.PRICE_PASS_7DAY = ''; assert.equal((await s.buy('b', 'pass')).status, 503, 'a missing price turns them off');
});

test('an abandoned checkout breaks nothing when Stripe never tells us it expired', async () => {
  const s = shop();
  await s.buy('a', 'pass'); const left = s.last(); left.status = 'expired'; // no checkout.session.expired event
  assert.equal((await s.plan('a')).id, 'free');
  assert.ok((await s.buy('a', 'pass')).url, 'can start again after it expired');
  const open = s.last();
  assert.ok((await s.buy('a', 'pass')).url, 'and while one is still open');
  assert.equal(open.status, 'expired', 'the older one can’t be paid too');
  await s.event('checkout.session.completed', s.pay());
  assert.equal((await s.plan('a')).id, 'pass');
  assert.equal(s.env.DB.prepare ? (await s.env.DB.prepare('SELECT COUNT(*) AS n FROM passes').first('n')) : 1, 1);
});

test('a wrong or missing price ID never opens a checkout, or charges another amount', async () => {
  const s = shop();
  const refused = async (user, plan) => { const r = await s.buy(user, plan); assert.equal(r.url, undefined); return r.status; };
  for (const missing of [undefined, '']) { s.env.PRICE_PASS_7DAY = missing; assert.equal(await refused('a', 'pass'), 503); }
  s.env.PRICE_PASS_7DAY = 'price_typo'; assert.equal(await refused('a', 'pass'), 502, 'Stripe doesn’t know it');
  assert.equal(s.S.sessions.size, 0);
  s.env.PRICE_PASS_7DAY = 'price_year'; assert.equal(await refused('a', 'pass'), 502, 'a real price, but £79');
  assert.equal(s.last().status, 'expired', 'and it can’t be paid');
  s.env.PRICE_PASS_7DAY = 'price_pass';
  for (const wrong of [{ currency: 'usd' }, { amount_total: 0 }, { amount_total: null }]) { s.S.wrong = wrong; assert.equal(await refused('a', 'pass'), 502); assert.equal(s.last().status, 'expired'); }
  delete s.S.wrong;
  s.env.PRICE_FOUNDER_YEARLY = 'price_year'; assert.equal(await refused('b', 'pro-year'), 502);
  assert.equal((await plansOnSale(s.env)).founderLeft, 50, 'the place is given back');
  assert.ok((await s.buy('a', 'pass')).url, 'works again with the right one');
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

// ── Notices, refunds on request and how long things are kept (26 Dec 2026) ──
const member = (s, id, at = Date.now()) => s.env.DB.prepare('INSERT INTO users (id, email, email_norm, created_at, last_login_at) VALUES (?1, ?2, ?2, ?3, ?3)').bind(id, `${id}@example.org`, at).run();
const subjects = (s) => s.S.mails.map((m) => m.subject);

test('the pass: no sale without the tick; the exact words are saved and confirmed by email, once', async () => {
  const s = shop(); await member(s, 'a');
  assert.equal((await startCheckout(s.env, s.user('a'), 'pass', { origin: ORIGIN })).status, 400);
  assert.equal(s.S.sessions.size, 0);
  await s.buy('a', 'pass'); const co = s.pay(); co.amount_total = 499;
  await s.event('checkout.session.completed', co); await s.event('checkout.session.completed', co);
  const kept = JSON.parse(s.kv.get(`consent:${co.id}`));
  assert.equal(kept.words, CONSENT.pass); assert.equal(kept.payment, co.payment_intent); assert.equal(kept.account, 'a');
  assert.doesNotMatch(JSON.stringify(kept), /example\.org/);
  assert.deepEqual(subjects(s), ['Your 7-day pass has started']);
  assert.match(s.S.mails[0].text, /£4\.99 once[^]*asked us to start your pass straight away/);
});

test('Pro: no plan is sold while emails can’t be sent; the welcome has the full details; a failed email is retried', async () => {
  const s = shop(); await member(s, 'a');
  assert.equal((await startCheckout({ ...s.env, AUTH_RESEND_API_KEY: '' }, s.user('a'), 'pro-month', { origin: ORIGIN })).status, 503);
  await s.buy('a', 'pro-month'); const co = s.pay();
  s.S.mailDown = true; const e = console.error; console.error = () => {};
  assert.equal((await s.event('checkout.session.completed', co, { id: 'evt_x' })).status, 500);
  console.error = e; s.S.mailDown = false;
  assert.equal((await s.event('checkout.session.completed', co, { id: 'evt_x' })).status, 200);
  assert.deepEqual(subjects(s), ['Welcome to Pro']);
  assert.match(s.S.mails[0].text, /£9 every month until you cancel[^]*Manage billing[^]*full refund[^]*about every 6 months/);
});

test('reminders: yearly 30 and 7 days before; monthly 7 days before, about every 6 months; never after cancelling', async () => {
  const s = shop(); await member(s, 'y'); await member(s, 'm'); await member(s, 'c'); const t = Date.now();
  for (const [u, p] of [['y', 'pro-year'], ['m', 'pro-month'], ['c', 'pro-year']]) { await s.buy(u, p); await s.event('checkout.session.completed', s.pay()); }
  s.S.mails.length = 0;
  const run = (day) => sendReminders(s.env, syncSubscription, t + day * DAY);
  const gone = [...s.S.subs.values()].find((x) => x.metadata.user_id === 'c'); gone.cancel_at_period_end = true; // the event hasn't reached us
  const monthly = [...s.S.subs.values()].find((x) => x.metadata.user_id === 'm');
  assert.equal(await run(334), 0); assert.equal(await run(336), 1); assert.equal(await run(337), 0); assert.equal(await run(359), 1); assert.equal(await run(360), 0);
  assert.deepEqual([...new Set(s.S.mails.map((m) => m.to[0]))], ['y@example.org']);
  assert.match(s.S.mails[0].text, /We’ll take £59 on .* unless you cancel before then/);
  s.S.mails.length = 0; const sentAt = [];
  for (let month = 1; month <= 13; month++) {
    if (await run(month * 30 - 5)) sentAt.push(month);
    monthly.items.data[0].current_period_end += 30 * 86400; await syncSubscription(s.env, monthly.id);
  }
  assert.deepEqual(sentAt, [6, 12]);
  assert.equal(reminderDue({ status: 'past_due', term: 'year', period_end: t + DAY }, 0, t), null);
});

test('cancelling is confirmed once, again after resuming, and a yearly renewal gets its own notice', async () => {
  const s = shop(); await member(s, 'a');
  await s.buy('a', 'pro-year'); const co = s.pay(); await s.event('checkout.session.completed', co); const sub = s.S.subs.get(co.subscription);
  const set = async (v) => { sub.cancel_at_period_end = v; await s.event('customer.subscription.updated', sub); };
  await set(true); await s.event('customer.subscription.updated', sub); await set(false); await set(true);
  assert.deepEqual(subjects(s), ['Welcome to Pro', 'You’ve cancelled Pro', 'You’ve cancelled Pro']);
  await set(false);
  const item = sub.items.data[0]; item.current_period_start = item.current_period_end; item.current_period_end += 365 * 86400;
  const inv = { ...s.invoice(sub, item.current_period_start * 1000, item.current_period_end * 1000), billing_reason: 'subscription_cycle' };
  await s.event('invoice.paid', inv); await s.event('invoice.paid', inv);
  assert.equal(subjects(s).filter((x) => x === 'Your yearly Pro has renewed').length, 1);
});

test('refund on request: all of it in the first 14 days, less days used after a yearly renewal, then none', async () => {
  const s = shop(); await member(s, 'a'); const t = Date.now();
  await s.buy('a', 'pro-year'); const co = s.pay(); await s.event('checkout.session.completed', co); const sub = s.S.subs.get(co.subscription);
  assert.equal((await refundOffer(s.env, 'a', t + 13 * DAY)).pence, 5900);
  assert.equal(await refundOffer(s.env, 'a', t + 20 * DAY), null);
  assert.equal((await cancelAndRefund(s.env, 'a', t + 20 * DAY)).status, 409);
  const item = sub.items.data[0]; item.current_period_start = item.current_period_end; item.current_period_end += 365 * 86400;
  s.invoice(sub, item.current_period_start * 1000, item.current_period_end * 1000); await syncSubscription(s.env, sub.id);
  const offer = await refundOffer(s.env, 'a', item.current_period_start * 1000 + 9.5 * DAY);
  assert.equal(offer.kind, 'renewal'); assert.equal(offer.pence, Math.round(5900 * 355 / 365));
  const r = await cancelAndRefund(s.env, 'a', item.current_period_start * 1000 + 9.5 * DAY);
  assert.equal(r.pence, offer.pence); assert.equal(sub.status, 'canceled');
  assert.deepEqual([...s.S.refunds.values()].map((x) => x.amount), [offer.pence]);
  const m = shop(); await member(m, 'b'); await m.buy('b', 'pro-month'); await m.event('checkout.session.completed', m.pay());
  const both = await Promise.all([cancelAndRefund(m.env, 'b'), cancelAndRefund(m.env, 'b')]);
  assert.ok(both.some((x) => x.pence === 900)); assert.equal(m.S.refunds.size, 1, 'one refund however often it is pressed');
  assert.equal((await m.plan('b')).id, 'free');
});

test('unused free accounts: warned, then deleted a month later; buyers and people who come back are kept', async () => {
  const now = Date.now(); const s = shop(); const old = now - 720 * DAY;
  const bought = new Set(['buyer@example.org']);
  const f = s.env.fetch;
  s.env.fetch = (u, i) => (String(u).includes('/checkout/sessions?') ? Response.json({ data: [...bought].some((e) => decodeURIComponent(u).includes(e)) ? [{ id: 'cs' }] : [] }) : f(u, i));
  s.env.AUTH_SECRET = 'x'.repeat(48);
  for (const id of ['idle', 'buyer', 'keyed', 'passed', 'back']) await member(s, id, old);
  await member(s, 'recent', now - 100 * DAY);
  await s.env.DB.prepare("INSERT INTO licence_claims (key_hash, user_id, key_last4, claimed_at) VALUES ('h', 'keyed', 'KKKK', 1)").run();
  await s.env.DB.prepare("INSERT INTO passes (session_id, user_id, paid_at) VALUES ('cs', 'passed', 1)").run();
  assert.deepEqual(await cleanUpUnusedAccounts(s.env, now), { warned: 2, deleted: 0 });
  assert.deepEqual(await cleanUpUnusedAccounts(s.env, now + 5 * DAY), { warned: 0, deleted: 0 });
  await s.env.DB.prepare("UPDATE users SET last_login_at = ?1 WHERE id = 'back'").bind(now + 6 * DAY).run();
  assert.deepEqual(await cleanUpUnusedAccounts(s.env, now + 31 * DAY), { warned: 0, deleted: 1 });
  const left = (await s.env.DB.prepare('SELECT id FROM users ORDER BY id').all()).results.map((r) => r.id);
  assert.deepEqual(left, ['back', 'buyer', 'keyed', 'passed', 'recent']);
});

test('project enquiries go after 12 months', async () => {
  const now = Date.now(); const gone = [];
  const TRIALS = { list: async () => ({ list_complete: true, keys: [{ name: `illustration-enquiry:${now - 400 * DAY}-a` }, { name: `illustration-enquiry:${now - 300 * DAY}-b` }] }), delete: async (k) => gone.push(k) };
  assert.equal(await cleanUpEnquiries({ TRIALS }, now), 1); assert.match(gone[0], /-a$/);
});

test('/checkout links open the confirm page; paying needs the tick; monthly plans are refused', async () => {
  const s = shop({ NEW_PLANS: undefined, PRICE_SINGLE_TOOL: 'price_tool', PRICE_TEAM: 'price_team' });
  const f = s.env.fetch; s.env.fetch = (u, i) => (String(u).includes('/prices/') ? Response.json({ id: 'price_tool', active: true }) : f(u, i));
  const url = `${ORIGIN}/checkout?plan=tool&tool=reduce-polys&from=extension`;
  const link = await checkoutRoute(new Request(url), s.env);
  assert.equal(link.headers.get('Location'), `${ORIGIN}/buy?plan=tool&tool=reduce-polys&from=extension`);
  const post = (u, body) => checkoutRoute(new Request(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), s.env);
  assert.equal((await post(url, {})).status, 400); assert.equal(s.S.sessions.size, 0);
  assert.equal((await (await post(url, { consent: true })).json()).url, 'https://checkout.stripe.com/x');
  assert.equal(s.last().form.get('metadata[consent_words]'), CONSENT.key);
  const made = s.S.sessions.size;
  for (const p of ['team', 'fullaccess']) {
    assert.equal((await post(`${ORIGIN}/checkout?plan=${p}`, { consent: true })).status, 503);
    assert.match((await checkoutRoute(new Request(`${ORIGIN}/checkout?plan=${p}`), s.env)).headers.get('Location'), /monthly-paused$/);
  }
  assert.equal(s.S.sessions.size, made);
});
