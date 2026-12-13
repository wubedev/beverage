-- Migration 036: Pre-Deployment Financial & Data Integrity Fixes
-- Fixes void_sale() reversal across payments/sale_payments/deliveries/reservations,
-- aligns quick_sales status/payment_method/product_id, excludes reversed payments from
-- views & close_month(), aligns v_balance_snapshot/v_dashboard_kpis/v_sales_by_category,
-- and repairs historical voided-sale payment anomalies on wube_db_test.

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

-- 1. Preserve payment history safely with explicit reversal status instead of silent deletion
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS voided_by INTEGER REFERENCES users(user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_status_check'
  ) THEN
    ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('active', 'reversed'));
  END IF;
END $$;

ALTER TABLE sale_payments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS voided_by INTEGER REFERENCES users(user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sale_payments_status_check'
  ) THEN
    ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_status_check CHECK (status IN ('active', 'reversed'));
  END IF;
END $$;

-- 2. Backfill / repair existing voided sales that still had active payments or stale paid totals
UPDATE payments p
SET status = 'reversed',
    voided_at = COALESCE(p.voided_at, s.voided_at, NOW()),
    voided_by = COALESCE(p.voided_by, s.voided_by)
FROM sales s
WHERE p.sale_id = s.sale_id
  AND s.status = 'voided'
  AND p.status = 'active';

UPDATE sale_payments sp
SET status = 'reversed',
    voided_at = COALESCE(sp.voided_at, s.voided_at, NOW()),
    voided_by = COALESCE(sp.voided_by, s.voided_by)
FROM sales s
WHERE sp.sale_id = s.sale_id
  AND s.status = 'voided'
  AND sp.status = 'active';

UPDATE sales
SET amount_paid = 0,
    payment_status = 'unpaid'
WHERE status = 'voided'
  AND (COALESCE(amount_paid, 0) <> 0 OR payment_status <> 'unpaid');

-- 3. Align quick_sales columns (payment_method, payment_reference, status, product_id)
ALTER TABLE quick_sales
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20) NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(120),
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(product_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_quick_sales_payment_method'
  ) THEN
    ALTER TABLE quick_sales
      ADD CONSTRAINT chk_quick_sales_payment_method
      CHECK (payment_method IN ('cash', 'bank', 'mobile', 'chapa', 'other'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_quick_sales_status'
  ) THEN
    ALTER TABLE quick_sales
      ADD CONSTRAINT chk_quick_sales_status
      CHECK (status IN ('active', 'voided'));
  END IF;
END $$;

-- 4. Update void_sale() to atomically reverse payments, cancel non-delivered deliveries & reservations, and restore stock
CREATE OR REPLACE FUNCTION public.void_sale(
  p_sale_id integer,
  p_reason text,
  p_voided_by integer
) RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  sale RECORD;
  deliv RECORD;
  alloc RECORD;
  v_reversed_payments INTEGER := 0;
  v_cancelled_reservations INTEGER := 0;
BEGIN
  SELECT * INTO sale FROM sales WHERE sale_id = p_sale_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale % not found', p_sale_id;
  END IF;

  IF sale.status = 'voided' THEN
    RAISE EXCEPTION 'Sale % is already voided', p_sale_id;
  END IF;

  -- Guard delivered orders: cannot void a sale after goods were delivered
  SELECT delivery_id, status INTO deliv FROM deliveries WHERE sale_id = p_sale_id FOR UPDATE;
  IF FOUND THEN
    IF deliv.status = 'delivered' THEN
      RAISE EXCEPTION 'Cannot void sale %: delivery % is already delivered', p_sale_id, deliv.delivery_id;
    END IF;
    IF deliv.status <> 'cancelled' THEN
      UPDATE deliveries
      SET previous_status = status,
          status = 'cancelled',
          status_changed_by = p_voided_by,
          status_changed_at = NOW(),
          updated_at = NOW()
      WHERE delivery_id = deliv.delivery_id;
    END IF;
  END IF;

  -- Restore FEFO stock allocations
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

  -- Cancel any active stock reservations held for this sale
  UPDATE stock_reservations
  SET status = 'cancelled'
  WHERE sale_id = p_sale_id AND status = 'active';
  GET DIAGNOSTICS v_cancelled_reservations = ROW_COUNT;

  -- Preserve and soft-reverse active payments across both ledgers
  UPDATE payments
  SET status = 'reversed',
      voided_at = NOW(),
      voided_by = p_voided_by
  WHERE sale_id = p_sale_id AND status = 'active';
  GET DIAGNOSTICS v_reversed_payments = ROW_COUNT;

  UPDATE sale_payments
  SET status = 'reversed',
      voided_at = NOW(),
      voided_by = p_voided_by
  WHERE sale_id = p_sale_id AND status = 'active';

  UPDATE sales
  SET status = 'voided',
      amount_paid = 0,
      payment_status = 'unpaid',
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
    jsonb_build_object(
      'reason', p_reason,
      'total', sale.total,
      'previous_amount_paid', sale.amount_paid,
      'reversed_payments', v_reversed_payments,
      'cancelled_reservations', v_cancelled_reservations
    )
  );
END;
$function$;

-- 5. Recreate financial views consistently excluding reversed/voided rows and aligning quick_sales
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
LEFT JOIN payments p ON p.sale_id = s.sale_id AND p.status = 'active'
WHERE s.status = 'completed'::text
GROUP BY s.sale_id, s.retailer_id, r.business_name, s.total, s.status, s.created_at;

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

CREATE OR REPLACE VIEW public.v_monthly_pnl AS
WITH months AS (
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM sales WHERE status = 'completed'
  UNION
  SELECT DATE_TRUNC('month', created_at AT TIME ZONE 'Africa/Addis_Ababa')::date AS month FROM quick_sales WHERE status = 'active'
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
    COALESCE(SUM(quantity_crate::numeric * price + COALESCE(delivery_cost, 0)), 0)::numeric(14,2) AS revenue,
    COALESCE(SUM(quantity_crate::numeric * COALESCE(unit_cost, 0)), 0)::numeric(14,2) AS cogs
  FROM quick_sales
  WHERE status = 'active'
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
    COALESCE(SUM(COALESCE(d.damage_value, sb.unit_cost * d.quantity::numeric)), 0)::numeric(14,2) AS damage_loss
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

CREATE OR REPLACE VIEW public.v_sales_by_category AS
SELECT c.category_id,
       c.name AS category_name,
       c.category_unit AS unit,
       COALESCE(SUM(CASE WHEN s.sale_id IS NOT NULL THEN si.quantity ELSE 0 END), 0)::integer AS total_quantity,
       COALESCE(SUM(CASE WHEN s.sale_id IS NOT NULL THEN si.line_total ELSE 0 END), 0)::numeric(12,2) AS total_revenue
FROM categories c
LEFT JOIN products p ON p.category_id = c.category_id
LEFT JOIN sale_items si ON si.product_id = p.product_id
LEFT JOIN sales s ON s.sale_id = si.sale_id AND s.status = 'completed'::text
GROUP BY c.category_id, c.name, c.category_unit;

-- 6. Update close_month() to exclude reversed payments and voided quick_sales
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

INSERT INTO _migrations (name)
VALUES ('036_pre_deployment_financial_and_integrity_fixes.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
