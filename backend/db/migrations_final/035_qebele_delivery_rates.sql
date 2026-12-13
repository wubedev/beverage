-- Migration 035: Qebele-based Delivery Rates (Fixed Origin: Qebele 02) & Historical Rate Snapshot
-- Target database: wube_db_test ONLY

DO $$
BEGIN
  IF current_database() IN ('template0', 'template1', 'beverage_db', 'beverage_test', 'wube_db_test') THEN
    RAISE EXCEPTION 'Migration blocked on protected or non-target database: %', current_database();
  END IF;
  IF current_database() = 'postgres'
     AND COALESCE(current_setting('app.allow_supabase_migration', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Migration blocked on protected database postgres without explicit app.allow_supabase_migration=true';
  END IF;
  IF COALESCE(current_setting('app.allow_migration', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Migration requires explicit session approval (SET app.allow_migration = ''true'') on database: %', current_database();
  END IF;
  IF current_database() = 'wube_db'
     AND COALESCE(current_setting('app.allow_prod_migration', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Production migration refused on wube_db without explicit app.allow_prod_migration=true';
  END IF;
  IF to_regclass('public.users') IS NULL OR to_regclass('public.sales') IS NULL THEN
    RAISE EXCEPTION 'Target database % lacks prerequisite core tables (users/sales)', current_database();
  END IF;
END $$;
BEGIN;

ALTER TABLE delivery_rates
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS origin_qebele TEXT NOT NULL DEFAULT 'Qebele 02';

ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS delivery_rate_applied NUMERIC(12,2);

-- Seed initial owner-supplied Qebele 01..10 delivery rates per Crate/Dozen for all active categories
INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, origin_qebele, is_active)
SELECT
  c.category_id,
  q.zone,
  0::numeric,
  q.rate,
  q.rate,
  'Qebele 02',
  true
FROM categories c
CROSS JOIN (
  VALUES
    ('Qebele 01', 10.00),
    ('Qebele 02',  0.00),
    ('Qebele 03', 10.00),
    ('Qebele 04', 20.00),
    ('Qebele 05', 30.00),
    ('Qebele 06', 40.00),
    ('Qebele 07', 50.00),
    ('Qebele 08', 60.00),
    ('Qebele 09', 70.00),
    ('Qebele 10', 80.00)
) AS q(zone, rate)
WHERE COALESCE(c.is_active, true) = true
ON CONFLICT (category_id, zone) DO UPDATE
SET fee_per_order = 0,
    fee_per_crate = EXCLUDED.fee_per_crate,
    fee_per_unit = EXCLUDED.fee_per_unit,
    origin_qebele = 'Qebele 02',
    is_active = true,
    updated_at = NOW();

INSERT INTO _migrations (name)
VALUES ('035_qebele_delivery_rates.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
