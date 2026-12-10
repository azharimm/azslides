-- AzSlides Phase 5: pre-revision deck snapshot + revise job payload.
ALTER TABLE decks ADD COLUMN snapshot_json TEXT;
ALTER TABLE jobs ADD COLUMN payload_json TEXT;
