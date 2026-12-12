-- Migration 021: Synchronize Initial Sale Payments in create_sale_with_payment()
-- Purpose: Fix POS checkout to write initial payments to BOTH payments AND sale_payments tables
-- Issue: create_sale_with_payment() only writes to legacy 'payments' table, causing desync
-- Solution: Modify function to atomically write to both tables when initial payment provided
-- Target: wube_db_test ONLY
-- Date: 2026-11-24

-- Drop and recreate the function with dual-table payment logic
CREATE OR REPLACE FUNCTION create_sale_with_payment(
  p_retailer_id integer,
  p_items jsonb,
  p_delivery_type text,
  p_delivery_zone text,
  p_amount_paid numeric,
  p_method text,
  p_reference text,
  p_user_id integer
) RETURNS integer
LANGUAGE plpgsql
AS $function$
DECLARE
  v_sale_id       INTEGER;
  v_retailer      RECORD;
  v_walkin_id     INTEGER;
  v_item          JSONB;
  v_product       RECORD;
  v_item_id       INTEGER;
  v_subtotal      NUMERIC := 0;
  v_delivery_fee  NUMERIC := 0;
  v_total         NUMERIC := 0;
  v_existing_debt NUMERIC := 0;
  v_new_balance   NUMERIC;
  v_pay_status    TEXT;
  v_line_total    NUMERIC;
BEGIN
  -- 1. Validate items
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must have at least one item' USING ERRCODE = 'P0001';
  END IF;

  IF p_delivery_type NOT IN ('pickup', 'owner_delivery') THEN
    RAISE EXCEPTION 'delivery_type must be pickup or owner_delivery' USING ERRCODE = 'P0001';
  END IF;

  -- 2. Resolve retailer
  IF p_retailer_id IS NULL THEN
    -- Use walk-in account
    SELECT retailer_id INTO v_walkin_id
    FROM retailers
    WHERE business_name = 'Walk-in Customer'
    LIMIT 1;

    IF v_walkin_id IS NULL THEN
      RAISE EXCEPTION 'Walk-in Customer account not found in retailers table' USING ERRCODE = 'P0001';
    END IF;

    v_retailer := ROW(v_walkin_id, 'Walk-in Customer', true, 0::NUMERIC)::RECORD;
    p_retailer_id := v_walkin_id;
  ELSE
    SELECT retailer_id, business_name, is_approved, credit_limit
    INTO v_retailer
    FROM retailers
    WHERE retailer_id = p_retailer_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Retailer % not found', p_retailer_id USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_retailer.is_approved THEN
      RAISE EXCEPTION 'Retailer "%" is not approved for sales', v_retailer.business_name USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 3. Validate method
  IF p_method NOT IN ('cash', 'bank', 'mobile') THEN
    RAISE EXCEPTION 'Payment method must be cash, bank, or mobile' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IN ('bank', 'mobile') AND p_amount_paid > 0
     AND (p_reference IS NULL OR trim(p_reference) = '') THEN
    RAISE EXCEPTION 'Bank and mobile payments require a reference' USING ERRCODE = 'P0001';
  END IF;

  -- 4. INSERT sale (pending, totals computed below)
  INSERT INTO sales (retailer_id, sold_by, delivery_type, delivery_zone, status, subtotal, delivery_fee, total, amount_paid, payment_status)
  VALUES (p_retailer_id, p_user_id, p_delivery_type, p_delivery_zone, 'pending', 0, 0, 0, 0, 'unpaid')
  RETURNING sale_id INTO v_sale_id;

  -- 5. INSERT sale items and compute subtotal
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT product_id, name, unit_price
    INTO v_product
    FROM products
    WHERE product_id = (v_item->>'product_id')::INTEGER;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found', v_item->>'product_id' USING ERRCODE = 'P0001';
    END IF;

    IF v_product.unit_price IS NULL OR v_product.unit_price <= 0 THEN
      RAISE EXCEPTION 'Product "%" has no unit price set', v_product.name USING ERRCODE = 'P0001';
    END IF;

    v_line_total := v_product.unit_price * (v_item->>'quantity')::INTEGER;
    v_subtotal   := v_subtotal + v_line_total;

    INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
    VALUES (v_sale_id, v_product.product_id, (v_item->>'quantity')::INTEGER, v_product.unit_price, v_line_total)
    RETURNING item_id INTO v_item_id;
  END LOOP;

  -- 6. Compute delivery fee (owner_delivery only, using delivery_rates if set)
  IF p_delivery_type = 'owner_delivery' AND p_delivery_zone IS NOT NULL THEN
    SELECT COALESCE(SUM(dr.fee_per_order), 0)
    INTO v_delivery_fee
    FROM delivery_rates dr
    JOIN products pr ON pr.category_id = dr.category_id
    JOIN sale_items si ON si.product_id = pr.product_id AND si.sale_id = v_sale_id
    WHERE dr.zone = p_delivery_zone
    LIMIT 1;
  END IF;

  v_total := v_subtotal + v_delivery_fee;

  -- 7. Walk-in must pay in full
  IF v_walkin_id IS NOT NULL AND p_amount_paid < v_total THEN
    RAISE EXCEPTION 'Walk-in customers must pay in full (total: %)', v_total USING ERRCODE = 'P0001';
  END IF;

  -- 8. Credit limit check for credit retailers
  IF p_amount_paid < v_total AND v_walkin_id IS NULL THEN
    SELECT COALESCE(total_debt, 0)
    INTO v_existing_debt
    FROM v_retailer_debt
    WHERE retailer_id = p_retailer_id;

    v_new_balance := v_total - p_amount_paid;
    IF (v_existing_debt + v_new_balance) > v_retailer.credit_limit THEN
      RAISE EXCEPTION 'Credit limit exceeded. Available credit: %, requested new balance: %',
        (v_retailer.credit_limit - v_existing_debt), v_new_balance
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 9. Validate amount_paid
  IF p_amount_paid < 0 THEN
    RAISE EXCEPTION 'amount_paid must be >= 0' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount_paid > v_total THEN
    RAISE EXCEPTION 'amount_paid (%) exceeds sale total (%)', p_amount_paid, v_total USING ERRCODE = 'P0001';
  END IF;

  -- 10. Determine payment status
  v_pay_status := CASE
    WHEN p_amount_paid = 0       THEN 'unpaid'
    WHEN p_amount_paid >= v_total THEN 'paid'
    ELSE 'partial'
  END;

  -- 11. Update sale with computed totals
  UPDATE sales
  SET subtotal       = v_subtotal,
      delivery_fee   = v_delivery_fee,
      total          = v_total,
      amount_paid    = p_amount_paid,
      payment_status = v_pay_status
  WHERE sale_id = v_sale_id;

  -- 12. Record payment if any (DUAL-TABLE WRITE - FIX FOR MIGRATION 021)
  IF p_amount_paid > 0 THEN
    -- Insert into NEW sale_payments table
    INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
    VALUES (
      v_sale_id,
      p_amount_paid,
      p_method::varchar(20),
      NULLIF(trim(p_reference), ''),
      p_user_id
    );

    -- Insert into LEGACY payments table (for v_cash_flow, v_sale_balance compatibility)
    INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
    VALUES (
      v_sale_id,
      p_retailer_id,
      p_amount_paid,
      p_method,
      NULLIF(trim(p_reference), ''),
      p_user_id
    );
  END IF;

  -- 13. FEFO stock allocation (calls existing complete_sale)
  PERFORM complete_sale(v_sale_id);

  -- 14. Audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    p_user_id,
    'create_sale',
    'sales',
    v_sale_id,
    jsonb_build_object(
      'retailer_id', p_retailer_id,
      'total', v_total,
      'amount_paid', p_amount_paid,
      'item_count', jsonb_array_length(p_items)
    )
  );

  RETURN v_sale_id;
END;
$function$;

-- Verification: Check function was updated
SELECT 'Migration 021 Applied: create_sale_with_payment() now writes to both payment tables' as status;
