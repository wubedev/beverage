-- Database rule tests for Wube Beverage
-- 68 checks covering all constraints, triggers, and functions from spec section 6
-- Run on wube_db: psql -U wube_user -h localhost -d wube_db -f test_rules.sql

-- ═══════════════════════════════════════════════════════════════════
-- RESULTS TRACKING
-- ═══════════════════════════════════════════════════════════════════

DROP TABLE IF EXISTS _test_results;
CREATE TABLE _test_results (
  tid SERIAL PRIMARY KEY,
  tname TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  detail TEXT
);

CREATE OR REPLACE FUNCTION _p(p_name TEXT) RETURNS VOID AS $$
BEGIN
  INSERT INTO _test_results (tname, ok, detail) VALUES (p_name, true, 'OK');
  RAISE NOTICE 'PASS: %', p_name;
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION _f(p_name TEXT, p_detail TEXT) RETURNS VOID AS $$
BEGIN
  INSERT INTO _test_results (tname, ok, detail) VALUES (p_name, false, p_detail);
  RAISE NOTICE 'FAIL: % — %', p_name, p_detail;
END; $$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- SETUP: ensure test admin exists, insert base test data
-- ═══════════════════════════════════════════════════════════════════

DO $$
DECLARE
  aid INTEGER;
  rid INTEGER;
BEGIN
  -- Ensure test admin
  SELECT user_id INTO aid FROM users WHERE email = 'test_admin@wube.com';
  IF aid IS NULL THEN
    INSERT INTO users (username, email, password, full_name, role)
    VALUES ('test_admin', 'test_admin@wube.com', '$2b$12$xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'Test Admin', 'admin')
    RETURNING user_id INTO aid;
  END IF;

  PERFORM set_config('app.current_user_id', aid::TEXT, false);

  -- Categories
  INSERT INTO categories (name) VALUES ('TestWater'), ('TestJuice'), ('TestSoft')
    ON CONFLICT (name) DO NOTHING;

  -- Brands
  INSERT INTO brands (name) VALUES ('TestEden'), ('TestAmbo')
    ON CONFLICT (name) DO NOTHING;

  -- Products
  INSERT INTO products (category_id, brand_id, name, size, container, unit_price, reorder_level)
  VALUES (
    (SELECT category_id FROM categories WHERE name='TestWater'),
    (SELECT brand_id FROM brands WHERE name='TestEden'),
    'TW 0.5L', '0.5L', 'pet', 220.00, 5
  ) ON CONFLICT DO NOTHING;

  INSERT INTO products (category_id, brand_id, name, size, container, unit_price, reorder_level)
  VALUES (
    (SELECT category_id FROM categories WHERE name='TestSoft'),
    (SELECT brand_id FROM brands WHERE name='TestAmbo'),
    'TA Soda 0.3L', '0.3L', 'glass', 180.00, 5
  ) ON CONFLICT DO NOTHING;

  -- Supplier
  INSERT INTO suppliers (name, phone) VALUES ('TestSupplier', '+251900099901')
    ON CONFLICT (name) DO NOTHING;

  -- Retailer user + retailer record
  INSERT INTO users (username, email, password, full_name, role, phone)
  VALUES ('test_retailer', 'test_retailer@wube.com', '$2b$12$xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'Test Retailer', 'retailer', '+251900099902')
  ON CONFLICT (email) DO NOTHING;

  SELECT user_id INTO rid FROM users WHERE email = 'test_retailer@wube.com';

  INSERT INTO retailers (user_id, business_name, phone, is_approved, credit_limit, zone)
  VALUES (rid, 'TestShop', '+251900099902', true, 5000.00, 'ZoneT')
  ON CONFLICT (phone) DO NOTHING;

  -- Walk-in
  INSERT INTO retailers (business_name, phone, is_approved)
  VALUES ('WalkInTest', '+251900000099', true)
  ON CONFLICT (phone) DO NOTHING;

  -- Delivery rate
  INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate)
  VALUES ((SELECT category_id FROM categories WHERE name='TestWater'), 'ZoneT', 50.00, 10.00)
  ON CONFLICT (category_id, zone) DO NOTHING;

  RAISE NOTICE 'Setup complete — admin_id=%', aid;
END $$;

-- ═══════════════════════════════════════════════════════════════════
-- HELPER: get IDs
-- ═══════════════════════════════════════════════════════════════════

-- We'll use these in every test block
-- aid  = test admin user_id
-- pid  = test product id (TW 0.5L)
-- sid  = test supplier id
-- rtid = test retailer id

-- ═══════════════════════════════════════════════════════════════════
-- T01: Stock cannot go negative
-- ═══════════════════════════════════════════════════════════════════
DO $$
DECLARE
  aid INTEGER; pid INTEGER; sid INTEGER; rtid INTEGER;
  purch_id INTEGER; pi_id INTEGER; bid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';

  -- Create purchase + batch
  INSERT INTO purchases (supplier_id, purchased_by, total_cost) VALUES (sid, aid, 900.00)
    RETURNING purchase_id INTO purch_id;
  INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
    VALUES (purch_id, pid, 5, 180.00, '2027-06-01') RETURNING item_id INTO pi_id;
  INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date)
    VALUES (pi_id, pid, 5, 5, 180.00, '2027-06-01') RETURNING batch_id INTO bid;
  INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type)
    VALUES (bid, pid, 'purchase', 5, purch_id, 'purchase');

  -- Store batch_id for later tests
  PERFORM set_config('test.batch1', bid::TEXT, false);
  PERFORM set_config('test.purchase1', purch_id::TEXT, false);

  BEGIN
    UPDATE stock_batches SET quantity_on_hand = -1 WHERE batch_id = bid;
    PERFORM _f('T01: Stock cannot go negative', 'UPDATE succeeded');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T01: Stock cannot go negative');
  END;
END $$;

-- T02: Stock cannot exceed received
DO $$
DECLARE bid INTEGER;
BEGIN
  bid := current_setting('test.batch1')::INTEGER;
  BEGIN
    UPDATE stock_batches SET quantity_on_hand = 99 WHERE batch_id = bid;
    PERFORM _f('T02: Stock cannot exceed received', 'UPDATE succeeded');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T02: Stock cannot exceed received');
  END;
END $$;

-- T03: Expiry date required on purchase items
DO $$
DECLARE purch_id INTEGER; pid INTEGER;
BEGIN
  purch_id := current_setting('test.purchase1')::INTEGER;
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  BEGIN
    INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
      VALUES (purch_id, pid, 1, 180.00, NULL);
    PERFORM _f('T03: Expiry required on purchase items', 'INSERT succeeded with NULL');
  EXCEPTION WHEN not_null_violation THEN
    PERFORM _p('T03: Expiry required on purchase items');
  END;
END $$;

-- T04: Purchase items cannot be edited
DO $$
DECLARE pi_id INTEGER;
BEGIN
  SELECT item_id INTO pi_id FROM purchase_items LIMIT 1;
  BEGIN
    UPDATE purchase_items SET quantity = 99 WHERE item_id = pi_id;
    PERFORM _f('T04: Purchase items immutable', 'UPDATE succeeded');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T04: Purchase items immutable');
  END;
END $$;

-- T05: Purchase quantity must be > 0
DO $$
DECLARE purch_id INTEGER; pid INTEGER;
BEGIN
  purch_id := current_setting('test.purchase1')::INTEGER;
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  BEGIN
    INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
      VALUES (purch_id, pid, 0, 180.00, '2027-06-01');
    PERFORM _f('T05: Quantity must be > 0', 'INSERT succeeded');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T05: Quantity must be > 0');
  END;
END $$;

-- T06: complete_sale works (sale price copied from product)
DO $$
DECLARE
  aid INTEGER; pid INTEGER; rtid INTEGER;
  s_id INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';

  INSERT INTO sales (retailer_id, sold_by, subtotal, total, delivery_type)
    VALUES (rtid, aid, 660.00, 660.00, 'pickup') RETURNING sale_id INTO s_id;
  INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
    VALUES (s_id, pid, 3, 220.00, 660.00);

  PERFORM complete_sale(s_id);
  PERFORM set_config('test.sale1', s_id::TEXT, false);

  IF (SELECT status FROM sales WHERE sale_id = s_id) = 'completed' THEN
    PERFORM _p('T06: complete_sale works');
  ELSE
    PERFORM _f('T06: complete_sale works', 'Status not completed');
  END IF;
END $$;

-- T07: FEFO — earlier expiry batch used first
DO $$
DECLARE
  aid INTEGER; pid INTEGER; sid INTEGER; rtid INTEGER;
  purch_id2 INTEGER; pi_id2 INTEGER; bid2 INTEGER;
  s_id2 INTEGER; alloc_batch INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';

  -- Add batch with EARLIER expiry
  INSERT INTO purchases (supplier_id, purchased_by, total_cost)
    VALUES (sid, aid, 360.00) RETURNING purchase_id INTO purch_id2;
  INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
    VALUES (purch_id2, pid, 2, 180.00, '2027-03-01') RETURNING item_id INTO pi_id2;
  INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date)
    VALUES (pi_id2, pid, 2, 2, 180.00, '2027-03-01') RETURNING batch_id INTO bid2;
  INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type)
    VALUES (bid2, pid, 'purchase', 2, purch_id2, 'purchase');

  PERFORM set_config('test.batch2', bid2::TEXT, false);

  -- Sell 1 crate — should come from bid2 (expires 2027-03-01, earlier than 2027-06-01)
  INSERT INTO sales (retailer_id, sold_by, subtotal, total, delivery_type)
    VALUES (rtid, aid, 220.00, 220.00, 'pickup') RETURNING sale_id INTO s_id2;
  INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
    VALUES (s_id2, pid, 1, 220.00, 220.00);
  PERFORM complete_sale(s_id2);
  PERFORM set_config('test.sale2', s_id2::TEXT, false);

  SELECT sa.batch_id INTO alloc_batch
  FROM sale_allocations sa
  JOIN sale_items si ON si.item_id = sa.sale_item_id
  WHERE si.sale_id = s_id2 LIMIT 1;

  IF alloc_batch = bid2 THEN
    PERFORM _p('T07: FEFO — earlier expiry batch used first');
  ELSE
    PERFORM _f('T07: FEFO allocation', 'Expected batch ' || bid2 || ', got ' || COALESCE(alloc_batch::TEXT,'NULL'));
  END IF;
END $$;

-- T08: Short stock fails checkout
DO $$
DECLARE
  aid INTEGER; pid INTEGER; rtid INTEGER; s_id3 INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';

  INSERT INTO sales (retailer_id, sold_by, subtotal, total, delivery_type)
    VALUES (rtid, aid, 22000.00, 22000.00, 'pickup') RETURNING sale_id INTO s_id3;
  INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
    VALUES (s_id3, pid, 100, 220.00, 22000.00);

  BEGIN
    PERFORM complete_sale(s_id3);
    PERFORM _f('T08: Short stock fails checkout', 'complete_sale succeeded');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T08: Short stock fails checkout');
  END;
  -- cleanup
  DELETE FROM sale_items WHERE sale_id = s_id3;
  DELETE FROM sales WHERE sale_id = s_id3;
END $$;

-- T09: void_sale works
DO $$
DECLARE aid INTEGER; s_id INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  s_id := current_setting('test.sale1')::INTEGER;
  PERFORM void_sale(s_id, 'Test void', aid);
  IF (SELECT status FROM sales WHERE sale_id = s_id) = 'voided' THEN
    PERFORM _p('T09: void_sale sets status voided');
  ELSE
    PERFORM _f('T09: void_sale', 'Status not voided');
  END IF;
END $$;

-- T10: Voided sale restores stock
DO $$
DECLARE
  bid1 INTEGER; stock_now INTEGER;
BEGIN
  bid1 := current_setting('test.batch1')::INTEGER;
  SELECT quantity_on_hand INTO stock_now FROM stock_batches WHERE batch_id = bid1;
  -- batch1 had 5, sold 3 (now voided → restored to 5), sold 0 from batch1 in sale2
  -- Actually sale1 used FEFO: batch1 expiry 2027-06-01, but no earlier batch existed at that time → batch1 was used
  -- void restored those 3, so batch1 should have 5 again
  IF stock_now = 5 THEN
    PERFORM _p('T10: Void sale restores stock');
  ELSE
    PERFORM _f('T10: Void sale restores stock', 'batch1 on_hand=' || stock_now || ' expected 5');
  END IF;
END $$;

-- T11: Bank payment requires reference
DO $$
DECLARE s_id INTEGER; rtid INTEGER;
BEGIN
  s_id := current_setting('test.sale2')::INTEGER;
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  BEGIN
    INSERT INTO payments (sale_id, retailer_id, amount, method) VALUES (s_id, rtid, 100.00, 'bank');
    PERFORM _f('T11: Bank payment requires reference', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T11: Bank payment requires reference');
  END;
END $$;

-- T12: Mobile payment requires reference
DO $$
DECLARE s_id INTEGER; rtid INTEGER;
BEGIN
  s_id := current_setting('test.sale2')::INTEGER;
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  BEGIN
    INSERT INTO payments (sale_id, retailer_id, amount, method) VALUES (s_id, rtid, 100.00, 'mobile');
    PERFORM _f('T12: Mobile payment requires reference', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T12: Mobile payment requires reference');
  END;
END $$;

-- T13: Cash payment works without reference
DO $$
DECLARE aid INTEGER; s_id INTEGER; rtid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  s_id := current_setting('test.sale2')::INTEGER;
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  INSERT INTO payments (sale_id, retailer_id, amount, method, received_by) VALUES (s_id, rtid, 50.00, 'cash', aid);
  PERFORM _p('T13: Cash payment without reference');
EXCEPTION WHEN OTHERS THEN
  PERFORM _f('T13: Cash payment without reference', SQLERRM);
END $$;

-- T14: Duplicate payment reference refused
DO $$
DECLARE aid INTEGER; s_id INTEGER; rtid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  s_id := current_setting('test.sale2')::INTEGER;
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
    VALUES (s_id, rtid, 50.00, 'bank', 'TREF-UNIQUE-001', aid);
  BEGIN
    INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
      VALUES (s_id, rtid, 50.00, 'bank', 'TREF-UNIQUE-001', aid);
    PERFORM _f('T14: Duplicate payment reference refused', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T14: Duplicate payment reference refused');
  END;
END $$;

-- T15: Payment amount must be > 0
DO $$
DECLARE aid INTEGER; s_id INTEGER; rtid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  s_id := current_setting('test.sale2')::INTEGER;
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  BEGIN
    INSERT INTO payments (sale_id, retailer_id, amount, method, received_by) VALUES (s_id, rtid, 0, 'cash', aid);
    PERFORM _f('T15: Payment amount > 0', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T15: Payment amount must be > 0');
  END;
END $$;

-- T16: Supplier bank payment requires reference
DO $$
DECLARE aid INTEGER; sid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';
  BEGIN
    INSERT INTO supplier_payments (supplier_id, amount, method, paid_by) VALUES (sid, 100.00, 'bank', aid);
    PERFORM _f('T16: Supplier bank needs reference', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T16: Supplier bank payment requires reference');
  END;
END $$;

-- T17: Supplier cash payment works
DO $$
DECLARE aid INTEGER; sid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';
  INSERT INTO supplier_payments (supplier_id, amount, method, paid_by) VALUES (sid, 100.00, 'cash', aid);
  PERFORM _p('T17: Supplier cash payment works');
EXCEPTION WHEN OTHERS THEN
  PERFORM _f('T17: Supplier cash payment works', SQLERRM);
END $$;

-- T18: Supplier payment amount must be > 0
DO $$
DECLARE aid INTEGER; sid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';
  BEGIN
    INSERT INTO supplier_payments (supplier_id, amount, method, paid_by) VALUES (sid, -50.00, 'cash', aid);
    PERFORM _f('T18: Supplier payment > 0', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T18: Supplier payment must be > 0');
  END;
END $$;

-- T19: Supplier mobile payment requires reference
DO $$
DECLARE aid INTEGER; sid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';
  BEGIN
    INSERT INTO supplier_payments (supplier_id, amount, method, paid_by) VALUES (sid, 100.00, 'mobile', aid);
    PERFORM _f('T19: Supplier mobile needs reference', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T19: Supplier mobile payment requires reference');
  END;
END $$;

-- T20: Supplier payment with reference succeeds
DO $$
DECLARE aid INTEGER; sid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT supplier_id INTO sid FROM suppliers WHERE name='TestSupplier';
  INSERT INTO supplier_payments (supplier_id, amount, method, reference, paid_by)
    VALUES (sid, 100.00, 'bank', 'TSREF-001', aid);
  PERFORM _p('T20: Supplier payment with reference succeeds');
EXCEPTION WHEN OTHERS THEN
  PERFORM _f('T20: Supplier payment with reference', SQLERRM);
END $$;

-- T21: audit_log cannot be updated
DO $$
DECLARE first_id BIGINT;
BEGIN
  INSERT INTO audit_log (action, entity, entity_id) VALUES ('TEST_IMMUT', 'test', 0);
  SELECT id INTO first_id FROM audit_log WHERE action='TEST_IMMUT' LIMIT 1;
  BEGIN
    UPDATE audit_log SET action = 'HACKED' WHERE id = first_id;
    PERFORM _f('T21: audit_log no update', 'UPDATE ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T21: audit_log cannot be updated');
  END;
END $$;

-- T22: audit_log cannot be deleted
DO $$
DECLARE first_id BIGINT;
BEGIN
  SELECT id INTO first_id FROM audit_log LIMIT 1;
  BEGIN
    DELETE FROM audit_log WHERE id = first_id;
    PERFORM _f('T22: audit_log no delete', 'DELETE ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T22: audit_log cannot be deleted');
  END;
END $$;

-- T23: stock_movements cannot be updated
DO $$
DECLARE first_id BIGINT;
BEGIN
  SELECT movement_id INTO first_id FROM stock_movements LIMIT 1;
  BEGIN
    UPDATE stock_movements SET quantity = 999 WHERE movement_id = first_id;
    PERFORM _f('T23: stock_movements no update', 'UPDATE ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T23: stock_movements cannot be updated');
  END;
END $$;

-- T24: stock_movements cannot be deleted
DO $$
DECLARE first_id BIGINT;
BEGIN
  SELECT movement_id INTO first_id FROM stock_movements LIMIT 1;
  BEGIN
    DELETE FROM stock_movements WHERE movement_id = first_id;
    PERFORM _f('T24: stock_movements no delete', 'DELETE ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T24: stock_movements cannot be deleted');
  END;
END $$;

-- T25: sale_allocations cannot be updated
DO $$
DECLARE first_id BIGINT;
BEGIN
  SELECT allocation_id INTO first_id FROM sale_allocations LIMIT 1;
  IF first_id IS NOT NULL THEN
    BEGIN
      UPDATE sale_allocations SET quantity = 999 WHERE allocation_id = first_id;
      PERFORM _f('T25: sale_allocations no update', 'UPDATE ok');
    EXCEPTION WHEN raise_exception THEN
      PERFORM _p('T25: sale_allocations cannot be updated');
    END;
  ELSE
    PERFORM _p('T25: sale_allocations cannot be updated (no rows to test, skip ok)');
  END IF;
END $$;

-- T26: sale_allocations cannot be deleted
DO $$
DECLARE first_id BIGINT;
BEGIN
  SELECT allocation_id INTO first_id FROM sale_allocations LIMIT 1;
  IF first_id IS NOT NULL THEN
    BEGIN
      DELETE FROM sale_allocations WHERE allocation_id = first_id;
      PERFORM _f('T26: sale_allocations no delete', 'DELETE ok');
    EXCEPTION WHEN raise_exception THEN
      PERFORM _p('T26: sale_allocations cannot be deleted');
    END;
  ELSE
    PERFORM _p('T26: sale_allocations cannot be deleted (no rows, skip ok)');
  END IF;
END $$;

-- T27: monthly_snapshots cannot be updated — need to insert one first via close_month
DO $$
DECLARE aid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  -- Close a test month
  BEGIN
    PERFORM close_month('2025-01-01'::DATE, aid);
  EXCEPTION WHEN raise_exception THEN
    NULL; -- already closed, fine
  END;
  BEGIN
    UPDATE monthly_snapshots SET revenue = 999 WHERE month = '2025-01-01';
    PERFORM _f('T27: monthly_snapshots no update', 'UPDATE ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T27: monthly_snapshots cannot be updated');
  END;
END $$;

-- T28: monthly_snapshots cannot be deleted
DO $$
BEGIN
  BEGIN
    DELETE FROM monthly_snapshots WHERE month = '2025-01-01';
    PERFORM _f('T28: monthly_snapshots no delete', 'DELETE ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T28: monthly_snapshots cannot be deleted');
  END;
END $$;

-- T29: Invalid role rejected
DO $$
BEGIN
  BEGIN
    INSERT INTO users (username, email, password, full_name, role)
      VALUES ('badrole', 'badrole@test.com', 'hash', 'Bad', 'superuser');
    PERFORM _f('T29: Invalid role rejected', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T29: Invalid role rejected');
  END;
END $$;

-- T30: Last admin cannot be demoted
DO $$
DECLARE aid INTEGER; admin_cnt INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT COUNT(*) INTO admin_cnt FROM users WHERE role='admin' AND is_active=true;
  -- If there are other admins, this test needs adjustment; create a temp scenario
  IF admin_cnt = 1 THEN
    BEGIN
      UPDATE users SET role='staff' WHERE user_id = aid;
      PERFORM _f('T30: Last admin cannot be demoted', 'UPDATE ok');
    EXCEPTION WHEN raise_exception THEN
      PERFORM _p('T30: Last admin cannot be demoted');
    END;
  ELSE
    -- More than one admin; demote all others first
    UPDATE users SET role='staff' WHERE role='admin' AND is_active=true AND user_id != aid;
    BEGIN
      UPDATE users SET role='staff' WHERE user_id = aid;
      PERFORM _f('T30: Last admin cannot be demoted', 'UPDATE ok');
    EXCEPTION WHEN raise_exception THEN
      PERFORM _p('T30: Last admin cannot be demoted');
    END;
    -- Restore other admins
    UPDATE users SET role='admin' WHERE email='admin@wube.com';
  END IF;
END $$;

-- T31: Damage report does NOT change stock before approval
DO $$
DECLARE
  aid INTEGER; pid INTEGER; bid1 INTEGER;
  stock_before INTEGER; stock_after INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  bid1 := current_setting('test.batch1')::INTEGER;
  SELECT quantity_on_hand INTO stock_before FROM stock_batches WHERE batch_id = bid1;

  INSERT INTO damage_reports (batch_id, product_id, quantity, reason, reported_by)
    VALUES (bid1, pid, 1, 'Broken crate', aid);

  SELECT quantity_on_hand INTO stock_after FROM stock_batches WHERE batch_id = bid1;
  IF stock_before = stock_after THEN
    PERFORM _p('T31: Damage does not change stock before approval');
  ELSE
    PERFORM _f('T31: Damage no stock change before approval', 'changed from ' || stock_before || ' to ' || stock_after);
  END IF;
  -- store damage_id
  PERFORM set_config('test.damage1', (SELECT MAX(damage_id)::TEXT FROM damage_reports), false);
END $$;

-- T32: Approving damage deducts stock
DO $$
DECLARE
  aid INTEGER; bid1 INTEGER; dmg_id INTEGER;
  stock_before INTEGER; stock_after INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  bid1 := current_setting('test.batch1')::INTEGER;
  dmg_id := current_setting('test.damage1')::INTEGER;
  SELECT quantity_on_hand INTO stock_before FROM stock_batches WHERE batch_id = bid1;
  PERFORM approve_damage(dmg_id, aid);
  SELECT quantity_on_hand INTO stock_after FROM stock_batches WHERE batch_id = bid1;
  IF stock_before - stock_after = 1 THEN
    PERFORM _p('T32: Approved damage deducts stock');
  ELSE
    PERFORM _f('T32: Approved damage deducts stock', 'before=' || stock_before || ' after=' || stock_after);
  END IF;
END $$;

-- T33: Cannot re-approve damage
DO $$
DECLARE aid INTEGER; dmg_id INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  dmg_id := current_setting('test.damage1')::INTEGER;
  BEGIN
    PERFORM approve_damage(dmg_id, aid);
    PERFORM _f('T33: Cannot re-approve damage', 'succeeded');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T33: Cannot re-approve damage');
  END;
END $$;

-- T34: Void purchase fails if stock partially used
DO $$
DECLARE aid INTEGER; purch_id INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  purch_id := current_setting('test.purchase1')::INTEGER;
  BEGIN
    PERFORM void_purchase(purch_id, 'Test void', aid);
    PERFORM _f('T34: Void purchase fails if stock used', 'succeeded');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T34: Void purchase fails if stock used');
  END;
END $$;

-- T35: Product unique constraint (brand+name+size+container)
DO $$
BEGIN
  BEGIN
    INSERT INTO products (category_id, brand_id, name, size, container, unit_price)
      VALUES (
        (SELECT category_id FROM categories WHERE name='TestWater'),
        (SELECT brand_id FROM brands WHERE name='TestEden'),
        'TW 0.5L', '0.5L', 'pet', 220.00
      );
    PERFORM _f('T35: Product unique constraint', 'INSERT ok');
  EXCEPTION WHEN unique_violation THEN
    PERFORM _p('T35: Product unique constraint (brand+name+size+container)');
  END;
END $$;

-- T36: Review only for product in that order
DO $$
DECLARE s_id INTEGER; pid2 INTEGER; rtid INTEGER;
BEGIN
  s_id := current_setting('test.sale2')::INTEGER;
  SELECT product_id INTO pid2 FROM products WHERE name='TA Soda 0.3L';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  BEGIN
    INSERT INTO reviews (sale_id, product_id, retailer_id, rating) VALUES (s_id, pid2, rtid, 5);
    PERFORM _f('T36: Review only for product in order', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T36: Review only for product in order');
  END;
END $$;

-- T37: Review only after delivery/completion
DO $$
DECLARE
  aid INTEGER; pid INTEGER; rtid INTEGER; new_sid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';

  INSERT INTO sales (retailer_id, sold_by, subtotal, total, delivery_type, status)
    VALUES (rtid, aid, 220.00, 220.00, 'owner_delivery', 'pending') RETURNING sale_id INTO new_sid;
  INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
    VALUES (new_sid, pid, 1, 220.00, 220.00);

  BEGIN
    INSERT INTO reviews (sale_id, product_id, retailer_id, rating) VALUES (new_sid, pid, rtid, 5);
    PERFORM _f('T37: Review only after delivery', 'INSERT ok');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T37: Review only after delivery');
  END;
  DELETE FROM sale_items WHERE sale_id = new_sid;
  DELETE FROM sales WHERE sale_id = new_sid;
END $$;

-- T38: Unapproved retailer can exist
DO $$
BEGIN
  INSERT INTO users (username, email, password, full_name, role)
    VALUES ('unapproved_t', 'unapproved_t@test.com', 'hash', 'Unapproved', 'retailer')
    ON CONFLICT (email) DO NOTHING;
  INSERT INTO retailers (user_id, business_name, phone, is_approved)
    VALUES ((SELECT user_id FROM users WHERE email='unapproved_t@test.com'), 'UnapprovedShop', '+251900099911', false)
    ON CONFLICT (phone) DO NOTHING;
  PERFORM _p('T38: Unapproved retailer record created');
EXCEPTION WHEN OTHERS THEN
  PERFORM _f('T38: Unapproved retailer', SQLERRM);
END $$;

-- T39: Delivery fee must be >= 0
DO $$
DECLARE aid INTEGER; rtid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  BEGIN
    INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, delivery_type)
      VALUES (rtid, aid, 220.00, -50.00, 170.00, 'owner_delivery');
    PERFORM _f('T39: Delivery fee >= 0', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T39: Delivery fee must be >= 0');
  END;
END $$;

-- T40: Delivery rate unique per category+zone
DO $$
BEGIN
  BEGIN
    INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate)
      VALUES ((SELECT category_id FROM categories WHERE name='TestWater'), 'ZoneT', 60.00, 15.00);
    PERFORM _f('T40: Delivery rate unique per category+zone', 'INSERT ok');
  EXCEPTION WHEN unique_violation THEN
    PERFORM _p('T40: Delivery rate unique per category+zone');
  END;
END $$;

-- T41: Chapa tx_ref must be unique
DO $$
DECLARE s_id INTEGER;
BEGIN
  s_id := current_setting('test.sale2')::INTEGER;
  INSERT INTO chapa_transactions (sale_id, tx_ref, amount) VALUES (s_id, 'TTX-UNIQUE-001', 220.00);
  BEGIN
    INSERT INTO chapa_transactions (sale_id, tx_ref, amount) VALUES (s_id, 'TTX-UNIQUE-001', 220.00);
    PERFORM _f('T41: Chapa tx_ref unique', 'INSERT ok');
  EXCEPTION WHEN unique_violation THEN
    PERFORM _p('T41: Chapa tx_ref must be unique');
  END;
END $$;

-- T42: Stock reservation works
DO $$
DECLARE pid INTEGER; rtid INTEGER; res_id INTEGER;
BEGIN
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  SELECT reserve_stock(pid, 1, rtid) INTO res_id;
  IF res_id IS NOT NULL THEN
    PERFORM _p('T42: Stock reservation created');
  ELSE
    PERFORM _f('T42: Stock reservation', 'returned NULL');
  END IF;
END $$;

-- T43: Reservation fails if insufficient stock
DO $$
DECLARE pid INTEGER; rtid INTEGER;
BEGIN
  SELECT product_id INTO pid FROM products WHERE name='TW 0.5L';
  SELECT retailer_id INTO rtid FROM retailers WHERE business_name='TestShop';
  BEGIN
    PERFORM reserve_stock(pid, 9999, rtid);
    PERFORM _f('T43: Reservation fails insufficient stock', 'succeeded');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T43: Reservation fails on insufficient stock');
  END;
END $$;

-- T44: Expense amount must be > 0
DO $$
DECLARE aid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  BEGIN
    INSERT INTO expenses (description, amount, category, recorded_by)
      VALUES ('Test', -100, 'utilities', aid);
    PERFORM _f('T44: Expense amount > 0', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T44: Expense amount must be > 0');
  END;
END $$;

-- T45: Withdrawal amount must be > 0
DO $$
DECLARE aid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  BEGIN
    INSERT INTO owner_withdrawals (amount, withdrawn_by) VALUES (0, aid);
    PERFORM _f('T45: Withdrawal amount > 0', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T45: Withdrawal amount must be > 0');
  END;
END $$;

-- T46-T50: Views return data
DO $$ DECLARE cnt INTEGER; BEGIN SELECT COUNT(*) INTO cnt FROM v_stock_by_batch; IF cnt > 0 THEN PERFORM _p('T46: v_stock_by_batch has data'); ELSE PERFORM _f('T46: v_stock_by_batch', 'empty'); END IF; END $$;
DO $$ DECLARE cnt INTEGER; BEGIN SELECT COUNT(*) INTO cnt FROM v_stock_by_product; IF cnt > 0 THEN PERFORM _p('T47: v_stock_by_product has data'); ELSE PERFORM _f('T47: v_stock_by_product', 'empty'); END IF; END $$;
DO $$ DECLARE cnt INTEGER; BEGIN SELECT COUNT(*) INTO cnt FROM v_stock_consistency; IF cnt = 0 THEN PERFORM _p('T48: v_stock_consistency is empty (good)'); ELSE PERFORM _f('T48: v_stock_consistency', cnt || ' issues'); END IF; END $$;
DO $$ DECLARE cnt INTEGER; BEGIN SELECT COUNT(*) INTO cnt FROM v_pos_catalog; IF cnt > 0 THEN PERFORM _p('T49: v_pos_catalog has data'); ELSE PERFORM _f('T49: v_pos_catalog', 'empty'); END IF; END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_sale_balance); PERFORM _p('T50: v_sale_balance runs'); END $$;

-- T51-T55
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_retailer_debt); PERFORM _p('T51: v_retailer_debt runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_purchase_balance); PERFORM _p('T52: v_purchase_balance runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_supplier_debt); PERFORM _p('T53: v_supplier_debt runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_expiring_batches); PERFORM _p('T54: v_expiring_batches runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_low_stock); PERFORM _p('T55: v_low_stock runs'); END $$;

-- T56-T60
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_sale_price_drift); PERFORM _p('T56: v_sale_price_drift runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_sale_profit); PERFORM _p('T57: v_sale_profit runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_product_profit); PERFORM _p('T58: v_product_profit runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_monthly_pnl); PERFORM _p('T59: v_monthly_pnl runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_cash_flow); PERFORM _p('T60: v_cash_flow runs'); END $$;

-- T61-T65
DO $$ BEGIN PERFORM (SELECT inventory_value FROM v_balance_snapshot); PERFORM _p('T61: v_balance_snapshot runs'); END $$;
DO $$ BEGIN PERFORM (SELECT sales_this_month FROM v_dashboard_kpis); PERFORM _p('T62: v_dashboard_kpis runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_daily_sales); PERFORM _p('T63: v_daily_sales runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_sales_by_category); PERFORM _p('T64: v_sales_by_category runs'); END $$;
DO $$ BEGIN PERFORM (SELECT COUNT(*) FROM v_sales_heatmap); PERFORM _p('T65: v_sales_heatmap runs'); END $$;

-- T66: release_expired_reservations
DO $$ DECLARE cnt INTEGER; BEGIN SELECT release_expired_reservations() INTO cnt; PERFORM _p('T66: release_expired_reservations runs'); END $$;

-- T67: close_month rejects duplicate
DO $$
DECLARE aid INTEGER;
BEGIN
  SELECT user_id INTO aid FROM users WHERE email='test_admin@wube.com';
  BEGIN
    PERFORM close_month('2025-01-01'::DATE, aid);
    PERFORM _f('T67: close_month rejects duplicate', 'succeeded');
  EXCEPTION WHEN raise_exception THEN
    PERFORM _p('T67: close_month rejects duplicate month');
  END;
END $$;

-- T68: Container must be glass or pet
DO $$
BEGIN
  BEGIN
    INSERT INTO products (category_id, brand_id, name, size, container, unit_price)
      VALUES (
        (SELECT category_id FROM categories WHERE name='TestWater'),
        (SELECT brand_id FROM brands WHERE name='TestEden'),
        'Bad Container', '1L', 'can', 200.00
      );
    PERFORM _f('T68: Container glass or pet', 'INSERT ok');
  EXCEPTION WHEN check_violation THEN
    PERFORM _p('T68: Container must be glass or pet');
  END;
END $$;

-- ═══════════════════════════════════════════════════════════════════
-- SUMMARY
-- ═══════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_total INTEGER;
  v_passed INTEGER;
  v_failed INTEGER;
  rec RECORD;
BEGIN
  SELECT COUNT(*) INTO v_total FROM _test_results;
  SELECT COUNT(*) INTO v_passed FROM _test_results WHERE ok = true;
  SELECT COUNT(*) INTO v_failed FROM _test_results WHERE ok = false;

  RAISE NOTICE '';
  RAISE NOTICE '══════════════════════════════════════';
  RAISE NOTICE '  % of % checks passed', v_passed, v_total;
  RAISE NOTICE '══════════════════════════════════════';

  IF v_failed > 0 THEN
    RAISE NOTICE 'FAILED TESTS:';
    FOR rec IN SELECT tname, detail FROM _test_results WHERE ok = false ORDER BY tid
    LOOP
      RAISE NOTICE '  ✗ %: %', rec.tname, rec.detail;
    END LOOP;
  END IF;
END $$;

-- Cleanup helpers (leave test data for subsequent phases)
DROP TABLE IF EXISTS _test_results;
DROP FUNCTION IF EXISTS _p(TEXT);
DROP FUNCTION IF EXISTS _f(TEXT, TEXT);
