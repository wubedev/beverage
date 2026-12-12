-- Migration 023: Fix legacy product constraints, sync active prices, fix v_pos_catalog/v_supplier_debt/v_balance_snapshot, and align close_month() delivery fee revenue
-- Target: wube_db_test ONLY

BEGIN;

-- 1. Drop obsolete legacy check constraint and unique index that blocked Water/Juice brands & multi-size Water/Juice SKUs
--    (Normalized validation is enforced by products_brand_id_name_size_container_key + trg_validate_product_brand_category + trg_validate_product_size)
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_softdrink_needs_brand;
DROP INDEX IF EXISTS uq_products_category_brand_name;

-- 2. Sync price = unit_price on active products where legacy price remained 0 (leaves historical inactive Eden Water product_id=1 untouched)
UPDATE products
SET price = unit_price
WHERE is_active = true
  AND unit_price IS NOT NULL
  AND (price IS NULL OR price = 0);

DROP VIEW IF EXISTS v_balance_snapshot CASCADE;
DROP VIEW IF EXISTS v_supplier_debt CASCADE;
DROP VIEW IF EXISTS v_pos_catalog CASCADE;

-- 3. Fix v_pos_catalog so available reflects only non-expired batches and truly active products
CREATE OR REPLACE VIEW v_pos_catalog AS
SELECT pr.product_id,
       pr.name AS product_name,
       pr.size,
       pr.container,
       pr.image_url,
       b.name AS brand_name,
       c.name AS category_name,
       pr.unit_price,
       COALESCE(sum(sb.quantity_on_hand), 0::bigint) AS available
FROM products pr
JOIN brands b ON b.brand_id = pr.brand_id
JOIN categories c ON c.category_id = pr.category_id
LEFT JOIN stock_batches sb
  ON sb.product_id = pr.product_id
 AND sb.quantity_on_hand > 0
 AND sb.expiry_date >= CURRENT_DATE
WHERE pr.is_active = true
  AND pr.active = true
  AND pr.unit_price IS NOT NULL
GROUP BY pr.product_id, pr.name, pr.size, pr.container, pr.image_url, b.name, c.name, pr.unit_price;

-- 4. Fix v_supplier_debt to exclude voided purchases
CREATE OR REPLACE VIEW v_supplier_debt AS
SELECT s.supplier_id,
       s.name AS supplier_name,
       s.phone,
       s.email,
       COALESCE(purchase_totals.total_purchases, 0::numeric) AS total_purchases,
       COALESCE(payment_totals.total_paid, 0::numeric) AS total_paid,
       COALESCE(purchase_totals.total_purchases, 0::numeric) - COALESCE(payment_totals.total_paid, 0::numeric) AS total_debt,
       COALESCE(purchase_counts.purchase_count, 0::bigint) AS purchase_count,
       COALESCE(payment_counts.payment_count, 0::bigint) AS payment_count,
       purchase_dates.last_purchase_date,
       payment_dates.last_payment_date
FROM suppliers s
LEFT JOIN (
  SELECT purchases.supplier_id, sum(purchases.total_cost) AS total_purchases
  FROM purchases
  WHERE status <> 'voided'::text
  GROUP BY purchases.supplier_id
) purchase_totals ON s.supplier_id = purchase_totals.supplier_id
LEFT JOIN (
  SELECT p.supplier_id, sum(pp.amount) AS total_paid
  FROM purchase_payments pp
  JOIN purchases p ON pp.purchase_id = p.purchase_id
  WHERE p.status <> 'voided'::text
  GROUP BY p.supplier_id
) payment_totals ON s.supplier_id = payment_totals.supplier_id
LEFT JOIN (
  SELECT purchases.supplier_id, count(*) AS purchase_count
  FROM purchases
  WHERE status <> 'voided'::text
  GROUP BY purchases.supplier_id
) purchase_counts ON s.supplier_id = purchase_counts.supplier_id
LEFT JOIN (
  SELECT p.supplier_id, count(pp.payment_id) AS payment_count
  FROM purchase_payments pp
  JOIN purchases p ON pp.purchase_id = p.purchase_id
  WHERE p.status <> 'voided'::text
  GROUP BY p.supplier_id
) payment_counts ON s.supplier_id = payment_counts.supplier_id
LEFT JOIN (
  SELECT purchases.supplier_id, max(purchases.created_at) AS last_purchase_date
  FROM purchases
  WHERE status <> 'voided'::text
  GROUP BY purchases.supplier_id
) purchase_dates ON s.supplier_id = purchase_dates.supplier_id
LEFT JOIN (
  SELECT p.supplier_id, max(pp.paid_at) AS last_payment_date
  FROM purchase_payments pp
  JOIN purchases p ON pp.purchase_id = p.purchase_id
  WHERE p.status <> 'voided'::text
  GROUP BY p.supplier_id
) payment_dates ON s.supplier_id = payment_dates.supplier_id;

-- 5. Fix v_balance_snapshot total_payable row-multiplication bug (use v_supplier_debt instead of joining purchases to supplier_payments by supplier_id)
CREATE OR REPLACE VIEW v_balance_snapshot AS
SELECT COALESCE((
         SELECT sum(stock_batches.quantity_on_hand::numeric * stock_batches.unit_cost)
         FROM stock_batches
       ), 0::numeric) AS inventory_value,
       COALESCE((
         SELECT sum(v_sale_balance.balance)
         FROM v_sale_balance
         WHERE v_sale_balance.balance > 0::numeric
       ), 0::numeric) AS total_receivable,
       COALESCE((
         SELECT sum(v_supplier_debt.total_debt)
         FROM v_supplier_debt
         WHERE v_supplier_debt.total_debt > 0::numeric
       ), 0::numeric) AS total_payable;

-- 6. Align close_month() revenue with v_monthly_pnl by using total (includes delivery_fee) instead of subtotal
CREATE OR REPLACE FUNCTION public.close_month(p_month date, p_closed_by integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  m_start DATE := DATE_TRUNC('month', p_month)::DATE;
  m_end DATE := (DATE_TRUNC('month', p_month) + INTERVAL '1 month')::DATE;
  v_revenue NUMERIC(14,2);
  v_cogs NUMERIC(14,2);
  v_gross NUMERIC(14,2);
  v_expenses NUMERIC(14,2);
  v_damage_loss NUMERIC(14,2);
  v_net NUMERIC(14,2);
  v_cash_in NUMERIC(14,2);
  v_cash_out NUMERIC(14,2);
  v_cash_flow NUMERIC(14,2);
  v_inventory NUMERIC(14,2);
BEGIN
  IF EXISTS (SELECT 1 FROM monthly_snapshots WHERE month = m_start) THEN
    RAISE EXCEPTION 'Month % is already closed', m_start;
  END IF;

  -- Revenue (total of completed sales including delivery fees, matching v_monthly_pnl)
  SELECT COALESCE(SUM(total), 0) INTO v_revenue
  FROM sales WHERE status = 'completed'
    AND created_at >= m_start AND created_at < m_end;

  SELECT COALESCE(SUM(sa.quantity * sa.unit_cost), 0) INTO v_cogs
  FROM sale_allocations sa
  JOIN sale_items si ON si.item_id = sa.sale_item_id
  JOIN sales s ON s.sale_id = si.sale_id
  WHERE s.status = 'completed'
    AND s.created_at >= m_start AND s.created_at < m_end;

  v_gross := v_revenue - v_cogs;

  SELECT COALESCE(SUM(amount), 0) INTO v_expenses
  FROM expenses
  WHERE expense_date >= m_start AND expense_date < m_end;

  SELECT COALESCE(SUM(sb.unit_cost * d.quantity), 0) INTO v_damage_loss
  FROM damage_reports d
  JOIN stock_batches sb ON sb.batch_id = d.batch_id
  WHERE d.status = 'approved'
    AND d.approved_at >= m_start AND d.approved_at < m_end;

  v_net := v_gross - v_expenses - v_damage_loss;

  SELECT COALESCE(SUM(amount), 0) INTO v_cash_in
  FROM payments
  WHERE created_at >= m_start AND created_at < m_end;

  SELECT COALESCE(SUM(amount), 0) INTO v_cash_out
  FROM (
    SELECT amount FROM supplier_payments WHERE created_at >= m_start AND created_at < m_end
    UNION ALL
    SELECT amount FROM expenses WHERE expense_date >= m_start AND expense_date < m_end
    UNION ALL
    SELECT amount FROM owner_withdrawals WHERE withdrawal_date >= m_start AND withdrawal_date < m_end
  ) combined;

  v_cash_flow := v_cash_in - v_cash_out;

  SELECT COALESCE(SUM(quantity_on_hand * unit_cost), 0) INTO v_inventory
  FROM stock_batches;

  INSERT INTO monthly_snapshots (
    month, revenue, cost_of_goods, gross_profit, expenses, damage_loss,
    net_profit, cash_in, cash_out, cash_flow, inventory_value, closed_by
  ) VALUES (
    m_start, v_revenue, v_cogs, v_gross, v_expenses, v_damage_loss,
    v_net, v_cash_in, v_cash_out, v_cash_flow, v_inventory, p_closed_by
  );

  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_closed_by, 'CLOSE_MONTH', 'monthly_snapshots', currval('monthly_snapshots_snapshot_id_seq'),
    jsonb_build_object('month', m_start, 'net_profit', v_net, 'cash_flow', v_cash_flow));
END;
$function$;

-- 7. Register migration
INSERT INTO _migrations (name)
SELECT '023_fix_catalogue_and_views.sql'
WHERE NOT EXISTS (SELECT 1 FROM _migrations WHERE name = '023_fix_catalogue_and_views.sql');

COMMIT;
