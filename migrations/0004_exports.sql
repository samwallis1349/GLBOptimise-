-- Free export allowance (worker/exports.js). Only adds tables. An export is a tool name and a random ID: no file names,
-- file contents or IP addresses.
CREATE TABLE IF NOT EXISTS exports (
  user_id    TEXT NOT NULL,
  id         TEXT NOT NULL,             -- made in the browser, so asking again about the same export is one row
  tool       TEXT NOT NULL,
  month      TEXT NOT NULL,             -- YYYY-MM, UTC
  counted    INTEGER NOT NULL,          -- 1: uses the free allowance, 0: covered by a pass, Pro or a licence key
  state      TEXT NOT NULL DEFAULT 'started' CHECK (state IN ('started', 'done', 'failed')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS exports_month ON exports (user_id, month);
CREATE INDEX IF NOT EXISTS exports_age ON exports (created_at);
-- What a deleted account had used this month, so deleting it and signing up again doesn't refill the allowance.
-- Holds a keyed hash of the email, never the email, and is cleared when the month ends.
CREATE TABLE IF NOT EXISTS export_carryover (
  email_hash TEXT NOT NULL,
  month      TEXT NOT NULL,
  used       INTEGER NOT NULL,
  PRIMARY KEY (email_hash, month)
);
