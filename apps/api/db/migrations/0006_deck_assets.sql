-- AzSlides Phase V3: deck image assets (metadata in D1, binary blobs in R2 or local /data/uploads).
CREATE TABLE IF NOT EXISTS deck_assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'upload',
  credit TEXT,
  storage_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deck_assets_deck ON deck_assets(deck_id, created_at);
CREATE INDEX IF NOT EXISTS idx_deck_assets_user ON deck_assets(user_id);
