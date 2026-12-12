-- 030_rollback.sql
-- Restores wube_db_test schema to pre-030 state cleanly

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
WHERE s.status <> 'voided'::text
GROUP BY s.sale_id, s.retailer_id, r.business_name, s.total, s.status, s.created_at;

CREATE OR REPLACE VIEW public.v_pos_catalog AS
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
       (COALESCE(sum(sb.quantity_on_hand) FILTER (
         WHERE (sb.stock_unit)::text = (c.category_unit)::text
           AND sb.expiry_date >= CURRENT_DATE
       ), (0)::bigint))::integer AS available
FROM products p
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN stock_batches sb ON sb.product_id = p.product_id AND sb.quantity_on_hand > 0
WHERE p.is_active = true AND p.active = true
GROUP BY p.product_id, c.category_id, b.brand_id;

DROP INDEX IF EXISTS idx_deliveries_status_created;
DROP INDEX IF EXISTS idx_deliveries_driver_status;
ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_sale_id_key;
ALTER TABLE deliveries DROP COLUMN IF EXISTS status_changed_at, DROP COLUMN IF EXISTS status_changed_by, DROP COLUMN IF EXISTS previous_status;

UPDATE deliveries SET status = 'in_transit' WHERE status = 'out_for_delivery';
UPDATE deliveries SET status = 'pending' WHERE status NOT IN ('pending', 'assigned', 'in_transit', 'delivered');

ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_status_check;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'assigned'::text, 'in_transit'::text, 'delivered'::text]));

DROP INDEX IF EXISTS idx_chapa_transactions_sale_status;
DROP INDEX IF EXISTS uq_chapa_transactions_idempotency_key;
ALTER TABLE chapa_transactions DROP COLUMN IF EXISTS last_error, DROP COLUMN IF EXISTS verification_count,
  DROP COLUMN IF EXISTS fulfillment_completed_at, DROP COLUMN IF EXISTS fulfillment_attempted_at,
  DROP COLUMN IF EXISTS idempotency_key, DROP COLUMN IF EXISTS chapa_reference;

UPDATE chapa_transactions SET status = 'failed' WHERE status NOT IN ('pending', 'success', 'failed');
ALTER TABLE chapa_transactions DROP CONSTRAINT IF EXISTS chapa_transactions_status_check;
ALTER TABLE chapa_transactions ADD CONSTRAINT chapa_transactions_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'success'::text, 'failed'::text]));

DROP INDEX IF EXISTS idx_stock_reservations_product_active_expires;
DROP INDEX IF EXISTS idx_stock_reservations_sale_id;
UPDATE stock_reservations SET status = 'expired' WHERE status = 'cancelled';
ALTER TABLE stock_reservations DROP CONSTRAINT IF EXISTS stock_reservations_status_check;
ALTER TABLE stock_reservations ADD CONSTRAINT stock_reservations_status_check
  CHECK (status = ANY (ARRAY['active'::text, 'used'::text, 'expired'::text]));

UPDATE sale_payments SET method = 'other' WHERE method = 'chapa';
ALTER TABLE sale_payments DROP CONSTRAINT IF EXISTS sale_payments_method_check;
ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_method_check
  CHECK (method::text = ANY (ARRAY[('cash'::character varying)::text, ('bank'::character varying)::text, ('mobile'::character varying)::text, ('other'::character varying)::text]));

DROP INDEX IF EXISTS idx_sales_online_payment_created;
DROP INDEX IF EXISTS uq_sales_retailer_client_key;
ALTER TABLE sales DROP COLUMN IF EXISTS client_order_key, DROP COLUMN IF EXISTS is_online,
  DROP COLUMN IF EXISTS delivery_address, DROP COLUMN IF EXISTS customer_phone, DROP COLUMN IF EXISTS customer_name;

DELETE FROM _migrations WHERE name = '030_online_ordering_enhancements.sql';
