-- Rollback 035: Qebele-based Delivery Rates

BEGIN;

ALTER TABLE sales DROP COLUMN IF EXISTS delivery_rate_applied;
ALTER TABLE delivery_rates
  DROP COLUMN IF EXISTS is_active,
  DROP COLUMN IF EXISTS origin_qebele;

DELETE FROM _migrations WHERE name = '035_qebele_delivery_rates.sql';

COMMIT;
