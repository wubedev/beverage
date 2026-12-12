-- Migration 018: Payment Reconciliation
-- Purpose: Sync supplier_payments to purchase_payments and correct purchases.amount_paid
-- Fixes: 800 ETB orphaned payment for Purchase #1, establishes single source of truth
-- Impact: Updates purchases.amount_paid and payment_status for affected records

-- Step 1: Sync missing payment records from supplier_payments to purchase_payments
-- Column mapping: payment_date->paid_at, payment_method->method, reference_number->reference, notes->N/A, paid_by->recorded_by
INSERT INTO purchase_payments (purchase_id, amount, method, reference, paid_at, recorded_by)
SELECT 
    sp.purchase_id,
    sp.amount,
    sp.method,
    sp.reference,
    sp.created_at,
    sp.paid_by
FROM supplier_payments sp
WHERE sp.purchase_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM purchase_payments pp 
      WHERE pp.purchase_id = sp.purchase_id 
        AND pp.amount = sp.amount 
        AND pp.paid_at = sp.created_at
  );

-- Step 2: Update purchases.amount_paid by aggregating purchase_payments
UPDATE purchases p
SET amount_paid = COALESCE(
    (SELECT SUM(pp.amount)
     FROM purchase_payments pp
     WHERE pp.purchase_id = p.purchase_id),
    0
)
WHERE p.purchase_id IN (
    SELECT DISTINCT purchase_id 
    FROM supplier_payments 
    WHERE purchase_id IS NOT NULL
);

-- Step 3: Recalculate payment_status based on corrected amount_paid
UPDATE purchases
SET payment_status = CASE
    WHEN amount_paid = 0 THEN 'unpaid'
    WHEN amount_paid >= total_cost THEN 'paid'
    ELSE 'partial'
END
WHERE purchase_id IN (
    SELECT DISTINCT purchase_id 
    FROM supplier_payments 
    WHERE purchase_id IS NOT NULL
);

-- Verification query (run after migration)
-- SELECT 
--     p.purchase_id,
--     p.total_cost,
--     p.amount_paid,
--     p.payment_status,
--     (SELECT COUNT(*) FROM purchase_payments WHERE purchase_id = p.purchase_id) as payment_count,
--     (SELECT SUM(amount) FROM purchase_payments WHERE purchase_id = p.purchase_id) as payment_sum
-- FROM purchases p
-- WHERE p.purchase_id = 1;

-- Expected result for Purchase #1:
-- purchase_id: 1
-- total_cost: 2700.00
-- amount_paid: 800.00
-- payment_status: 'partial'
-- payment_count: 1
-- payment_sum: 800.00
