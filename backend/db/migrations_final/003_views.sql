BEGIN;

-- Migration 003: All views
-- Phase 2: Database

-- ═══════════════════════════════════════════════════════════════════
-- BALANCE AND DEBT VIEWS
-- ═══════════════════════════════════════════════════════════════════

-- Sale balance: total owed vs paid per sale
CREATE OR REPLACE VIEW v_sale_balance AS
SELECT
  s.sale_id,
  s.retailer_id,
  r.business_name AS retailer_name,
  s.total AS sale_total,
  COALESCE(SUM(p.amount), 0) AS total_paid,
  s.total - COALESCE(SUM(p.amount), 0) AS balance,
  s.status,
  s.created_at
FROM sales s
JOIN retailers r ON r.retailer_id = s.retailer_id
LEFT JOIN payments p ON p.sale_id = s.sale_id
WHERE s.status != 'voided'
GROUP BY s.sale_id, s.retailer_id, r.business_name, s.total, s.status, s.created_at;

-- Retailer debt: total outstanding per retailer
CREATE OR REPLACE VIEW v_retailer_debt AS
SELECT
  r.retailer_id,
  r.business_name,
  r.phone,
  r.credit_limit,
  COALESCE(SUM(vb.balance), 0) AS total_debt
FROM retailers r
LEFT JOIN v_sale_balance vb ON vb.retailer_id = r.retailer_id AND vb.balance > 0
GROUP BY r.retailer_id, r.business_name, r.phone, r.credit_limit;

-- Purchase balance: total owed vs paid per purchase
CREATE OR REPLACE VIEW v_purchase_balance AS
SELECT
  p.purchase_id,
  p.supplier_id,
  s.name AS supplier_name,
  p.total_cost,
  COALESCE(SUM(sp.amount), 0) AS total_paid,
  p.total_cost - COALESCE(SUM(sp.amount), 0) AS balance,
  p.status,
  p.created_at
FROM purchases p
JOIN suppliers s ON s.supplier_id = p.supplier_id
LEFT JOIN supplier_payments sp ON sp.purchase_id = p.purchase_id
WHERE p.status != 'voided'
GROUP BY p.purchase_id, p.supplier_id, s.name, p.total_cost, p.status, p.created_at;

-- Supplier debt: total outstanding per supplier
CREATE OR REPLACE VIEW v_supplier_debt AS
SELECT
  s.supplier_id,
  s.name AS supplier_name,
  s.phone,
  COALESCE(debt.total_owed, 0) AS total_debt
FROM suppliers s
LEFT JOIN (
  SELECT
    p.supplier_id,
    SUM(p.total_cost) - COALESCE(SUM(sp_total.paid), 0) AS total_owed
  FROM purchases p
  LEFT JOIN (
    SELECT supplier_id, SUM(amount) AS paid FROM supplier_payments GROUP BY supplier_id
  ) sp_total ON sp_total.supplier_id = p.supplier_id
  WHERE p.status != 'voided'
  GROUP BY p.supplier_id
) debt ON debt.supplier_id = s.supplier_id;

-- ═══════════════════════════════════════════════════════════════════
-- STOCK VIEWS
-- ═══════════════════════════════════════════════════════════════════

-- Stock by batch
CREATE OR REPLACE VIEW v_stock_by_batch AS
SELECT
  sb.batch_id,
  sb.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  b.name AS brand_name,
  c.name AS category_name,
  sb.quantity_received,
  sb.quantity_on_hand,
  sb.unit_cost,
  sb.expiry_date,
  sb.quantity_on_hand * sb.unit_cost AS batch_value
FROM stock_batches sb
JOIN products pr ON pr.product_id = sb.product_id
JOIN brands b ON b.brand_id = pr.brand_id
JOIN categories c ON c.category_id = pr.category_id;

-- Stock by product (aggregated)
CREATE OR REPLACE VIEW v_stock_by_product AS
SELECT
  pr.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  b.name AS brand_name,
  c.name AS category_name,
  pr.unit_price,
  pr.reorder_level,
  COALESCE(SUM(sb.quantity_on_hand), 0) AS total_on_hand,
  COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost), 0) AS total_value
FROM products pr
JOIN brands b ON b.brand_id = pr.brand_id
JOIN categories c ON c.category_id = pr.category_id
LEFT JOIN stock_batches sb ON sb.product_id = pr.product_id
GROUP BY pr.product_id, pr.name, pr.size, pr.container, b.name, c.name, pr.unit_price, pr.reorder_level;

-- Expiring batches (within 30 days)
CREATE OR REPLACE VIEW v_expiring_batches AS
SELECT
  sb.batch_id,
  sb.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  sb.quantity_on_hand,
  sb.expiry_date,
  sb.expiry_date - CURRENT_DATE AS days_until_expiry
FROM stock_batches sb
JOIN products pr ON pr.product_id = sb.product_id
WHERE sb.quantity_on_hand > 0
  AND sb.expiry_date <= CURRENT_DATE + INTERVAL '30 days'
ORDER BY sb.expiry_date;

-- Low stock products
CREATE OR REPLACE VIEW v_low_stock AS
SELECT
  pr.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  pr.reorder_level,
  COALESCE(SUM(sb.quantity_on_hand), 0) AS total_on_hand
FROM products pr
LEFT JOIN stock_batches sb ON sb.product_id = pr.product_id
WHERE pr.is_active = true
GROUP BY pr.product_id, pr.name, pr.size, pr.container, pr.reorder_level
HAVING COALESCE(SUM(sb.quantity_on_hand), 0) < pr.reorder_level;

-- Stock consistency (should always be empty — any rows mean a problem)
CREATE OR REPLACE VIEW v_stock_consistency AS
SELECT
  sb.batch_id,
  sb.product_id,
  sb.quantity_on_hand,
  sb.quantity_received,
  'on_hand exceeds received' AS issue
FROM stock_batches sb
WHERE sb.quantity_on_hand > sb.quantity_received
UNION ALL
SELECT
  sb.batch_id,
  sb.product_id,
  sb.quantity_on_hand,
  sb.quantity_received,
  'negative on_hand' AS issue
FROM stock_batches sb
WHERE sb.quantity_on_hand < 0;

-- ═══════════════════════════════════════════════════════════════════
-- POS AND PRICING VIEWS
-- ═══════════════════════════════════════════════════════════════════

-- POS catalog (active products with price and stock)
CREATE OR REPLACE VIEW v_pos_catalog AS
SELECT
  pr.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  b.name AS brand_name,
  c.name AS category_name,
  pr.unit_price,
  COALESCE(SUM(sb.quantity_on_hand), 0) AS available
FROM products pr
JOIN brands b ON b.brand_id = pr.brand_id
JOIN categories c ON c.category_id = pr.category_id
LEFT JOIN stock_batches sb ON sb.product_id = pr.product_id
WHERE pr.is_active = true AND pr.unit_price IS NOT NULL
GROUP BY pr.product_id, pr.name, pr.size, pr.container, b.name, c.name, pr.unit_price;

-- Sale price drift: compare sale price vs current product price
CREATE OR REPLACE VIEW v_sale_price_drift AS
SELECT
  si.item_id,
  si.sale_id,
  si.product_id,
  pr.name AS product_name,
  si.unit_price AS sold_at,
  pr.unit_price AS current_price,
  si.unit_price - pr.unit_price AS drift,
  s.created_at AS sale_date
FROM sale_items si
JOIN products pr ON pr.product_id = si.product_id
JOIN sales s ON s.sale_id = si.sale_id
WHERE s.status = 'completed';

-- ═══════════════════════════════════════════════════════════════════
-- PROFIT VIEWS
-- ═══════════════════════════════════════════════════════════════════

-- Sale profit (per sale)
CREATE OR REPLACE VIEW v_sale_profit AS
SELECT
  s.sale_id,
  s.retailer_id,
  s.subtotal AS revenue,
  s.delivery_fee,
  s.total,
  COALESCE(alloc.total_cost, 0) AS cost_of_goods,
  s.subtotal - COALESCE(alloc.total_cost, 0) AS gross_profit,
  s.created_at
FROM sales s
LEFT JOIN (
  SELECT
    si.sale_id,
    SUM(sa.quantity * sa.unit_cost) AS total_cost
  FROM sale_items si
  JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
  GROUP BY si.sale_id
) alloc ON alloc.sale_id = s.sale_id
WHERE s.status = 'completed';

-- Product profit (aggregated per product)
CREATE OR REPLACE VIEW v_product_profit AS
SELECT
  si.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  SUM(si.quantity) AS total_sold,
  SUM(si.line_total) AS total_revenue,
  COALESCE(SUM(sa_cost.cost), 0) AS total_cost,
  SUM(si.line_total) - COALESCE(SUM(sa_cost.cost), 0) AS profit
FROM sale_items si
JOIN products pr ON pr.product_id = si.product_id
JOIN sales s ON s.sale_id = si.sale_id
LEFT JOIN (
  SELECT
    sa.sale_item_id,
    SUM(sa.quantity * sa.unit_cost) AS cost
  FROM sale_allocations sa
  GROUP BY sa.sale_item_id
) sa_cost ON sa_cost.sale_item_id = si.item_id
WHERE s.status = 'completed'
GROUP BY si.product_id, pr.name, pr.size, pr.container;

-- Monthly P&L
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
  SELECT
    si.sale_id,
    SUM(sa.quantity * sa.unit_cost) AS cogs
  FROM sale_items si
  JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
  GROUP BY si.sale_id
) alloc ON alloc.sale_id = s.sale_id
LEFT JOIN (
  SELECT
    DATE_TRUNC('month', expense_date)::DATE AS month,
    SUM(amount) AS total_expenses
  FROM expenses
  GROUP BY DATE_TRUNC('month', expense_date)::DATE
) exp ON exp.month = DATE_TRUNC('month', s.created_at)::DATE
LEFT JOIN (
  SELECT
    DATE_TRUNC('month', d.approved_at)::DATE AS month,
    SUM(sb.unit_cost * d.quantity) AS damage_loss
  FROM damage_reports d
  JOIN stock_batches sb ON sb.batch_id = d.batch_id
  WHERE d.status = 'approved'
  GROUP BY DATE_TRUNC('month', d.approved_at)::DATE
) dmg ON dmg.month = DATE_TRUNC('month', s.created_at)::DATE
WHERE s.status = 'completed'
GROUP BY DATE_TRUNC('month', s.created_at)::DATE, exp.total_expenses, dmg.damage_loss
ORDER BY month;

-- ═══════════════════════════════════════════════════════════════════
-- CASH FLOW VIEW
-- ═══════════════════════════════════════════════════════════════════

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
  SELECT DISTINCT DATE_TRUNC('month', expense_date)::DATE FROM expenses
  UNION
  SELECT DISTINCT DATE_TRUNC('month', withdrawal_date)::DATE FROM owner_withdrawals
) m
LEFT JOIN (
  SELECT
    DATE_TRUNC('month', created_at)::DATE AS month,
    SUM(amount) AS customer_payments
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
    SELECT DISTINCT DATE_TRUNC('month', expense_date)::DATE FROM expenses
    UNION
    SELECT DISTINCT DATE_TRUNC('month', withdrawal_date)::DATE FROM owner_withdrawals
  ) m2
  LEFT JOIN (
    SELECT DATE_TRUNC('month', created_at)::DATE AS month, SUM(amount) AS total
    FROM supplier_payments GROUP BY DATE_TRUNC('month', created_at)::DATE
  ) sp ON sp.month = m2.month
  LEFT JOIN (
    SELECT DATE_TRUNC('month', expense_date)::DATE AS month, SUM(amount) AS total
    FROM expenses GROUP BY DATE_TRUNC('month', expense_date)::DATE
  ) ex ON ex.month = m2.month
  LEFT JOIN (
    SELECT DATE_TRUNC('month', withdrawal_date)::DATE AS month, SUM(amount) AS total
    FROM owner_withdrawals GROUP BY DATE_TRUNC('month', withdrawal_date)::DATE
  ) ow ON ow.month = m2.month
) co ON co.month = m.month
ORDER BY m.month;

-- ═══════════════════════════════════════════════════════════════════
-- BALANCE SNAPSHOT VIEW
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW v_balance_snapshot AS
SELECT
  COALESCE((SELECT SUM(quantity_on_hand * unit_cost) FROM stock_batches), 0) AS inventory_value,
  COALESCE((SELECT SUM(balance) FROM v_sale_balance WHERE balance > 0), 0) AS total_receivable,
  COALESCE((
    SELECT SUM(p.total_cost - COALESCE(sp.paid, 0))
    FROM purchases p
    LEFT JOIN (SELECT supplier_id, SUM(amount) AS paid FROM supplier_payments GROUP BY supplier_id) sp
      ON sp.supplier_id = p.supplier_id
    WHERE p.status != 'voided' AND p.total_cost > COALESCE(sp.paid, 0)
  ), 0) AS total_payable;

-- ═══════════════════════════════════════════════════════════════════
-- DASHBOARD VIEWS
-- ═══════════════════════════════════════════════════════════════════

-- Dashboard KPIs
CREATE OR REPLACE VIEW v_dashboard_kpis AS
SELECT
  (SELECT COUNT(*) FROM sales WHERE status = 'completed' AND created_at >= DATE_TRUNC('month', NOW())) AS sales_this_month,
  (SELECT COALESCE(SUM(total), 0) FROM sales WHERE status = 'completed' AND created_at >= DATE_TRUNC('month', NOW())) AS revenue_this_month,
  (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE created_at >= DATE_TRUNC('month', NOW())) AS collections_this_month,
  (SELECT COALESCE(SUM(balance), 0) FROM v_sale_balance WHERE balance > 0) AS total_receivable,
  (SELECT COUNT(*) FROM v_low_stock) AS low_stock_count,
  (SELECT COUNT(*) FROM v_expiring_batches WHERE days_until_expiry <= 7) AS expiring_soon_count,
  (SELECT COALESCE(SUM(quantity_on_hand * unit_cost), 0) FROM stock_batches) AS inventory_value;

-- Daily sales
CREATE OR REPLACE VIEW v_daily_sales AS
SELECT
  DATE(s.created_at AT TIME ZONE 'Africa/Addis_Ababa') AS sale_date,
  COUNT(*) AS num_sales,
  SUM(s.total) AS total_revenue,
  SUM(s.subtotal) AS subtotal,
  SUM(s.delivery_fee) AS delivery_fees
FROM sales s
WHERE s.status = 'completed'
GROUP BY DATE(s.created_at AT TIME ZONE 'Africa/Addis_Ababa')
ORDER BY sale_date DESC;

-- Sales by category
CREATE OR REPLACE VIEW v_sales_by_category AS
SELECT
  c.category_id,
  c.name AS category_name,
  COUNT(DISTINCT s.sale_id) AS num_sales,
  SUM(si.quantity) AS total_crates,
  SUM(si.line_total) AS total_revenue
FROM sale_items si
JOIN products pr ON pr.product_id = si.product_id
JOIN categories c ON c.category_id = pr.category_id
JOIN sales s ON s.sale_id = si.sale_id
WHERE s.status = 'completed'
GROUP BY c.category_id, c.name;

-- Sales heatmap (hour of day × day of week)
CREATE OR REPLACE VIEW v_sales_heatmap AS
SELECT
  EXTRACT(DOW FROM s.created_at AT TIME ZONE 'Africa/Addis_Ababa')::INTEGER AS day_of_week,
  EXTRACT(HOUR FROM s.created_at AT TIME ZONE 'Africa/Addis_Ababa')::INTEGER AS hour_of_day,
  COUNT(*) AS num_sales,
  SUM(s.total) AS total_revenue
FROM sales s
WHERE s.status = 'completed'
GROUP BY
  EXTRACT(DOW FROM s.created_at AT TIME ZONE 'Africa/Addis_Ababa'),
  EXTRACT(HOUR FROM s.created_at AT TIME ZONE 'Africa/Addis_Ababa');

INSERT INTO _migrations (name) VALUES ('003_views.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
