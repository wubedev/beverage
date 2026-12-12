-- Rollback 038: Safely revert financial cash views, close_month, credit expenses, and order correction/refund columns on wube_db_test
DO $$
BEGIN
  IF current_database() <> 'wube_db_test' THEN
    RAISE EXCEPTION 'Rollback 038 is restricted to wube_db_test (connected: %)', current_database();
  END IF;
  IF EXISTS (SELECT 1 FROM expenses WHERE payment_method = 'credit') THEN
    RAISE EXCEPTION 'Cannot rollback 038 while credit expenses exist in expenses table; void or convert them first';
  END IF;
END $$;

BEGIN;

DROP INDEX IF EXISTS idx_sales_review_status;

ALTER TABLE sales
  DROP CONSTRAINT IF EXISTS sales_order_review_status_check,
  DROP CONSTRAINT IF EXISTS sales_refund_status_check,
  DROP COLUMN IF EXISTS order_review_status,
  DROP COLUMN IF EXISTS correction_message,
  DROP COLUMN IF EXISTS correction_requested_by,
  DROP COLUMN IF EXISTS correction_requested_at,
  DROP COLUMN IF EXISTS customer_correction_note,
  DROP COLUMN IF EXISTS correction_resubmitted_at,
  DROP COLUMN IF EXISTS correction_history,
  DROP COLUMN IF EXISTS previous_status,
  DROP COLUMN IF EXISTS refund_status,
  DROP COLUMN IF EXISTS refund_reference,
  DROP COLUMN IF EXISTS refund_note,
  DROP COLUMN IF EXISTS refund_updated_by,
  DROP COLUMN IF EXISTS refund_updated_at;

-- Drop 038 views before recreating exact 036 pre-038 views (PostgreSQL cannot drop columns via CREATE OR REPLACE VIEW)
DROP VIEW IF EXISTS public.v_dashboard_kpis;
DROP VIEW IF EXISTS public.v_balance_snapshot;
DROP VIEW IF EXISTS public.v_cash_flow;

CREATE OR REPLACE VIEW public.v_balance_snapshot AS
SELECT
  COALESCE((
    SELECT SUM(sb.quantity_on_hand::numeric * sb.unit_cost)
    FROM stock_batches sb
    WHERE sb.quantity_on_hand > 0
  ), 0::numeric) AS inventory_value,
  (
    COALESCE((
      SELECT SUM(vsb.balance)
      FROM v_sale_balance vsb
      WHERE vsb.balance > 0::numeric
    ), 0::numeric)
    + COALESCE((
      SELECT SUM(GREATEST((qs.quantity_crate::numeric * qs.price + COALESCE(qs.delivery_cost, 0::numeric)) - qs.amount_paid, 0::numeric))
      FROM quick_sales qs
      WHERE qs.status = 'active'
    ), 0::numeric)
  ) AS total_receivable,
  COALESCE((
    SELECT SUM(vsd.total_debt)
    FROM v_supplier_debt vsd
    WHERE vsd.total_debt > 0::numeric
  ), 0::numeric) AS total_payable;

CREATE OR REPLACE VIEW public.v_cash_flow AS
WITH months AS (
  SELECT DATE_TRUNC('month', p.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month
  FROM payments p
  JOIN sales s ON s.sale_id = p.sale_id
  WHERE p.status = 'active' AND s.status <> 'voided'
  UNION
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month
  FROM quick_sales WHERE status = 'active'
  UNION
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM supplier_payments
  UNION
  SELECT DATE_TRUNC('month', expense_date::timestamp)::date AS month FROM expenses WHERE status = 'active'
  UNION
  SELECT DATE_TRUNC('month', withdrawal_date::timestamp)::date AS month FROM owner_withdrawals
),
ci_reg AS (
  SELECT DATE_TRUNC('month', p.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month, SUM(p.amount) AS total
  FROM payments p
  JOIN sales s ON s.sale_id = p.sale_id
  WHERE p.status = 'active' AND s.status <> 'voided'
  GROUP BY 1
),
ci_qk AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month, SUM(amount_paid) AS total
  FROM quick_sales WHERE status = 'active'
  GROUP BY 1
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

CREATE OR REPLACE VIEW public.v_dashboard_kpis AS
WITH bounds AS (
  SELECT (DATE_TRUNC('month', NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date)::timestamp AT TIME ZONE 'Africa/Addis_Ababa' AS month_start
)
SELECT
  (
    COALESCE((SELECT COUNT(*) FROM sales s, bounds b WHERE s.status = 'completed' AND s.created_at >= b.month_start), 0)
    + COALESCE((SELECT COUNT(*) FROM quick_sales qs, bounds b WHERE qs.status = 'active' AND qs.created_at >= b.month_start), 0)
  ) AS sales_this_month,
  (
    COALESCE((SELECT SUM(s.total) FROM sales s, bounds b WHERE s.status = 'completed' AND s.created_at >= b.month_start), 0::numeric)
    + COALESCE((SELECT SUM(qs.quantity_crate::numeric * qs.price + COALESCE(qs.delivery_cost, 0::numeric)) FROM quick_sales qs, bounds b WHERE qs.status = 'active' AND qs.created_at >= b.month_start), 0::numeric)
  ) AS revenue_this_month,
  (
    COALESCE((SELECT SUM(p.amount) FROM payments p JOIN sales s ON s.sale_id = p.sale_id, bounds b WHERE p.status = 'active' AND s.status <> 'voided' AND p.created_at >= b.month_start), 0::numeric)
    + COALESCE((SELECT SUM(qs.amount_paid) FROM quick_sales qs, bounds b WHERE qs.status = 'active' AND qs.created_at >= b.month_start), 0::numeric)
  ) AS collections_this_month,
  (
    COALESCE((SELECT SUM(vsb.balance) FROM v_sale_balance vsb WHERE vsb.balance > 0::numeric), 0::numeric)
    + COALESCE((SELECT SUM(GREATEST((qs.quantity_crate::numeric * qs.price + COALESCE(qs.delivery_cost, 0::numeric)) - qs.amount_paid, 0::numeric)) FROM quick_sales qs WHERE qs.status = 'active'), 0::numeric)
  ) AS total_receivable,
  (SELECT COUNT(*) FROM v_low_stock) AS low_stock_count,
  (SELECT COUNT(*) FROM v_expiring_batches WHERE days_until_expiry <= 7) AS expiring_soon_count,
  COALESCE((SELECT SUM(sb.quantity_on_hand::numeric * sb.unit_cost) FROM stock_batches sb WHERE sb.quantity_on_hand > 0), 0::numeric) AS inventory_value;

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
  WHERE status = 'active'
    AND created_at >= m_start_ts AND created_at < m_end_ts;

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

  SELECT COALESCE(SUM(p.amount), 0) INTO v_reg_cash_in
  FROM payments p
  JOIN sales s ON s.sale_id = p.sale_id
  WHERE p.status = 'active'
    AND s.status <> 'voided'
    AND p.created_at >= m_start_ts AND p.created_at < m_end_ts;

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

DROP TABLE IF EXISTS expense_payments;

ALTER TABLE expenses
  DROP CONSTRAINT IF EXISTS expenses_payment_status_check,
  DROP COLUMN IF EXISTS amount_paid,
  DROP COLUMN IF EXISTS payment_status,
  DROP COLUMN IF EXISTS paid_at;

ALTER TABLE expenses
  DROP CONSTRAINT IF EXISTS expenses_payment_method_check;

ALTER TABLE expenses
  ADD CONSTRAINT expenses_payment_method_check
  CHECK (payment_method IN ('cash', 'bank', 'mobile', 'other'));

DELETE FROM _migrations WHERE name = '038_financial_cash_and_order_corrections.sql';

COMMIT;
