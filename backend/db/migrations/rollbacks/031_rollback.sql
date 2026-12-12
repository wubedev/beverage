-- Rollback 031: Remove customer structured delivery address & coordinates columns

BEGIN;

ALTER TABLE sales
  DROP COLUMN IF EXISTS delivery_subcity,
  DROP COLUMN IF EXISTS delivery_kebele,
  DROP COLUMN IF EXISTS delivery_house_no,
  DROP COLUMN IF EXISTS delivery_landmark,
  DROP COLUMN IF EXISTS delivery_lat,
  DROP COLUMN IF EXISTS delivery_lng;

COMMIT;
