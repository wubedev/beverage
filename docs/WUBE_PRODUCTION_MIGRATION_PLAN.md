# BeveraFlow (Wube Beverage) — Production Migration Plan (`028` – `045`)

**Status:** **`READY FOR PRODUCTION DATABASE MIGRATION`** (`D6` data effects **`OWNER APPROVED`**, awaiting explicit **`GO PRODUCTION = YES`**)  
**Target Database:** `wube_db` (verified untouched: `37` public tables, `19` `_migrations` rows ending at `027_expiry_notifications.sql`)  
**Canonical Directory:** `backend/db/migrations_final/` (`37` files, `0/37` SHA-256 mismatches vs `docs/migrations_final_manifest.json`)  
**Rehearsal Proofs:** Both `wube_restore_final` (`46` tables, `20` views, `31` functions, `30` triggers, `0` invalid constraints, `133` indexes, `36` `_migrations` rows) and fresh isolated `wube_status_clone` (`29/29` backend suites, `128/128` tests PASS) upgraded cleanly from `wube_db_pre_cutover_20261212_123213.dump`.

---

## 1. Required Session GUCs & Execution Sequence (`028` – `045`)

- Set both GUCs for the migration processes only (`033`, `035`, `036`, `038–045` enforce both on `wube_db`), then unset:
  ```powershell
  $env:PGOPTIONS = "-c app.allow_migration=true -c app.allow_prod_migration=true -c lock_timeout=10000 -c statement_timeout=300000"
  ```
- Execute sequentially inside each file's own `BEGIN; ... COMMIT;` (`psql -d wube_db -U wube_user -v ON_ERROR_STOP=1 -f backend/db/migrations_final/<file>`, never pass `--single-transaction`):
  `028`, `029`, `030`, `031`, `032` (consolidates `034`), `033`, `035` (`30` `delivery_rates`), `036`, `037`, `038`, `039` (`Seid` & `Biniyam` in `company_drivers`), `040`, `041`, `042`, `043`, `044`, `045` (`sales.stock_deducted_at` backfill on `sale_id = 1`).
- **Pre/Post Safety:** Take fresh pre-cutover `pg_dump -Fc` + TOC check before running; verify `46` tables, `20` views, `31` functions, `30` non-internal triggers (`trg_products_updated` & `trg_carts_updated` `tgenabled='O'`), `0` invalid constraints, `133` indexes, `36` `_migrations` rows, original financial sums (`available_cash=-21560.00`, `supplier_payable=3500.00`, `inventory_value=14900.00` total / `13100.00` active), and take a fresh post-cutover `pg_dump -Fc` immediately after verification.
