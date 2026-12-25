-- Stripe webhook events already handled, so a repeated event never delivers twice (worker/stripeEvents.js).
-- Only adds a table. No payment details are kept: just the event's id, type and outcome.
CREATE TABLE IF NOT EXISTS stripe_events (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('processing', 'done', 'failed')),
  attempts    INTEGER NOT NULL DEFAULT 1,
  claimed_at  INTEGER NOT NULL,
  finished_at INTEGER,
  error       TEXT
);
CREATE INDEX IF NOT EXISTS stripe_events_unfinished ON stripe_events (status, claimed_at) WHERE status <> 'done';
