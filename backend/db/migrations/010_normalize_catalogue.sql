-- ============================================================
-- Migration 010: Normalize Catalogue - Categories, Brands, Products
-- ============================================================
-- Purpose: Establish proper normalized relationships between
--          categories, brands, and products using foreign keys
-- Status: READY FOR TESTING - Do not run on production without approval
-- ============================================================
-- 
-- IMPORTANT NOTES:
-- - Eden Water (product_id=1) has historical references (purchases, sales, stock)
--   It will be marked INACTIVE but preserved for historical accuracy
-- - Ambo (product_id=2) has NO references and will be deleted
-- - Eden and Ambo brands will be deleted after products are handled
-- ============================================================

BEGIN;

-- ═══════════════════════════════════════════════════════════
-- STEP 1: Add category_id to brands table
-- ═══════════════════════════════════════════════════════════

-- Add column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'brands' AND column_name = 'category_id'
  ) THEN
    ALTER TABLE brands 
      ADD COLUMN category_id INTEGER REFERENCES categories(category_id);
    
    RAISE NOTICE 'Added category_id column to brands table';
  ELSE
    RAISE NOTICE 'category_id column already exists in brands table';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 2: Seed Categories (only if they don't exist)
-- ═══════════════════════════════════════════════════════════

INSERT INTO categories (name, description) VALUES
  ('Water', 'Bottled and sparkling water'),
  ('Soft Drinks', 'Carbonated beverages and sodas'),
  ('Juice', 'Fruit juices and nectars')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

-- Get category IDs for use in subsequent steps
DO $$
DECLARE
  water_cat_id INTEGER;
  softdrink_cat_id INTEGER;
  juice_cat_id INTEGER;
BEGIN
  SELECT category_id INTO water_cat_id FROM categories WHERE name = 'Water';
  SELECT category_id INTO softdrink_cat_id FROM categories WHERE name = 'Soft Drinks';
  SELECT category_id INTO juice_cat_id FROM categories WHERE name = 'Juice';

  RAISE NOTICE 'Categories seeded - Water: %, Soft Drinks: %, Juice: %', 
    water_cat_id, softdrink_cat_id, juice_cat_id;
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 3: Handle Eden and Ambo products/brands
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  eden_product_id INTEGER;
  eden_brand_id INTEGER;
  ambo_product_id INTEGER;
  ambo_brand_id INTEGER;
  has_eden_refs BOOLEAN;
  has_ambo_refs BOOLEAN;
BEGIN
  -- Check for Eden Water product and its references
  SELECT product_id INTO eden_product_id FROM products WHERE name ILIKE '%eden%' LIMIT 1;
  SELECT brand_id INTO eden_brand_id FROM brands WHERE name = 'Eden';
  
  IF eden_product_id IS NOT NULL THEN
    -- Check if Eden has historical references
    SELECT EXISTS(
      SELECT 1 FROM purchase_items WHERE product_id = eden_product_id
      UNION
      SELECT 1 FROM sale_items WHERE product_id = eden_product_id
      UNION
      SELECT 1 FROM stock_batches WHERE product_id = eden_product_id
      UNION
      SELECT 1 FROM stock_movements WHERE product_id = eden_product_id
    ) INTO has_eden_refs;
    
    IF has_eden_refs THEN
      -- Eden has historical references - mark as INACTIVE but preserve
      UPDATE products 
      SET is_active = false, active = false 
      WHERE product_id = eden_product_id;
      
      RAISE NOTICE 'Eden Water (product_id=%) marked INACTIVE (has historical references)', eden_product_id;
    ELSE
      -- No references - can be deleted
      DELETE FROM products WHERE product_id = eden_product_id;
      RAISE NOTICE 'Eden Water (product_id=%) deleted (no references)', eden_product_id;
    END IF;
  END IF;

  -- Check for Ambo product and its references
  SELECT product_id INTO ambo_product_id FROM products WHERE name ILIKE '%ambo%' LIMIT 1;
  SELECT brand_id INTO ambo_brand_id FROM brands WHERE name = 'Ambo';
  
  IF ambo_product_id IS NOT NULL THEN
    -- Check if Ambo has historical references
    SELECT EXISTS(
      SELECT 1 FROM purchase_items WHERE product_id = ambo_product_id
      UNION
      SELECT 1 FROM sale_items WHERE product_id = ambo_product_id
      UNION
      SELECT 1 FROM stock_batches WHERE product_id = ambo_product_id
      UNION
      SELECT 1 FROM stock_movements WHERE product_id = ambo_product_id
    ) INTO has_ambo_refs;
    
    IF has_ambo_refs THEN
      -- Ambo has historical references - mark as INACTIVE but preserve
      UPDATE products 
      SET is_active = false, active = false 
      WHERE product_id = ambo_product_id;
      
      RAISE NOTICE 'Ambo (product_id=%) marked INACTIVE (has historical references)', ambo_product_id;
    ELSE
      -- No references - can be deleted
      DELETE FROM products WHERE product_id = ambo_product_id;
      RAISE NOTICE 'Ambo (product_id=%) deleted (no references)', ambo_product_id;
    END IF;
  END IF;

  -- Delete Eden and Ambo brands only if they have NO products at all
  -- (If they have inactive products, we must preserve the brand for foreign key integrity)
  IF eden_brand_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM products WHERE brand_id = eden_brand_id
  ) THEN
    DELETE FROM brands WHERE brand_id = eden_brand_id;
    RAISE NOTICE 'Eden brand (brand_id=%) deleted (no products)', eden_brand_id;
  ELSE
    RAISE NOTICE 'Eden brand (brand_id=%) preserved (has products)', eden_brand_id;
  END IF;

  IF ambo_brand_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM products WHERE brand_id = ambo_brand_id
  ) THEN
    DELETE FROM brands WHERE brand_id = ambo_brand_id;
    RAISE NOTICE 'Ambo brand (brand_id=%) deleted (no products)', ambo_brand_id;
  ELSE
    RAISE NOTICE 'Ambo brand (brand_id=%) preserved (has products)', ambo_brand_id;
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 4: Seed Water brands (Dega, One, Delta)
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  water_cat_id INTEGER;
BEGIN
  SELECT category_id INTO water_cat_id FROM categories WHERE name = 'Water';

  -- Insert Water brands if they don't exist
  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'Dega') THEN
    INSERT INTO brands (name, category_id) VALUES ('Dega', water_cat_id);
  ELSE
    UPDATE brands SET category_id = water_cat_id WHERE name = 'Dega';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'One') THEN
    INSERT INTO brands (name, category_id) VALUES ('One', water_cat_id);
  ELSE
    UPDATE brands SET category_id = water_cat_id WHERE name = 'One';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'Delta') THEN
    INSERT INTO brands (name, category_id) VALUES ('Delta', water_cat_id);
  ELSE
    UPDATE brands SET category_id = water_cat_id WHERE name = 'Delta';
  END IF;

  RAISE NOTICE 'Water brands seeded: Dega, One, Delta';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 5: Seed Soft Drinks brands (Mirinda, Coca)
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  softdrink_cat_id INTEGER;
BEGIN
  SELECT category_id INTO softdrink_cat_id FROM categories WHERE name = 'Soft Drinks';

  -- Insert Soft Drinks brands if they don't exist
  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'Mirinda') THEN
    INSERT INTO brands (name, category_id) VALUES ('Mirinda', softdrink_cat_id);
  ELSE
    UPDATE brands SET category_id = softdrink_cat_id WHERE name = 'Mirinda';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'Coca') THEN
    INSERT INTO brands (name, category_id) VALUES ('Coca', softdrink_cat_id);
  ELSE
    UPDATE brands SET category_id = softdrink_cat_id WHERE name = 'Coca';
  END IF;

  RAISE NOTICE 'Soft Drinks brands seeded: Mirinda, Coca';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 6: Seed Juice brands (Alang, KK)
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  juice_cat_id INTEGER;
BEGIN
  SELECT category_id INTO juice_cat_id FROM categories WHERE name = 'Juice';

  -- Insert Juice brands if they don't exist
  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'Alang') THEN
    INSERT INTO brands (name, category_id) VALUES ('Alang', juice_cat_id);
  ELSE
    UPDATE brands SET category_id = juice_cat_id WHERE name = 'Alang';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM brands WHERE name = 'KK') THEN
    INSERT INTO brands (name, category_id) VALUES ('KK', juice_cat_id);
  ELSE
    UPDATE brands SET category_id = juice_cat_id WHERE name = 'KK';
  END IF;

  RAISE NOTICE 'Juice brands seeded: Alang, KK';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 7: Seed Soft Drinks products
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  softdrink_cat_id INTEGER;
  mirinda_brand_id INTEGER;
  coca_brand_id INTEGER;
BEGIN
  SELECT category_id INTO softdrink_cat_id FROM categories WHERE name = 'Soft Drinks';
  SELECT brand_id INTO mirinda_brand_id FROM brands WHERE name = 'Mirinda';
  SELECT brand_id INTO coca_brand_id FROM brands WHERE name = 'Coca';

  -- Mirinda products (no size for soft drinks)
  INSERT INTO products (category_id, brand_id, name, container, unit_price, is_active) VALUES
    (softdrink_cat_id, mirinda_brand_id, 'Apple', 'pet', 50.00, true),
    (softdrink_cat_id, mirinda_brand_id, '7Up', 'pet', 50.00, true),
    (softdrink_cat_id, mirinda_brand_id, 'Pepsi', 'pet', 50.00, true),
    (softdrink_cat_id, mirinda_brand_id, 'Mirinda Orange', 'pet', 50.00, true)
  ON CONFLICT (brand_id, name, size, container) DO NOTHING;

  -- Coca products (no size for soft drinks)
  INSERT INTO products (category_id, brand_id, name, container, unit_price, is_active) VALUES
    (softdrink_cat_id, coca_brand_id, 'Fanta Ananas', 'pet', 50.00, true),
    (softdrink_cat_id, coca_brand_id, 'Fanta Orange', 'pet', 50.00, true),
    (softdrink_cat_id, coca_brand_id, 'Sprite', 'pet', 50.00, true),
    (softdrink_cat_id, coca_brand_id, 'Coca-Cola', 'pet', 50.00, true)
  ON CONFLICT (brand_id, name, size, container) DO NOTHING;

  RAISE NOTICE 'Soft Drinks products seeded (8 products under Mirinda and Coca)';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 8: Add constraints to enforce data integrity
-- ═══════════════════════════════════════════════════════════

-- Add unique constraint on brand name within a category
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_brands_name_category'
  ) THEN
    ALTER TABLE brands 
      ADD CONSTRAINT uq_brands_name_category 
      UNIQUE (name, category_id);
    RAISE NOTICE 'Added unique constraint on (brand name, category_id)';
  ELSE
    RAISE NOTICE 'Unique constraint uq_brands_name_category already exists';
  END IF;
EXCEPTION
  WHEN duplicate_object THEN 
    RAISE NOTICE 'Unique constraint uq_brands_name_category already exists';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 9: Create validation function and trigger
-- ═══════════════════════════════════════════════════════════
-- This validates that a product's brand belongs to the same category
-- Uses trigger instead of CHECK constraint (which cannot have subqueries)

CREATE OR REPLACE FUNCTION fn_validate_product_brand_category()
RETURNS TRIGGER AS $$
DECLARE
  brand_cat_id INTEGER;
BEGIN
  -- Only validate if both category_id and brand_id are set
  IF NEW.category_id IS NOT NULL AND NEW.brand_id IS NOT NULL THEN
    -- Get the category_id from the brand
    SELECT category_id INTO brand_cat_id 
    FROM brands 
    WHERE brand_id = NEW.brand_id;

    -- Check if brand's category matches product's category
    IF brand_cat_id IS NOT NULL AND brand_cat_id != NEW.category_id THEN
      RAISE EXCEPTION 'Brand (ID:%) does not belong to category (ID:%)', 
        NEW.brand_id, NEW.category_id
        USING HINT = 'Select a brand that belongs to the chosen category';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop trigger if exists and recreate
DROP TRIGGER IF EXISTS trg_validate_product_brand_category ON products;

CREATE TRIGGER trg_validate_product_brand_category
  BEFORE INSERT OR UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION fn_validate_product_brand_category();

DO $$
BEGIN
  RAISE NOTICE 'Created validation trigger for product-brand-category relationship';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 10: Verification queries
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  cat_count INTEGER;
  brand_count INTEGER;
  product_count INTEGER;
  active_product_count INTEGER;
  inactive_product_count INTEGER;
  orphan_brands INTEGER;
BEGIN
  SELECT COUNT(*) INTO cat_count FROM categories;
  SELECT COUNT(*) INTO brand_count FROM brands;
  SELECT COUNT(*) INTO product_count FROM products;
  SELECT COUNT(*) INTO active_product_count FROM products WHERE is_active = true;
  SELECT COUNT(*) INTO inactive_product_count FROM products WHERE is_active = false;
  SELECT COUNT(*) INTO orphan_brands FROM brands WHERE category_id IS NULL;

  RAISE NOTICE '========================================';
  RAISE NOTICE 'MIGRATION 010 COMPLETE - VERIFICATION';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Categories: %', cat_count;
  RAISE NOTICE 'Brands: %', brand_count;
  RAISE NOTICE 'Active Products: %', active_product_count;
  RAISE NOTICE 'Inactive Products: %', inactive_product_count;
  RAISE NOTICE 'Total Products: %', product_count;
  RAISE NOTICE 'Orphan brands (no category): %', orphan_brands;
  RAISE NOTICE '========================================';
END $$;

-- Show catalogue structure
SELECT 
  c.name as category,
  COUNT(DISTINCT b.brand_id) as brand_count,
  COUNT(DISTINCT CASE WHEN p.is_active THEN p.product_id END) as active_products,
  COUNT(DISTINCT CASE WHEN NOT p.is_active THEN p.product_id END) as inactive_products
FROM categories c
LEFT JOIN brands b ON b.category_id = c.category_id
LEFT JOIN products p ON p.category_id = c.category_id
GROUP BY c.category_id, c.name
ORDER BY c.name;

-- Show all brands with their categories
SELECT 
  c.name as category,
  b.name as brand,
  COUNT(p.product_id) as product_count
FROM brands b
JOIN categories c ON c.category_id = b.category_id
LEFT JOIN products p ON p.brand_id = b.brand_id AND p.is_active = true
GROUP BY c.name, b.brand_id, b.name
ORDER BY c.name, b.name;

COMMIT;

-- ═══════════════════════════════════════════════════════════
-- ROLLBACK SCRIPT (if needed)
-- ═══════════════════════════════════════════════════════════
-- To rollback this migration:
--
-- BEGIN;
-- 
-- -- 1. Remove trigger and function
-- DROP TRIGGER IF EXISTS trg_validate_product_brand_category ON products;
-- DROP FUNCTION IF EXISTS fn_validate_product_brand_category();
-- 
-- -- 2. Remove constraints
-- ALTER TABLE brands DROP CONSTRAINT IF EXISTS uq_brands_name_category;
-- 
-- -- 3. Remove newly added products (IDs will vary - check first!)
-- -- DELETE FROM products WHERE product_id > 2 AND is_active = true;
-- 
-- -- 4. Reactivate Eden Water if it was deactivated
-- -- UPDATE products SET is_active = true, active = true WHERE name ILIKE '%eden%';
-- 
-- -- 5. Remove newly added brands
-- DELETE FROM brands WHERE name IN ('Dega', 'One', 'Delta', 'Mirinda', 'Coca', 'Alang', 'KK');
-- 
-- -- 6. Remove category_id column from brands
-- ALTER TABLE brands DROP COLUMN IF EXISTS category_id;
-- 
-- -- 7. Remove newly added categories (only if no products reference them)
-- DELETE FROM categories WHERE name IN ('Soft Drinks', 'Juice');
-- 
-- COMMIT;
-- 
-- ═══════════════════════════════════════════════════════════
