-- Migration 038: Credit Expenses, Expense Payments, Available Cash Views, and Two-Stage Order Correction & Refund Tracking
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

-- ── 1. Expenses: support credit expenses & payment settlement tracking ────────
ALTER TABLE expenses
  DROP CONSTRAINT IF EXISTS expenses_payment_method_check;

ALTER TABLE expenses
  ADD CONSTRAINT expenses_payment_method_check
  CHECK (payment_method IN ('cash', 'bank', 'mobile', 'credit', 'other'));

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_payment_status_check') THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_payment_status_check CHECK (payment_status IN ('paid', 'unpaid', 'partial'));
  END IF;
END $$;

-- Backfill existing non-credit expenses as paid
UPDATE expenses
SET amount_paid = amount,
    payment_status = 'paid'
WHERE payment_method <> 'credit'
  AND amount_paid = 0;

CREATE TABLE IF NOT EXISTS expense_payments (
  expense_payment_id SERIAL PRIMARY KEY,
  expense_id INTEGER NOT NULL REFERENCES expenses(expense_id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'bank', 'mobile', 'other')),
  reference TEXT,
  recorded_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_payments_expense ON expense_payments (expense_id);
CREATE INDEX IF NOT EXISTS idx_expense_payments_created ON expense_payments (created_at DESC);

-- ── 2. Update v_cash_flow: exclude unpaid credit expenses; include expense_payments ──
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
  SELECT DATE_TRUNC('month', expense_date::timestamp)::date AS month
  FROM expenses WHERE status = 'active' AND payment_method <> 'credit'
  UNION
  SELECT DATE_TRUNC('month', ep.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month
  FROM expense_payments ep
  JOIN expenses e ON e.expense_id = ep.expense_id
  WHERE e.status = 'active'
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
ex_imm AS (
  SELECT DATE_TRUNC('month', expense_date::timestamp)::date AS month, SUM(amount) AS total
  FROM expenses
  WHERE status = 'active' AND payment_method <> 'credit'
  GROUP BY 1
),
ex_pay AS (
  SELECT DATE_TRUNC('month', ep.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month, SUM(ep.amount) AS total
  FROM expense_payments ep
  JOIN expenses e ON e.expense_id = ep.expense_id
  WHERE e.status = 'active'
  GROUP BY 1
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
  (COALESCE(ei.total, 0) + COALESCE(ep.total, 0))::numeric AS cash_out_expenses,
  COALESCE(ow.total, 0)::numeric AS cash_out_withdrawals,
  (COALESCE(sp.total, 0) + COALESCE(ei.total, 0) + COALESCE(ep.total, 0) + COALESCE(ow.total, 0))::numeric AS cash_out,
  ((COALESCE(cr.total, 0) + COALESCE(cq.total, 0))
    - (COALESCE(sp.total, 0) + COALESCE(ei.total, 0) + COALESCE(ep.total, 0) + COALESCE(ow.total, 0)))::numeric AS net_cash_flow
FROM months m
LEFT JOIN ci_reg cr ON cr.month = m.month
LEFT JOIN ci_qk cq ON cq.month = m.month
LEFT JOIN sp ON sp.month = m.month
LEFT JOIN ex_imm ei ON ei.month = m.month
LEFT JOIN ex_pay ep ON ep.month = m.month
LEFT JOIN ow ON ow.month = m.month
ORDER BY m.month;

-- ── 3. Update v_balance_snapshot: include expense_payable & available_cash ───
CREATE OR REPLACE VIEW public.v_balance_snapshot AS
WITH cash_agg AS (
  SELECT
    COALESCE((
      SELECT SUM(p.amount)
      FROM payments p
      JOIN sales s ON s.sale_id = p.sale_id
      WHERE p.status = 'active' AND s.status <> 'voided'
    ), 0::numeric)
    + COALESCE((
      SELECT SUM(qs.amount_paid)
      FROM quick_sales qs
      WHERE qs.status = 'active'
    ), 0::numeric) AS total_cash_in,
    COALESCE((SELECT SUM(amount) FROM supplier_payments), 0::numeric)
    + COALESCE((SELECT SUM(amount) FROM expenses WHERE status = 'active' AND payment_method <> 'credit'), 0::numeric)
    + COALESCE((
      SELECT SUM(ep.amount)
      FROM expense_payments ep
      JOIN expenses e ON e.expense_id = ep.expense_id
      WHERE e.status = 'active'
    ), 0::numeric)
    + COALESCE((SELECT SUM(amount) FROM owner_withdrawals), 0::numeric) AS total_cash_out
),
payables AS (
  SELECT
    COALESCE((
      SELECT SUM(vsd.total_debt)
      FROM v_supplier_debt vsd
      WHERE vsd.total_debt > 0::numeric
    ), 0::numeric) AS supplier_payable,
    COALESCE((
      SELECT SUM(GREATEST(e.amount - COALESCE(e.amount_paid, 0::numeric), 0::numeric))
      FROM expenses e
      WHERE e.status = 'active' AND e.payment_method = 'credit'
    ), 0::numeric) AS expense_payable
)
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
  (p.supplier_payable + p.expense_payable) AS total_payable,
  p.supplier_payable,
  p.expense_payable,
  (c.total_cash_in - c.total_cash_out) AS available_cash
FROM cash_agg c
CROSS JOIN payables p;

-- ── 4. Update v_dashboard_kpis: append available_cash & total_payable ────────
CREATE OR REPLACE VIEW public.v_dashboard_kpis AS
WITH bounds AS (
  SELECT (DATE_TRUNC('month', NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date)::timestamp AT TIME ZONE 'Africa/Addis_Ababa' AS month_start
),
bal AS (
  SELECT * FROM v_balance_snapshot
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
  bal.total_receivable,
  (SELECT COUNT(*) FROM v_low_stock) AS low_stock_count,
  (SELECT COUNT(*) FROM v_expiring_batches WHERE days_until_expiry <= 7) AS expiring_soon_count,
  bal.inventory_value,
  bal.available_cash,
  bal.total_payable
FROM bal;

-- ── 5. Update close_month() for credit expenses & expense_payments ──────────
CREATE OR REPLACE FUNCTION public.close_month(p_month date, p_closed_by integer)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  m_start      DATE := DATE_TRUNC('month', p_month)::DATE;
  m_end        DATE := (DATE_TRUNC('month', p_month) + INTERVAL '1 month')::DATE;
  m_start_ts   TIMESTAMPTZ := m_start::timestamp AT TIME ZONE 'Africa/Addis_Ababa';
  m_end_ts     TIMESTAMPTZ := m_end::timestamp AT TIME ZONE 'Africa/Addis_Ababa';
  v_reg_rev    NUMERIC := 0;
  v_reg_cogs   NUMERIC := 0;
  v_qk_rev     NUMERIC := 0;
  v_qk_cogs    NUMERIC := 0;
  v_revenue    NUMERIC := 0;
  v_cogs       NUMERIC := 0;
  v_gross      NUMERIC := 0;
  v_expenses   NUMERIC := 0;
  v_damage_loss NUMERIC := 0;
  v_net        NUMERIC := 0;
  v_reg_cash_in NUMERIC := 0;
  v_qk_cash_in  NUMERIC := 0;
  v_cash_in    NUMERIC := 0;
  v_cash_out   NUMERIC := 0;
  v_cash_flow  NUMERIC := 0;
  v_inventory  NUMERIC := 0;
BEGIN
  IF EXISTS (SELECT 1 FROM monthly_snapshots WHERE month = m_start) THEN
    RAISE EXCEPTION 'Month % is already closed and cannot be modified', m_start
      USING ERRCODE = 'P0001';
  END IF;

  SELECT
    COALESCE(SUM(s.total), 0),
    COALESCE(SUM(alloc.cogs), 0)
  INTO v_reg_rev, v_reg_cogs
  FROM sales s
  LEFT JOIN (
    SELECT si.sale_id, SUM(sa.quantity::numeric * sa.unit_cost) AS cogs
    FROM sale_items si
    JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
    GROUP BY si.sale_id
  ) alloc ON alloc.sale_id = s.sale_id
  WHERE s.status = 'completed'
    AND s.created_at >= m_start_ts AND s.created_at < m_end_ts;

  SELECT
    COALESCE(SUM(quantity_crate::numeric * price + COALESCE(delivery_cost, 0)), 0),
    COALESCE(SUM(quantity_crate::numeric * COALESCE(unit_cost, 0)), 0)
  INTO v_qk_rev, v_qk_cogs
  FROM quick_sales
  WHERE status = 'active'
    AND created_at >= m_start_ts AND created_at < m_end_ts;

  v_revenue := v_reg_rev + v_qk_rev;
  v_cogs    := v_reg_cogs + v_qk_cogs;
  v_gross   := v_revenue - v_cogs;

  SELECT COALESCE(SUM(amount), 0) INTO v_expenses
  FROM expenses
  WHERE status = 'active' AND expense_date >= m_start AND expense_date < m_end;

  SELECT COALESCE(SUM(COALESCE(d.damage_value, sb.unit_cost * d.quantity::numeric)), 0)
  INTO v_damage_loss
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

  SELECT COALESCE(SUM(amount_paid), 0) INTO v_qk_cash_in
  FROM quick_sales
  WHERE status = 'active'
    AND created_at >= m_start_ts AND created_at < m_end_ts;

  v_cash_in := v_reg_cash_in + v_qk_cash_in;

  SELECT COALESCE(SUM(amount), 0) INTO v_cash_out
  FROM (
    SELECT amount FROM supplier_payments WHERE created_at >= m_start_ts AND created_at < m_end_ts
    UNION ALL
    SELECT amount FROM expenses WHERE status = 'active' AND payment_method <> 'credit' AND expense_date >= m_start AND expense_date < m_end
    UNION ALL
    SELECT ep.amount FROM expense_payments ep JOIN expenses e ON e.expense_id = ep.expense_id
    WHERE e.status = 'active' AND ep.created_at >= m_start_ts AND ep.created_at < m_end_ts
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

-- ── 6. Two-stage customer order correction & refund tracking on sales ────────
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS order_review_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS correction_message TEXT,
  ADD COLUMN IF NOT EXISTS correction_requested_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS correction_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_correction_note TEXT,
  ADD COLUMN IF NOT EXISTS correction_resubmitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correction_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS previous_status TEXT,
  ADD COLUMN IF NOT EXISTS refund_status TEXT NOT NULL DEFAULT 'not_applicable',
  ADD COLUMN IF NOT EXISTS refund_reference TEXT,
  ADD COLUMN IF NOT EXISTS refund_note TEXT,
  ADD COLUMN IF NOT EXISTS refund_updated_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS refund_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_order_review_status_check') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_order_review_status_check
      CHECK (order_review_status IN ('none', 'correction_requested', 'correction_resubmitted', 'approved', 'cancelled'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_refund_status_check') THEN
    ALTER TABLE sales ADD CONSTRAINT sales_refund_status_check
      CHECK (refund_status IN ('not_applicable', 'not_started', 'pending', 'processing', 'refunded', 'failed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sales_review_status ON sales (order_review_status) WHERE is_online = true;

INSERT INTO _migrations (name)
VALUES ('038_financial_cash_and_order_corrections.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
