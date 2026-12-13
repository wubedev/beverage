-- Migration 033: Pre-Gemini Security, Financial Correctness & Business Integrity Fixes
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

-- 1. Add unit_cost to quick_sales for accurate COGS tracking and backfill existing rows
ALTER TABLE quick_sales
  ADD COLUMN IF NOT EXISTS unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0;

UPDATE quick_sales qs
SET unit_cost = COALESCE((
  SELECT COALESCE(
    (SELECT SUM(sb.quantity_on_hand * sb.unit_cost) / NULLIF(SUM(sb.quantity_on_hand), 0)
     FROM stock_batches sb
     WHERE sb.product_id = p.product_id AND sb.quantity_on_hand > 0),
    (SELECT sb2.unit_cost
     FROM stock_batches sb2
     WHERE sb2.product_id = p.product_id
     ORDER BY sb2.batch_id DESC LIMIT 1),
    0
  )::numeric(12,2)
  FROM products p
  LEFT JOIN categories c ON c.category_id = p.category_id
  LEFT JOIN brands b ON b.brand_id = p.brand_id
  WHERE LOWER(TRIM(COALESCE(c.name, p.category, ''))) = LOWER(TRIM(COALESCE(qs.category, '')))
    AND (COALESCE(TRIM(qs.brand), '') = '' OR LOWER(TRIM(COALESCE(b.name, p.brand, ''))) = LOWER(TRIM(qs.brand)))
    AND LOWER(TRIM(p.name)) = LOWER(TRIM(qs.product))
    AND (COALESCE(TRIM(qs.size), '') = '' OR COALESCE(p.size, '') = qs.size)
  ORDER BY p.is_active DESC, p.product_id ASC
  LIMIT 1
), 0)
WHERE qs.unit_cost = 0;

-- 2. Fix v_low_stock: exclude expired batches and mismatched stock units
CREATE OR REPLACE VIEW v_low_stock AS
SELECT pr.product_id,
       pr.name AS product_name,
       pr.size,
       pr.container,
       pr.reorder_level,
       COALESCE(SUM(sb.quantity_on_hand), 0)::bigint AS total_on_hand
FROM products pr
JOIN categories c ON c.category_id = pr.category_id
LEFT JOIN stock_batches sb
  ON sb.product_id = pr.product_id
 AND sb.quantity_on_hand > 0
 AND sb.expiry_date >= CURRENT_DATE
 AND sb.stock_unit::text = c.category_unit::text
WHERE pr.is_active = true
  AND pr.active = true
  AND COALESCE(c.is_active, true) = true
GROUP BY pr.product_id, pr.name, pr.size, pr.container, pr.reorder_level
HAVING COALESCE(SUM(sb.quantity_on_hand), 0)::bigint < pr.reorder_level;

-- 3. Fix v_supplier_debt: include purchase_payments + standalone supplier_payments (purchase_id IS NULL)
DROP VIEW IF EXISTS v_balance_snapshot CASCADE;
DROP VIEW IF EXISTS v_supplier_debt CASCADE;
CREATE OR REPLACE VIEW v_supplier_debt AS
SELECT s.supplier_id,
       s.name AS supplier_name,
       s.phone,
       s.email,
       COALESCE(purchase_totals.total_purchases, 0::numeric) AS total_purchases,
       COALESCE(payment_totals.total_paid, 0::numeric) + COALESCE(legacy_sp.total_paid, 0::numeric) AS total_paid,
       COALESCE(purchase_totals.total_purchases, 0::numeric)
         - (COALESCE(payment_totals.total_paid, 0::numeric) + COALESCE(legacy_sp.total_paid, 0::numeric)) AS total_debt,
       COALESCE(purchase_counts.purchase_count, 0::bigint) AS purchase_count,
       COALESCE(payment_counts.payment_count, 0::bigint) + COALESCE(legacy_sp.payment_count, 0::bigint) AS payment_count,
       purchase_dates.last_purchase_date,
       GREATEST(payment_dates.last_payment_date, legacy_sp.last_payment_date) AS last_payment_date
FROM suppliers s
LEFT JOIN (
  SELECT supplier_id, SUM(total_cost) AS total_purchases
  FROM purchases
  WHERE status <> 'voided'::text
  GROUP BY supplier_id
) purchase_totals ON s.supplier_id = purchase_totals.supplier_id
LEFT JOIN (
  SELECT p.supplier_id, SUM(pp.amount) AS total_paid
  FROM purchase_payments pp
  JOIN purchases p ON pp.purchase_id = p.purchase_id
  WHERE p.status <> 'voided'::text
  GROUP BY p.supplier_id
) payment_totals ON s.supplier_id = payment_totals.supplier_id
LEFT JOIN (
  SELECT supplier_id, SUM(amount) AS total_paid, COUNT(*) AS payment_count, MAX(created_at)::timestamp AS last_payment_date
  FROM supplier_payments
  WHERE purchase_id IS NULL
  GROUP BY supplier_id
) legacy_sp ON s.supplier_id = legacy_sp.supplier_id
LEFT JOIN (
  SELECT supplier_id, COUNT(*) AS purchase_count
  FROM purchases
  WHERE status <> 'voided'::text
  GROUP BY supplier_id
) purchase_counts ON s.supplier_id = purchase_counts.supplier_id
LEFT JOIN (
  SELECT p.supplier_id, COUNT(pp.payment_id) AS payment_count
  FROM purchase_payments pp
  JOIN purchases p ON pp.purchase_id = p.purchase_id
  WHERE p.status <> 'voided'::text
  GROUP BY p.supplier_id
) payment_counts ON s.supplier_id = payment_counts.supplier_id
LEFT JOIN (
  SELECT supplier_id, MAX(created_at) AS last_purchase_date
  FROM purchases
  WHERE status <> 'voided'::text
  GROUP BY supplier_id
) purchase_dates ON s.supplier_id = purchase_dates.supplier_id
LEFT JOIN (
  SELECT p.supplier_id, MAX(pp.paid_at) AS last_payment_date
  FROM purchase_payments pp
  JOIN purchases p ON pp.purchase_id = p.purchase_id
  WHERE p.status <> 'voided'::text
  GROUP BY p.supplier_id
) payment_dates ON s.supplier_id = payment_dates.supplier_id;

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

-- 4. Fix v_monthly_pnl: include delivery_fee (s.total), quick_sales revenue+COGS, damage_value, and full month union in Africa/Addis_Ababa
CREATE OR REPLACE VIEW v_monthly_pnl AS
WITH months AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM sales WHERE status = 'completed'
  UNION
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM quick_sales
  UNION
  SELECT DATE_TRUNC('month', expense_date::timestamp)::date AS month FROM expenses WHERE status = 'active'
  UNION
  SELECT DATE_TRUNC('month', approved_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM damage_reports WHERE status = 'approved'
),
reg_sales AS (
  SELECT
    DATE_TRUNC('month', s.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month,
    COALESCE(SUM(s.total), 0)::numeric(14,2) AS revenue,
    COALESCE(SUM(alloc.cogs), 0)::numeric(14,2) AS cogs
  FROM sales s
  LEFT JOIN (
    SELECT si.sale_id, SUM(sa.quantity::numeric * sa.unit_cost) AS cogs
    FROM sale_items si
    JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
    GROUP BY si.sale_id
  ) alloc ON alloc.sale_id = s.sale_id
  WHERE s.status = 'completed'
  GROUP BY 1
),
qk_sales AS (
  SELECT
    DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month,
    COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0)::numeric(14,2) AS revenue,
    COALESCE(SUM(quantity_crate * COALESCE(unit_cost, 0)), 0)::numeric(14,2) AS cogs
  FROM quick_sales
  GROUP BY 1
),
exp AS (
  SELECT
    DATE_TRUNC('month', expense_date::timestamp)::date AS month,
    COALESCE(SUM(amount), 0)::numeric(14,2) AS total_expenses
  FROM expenses
  WHERE status = 'active'
  GROUP BY 1
),
dmg AS (
  SELECT
    DATE_TRUNC('month', d.approved_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month,
    COALESCE(SUM(COALESCE(d.damage_value, sb.unit_cost * d.quantity)), 0)::numeric(14,2) AS damage_loss
  FROM damage_reports d
  JOIN stock_batches sb ON sb.batch_id = d.batch_id
  WHERE d.status = 'approved'
  GROUP BY 1
)
SELECT
  m.month,
  (COALESCE(rs.revenue, 0) + COALESCE(qs.revenue, 0))::numeric AS revenue,
  (COALESCE(rs.cogs, 0) + COALESCE(qs.cogs, 0))::numeric AS cost_of_goods,
  ((COALESCE(rs.revenue, 0) + COALESCE(qs.revenue, 0)) - (COALESCE(rs.cogs, 0) + COALESCE(qs.cogs, 0)))::numeric AS gross_profit,
  COALESCE(e.total_expenses, 0)::numeric AS expenses,
  COALESCE(dm.damage_loss, 0)::numeric AS damage_loss,
  (((COALESCE(rs.revenue, 0) + COALESCE(qs.revenue, 0)) - (COALESCE(rs.cogs, 0) + COALESCE(qs.cogs, 0)))
    - COALESCE(e.total_expenses, 0) - COALESCE(dm.damage_loss, 0))::numeric AS net_profit
FROM months m
LEFT JOIN reg_sales rs ON rs.month = m.month
LEFT JOIN qk_sales qs ON qs.month = m.month
LEFT JOIN exp e ON e.month = m.month
LEFT JOIN dmg dm ON dm.month = m.month
ORDER BY m.month;

-- 5. Fix v_cash_flow: include quick_sales.amount_paid in cash_in and align to Africa/Addis_Ababa
CREATE OR REPLACE VIEW v_cash_flow AS
WITH months AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM payments
  UNION
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM quick_sales
  UNION
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM supplier_payments
  UNION
  SELECT DATE_TRUNC('month', expense_date::timestamp)::date AS month FROM expenses WHERE status = 'active'
  UNION
  SELECT DATE_TRUNC('month', withdrawal_date::timestamp)::date AS month FROM owner_withdrawals
),
ci_reg AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month, SUM(amount) AS total
  FROM payments GROUP BY 1
),
ci_qk AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month, SUM(amount_paid) AS total
  FROM quick_sales GROUP BY 1
),
sp AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month, SUM(amount) AS total
  FROM supplier_payments GROUP BY 1
),
ex AS (
  SELECT DATE_TRUNC('month', expense_date::timestamp)::date AS month, SUM(amount) AS total
  FROM expenses WHERE status = 'active' GROUP BY 1
),
ow AS (
  SELECT DATE_TRUNC('month', withdrawal_date::timestamp)::date AS month, SUM(amount) AS total
  FROM owner_withdrawals GROUP BY 1
)
SELECT
  m.month,
  (COALESCE(cr.total, 0) + COALESCE(cq.total, 0))::numeric AS cash_in_customers,
  (COALESCE(cr.total, 0) + COALESCE(cq.total, 0))::numeric AS cash_in,
  COALESCE(sp.total, 0)::numeric AS cash_out_suppliers,
  COALESCE(ex.total, 0)::numeric AS cash_out_expenses,
  COALESCE(ow.total, 0)::numeric AS cash_out_withdrawals,
  (COALESCE(sp.total, 0) + COALESCE(ex.total, 0) + COALESCE(ow.total, 0))::numeric AS cash_out,
  ((COALESCE(cr.total, 0) + COALESCE(cq.total, 0))
    - (COALESCE(sp.total, 0) + COALESCE(ex.total, 0) + COALESCE(ow.total, 0)))::numeric AS net_cash_flow
FROM months m
LEFT JOIN ci_reg cr ON cr.month = m.month
LEFT JOIN ci_qk cq ON cq.month = m.month
LEFT JOIN sp ON sp.month = m.month
LEFT JOIN ex ON ex.month = m.month
LEFT JOIN ow ON ow.month = m.month
ORDER BY m.month;

-- 6. Fix close_month() to match report.service.js, v_monthly_pnl, and v_cash_flow
CREATE OR REPLACE FUNCTION public.close_month(p_month date, p_closed_by integer)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  m_start DATE := DATE_TRUNC('month', p_month)::DATE;
  m_end DATE := (DATE_TRUNC('month', p_month) + INTERVAL '1 month')::DATE;
  m_start_ts TIMESTAMPTZ := (m_start::timestamp AT TIME ZONE 'Africa/Addis_Ababa');
  m_end_ts TIMESTAMPTZ := (m_end::timestamp AT TIME ZONE 'Africa/Addis_Ababa');
  v_reg_revenue NUMERIC(14,2);
  v_qk_revenue NUMERIC(14,2);
  v_revenue NUMERIC(14,2);
  v_reg_cogs NUMERIC(14,2);
  v_qk_cogs NUMERIC(14,2);
  v_cogs NUMERIC(14,2);
  v_gross NUMERIC(14,2);
  v_expenses NUMERIC(14,2);
  v_damage_loss NUMERIC(14,2);
  v_net NUMERIC(14,2);
  v_reg_cash_in NUMERIC(14,2);
  v_qk_cash_in NUMERIC(14,2);
  v_cash_in NUMERIC(14,2);
  v_cash_out NUMERIC(14,2);
  v_cash_flow NUMERIC(14,2);
  v_inventory NUMERIC(14,2);
BEGIN
  IF EXISTS (SELECT 1 FROM monthly_snapshots WHERE month = m_start) THEN
    RAISE EXCEPTION 'Month % is already closed', m_start;
  END IF;

  SELECT COALESCE(SUM(total), 0) INTO v_reg_revenue
  FROM sales
  WHERE status = 'completed'
    AND created_at >= m_start_ts AND created_at < m_end_ts;

  SELECT COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0),
         COALESCE(SUM(quantity_crate * COALESCE(unit_cost, 0)), 0),
         COALESCE(SUM(amount_paid), 0)
  INTO v_qk_revenue, v_qk_cogs, v_qk_cash_in
  FROM quick_sales
  WHERE created_at >= m_start_ts AND created_at < m_end_ts;

  v_revenue := v_reg_revenue + v_qk_revenue;

  SELECT COALESCE(SUM(sa.quantity * sa.unit_cost), 0) INTO v_reg_cogs
  FROM sale_allocations sa
  JOIN sale_items si ON si.item_id = sa.sale_item_id
  JOIN sales s ON s.sale_id = si.sale_id
  WHERE s.status = 'completed'
    AND s.created_at >= m_start_ts AND s.created_at < m_end_ts;

  v_cogs := v_reg_cogs + v_qk_cogs;
  v_gross := v_revenue - v_cogs;

  SELECT COALESCE(SUM(amount), 0) INTO v_expenses
  FROM expenses
  WHERE status = 'active' AND expense_date >= m_start AND expense_date < m_end;

  SELECT COALESCE(SUM(COALESCE(d.damage_value, sb.unit_cost * d.quantity)), 0) INTO v_damage_loss
  FROM damage_reports d
  JOIN stock_batches sb ON sb.batch_id = d.batch_id
  WHERE d.status = 'approved'
    AND d.approved_at >= m_start_ts AND d.approved_at < m_end_ts;

  v_net := v_gross - v_expenses - v_damage_loss;

  SELECT COALESCE(SUM(amount), 0) INTO v_reg_cash_in
  FROM payments
  WHERE created_at >= m_start_ts AND created_at < m_end_ts;

  v_cash_in := v_reg_cash_in + v_qk_cash_in;

  SELECT COALESCE(SUM(amount), 0) INTO v_cash_out
  FROM (
    SELECT amount FROM supplier_payments WHERE created_at >= m_start_ts AND created_at < m_end_ts
    UNION ALL
    SELECT amount FROM expenses WHERE status = 'active' AND expense_date >= m_start AND expense_date < m_end
    UNION ALL
    SELECT amount FROM owner_withdrawals WHERE withdrawal_date >= m_start AND withdrawal_date < m_end
  ) combined;

  v_cash_flow := v_cash_in - v_cash_out;

  SELECT COALESCE(SUM(quantity_on_hand * unit_cost), 0) INTO v_inventory
  FROM stock_batches WHERE quantity_on_hand > 0;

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

-- 7. Fix void_purchase(): prevent voiding purchases that already have recorded payments
CREATE OR REPLACE FUNCTION public.void_purchase(p_purchase_id integer, p_reason text, p_voided_by integer)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  purchase RECORD;
  batch RECORD;
BEGIN
  SELECT * INTO purchase FROM purchases WHERE purchase_id = p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase % not found', p_purchase_id;
  END IF;
  IF purchase.status = 'voided' THEN
    RAISE EXCEPTION 'Purchase % is already voided', p_purchase_id;
  END IF;

  IF COALESCE(purchase.amount_paid, 0) > 0
     OR EXISTS (SELECT 1 FROM purchase_payments WHERE purchase_id = p_purchase_id)
     OR EXISTS (SELECT 1 FROM supplier_payments WHERE purchase_id = p_purchase_id) THEN
    RAISE EXCEPTION 'Cannot void purchase %: payments have already been recorded', p_purchase_id;
  END IF;

  FOR batch IN
    SELECT sb.batch_id, sb.quantity_on_hand, sb.quantity_received, sb.product_id
    FROM stock_batches sb
    JOIN purchase_items pi ON pi.item_id = sb.purchase_item_id
    WHERE pi.purchase_id = p_purchase_id
    FOR UPDATE OF sb
  LOOP
    IF batch.quantity_on_hand != batch.quantity_received THEN
      RAISE EXCEPTION 'Cannot void: batch % has been partially used (% of % remaining)',
        batch.batch_id, batch.quantity_on_hand, batch.quantity_received;
    END IF;

    UPDATE stock_batches SET quantity_on_hand = 0 WHERE batch_id = batch.batch_id;

    INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
    VALUES (batch.batch_id, batch.product_id, 'void_purchase', -batch.quantity_received, p_purchase_id, 'purchase', p_voided_by);
  END LOOP;

  UPDATE purchases
  SET status = 'voided',
      void_reason = p_reason,
      voided_by = p_voided_by,
      voided_at = NOW()
  WHERE purchase_id = p_purchase_id;

  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_voided_by, 'VOID_PURCHASE', 'purchases', p_purchase_id,
    jsonb_build_object('reason', p_reason, 'total_cost', purchase.total_cost));
END;
$function$;

INSERT INTO _migrations (name)
VALUES ('033_pre_gemini_financial_and_integrity_fixes.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
