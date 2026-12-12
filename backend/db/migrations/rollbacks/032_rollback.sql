-- Rollback 032: Remove extensible category & brand configuration columns

BEGIN;

DROP INDEX IF EXISTS uq_brands_category_lower_name;
ALTER TABLE brands DROP COLUMN IF EXISTS is_active;

DROP INDEX IF EXISTS uq_categories_lower_name;
ALTER TABLE categories
  DROP COLUMN IF EXISTS default_container,
  DROP COLUMN IF EXISTS allowed_sizes,
  DROP COLUMN IF EXISTS requires_size,
  DROP COLUMN IF EXISTS is_active;

COMMIT;
