/**
 * Emails about paid orders (26 Dec 2026): the buyer's, and an alert to the owner when a paid order needs a person.
 * Sent with Resend, using RESEND_API_KEY, or the sign-in key (AUTH_RESEND_API_KEY) from its own verified domain.
 */
import { CONTACT_EMAIL } from '../src/shared/config/app.js';
import { withSeller } from './seller.js';
import { consentLine } from './consent.js';

const RESEND_API = 'https://api.resend.com/emails';
const SITE = 'https://www.assetbench.co.uk';
const ALERT_TTL_S = 7 * 86400;

/** The key and address to send with, or null when email isn't set up. */
export function mailSender(env) {
  if (env.RESEND_API_KEY) return { key: env.RESEND_API_KEY, from: env.MAIL_FROM || 'Asset Bench <keys@assetbench.co.uk>' };
  if (env.AUTH_RESEND_API_KEY) return { key: env.AUTH_RESEND_API_KEY, from: 'Asset Bench <orders@mail.assetbench.co.uk>' };
  return null;
}

/**
 * True when sent, false when that address was refused (asking again won't help). Throws when it could work later:
 * email isn't set up, the key is wrong, or Resend is busy or down. `id` stops a retry from sending the same email twice.
 */
export async function sendMail(env, { id, to, subject, text, html, purchase = false }) {
  const sender = mailSender(env);
  if (!sender) throw new Error('Email is not set up');
  const body = withSeller({ text, html }, purchase ? env : {});
  const res = await (env.fetch ?? fetch)(RESEND_API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sender.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': id },
    body: JSON.stringify({ from: sender.from, reply_to: CONTACT_EMAIL, to: [to], subject, text: body.text, ...(body.html ? { html: body.html } : {}) }),
  });
  if (res.ok) return true;
  if (res.status === 400 || res.status === 422) return false;
  throw new Error(`Email failed (${res.status})`);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Buyers from before order emails existed are never emailed out of the blue, even if Stripe repeats an old event. */
const EMAILS_SINCE = Date.UTC(2026, 11, 26, 13, 23);
export const isPastOrder = (session) => Number(session?.created) * 1000 < EMAILS_SINCE;

/** The buyer's "here's your order" email, with a link to the page that has it. Same answers as sendMail. */
export function sendOrderEmail(env, { session, to, names, path, note = '' }) {
  const link = `${env.SITE_URL || SITE}${path}`;
  const total = `£${((Number(session.amount_total) || 0) / 100).toFixed(2)}`;
  const agreed = consentLine(session);
  const help = "Keep this email: the link opens your order again later. If something is missing or doesn't work, reply to it.";
  return sendMail(env, {
    id: `order-${session.id}`,
    purchase: true,
    to,
    subject: 'Your Asset Bench order',
    text: `Thanks for your order. You paid ${total}.\n\n${names.map((n) => `- ${n}`).join('\n')}\n\nOpen your order:\n${link}\n\n${note ? `${note}\n\n` : ''}${agreed ? `${agreed}\n\n` : ''}${help}`,
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;color:#15132b">
      <h2 style="margin:0 0 12px">Thanks for your order</h2>
      <p>You paid ${total}.</p>
      <ul>${names.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <p><a href="${esc(link)}" style="display:inline-block;background:#6d28d9;color:#fff;padding:12px 18px;text-decoration:none;font-weight:700">Open your order</a></p>
      ${note ? `<p>${esc(note)}</p>` : ''}
      ${agreed ? `<p>${esc(agreed)}</p>` : ''}
      <p>${help}</p></div>`,
  });
}

// ── Refunds ──
export const ORDER_TTL_S = 6 * 366 * 86400; // orders are kept 6 years (placeholder until the accountant confirms)
const refundKey = (sessionId) => `order-refunded:${sessionId}`;
export const markRefunded = (env, sessionId) => env.TRIALS.put(refundKey(sessionId), '1', { expirationTtl: ORDER_TTL_S });

/** True once a payment was refunded in full. `session` may carry payment_intent.latest_charge, which is checked too. */
export async function isRefunded(env, sessionId, session = null) {
  if (env.TRIALS && await env.TRIALS.get(refundKey(sessionId))) return true;
  if (session?.payment_intent?.latest_charge?.refunded !== true) return false;
  if (env.TRIALS) await markRefunded(env, sessionId);
  return true;
}
export const REFUNDED = { ok: false, refunded: true, error: 'This order was refunded, so its downloads are no longer available.' };

/**
 * Logs a paid order that needs a person, and emails the owner once per `id`. Never throws; returns false if the email
 * didn't go, so the caller can have Stripe try again. Leave customer details out of `lines`: they're logged too.
 */
export async function alertOwner(env, id, subject, lines) {
  console.error('PAID ORDER NEEDS ATTENTION:', subject, '|', lines.join(' | '));
  const seen = `order-alert:${id}`;
  try {
    if (await env.TRIALS.get(seen)) return true;
    const sent = await sendMail(env, { id: `alert-${id}`, to: env.ALERT_EMAIL || CONTACT_EMAIL, subject: `Asset Bench: ${subject}`, text: `${lines.join('\n')}\n\nFind the payment in Stripe: https://dashboard.stripe.com/payments` });
    if (sent) await env.TRIALS.put(seen, '1', { expirationTtl: ALERT_TTL_S });
    return sent;
  } catch (e) {
    console.error('owner alert not sent:', e.message);
    return false;
  }
}
