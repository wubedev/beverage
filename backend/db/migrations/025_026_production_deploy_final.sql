-- ====================================================================
-- WUBE BEVERAGE ERP — PRODUCTION DEPLOYMENT (025 & 026 FINAL)
-- Target: wube_db ONLY
-- Safety: Single Atomic Transaction (Rollback on any error)
-- ====================================================================

BEGIN;

-- 1. Ensure Prerequisites from Migration 022 exist on production
ALTER TABLE purchase_items 
ADD COLUMN IF NOT EXISTS purchase_unit VARCHAR(20) DEFAULT 'Crate';

-- 2. Seed Standard Categories
INSERT INTO categories (category_id, name, description) VALUES
  (1, 'Water', 'Bottled and sparkling water'),
  (12, 'Soft Drinks', 'Carbonated beverages and sodas'),
  (13, 'Juice', 'Fruit juices and nectars')
ON CONFLICT (category_id) DO UPDATE 
SET name = EXCLUDED.name, description = EXCLUDED.description;

SELECT setval('categories_category_id_seq', GREATEST((SELECT MAX(category_id) FROM categories), 13));

-- 3. Seed Standard Brands and Link to Categories
INSERT INTO brands (brand_id, name, category_id) VALUES
  (1, 'Eden', 1),
  (17, 'Dega', 1),
  (18, 'One', 1),
  (19, 'Delta', 1),
  (20, 'Mirinda', 12),
  (21, 'Coca', 12),
  (22, 'Alang', 13),
  (23, 'KK', 13)
ON CONFLICT (brand_id) DO UPDATE
SET name = EXCLUDED.name, category_id = EXCLUDED.category_id;

SELECT setval('brands_brand_id_seq', GREATEST((SELECT MAX(brand_id) FROM brands), 23));

-- 4. Deactivate Historical Eden Water & Eden Supplier (Strict Owner Rule)
UPDATE products 
SET is_active = false, active = false 
WHERE product_id = 1 OR name ILIKE '%eden%';

UPDATE suppliers 
SET is_active = false 
WHERE supplier_id = 1 OR name ILIKE '%eden%';

-- 5. Seed Approved Soft Drinks Products (Strict: No invented water/juice products)
INSERT INTO products (product_id, name, category_id, brand_id, size, container, unit_price, is_active, active) VALUES
  (3, 'Apple', 12, 20, NULL, 'pet', 50.00, true, true),
  (4, '7Up', 12, 20, NULL, 'pet', 50.00, true, true),
  (5, 'Pepsi', 12, 20, NULL, 'pet', 50.00, true, true),
  (6, 'Mirinda Orange', 12, 20, NULL, 'pet', 50.00, true, true),
  (7, 'Fanta Ananas', 12, 21, NULL, 'pet', 50.00, true, true),
  (8, 'Fanta Orange', 12, 21, NULL, 'pet', 50.00, true, true),
  (9, 'Sprite', 12, 21, NULL, 'pet', 50.00, true, true),
  (10, 'Coca-Cola', 12, 21, NULL, 'pet', 50.00, true, true)
ON CONFLICT (product_id) DO NOTHING;

SELECT setval('products_product_id_seq', GREATEST((SELECT MAX(product_id) FROM products), 10));

-- 7. Apply Category Unit Authority
ALTER TABLE categories 
ADD COLUMN IF NOT EXISTS category_unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE categories 
DROP CONSTRAINT IF EXISTS chk_categories_unit;

ALTER TABLE categories 
ADD CONSTRAINT chk_categories_unit CHECK (category_unit IN ('Crate', 'Dozen'));

UPDATE categories SET category_unit = 'Crate' WHERE name = 'Soft Drinks';
UPDATE categories SET category_unit = 'Dozen' WHERE name IN ('Water', 'Juice');

-- 8. Add Unit Columns to Inventory Tables & Backfill
ALTER TABLE stock_batches 
ADD COLUMN IF NOT EXISTS stock_unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE stock_batches 
DROP CONSTRAINT IF EXISTS chk_stock_batches_unit;

ALTER TABLE stock_batches 
ADD CONSTRAINT chk_stock_batches_unit CHECK (stock_unit IN ('Crate', 'Dozen'));

UPDATE stock_batches sb
SET stock_unit = COALESCE(pi.purchase_unit, 'Crate')
FROM purchase_items pi
WHERE sb.purchase_item_id = pi.item_id;

-- stock_movements (disable immutable trigger during backfill)
ALTER TABLE stock_movements 
ADD COLUMN IF NOT EXISTS unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE stock_movements 
DROP CONSTRAINT IF EXISTS chk_stock_movements_unit;

ALTER TABLE stock_movements 
ADD CONSTRAINT chk_stock_movements_unit CHECK (unit IN ('Crate', 'Dozen'));

ALTER TABLE stock_movements DISABLE TRIGGER trg_stock_movements_no_update;

UPDATE stock_movements sm
SET unit = sb.stock_unit
FROM stock_batches sb
WHERE sm.batch_id = sb.batch_id;

ALTER TABLE stock_movements ENABLE TRIGGER trg_stock_movements_no_update;

-- sale_items, cart_items, stock_reservations
ALTER TABLE sale_items 
ADD COLUMN IF NOT EXISTS sale_unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE sale_items 
DROP CONSTRAINT IF EXISTS chk_sale_items_unit;

ALTER TABLE sale_items 
ADD CONSTRAINT chk_sale_items_unit CHECK (sale_unit IN ('Crate', 'Dozen'));

ALTER TABLE cart_items 
ADD COLUMN IF NOT EXISTS unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE cart_items 
DROP CONSTRAINT IF EXISTS chk_cart_items_unit;

ALTER TABLE cart_items 
ADD CONSTRAINT chk_cart_items_unit CHECK (unit IN ('Crate', 'Dozen'));

ALTER TABLE stock_reservations 
ADD COLUMN IF NOT EXISTS unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE stock_reservations 
DROP CONSTRAINT IF EXISTS chk_stock_reservations_unit;

ALTER TABLE stock_reservations 
ADD CONSTRAINT chk_stock_reservations_unit CHECK (unit IN ('Crate', 'Dozen'));

-- delivery_rates: Dual-column compatibility
ALTER TABLE delivery_rates 
ADD COLUMN IF NOT EXISTS fee_per_unit numeric(14,2);

UPDATE delivery_rates 
SET fee_per_unit = fee_per_crate 
WHERE fee_per_unit IS NULL;

-- 9. Install Product Guard & Category Unit Enforcement Triggers
CREATE OR REPLACE FUNCTION fn_guard_active_product()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_is_active boolean;
    v_active boolean;
    v_name text;
BEGIN
    SELECT is_active, active, name INTO v_is_active, v_active, v_name
    FROM products WHERE product_id = NEW.product_id;

    IF NOT (COALESCE(v_is_active, false) AND COALESCE(v_active, false)) THEN
        RAISE EXCEPTION 'Product % (%) is inactive and cannot be transacted', v_name, NEW.product_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchase_items_active_guard ON purchase_items;
CREATE TRIGGER trg_purchase_items_active_guard
BEFORE INSERT OR UPDATE ON purchase_items
FOR EACH ROW EXECUTE FUNCTION fn_guard_active_product();

DROP TRIGGER IF EXISTS trg_sale_items_active_guard ON sale_items;
CREATE TRIGGER trg_sale_items_active_guard
BEFORE INSERT OR UPDATE ON sale_items
FOR EACH ROW EXECUTE FUNCTION fn_guard_active_product();

CREATE OR REPLACE FUNCTION fn_enforce_purchase_item_unit()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_expected_unit varchar(20);
    v_cat_name varchar(100);
BEGIN
    SELECT c.category_unit, c.name INTO v_expected_unit, v_cat_name
    FROM products p
    JOIN categories c ON c.category_id = p.category_id
    WHERE p.product_id = NEW.product_id;

    IF NEW.purchase_unit IS DISTINCT FROM v_expected_unit THEN
        RAISE EXCEPTION 'Category unit violation: Products in % must be purchased in %, not %',
            v_cat_name, v_expected_unit, NEW.purchase_unit;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_purchase_item_unit ON purchase_items;
CREATE TRIGGER trg_enforce_purchase_item_unit
BEFORE INSERT OR UPDATE ON purchase_items
FOR EACH ROW EXECUTE FUNCTION fn_enforce_purchase_item_unit();

CREATE OR REPLACE FUNCTION fn_enforce_stock_batch_unit()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_pi_unit varchar(20);
BEGIN
    SELECT purchase_unit INTO v_pi_unit
    FROM purchase_items
    WHERE item_id = NEW.purchase_item_id;

    IF NEW.stock_unit IS DISTINCT FROM v_pi_unit THEN
        RAISE EXCEPTION 'Stock batch unit mismatch: Batch unit (%) must match purchase unit (%)',
            NEW.stock_unit, v_pi_unit;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_stock_batch_unit ON stock_batches;
CREATE TRIGGER trg_enforce_stock_batch_unit
BEFORE INSERT OR UPDATE ON stock_batches
FOR EACH ROW EXECUTE FUNCTION fn_enforce_stock_batch_unit();

CREATE OR REPLACE FUNCTION fn_enforce_sale_item_unit()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_expected_unit varchar(20);
    v_cat_name varchar(100);
BEGIN
    SELECT c.category_unit, c.name INTO v_expected_unit, v_cat_name
    FROM products p
    JOIN categories c ON c.category_id = p.category_id
    WHERE p.product_id = NEW.product_id;

    IF NEW.sale_unit IS DISTINCT FROM v_expected_unit THEN
        RAISE EXCEPTION 'Category unit violation: Products in % must be sold in %, not %',
            v_cat_name, v_expected_unit, NEW.sale_unit;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_sale_item_unit ON sale_items;
CREATE TRIGGER trg_enforce_sale_item_unit
BEFORE INSERT OR UPDATE ON sale_items
FOR EACH ROW EXECUTE FUNCTION fn_enforce_sale_item_unit();

CREATE OR REPLACE FUNCTION fn_verify_sale_allocation_unit()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_sale_unit varchar(20);
    v_stock_unit varchar(20);
BEGIN
    SELECT sale_unit INTO v_sale_unit FROM sale_items WHERE item_id = NEW.sale_item_id;
    SELECT stock_unit INTO v_stock_unit FROM stock_batches WHERE batch_id = NEW.batch_id;

    IF v_sale_unit IS DISTINCT FROM v_stock_unit THEN
        RAISE EXCEPTION 'Cross-unit allocation prohibited: sale_item requires % but batch provides %',
            v_sale_unit, v_stock_unit;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_verify_sale_allocation_unit ON sale_allocations;
CREATE TRIGGER trg_verify_sale_allocation_unit
BEFORE INSERT OR UPDATE ON sale_allocations
FOR EACH ROW EXECUTE FUNCTION fn_verify_sale_allocation_unit();

CREATE OR REPLACE FUNCTION fn_prevent_category_unit_conflict()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_old_unit varchar(20);
    v_new_unit varchar(20);
    v_has_batches boolean;
BEGIN
    IF NEW.category_id IS DISTINCT FROM OLD.category_id THEN
        SELECT category_unit INTO v_old_unit FROM categories WHERE category_id = OLD.category_id;
        SELECT category_unit INTO v_new_unit FROM categories WHERE category_id = NEW.category_id;

        IF v_old_unit IS DISTINCT FROM v_new_unit THEN
            SELECT EXISTS(SELECT 1 FROM stock_batches WHERE product_id = OLD.product_id) INTO v_has_batches;
            IF v_has_batches THEN
                RAISE EXCEPTION 'Cannot change category for product with existing inventory: unit changes from % to %',
                    v_old_unit, v_new_unit;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_category_unit_protection ON products;
CREATE TRIGGER trg_products_category_unit_protection
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION fn_prevent_category_unit_conflict();

-- 10. Install Updated PL/pgSQL Engine Functions
CREATE OR REPLACE FUNCTION fn_allocate_fefo(
    p_sale_item_id uuid,
    p_product_id uuid,
    p_quantity integer
)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    v_unit varchar(20);
    v_remaining integer := p_quantity;
    v_batch RECORD;
    v_allocate integer;
    v_prod_name varchar(200);
BEGIN
    SELECT si.sale_unit, p.name INTO v_unit, v_prod_name
    FROM sale_items si
    JOIN products p ON p.product_id = si.product_id
    WHERE si.item_id = p_sale_item_id;

    FOR v_batch IN
        SELECT batch_id, quantity_on_hand
        FROM stock_batches
        WHERE product_id = p_product_id
          AND stock_unit = v_unit
          AND quantity_on_hand > 0
          AND expiry_date >= CURRENT_DATE
        ORDER BY expiry_date ASC, created_at ASC
        FOR UPDATE
    LOOP
        v_allocate := LEAST(v_remaining, v_batch.quantity_on_hand);

        INSERT INTO sale_allocations (sale_item_id, batch_id, quantity)
        VALUES (p_sale_item_id, v_batch.batch_id, v_allocate);

        UPDATE stock_batches
        SET quantity_on_hand = quantity_on_hand - v_allocate
        WHERE batch_id = v_batch.batch_id;

        INSERT INTO stock_movements (
            product_id, batch_id, movement_type, quantity, reference_id, reference_type, unit
        ) VALUES (
            p_product_id, v_batch.batch_id, 'sale', -v_allocate, p_sale_item_id, 'sale_item', v_unit
        );

        v_remaining := v_remaining - v_allocate;
        EXIT WHEN v_remaining = 0;
    END LOOP;

    IF v_remaining > 0 THEN
        RAISE EXCEPTION 'Insufficient stock for %: need % more %',
            v_prod_name, v_remaining, v_unit;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION approve_damage(
  p_damage_id INTEGER,
  p_approved_by INTEGER
)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  dmg RECORD;
  v_unit varchar(20);
BEGIN
  SELECT * INTO dmg FROM damage_reports WHERE damage_id = p_damage_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Damage report % not found', p_damage_id;
  END IF;

  IF dmg.status != 'pending' THEN
    RAISE EXCEPTION 'Damage report % is not pending (status: %)', p_damage_id, dmg.status;
  END IF;

  SELECT stock_unit INTO v_unit FROM stock_batches WHERE batch_id = dmg.batch_id;

  IF (SELECT quantity_on_hand FROM stock_batches WHERE batch_id = dmg.batch_id) < dmg.quantity THEN
    RAISE EXCEPTION 'Insufficient stock in batch % for damage of %', dmg.batch_id, dmg.quantity;
  END IF;

  UPDATE stock_batches
  SET quantity_on_hand = quantity_on_hand - dmg.quantity
  WHERE batch_id = dmg.batch_id;

  INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by, unit)
  VALUES (dmg.batch_id, dmg.product_id, 'damage', -dmg.quantity, p_damage_id, 'damage_report', p_approved_by, v_unit);

  UPDATE damage_reports
  SET status = 'approved',
      approved_by = p_approved_by,
      approved_at = NOW()
  WHERE damage_id = p_damage_id;

  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_approved_by, 'APPROVE_DAMAGE', 'damage_reports', p_damage_id,
          json_build_object('quantity', dmg.quantity, 'batch_id', dmg.batch_id, 'unit', v_unit)::jsonb);
END;
$$;

-- 11. Recreate Reporting and Catalog Views Cleanly
DROP VIEW IF EXISTS v_pos_catalog;
CREATE VIEW v_pos_catalog AS
SELECT 
    p.product_id,
    p.name AS product_name,
    p.category_id,
    c.name AS category_name,
    c.category_unit AS unit,
    p.brand_id,
    b.name AS brand_name,
    p.size,
    p.container,
    p.unit_price,
    p.image_url,
    p.active,
    p.is_active,
    COALESCE(SUM(sb.quantity_on_hand) FILTER (WHERE sb.stock_unit = c.category_unit AND sb.expiry_date >= CURRENT_DATE), 0)::integer AS available
FROM products p
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN stock_batches sb ON sb.product_id = p.product_id AND sb.quantity_on_hand > 0
WHERE p.is_active = true AND p.active = true
GROUP BY p.product_id, c.category_id, b.brand_id;

DROP VIEW IF EXISTS v_stock_by_product;
CREATE VIEW v_stock_by_product AS
SELECT 
    p.product_id,
    p.name AS product_name,
    p.size,
    p.container,
    c.name AS category_name,
    c.category_unit AS unit,
    b.name AS brand_name,
    COALESCE(SUM(sb.quantity_on_hand), 0)::integer AS quantity_on_hand,
    COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost), 0)::numeric(12,2) AS total_stock_value,
    p.reorder_level
FROM products p
JOIN categories c ON c.category_id = p.category_id
JOIN brands b ON b.brand_id = p.brand_id
LEFT JOIN stock_batches sb ON sb.product_id = p.product_id AND sb.quantity_on_hand > 0
GROUP BY p.product_id, c.category_id, b.brand_id;

DROP VIEW IF EXISTS v_stock_by_batch;
CREATE VIEW v_stock_by_batch AS
SELECT 
    sb.batch_id,
    sb.product_id,
    p.name AS product_name,
    p.size,
    p.container,
    sb.stock_unit AS unit,
    sb.quantity_received,
    sb.quantity_on_hand,
    sb.unit_cost,
    (sb.quantity_on_hand * sb.unit_cost)::numeric(12,2) AS batch_value,
    sb.expiry_date,
    sb.created_at,
    (sb.expiry_date - CURRENT_DATE) AS days_to_expiry
FROM stock_batches sb
JOIN products p ON p.product_id = sb.product_id
ORDER BY sb.expiry_date ASC;

DROP VIEW IF EXISTS v_sales_by_category;
CREATE VIEW v_sales_by_category AS
SELECT 
    c.category_id,
    c.name AS category_name,
    c.category_unit AS unit,
    COALESCE(SUM(si.quantity), 0)::integer AS total_quantity,
    COALESCE(SUM(si.line_total), 0)::numeric(12,2) AS total_revenue
FROM categories c
LEFT JOIN products p ON p.category_id = c.category_id
LEFT JOIN sale_items si ON si.product_id = p.product_id
GROUP BY c.category_id, c.name, c.category_unit;

DROP VIEW IF EXISTS v_product_profit;
CREATE VIEW v_product_profit AS
SELECT 
    p.product_id,
    p.name AS product_name,
    c.category_unit AS unit,
    SUM(sa.quantity)::integer AS total_quantity_sold,
    SUM(sa.quantity * si.unit_price)::numeric(12,2) AS total_revenue,
    SUM(sa.quantity * sb.unit_cost)::numeric(12,2) AS total_cogs,
    (SUM(sa.quantity * si.unit_price) - SUM(sa.quantity * sb.unit_cost))::numeric(12,2) AS gross_profit,
    CASE 
        WHEN SUM(sa.quantity * si.unit_price) > 0 THEN
            ROUND(((SUM(sa.quantity * si.unit_price) - SUM(sa.quantity * sb.unit_cost)) / SUM(sa.quantity * si.unit_price) * 100)::numeric, 2)
        ELSE 0.00
    END AS profit_margin_pct
FROM sale_allocations sa
JOIN sale_items si ON si.item_id = sa.sale_item_id
JOIN stock_batches sb ON sb.batch_id = sa.batch_id
JOIN products p ON p.product_id = si.product_id
JOIN categories c ON c.category_id = p.category_id
GROUP BY p.product_id, p.name, c.category_unit;

-- 12. Apply Retailers is_active & Walk-in Customer Seed
ALTER TABLE retailers 
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_retailers_is_active ON retailers (is_active);
CREATE INDEX IF NOT EXISTS idx_retailers_phone_search ON retailers (phone);

-- Required Fix 1: Seed Walk-in Customer Account
INSERT INTO retailers (business_name, phone, is_approved, credit_limit, is_active)
VALUES ('Walk-in Customer', 'WALK-IN', true, 0.00, true)
ON CONFLICT (phone) DO UPDATE 
SET is_approved = true, credit_limit = 0.00, is_active = true;

SELECT setval('retailers_retailer_id_seq', GREATEST((SELECT MAX(retailer_id) FROM retailers), 5));

-- 13. Install create_sale_with_payment POS Engine
CREATE OR REPLACE FUNCTION create_sale_with_payment(
  p_retailer_id integer,
  p_items jsonb,
  p_delivery_type text,
  p_delivery_zone text,
  p_amount_paid numeric,
  p_method text,
  p_reference text,
  p_user_id integer
) RETURNS integer LANGUAGE plpgsql AS $function$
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
    SELECT retailer_id INTO v_walkin_id FROM retailers WHERE business_name = 'Walk-in Customer' LIMIT 1;
    IF v_walkin_id IS NULL THEN
      RAISE EXCEPTION 'Walk-in Customer account not found in retailers table' USING ERRCODE = 'P0001';
    END IF;
    v_retailer := ROW(v_walkin_id, 'Walk-in Customer', true, true, 0::NUMERIC)::RECORD;
    p_retailer_id := v_walkin_id;
  ELSE
    SELECT retailer_id, business_name, is_active, is_approved, credit_limit
    INTO v_retailer FROM retailers WHERE retailer_id = p_retailer_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Retailer % not found', p_retailer_id USING ERRCODE = 'P0001';
    END IF;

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
    SELECT product_id, name, unit_price
    INTO v_product
    FROM products
    WHERE product_id = (v_item->>'product_id')::INTEGER
      AND is_active = true
      AND active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found or inactive', v_item->>'product_id' USING ERRCODE = 'P0001';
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

  IF p_delivery_type = 'owner_delivery' AND p_delivery_zone IS NOT NULL THEN
    SELECT COALESCE(SUM(dr.fee_per_order), 0) INTO v_delivery_fee
    FROM delivery_rates dr
    JOIN products pr ON pr.category_id = dr.category_id
    JOIN sale_items si ON si.product_id = pr.product_id AND si.sale_id = v_sale_id
    WHERE dr.zone = p_delivery_zone LIMIT 1;
  END IF;

  v_total := v_subtotal + v_delivery_fee;

  IF v_walkin_id IS NOT NULL AND p_amount_paid < v_total THEN
    RAISE EXCEPTION 'Walk-in customers must pay in full (total: %)', v_total USING ERRCODE = 'P0001';
  END IF;

  IF p_amount_paid < v_total AND v_walkin_id IS NULL THEN
    IF NOT v_retailer.is_approved OR v_retailer.credit_limit <= 0 THEN
      RAISE EXCEPTION 'Retailer "%" is not approved for credit purchases', v_retailer.business_name USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(total_debt, 0) INTO v_existing_debt
    FROM v_retailer_debt WHERE retailer_id = p_retailer_id;

    v_new_balance := v_total - p_amount_paid;
    IF (v_existing_debt + v_new_balance) > v_retailer.credit_limit THEN
      RAISE EXCEPTION 'Credit limit exceeded. Available credit: %, requested new balance: %',
        (v_retailer.credit_limit - v_existing_debt), v_new_balance USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_amount_paid < 0 THEN
    RAISE EXCEPTION 'amount_paid must be >= 0' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount_paid > v_total THEN
    RAISE EXCEPTION 'amount_paid (%) exceeds sale total (%)', p_amount_paid, v_total USING ERRCODE = 'P0001';
  END IF;

  v_pay_status := CASE
    WHEN p_amount_paid = 0        THEN 'unpaid'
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
    VALUES (v_sale_id, p_amount_paid, p_method::varchar(20), NULLIF(trim(p_reference), ''), p_user_id);

    INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
    VALUES (v_sale_id, p_retailer_id, p_amount_paid, p_method, NULLIF(trim(p_reference), ''), p_user_id);
  END IF;

  PERFORM complete_sale(v_sale_id);
  RETURN v_sale_id;
END;
$function$;

-- 13. Record Applied Migrations in _migrations
INSERT INTO _migrations (name) VALUES 
  ('025_category_unit_architecture.sql'),
  ('026_retailer_activation_status.sql')
ON CONFLICT (name) DO NOTHING;

COMMIT;
