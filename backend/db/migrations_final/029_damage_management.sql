-- Migration 029: Damage Management & Stock Write-Off Architecture
-- Target: wube_db_test ONLY (and wube_db when deployed)

BEGIN;

-- 1. Add packaging conversion to products
ALTER TABLE products 
  ADD COLUMN IF NOT EXISTS pieces_per_unit INTEGER CHECK (pieces_per_unit > 0);

-- Populate verified packaging defaults where known without altering existing updated_at timestamps:
-- Soft Drinks: 24 bottles per Crate
-- Water: 12 bottles per Dozen
-- Juice: 12 bottles per Dozen
ALTER TABLE products DISABLE TRIGGER trg_products_updated;

UPDATE products p
SET pieces_per_unit = 24
FROM categories c
WHERE c.category_id = p.category_id 
  AND c.name = 'Soft Drinks' 
  AND p.pieces_per_unit IS NULL;

UPDATE products p
SET pieces_per_unit = 12
FROM categories c
WHERE c.category_id = p.category_id 
  AND c.name IN ('Water', 'Juice') 
  AND p.pieces_per_unit IS NULL;

ALTER TABLE products ENABLE TRIGGER trg_products_updated;

-- 2. Add loose/unpacked units to stock_batches for partial package handling
ALTER TABLE stock_batches
  ADD COLUMN IF NOT EXISTS loose_units INTEGER DEFAULT 0 CHECK (loose_units >= 0);

-- 3. Extend damage_reports with unit, equivalent packages, financial valuation, and rejection reasons
ALTER TABLE damage_reports
  ADD COLUMN IF NOT EXISTS damage_unit VARCHAR(20) DEFAULT 'package',
  ADD COLUMN IF NOT EXISTS package_equivalent NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS damage_value NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS evidence_url TEXT;

-- Make reason optional in damage_reports
ALTER TABLE damage_reports ALTER COLUMN reason DROP NOT NULL;
ALTER TABLE damage_reports ALTER COLUMN reason SET DEFAULT 'Unspecified';

-- Update stock_movements unit constraint to support Bottle write-offs
ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS chk_stock_movements_unit;
ALTER TABLE stock_movements ADD CONSTRAINT chk_stock_movements_unit CHECK (unit IN ('Crate', 'Dozen', 'Bottle'));

-- Backfill package_equivalent and damage_value for existing damage_reports
UPDATE damage_reports d
SET package_equivalent = d.quantity,
    damage_unit = COALESCE(sb.stock_unit, 'package'),
    damage_value = (d.quantity * sb.unit_cost)
FROM stock_batches sb
WHERE sb.batch_id = d.batch_id
  AND (d.damage_value IS NULL OR d.damage_value = 0);

-- 4. Recreate approve_damage with atomic packaging conversion & loose bottle inventory safety
CREATE OR REPLACE FUNCTION public.approve_damage(
  p_damage_id INTEGER,
  p_approved_by INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_dmg RECORD;
  v_batch RECORD;
  v_prod RECORD;
  v_unit VARCHAR(20);
  v_loss NUMERIC(12,2);
  v_pkg_equiv NUMERIC(12,4);
  v_crates_needed INTEGER := 0;
  v_loose_rem INTEGER := 0;
BEGIN
  -- 1. Lock damage report
  SELECT * INTO v_dmg 
  FROM damage_reports 
  WHERE damage_id = p_damage_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Damage report % not found', p_damage_id;
  END IF;

  IF v_dmg.status != 'pending' THEN
    RAISE EXCEPTION 'Damage report % is not pending (current status: %)', p_damage_id, v_dmg.status;
  END IF;

  -- 2. Lock stock batch
  SELECT * INTO v_batch 
  FROM stock_batches 
  WHERE batch_id = v_dmg.batch_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stock batch % not found', v_dmg.batch_id;
  END IF;

  -- 3. Get product and category packaging info
  SELECT p.*, c.name AS category_name, c.category_unit
  INTO v_prod
  FROM products p
  JOIN categories c ON c.category_id = p.category_id
  WHERE p.product_id = v_dmg.product_id;

  v_unit := v_batch.stock_unit;

  -- 4. Execute deduction based on damage unit (Bottle vs Package)
  IF LOWER(v_dmg.damage_unit) = 'bottle' THEN
    IF v_prod.pieces_per_unit IS NULL OR v_prod.pieces_per_unit <= 0 THEN
      RAISE EXCEPTION 'Product % has no verified bottles-per-package conversion', v_prod.name;
    END IF;

    v_pkg_equiv := ROUND((v_dmg.quantity::NUMERIC / v_prod.pieces_per_unit::NUMERIC), 4);
    v_loss := ROUND((v_batch.unit_cost * v_dmg.quantity::NUMERIC / v_prod.pieces_per_unit::NUMERIC), 2);

    -- Check available physical stock (complete packages * conversion + loose)
    IF ((v_batch.quantity_on_hand * v_prod.pieces_per_unit) + COALESCE(v_batch.loose_units, 0)) < v_dmg.quantity THEN
      RAISE EXCEPTION 'Insufficient stock in batch %: requested % bottles, available % bottles',
        v_batch.batch_id, v_dmg.quantity, ((v_batch.quantity_on_hand * v_prod.pieces_per_unit) + COALESCE(v_batch.loose_units, 0));
    END IF;

    -- If loose bottles already cover the damaged bottles
    IF COALESCE(v_batch.loose_units, 0) >= v_dmg.quantity THEN
      UPDATE stock_batches
      SET loose_units = loose_units - v_dmg.quantity
      WHERE batch_id = v_batch.batch_id;
    ELSE
      -- Need to compromise complete package(s)
      v_crates_needed := CEIL((v_dmg.quantity - COALESCE(v_batch.loose_units, 0))::NUMERIC / v_prod.pieces_per_unit::NUMERIC)::INTEGER;
      
      IF v_batch.quantity_on_hand < v_crates_needed THEN
        RAISE EXCEPTION 'Cannot deduct % bottles: batch only has % full packages', v_dmg.quantity, v_batch.quantity_on_hand;
      END IF;

      -- Calculate remaining loose bottles from opened packages
      v_loose_rem := (COALESCE(v_batch.loose_units, 0) + (v_crates_needed * v_prod.pieces_per_unit)) - v_dmg.quantity;

      UPDATE stock_batches
      SET quantity_on_hand = quantity_on_hand - v_crates_needed,
          loose_units = v_loose_rem
      WHERE batch_id = v_batch.batch_id;
    END IF;

  ELSE
    -- Full package damage (Crate or Dozen)
    IF v_batch.quantity_on_hand < v_dmg.quantity THEN
      RAISE EXCEPTION 'Insufficient stock in batch %: requested % %, available % %',
        v_batch.batch_id, v_dmg.quantity, v_unit, v_batch.quantity_on_hand, v_unit;
    END IF;

    v_pkg_equiv := v_dmg.quantity;
    v_loss := ROUND((v_batch.unit_cost * v_dmg.quantity), 2);

    UPDATE stock_batches
    SET quantity_on_hand = quantity_on_hand - v_dmg.quantity
    WHERE batch_id = v_batch.batch_id;
  END IF;

  -- 5. Record immutable stock movement (map 'package' -> batch stock_unit and 'bottle' -> 'Bottle')
  INSERT INTO stock_movements (
    batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by, unit
  ) VALUES (
    v_dmg.batch_id,
    v_dmg.product_id,
    'damage',
    -v_dmg.quantity,
    p_damage_id,
    'damage_report',
    p_approved_by,
    CASE WHEN LOWER(COALESCE(v_dmg.damage_unit, 'package')) = 'bottle' THEN 'Bottle' ELSE v_unit END
  );

  -- 6. Update damage report record
  UPDATE damage_reports
  SET status = 'approved',
      approved_by = p_approved_by,
      approved_at = NOW(),
      package_equivalent = v_pkg_equiv,
      damage_value = v_loss
  WHERE damage_id = p_damage_id;

  -- 7. Audit log
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    p_approved_by, 
    'APPROVE_DAMAGE', 
    'damage_reports', 
    p_damage_id,
    jsonb_build_object(
      'batch_id', v_dmg.batch_id,
      'product_id', v_dmg.product_id,
      'damage_unit', v_dmg.damage_unit,
      'quantity', v_dmg.quantity,
      'package_equivalent', v_pkg_equiv,
      'damage_value', v_loss
    )
  );
END;
$$;

-- Register migration in _migrations
INSERT INTO _migrations (name)
SELECT '029_damage_management.sql'
WHERE NOT EXISTS (SELECT 1 FROM _migrations WHERE name = '029_damage_management.sql');

COMMIT;
