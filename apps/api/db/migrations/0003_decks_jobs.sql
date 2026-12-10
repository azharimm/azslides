-- AzSlides Phase 4: decks (structured JSON in D1) + AI jobs queue table.
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  deck_lang TEXT NOT NULL DEFAULT 'en',
  template TEXT NOT NULL DEFAULT 'minimal',
  layout_mode TEXT NOT NULL DEFAULT 'auto',
  manual_layout TEXT,
  slide_count INTEGER NOT NULL DEFAULT 8,
  mode TEXT NOT NULL DEFAULT 'topic',
  input_text TEXT NOT NULL,
  audience TEXT,
  purpose TEXT,
  source TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'draft_outline',
  outline_json TEXT,
  content_json TEXT,
  credit_job_id TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_decks_user ON decks(user_id, deleted_at, updated_at);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  source TEXT NOT NULL DEFAULT 'free',
  idempotency_key TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  error_code TEXT,
  session_id TEXT,
  key_epoch INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_user_idem ON jobs(user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_jobs_deck ON jobs(deck_id, created_at);
