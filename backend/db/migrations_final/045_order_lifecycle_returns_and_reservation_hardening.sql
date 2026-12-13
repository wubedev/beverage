-- Migration 045 (PROPOSAL / UNAPPLIED - DO NOT RUN AGAINST wube_db OR wube_db_test WITHOUT APPROVAL)
-- Purpose: Support full beverage distribution order lifecycle (deferred address confirmation before dispatch,
--          rejected & dispatched states, confirmed-order reservation expiry protection, idempotent dispatch
--          stock deduction tracking, saved customer addresses for opt-in reuse, return inspection & restocking,
--          and structured order status audit history).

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

-- 1. Deliveries: extend status lifecycle ('dispatched', 'rejected') & pre-dispatch address verification flags
ALTER TABLE deliveries
  DROP CONSTRAINT IF EXISTS deliveries_status_check;

ALTER TABLE deliveries
  ADD CONSTRAINT deliveries_status_check
  CHECK (status = ANY (ARRAY[
    'pending'::text,
    'confirmed'::text,
    'processing'::text,
    'ready_for_dispatch'::text,
    'dispatched'::text,
    'assigned'::text,
    'in_transit'::text,
    'out_for_delivery'::text,
    'delivered'::text,
    'failed_delivery'::text,
    'cancelled'::text,
    'rejected'::text
  ]));

ALTER TABLE deliveries
  ADD COLUMN IF NOT EXISTS delivery_details_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispatched_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- Backfill historical deliveries safely without changing historical delivery amounts or statuses
UPDATE deliveries d
SET delivery_details_confirmed = true
FROM sales s
WHERE s.sale_id = d.sale_id
  AND d.delivery_details_confirmed = false
  AND (
    s.delivery_type = 'pickup'
    OR (s.delivery_address IS NOT NULL AND trim(s.delivery_address) <> '' AND s.delivery_zone IS NOT NULL)
    OR d.status IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered')
  );

-- 2. Sales: track idempotent FEFO stock deduction timestamp & rejection metadata
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS stock_deducted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivery_details_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

UPDATE sales s
SET stock_deducted_at = COALESCE(s.stock_deducted_at, s.created_at)
WHERE s.status = 'completed'
  AND s.stock_deducted_at IS NULL
  AND EXISTS (
    SELECT 1 FROM sale_items si
    JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
    WHERE si.sale_id = s.sale_id
  );

ALTER TABLE sales
  DROP CONSTRAINT IF EXISTS sales_order_review_status_check;

ALTER TABLE sales
  ADD CONSTRAINT sales_order_review_status_check
  CHECK (order_review_status IN ('none', 'correction_requested', 'correction_resubmitted', 'approved', 'cancelled', 'rejected'));

-- 3. Stock Reservations: protect confirmed orders from reservation TTL expiry & support 'converted'
ALTER TABLE stock_reservations
  DROP CONSTRAINT IF EXISTS stock_reservations_status_check;

ALTER TABLE stock_reservations
  ADD CONSTRAINT stock_reservations_status_check
  CHECK (status = ANY (ARRAY['active'::text, 'used'::text, 'converted'::text, 'expired'::text, 'cancelled'::text]));

ALTER TABLE stock_reservations
  ADD COLUMN IF NOT EXISTS is_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS converted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_stock_reservations_confirmed_active
  ON stock_reservations (status, is_confirmed, expires_at);

-- 4. Stock Movements: add return restock & return write-off types (preserving all existing movement types)
ALTER TABLE stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_movement_type_check;

ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_movement_type_check
  CHECK (movement_type = ANY (ARRAY[
    'purchase'::text,
    'sale'::text,
    'void_sale'::text,
    'void_purchase'::text,
    'damage'::text,
    'adjustment'::text,
    'reservation'::text,
    'release_reservation'::text,
    'return_restock'::text,
    'return_writeoff'::text
  ]));

-- 5. Optional saved customer addresses (opt-in reuse only — never silently applied without confirmation)
CREATE TABLE IF NOT EXISTS customer_addresses (
  address_id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(user_id) ON DELETE CASCADE,
  retailer_id INTEGER REFERENCES retailers(retailer_id) ON DELETE CASCADE,
  label VARCHAR(80),
  delivery_zone TEXT NOT NULL,
  delivery_subcity TEXT,
  delivery_kebele TEXT,
  delivery_house_no TEXT,
  delivery_landmark TEXT,
  delivery_address TEXT NOT NULL,
  delivery_lat NUMERIC(10,7),
  delivery_lng NUMERIC(10,7),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_customer_addresses_owner CHECK (user_id IS NOT NULL OR retailer_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_customer_addresses_user ON customer_addresses (user_id);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_retailer ON customer_addresses (retailer_id);

-- 6. Returns & Inspection Workflow (sellable / damaged / expired / unsuitable; atomic restocking only for sellable)
CREATE TABLE IF NOT EXISTS order_returns (
  return_id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(sale_id) ON DELETE RESTRICT,
  user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  retailer_id INTEGER REFERENCES retailers(retailer_id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'under_review', 'approved', 'partially_approved', 'rejected', 'completed')),
  refund_decision TEXT NOT NULL DEFAULT 'pending'
    CHECK (refund_decision IN ('pending', 'approved', 'partial', 'none', 'rejected')),
  refund_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  refund_reference TEXT,
  refund_note TEXT,
  admin_note TEXT,
  rejection_reason TEXT,
  reviewed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  stock_restored_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_returns_sale_id ON order_returns (sale_id);
CREATE INDEX IF NOT EXISTS idx_order_returns_status ON order_returns (status, created_at DESC);

CREATE TABLE IF NOT EXISTS order_return_items (
  return_item_id SERIAL PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES order_returns(return_id) ON DELETE CASCADE,
  sale_item_id INTEGER REFERENCES sale_items(item_id) ON DELETE SET NULL,
  product_id INTEGER NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
  requested_quantity INTEGER NOT NULL CHECK (requested_quantity > 0),
  received_quantity INTEGER NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
  sellable_quantity INTEGER NOT NULL DEFAULT 0 CHECK (sellable_quantity >= 0),
  damaged_quantity INTEGER NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
  expired_quantity INTEGER NOT NULL DEFAULT 0 CHECK (expired_quantity >= 0),
  unsuitable_quantity INTEGER NOT NULL DEFAULT 0 CHECK (unsuitable_quantity >= 0),
  inspection_condition TEXT NOT NULL DEFAULT 'pending'
    CHECK (inspection_condition IN ('pending', 'sellable', 'damaged', 'expired', 'unsuitable', 'mixed')),
  unit VARCHAR(20) NOT NULL CHECK (unit IN ('Crate', 'Dozen')),
  unit_price NUMERIC(12,2),
  restock_batch_id INTEGER REFERENCES stock_batches(batch_id) ON DELETE SET NULL,
  inspection_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_return_item_classification_sum
    CHECK ((sellable_quantity + damaged_quantity + expired_quantity + unsuitable_quantity) <= GREATEST(received_quantity, requested_quantity))
);

CREATE INDEX IF NOT EXISTS idx_order_return_items_return_id ON order_return_items (return_id);

-- 7. Structured immutable status audit history
CREATE TABLE IF NOT EXISTS order_status_history (
  history_id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(sale_id) ON DELETE CASCADE,
  delivery_id INTEGER REFERENCES deliveries(delivery_id) ON DELETE SET NULL,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  changed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  actor_role TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_sale ON order_status_history (sale_id, created_at ASC);

INSERT INTO _migrations (name)
VALUES ('045_order_lifecycle_returns_and_reservation_hardening.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
