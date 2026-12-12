-- Migration 032: Extensible Category & Brand Configuration
-- Target DB: wube_db_test ONLY

BEGIN;

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS requires_size BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allowed_sizes TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS default_container VARCHAR(20) NOT NULL DEFAULT 'pet';

-- Backfill existing Water, Juice, and Soft Drinks rules cleanly
UPDATE categories
SET requires_size = true,
    allowed_sizes = ARRAY['0.25L', '0.5L', '1L', '2L'],
    default_container = 'pet',
    category_unit = 'Dozen'
WHERE LOWER(TRIM(name)) IN ('water', 'juice');

UPDATE categories
SET requires_size = false,
    allowed_sizes = ARRAY[]::text[],
    default_container = 'glass',
    category_unit = 'Crate'
WHERE LOWER(TRIM(name)) = 'soft drinks';

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_lower_name
  ON categories (LOWER(TRIM(name)));

ALTER TABLE brands
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_brands_category_lower_name
  ON brands (COALESCE(category_id, 0), LOWER(TRIM(name)));

-- Replace legacy hardcoded 3-category CHECK constraints with FK + DB-driven category config validation
ALTER TABLE products
  DROP CONSTRAINT IF EXISTS products_category_check,
  DROP CONSTRAINT IF EXISTS products_softdrink_no_size;

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_softdrink_needs_brand;
DROP INDEX IF EXISTS uq_products_category_brand_name;

INSERT INTO _migrations (name) VALUES ('032_extensible_catalogue_management.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
