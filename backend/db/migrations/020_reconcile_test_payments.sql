-- Migration 020: Reconcile Historical Payment Data in Test Database
-- Purpose: Synchronize legacy payment tables with new payment tables
-- Status: TEST DATABASE ONLY - DO NOT RUN ON PRODUCTION
-- Date: 2024-11-24

BEGIN;

-- ============================================================
-- PART 1: Synchronize Supplier Payments
-- ============================================================

-- Insert into purchase_payments from supplier_payments (idempotent)
INSERT INTO purchase_payments (purchase_id, amount, method, reference, paid_at, recorded_by)
SELECT 
  sp.purchase_id,
  sp.amount,
  sp.method::varchar(20),
  sp.reference,
  sp.created_at,  -- Preserve original timestamp
  sp.paid_by
FROM supplier_payments sp
WHERE sp.purchase_id IS NOT NULL  -- Only migrate purchase-linked payments
  AND NOT EXISTS (
    -- Prevent duplicates: Check if payment already exists
    SELECT 1 FROM purchase_payments pp
    WHERE pp.purchase_id = sp.purchase_id
      AND pp.amount = sp.amount
      AND ABS(EXTRACT(EPOCH FROM (pp.paid_at - sp.created_at))) < 1  -- Within 1 second
  );

-- Update purchases.amount_paid based on purchase_payments
UPDATE purchases p
SET amount_paid = COALESCE((
  SELECT SUM(pp.amount)
  FROM purchase_payments pp
  WHERE pp.purchase_id = p.purchase_id
), 0)
WHERE p.purchase_id IN (
  SELECT DISTINCT purchase_id 
  FROM supplier_payments 
  WHERE purchase_id IS NOT NULL
);

-- Update purchases.payment_status based on amount_paid
UPDATE purchases p
SET payment_status = CASE
  WHEN p.amount_paid = 0 THEN 'unpaid'
  WHEN p.amount_paid >= p.total_cost THEN 'paid'
  ELSE 'partial'
END
WHERE p.purchase_id IN (
  SELECT DISTINCT purchase_id 
  FROM supplier_payments 
  WHERE purchase_id IS NOT NULL
);

-- ============================================================
-- PART 2: Synchronize Customer Payments
-- ============================================================

-- Insert into sale_payments from payments (idempotent)
INSERT INTO sale_payments (sale_id, amount, method, reference, paid_at, recorded_by)
SELECT 
  pay.sale_id,
  pay.amount,
  CASE 
    WHEN pay.method = 'chapa' THEN 'other'::varchar(20)  -- Map chapa to other
    ELSE pay.method::varchar(20)
  END as method,
  pay.reference,
  pay.created_at,  -- Preserve original timestamp
  pay.received_by
FROM payments pay
WHERE NOT EXISTS (
    -- Prevent duplicates: Check if payment already exists
    SELECT 1 FROM sale_payments sp
    WHERE sp.sale_id = pay.sale_id
      AND sp.amount = pay.amount
      AND ABS(EXTRACT(EPOCH FROM (sp.paid_at - pay.created_at))) < 1  -- Within 1 second
  );

-- Update sales.amount_paid based on sale_payments
UPDATE sales s
SET amount_paid = COALESCE((
  SELECT SUM(sp.amount)
  FROM sale_payments sp
  WHERE sp.sale_id = s.sale_id
), 0)
WHERE s.sale_id IN (
  SELECT DISTINCT sale_id FROM payments
);

-- Update sales.payment_status based on amount_paid
UPDATE sales s
SET payment_status = CASE
  WHEN s.amount_paid = 0 THEN 'unpaid'
  WHEN s.amount_paid >= s.total THEN 'paid'
  ELSE 'partial'
END
WHERE s.sale_id IN (
  SELECT DISTINCT sale_id FROM payments
);

-- ============================================================
-- VERIFICATION
-- ============================================================

-- Display reconciliation results
SELECT 
  'Supplier Payments Synchronized' as action,
  COUNT(*) as records_synced
FROM purchase_payments pp
JOIN supplier_payments sp ON (
  pp.purchase_id = sp.purchase_id
  AND pp.amount = sp.amount
  AND ABS(EXTRACT(EPOCH FROM (pp.paid_at - sp.created_at))) < 1
)

UNION ALL

SELECT 
  'Customer Payments Synchronized' as action,
  COUNT(*) as records_synced
FROM sale_payments sp
JOIN payments p ON (
  sp.sale_id = p.sale_id
  AND sp.amount = p.amount
  AND ABS(EXTRACT(EPOCH FROM (sp.paid_at - p.created_at))) < 1
)

UNION ALL

SELECT 
  'Purchases Updated' as action,
  COUNT(*) as records_synced
FROM purchases
WHERE purchase_id IN (SELECT DISTINCT purchase_id FROM supplier_payments WHERE purchase_id IS NOT NULL)
  AND amount_paid > 0

UNION ALL

SELECT 
  'Sales Updated' as action,
  COUNT(*) as records_synced
FROM sales
WHERE sale_id IN (SELECT DISTINCT sale_id FROM payments)
  AND amount_paid > 0;

COMMIT;

-- Post-migration verification query (run separately to verify results)
/*
SELECT 'Verification: Purchase #1' as check_type,
  p.purchase_id,
  p.total_cost,
  p.amount_paid,
  p.payment_status,
  (SELECT COUNT(*) FROM purchase_payments WHERE purchase_id = 1) as pp_count,
  (SELECT SUM(amount) FROM purchase_payments WHERE purchase_id = 1) as pp_total,
  (SELECT SUM(amount) FROM supplier_payments WHERE purchase_id = 1) as sp_total
FROM purchases p WHERE p.purchase_id = 1

UNION ALL

SELECT 'Verification: Sale #1' as check_type,
  s.sale_id as purchase_id,
  s.total as total_cost,
  s.amount_paid,
  s.payment_status::text,
  (SELECT COUNT(*) FROM sale_payments WHERE sale_id = 1) as pp_count,
  (SELECT SUM(amount) FROM sale_payments WHERE sale_id = 1) as pp_total,
  (SELECT SUM(amount) FROM payments WHERE sale_id = 1) as sp_total
FROM sales s WHERE s.sale_id = 1;
*/
