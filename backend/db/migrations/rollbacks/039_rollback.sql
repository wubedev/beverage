-- Rollback 039: Revert transport_option, company_drivers, and delivery assignment/confirmation columns on wube_db_test
DO $$
BEGIN
  IF current_database() <> 'wube_db_test' THEN
    RAISE EXCEPTION 'Rollback 039 is restricted to wube_db_test (connected: %)', current_database();
  END IF;
END $$;

BEGIN;

DROP INDEX IF EXISTS idx_company_drivers_active;
DROP INDEX IF EXISTS idx_deliveries_driver_id;

ALTER TABLE deliveries
  DROP COLUMN IF EXISTS driver_assigned_at,
  DROP COLUMN IF EXISTS driver_assigned_by,
  DROP COLUMN IF EXISTS assignment_history,
  DROP COLUMN IF EXISTS customer_confirmed_at,
  DROP COLUMN IF EXISTS customer_confirmed_by;

DROP TABLE IF EXISTS company_drivers;

ALTER TABLE sales
  DROP CONSTRAINT IF EXISTS sales_transport_option_check,
  DROP COLUMN IF EXISTS transport_option;

DELETE FROM _migrations WHERE name = '039_delivery_transport_drivers_and_confirmations.sql';

COMMIT;
