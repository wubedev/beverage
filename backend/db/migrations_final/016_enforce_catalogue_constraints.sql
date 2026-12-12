/**
 * PROPOSED Migration: Database-level catalogue validation enforcement
 * 
 * STATUS: NOT APPROVED - DO NOT EXECUTE YET
 * 
 * PURPOSE: Add CHECK constraints to enforce size validation rules at database level
 * 
 * CURRENT SITUATION:
 * - Validation exists ONLY in product.service.js (application layer)
 * - Direct database inserts bypass validation
 * - Risk of data inconsistency
 * 
 * THIS MIGRATION ADDS:
 * - CHECK constraint: Water/Juice products MUST have size from approved list
 * - CHECK constraint: Soft Drinks products MUST have NULL size
 * - Trigger function: Validate size on INSERT/UPDATE
 * 
 * VALIDATION RULES:
 * - Water (category_id=1): size IN ('0.25L', '0.5L', '1L', '2L')
 * - Soft Drinks (category_id=12): size IS NULL
 * - Juice (category_id=13): size IN ('0.25L', '0.5L', '1L', '2L')
 */

BEGIN;

-- Step 1: Create validation function
CREATE OR REPLACE FUNCTION fn_validate_product_size()
RETURNS TRIGGER AS $$
DECLARE
  v_category_name TEXT;
BEGIN
  -- Get category name
  SELECT name INTO v_category_name
  FROM categories
  WHERE category_id = NEW.category_id;

  -- Water: size required and must be valid
  IF v_category_name = 'Water' THEN
    IF NEW.size IS NULL OR TRIM(NEW.size) = '' THEN
      RAISE EXCEPTION 'Water products require a size value';
    END IF;
    
    IF NEW.size NOT IN ('0.25L', '0.5L', '1L', '2L') THEN
      RAISE EXCEPTION 'Invalid size "%" for Water. Must be one of: 0.25L, 0.5L, 1L, 2L', NEW.size;
    END IF;
  END IF;

  -- Soft Drinks: size must be NULL
  IF v_category_name = 'Soft Drinks' THEN
    IF NEW.size IS NOT NULL AND TRIM(NEW.size) <> '' THEN
      RAISE EXCEPTION 'Soft Drinks products must not have a size value';
    END IF;
  END IF;

  -- Juice: size required and must be valid
  IF v_category_name = 'Juice' THEN
    IF NEW.size IS NULL OR TRIM(NEW.size) = '' THEN
      RAISE EXCEPTION 'Juice products require a size value';
    END IF;
    
    IF NEW.size NOT IN ('0.25L', '0.5L', '1L', '2L') THEN
      RAISE EXCEPTION 'Invalid size "%" for Juice. Must be one of: 0.25L, 0.5L, 1L, 2L', NEW.size;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Step 2: Create trigger
DROP TRIGGER IF EXISTS trg_validate_product_size ON products;

CREATE TRIGGER trg_validate_product_size
  BEFORE INSERT OR UPDATE ON products
  FOR EACH ROW
  EXECUTE FUNCTION fn_validate_product_size();

-- Step 3: Verify existing products comply (should all pass)
DO $$
DECLARE
  v_invalid_count INTEGER;
BEGIN
  -- Check for Water products without valid size
  SELECT COUNT(*) INTO v_invalid_count
  FROM products p
  JOIN categories c ON c.category_id = p.category_id
  WHERE c.name = 'Water'
    AND (p.size IS NULL OR p.size NOT IN ('0.25L', '0.5L', '1L', '2L'));
  
  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Found % Water products with invalid sizes. Fix before applying migration.', v_invalid_count;
  END IF;

  -- Check for Soft Drinks products with size
  SELECT COUNT(*) INTO v_invalid_count
  FROM products p
  JOIN categories c ON c.category_id = p.category_id
  WHERE c.name = 'Soft Drinks'
    AND p.size IS NOT NULL;
  
  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Found % Soft Drinks products with sizes. Fix before applying migration.', v_invalid_count;
  END IF;

  -- Check for Juice products without valid size
  SELECT COUNT(*) INTO v_invalid_count
  FROM products p
  JOIN categories c ON c.category_id = p.category_id
  WHERE c.name = 'Juice'
    AND (p.size IS NULL OR p.size NOT IN ('0.25L', '0.5L', '1L', '2L'));
  
  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Found % Juice products with invalid sizes. Fix before applying migration.', v_invalid_count;
  END IF;

  RAISE NOTICE 'All existing products comply with size validation rules';
END;
$$;

COMMIT;

/**
 * TESTING INSTRUCTIONS:
 * 
 * 1. Test on wube_db_test first:
 *    psql -U wube_user -d wube_db_test -f db/migrations/PROPOSED_016_enforce_catalogue_constraints.sql
 * 
 * 2. Verify constraint works:
 *    -- Should fail: Water with NULL size
 *    INSERT INTO products (category_id, brand_id, name, size, price, unit_price, is_active, created_by, updated_at)
 *    VALUES (1, 17, 'Test Water', NULL, 10, 10, true, 1, NOW());
 *    
 *    -- Should fail: Soft Drinks with size
 *    INSERT INTO products (category_id, brand_id, name, size, price, unit_price, is_active, created_by, updated_at)
 *    VALUES (12, 20, 'Test Soft Drink', '0.5L', 15, 15, true, 1, NOW());
 *    
 *    -- Should succeed: Water with valid size
 *    INSERT INTO products (category_id, brand_id, name, size, price, unit_price, is_active, created_by, updated_at)
 *    VALUES (1, 17, 'Test Water', '1L', 10, 10, true, 1, NOW());
 * 
 * 3. Only after successful testing, apply to production:
 *    psql -U wube_user -d wube_db -f db/migrations/PROPOSED_016_enforce_catalogue_constraints.sql
 * 
 * ROLLBACK:
 * 
 * DROP TRIGGER IF EXISTS trg_validate_product_size ON products;
 * DROP FUNCTION IF EXISTS fn_validate_product_size();
 */

BEGIN;
INSERT INTO _migrations (name) VALUES ('016_enforce_catalogue_constraints.sql') ON CONFLICT (name) DO NOTHING;
COMMIT;
