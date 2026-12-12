-- ============================================================
-- Test: FEFO Expired Stock Prevention
-- ============================================================
-- Purpose: Verify fn_allocate_fefo correctly excludes expired batches
-- ============================================================

BEGIN;

-- Setup: Create test results table & self-contained expired/valid FEFO fixture (rolled back at end)
CREATE TEMP TABLE test_results (
  test_name TEXT,
  expected TEXT,
  actual TEXT,
  status TEXT
);

DO $$
DECLARE
  v_user_id INTEGER;
  v_cat_id INTEGER;
  v_brand_id INTEGER;
  v_prod_id INTEGER;
  v_unit VARCHAR(20);
  v_sup_id INTEGER;
  v_ret_id INTEGER;
  v_purch_id INTEGER;
  v_pi_exp INTEGER;
  v_pi_val INTEGER;
BEGIN
  SELECT user_id INTO v_user_id FROM users WHERE is_active = true ORDER BY user_id LIMIT 1;
  IF v_user_id IS NULL THEN
    INSERT INTO users (username, email, password, full_name, role)
    VALUES ('fefo_test_admin', 'fefo_test_admin@wube.local', '$2b$12$xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'FEFO Test Admin', 'admin')
    RETURNING user_id INTO v_user_id;
  END IF;

  SELECT category_id, category_unit INTO v_cat_id, v_unit
  FROM categories WHERE name = 'Water' LIMIT 1;
  IF v_cat_id IS NULL THEN
    INSERT INTO categories (name, category_unit) VALUES ('Water', 'Dozen')
    RETURNING category_id, category_unit INTO v_cat_id, v_unit;
  END IF;

  INSERT INTO brands (name, category_id)
  VALUES ('FEFO Test Brand', v_cat_id)
  ON CONFLICT DO NOTHING;
  SELECT brand_id INTO v_brand_id FROM brands WHERE name = 'FEFO Test Brand' AND category_id = v_cat_id LIMIT 1;
  IF v_brand_id IS NULL THEN
    INSERT INTO brands (name, category_id) VALUES ('FEFO Test Brand', v_cat_id) RETURNING brand_id INTO v_brand_id;
  END IF;

  INSERT INTO products (category_id, brand_id, name, size, container, unit_price, is_active, active)
  VALUES (v_cat_id, v_brand_id, 'FEFO Eden Test Water', '0.5L', 'pet', 220.00, true, true)
  RETURNING product_id INTO v_prod_id;

  INSERT INTO suppliers (name, phone)
  VALUES ('FEFO Test Supplier', '0999887766')
  ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name
  RETURNING supplier_id INTO v_sup_id;

  INSERT INTO retailers (business_name, phone, is_approved)
  VALUES ('FEFO Test Retailer', '0999887755', true)
  ON CONFLICT (phone) DO UPDATE SET is_approved = true
  RETURNING retailer_id INTO v_ret_id;

  INSERT INTO purchases (supplier_id, purchased_by, total_cost)
  VALUES (v_sup_id, v_user_id, 4680.00)
  RETURNING purchase_id INTO v_purch_id;

  INSERT INTO purchase_items (purchase_id, product_id, quantity, purchase_unit, unit_cost, expiry_date)
  VALUES (v_purch_id, v_prod_id, 20, v_unit, 180.00, CURRENT_DATE - INTERVAL '10 days')
  RETURNING item_id INTO v_pi_exp;

  INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, stock_unit, unit_cost, expiry_date)
  VALUES (v_pi_exp, v_prod_id, 20, 20, v_unit, 180.00, CURRENT_DATE - INTERVAL '10 days');

  INSERT INTO purchase_items (purchase_id, product_id, quantity, purchase_unit, unit_cost, expiry_date)
  VALUES (v_purch_id, v_prod_id, 6, v_unit, 180.00, CURRENT_DATE + INTERVAL '90 days')
  RETURNING item_id INTO v_pi_val;

  INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, stock_unit, unit_cost, expiry_date)
  VALUES (v_pi_val, v_prod_id, 6, 6, v_unit, 180.00, CURRENT_DATE + INTERVAL '90 days');

  PERFORM set_config('test.fefo_user_id', v_user_id::TEXT, true);
  PERFORM set_config('test.fefo_ret_id', v_ret_id::TEXT, true);
  PERFORM set_config('test.fefo_prod_id', v_prod_id::TEXT, true);
  PERFORM set_config('test.fefo_unit', v_unit, true);
END $$;

-- ============================================================
-- TEST 1: Verify expired batches exist
-- ============================================================
INSERT INTO test_results (test_name, expected, actual, status)
SELECT 
  'Eden has expired stock',
  'TRUE',
  CASE WHEN COUNT(*) > 0 THEN 'TRUE' ELSE 'FALSE' END,
  CASE WHEN COUNT(*) > 0 THEN 'PASS' ELSE 'FAIL' END
FROM stock_batches
WHERE product_id = current_setting('test.fefo_prod_id')::INTEGER AND expiry_date < CURRENT_DATE AND quantity_on_hand > 0;

-- ============================================================
-- TEST 2: Verify valid stock exists
-- ============================================================
INSERT INTO test_results (test_name, expected, actual, status)
SELECT 
  'Eden has valid stock',
  'TRUE',
  CASE WHEN COUNT(*) > 0 THEN 'TRUE' ELSE 'FALSE' END,
  CASE WHEN COUNT(*) > 0 THEN 'PASS' ELSE 'FAIL' END
FROM stock_batches
WHERE product_id = current_setting('test.fefo_prod_id')::INTEGER AND expiry_date >= CURRENT_DATE AND quantity_on_hand > 0;

-- ============================================================
-- TEST 3: Check total vs valid stock quantities
-- ============================================================
INSERT INTO test_results (test_name, expected, actual, status)
SELECT 
  'Valid stock < Total stock (has expired)',
  'TRUE',
  CASE 
    WHEN SUM(CASE WHEN expiry_date >= CURRENT_DATE THEN quantity_on_hand ELSE 0 END) < 
         SUM(quantity_on_hand) 
    THEN 'TRUE' 
    ELSE 'FALSE' 
  END,
  CASE 
    WHEN SUM(CASE WHEN expiry_date >= CURRENT_DATE THEN quantity_on_hand ELSE 0 END) < 
         SUM(quantity_on_hand) 
    THEN 'PASS' 
    ELSE 'FAIL' 
  END
FROM stock_batches
WHERE product_id = current_setting('test.fefo_prod_id')::INTEGER;

-- ============================================================
-- TEST 4: Simulate sale within valid stock limit
-- ============================================================
-- Eden has 6 valid units - try selling 3
DO $$
DECLARE
  v_valid_qty INTEGER;
  v_prod_id INTEGER := current_setting('test.fefo_prod_id')::INTEGER;
  v_user_id INTEGER := current_setting('test.fefo_user_id')::INTEGER;
  v_ret_id INTEGER := current_setting('test.fefo_ret_id')::INTEGER;
  v_unit VARCHAR(20) := current_setting('test.fefo_unit');
  v_test_sale_id INTEGER;
  v_test_sale_item_id INTEGER;
  v_error TEXT;
  v_allocated INTEGER;
BEGIN
  -- Get valid quantity
  SELECT SUM(quantity_on_hand) INTO v_valid_qty
  FROM stock_batches
  WHERE product_id = v_prod_id AND expiry_date >= CURRENT_DATE;

  -- Run allocation inside a subtransaction that rolls back automatically on custom marker
  -- so immutable sale_allocations/stock_movements rows stay protected and valid stock stays 6 for Test 5.
  BEGIN
    INSERT INTO sales (retailer_id, delivery_type, sold_by, subtotal, total)
    VALUES (v_ret_id, 'pickup', v_user_id, 540.00, 540.00)
    RETURNING sale_id INTO v_test_sale_id;
    
    INSERT INTO sale_items (sale_id, product_id, quantity, sale_unit, unit_price, line_total)
    VALUES (v_test_sale_id, v_prod_id, 3, v_unit, 180.00, 540.00)
    RETURNING item_id INTO v_test_sale_item_id;

    PERFORM fn_allocate_fefo(v_test_sale_item_id, v_prod_id, 3);
    
    SELECT SUM(quantity) INTO v_allocated
    FROM sale_allocations
    WHERE sale_item_id = v_test_sale_item_id;

    RAISE EXCEPTION '__FEFO_TEST4_OK__';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = '__FEFO_TEST4_OK__' THEN
      INSERT INTO test_results (test_name, expected, actual, status)
      VALUES (
        'Allocate 3 units from Eden (6 valid)',
        'SUCCESS (allocated 3)',
        'SUCCESS (allocated ' || COALESCE(v_allocated::TEXT, '0') || ')',
        CASE WHEN v_allocated = 3 THEN 'PASS' ELSE 'FAIL' END
      );
    ELSE
      INSERT INTO test_results (test_name, expected, actual, status)
      VALUES (
        'Allocate 3 units from Eden (6 valid)',
        'SUCCESS',
        'FAIL: ' || SQLERRM,
        'FAIL'
      );
    END IF;
  END;
END $$;

-- ============================================================
-- TEST 5: Simulate sale exceeding valid stock (should fail)
-- ============================================================
-- Eden has 6 valid + 20 expired = 26 total, but only 6 should be allocatable
DO $$
DECLARE
  v_prod_id INTEGER := current_setting('test.fefo_prod_id')::INTEGER;
  v_user_id INTEGER := current_setting('test.fefo_user_id')::INTEGER;
  v_ret_id INTEGER := current_setting('test.fefo_ret_id')::INTEGER;
  v_unit VARCHAR(20) := current_setting('test.fefo_unit');
  v_test_sale_id INTEGER;
  v_test_sale_item_id INTEGER;
  v_error TEXT;
  v_allocated INTEGER;
BEGIN
  -- Try allocating 10 units inside a subtransaction (should FAIL - only 6 valid)
  BEGIN
    INSERT INTO sales (retailer_id, delivery_type, sold_by, subtotal, total)
    VALUES (v_ret_id, 'pickup', v_user_id, 1800.00, 1800.00)
    RETURNING sale_id INTO v_test_sale_id;
    
    INSERT INTO sale_items (sale_id, product_id, quantity, sale_unit, unit_price, line_total)
    VALUES (v_test_sale_id, v_prod_id, 10, v_unit, 180.00, 1800.00)
    RETURNING item_id INTO v_test_sale_item_id;

    PERFORM fn_allocate_fefo(v_test_sale_item_id, v_prod_id, 10);
    
    SELECT COALESCE(SUM(quantity), 0) INTO v_allocated
    FROM sale_allocations
    WHERE sale_item_id = v_test_sale_item_id;
    
    RAISE EXCEPTION '__FEFO_TEST5_UNEXPECTED_OK:%__', v_allocated;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '__FEFO_TEST5_UNEXPECTED_OK:%' THEN
      INSERT INTO test_results (test_name, expected, actual, status)
      VALUES (
        'Allocate 10 units from Eden (only 6 valid)',
        'INSUFFICIENT STOCK ERROR',
        'INCORRECTLY SUCCEEDED (allocated ' || REPLACE(REPLACE(SQLERRM, '__FEFO_TEST5_UNEXPECTED_OK:', ''), '__', '') || ' units)',
        'FAIL'
      );
    ELSIF SQLERRM LIKE '%Insufficient stock%' THEN
      INSERT INTO test_results (test_name, expected, actual, status)
      VALUES (
        'Allocate 10 units from Eden (only 6 valid)',
        'INSUFFICIENT STOCK ERROR',
        'CORRECT ERROR RAISED',
        'PASS'
      );
    ELSE
      INSERT INTO test_results (test_name, expected, actual, status)
      VALUES (
        'Allocate 10 units from Eden (only 6 valid)',
        'INSUFFICIENT STOCK ERROR',
        'UNEXPECTED ERROR: ' || SQLERRM,
        'FAIL'
      );
    END IF;
  END;
END $$;

-- ============================================================
-- TEST 6: Verify expired batches were NOT touched
-- ============================================================
INSERT INTO test_results (test_name, expected, actual, status)
SELECT 
  'Expired batch quantity unchanged',
  original_qty::TEXT,
  current_qty::TEXT,
  CASE WHEN original_qty = current_qty THEN 'PASS' ELSE 'FAIL' END
FROM (
  SELECT 
    20 as original_qty,
    quantity_on_hand as current_qty
  FROM stock_batches
  WHERE product_id = current_setting('test.fefo_prod_id')::INTEGER AND expiry_date < CURRENT_DATE
) t;

-- ============================================================
-- TEST RESULTS SUMMARY
-- ============================================================
SELECT '========================' as line
UNION ALL SELECT 'FEFO EXPIRED STOCK TESTS'
UNION ALL SELECT '========================'
UNION ALL SELECT ''
UNION ALL SELECT test_name || ': ' || status as result FROM test_results
UNION ALL SELECT ''
UNION ALL SELECT '========================'
UNION ALL SELECT 'PASS: ' || COUNT(*) || ' tests' FROM test_results WHERE status = 'PASS'
UNION ALL SELECT 'FAIL: ' || COUNT(*) || ' tests' FROM test_results WHERE status = 'FAIL'
UNION ALL SELECT '========================';

-- Show detailed results
SELECT * FROM test_results ORDER BY test_name;

ROLLBACK;

SELECT '✓ All test changes rolled back - database unchanged' as status;
