-- Migration 043 (PREPARED - DO NOT APPLY DIRECTLY TO wube_db WITHOUT CUTOVER APPROVAL)
-- Purpose: Allow all authenticated active users (admin, manager, staff, retailer, driver)
--          to own shopping carts, online orders, stock reservations, Chapa payments,
--          order requests, and product reviews via direct user_id / customer_user_id
--          references without creating fake retailer records.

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

-- 1. Carts: support both genuine retailer_id and direct user_id ownership
ALTER TABLE carts
  ALTER COLUMN retailer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(user_id) ON DELETE CASCADE;

ALTER TABLE carts DISABLE TRIGGER trg_carts_updated;

UPDATE carts c
SET user_id = r.user_id
FROM retailers r
WHERE c.retailer_id = r.retailer_id
  AND r.user_id IS NOT NULL
  AND c.user_id IS NULL;

ALTER TABLE carts ENABLE TRIGGER trg_carts_updated;

CREATE UNIQUE INDEX IF NOT EXISTS uq_carts_user_id
  ON carts (user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_carts_retailer_id
  ON carts (retailer_id)
  WHERE retailer_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_carts_owner') THEN
    ALTER TABLE carts
      ADD CONSTRAINT chk_carts_owner CHECK (retailer_id IS NOT NULL OR user_id IS NOT NULL);
  END IF;
END $$;

-- 2. Sales: associate online orders with authenticated customer_user_id while preserving retailer_id
ALTER TABLE sales
  ALTER COLUMN retailer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS customer_user_id INTEGER REFERENCES users(user_id);

UPDATE sales s
SET customer_user_id = COALESCE(r.user_id, s.sold_by)
FROM retailers r
WHERE s.retailer_id = r.retailer_id
  AND s.is_online = true
  AND s.customer_user_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_sales_customer_user_id
  ON sales (customer_user_id)
  WHERE customer_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_user_client_key
  ON sales (customer_user_id, client_order_key)
  WHERE customer_user_id IS NOT NULL AND client_order_key IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sales_owner') THEN
    ALTER TABLE sales
      ADD CONSTRAINT chk_sales_owner CHECK (retailer_id IS NOT NULL OR customer_user_id IS NOT NULL);
  END IF;
END $$;

-- 3. Stock reservations: support user_id alongside retailer_id
ALTER TABLE stock_reservations
  ALTER COLUMN retailer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(user_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_stock_reservations_owner') THEN
    ALTER TABLE stock_reservations
      ADD CONSTRAINT chk_stock_reservations_owner CHECK (retailer_id IS NOT NULL OR user_id IS NOT NULL);
  END IF;
END $$;

-- 4. Payments: allow prepaid Chapa online orders for non-retailer users without fake retailer rows
ALTER TABLE payments
  ALTER COLUMN retailer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(user_id);

CREATE INDEX IF NOT EXISTS idx_payments_user_id
  ON payments (user_id)
  WHERE user_id IS NOT NULL;

-- 5. Order requests & reviews: preserve retailer_id and support direct user_id
ALTER TABLE order_requests
  ALTER COLUMN retailer_id DROP NOT NULL;

ALTER TABLE reviews
  ALTER COLUMN retailer_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(user_id);

-- 6. Ensure v_sale_balance preserves sales where retailer_id IS NULL (online prepaid non-retailer orders)
CREATE OR REPLACE VIEW public.v_sale_balance AS
SELECT s.sale_id,
       s.retailer_id,
       COALESCE(r.business_name, s.customer_name, cu.full_name, 'Online Customer') AS retailer_name,
       s.total AS sale_total,
       COALESCE(sum(p.amount), (0)::numeric) AS total_paid,
       (s.total - COALESCE(sum(p.amount), (0)::numeric)) AS balance,
       s.status,
       s.created_at
FROM sales s
LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
LEFT JOIN users cu ON cu.user_id = COALESCE(s.customer_user_id, s.sold_by)
LEFT JOIN payments p ON p.sale_id = s.sale_id AND p.status = 'active'
WHERE s.status = 'completed'::text
GROUP BY s.sale_id, s.retailer_id, r.business_name, s.customer_name, cu.full_name, s.total, s.status, s.created_at;

INSERT INTO _migrations (name)
VALUES ('043_all_authenticated_user_ordering.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
