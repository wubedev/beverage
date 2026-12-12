-- ====================================================================
-- MIGRATION 025: CATEGORY-SPECIFIC UNIT ARCHITECTURE
-- Target: wube_db_test ONLY
-- Safety: Atomic transaction, zero data loss, idempotent, fully reversible
-- ====================================================================

BEGIN;

-- 1. Category Unit Authority
ALTER TABLE categories 
ADD COLUMN IF NOT EXISTS category_unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE categories 
DROP CONSTRAINT IF EXISTS chk_categories_unit;

ALTER TABLE categories 
ADD CONSTRAINT chk_categories_unit CHECK (category_unit IN ('Crate', 'Dozen'));

UPDATE categories SET category_unit = 'Crate' WHERE name = 'Soft Drinks';
UPDATE categories SET category_unit = 'Dozen' WHERE name IN ('Water', 'Juice');

-- 2. Inventory & Sales Table Additions & Historical Backfills
-- stock_batches
ALTER TABLE stock_batches 
ADD COLUMN IF NOT EXISTS stock_unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE stock_batches 
DROP CONSTRAINT IF EXISTS chk_stock_batches_unit;

ALTER TABLE stock_batches 
ADD CONSTRAINT chk_stock_batches_unit CHECK (stock_unit IN ('Crate', 'Dozen'));

UPDATE stock_batches sb
SET stock_unit = pi.purchase_unit
FROM purchase_items pi
WHERE sb.purchase_item_id = pi.item_id;

-- stock_movements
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

-- sale_items
ALTER TABLE sale_items 
ADD COLUMN IF NOT EXISTS sale_unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE sale_items 
DROP CONSTRAINT IF EXISTS chk_sale_items_unit;

ALTER TABLE sale_items 
ADD CONSTRAINT chk_sale_items_unit CHECK (sale_unit IN ('Crate', 'Dozen'));

UPDATE sale_items si
SET sale_unit = sb.stock_unit
FROM sale_allocations sa
JOIN stock_batches sb ON sb.batch_id = sa.batch_id
WHERE si.item_id = sa.sale_item_id;

-- cart_items
ALTER TABLE cart_items 
ADD COLUMN IF NOT EXISTS unit varchar(20) NOT NULL DEFAULT 'Crate';

ALTER TABLE cart_items 
DROP CONSTRAINT IF EXISTS chk_cart_items_unit;

ALTER TABLE cart_items 
ADD CONSTRAINT chk_cart_items_unit CHECK (unit IN ('Crate', 'Dozen'));

-- stock_reservations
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

ALTER TABLE delivery_rates 
ALTER COLUMN fee_per_unit SET NOT NULL;

ALTER TABLE delivery_rates 
DROP CONSTRAINT IF EXISTS chk_delivery_rates_unit_fee;

ALTER TABLE delivery_rates 
ADD CONSTRAINT chk_delivery_rates_unit_fee CHECK (fee_per_unit >= 0);

-- 3. Database Triggers
-- Inactive product shield on purchases and sales
CREATE OR REPLACE FUNCTION fn_guard_active_product()
RETURNS trigger
LANGUAGE plpgsql
AS $$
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

-- Enforce purchase_items unit matches category
CREATE OR REPLACE FUNCTION fn_enforce_purchase_item_unit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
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

-- Enforce stock_batches unit matches purchase_items
CREATE OR REPLACE FUNCTION fn_enforce_stock_batch_unit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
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

-- Enforce sale_items unit matches category
CREATE OR REPLACE FUNCTION fn_enforce_sale_item_unit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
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

-- Cross-unit allocation guard (FEFO integrity)
CREATE OR REPLACE FUNCTION fn_verify_sale_allocation_unit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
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

-- Prevent category update on stocked products
CREATE OR REPLACE FUNCTION fn_prevent_category_unit_conflict()
RETURNS trigger
LANGUAGE plpgsql
AS $$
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

-- 4. Revised PL/pgSQL Functions
CREATE OR REPLACE FUNCTION fn_allocate_fefo(
    p_sale_item_id uuid,
    p_product_id uuid,
    p_quantity integer
)
RETURNS void
LANGUAGE plpgsql
AS $$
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

-- 5. Updated Views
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

INSERT INTO _migrations (name) VALUES ('025_category_unit_architecture.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
