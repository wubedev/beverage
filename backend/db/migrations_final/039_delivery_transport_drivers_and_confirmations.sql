-- Migration 039: Customer Transport Options, Two Company Drivers Config, Assignment History & Customer Receipt Confirmation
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

-- ── 1. Transport option on sales ─────────────────────────────────────────────
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS transport_option TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_transport_option_check') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_transport_option_check
      CHECK (transport_option IS NULL OR transport_option IN ('own_transport', 'company_vehicle'));
  END IF;
END $$;

UPDATE sales
SET transport_option = CASE
  WHEN delivery_type = 'owner_delivery' THEN 'company_vehicle'
  WHEN is_online = true AND delivery_type = 'pickup' THEN 'own_transport'
  ELSE transport_option
END
WHERE is_online = true AND transport_option IS NULL;

-- ── 2. Dedicated Company Drivers & Vehicles table ────────────────────────────
CREATE TABLE IF NOT EXISTS company_drivers (
  company_driver_id SERIAL PRIMARY KEY,
  user_id INTEGER UNIQUE REFERENCES users(user_id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  suggested_username TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  vehicle_label TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO company_drivers (full_name, suggested_username, phone, vehicle_label, is_active)
VALUES
  ('Seid', 'seid_driver', '0911223322', 'Company Car 1', true),
  ('Biniyam', 'biniyam_driver', '0988776655', 'Company Car 2', true)
ON CONFLICT (suggested_username) DO UPDATE
SET full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone,
    vehicle_label = EXCLUDED.vehicle_label,
    is_active = true,
    updated_at = NOW();

-- If matching driver accounts already exist, link them automatically
UPDATE company_drivers cd
SET user_id = u.user_id,
    updated_at = NOW()
FROM users u
WHERE u.username = cd.suggested_username
  AND u.role = 'driver'
  AND cd.user_id IS NULL;

-- Deactivate leftover test driver accounts without deleting any historical records or assignments
UPDATE users
SET is_active = false
WHERE role = 'driver'
  AND username NOT IN ('seid_driver', 'biniyam_driver')
  AND is_active = true;

-- ── 3. Assignment history & customer receipt confirmation on deliveries ──────
ALTER TABLE deliveries
  ADD COLUMN IF NOT EXISTS driver_assigned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS driver_assigned_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assignment_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS customer_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_confirmed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_deliveries_driver_id ON deliveries (driver_id) WHERE driver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_company_drivers_active ON company_drivers (is_active, company_driver_id);

INSERT INTO _migrations (name)
VALUES ('039_delivery_transport_drivers_and_confirmations.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
