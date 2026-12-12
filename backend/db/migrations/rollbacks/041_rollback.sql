-- Rollback for Migration 041: User Password Lifecycle
-- Do not execute during normal implementation; retained for emergency rollback on wube_db_test only.

DO $$
BEGIN
  IF current_database() <> 'wube_db_test' THEN
    RAISE EXCEPTION 'Rollback 041 is restricted to wube_db_test (connected: %)', current_database();
  END IF;
END $$;

BEGIN;

ALTER TABLE users
  DROP COLUMN IF EXISTS token_version,
  DROP COLUMN IF EXISTS password_changed_at,
  DROP COLUMN IF EXISTS must_change_password;

DELETE FROM _migrations WHERE name = '041_user_password_lifecycle.sql';

COMMIT;
