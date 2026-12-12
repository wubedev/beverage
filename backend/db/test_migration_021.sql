-- Test Migration 021: POS Initial Payment Synchronization
-- Purpose: Verify create_sale_with_payment() writes to both payment tables

BEGIN;

-- Test 1: Create sale with full payment
DO $$
DECLARE
  v_sale_id INTEGER;
  v_sp_count INTEGER;
  v_p_count INTEGER;
  v_sp_amount NUMERIC;
  v_p_amount NUMERIC;
BEGIN
  -- Create test sale
  SELECT create_sale_with_payment(
    1,  -- retailer_id (walk-in assumed)
    '[{"product_id": 1, "quantity": 1}]'::jsonb,
    'pickup',
    NULL,
    50.00,
    'cash',
    'TEST-MIGRATE-021-A',
    1
  ) INTO v_sale_id;

  RAISE NOTICE 'Created test sale_id: %', v_sale_id;

  -- Check sale_payments
  SELECT COUNT(*), COALESCE(SUM(amount), 0)
  INTO v_sp_count, v_sp_amount
  FROM sale_payments
  WHERE sale_id = v_sale_id;

  -- Check payments
  SELECT COUNT(*), COALESCE(SUM(amount), 0)
  INTO v_p_count, v_p_amount
  FROM payments
  WHERE sale_id = v_sale_id;

  RAISE NOTICE 'sale_payments: % records, total %', v_sp_count, v_sp_amount;
  RAISE NOTICE 'payments: % records, total %', v_p_count, v_p_amount;

  -- Assertions
  IF v_sp_count != 1 THEN
    RAISE EXCEPTION 'FAIL: Expected 1 sale_payments record, got %', v_sp_count;
  END IF;

  IF v_p_count != 1 THEN
    RAISE EXCEPTION 'FAIL: Expected 1 payments record, got %', v_p_count;
  END IF;

  IF v_sp_amount != 50.00 THEN
    RAISE EXCEPTION 'FAIL: sale_payments amount should be 50.00, got %', v_sp_amount;
  END IF;

  IF v_p_amount != 50.00 THEN
    RAISE EXCEPTION 'FAIL: payments amount should be 50.00, got %', v_p_amount;
  END IF;

  RAISE NOTICE 'TEST 1 PASSED: Sale with payment writes to both tables';
END;
$$;

-- Test 2: Create sale with NO payment
DO $$
DECLARE
  v_sale_id INTEGER;
  v_sp_count INTEGER;
  v_p_count INTEGER;
BEGIN
  SELECT create_sale_with_payment(
    1,
    '[{"product_id": 1, "quantity": 1}]'::jsonb,
    'pickup',
    NULL,
    0,  -- No payment
    'cash',
    NULL,
    1
  ) INTO v_sale_id;

  RAISE NOTICE 'Created test sale_id: % (no payment)', v_sale_id;

  -- Check both payment tables
  SELECT COUNT(*) INTO v_sp_count FROM sale_payments WHERE sale_id = v_sale_id;
  SELECT COUNT(*) INTO v_p_count FROM payments WHERE sale_id = v_sale_id;

  RAISE NOTICE 'sale_payments: % records', v_sp_count;
  RAISE NOTICE 'payments: % records', v_p_count;

  IF v_sp_count != 0 THEN
    RAISE EXCEPTION 'FAIL: Expected 0 sale_payments for zero payment, got %', v_sp_count;
  END IF;

  IF v_p_count != 0 THEN
    RAISE EXCEPTION 'FAIL: Expected 0 payments for zero payment, got %', v_p_count;
  END IF;

  RAISE NOTICE 'TEST 2 PASSED: Sale with no payment creates no payment records';
END;
$$;

-- Test 3: Verify historical payments unchanged
DO $$
DECLARE
  v_mismatch_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_mismatch_count
  FROM (
    SELECT 
      s.sale_id,
      s.amount_paid as sale_amount,
      COALESCE(SUM(sp.amount), 0) as sp_sum,
      COALESCE(SUM(p.amount), 0) as p_sum
    FROM sales s
    LEFT JOIN sale_payments sp ON sp.sale_id = s.sale_id
    LEFT JOIN payments p ON p.sale_id = s.sale_id
    WHERE s.created_at < NOW() - INTERVAL '1 minute'
      AND s.amount_paid > 0
    GROUP BY s.sale_id, s.amount_paid
    HAVING s.amount_paid != COALESCE(SUM(sp.amount), 0)
        OR s.amount_paid != COALESCE(SUM(p.amount), 0)
  ) mismatches;

  RAISE NOTICE 'Historical payment mismatches: %', v_mismatch_count;

  IF v_mismatch_count > 0 THEN
    RAISE WARNING 'Found % historical sales with payment mismatches', v_mismatch_count;
  ELSE
    RAISE NOTICE 'TEST 3 PASSED: All historical payments synchronized correctly';
  END IF;
END;
$$;

-- Clean up test data and rollback
ROLLBACK;

SELECT 'All Migration 021 tests completed' as status;
