-- ============================================================
-- Migration 014: Fix FEFO to Exclude Expired Stock
-- ============================================================
-- Purpose: Prevent fn_allocate_fefo from allocating expired batches
-- Problem: Current FEFO orders by expiry_date but doesn't filter
--          expired batches, allowing sales from expired stock
-- Solution: Add expiry_date >= CURRENT_DATE filter
-- Status: Ready for production
-- ============================================================
--
-- BEFORE:
--   WHERE product_id = p_product_id AND quantity_on_hand > 0
--   ORDER BY expiry_date ASC
--   -- Can allocate from expired batches!
--
-- AFTER:
--   WHERE product_id = p_product_id 
--     AND quantity_on_hand > 0
--     AND expiry_date >= CURRENT_DATE  -- NEW: Exclude expired
--   ORDER BY expiry_date ASC
--   -- Only allocates from valid stock
--
-- SAFETY:
-- - Uses CREATE OR REPLACE (idempotent)
-- - Preserves all existing logic
-- - Only adds expiry date filter
-- - Will cause insufficient stock errors for products with only expired stock
--   (this is CORRECT behavior - prevents selling expired products)
--
-- ============================================================

CREATE OR REPLACE FUNCTION fn_allocate_fefo(
  p_sale_item_id INTEGER,
  p_product_id INTEGER,
  p_quantity INTEGER
) RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  remaining INTEGER := p_quantity;
  batch RECORD;
BEGIN
  FOR batch IN
    SELECT batch_id, quantity_on_hand, unit_cost
    FROM stock_batches
    WHERE product_id = p_product_id 
      AND quantity_on_hand > 0
      AND expiry_date >= CURRENT_DATE  -- ⭐ NEW: Exclude expired batches
    ORDER BY expiry_date ASC, batch_id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;

    DECLARE
      take INTEGER := LEAST(remaining, batch.quantity_on_hand);
    BEGIN
      UPDATE stock_batches
      SET quantity_on_hand = quantity_on_hand - take
      WHERE batch_id = batch.batch_id;

      INSERT INTO sale_allocations (sale_item_id, batch_id, product_id, quantity, unit_cost)
      VALUES (p_sale_item_id, batch.batch_id, p_product_id, take, batch.unit_cost);

      INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type)
      VALUES (batch.batch_id, p_product_id, 'sale', -take, p_sale_item_id, 'sale_item');

      remaining := remaining - take;
    END;
  END LOOP;

  IF remaining > 0 THEN
    RAISE EXCEPTION 'Insufficient stock for product %: need % more crates', p_product_id, remaining;
  END IF;
END;
$$;

-- ============================================================
-- Verification
-- ============================================================

DO $$
BEGIN
  RAISE NOTICE '✓ FEFO function updated to exclude expired stock';
  RAISE NOTICE '  - Batches with expiry_date < CURRENT_DATE will not be allocated';
  RAISE NOTICE '  - Products with only expired stock will raise insufficient stock error';
  RAISE NOTICE '  - This is correct behavior: prevents selling expired products';
END $$;

-- ============================================================
-- Testing Notes:
-- - Eden Water (product_id=1) has 20 expired + 6 valid units
-- - After this fix, only the 6 valid units can be sold
-- - Attempting to sell 7+ units will raise "Insufficient stock" error
-- - This is CORRECT: we should not sell expired stock
-- ============================================================
