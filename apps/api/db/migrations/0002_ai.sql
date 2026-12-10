-- AzSlides Phase 3: BYOK epoch on sessions, free-credit ledger, daily cap.
ALTER TABLE sessions ADD COLUMN key_epoch INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS credit_ledger (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'available',
  active_job_id TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_budget (
  date_utc TEXT PRIMARY KEY,
  spent_units INTEGER NOT NULL DEFAULT 0,
  cap_units INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_ops (
  op_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  created_at TEXT NOT NULL
);
