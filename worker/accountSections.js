/**
 * The parts of the account page that load by themselves (26 Dec 2026), so one failing leaves the rest working. Each is
 * for the signed-in account only: the caller (account.js) passes the user from the session, never one from the request.
 *   purchases        shop orders paid with the account's verified email, with the order pages that hold their downloads
 *   activity         exports: this month's count, the latest (tool and time only) and the tools used most recently
 *   revealKey        one claimed licence key in full. Keys aren't stored, so it's made again from its Stripe payment
 *   marketing        on the email list or not. Off unless the person joined it or turned it on
 *   accountData      everything above and the account itself, for "Download my data"
 */
import { basketOrderLink, basketOrderNames } from './basketCheckout.js';
import { monthOf } from './exports.js';
import { isRefunded } from './orderMail.js';
import { PACK_LINK_ID, packOrderLink } from './packs.js';
import { shopOrderLink, shopOrdersForEmail } from './shopOrders.js';
import { keyForRef, sha256, stripe } from './stripe.js';

const MAX_PAGES = 5; // of 100 payments
const titled = (id) => String(id || '').split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/** Paid Stripe checkouts made with this email address, newest first. */
async function paidSessions(env, email) {
  if (!env.STRIPE_SECRET_KEY) return [];
  const want = email.toLowerCase();
  const found = new Map();
  for (const typed of new Set([email, want])) {
    let after = '';
    for (let i = 0; i < MAX_PAGES; i += 1) {
      const list = await stripe(env, 'GET', `/checkout/sessions?status=complete&limit=100&customer_details[email]=${encodeURIComponent(typed)}&expand[]=data.payment_intent.latest_charge${after && `&starting_after=${encodeURIComponent(after)}`}`);
      const page = list.data ?? [];
      // Stripe's filter is only a first pass: an order is theirs when the address is exactly the same
      for (const s of page) if (s.payment_status !== 'unpaid' && String(s.customer_details?.email ?? '').trim().toLowerCase() === want) found.set(s.id, s);
      if (!list.has_more || !page.length) break;
      after = page.at(-1).id;
    }
  }
  return [...found.values()];
}

/** [{ name, pence, currency, at, state, url }]. state: 'ready' (download), 'order' (view it), 'refunded' or 'help' (we have to send it). */
export async function purchases(env, user) {
  const [orders, sessions] = await Promise.all([shopOrdersForEmail(env, user.email.toLowerCase()), paidSessions(env, user.email)]);
  const byOrder = new Map(orders.map((o) => [o.orderId, {
    name: o.productName || 'Shop order', pence: Number.isFinite(Number(o.priceGbp)) ? Math.round(Number(o.priceGbp) * 100) : null, currency: 'gbp',
    at: Date.parse(o.paidAt || o.createdAt) || null, state: o.status === 'delivered' ? 'ready' : 'order', status: o.status, url: o.viewUrl,
  }]));
  const row = async (s) => {
    const basket = s.metadata?.source === 'shop_basket';
    const pack = (s.payment_link?.id ?? s.payment_link) === PACK_LINK_ID;
    const made = s.metadata?.kind === 'shop_order';
    if (!basket && !pack && !made) return null; // plans and keys have their own sections
    const refunded = await isRefunded(env, s.id, s);
    const base = { pence: Number(s.amount_total) || 0, currency: s.currency || 'gbp', at: (Number(s.created) || 0) * 1000 };
    if (made) {
      const known = byOrder.get(s.metadata.orderId);
      byOrder.delete(s.metadata.orderId);
      const link = known || refunded ? null : await shopOrderLink(env, s);
      const order = { name: 'Shop order', state: link ? 'order' : 'help', url: link?.path ?? null, ...known, ...(link ? { name: link.names[0] } : {}), ...base };
      return refunded ? { ...order, state: 'refunded', url: null } : order;
    }
    const names = basket ? await basketOrderNames(env, s) : [];
    if (refunded) return { ...base, name: names.join(', ') || (pack && titled(s.client_reference_id)) || 'Shop order', state: 'refunded', url: null };
    const link = basket ? await basketOrderLink(env, s) : await packOrderLink(env, s);
    if (link) return { ...base, name: names.join(', ') || link.names.join(', '), state: 'ready', url: link.path };
    // merchandise has nothing to download, and a basket too old to be on file needs a person
    return { ...base, name: names.join(', ') || (pack && titled(s.client_reference_id)) || 'Shop order', state: names.length ? 'order' : 'help', url: names.length ? `/basket/thanks?session_id=${encodeURIComponent(s.id)}` : null };
  };
  const paid = (await Promise.all(sessions.map(row))).filter(Boolean);
  return [...paid, ...byOrder.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/** An export that failed was given back, so it isn't one. No file names exist to show: only the tool is recorded. */
export async function activity(env, user, now = Date.now()) {
  const [count, recent, tools] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM exports WHERE user_id = ?1 AND month = ?2 AND state != 'failed'").bind(user.id, monthOf(now)).first('n'),
    env.DB.prepare("SELECT tool, created_at AS at FROM exports WHERE user_id = ?1 AND state != 'failed' ORDER BY created_at DESC LIMIT 50").bind(user.id).all(),
    env.DB.prepare("SELECT tool FROM exports WHERE user_id = ?1 AND state != 'failed' GROUP BY tool ORDER BY MAX(created_at) DESC LIMIT 8").bind(user.id).all(),
  ]);
  return { month: count, recent: recent.results, tools: tools.results.map((r) => r.tool) };
}

/** The key behind one of this account's claims: { key } or { status, error }. */
export async function revealKey(env, user, id) {
  const mine = await env.DB.prepare('SELECT 1 AS yes FROM licence_claims WHERE key_hash = ?1 AND user_id = ?2').bind(id, user.id).first();
  if (!mine) return { status: 404, error: 'That key isn’t on this account.' };
  const lost = { status: 404, error: 'We can’t show this one here. It’s in the email you got when you bought it, or ask for it again at Find your keys and orders.' };
  const rec = await env.TRIALS.get(`lic:${id}`, 'json');
  if (!rec?.sessionId) return lost;
  let ref = rec.sessionId;
  try {
    const session = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(rec.sessionId)}`);
    ref = session.metadata?.licence_ref || session.id;
  } catch (e) { if (e.status !== 404) return { status: 502, error: 'The key can’t be fetched right now. Please try again.' }; }
  const key = await keyForRef(env, ref);
  return await sha256(key) === id ? { key } : lost; // never show one that isn't the key they claimed
}

const listKey = (user) => `subscriber:${user.email.trim().toLowerCase()}`;
export const marketing = async (env, user) => Boolean(await env.TRIALS.get(listKey(user)));
export async function setMarketing(env, user, on) {
  if (!on) await env.TRIALS.delete(listKey(user));
  else if (!await marketing(env, user)) {
    const record = { email: user.email.trim().toLowerCase(), source: 'account', at: new Date().toISOString() };
    await env.TRIALS.put(listKey(user), JSON.stringify(record), { metadata: { source: record.source, at: record.at } });
  }
}

const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
/** A copy of what we hold about this account, in plain words. No keys, tokens or codes that could be used to get in. */
export async function accountData(env, user, licences) {
  const all = async (sql) => (await env.DB.prepare(sql).bind(user.id).all()).results;
  const [about, ways, signedIn, subs, passes, founder, exports, onList, bought, made] = await Promise.all([
    env.DB.prepare('SELECT created_at, last_login_at FROM users WHERE id = ?1').bind(user.id).first(),
    all('SELECT provider, created_at FROM identities WHERE user_id = ?1'),
    all('SELECT created_at, expires_at FROM sessions WHERE user_id = ?1 ORDER BY created_at'),
    all('SELECT term, status, amount, started_at, period_end, ends_at FROM subscriptions WHERE user_id = ?1'),
    all('SELECT paid_at, refunded_at FROM passes WHERE user_id = ?1 ORDER BY paid_at'),
    env.DB.prepare('SELECT place FROM founder_places WHERE user_id = ?1').bind(user.id).first('place'),
    all('SELECT tool, state, created_at FROM exports WHERE user_id = ?1 ORDER BY created_at'),
    marketing(env, user), purchases(env, user),
    all('SELECT data FROM factory_jobs WHERE user_id = ?1 ORDER BY created_at'),
  ]);
  return {
    made: new Date().toISOString(),
    account: { email: user.email, name: user.name ?? null, created: iso(about?.created_at), lastSignIn: iso(about?.last_login_at), emailNews: onList },
    signInMethods: ways.map((w) => ({ method: w.provider, added: iso(w.created_at) })),
    signedInNow: signedIn.map((s) => ({ since: iso(s.created_at), until: iso(s.expires_at) })),
    // only for people who have had one, so nobody reads about a plan that isn't on sale
    ...(subs.length ? { pro: subs.map((s) => ({ plan: s.term, status: s.status, pricePence: s.amount, started: iso(s.started_at), paidUntil: iso(s.period_end), ends: iso(s.ends_at) })) } : {}),
    ...(founder ? { founderPlace: founder } : {}),
    passes: passes.map((p) => ({ paid: iso(p.paid_at), refunded: iso(p.refunded_at) })),
    licenceKeys: licences.map((l) => ({ name: l.name, tool: l.tool, endsWith: l.last4, active: l.active })),
    purchases: bought.map((p) => ({ name: p.name, pricePence: p.pence, currency: p.currency, bought: iso(p.at), refunded: p.state === 'refunded' })),
    ...(made.length ? { characterFactory: made.map((r) => { const j = JSON.parse(r.data); return { name: j.name, asked: j.prompt || 'a picture', made: iso(j.created), paidPence: j.orders.filter((o) => o.status === 'paid').reduce((n, o) => n + o.pence, 0) }; }) } : {}),
    exports: exports.map((e) => ({ tool: e.tool, at: iso(e.created_at), result: e.state })),
  };
}
