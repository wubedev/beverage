BEGIN;

-- 030_online_ordering_enhancements.sql
-- Online Ordering, Chapa API v2 Test Mode Idempotency, Stock Concurrency & Delivery Enhancements
-- Target: wube_db_test (do NOT apply blindly to wube_db without schema reconciliation audit)

-- 1. Sales: additive customer snapshot & idempotency metadata (no conflicting order_status column)
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_name VARCHAR(150);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(30);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS client_order_key VARCHAR(100);

UPDATE sales s
SET is_online = true
WHERE s.is_online = false
  AND (
    EXISTS (SELECT 1 FROM chapa_transactions ct WHERE ct.sale_id = s.sale_id)
    OR EXISTS (SELECT 1 FROM deliveries d WHERE d.sale_id = s.sale_id)
    OR s.notes ILIKE 'Online order%'
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_retailer_client_key
  ON sales (retailer_id, client_order_key)
  WHERE client_order_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sales_online_payment_created
  ON sales (is_online, payment_status, created_at DESC);

-- 2. sale_payments: allow 'chapa' alongside existing methods
ALTER TABLE sale_payments DROP CONSTRAINT IF EXISTS sale_payments_method_check;
ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_method_check
  CHECK (method::text = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text, 'chapa'::text, 'other'::text]));

-- 3. stock_reservations: support explicit 'cancelled' state & concurrency indexes
ALTER TABLE stock_reservations DROP CONSTRAINT IF EXISTS stock_reservations_status_check;
ALTER TABLE stock_reservations ADD CONSTRAINT stock_reservations_status_check
  CHECK (status = ANY (ARRAY['active'::text, 'used'::text, 'expired'::text, 'cancelled'::text]));

CREATE INDEX IF NOT EXISTS idx_stock_reservations_sale_id
  ON stock_reservations (sale_id);

CREATE INDEX IF NOT EXISTS idx_stock_reservations_product_active_expires
  ON stock_reservations (product_id, status, expires_at);

-- 4. chapa_transactions: Chapa v2 fulfillment idempotency & audit state
ALTER TABLE chapa_transactions DROP CONSTRAINT IF EXISTS chapa_transactions_status_check;
ALTER TABLE chapa_transactions ADD CONSTRAINT chapa_transactions_status_check
  CHECK (status = ANY (ARRAY[
    'pending'::text, 'success'::text, 'failed'::text,
    'cancelled'::text, 'incomplete'::text, 'blocked'::text, 'expired'::text
  ]));

ALTER TABLE chapa_transactions ADD COLUMN IF NOT EXISTS chapa_reference TEXT;
ALTER TABLE chapa_transactions ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(100);
ALTER TABLE chapa_transactions ADD COLUMN IF NOT EXISTS fulfillment_attempted_at TIMESTAMPTZ;
ALTER TABLE chapa_transactions ADD COLUMN IF NOT EXISTS fulfillment_completed_at TIMESTAMPTZ;
ALTER TABLE chapa_transactions ADD COLUMN IF NOT EXISTS verification_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chapa_transactions ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_chapa_transactions_idempotency_key
  ON chapa_transactions (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chapa_transactions_sale_status
  ON chapa_transactions (sale_id, status);

-- 5. deliveries: operational dispatch/pickup workflow + audit tracking + UNIQUE(sale_id)
ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_status_check;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_status_check
  CHECK (status = ANY (ARRAY[
    'pending'::text, 'confirmed'::text, 'processing'::text, 'ready_for_dispatch'::text,
    'assigned'::text, 'in_transit'::text, 'out_for_delivery'::text,
    'delivered'::text, 'failed_delivery'::text, 'cancelled'::text
  ]));

ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS previous_status VARCHAR(30);
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS status_changed_by INTEGER REFERENCES users(user_id);
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ;

DELETE FROM deliveries d1
USING deliveries d2
WHERE d1.sale_id = d2.sale_id
  AND d1.delivery_id > d2.delivery_id;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deliveries_sale_id_key') THEN
    ALTER TABLE deliveries ADD CONSTRAINT deliveries_sale_id_key UNIQUE (sale_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_deliveries_driver_status
  ON deliveries (driver_id, status);

CREATE INDEX IF NOT EXISTS idx_deliveries_status_created
  ON deliveries (status, created_at DESC);

-- 6. Fix fn_allocate_fefo & void_sale unit consistency (and drop unused broken uuid overload)
DROP FUNCTION IF EXISTS public.fn_allocate_fefo(uuid, uuid, integer);

CREATE OR REPLACE FUNCTION public.fn_allocate_fefo(
  p_sale_item_id integer,
  p_product_id integer,
  p_quantity integer
) RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  remaining INTEGER := p_quantity;
  v_unit VARCHAR(20);
  batch RECORD;
BEGIN
  SELECT COALESCE(si.sale_unit, c.category_unit)
  INTO v_unit
  FROM sale_items si
  JOIN products p ON p.product_id = si.product_id
  JOIN categories c ON c.category_id = p.category_id
  WHERE si.item_id = p_sale_item_id;

  IF v_unit IS NULL THEN
    SELECT c.category_unit
    INTO v_unit
    FROM products p
    JOIN categories c ON c.category_id = p.category_id
    WHERE p.product_id = p_product_id;
  END IF;

  FOR batch IN
    SELECT batch_id, quantity_on_hand, unit_cost
    FROM stock_batches
    WHERE product_id = p_product_id
      AND stock_unit = v_unit
      AND quantity_on_hand > 0
      AND expiry_date >= CURRENT_DATE
    ORDER BY expiry_date ASC, batch_id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;

    DECLARE
      take INTEGER := LEAST(remaining, batch.quantity_on_hand);
    BEGIN
      UPDATE stock_batches
      SET quantity_on_hand = quantity_on_hand - take
      WHERE batch_id = batch.batch_id;

      INSERT INTO sale_allocations (sale_item_id, batch_id, product_id, quantity, unit_cost)
      VALUES (p_sale_item_id, batch.batch_id, p_product_id, take, batch.unit_cost);

      INSERT INTO stock_movements (
        batch_id, product_id, movement_type, quantity, unit, reference_id, reference_type
      ) VALUES (
        batch.batch_id, p_product_id, 'sale', -take, v_unit, p_sale_item_id, 'sale_item'
      );

      remaining := remaining - take;
    END;
  END LOOP;

  IF remaining > 0 THEN
    RAISE EXCEPTION 'Insufficient stock for product %: need % more %', p_product_id, remaining, COALESCE(v_unit, 'units');
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.void_sale(
  p_sale_id integer,
  p_reason text,
  p_voided_by integer
) RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  sale RECORD;
  alloc RECORD;
BEGIN
  SELECT * INTO sale FROM sales WHERE sale_id = p_sale_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale % not found', p_sale_id;
  END IF;

  IF sale.status = 'voided' THEN
    RAISE EXCEPTION 'Sale % is already voided', p_sale_id;
  END IF;

  FOR alloc IN
    SELECT sa.batch_id,
           sa.product_id,
           sa.quantity,
           COALESCE(si.sale_unit, c.category_unit, 'Crate') AS stock_unit
    FROM sale_allocations sa
    JOIN sale_items si ON si.item_id = sa.sale_item_id
    JOIN products p ON p.product_id = sa.product_id
    JOIN categories c ON c.category_id = p.category_id
    WHERE si.sale_id = p_sale_id
  LOOP
    UPDATE stock_batches
    SET quantity_on_hand = quantity_on_hand + alloc.quantity
    WHERE batch_id = alloc.batch_id;

    INSERT INTO stock_movements (
      batch_id, product_id, movement_type, quantity, unit, reference_id, reference_type, created_by
    ) VALUES (
      alloc.batch_id, alloc.product_id, 'void_sale', alloc.quantity, alloc.stock_unit, p_sale_id, 'sale', p_voided_by
    );
  END LOOP;

  UPDATE sales
  SET status = 'voided',
      void_reason = p_reason,
      voided_by = p_voided_by,
      voided_at = NOW()
  WHERE sale_id = p_sale_id;

  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    p_voided_by,
    'VOID_SALE',
    'sales',
    p_sale_id,
    jsonb_build_object('reason', p_reason, 'total', sale.total)
  );
END;
$function$;

-- 7. Views: isolate pending Chapa orders from debt/receivables & preserve 14-col v_pos_catalog minus active reservations
CREATE OR REPLACE VIEW public.v_sale_balance AS
SELECT s.sale_id,
       s.retailer_id,
       r.business_name AS retailer_name,
       s.total AS sale_total,
       COALESCE(sum(p.amount), (0)::numeric) AS total_paid,
       (s.total - COALESCE(sum(p.amount), (0)::numeric)) AS balance,
       s.status,
       s.created_at
FROM sales s
JOIN retailers r ON r.retailer_id = s.retailer_id
LEFT JOIN payments p ON p.sale_id = s.sale_id
WHERE s.status = 'completed'::text
GROUP BY s.sale_id, s.retailer_id, r.business_name, s.total, s.status, s.created_at;

CREATE OR REPLACE VIEW public.v_pos_catalog AS
WITH resv AS (
  SELECT sr.product_id,
         COALESCE(SUM(sr.quantity), 0)::integer AS reserved_qty
  FROM stock_reservations sr
  WHERE sr.status = 'active'
    AND sr.expires_at > NOW()
  GROUP BY sr.product_id
)
SELECT p.product_id,
       p.name AS product_name,
       p.category_id,
       c.name AS category_name,
       c.category_unit AS unit,
       p.brand_id,
       b.name AS brand_name,
       p.size,
       p.container,
       p.unit_price,
       p.image_url,
       p.active,
       p.is_active,
       GREATEST(
         0,
         (COALESCE(sum(sb.quantity_on_hand) FILTER (
           WHERE (sb.stock_unit)::text = (c.category_unit)::text
             AND sb.expiry_date >= CURRENT_DATE
         ), (0)::bigint))::integer - COALESCE(resv.reserved_qty, 0)
       )::integer AS available
FROM products p
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN stock_batches sb ON sb.product_id = p.product_id AND sb.quantity_on_hand > 0
LEFT JOIN resv ON resv.product_id = p.product_id
WHERE p.is_active = true AND p.active = true
GROUP BY p.product_id, c.category_id, b.brand_id, resv.reserved_qty;

INSERT INTO _migrations (name) VALUES ('030_online_ordering_enhancements.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
