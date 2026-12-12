-- Migration 041: User Password Lifecycle (Forced First-Login Change & Token Revocation)
-- Target database: wube_db_test ONLY

DO $$
BEGIN
  IF current_database() <> 'wube_db_test' THEN
    RAISE EXCEPTION 'Migration 041 is restricted to wube_db_test (connected: %)', current_database();
  END IF;
END $$;

BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;

COMMIT;
