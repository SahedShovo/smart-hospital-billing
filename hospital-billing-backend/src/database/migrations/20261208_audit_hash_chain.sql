ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS previous_hash varchar(64),
  ADD COLUMN IF NOT EXISTS hash varchar(64);
