/**
 * Remembers which Stripe events have been handled (25 Dec 2026). An event is claimed before delivery and marked done
 * only after it: a repeat of a finished event is skipped, a failed one can be claimed again by Stripe's retry, and two
 * copies arriving together can't both deliver, because the claim is one atomic statement in D1 (env.DB, table
 * stripe_events, migrations/0001_stripe_events.sql).
 *
 * Without the DB binding it falls back to KV markers. Those stop later repeats but not two copies in the same instant.
 */
const STALE_MS = 2 * 60 * 1000; // a claim this old was abandoned (the Worker died part-way), so a retry may take it
const KV_TTL_S = 40 * 86400; // Stripe retries for 3 days and lets you resend by hand for 30
const kvKey = (id) => `stripe-event:${id}`;

/** 'claimed' (deliver it), 'done' (already delivered) or 'busy' (another copy is being delivered now). */
export async function claimEvent(env, event, now = Date.now()) {
  if (!env.DB) return await env.TRIALS.get(kvKey(event.id)) ? 'done' : 'claimed';
  const claimed = await env.DB.prepare(`
    INSERT INTO stripe_events (id, type, status, attempts, claimed_at) VALUES (?1, ?2, 'processing', 1, ?3)
    ON CONFLICT (id) DO UPDATE SET status = 'processing', attempts = attempts + 1, claimed_at = ?3, error = NULL
      WHERE stripe_events.status = 'failed' OR (stripe_events.status = 'processing' AND stripe_events.claimed_at < ?4)
    RETURNING id`).bind(event.id, String(event.type || ''), now, now - STALE_MS).first();
  if (claimed) return 'claimed';
  const row = await env.DB.prepare('SELECT status FROM stripe_events WHERE id = ?1').bind(event.id).first();
  return row?.status === 'done' ? 'done' : 'busy';
}

export async function finishEvent(env, event, now = Date.now()) {
  if (!env.DB) return void await env.TRIALS.put(kvKey(event.id), '1', { expirationTtl: KV_TTL_S });
  await env.DB.prepare("UPDATE stripe_events SET status = 'done', finished_at = ?2, error = NULL WHERE id = ?1").bind(event.id, now).run();
}

export async function failEvent(env, event, error, now = Date.now()) {
  if (!env.DB) return;
  await env.DB.prepare("UPDATE stripe_events SET status = 'failed', finished_at = ?2, error = ?3 WHERE id = ?1")
    .bind(event.id, now, String(error?.message || error).slice(0, 200)).run();
}
