/**
 * Migration 017: Add image_url to v_pos_catalog view
 * 
 * PURPOSE: Include product images in POS catalog for display
 * 
 * SAFETY: View recreation (no data changes)
 */

BEGIN;

-- Drop existing view
DROP VIEW IF EXISTS v_pos_catalog;

-- Recreate view with image_url
CREATE OR REPLACE VIEW v_pos_catalog AS
SELECT 
  pr.product_id,
  pr.name AS product_name,
  pr.size,
  pr.container,
  pr.image_url,
  b.name AS brand_name,
  c.name AS category_name,
  pr.unit_price,
  COALESCE(SUM(sb.quantity_on_hand), 0) AS available
FROM products pr
JOIN brands b ON b.brand_id = pr.brand_id
JOIN categories c ON c.category_id = pr.category_id
LEFT JOIN stock_batches sb ON sb.product_id = pr.product_id
WHERE pr.is_active = true 
  AND pr.unit_price IS NOT NULL
GROUP BY pr.product_id, pr.name, pr.size, pr.container, pr.image_url, b.name, c.name, pr.unit_price;

INSERT INTO _migrations (name) VALUES ('017_add_image_to_pos_catalog.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
