/**
 * The signed-in visitor's account (sign-in itself is worker/auth.js).
 *   GET  /api/account           plan, exports left, refund offer
 *   GET  /api/account/licences | purchases | activity | marketing   the page's other sections (accountSections.js)
 *   GET  /api/account/data      a copy of everything held about the account
 *   POST /api/account/reveal    { licence }: that claimed key in full
 *   POST /api/account/marketing { on }
 *   POST /api/account/signout-everywhere   ends every session of the account, this one too
 *   GET  /api/account/plans     what's on sale (no sign-in needed)
 *   POST /api/account/checkout  { plan: 'pass' | 'pro-month' | 'pro-year', consent? }: { url } of a Stripe checkout
 *   POST /api/account/refund    { confirm: 'REFUND' }: ends Pro and refunds it, within 14 days of starting or of a year renewing
 *   POST /api/account/confirm   { session }: back from Stripe, perhaps before its event
 *   POST /api/account/claim     { key }: ties a licence key to this account. Each key belongs to one account; it keeps
 *                               working in the browsers that already use it either way
 *   POST /api/account/billing   { licence?, to?: 'cancel' | 'card' }: Stripe's billing portal for this account, or for a claimed key's subscription
 *   POST /api/account/delete    { confirm: 'DELETE' }
 */
import { allowed, clearSessionCookies, currentSession, fromOurSite, reply, settings, withCookies } from './auth.js';
import { cancelAndRefund, confirmCheckout, forgetPlans, planOf, plansOnSale, refundOffer, renewingSubscription, startCheckout } from './accountPlans.js';
import { allowance, forgetExports } from './exports.js';
import { deleteFactoryJobs } from './api/factory.js';
import { STRIPE_PLANS, sha256, stripe } from './stripe.js';
import { accountData, activity, marketing, purchases, revealKey, setMarketing } from './accountSections.js';

async function licencesOf(env, userId) {
  const { results } = await env.DB.prepare('SELECT key_hash, key_last4 FROM licence_claims WHERE user_id = ?1 ORDER BY claimed_at').bind(userId).all();
  return Promise.all(results.map(async (c) => {
    const rec = await env.TRIALS.get(`lic:${c.key_hash}`, 'json');
    return { id: c.key_hash, last4: c.key_last4, plan: rec?.plan ?? null, name: STRIPE_PLANS[rec?.plan]?.name ?? 'Licence', tool: rec?.tool ?? null, active: rec?.status === 'active', billing: Boolean(rec?.subscription) };
  }));
}

/** Removes the account itself; the caller has made sure no plan is left on it. */
export async function handleAccountDeletion(env, cfg, user) {
  await forgetExports(env, cfg, user);
  if (env.PACKS) await deleteFactoryJobs(env, user.id); // their characters and files
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM identities WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM licence_claims WHERE user_id = ?1').bind(user.id), // the keys stay valid
    env.DB.prepare('DELETE FROM login_tokens WHERE email_norm = ?1').bind(user.email_norm),
    env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(user.id),
  ]);
}

const SECTIONS = {
  'GET /api/account/licences': { read: async (env, user) => ({ licences: await licencesOf(env, user.id) }) },
  'GET /api/account/activity': { read: activity },
  'GET /api/account/purchases': { limit: 'purchases', read: async (env, user) => ({ purchases: await purchases(env, user) }) },
  'GET /api/account/marketing': { read: async (env, user) => ({ on: await marketing(env, user) }) },
  'GET /api/account/data': { limit: 'my-data', read: async (env, user) => ({ data: await accountData(env, user, await licencesOf(env, user.id)) }) },
};

export async function handleAccount(request, env) {
  const cfg = settings(request, env);
  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (route === 'GET /api/account/plans') return reply({ ok: true, ...await plansOnSale(env) });
  const session = await currentSession(request, env, cfg);
  if (!session) return reply({ ok: false, error: 'Please sign in first.' }, 401);
  const { user } = session;
  if (request.method !== 'GET' && !fromOurSite(request, cfg)) return reply({ ok: false, error: 'Please use the account page.' }, 403);
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};

  if (route === 'GET /api/account') {
    const [plan, customer, exportsLeft, refund] = await Promise.all([
      planOf(env, user.id),
      env.DB.prepare('SELECT 1 AS yes FROM billing_customers WHERE user_id = ?1').bind(user.id).first(),
      allowance(env, cfg, user), refundOffer(env, user.id),
    ]);
    return withCookies(reply({ ok: true, email: user.email, name: user.name, plan, exports: exportsLeft, billing: Boolean(customer), refund: refund && { kind: refund.kind, until: refund.until, pence: refund.pence } }), session.renew);
  }
  const part = SECTIONS[route];
  if (part) {
    if (part.limit && !await allowed(env, cfg, part.limit, user.id, 120, 3600_000)) return reply({ ok: false, error: 'Please wait a while and try again.' }, 429);
    try { return reply({ ok: true, ...await part.read(env, user) }); } catch (e) {
      console.error(`${route} failed:`, e.message);
      return reply({ ok: false, error: 'This part can’t be loaded right now.' }, 502);
    }
  }
  if (route === 'POST /api/account/reveal') {
    if (!await allowed(env, cfg, 'reveal', user.id, 30, 3600_000)) return reply({ ok: false, error: 'Too many tries. Please wait an hour and try again.' }, 429);
    const r = await revealKey(env, user, String(body?.licence ?? ''));
    return r.key ? reply({ ok: true, key: r.key }) : reply({ ok: false, error: r.error }, r.status);
  }
  if (route === 'POST /api/account/marketing') {
    if (typeof body?.on !== 'boolean') return reply({ ok: false, error: 'Please choose yes or no.' }, 400);
    await setMarketing(env, user, body.on);
    return reply({ ok: true, on: body.on });
  }
  if (route === 'POST /api/account/signout-everywhere') {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(user.id).run();
    return withCookies(reply({ ok: true }), clearSessionCookies(cfg));
  }
  if (route === 'POST /api/account/checkout') {
    if (!await allowed(env, cfg, 'checkout', user.id, 20, 3600_000)) return reply({ ok: false, error: 'Too many tries. Please wait an hour and try again.' }, 429);
    const r = await startCheckout(env, user, String(body?.plan ?? ''), { origin: cfg.origin, consent: body?.consent === true });
    return r.url ? reply({ ok: true, url: r.url, founder: r.founder }) : reply({ ok: false, error: r.error }, r.status);
  }
  if (route === 'POST /api/account/refund') {
    if (body?.confirm !== 'REFUND') return reply({ ok: false, error: 'Please confirm the refund.' }, 400);
    if (!await allowed(env, cfg, 'refund', user.id, 10, 3600_000)) return reply({ ok: false, error: 'Too many tries. Please wait an hour and try again.' }, 429);
    const r = await cancelAndRefund(env, user.id);
    return r.error ? reply({ ok: false, error: r.error }, r.status) : reply({ ok: true, pence: r.pence });
  }
  if (route === 'POST /api/account/confirm') {
    if (!await allowed(env, cfg, 'confirm-plan', user.id, 60, 3600_000)) return reply({ ok: false, error: 'Please wait a while and try again.' }, 429);
    const paid = await confirmCheckout(env, user, String(body?.session ?? ''));
    return reply({ ok: true, paid, plan: await planOf(env, user.id) });
  }
  if (route === 'POST /api/account/claim') {
    if (!await allowed(env, cfg, 'claim', user.id, 10, 3600_000)) return reply({ ok: false, error: 'Too many tries. Please wait an hour and try again.' }, 429);
    const key = String(body?.key ?? '').trim().toUpperCase();
    if (!/^[A-F0-9]{8}(-[A-F0-9]{4}){3}-[A-F0-9]{12}$/.test(key)) return reply({ ok: false, error: 'That doesn’t look like a licence key. Copy it exactly as it is on your receipt.' }, 400);
    const hash = await sha256(key);
    const rec = await env.TRIALS.get(`lic:${hash}`, 'json');
    if (!rec) return reply({ ok: false, error: 'We couldn’t find that key. Copy it exactly as it is on your receipt.' }, 404);
    if (rec.status === 'refunded' || rec.status === 'disputed') return reply({ ok: false, error: 'That key is no longer active.' }, 400);
    await env.DB.prepare('INSERT INTO licence_claims (key_hash, user_id, key_last4, claimed_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (key_hash) DO NOTHING').bind(hash, user.id, key.slice(-4), Date.now()).run();
    const owner = await env.DB.prepare('SELECT user_id FROM licence_claims WHERE key_hash = ?1').bind(hash).first();
    if (owner?.user_id !== user.id) return reply({ ok: false, error: 'That key already belongs to another account. Contact us if it’s yours.' }, 409);
    return reply({ ok: true, licences: await licencesOf(env, user.id) });
  }
  if (route === 'POST /api/account/billing') {
    const own = body?.licence ? null : await env.DB.prepare('SELECT customer_id FROM billing_customers WHERE user_id = ?1').bind(user.id).first('customer_id');
    const id = String(body?.licence ?? '');
    const claim = await env.DB.prepare('SELECT 1 AS mine FROM licence_claims WHERE key_hash = ?1 AND user_id = ?2').bind(id, user.id).first();
    const rec = !own && claim ? await env.TRIALS.get(`lic:${id}`, 'json') : null;
    if (!own && !rec?.subscription) return reply({ ok: false, error: 'There’s no subscription on that licence.' }, 404);
    try {
      const sub = own ? null : await stripe(env, 'GET', `/subscriptions/${encodeURIComponent(rec.subscription)}`);
      const ask = { customer: own ?? (typeof sub.customer === 'string' ? sub.customer : sub.customer.id), return_url: `${cfg.origin}/account/billing` };
      const flow = body?.to === 'card' ? { type: 'payment_method_update' }
        : body?.to === 'cancel' ? { type: 'subscription_cancel', subscription_cancel: { subscription: own ? (await renewingSubscription(env, user.id))?.id ?? '' : rec.subscription } } : null;
      const open = (extra) => stripe(env, 'POST', '/billing_portal/sessions', { ...ask, ...extra });
      // straight to the right step; if Stripe won't (say it's already cancelled), its ordinary billing page
      const portal = flow ? await open({ flow_data: flow }).catch(() => open({})) : await open({});
      return reply({ ok: true, url: portal.url });
    } catch (e) {
      console.error('billing portal failed:', e.message);
      return reply({ ok: false, error: 'The billing page can’t be opened right now. Please contact us.' }, 502);
    }
  }
  if (route === 'POST /api/account/delete') {
    if (body?.confirm !== 'DELETE') return reply({ ok: false, error: 'Type DELETE to confirm.' }, 400);
    const pro = await renewingSubscription(env, user.id);
    if (pro && !pro.ends_at) return reply({ ok: false, error: 'You have Pro. Cancel it with Manage billing first, so you aren’t charged again.' }, 409);
    if (!await forgetPlans(env, user.id)) return reply({ ok: false, error: 'You’ve just bought Pro. Cancel it with Manage billing first.' }, 409);
    await setMarketing(env, user, false);
    await handleAccountDeletion(env, cfg, user);
    return withCookies(reply({ ok: true }), clearSessionCookies(cfg));
  }
  return reply({ error: 'Not found' }, 404);
}
