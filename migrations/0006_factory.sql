-- Character Factory (worker/api/factory.js). Only adds a table. `data` holds what the buyer asked for, what they paid
-- and where each Meshy step is; the files themselves are in the private bucket under factory/<id>/.
CREATE TABLE IF NOT EXISTS factory_jobs (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL,
  data         TEXT NOT NULL,
  paid         INTEGER NOT NULL DEFAULT 0,
  open         INTEGER NOT NULL DEFAULT 0,   -- 1: paid steps still to run
  locked_until INTEGER NOT NULL DEFAULT 0,   -- one request at a time may move a job on, so nothing is started twice
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS factory_jobs_user ON factory_jobs (user_id, created_at);
CREATE INDEX IF NOT EXISTS factory_jobs_open ON factory_jobs (open);
