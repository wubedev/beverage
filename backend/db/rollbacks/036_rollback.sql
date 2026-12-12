-- Rollback script for Migration 036 (wube_db_test)
DO $$
BEGIN
  IF current_database() <> 'wube_db_test' THEN
    RAISE EXCEPTION 'Rollback 036 is restricted to wube_db_test';
  END IF;
END $$;

BEGIN;

-- Note: restore full views/functions from verified pre_036 pg_dump backup if structural revert is needed,
-- or remove 036 migration registry entry after restoring pre_036 dump.
DELETE FROM _migrations WHERE name = '036_pre_deployment_financial_and_integrity_fixes.sql';

COMMIT;
