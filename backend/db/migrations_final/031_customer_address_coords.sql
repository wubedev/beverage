-- Migration 031: Customer structured delivery address & optional geolocation coordinates
-- Target DB: wube_db_test ONLY

BEGIN;

ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS delivery_subcity VARCHAR(120),
  ADD COLUMN IF NOT EXISTS delivery_kebele VARCHAR(60),
  ADD COLUMN IF NOT EXISTS delivery_house_no VARCHAR(80),
  ADD COLUMN IF NOT EXISTS delivery_landmark VARCHAR(200),
  ADD COLUMN IF NOT EXISTS delivery_lat NUMERIC(10, 7),
  ADD COLUMN IF NOT EXISTS delivery_lng NUMERIC(10, 7);

INSERT INTO _migrations (name) VALUES ('031_customer_address_coords.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
