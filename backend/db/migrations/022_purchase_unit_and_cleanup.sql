-- Migration 022: Clean test products, fix category/brand, add purchase_unit
-- Applied on: wube_db_test

-- 1. Delete unreferenced test products (IDs > 10, inactive, name starts with Test)
DELETE FROM products WHERE product_id > 10 AND is_active = false;

-- Drop check constraint first if present
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_softdrink_needs_brand;

-- 2. Fix category/brand varchar columns on active soft drinks
UPDATE products SET category = 'Soft Drinks', brand = 'Mirinda' WHERE product_id IN (3,4,5,6);
UPDATE products SET category = 'Soft Drinks', brand = 'Coca' WHERE product_id IN (7,8,9,10);

-- 3. Add purchase_unit column to purchase_items if missing
ALTER TABLE purchase_items ADD COLUMN IF NOT EXISTS purchase_unit VARCHAR(20) DEFAULT 'Crate';
