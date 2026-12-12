-- Migration 019: Fix v_supplier_debt View
-- Purpose: Eliminate row multiplication bug in debt calculation
-- Issue: Current view double-counts payments when suppliers have multiple purchases
-- Solution: Aggregate purchases and payments independently before joining

DROP VIEW IF EXISTS v_supplier_debt;

CREATE VIEW v_supplier_debt AS
SELECT 
    s.supplier_id,
    s.name AS supplier_name,
    s.phone,
    s.email,
    COALESCE(purchase_totals.total_purchases, 0) as total_purchases,
    COALESCE(payment_totals.total_paid, 0) as total_paid,
    COALESCE(purchase_totals.total_purchases, 0) - COALESCE(payment_totals.total_paid, 0) as total_debt,
    COALESCE(purchase_counts.purchase_count, 0) as purchase_count,
    COALESCE(payment_counts.payment_count, 0) as payment_count,
    purchase_dates.last_purchase_date,
    payment_dates.last_payment_date
FROM suppliers s
LEFT JOIN (
    -- Aggregate total purchase amounts per supplier
    SELECT supplier_id, SUM(total_cost) as total_purchases
    FROM purchases
    GROUP BY supplier_id
) purchase_totals ON s.supplier_id = purchase_totals.supplier_id
LEFT JOIN (
    -- Aggregate total payments per supplier via purchases
    SELECT p.supplier_id, SUM(pp.amount) as total_paid
    FROM purchase_payments pp
    JOIN purchases p ON pp.purchase_id = p.purchase_id
    GROUP BY p.supplier_id
) payment_totals ON s.supplier_id = payment_totals.supplier_id
LEFT JOIN (
    -- Count purchases per supplier
    SELECT supplier_id, COUNT(*) as purchase_count
    FROM purchases
    GROUP BY supplier_id
) purchase_counts ON s.supplier_id = purchase_counts.supplier_id
LEFT JOIN (
    -- Count payments per supplier via purchases
    SELECT p.supplier_id, COUNT(pp.payment_id) as payment_count
    FROM purchase_payments pp
    JOIN purchases p ON pp.purchase_id = p.purchase_id
    GROUP BY p.supplier_id
) payment_counts ON s.supplier_id = payment_counts.supplier_id
LEFT JOIN (
    -- Get last purchase date per supplier
    SELECT supplier_id, MAX(created_at) as last_purchase_date
    FROM purchases
    GROUP BY supplier_id
) purchase_dates ON s.supplier_id = purchase_dates.supplier_id
LEFT JOIN (
    -- Get last payment date per supplier via purchases
    SELECT p.supplier_id, MAX(pp.paid_at) as last_payment_date
    FROM purchase_payments pp
    JOIN purchases p ON pp.purchase_id = p.purchase_id
    GROUP BY p.supplier_id
) payment_dates ON s.supplier_id = payment_dates.supplier_id;

-- Verification query (run after migration)
-- SELECT supplier_id, supplier_name, total_purchases, total_paid, total_debt 
-- FROM v_supplier_debt 
-- WHERE supplier_id = 1;

-- Expected result for Eden Supplier (supplier_id 1):
-- supplier_id: 1
-- supplier_name: Eden Supplier
-- total_purchases: 5400.00 (1800 + 3600)
-- total_paid: 800.00
-- total_debt: 4600.00 (was incorrectly showing 3800 due to row multiplication)
