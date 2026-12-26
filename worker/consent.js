/**
 * The buyer's "start straight away" tick (26 Dec 2026). UK rules let a digital sale lose its 14-day right to cancel only
 * if the buyer asked for it, accepted that, and was sent a confirmation. So: no sale without the tick, the exact words go
 * on the Stripe payment, a paid one is saved here, and the order email repeats it (orderMail.js).
 *
 * KV consent:<checkout id>: { kind, words, agreedAt, bought, account?, payment, paidAt }, 6 years. No name, email or IP.
 */
import { CONSENT, CONSENT_CONFIRMED } from '../src/shared/config/buyWords.js';
import { ORDER_TTL_S } from './orderMail.js';

export const NEEDS_TICK = 'Please tick the box first, so we can start straight away.';

/** Metadata for the Stripe checkout: the words shown and when they were ticked. */
export const consentMeta = (kind, now = Date.now()) => ({ consent: kind, consent_words: CONSENT[kind], consent_at: new Date(now).toISOString() });

/** Saves what was agreed for a paid checkout. Safe to repeat; does nothing for a sale without a tick. */
export async function saveConsent(env, session) {
  const m = session?.metadata ?? {};
  if (!m.consent || !env.TRIALS) return;
  const key = `consent:${session.id}`;
  if (await env.TRIALS.get(key)) return;
  await env.TRIALS.put(key, JSON.stringify({
    kind: m.consent,
    words: m.consent_words,
    agreedAt: m.consent_at,
    bought: m.orderId || m.basket_ref || [m.plan, m.tool].filter(Boolean).join(':') || m.kind || '',
    ...(m.user_id ? { account: m.user_id } : {}),
    payment: (typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id) ?? null,
    paidAt: new Date().toISOString(),
  }), { expirationTtl: ORDER_TTL_S });
}

export const longDate = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

/** The confirmation for the buyer's email, or '' when nothing was ticked. */
export function consentLine(session) {
  const m = session?.metadata ?? {};
  return CONSENT_CONFIRMED[m.consent] ? `On ${longDate(m.consent_at)} ${CONSENT_CONFIRMED[m.consent]}. You keep your legal rights if anything is faulty or not as described.` : '';
}
