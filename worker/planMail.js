/**
 * The emails UK rules ask for about the 7-day pass and Pro (26 Dec 2026): what was bought and agreed, Pro's full details,
 * reminders before renewals, the notice when a year renews, and the end of a subscription. Each goes out once
 * (plan_emails). Wording: legal-drafts; the solicitor checks it before launch.
 */
import { APP_NAME, CONTACT_EMAIL } from '../src/shared/config/app.js';
import { CANCEL_FORM, planOffer, REMIND_DAYS } from '../src/shared/config/buyWords.js';
import { FREE_ALLOWANCES } from '../src/shared/config/pricing.js';
import { SELLER } from '../src/shared/config/seller.js';
import { sellerAddress, sellerLine } from './seller.js';
import { consentLine, longDate } from './consent.js';
import { alertOwner, sendMail } from './orderMail.js';

const DAY = 86_400_000;
export const COOLING_DAYS = 14;
const SITE = 'https://www.assetbench.co.uk';
export const pounds = (pence) => `£${(pence / 100).toFixed(pence % 100 ? 2 : 0)}`;
const every = (term) => (term === 'month' ? 'month' : 'year');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const withTime = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

/** Sends it unless it has gone already. Throws if it couldn't, so the event or tomorrow's run tries again. */
async function once(env, id, to, subject, lines, key = id) {
  if (!to) return false;
  const claimed = await env.DB.prepare('INSERT INTO plan_emails (id, sent_at) VALUES (?1, ?2) ON CONFLICT DO NOTHING RETURNING id').bind(id, Date.now()).first();
  if (!claimed) return false;
  const foot = `${sellerLine(env)}. Terms: ${SITE}/terms. Refunds: ${SITE}/refunds`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;color:#15132b"><h2 style="margin:0 0 12px">${esc(subject)}</h2>${lines.map((l) => (Array.isArray(l) ? `<ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(l)}</p>`)).join('')}<p style="color:#6b6790;font-size:13px">${esc(foot)}</p></div>`;
  const text = `${lines.map((l) => (Array.isArray(l) ? l.map((x) => `- ${x}`).join('\n') : l)).join('\n\n')}\n\n${foot}`;
  try {
    if (!await sendMail(env, { id: `plan-${key}`, to, subject, text, html })) await alertOwner(env, `plan-mail-${id}`, 'a plan email was refused', [`Email: ${id}`, 'The address was refused. The customer’s details are in Stripe.']);
    return true;
  } catch (e) {
    await env.DB.prepare('DELETE FROM plan_emails WHERE id = ?1').bind(id).run();
    throw e;
  }
}

const HOW = `To cancel: sign in at ${SITE}/account and choose Manage billing, or reply to this email.`;
const emailOf = (env, userId) => env.DB.prepare('SELECT email FROM users WHERE id = ?1').bind(userId).first('email');
const subOf = (env, id) => env.DB.prepare('SELECT s.*, u.email FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE s.id = ?1').bind(id).first();

export async function mailPass(env, session, until) {
  await once(env, `pass:${session.id}`, await emailOf(env, session.metadata.user_id), 'Your 7-day pass has started', [
    `Thanks for your order. You paid ${pounds(Number(session.amount_total) || 0)} once. Your pass gives you unlimited exports and batch until ${withTime(until)} (UK time). It doesn’t renew.`,
    consentLine(session),
    'What you’ve bought:',
    [
      'Unlimited exports and batch in the Asset Bench website tools, on any device you sign in on.',
      'It works in current versions of Chrome, Edge, Firefox and Safari. Large models need a computer with enough memory.',
      'Browser extensions, the Cloud API, Windows editions, Pro AI images, premium pipeline runs and the Shop are separate.',
    ],
    `If something doesn’t work or you have a complaint, reply to this email or write to ${CONTACT_EMAIL}. We’ll repair or replace what’s faulty, and if we can’t, you can have some or all of your money back.`,
    `${CANCEL_FORM.before} ${CANCEL_FORM.after}`,
    CANCEL_FORM.title,
    `To ${[SELLER.name, sellerAddress(env), CONTACT_EMAIL].filter(Boolean).join(', ')}:`,
    ...CANCEL_FORM.lines,
  ].filter(Boolean));
}

export async function mailStarted(env, subId) {
  const s = await subOf(env, subId);
  if (!s) return;
  const price = pounds(s.amount);
  await once(env, `started:${s.id}`, s.email, 'Welcome to Pro', [
    `You paid ${price} today. Pro renews at ${price} every ${every(s.term)} until you cancel. Next payment: ${longDate(s.period_end)}.`,
    HOW,
    `Changed your mind? Tell us by ${longDate(s.started_at + COOLING_DAYS * DAY)} for a full refund: use the refund button at ${SITE}/account, or reply to this email.`,
    'What you’ve signed up for:',
    [
      ...(s.term === 'founder' ? [`You have the founder price. It stays ${price} a year while you’re subscribed. If you cancel or have a refund, your place isn’t resold and you can’t get it back.`] : []),
      ...planOffer(s.term === 'month' ? 'pro-month' : 'pro-year').points.filter((x) => !x.startsWith('The least')),
      `The least you’ll pay is ${price}.`,
      'If you cancel, Pro works until the end of the time you’ve paid for, and you aren’t charged again.',
    ],
  ]);
}

/** On the day a year renews: the new 14 days to change your mind. */
export async function mailRenewed(env, subId) {
  const s = await subOf(env, subId);
  if (!s || s.term === 'month') return;
  await once(env, `renewed:${s.id}:${s.period_end}`, s.email, 'Your yearly Pro has renewed', [
    `We’ve taken ${pounds(s.amount)} for another year. You have until ${longDate(s.period_start + COOLING_DAYS * DAY)} to cancel this renewal. We’ll refund ${pounds(s.amount)} less the days used.`,
    `To cancel it: use the refund button at ${SITE}/account, or reply to this email.`,
  ]);
}

/** After a cancellation, or when it has ended. Resuming clears it, so cancelling again is confirmed again. */
export async function mailEnded(env, subId) {
  const s = await subOf(env, subId);
  if (!s) return;
  const over = s.status === 'canceled';
  if (!over && !s.ends_at) { await env.DB.prepare('DELETE FROM plan_emails WHERE id = ?1').bind(`ended:${s.id}`).run(); return; }
  await once(env, `ended:${s.id}`, s.email, over ? 'Your Pro subscription has ended' : 'You’ve cancelled Pro', over
    ? ['Your Pro subscription has ended, and you won’t be charged again.', 'If you’re due a refund, it goes back to the card you paid with within 14 days.', `Your account is still there, with ${FREE_ALLOWANCES.exportsPerMonth} free exports a month.`]
    : [`Pro works until ${longDate(s.ends_at)}. You won’t be charged again.`, `Changed your mind? You can turn it back on before then at ${SITE}/account.`], `ended:${s.id}:${s.ends_at ?? 'now'}`);
}

/**
 * Which reminder this subscription is due now, or null. Yearly: 30 and 7 days before each renewal. Monthly: 7 days
 * before a payment, about every 6 months (`last` is the renewal the last reminder was about, or when Pro started).
 */
export function reminderDue(s, last, now) {
  const days = (s.period_end - now) / DAY;
  if (s.status !== 'active' || s.ends_at || days <= 0) return null;
  if (s.term === 'month') return days <= REMIND_DAYS.month && s.period_end - last >= 175 * DAY ? 'remind' : null;
  return days <= REMIND_DAYS.yearSecond ? 'remind7' : days <= REMIND_DAYS.yearFirst ? 'remind30' : null;
}

/** Every day at 3am. `sync` asks Stripe for the present state first, so nobody who has just cancelled is reminded. */
export async function sendReminders(env, sync, now = Date.now()) {
  if (!env.DB || !env.STRIPE_SECRET_KEY) return 0;
  const { results } = await env.DB.prepare("SELECT id FROM subscriptions WHERE status = 'active' AND ends_at IS NULL AND period_end > ?1 AND period_end <= ?2 ORDER BY period_end").bind(now, now + REMIND_DAYS.yearFirst * DAY).all();
  let sent = 0;
  const failed = [];
  for (const { id } of results) {
    try {
      const before = await subOf(env, id);
      if (!before) continue;
      const lastSent = await env.DB.prepare("SELECT MAX(CAST(substr(id, ?2) AS INTEGER)) AS at FROM plan_emails WHERE id LIKE ?1").bind(`remind:${id}:%`, `remind:${id}:`.length + 1).first('at');
      const last = lastSent || before.started_at || before.period_start || 0;
      if (!reminderDue(before, last, now)) continue;
      await sync(env, id);
      const s = await subOf(env, id);
      const kind = reminderDue(s, last, now);
      if (!kind) continue;
      const price = pounds(s.amount);
      const on = longDate(s.period_end);
      if (await once(env, `${kind}:${id}:${s.period_end}`, s.email, `Your Pro subscription renews on ${on}`, [
        `We’ll take ${price} on ${on} unless you cancel before then. After that it’s ${price} every ${every(s.term)} until you cancel.`,
        HOW,
      ])) sent += 1;
    } catch (e) { failed.push(`${id}: ${e.message}`); }
  }
  if (failed.length) await alertOwner(env, `reminders-${new Date(now).toISOString().slice(0, 10)}`, `${APP_NAME} renewal reminders failed`, [...failed.slice(0, 20), 'They will be tried again tomorrow.']);
  return sent;
}
