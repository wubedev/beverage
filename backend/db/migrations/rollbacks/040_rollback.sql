-- Rollback for Migration 040: Customer Order Correction & Cancellation Requests + Customer Updates Timeline
-- Do not execute during normal implementation; retained for emergency rollback on wube_db_test only.

DO $$
BEGIN
  IF current_database() <> 'wube_db_test' THEN
    RAISE EXCEPTION 'Rollback 040 is restricted to wube_db_test (connected: %)', current_database();
  END IF;
END $$;

BEGIN;

DROP INDEX IF EXISTS idx_order_customer_updates_sale;
DROP TABLE IF EXISTS order_customer_updates;

DROP INDEX IF EXISTS idx_order_requests_retailer;
DROP INDEX IF EXISTS idx_order_requests_sale;
DROP INDEX IF EXISTS idx_order_requests_status_created;
DROP INDEX IF EXISTS uq_order_requests_one_pending_per_type;
DROP TABLE IF EXISTS order_requests;

DELETE FROM _migrations WHERE name = '040_order_requests_and_customer_updates.sql';

COMMIT;
