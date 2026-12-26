-- Subscription notices and unused accounts (worker/planMail.js, worker/retention.js). Only adds a table and columns.
-- One row per email that went out (started:<sub>, remind:<sub>:<renewal>, ended:<sub> …), so nothing is sent twice.
CREATE TABLE IF NOT EXISTS plan_emails (
  id      TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL
);
ALTER TABLE subscriptions ADD COLUMN started_at INTEGER;
ALTER TABLE subscriptions ADD COLUMN period_start INTEGER;
ALTER TABLE subscriptions ADD COLUMN amount INTEGER; -- pence taken at each renewal
ALTER TABLE users ADD COLUMN warned_at INTEGER;      -- when we said an unused free account will be deleted
