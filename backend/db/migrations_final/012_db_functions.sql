BEGIN;

-- ============================================================
-- Migration 012: Create core transactional DB functions
-- Target: wube_db (apply to wube_db only — do NOT run on test DBs)
-- Author: generated
-- ============================================================

-- ============================================================
-- FUNCTION: record_purchase
-- Creates a purchase + stock batches + optional payment atomically.
-- Returns: new purchase_id
-- ============================================================
CREATE OR REPLACE FUNCTION record_purchase(
  p_supplier_id   INTEGER,
  p_items         JSONB,
  p_amount_paid   NUMERIC,
  p_method        TEXT,
  p_reference     TEXT,
  p_user_id       INTEGER
) RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_purchase_id   INTEGER;
  v_total_cost    NUMERIC := 0;
  v_item          JSONB;
  v_pi_id         INTEGER;
  v_batch_id      INTEGER;
  v_product_id    INTEGER;
  v_quantity      INTEGER;
  v_unit_cost     NUMERIC;
  v_expiry_date   DATE;
  v_pay_status    TEXT;
BEGIN
  -- 1. Validate items non-empty
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Purchase must have at least one item' USING ERRCODE = 'P0001';
  END IF;

  -- 2. Validate each item and compute total
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF v_item->>'product_id' IS NULL THEN
      RAISE EXCEPTION 'Each item must have a product_id' USING ERRCODE = 'P0001';
    END IF;
    IF (v_item->>'quantity')::INTEGER <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than 0' USING ERRCODE = 'P0001';
    END IF;
    IF (v_item->>'unit_cost')::NUMERIC < 0 THEN
      RAISE EXCEPTION 'Item unit_cost must be >= 0' USING ERRCODE = 'P0001';
    END IF;
    IF v_item->>'expiry_date' IS NULL THEN
      RAISE EXCEPTION 'Each item must have an expiry_date' USING ERRCODE = 'P0001';
    END IF;
    v_total_cost := v_total_cost + (v_item->>'unit_cost')::NUMERIC * (v_item->>'quantity')::INTEGER;
  END LOOP;

  -- 3. Validate amount_paid
  IF p_amount_paid < 0 THEN
    RAISE EXCEPTION 'amount_paid must be >= 0' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount_paid > v_total_cost THEN
    RAISE EXCEPTION 'amount_paid (%) exceeds total cost (%)', p_amount_paid, v_total_cost USING ERRCODE = 'P0001';
  END IF;

  -- 4. Validate method (reference is enforced by trigger on supplier_payments)
  IF p_method NOT IN ('cash', 'bank', 'mobile') THEN
    RAISE EXCEPTION 'Payment method must be cash, bank, or mobile' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IN ('bank', 'mobile') AND (p_reference IS NULL OR trim(p_reference) = '') THEN
    RAISE EXCEPTION 'Bank and mobile payments require a reference' USING ERRCODE = 'P0001';
  END IF;

  -- 5. Compute payment status
  v_pay_status := CASE
    WHEN p_amount_paid = 0            THEN 'unpaid'
    WHEN p_amount_paid >= v_total_cost THEN 'paid'
    ELSE 'partial'
  END;

  -- 6. INSERT purchase
  INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
  VALUES (p_supplier_id, p_user_id, v_total_cost, p_amount_paid, v_pay_status)
  RETURNING purchase_id INTO v_purchase_id;

  -- 7. INSERT items + stock
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id  := (v_item->>'product_id')::INTEGER;
    v_quantity    := (v_item->>'quantity')::INTEGER;
    v_unit_cost   := (v_item->>'unit_cost')::NUMERIC;
    v_expiry_date := (v_item->>'expiry_date')::DATE;

    INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
    VALUES (v_purchase_id, v_product_id, v_quantity, v_unit_cost, v_expiry_date)
    RETURNING item_id INTO v_pi_id;

    INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date)
    VALUES (v_pi_id, v_product_id, v_quantity, v_quantity, v_unit_cost, v_expiry_date)
    RETURNING batch_id INTO v_batch_id;

    INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
    VALUES (v_batch_id, v_product_id, 'purchase', v_quantity, v_purchase_id, 'purchases', p_user_id);
  END LOOP;

  -- 8. Record payment if any
  IF p_amount_paid > 0 THEN
    INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, reference, paid_by)
    VALUES (p_supplier_id, v_purchase_id, p_amount_paid, p_method, NULLIF(trim(p_reference), ''), p_user_id);
  END IF;

  -- 9. Audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    p_user_id,
    'record_purchase',
    'purchases',
    v_purchase_id,
    jsonb_build_object(
      'supplier_id', p_supplier_id,
      'total_cost', v_total_cost,
      'amount_paid', p_amount_paid,
      'item_count', jsonb_array_length(p_items)
    )
  );

  RETURN v_purchase_id;
END;
$$;


-- ============================================================
-- FUNCTION: pay_supplier
-- Records a supplier-level payment against outstanding debt.
-- Returns: amount applied
-- ============================================================
CREATE OR REPLACE FUNCTION pay_supplier(
  p_supplier_id   INTEGER,
  p_amount        NUMERIC,
  p_method        TEXT,
  p_reference     TEXT,
  p_user_id       INTEGER
) RETURNS NUMERIC
LANGUAGE plpgsql
AS $$
DECLARE
  v_outstanding  NUMERIC;
BEGIN
  -- 1. Validate amount
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0' USING ERRCODE = 'P0001';
  END IF;

  -- 2. Validate method (trigger also enforces this, but fail early with a clear message)
  IF p_method NOT IN ('cash', 'bank', 'mobile') THEN
    RAISE EXCEPTION 'Payment method must be cash, bank, or mobile' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IN ('bank', 'mobile') AND (p_reference IS NULL OR trim(p_reference) = '') THEN
    RAISE EXCEPTION 'Bank and mobile payments require a reference' USING ERRCODE = 'P0001';
  END IF;

  -- 3. Check outstanding debt
  SELECT COALESCE(total_debt, 0)
  INTO v_outstanding
  FROM v_supplier_debt
  WHERE supplier_id = p_supplier_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier % not found', p_supplier_id USING ERRCODE = 'P0001';
  END IF;

  -- 4. Refuse overpayment
  IF p_amount > v_outstanding THEN
    RAISE EXCEPTION 'Payment % exceeds outstanding debt %', p_amount, v_outstanding USING ERRCODE = 'P0001';
  END IF;

  -- 5. Record supplier-level payment (purchase_id NULL = general supplier payment)
  --    v_supplier_debt aggregates all supplier_payments by supplier_id regardless of purchase_id
  INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, reference, paid_by)
  VALUES (p_supplier_id, NULL, p_amount, p_method, NULLIF(trim(p_reference), ''), p_user_id);

  -- 6. Audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    p_user_id,
    'pay_supplier',
    'suppliers',
    p_supplier_id,
    jsonb_build_object('amount', p_amount, 'method', p_method)
  );

  RETURN p_amount;
END;
$$;


-- ============================================================
-- FUNCTION: receive_payment
-- Allocates a retailer payment across oldest open sales first.
-- Returns: amount applied
-- ============================================================
CREATE OR REPLACE FUNCTION receive_payment(
  p_retailer_id   INTEGER,
  p_amount        NUMERIC,
  p_method        TEXT,
  p_reference     TEXT,
  p_user_id       INTEGER
) RETURNS NUMERIC
LANGUAGE plpgsql
AS $$
DECLARE
  v_outstanding   NUMERIC;
  v_remaining     NUMERIC;
  v_sale          RECORD;
  v_apply         NUMERIC;
BEGIN
  -- 1. Validate amount
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0' USING ERRCODE = 'P0001';
  END IF;

  -- 2. Validate method (trigger on payments also enforces this)
  IF p_method NOT IN ('cash', 'bank', 'mobile') THEN
    RAISE EXCEPTION 'Payment method must be cash, bank, or mobile' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IN ('bank', 'mobile') AND (p_reference IS NULL OR trim(p_reference) = '') THEN
    RAISE EXCEPTION 'Bank and mobile payments require a reference' USING ERRCODE = 'P0001';
  END IF;

  -- 3. Check outstanding debt
  SELECT COALESCE(total_debt, 0)
  INTO v_outstanding
  FROM v_retailer_debt
  WHERE retailer_id = p_retailer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Retailer % not found', p_retailer_id USING ERRCODE = 'P0001';
  END IF;

  -- 4. Refuse overpayment
  IF p_amount > v_outstanding THEN
    RAISE EXCEPTION 'Payment % exceeds outstanding debt %', p_amount, v_outstanding USING ERRCODE = 'P0001';
  END IF;

  -- 5. Allocate to oldest open sales (balance > 0) first
  v_remaining := p_amount;

  FOR v_sale IN
    SELECT sale_id, balance
    FROM v_sale_balance
    WHERE retailer_id = p_retailer_id
      AND balance > 0
      AND status <> 'voided'
    ORDER BY created_at ASC
  LOOP
    EXIT WHEN v_remaining <= 0;

    v_apply := LEAST(v_remaining, v_sale.balance);

    INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
    VALUES (v_sale.sale_id, p_retailer_id, v_apply, p_method, NULLIF(trim(p_reference), ''), p_user_id);

    v_remaining := v_remaining - v_apply;
  END LOOP;

  -- 6. Audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    p_user_id,
    'receive_payment',
    'retailers',
    p_retailer_id,
    jsonb_build_object('amount', p_amount, 'method', p_method)
  );

  RETURN p_amount;
END;
$$;


-- ============================================================
-- FUNCTION: create_sale_with_payment
-- Creates a sale + first payment atomically in one transaction.
-- Walk-in uses retailer_id=NULL (mapped to Walk-in Customer record).
-- Returns: new sale_id
-- ============================================================
CREATE OR REPLACE FUNCTION create_sale_with_payment(
  p_retailer_id   INTEGER,   -- NULL = walk-in
  p_items         JSONB,     -- [{product_id, quantity}, ...]
  p_delivery_type TEXT,      -- 'pickup' | 'owner_delivery'
  p_delivery_zone TEXT,      -- nullable
  p_amount_paid   NUMERIC,
  p_method        TEXT,
  p_reference     TEXT,
  p_user_id       INTEGER
) RETURNS INTEGER
LANGUAGE plpgsql
AS $$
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
    -- For walk-in we enforce full payment below after computing total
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

  -- 12. Record payment if any
  IF p_amount_paid > 0 THEN
    INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
    VALUES (v_sale_id, p_retailer_id, p_amount_paid, p_method, NULLIF(trim(p_reference), ''), p_user_id);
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
$$;


-- ============================================================
-- GRANT EXECUTE to app user (wube_user owns these functions,
-- so explicit grant is a no-op but kept for documentation)
-- Safe no-op when role wube_user does not exist (e.g. Supabase)
-- ============================================================
DO $$
BEGIN
  EXECUTE 'GRANT EXECUTE ON FUNCTION record_purchase(INTEGER, JSONB, NUMERIC, TEXT, TEXT, INTEGER) TO wube_user';
  EXECUTE 'GRANT EXECUTE ON FUNCTION pay_supplier(INTEGER, NUMERIC, TEXT, TEXT, INTEGER) TO wube_user';
  EXECUTE 'GRANT EXECUTE ON FUNCTION receive_payment(INTEGER, NUMERIC, TEXT, TEXT, INTEGER) TO wube_user';
  EXECUTE 'GRANT EXECUTE ON FUNCTION create_sale_with_payment(INTEGER, JSONB, TEXT, TEXT, NUMERIC, TEXT, TEXT, INTEGER) TO wube_user';
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

INSERT INTO _migrations (name) VALUES ('012_db_functions.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
