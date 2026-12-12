-- Derived safely from 022_purchase_unit_and_cleanup.sql without modifying existing products rows
BEGIN;
ALTER TABLE purchase_items ADD COLUMN IF NOT EXISTS purchase_unit VARCHAR(20) DEFAULT 'Crate';
INSERT INTO _migrations (name) VALUES ('022_purchase_unit_column.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
