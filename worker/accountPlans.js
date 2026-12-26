/**
 * What an account has bought (25 Dec 2026): the 7-day pass, Pro (monthly or yearly) and the founder price.
 *
 *   pass     £4.99 once: unlimited exports for 7 days from payment, no renewal; another adds 7 days
 *   pro      £9/month or £79/year
 *   founder  £59/year for the first 50 yearly members, kept while subscribed. 50 people ever: see founder_places
 *
 * They belong to the account, not to a key, so nothing here touches licence keys (stripe.js). Stripe is always asked
 * for a subscription's state instead of trusting the event that mentioned it, so events may repeat or come in any order.
 *
 * NEW_PLANS = "on" sells the pass and stops selling the £4.99 tool, Full Access and Lifetime. Anything else puts it back
 * as it was. PRO_PLANS = "on" as well sells Pro and the founder price (launch 2; the pages also need PRO_ON_SALE in
 * src/shared/config/pricing.js). Plans already bought keep working either way. Price IDs: PRICE_PASS_7DAY, and for Pro
 * PRICE_PRO_MONTHLY, PRICE_PRO_YEARLY, PRICE_FOUNDER_YEARLY.
 */
import { sellerAddress, sellerLine } from './seller.js';
import { consentMeta, NEEDS_TICK } from './consent.js';
import { alertOwner, mailSender } from './orderMail.js';
import { COOLING_DAYS, mailEnded, mailPass, mailRenewed, mailStarted } from './planMail.js';
import { countStep } from './steps.js';
import { STRIPE_PLANS, stripe } from './stripe.js';
import { SALE } from '../src/shared/config/pricing.js';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
export const PASS_MS = 7 * DAY;
const GRACE_MS = 7 * DAY; // a failed renewal keeps access this long while Stripe retries the card
const CHECKOUT_MIN = 31; // Stripe's shortest is 30 minutes
const KIND = 'account_plan';
const PLANS = {
  pass: { mode: 'payment', price: 'PRICE_PASS_7DAY', shown: SALE.pass },
  'pro-month': { mode: 'subscription', price: 'PRICE_PRO_MONTHLY', term: 'month', shown: SALE.month },
  'pro-year': { mode: 'subscription', price: 'PRICE_PRO_YEARLY', term: 'year', shown: SALE.year },
};
const FOUNDER_PRICE = 'PRICE_FOUNDER_YEARLY';

const idOf = (v) => (typeof v === 'string' ? v : v?.id ?? null);
const path = (kind, id) => `/${kind}/${encodeURIComponent(id)}`;

export const newPlansOn = (env) => Boolean(env.NEW_PLANS === 'on' && env.DB && env.STRIPE_SECRET_KEY && env[PLANS.pass.price]);
/** Pro has its own switch, so the pass can be sold without it. */
export const proOn = (env) => Boolean(newPlansOn(env) && env.PRO_PLANS === 'on' && env[FOUNDER_PRICE] && Object.values(PLANS).every((p) => env[p.price]));

/** For the plan buttons: what's on sale, and how many founder places are free. */
export async function plansOnSale(env) {
  if (!newPlansOn(env)) return { on: false, pro: false, founderLeft: 0 };
  if (!proOn(env)) return { on: true, pro: false, founderLeft: 0 };
  return { on: true, pro: true, founderLeft: await env.DB.prepare('SELECT COUNT(*) AS n FROM founder_places WHERE user_id IS NULL').first('n') };
}

// ── What an account may do now ──
/** When the passes run out: each adds 7 days to what's left, or starts from its payment. */
export function passEnd(passes) {
  return passes.filter((p) => !p.refunded_at).sort((a, b) => a.paid_at - b.paid_at).reduce((end, p) => Math.max(end, p.paid_at) + PASS_MS, 0);
}
export function subscriptionWorks(s, now) {
  if (s.refunded_end && s.period_end <= s.refunded_end) return false;
  if (s.status === 'past_due') return now < (s.past_due_since ?? 0) + GRACE_MS;
  return s.status === 'active' || s.status === 'trialing';
}
const RENEWING = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']);

async function subscriptionsOf(env, userId, now) {
  const read = async () => (await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?1').bind(userId).all()).results;
  const subs = await read();
  // the paid time is over and no event said what came next: ask Stripe, at most every 10 minutes
  const stale = subs.filter((s) => RENEWING.has(s.status) && now > s.period_end && now - s.synced_at > 10 * 60_000);
  if (!stale.length || !env.STRIPE_SECRET_KEY) return subs;
  try { for (const s of stale) await syncSubscription(env, s.id, now); } catch (e) { console.error('subscription check failed:', e.message); return subs; }
  return read();
}

/**
 * { id: 'free' | 'pass' | 'pro' | 'licence', name, unlimited, tools: [ids], until, renews, term, pence, paymentProblem,
 * keepUntil }. pence is what Pro costs at each renewal; keepUntil is when a failed payment ends it.
 * Claimed licence keys count for the account too, so they work on any device it signs in on.
 */
export async function planOf(env, userId, now = Date.now()) {
  const [subs, passes, claims] = await Promise.all([
    subscriptionsOf(env, userId, now),
    env.DB.prepare('SELECT paid_at, refunded_at FROM passes WHERE user_id = ?1').bind(userId).all(),
    env.DB.prepare('SELECT key_hash FROM licence_claims WHERE user_id = ?1').bind(userId).all(),
  ]);
  const licences = (await Promise.all(claims.results.map((c) => env.TRIALS.get(`lic:${c.key_hash}`, 'json')))).filter((r) => r?.status === 'active');
  const tools = [...new Set(licences.filter((r) => r.plan === 'tool' && r.tool).map((r) => r.tool))];
  const base = { tools, until: null, renews: false, term: null, pence: null, paymentProblem: false, keepUntil: null };
  const passUntil = passEnd(passes.results);
  const sub = subs.filter((s) => subscriptionWorks(s, now)).sort((a, b) => b.period_end - a.period_end)[0];
  if (sub) return { ...base, id: 'pro', name: sub.term === 'founder' ? 'Pro (founder)' : 'Pro', unlimited: true, term: sub.term, until: sub.ends_at ?? sub.period_end, renews: !sub.ends_at, pence: sub.amount ?? null, paymentProblem: sub.status === 'past_due', keepUntil: sub.status === 'past_due' ? (sub.past_due_since ?? 0) + GRACE_MS : null };
  const full = licences.find((r) => ['allaccess', 'fullaccess', 'team'].includes(r.plan));
  if (full) return { ...base, id: 'licence', name: STRIPE_PLANS[full.plan].name, unlimited: true };
  if (passUntil > now) return { ...base, id: 'pass', name: '7-day pass', unlimited: true, until: passUntil };
  return { ...base, id: 'free', name: 'Free', unlimited: false, paymentProblem: subs.some((s) => s.status === 'past_due' || s.status === 'unpaid') };
}

/** A subscription that will take another payment, so a second one mustn't be sold and the account can't be deleted. */
export async function renewingSubscription(env, userId) {
  const subs = await subscriptionsOf(env, userId, Date.now());
  return subs.find((s) => RENEWING.has(s.status) && !s.ends_at) ?? subs.find((s) => RENEWING.has(s.status)) ?? null;
}

// ── Founder places ──
/** Holds a place for this account, or null when all 50 are gone. One atomic statement, so two buyers can't share one. */
export async function holdFounderPlace(env, userId, now = Date.now()) {
  const until = now + (CHECKOUT_MIN + 5) * 60_000;
  const own = await env.DB.prepare('SELECT place, subscription_id FROM founder_places WHERE user_id = ?1').bind(userId).first();
  if (own?.subscription_id) return null; // had it once; the founder price is only kept while subscribed
  if (own) {
    await env.DB.prepare('UPDATE founder_places SET held_until = ?2, session_id = NULL WHERE place = ?1').bind(own.place, until).run();
    return own.place;
  }
  const take = () => env.DB.prepare('UPDATE OR IGNORE founder_places SET user_id = ?1, held_until = ?2, session_id = NULL WHERE place = (SELECT MIN(place) FROM founder_places WHERE user_id IS NULL) RETURNING place').bind(userId, until).first('place');
  const place = await take();
  if (place) return place;
  // full: free the checkouts that were left unfinished, but only once Stripe says they can't be paid any more
  const { results } = await env.DB.prepare('SELECT place, session_id FROM founder_places WHERE subscription_id IS NULL AND held_until < ?1').bind(now).all();
  for (const row of results) if (!row.session_id || await closeSession(env, row.session_id)) await freePlace(env, row.place, row.session_id);
  return results.length ? take() : null;
}
const freePlace = (env, place, sessionId) => env.DB.prepare('UPDATE founder_places SET user_id = NULL, session_id = NULL, held_until = NULL WHERE place = ?1 AND subscription_id IS NULL AND session_id IS ?2').bind(place, sessionId).run();

/** True once this checkout can't be paid. A finished one is delivered instead, and answers false. */
async function closeSession(env, id) {
  try { await stripe(env, 'POST', `${path('checkout/sessions', id)}/expire`, {}); return true; } catch (e) { if (!e.status || e.status >= 500 || e.status === 429) throw e; }
  let session;
  try { session = await stripe(env, 'GET', path('checkout/sessions', id)); } catch (e) { if (e.status === 404) return true; throw e; }
  if (session.status !== 'complete') return session.status === 'expired';
  await deliverPlan(env, session);
  return false;
}

// ── Buying ──
const fail = (status, error) => ({ status, error });

/** Starts a checkout for a signed-in account: { url } or { status, error }. The price is chosen here, never by the page. */
export async function startCheckout(env, user, planId, { origin, cancelPath = '/account', consent = false }) {
  const plan = Object.hasOwn(PLANS, planId) ? PLANS[planId] : null;
  if (!plan) return fail(400, 'Choose a plan.');
  if (!newPlansOn(env) || (plan.mode === 'subscription' && !proOn(env))) return fail(503, 'Plans aren’t on sale at the moment.');
  if (planId === 'pass' && !consent) return fail(400, NEEDS_TICK);
  if (!mailSender(env) || !sellerAddress(env)) return fail(503, 'Plans aren’t on sale at the moment.'); // the law asks for emails after each sale and before renewals, and for our address
  if (await renewingSubscription(env, user.id)) return fail(409, 'You already have Pro. Use Manage billing to change it.');

  let row = await env.DB.prepare('SELECT * FROM billing_customers WHERE user_id = ?1').bind(user.id).first();
  if (!row) {
    const customer = await stripe(env, 'POST', '/customers', { email: user.email, metadata: { user_id: user.id } });
    await env.DB.prepare('INSERT INTO billing_customers (user_id, customer_id) VALUES (?1, ?2) ON CONFLICT DO NOTHING').bind(user.id, customer.id).run();
  }
  const now = Date.now();
  row = await env.DB.prepare('UPDATE billing_customers SET checkout_lock = ?2 WHERE user_id = ?1 AND (checkout_lock IS NULL OR checkout_lock < ?3) RETURNING *').bind(user.id, now, now - 60_000).first();
  if (!row) return fail(409, 'A checkout is already opening. Please wait a moment.');
  let place = null;
  try {
    // an earlier checkout left open in another tab could otherwise be paid as well
    if (row.open_session && !await closeSession(env, row.open_session) && await renewingSubscription(env, user.id)) return fail(409, 'You already have Pro.');
    if (planId === 'pro-year') place = await holdFounderPlace(env, user.id);
    const metadata = { kind: KIND, plan: planId, user_id: user.id, ...(place ? { founder: 'yes' } : {}), ...(planId === 'pass' ? consentMeta('pass', now) : {}) };
    const session = await stripe(env, 'POST', '/checkout/sessions', {
      mode: plan.mode,
      customer: row.customer_id,
      customer_update: { name: 'auto', address: 'auto' },
      payment_method_types: { 0: 'card' }, // paid or not at once, so a founder place is never left in doubt
      line_items: { 0: { price: env[place ? FOUNDER_PRICE : plan.price], quantity: 1 } },
      success_url: `${origin}/account?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${cancelPath}`,
      expires_at: Math.floor(now / 1000) + CHECKOUT_MIN * 60,
      metadata,
      ...(plan.mode === 'payment' ? { invoice_creation: { enabled: true, invoice_data: { footer: `${sellerLine(env)}.` } }, payment_intent_data: { metadata } } : { subscription_data: { metadata } }),
    });
    // a wrong price ID must never charge anything but the price on our page: the buyer isn't given this checkout
    const pence = Math.round(Number((place ? SALE.founder : plan.shown).slice(1)) * 100);
    if (session.amount_total !== pence || session.currency !== 'gbp') {
      await closeSession(env, session.id);
      throw new Error(`${place ? FOUNDER_PRICE : plan.price} would charge ${session.amount_total} ${session.currency}, not ${pence} gbp`);
    }
    await env.DB.prepare('UPDATE billing_customers SET open_session = ?2 WHERE user_id = ?1').bind(user.id, session.id).run();
    if (place && !await env.DB.prepare('UPDATE founder_places SET session_id = ?2 WHERE place = ?1 AND user_id = ?3 RETURNING place').bind(place, session.id, user.id).first()) {
      place = null; // lost while Stripe was answering: this checkout must not be paid
      await closeSession(env, session.id);
      return fail(409, 'Please try again.');
    }
    return { url: session.url, founder: Boolean(place) };
  } catch (e) {
    console.error('plan checkout failed:', e.message);
    if (place) await env.DB.prepare('UPDATE founder_places SET user_id = NULL, session_id = NULL, held_until = NULL WHERE place = ?1 AND user_id = ?2 AND subscription_id IS NULL').bind(place, user.id).run();
    return fail(502, 'The checkout can’t be opened right now. Please try again.');
  } finally {
    await env.DB.prepare('UPDATE billing_customers SET checkout_lock = NULL WHERE user_id = ?1').bind(user.id).run();
  }
}

/** The buyer is back from Stripe, perhaps before the event is: { ok } once it's paid and theirs. */
export async function confirmCheckout(env, user, sessionId) {
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)) return false;
  let session;
  try { session = await stripe(env, 'GET', path('checkout/sessions', sessionId)); } catch (e) { if (e.status === 404) return false; throw e; }
  if (session.metadata?.kind !== KIND || session.metadata.user_id !== user.id) return false;
  return deliverPlan(env, session);
}

/** Gives the account what a paid checkout bought. Safe to repeat. */
async function deliverPlan(env, session, now = Date.now()) {
  const { user_id: userId, founder } = session.metadata ?? {};
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return false;
  if (session.mode === 'subscription') {
    const subscription = idOf(session.subscription);
    if (founder) await env.DB.prepare('UPDATE founder_places SET subscription_id = ?2, held_until = NULL WHERE user_id = ?1 AND subscription_id IS NULL').bind(userId, subscription).run();
    await syncSubscription(env, subscription, now);
  } else {
    await env.DB.prepare('INSERT INTO passes (session_id, payment_intent, user_id, paid_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING').bind(session.id, idOf(session.payment_intent), userId, now).run();
  }
  // only one of the event, its repeats and the buyer coming back finds it still open, so a payment is counted once
  if (await env.DB.prepare('UPDATE billing_customers SET open_session = NULL WHERE user_id = ?1 AND open_session = ?2 RETURNING user_id').bind(userId, session.id).first()) await countStep(env, 'payment_completed');
  // Sales for the owner's /api/stats (amount and currency only)
  if (session.livemode) {
    const sale = { productId: `stripe:${session.metadata.plan}`, source: 'stripe', cents: Number(session.amount_total) || 0, currency: String(session.currency || 'gbp').toUpperCase(), createdAt: new Date(now).toISOString() };
    await env.TRIALS.put(`site-sale:${session.id}`, JSON.stringify(sale), { metadata: sale });
  }
  return true;
}

/** Copies a subscription's present state from Stripe. False when it isn't one of these plans. */
export async function syncSubscription(env, id, now = Date.now()) {
  const asked = Date.now();
  let sub;
  try { sub = await stripe(env, 'GET', path('subscriptions', id)); } catch (e) { if (e.status === 404) return false; throw e; }
  if (sub.metadata?.kind !== KIND) return false;
  const item = sub.items?.data?.[0];
  const priceId = idOf(item?.price);
  const term = priceId === env[FOUNDER_PRICE] ? 'founder' : item?.price?.recurring?.interval === 'year' ? 'year' : 'month';
  const end = (sub.current_period_end ?? item?.current_period_end ?? 0) * 1000; // moved to the item in newer Stripe versions
  const periodStart = (sub.current_period_start ?? item?.current_period_start ?? sub.start_date ?? 0) * 1000;
  const start = (sub.start_date ?? sub.created ?? 0) * 1000 || periodStart;
  const endsAt = sub.cancel_at ? sub.cancel_at * 1000 : sub.cancel_at_period_end ? end : null;
  await env.DB.prepare(`
    INSERT INTO subscriptions (id, user_id, term, status, period_end, ends_at, past_due_since, synced_at, started_at, period_start, amount)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, CASE WHEN ?4 = 'past_due' THEN ?7 END, ?8, ?9, ?10, ?11)
    ON CONFLICT (id) DO UPDATE SET term = ?3, status = ?4, period_end = ?5, ends_at = ?6, synced_at = ?8, started_at = ?9, period_start = ?10, amount = ?11,
      past_due_since = CASE WHEN ?4 = 'past_due' THEN COALESCE(past_due_since, ?7) END
    WHERE synced_at <= ?8`).bind(id, sub.metadata.user_id, term, sub.status, end, endsAt, now, asked, start, periodStart, item?.price?.unit_amount ?? null).run();
  return true;
}

// ── Webhook ──
/** Any refund ends the pass it paid for: a buyer who cancels gets back only the days they haven't used. */
const endPass = async (env, o, now) => Boolean(await env.DB.prepare('UPDATE passes SET refunded_at = COALESCE(refunded_at, ?2) WHERE payment_intent = ?1 RETURNING session_id').bind(idOf(o.payment_intent) ?? '', now).first());

/** A full refund (or a dispute) ends what that payment bought, at once. False when it wasn't one of these plans. */
async function paymentTakenBack(env, o, now, disputed = false) {
  const pi = idOf(o.payment_intent);
  if (!pi) return false;
  if (await endPass(env, o, now)) return true;
  const customer = idOf(o.customer) ?? idOf((await stripe(env, 'GET', path('payment_intents', pi)).catch((e) => { if (e.status === 404) return null; throw e; }))?.customer);
  const known = customer && await env.DB.prepare('SELECT user_id FROM billing_customers WHERE customer_id = ?1').bind(customer).first();
  if (!known) return false;
  let invoiceId = idOf(o.invoice);
  if (!invoiceId) invoiceId = idOf((await stripe(env, 'GET', `/invoice_payments?payment[type]=payment_intent&payment[payment_intent]=${encodeURIComponent(pi)}`)).data?.[0]?.invoice);
  if (!invoiceId) throw new Error('A refunded payment has no invoice yet'); // Stripe asks again
  const invoice = await stripe(env, 'GET', path('invoices', invoiceId));
  const sub = idOf(invoice.subscription) ?? idOf(invoice.parent?.subscription_details?.subscription);
  if (!sub) throw new Error('A refunded pass was not recorded yet');
  const end = Math.max(...(invoice.lines?.data ?? []).map((l) => l.period?.end ?? 0)) * 1000;
  await syncSubscription(env, sub, now);
  await markPeriodRefunded(env, sub, end);
  const now2 = await env.DB.prepare('SELECT period_end, status FROM subscriptions WHERE id = ?1').bind(sub).first();
  // refunding the time that's running now also stops the next payment; an older month given back doesn't
  if (!disputed && now2 && now2.status !== 'canceled' && end >= now2.period_end) await endSubscription(env, sub);
  if (disputed) await alertOwner(env, `dispute-${pi}`, 'a Pro payment is disputed', [`Subscription: ${sub}`, 'Pro has stopped for this account, but the subscription will still renew. Decide in Stripe whether to cancel it.']);
  return true;
}
const markPeriodRefunded = (env, sub, end) => env.DB.prepare('UPDATE subscriptions SET refunded_end = MAX(COALESCE(refunded_end, 0), ?2) WHERE id = ?1').bind(sub, end).run();

/** Ends a subscription now, so nothing more is taken. Safe to repeat. */
async function endSubscription(env, id) {
  try { await stripe(env, 'DELETE', path('subscriptions', id)); } catch (e) {
    if (e.status !== 404 && (await stripe(env, 'GET', path('subscriptions', id))).status !== 'canceled') throw e;
  }
  await syncSubscription(env, id);
}

// ── Changing your mind: 14 days from starting Pro (all of it back), and from each yearly renewal (less the days used) ──
/** { sub, kind: 'first' | 'renewal', until, pence } while a refund is due on request, or null. */
export async function refundOffer(env, userId, now = Date.now()) {
  const { results } = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?1').bind(userId).all();
  for (const s of results) {
    if (!subscriptionWorks(s, now) || s.status === 'past_due' || !s.amount || !s.started_at) continue;
    // the day after it started is day 1, so the offer runs to the end of day 14
    if (now < s.started_at + (COOLING_DAYS + 1) * DAY) return { sub: s.id, kind: 'first', until: s.started_at + COOLING_DAYS * DAY, pence: s.amount };
    if (s.term !== 'month' && s.period_start > s.started_at + DAY && now < s.period_start + (COOLING_DAYS + 1) * DAY) {
      const days = Math.round((s.period_end - s.period_start) / DAY);
      const used = Math.min(days, Math.max(1, Math.ceil((now - s.period_start) / DAY)));
      return { sub: s.id, kind: 'renewal', until: s.period_start + COOLING_DAYS * DAY, pence: Math.round(s.amount * (days - used) / days) };
    }
  }
  return null;
}

/** The buyer's own request: refunds that payment and ends Pro now. { pence } or { status, error }. */
export async function cancelAndRefund(env, userId, now = Date.now()) {
  const offer = await refundOffer(env, userId, now);
  if (!offer) return fail(409, 'There’s no Pro payment that can be refunded here. Contact us if you think that’s wrong.');
  try {
    const invoice = (await stripe(env, 'GET', `/invoices?subscription=${encodeURIComponent(offer.sub)}&status=paid&limit=1`)).data?.[0];
    if (!invoice) throw new Error('no paid invoice');
    const paidPence = Number(invoice.amount_paid) || 0;
    const pence = offer.kind === 'first' ? paidPence : Math.min(paidPence, offer.pence);
    if (pence > 0) {
      const pi = idOf(invoice.payment_intent) ?? idOf((await stripe(env, 'GET', `/invoice_payments?invoice=${encodeURIComponent(invoice.id)}&status=paid`)).data?.[0]?.payment?.payment_intent);
      if (!pi) throw new Error('no payment on the invoice');
      // one refund per invoice, however often the button is pressed
      await stripe(env, 'POST', '/refunds', { payment_intent: pi, amount: pence, reason: 'requested_by_customer' }, { once: `pro-refund-${invoice.id}` });
    }
    await endSubscription(env, offer.sub);
    return { pence };
  } catch (e) {
    console.error('Pro refund failed:', e.message);
    await alertOwner(env, `pro-refund-${offer.sub}`, 'a Pro refund needs you', [`Subscription: ${offer.sub}`, `Reason: ${e.message}`, 'The customer asked for a refund on their account page. Check in Stripe that it was refunded and cancelled.']);
    return fail(502, 'The refund didn’t go through yet. We’ve been told and will sort it out.');
  }
}

/** One verified Stripe event. True when it was about these plans, so stripe.js needn't look at it. Throws to be retried. */
export async function planEvent(env, event) {
  const o = event.data?.object ?? {};
  const now = (Number(event.created) || Math.floor(Date.now() / 1000)) * 1000;
  const ours = [o.metadata, o.parent?.subscription_details?.metadata, o.subscription_details?.metadata].some((m) => m?.kind === KIND);
  if (!env.DB) { if (ours) throw new Error('The accounts database is not connected'); return false; }
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (!ours) return false;
      if (!await deliverPlan(env, o, now)) return true;
      if (o.mode === 'subscription') await mailStarted(env, idOf(o.subscription));
      else {
        const { results } = await env.DB.prepare('SELECT paid_at, refunded_at FROM passes WHERE user_id = ?1').bind(o.metadata.user_id).all();
        await mailPass(env, o, passEnd(results));
      }
      return true;
    case 'checkout.session.expired': {
      if (!ours) return false;
      const held = await env.DB.prepare('SELECT place FROM founder_places WHERE session_id = ?1').bind(o.id).first('place');
      if (held) await freePlace(env, held, o.id);
      return true;
    }
    case 'invoice.paid':
    case 'invoice.payment_failed':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const id = event.type.startsWith('customer.') ? o.id : idOf(o.subscription) ?? idOf(o.parent?.subscription_details?.subscription);
      if (!id) return false;
      if (!ours && !await env.DB.prepare('SELECT 1 AS x FROM subscriptions WHERE id = ?1').bind(id).first()) return false;
      if (!await syncSubscription(env, id, now)) return false;
      if (event.type === 'invoice.paid' && o.billing_reason === 'subscription_cycle') await mailRenewed(env, id);
      if (event.type.startsWith('customer.')) await mailEnded(env, id);
      return true;
    }
    case 'charge.refunded':
      return o.refunded ? paymentTakenBack(env, o, now) : endPass(env, o, now);
    case 'charge.dispute.created':
      return paymentTakenBack(env, o, now, true);
    default:
      return false;
  }
}

/** Before an account is deleted: closes its open checkout and forgets what it bought. Founder places stay used. */
export async function forgetPlans(env, userId) {
  const row = await env.DB.prepare('SELECT open_session FROM billing_customers WHERE user_id = ?1').bind(userId).first();
  if (row?.open_session && env.STRIPE_SECRET_KEY && !await closeSession(env, row.open_session) && await renewingSubscription(env, userId)) return false;
  await env.DB.prepare('DELETE FROM plan_emails WHERE EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = ?1 AND instr(plan_emails.id, s.id) > 0)').bind(userId).run();
  await env.DB.batch(['passes', 'subscriptions', 'billing_customers'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?1`).bind(userId)));
  return true;
}
