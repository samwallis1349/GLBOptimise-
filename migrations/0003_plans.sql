-- Plans bought by an account (worker/accountPlans.js): the 7-day pass, Pro and the founder price. Only adds tables.
CREATE TABLE IF NOT EXISTS billing_customers (
  user_id        TEXT PRIMARY KEY,
  customer_id    TEXT NOT NULL UNIQUE,
  open_session   TEXT,    -- the one unfinished checkout an account can have
  checkout_lock  INTEGER  -- two tabs can't start a checkout at the same moment
);
CREATE TABLE IF NOT EXISTS passes (
  session_id     TEXT PRIMARY KEY, -- the paid checkout, so a repeated event can't add a second week
  payment_intent TEXT,
  user_id        TEXT NOT NULL,
  paid_at        INTEGER NOT NULL,
  refunded_at    INTEGER
);
CREATE INDEX IF NOT EXISTS passes_user ON passes (user_id);
CREATE INDEX IF NOT EXISTS passes_payment ON passes (payment_intent);
CREATE TABLE IF NOT EXISTS subscriptions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  term           TEXT NOT NULL,    -- month | year | founder
  status         TEXT NOT NULL,    -- Stripe's own
  period_end     INTEGER NOT NULL,
  ends_at        INTEGER,          -- set once cancelled: access runs to here
  past_due_since INTEGER,
  refunded_end   INTEGER,          -- the last period that was refunded; a later paid one works again
  synced_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions (user_id);
-- Exactly 50 rows, so a 51st founder has nowhere to go. A place is never handed on once paid for.
CREATE TABLE IF NOT EXISTS founder_places (
  place           INTEGER PRIMARY KEY CHECK (place BETWEEN 1 AND 50),
  user_id         TEXT UNIQUE,
  session_id      TEXT,
  held_until      INTEGER,
  subscription_id TEXT
);
INSERT OR IGNORE INTO founder_places (place)
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50) SELECT i FROM n;
