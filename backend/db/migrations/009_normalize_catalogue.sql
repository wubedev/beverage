-- ============================================================
-- Migration 009: Normalize Catalogue - Categories, Brands, Products
-- ============================================================
-- Purpose: Establish proper normalized relationships between
--          categories, brands, and products using foreign keys
-- Status: TEST ONLY - Do not run on production without approval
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
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 2: Seed Categories (only if they don't exist)
-- ═══════════════════════════════════════════════════════════

INSERT INTO categories (name, description) VALUES
  ('Water', 'Bottled and sparkling water'),
  ('Soft Drinks', 'Carbonated beverages and sodas'),
  ('Juice', 'Fruit juices and nectars')
ON CONFLICT (name) DO NOTHING;

RAISE NOTICE 'Categories seeded (or already exist)';

-- ═══════════════════════════════════════════════════════════
-- STEP 3: Map existing brands to categories and seed new brands
-- ═══════════════════════════════════════════════════════════

-- Get category IDs for reference
DO $$
DECLARE
  water_cat_id INTEGER;
  softdrink_cat_id INTEGER;
  juice_cat_id INTEGER;
BEGIN
  SELECT category_id INTO water_cat_id FROM categories WHERE name = 'Water';
  SELECT category_id INTO softdrink_cat_id FROM categories WHERE name = 'Soft Drinks';
  SELECT category_id INTO juice_cat_id FROM categories WHERE name = 'Juice';

  -- Update existing brands (Eden, Ambo) to Water category
  UPDATE brands SET category_id = water_cat_id WHERE name IN ('Eden', 'Ambo');
  RAISE NOTICE 'Mapped existing brands Eden and Ambo to Water category';

  -- Insert Water brands (preserve existing, add new ones)
  INSERT INTO brands (name, category_id) VALUES
    ('Dega', water_cat_id),
    ('One', water_cat_id),
    ('Delta', water_cat_id)
  ON CONFLICT (name) DO UPDATE SET category_id = EXCLUDED.category_id;

  -- Insert Soft Drinks brands
  INSERT INTO brands (name, category_id) VALUES
    ('Mirinda', softdrink_cat_id),
    ('Coca', softdrink_cat_id)
  ON CONFLICT (name) DO UPDATE SET category_id = EXCLUDED.category_id;

  -- Insert Juice brands
  INSERT INTO brands (name, category_id) VALUES
    ('Alang', juice_cat_id),
    ('KK', juice_cat_id)
  ON CONFLICT (name) DO UPDATE SET category_id = EXCLUDED.category_id;

  RAISE NOTICE 'All brands seeded with correct category relationships';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 4: Seed Soft Drinks products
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
  ON CONFLICT (brand_id, name, COALESCE(size, ''), COALESCE(container, '')) DO NOTHING;

  -- Coca products (no size for soft drinks)
  INSERT INTO products (category_id, brand_id, name, container, unit_price, is_active) VALUES
    (softdrink_cat_id, coca_brand_id, 'Fanta Ananas', 'pet', 50.00, true),
    (softdrink_cat_id, coca_brand_id, 'Fanta Orange', 'pet', 50.00, true),
    (softdrink_cat_id, coca_brand_id, 'Sprite', 'pet', 50.00, true),
    (softdrink_cat_id, coca_brand_id, 'Coca-Cola', 'pet', 50.00, true)
  ON CONFLICT (brand_id, name, COALESCE(size, ''), COALESCE(container, '')) DO NOTHING;

  RAISE NOTICE 'Soft Drinks products seeded';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 5: Add constraints to enforce data integrity
-- ═══════════════════════════════════════════════════════════

-- Make brand_id NOT NULL for brands table's category_id (optional enforcement)
-- We keep it optional for backward compatibility, but encourage setting it

-- Add unique constraint on brand name within a category
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_brands_name_category'
  ) THEN
    ALTER TABLE brands 
      ADD CONSTRAINT uq_brands_name_category 
      UNIQUE (name, category_id);
    RAISE NOTICE 'Added unique constraint on brand name within category';
  END IF;
EXCEPTION
  WHEN duplicate_object THEN 
    RAISE NOTICE 'Unique constraint uq_brands_name_category already exists';
END $$;

-- ═══════════════════════════════════════════════════════════
-- STEP 6: Create validation function and trigger
-- ═══════════════════════════════════════════════════════════
-- This replaces the CHECK constraint approach (which cannot use subqueries)
-- Instead, we use a trigger to validate brand belongs to same category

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
      RAISE EXCEPTION 'Brand (%) does not belong to category (%)', 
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

RAISE NOTICE 'Created validation trigger for product-brand-category relationship';

-- ═══════════════════════════════════════════════════════════
-- STEP 7: Verification queries
-- ═══════════════════════════════════════════════════════════

DO $$
DECLARE
  cat_count INTEGER;
  brand_count INTEGER;
  product_count INTEGER;
  orphan_brands INTEGER;
BEGIN
  SELECT COUNT(*) INTO cat_count FROM categories;
  SELECT COUNT(*) INTO brand_count FROM brands;
  SELECT COUNT(*) INTO product_count FROM products;
  SELECT COUNT(*) INTO orphan_brands FROM brands WHERE category_id IS NULL;

  RAISE NOTICE '========================================';
  RAISE NOTICE 'MIGRATION COMPLETE - VERIFICATION';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Categories: %', cat_count;
  RAISE NOTICE 'Brands: %', brand_count;
  RAISE NOTICE 'Products: %', product_count;
  RAISE NOTICE 'Orphan brands (no category): %', orphan_brands;
  RAISE NOTICE '========================================';
END $$;

-- Show current state
SELECT 
  c.name as category,
  COUNT(DISTINCT b.brand_id) as brand_count,
  COUNT(DISTINCT p.product_id) as product_count
FROM categories c
LEFT JOIN brands b ON b.category_id = c.category_id
LEFT JOIN products p ON p.category_id = c.category_id
GROUP BY c.category_id, c.name
ORDER BY c.name;

COMMIT;

-- ═══════════════════════════════════════════════════════════
-- ROLLBACK SCRIPT (if needed)
-- ═══════════════════════════════════════════════════════════
-- To rollback this migration:
--
-- BEGIN;
-- DROP TRIGGER IF EXISTS trg_validate_product_brand_category ON products;
-- DROP FUNCTION IF EXISTS fn_validate_product_brand_category();
-- ALTER TABLE brands DROP CONSTRAINT IF EXISTS uq_brands_name_category;
-- ALTER TABLE brands DROP COLUMN IF EXISTS category_id;
-- DELETE FROM products WHERE product_id > 2; -- Remove newly added products
-- DELETE FROM brands WHERE brand_id > 2; -- Remove newly added brands
-- DELETE FROM categories WHERE category_id > 1; -- Remove newly added categories
-- COMMIT;
