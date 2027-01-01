/**
 * How long we keep things (owner's decision, 26 Dec 2026). Runs daily after the other clean-ups.
 *   Project enquiries   12 months.
 *   Unused free accounts 24 months, with a warning email a month before. Never one with a purchase, plan or licence key.
 */
import { handleAccountDeletion } from './account.js';
import { settings } from './auth.js';
import { sendMail } from './orderMail.js';
import { shopOrdersForEmail } from './shopOrders.js';
import { stripe } from './stripe.js';

const DAY = 86_400_000;
const MONTH = 30.4375 * DAY;
const SITE = 'https://www.assetbench.co.uk';
const WARN = 30 * DAY;
const PER_DAY = 50;

export async function cleanUpEnquiries(env, now = Date.now()) {
  if (!env.TRIALS?.list) return 0;
  let gone = 0;
  let cursor;
  do {
    const page = await env.TRIALS.list({ prefix: 'illustration-enquiry:', cursor });
    for (const { name } of page.keys) {
      const at = Number(name.split(':')[1]?.split('-')[0]);
      if (at && at < now - 12 * MONTH) { await env.TRIALS.delete(name); gone += 1; }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return gone;
}

// Not signed in anywhere, and nothing in our own records that was paid for.
const UNUSED = `SELECT id, email, email_norm, last_login_at, warned_at FROM users u WHERE last_login_at < ?1
  AND NOT EXISTS (SELECT 1 FROM sessions WHERE user_id = u.id AND expires_at > ?2)
  AND NOT EXISTS (SELECT 1 FROM factory_jobs WHERE user_id = u.id AND paid = 1)
  AND NOT EXISTS (SELECT 1 FROM passes WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM billing_customers WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM founder_places WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM licence_claims WHERE user_id = u.id)`;

/** Anything bought with this address, here or on Stripe. If Stripe can't say, the account is kept. */
async function boughtSomething(env, email) {
  if ((await shopOrdersForEmail(env, email.trim().toLowerCase())).length) return true;
  const list = await stripe(env, 'GET', `/checkout/sessions?status=complete&limit=1&customer_details[email]=${encodeURIComponent(email)}`);
  return Boolean(list.data?.length);
}

export async function cleanUpUnusedAccounts(env, now = Date.now()) {
  if (!env.DB || !env.STRIPE_SECRET_KEY) return { warned: 0, deleted: 0 };
  const cfg = settings(new Request(SITE), env);
  const out = { warned: 0, deleted: 0 };
  if (!cfg.ready) return out;
  const old = (await env.DB.prepare(`${UNUSED} AND warned_at IS NOT NULL AND warned_at > last_login_at AND warned_at < ?3 LIMIT ${PER_DAY}`).bind(now - 24 * MONTH, now, now - WARN).all()).results;
  const soon = (await env.DB.prepare(`${UNUSED} AND (warned_at IS NULL OR warned_at < last_login_at) LIMIT ${PER_DAY}`).bind(now - 23 * MONTH, now).all()).results;
  for (const [list, warn] of [[old, false], [soon, true]]) {
    for (const user of list) {
      try {
        if (await boughtSomething(env, user.email)) continue;
        if (!warn) { await handleAccountDeletion(env, cfg, user); out.deleted += 1; continue; }
        const on = new Date(now + WARN + DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
        // a refused address counts as warned: nobody reads that mailbox any more
        await sendMail(env, { id: `unused-${user.id}-${user.last_login_at}`, to: user.email, subject: 'Your unused Asset Bench account', text: `You haven’t signed in to Asset Bench for nearly two years, so we’ll delete your account on or after ${on}.\n\nTo keep it, sign in before then: ${SITE}/account\n\nIf you don’t need it, you don’t have to do anything.` });
        await env.DB.prepare('UPDATE users SET warned_at = ?2 WHERE id = ?1').bind(user.id, now).run();
        out.warned += 1;
      } catch (e) { console.error('unused account check failed:', e.message); }
    }
  }
  return out;
}
