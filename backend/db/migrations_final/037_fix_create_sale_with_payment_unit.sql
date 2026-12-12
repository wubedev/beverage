BEGIN;

-- Migration 037: Sync create_sale_with_payment() with category_unit and active Qebele per-unit delivery rates
-- Fixes stored procedure failure when selling Water/Juice (Dozen) after Migration 029/030 enforced sale_unit.

CREATE OR REPLACE FUNCTION public.create_sale_with_payment(
  p_retailer_id integer,
  p_items jsonb,
  p_delivery_type text,
  p_delivery_zone text,
  p_amount_paid numeric,
  p_method text,
  p_reference text,
  p_user_id integer
)
RETURNS integer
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
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must have at least one item' USING ERRCODE = 'P0001';
  END IF;

  IF p_delivery_type NOT IN ('pickup', 'owner_delivery') THEN
    RAISE EXCEPTION 'delivery_type must be pickup or owner_delivery' USING ERRCODE = 'P0001';
  END IF;

  IF p_retailer_id IS NULL THEN
    SELECT retailer_id INTO v_walkin_id
    FROM retailers
    WHERE business_name = 'Walk-in Customer'
    LIMIT 1;

    IF v_walkin_id IS NULL THEN
      RAISE EXCEPTION 'Walk-in Customer account not found in retailers table' USING ERRCODE = 'P0001';
    END IF;

    v_retailer := ROW(v_walkin_id, 'Walk-in Customer', true, true, 0::NUMERIC)::RECORD;
    p_retailer_id := v_walkin_id;
  ELSE
    SELECT retailer_id, business_name, is_active, is_approved, credit_limit
    INTO v_retailer
    FROM retailers
    WHERE retailer_id = p_retailer_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Retailer % not found', p_retailer_id USING ERRCODE = 'P0001';
    END IF;

    -- Check 1: Account must be active to purchase anything (cash or credit)
    IF NOT v_retailer.is_active THEN
      RAISE EXCEPTION 'Retailer "%" is inactive or suspended and cannot make purchases', v_retailer.business_name USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_method NOT IN ('cash', 'bank', 'mobile') THEN
    RAISE EXCEPTION 'Payment method must be cash, bank, or mobile' USING ERRCODE = 'P0001';
  END IF;
  IF p_method IN ('bank', 'mobile') AND p_amount_paid > 0
     AND (p_reference IS NULL OR trim(p_reference) = '') THEN
    RAISE EXCEPTION 'Bank and mobile payments require a reference' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO sales (retailer_id, sold_by, delivery_type, delivery_zone, status, subtotal, delivery_fee, total, amount_paid, payment_status)
  VALUES (p_retailer_id, p_user_id, p_delivery_type, p_delivery_zone, 'pending', 0, 0, 0, 0, 'unpaid')
  RETURNING sale_id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT p.product_id, p.name, p.unit_price, COALESCE(c.category_unit, 'Crate') AS category_unit
    INTO v_product
    FROM products p
    JOIN categories c ON c.category_id = p.category_id
    WHERE p.product_id = (v_item->>'product_id')::INTEGER
      AND p.is_active = true
      AND p.active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found or inactive', v_item->>'product_id' USING ERRCODE = 'P0001';
    END IF;

    IF v_product.unit_price IS NULL OR v_product.unit_price <= 0 THEN
      RAISE EXCEPTION 'Product "%" has no unit price set', v_product.name USING ERRCODE = 'P0001';
    END IF;

    v_line_total := v_product.unit_price * (v_item->>'quantity')::INTEGER;
    v_subtotal   := v_subtotal + v_line_total;

    INSERT INTO sale_items (sale_id, product_id, quantity, sale_unit, unit_price, line_total)
    VALUES (v_sale_id, v_product.product_id, (v_item->>'quantity')::INTEGER, v_product.category_unit, v_product.unit_price, v_line_total)
    RETURNING item_id INTO v_item_id;
  END LOOP;

  IF p_delivery_type = 'owner_delivery' AND p_delivery_zone IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM delivery_rates dr WHERE dr.zone = p_delivery_zone AND dr.is_active = true
    ) THEN
      RAISE EXCEPTION 'Delivery zone "%" is not configured or is inactive', p_delivery_zone USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(
      SUM(si.quantity * COALESCE(dr.fee_per_unit, dr.fee_per_crate, 0)) + COALESCE(MAX(dr.fee_per_order), 0),
      0
    )
    INTO v_delivery_fee
    FROM sale_items si
    JOIN products pr ON pr.product_id = si.product_id
    JOIN delivery_rates dr ON dr.category_id = pr.category_id
    WHERE si.sale_id = v_sale_id
      AND dr.zone = p_delivery_zone
      AND dr.is_active = true;
  END IF;

  v_total := v_subtotal + v_delivery_fee;

  -- Check 2: Walk-in customers must pay in full
  IF v_walkin_id IS NOT NULL AND p_amount_paid < v_total THEN
    RAISE EXCEPTION 'Walk-in customers must pay in full (total: %)', v_total USING ERRCODE = 'P0001';
  END IF;

  -- Check 3: If credit is requested (amount_paid < total), verify credit approval and credit limit
  IF p_amount_paid < v_total AND v_walkin_id IS NULL THEN
    IF NOT v_retailer.is_approved OR v_retailer.credit_limit <= 0 THEN
      RAISE EXCEPTION 'Retailer "%" is not approved for credit purchases', v_retailer.business_name USING ERRCODE = 'P0001';
    END IF;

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

  IF p_amount_paid < 0 THEN
    RAISE EXCEPTION 'amount_paid must be >= 0' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount_paid > v_total THEN
    RAISE EXCEPTION 'amount_paid (%) exceeds sale total (%)', p_amount_paid, v_total USING ERRCODE = 'P0001';
  END IF;

  v_pay_status := CASE
    WHEN p_amount_paid = 0       THEN 'unpaid'
    WHEN p_amount_paid >= v_total THEN 'paid'
    ELSE 'partial'
  END;

  UPDATE sales
  SET subtotal       = v_subtotal,
      delivery_fee   = v_delivery_fee,
      total          = v_total,
      amount_paid    = p_amount_paid,
      payment_status = v_pay_status
  WHERE sale_id = v_sale_id;

  IF p_amount_paid > 0 THEN
    INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
    VALUES (
      v_sale_id,
      p_amount_paid,
      p_method::varchar(20),
      NULLIF(trim(p_reference), ''),
      p_user_id
    );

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

  PERFORM complete_sale(v_sale_id);
  RETURN v_sale_id;
END;
$function$;

INSERT INTO _migrations (name) VALUES ('037_fix_create_sale_with_payment_unit.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
