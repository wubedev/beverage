-- Migration 040: Customer Order Correction & Cancellation Requests + Customer-Visible Updates Timeline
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

-- ── 1. Customer Order Correction & Cancellation Requests ──────────────────────
CREATE TABLE IF NOT EXISTS order_requests (
  request_id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(sale_id) ON DELETE CASCADE,
  retailer_id INTEGER NOT NULL REFERENCES retailers(retailer_id) ON DELETE CASCADE,
  requested_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('address_correction', 'order_correction', 'cancellation')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT NOT NULL,
  requested_changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  current_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  requires_admin_review BOOLEAN NOT NULL DEFAULT true,
  admin_response TEXT,
  customer_message TEXT,
  internal_note TEXT,
  reviewed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_requests_one_pending_per_type
  ON order_requests (sale_id, request_type)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_order_requests_status_created
  ON order_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_requests_sale
  ON order_requests (sale_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_requests_retailer
  ON order_requests (retailer_id, created_at DESC);

-- ── 2. Customer-Visible Order Updates & Admin Custom Messages ────────────────
-- Note: internal_note is strictly for admin/manager/staff audit views and must NEVER be returned to customers.
CREATE TABLE IF NOT EXISTS order_customer_updates (
  update_id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(sale_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status_label TEXT NOT NULL,
  order_status_snapshot TEXT,
  customer_message TEXT,
  internal_note TEXT,
  actor_user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  request_id INTEGER REFERENCES order_requests(request_id) ON DELETE SET NULL,
  is_customer_visible BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_customer_updates_sale
  ON order_customer_updates (sale_id, created_at ASC, update_id ASC);

-- ── 3. Seed baseline "Order received" milestone for existing online orders missing updates ──
INSERT INTO order_customer_updates (
  sale_id, event_type, status_label, order_status_snapshot, customer_message, is_customer_visible, created_at
)
SELECT
  s.sale_id,
  'order_received',
  'Order received',
  CASE
    WHEN s.status = 'voided' THEN 'cancelled'
    ELSE COALESCE(d.status, 'pending')
  END,
  'Your order has been received.',
  true,
  s.created_at
FROM sales s
LEFT JOIN deliveries d ON d.sale_id = s.sale_id
WHERE s.is_online = true
  AND NOT EXISTS (
    SELECT 1 FROM order_customer_updates ocu WHERE ocu.sale_id = s.sale_id
  );

INSERT INTO _migrations (name)
VALUES ('040_order_requests_and_customer_updates.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
