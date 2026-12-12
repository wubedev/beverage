-- Rollback 033: Pre-Gemini Security, Financial Correctness & Business Integrity Fixes

BEGIN;

ALTER TABLE quick_sales DROP COLUMN IF EXISTS unit_cost;

DELETE FROM _migrations WHERE name = '033_pre_gemini_financial_and_integrity_fixes.sql';

COMMIT;
