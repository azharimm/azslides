-- AzSlides Phase 6: indexes for cron retention cleanup.
CREATE INDEX IF NOT EXISTS idx_decks_deleted ON decks(deleted_at);
CREATE INDEX IF NOT EXISTS idx_jobs_status_updated ON jobs(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_sessions_revoked ON sessions(revoked_at, expires_at);
CREATE INDEX IF NOT EXISTS idx_ops_created ON idempotency_ops(created_at);
