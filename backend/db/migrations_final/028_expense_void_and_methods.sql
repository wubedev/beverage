-- Migration 028: Expense payment methods, reason, and audited void/reversal workflow
-- Additive, zero-data-loss migration

BEGIN;

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS reference TEXT,
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS voided_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS void_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_status_check') THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_status_check CHECK (status IN ('active', 'voided'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_payment_method_check') THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_payment_method_check CHECK (payment_method IN ('cash', 'bank', 'mobile', 'other'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_expenses_status_date ON expenses (status, expense_date DESC);

-- Exclude voided expenses from v_monthly_pnl
CREATE OR REPLACE VIEW v_monthly_pnl AS
SELECT
  DATE_TRUNC('month', s.created_at)::DATE AS month,
  COALESCE(SUM(s.subtotal), 0) AS revenue,
  COALESCE(SUM(alloc.cogs), 0) AS cost_of_goods,
  COALESCE(SUM(s.subtotal), 0) - COALESCE(SUM(alloc.cogs), 0) AS gross_profit,
  COALESCE(exp.total_expenses, 0) AS expenses,
  COALESCE(dmg.damage_loss, 0) AS damage_loss,
  COALESCE(SUM(s.subtotal), 0) - COALESCE(SUM(alloc.cogs), 0) - COALESCE(exp.total_expenses, 0) - COALESCE(dmg.damage_loss, 0) AS net_profit
FROM sales s
LEFT JOIN (
  SELECT si.sale_id, SUM(sa.quantity * sa.unit_cost) AS cogs
  FROM sale_items si
  JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
  GROUP BY si.sale_id
) alloc ON alloc.sale_id = s.sale_id
LEFT JOIN (
  SELECT DATE_TRUNC('month', expense_date)::DATE AS month, SUM(amount) AS total_expenses
  FROM expenses
  WHERE status = 'active'
  GROUP BY DATE_TRUNC('month', expense_date)::DATE
) exp ON exp.month = DATE_TRUNC('month', s.created_at)::DATE
LEFT JOIN (
  SELECT DATE_TRUNC('month', d.approved_at)::DATE AS month, SUM(sb.unit_cost * d.quantity) AS damage_loss
  FROM damage_reports d
  JOIN stock_batches sb ON sb.batch_id = d.batch_id
  WHERE d.status = 'approved'
  GROUP BY DATE_TRUNC('month', d.approved_at)::DATE
) dmg ON dmg.month = DATE_TRUNC('month', s.created_at)::DATE
WHERE s.status = 'completed'
GROUP BY DATE_TRUNC('month', s.created_at)::DATE, exp.total_expenses, dmg.damage_loss
ORDER BY month;

-- Exclude voided expenses from v_cash_flow
CREATE OR REPLACE VIEW v_cash_flow AS
SELECT
  m.month,
  COALESCE(ci.customer_payments, 0) AS cash_in_customers,
  COALESCE(ci.customer_payments, 0) AS cash_in,
  COALESCE(co.supplier_payments, 0) AS cash_out_suppliers,
  COALESCE(co.expense_payments, 0) AS cash_out_expenses,
  COALESCE(co.withdrawals, 0) AS cash_out_withdrawals,
  COALESCE(co.supplier_payments, 0) + COALESCE(co.expense_payments, 0) + COALESCE(co.withdrawals, 0) AS cash_out,
  COALESCE(ci.customer_payments, 0) - (COALESCE(co.supplier_payments, 0) + COALESCE(co.expense_payments, 0) + COALESCE(co.withdrawals, 0)) AS net_cash_flow
FROM (
  SELECT DISTINCT DATE_TRUNC('month', created_at)::DATE AS month FROM payments
  UNION
  SELECT DISTINCT DATE_TRUNC('month', created_at)::DATE FROM supplier_payments
  UNION
  SELECT DISTINCT DATE_TRUNC('month', expense_date)::DATE FROM expenses WHERE status = 'active'
  UNION
  SELECT DISTINCT DATE_TRUNC('month', withdrawal_date)::DATE FROM owner_withdrawals
) m
LEFT JOIN (
  SELECT DATE_TRUNC('month', created_at)::DATE AS month, SUM(amount) AS customer_payments
  FROM payments
  GROUP BY DATE_TRUNC('month', created_at)::DATE
) ci ON ci.month = m.month
LEFT JOIN (
  SELECT
    m2.month,
    COALESCE(sp.total, 0) AS supplier_payments,
    COALESCE(ex.total, 0) AS expense_payments,
    COALESCE(ow.total, 0) AS withdrawals
  FROM (
    SELECT DISTINCT DATE_TRUNC('month', created_at)::DATE AS month FROM supplier_payments
    UNION
    SELECT DISTINCT DATE_TRUNC('month', expense_date)::DATE FROM expenses WHERE status = 'active'
    UNION
    SELECT DISTINCT DATE_TRUNC('month', withdrawal_date)::DATE FROM owner_withdrawals
  ) m2
  LEFT JOIN (
    SELECT DATE_TRUNC('month', created_at)::DATE AS month, SUM(amount) AS total
    FROM supplier_payments GROUP BY DATE_TRUNC('month', created_at)::DATE
  ) sp ON sp.month = m2.month
  LEFT JOIN (
    SELECT DATE_TRUNC('month', expense_date)::DATE AS month, SUM(amount) AS total
    FROM expenses WHERE status = 'active' GROUP BY DATE_TRUNC('month', expense_date)::DATE
  ) ex ON ex.month = m2.month
  LEFT JOIN (
    SELECT DATE_TRUNC('month', withdrawal_date)::DATE AS month, SUM(amount) AS total
    FROM owner_withdrawals GROUP BY DATE_TRUNC('month', withdrawal_date)::DATE
  ) ow ON ow.month = m2.month
) co ON co.month = m.month
ORDER BY m.month;

-- Exclude voided expenses from close_month()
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
  WHERE status = 'active' AND expense_date >= m_start AND expense_date < m_end;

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
    SELECT amount FROM expenses WHERE status = 'active' AND expense_date >= m_start AND expense_date < m_end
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

INSERT INTO _migrations (name) VALUES ('028_expense_void_and_methods.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
