# Wube Beverage (BeveraFlow) — Final Production Migration Plan

**Target Database:** `wube_db` (Original Production Database — **STOPPED: `Production migration authorization: NOT GRANTED` — Requires explicit `GO PRODUCTION = YES`**)  
**Canonical Source Directory:** [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) (`37` hash-locked files, `0/37` SHA-256 mismatches vs [migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json))  
**Exact-Backup Fresh Rehearsal Proof (`wube_restore_final`):** Dumped `wube_db` (`wube_db_pre_cutover_20261212_123213.dump`, `241,695` bytes, `517` TOC entries, SHA-256 `9bef1eed5f3d2701cd3e8de23f66e2c39fa16b82c5f90a8fa9bb7e651ee42b84`), restored cleanly into empty `wube_restore_final` (`0/37` table diffs, `13/13` financial matches), and executed all `17` canonical migrations (`028–045`) sequentially with `ON_ERROR_STOP=1` (`46` tables, `20/20` views, `31` functions, `30` triggers, `0` invalid constraints, `133` indexes, `0` non-exempt baseline MD5 diffs). Saved at [fresh_rehearsal_evidence_20261212_123213.json](file:///c:/Users/HP/Downloads/wube/backend/db/backups/fresh_rehearsal_evidence_20261212_123213.json).

---

## 1. Safety Gate & Critical Execution Correction

1. **Authorization Gate:** `Production migration authorization: NOT GRANTED`. Do **NOT** execute any migration or write against `wube_db` until the owner explicitly specifies **`GO PRODUCTION = YES`**.
2. **Transaction & Timeout Safety Rules:** All `17` incremental files (`028–045`) contain explicit `BEGIN;` and `COMMIT;` blocks — run with `psql -v ON_ERROR_STOP=1` and **NEVER** wrap in `--single-transaction`. Set session safety timeouts (`-c lock_timeout=5000 -c statement_timeout=60000`).
3. **Critical GUC Correction vs Older Runbook:** Canonical scripts `033`, `035`, `036`, and `038–045` verify **TWO** PostgreSQL session GUCs whenever `current_database() = 'wube_db'`:
   - `app.allow_migration = 'true'`
   - `app.allow_prod_migration = 'true'`
   Therefore, `PGOPTIONS` MUST be set to:
   ```powershell
   $env:PGOPTIONS = "-c app.allow_migration=true -c app.allow_prod_migration=true -c lock_timeout=5000 -c statement_timeout=60000"
   ```
   Running only `-c app.allow_migration=true` causes `033_pre_gemini_financial_and_integrity_fixes.sql` to abort cleanly with `Production migration refused on wube_db without explicit app.allow_prod_migration=true`.

---

## 2. Exact Incremental Execution Plan (`028` – `045`, `17` Files in Order)

`wube_db` already has `001–015`, `016` (implicit), `017`, `022`, `025`, `026`, `027`. Execute **only** these `17` files sequentially inside strict transactions (`ON_ERROR_STOP=1`):

| Step | Exact Filename (`backend/db/migrations_final/`) | Objects Changed / Created | Expected Effect on Existing `wube_db` Records | Dependencies | Safe on Prod Data? | Rollback Strategy |
|---:|---|---|---|---|---|---|
| 1 | `028_expense_void_and_methods.sql` | `expenses` cols (`status`, `payment_method`, `reference`, `reason`, `voided_*`), index, `v_monthly_pnl`, `v_cash_flow`, `close_month()` | `expenses(1)` preserved (`10,000.00`, `status='active'`, `payment_method='cash'`). | `002`, `003` | **Yes** | Per-tx abort / pre-cutover `pg_restore` |
| 2 | `029_damage_management.sql` | `products.pieces_per_unit`, `stock_batches.loose_units`, `damage_reports` valuation/unit cols (drops `reason NOT NULL`), `chk_stock_movements_unit`, `approve_damage()` | Disables/re-enables **only** `trg_products_updated` in-tx to preserve `products.updated_at`; `damage_reports(1)` (`Broken`, qty `4`, `pending`) preserved & backfilled. | `025` | **Yes** | Per-tx abort / pre-cutover `pg_restore` |
| 3 | `030_online_ordering_enhancements.sql` | `sales` online cols + `uq_sales_retailer_client_key`, `sale_payments` & `stock_reservations` & `chapa_transactions` cols/checks, `deliveries.previous_status`/`status_changed_*`, drops `fn_allocate_fefo(uuid,uuid,int)`, updates `fn_allocate_fefo()`, `void_sale()`, `v_sale_balance`, `v_pos_catalog` | Backfills `sales(1)` `customer_name`/`phone` defaults cleanly (`is_online=false`); `deliveries` has `0` rows so dedup is no-op; `v_pos_catalog` keeps `8` active SKUs. | `025`, `028` | **Yes** | `030_rollback.sql` / pre-cutover `pg_restore` |
| 4 | `031_customer_address_coords.sql` | `sales.delivery_subcity`, `delivery_kebele`, `delivery_house_no`, `delivery_landmark`, `delivery_lat`, `delivery_lng` | Adds nullable delivery address columns on `sales(1)` with no data change. | `030` | **Yes** | `031_rollback.sql` |
| 5 | `032_extensible_catalogue_management.sql` | `categories.requires_size`/`allowed_sizes`/`default_container`, `uq_categories_lower_name`, `brands.is_active`, `uq_brands_category_lower_name`, drops obsolete `products_softdrink_needs_brand` & `uq_products_category_brand_name` | Configures Water/Juice (`requires_size=true`, `0.25L..2L`) & Soft Drinks (`pet`, `glass`); preserves all `9` products (`Eden Water` inactive) & `8` brands. | `025` | **Yes** | `032_rollback.sql` |
| 6 | `033_pre_gemini_financial_and_integrity_fixes.sql` | `quick_sales.unit_cost`, updates `v_low_stock`, `v_supplier_debt`, `v_balance_snapshot`, `v_monthly_pnl`, `v_cash_flow`, `close_month()`, `void_purchase()` | `quick_sales` has `0` rows (backfill no-op); supplier debt totals remain `3,500.00` (no double count). | `028`, `032` | **Yes** | `033_rollback.sql` |
| 7 | `035_qebele_delivery_rates.sql` | `delivery_rates.is_active`, `origin_qebele`, `sales.delivery_rate_applied`, seeds `30` `Qebele 01–10` × 3 category rows | Inserts `30` active delivery rate config rows (`0` existing rows in `delivery_rates` harmed; `Qebele 02 = 0.00`). | `032` | **Yes** | `035_rollback.sql` |
| 8 | `036_pre_deployment_financial_and_integrity_fixes.sql` | `payments.status`/`void_*`, `sale_payments.status`/`void_*`, `quick_sales` void cols, updates `void_sale()`, 6 financial views, `close_month()` | Repairs **only** `sales WHERE status = 'voided'` (`0` rows on `wube_db`); preserves `sales(1)` (`100.00` total / `1,040.00` paid) untouched. | `033` | **Yes** | `036_rollback.sql` |
| 9 | `037_fix_create_sale_with_payment_unit.sql` | Updates `create_sale_with_payment()` to match `category_unit` & `fee_per_unit` | Function definition replacement only; zero data touched. | `026`, `035` | **Yes** | `037_rollback.sql` |
| 10 | `038_financial_cash_and_order_corrections.sql` | `expenses.amount_paid`/`payment_status`, `expense_payments` table + indexes, `sales.order_review_status`/`refund_status`, `v_cash_flow`/`v_balance_snapshot`/`v_dashboard_kpis`, `close_month()` | Sets `expenses(1)` new columns `amount_paid = 10000.00`, `payment_status = 'paid'`; adds `available_cash` (`-21,560.00`) without altering `amount`. | `036` | **Yes** | `038_rollback.sql` |
| 11 | `039_delivery_transport_drivers_and_confirmations.sql` | `sales.transport_option`, `company_drivers` table (seeds `Seid` & `Biniyam`), `deliveries` assignment & customer-confirmation cols | Sets `sales(1)` `transport_option` default; creates `2` active company driver profiles (zero existing `users` altered or deactivated). | `038` | **Yes** | `039_rollback.sql` |
| 12 | `040_order_requests_and_customer_updates.sql` | `order_requests`, `order_customer_updates` tables + unique pending index | `0` online orders exist in `wube_db`; creates empty governance tables safely. | `039` | **Yes** | `040_rollback.sql` |
| 13 | `041_user_password_lifecycle.sql` | `users.must_change_password`, `password_changed_at`, `token_version` | Defaults `must_change_password = false`, `token_version = 1` on `user_id = 1, 3` — preserves active login capability. | `001` | **Yes** | `041_rollback.sql` |
| 14 | `042_account_recovery_and_security.sql` | `8` `users` recovery/verification/lockout cols (`email_verified`, `locked_until`, `failed_login_attempts`, etc.), `uq_users_lower_email`, `account_security_tokens` | Verified `0` duplicate lowercase emails in `wube_db`; `user_id = 1, 3` keep `failed_login_attempts = 0`, `locked_until = NULL`. | `041` | **Yes** | Pre-cutover `pg_restore` |
| 15 | `043_all_authenticated_user_ordering.sql` | Drops `NOT NULL` on `retailer_id` (`carts`, `sales`, `stock_reservations`, `payments`, `order_requests`, `reviews`), adds `user_id`/`customer_user_id`, updates `v_sale_balance` | Disables/re-enables **only** `trg_carts_updated` in-tx; links `carts(1)` `user_id = 3` (`retailer_id = 6`) preserving `carts.updated_at`. | `040`, `042` | **Yes** | Pre-cutover `pg_restore` |
| 16 | `044_reconcile_qebele_delivery_rates.sql` | `categories.is_active`, `delivery_rates.fee_per_unit DEFAULT 0`, `sales.delivery_rate_applied`, idempotent `ON CONFLICT DO NOTHING` seed | Idempotent safeguard confirming all `3` active categories × `Qebele 01–10` = `30` active rate rows exist cleanly. | `035` | **Yes** | Idempotent; pre-cutover `pg_restore` |
| 17 | `045_order_lifecycle_returns_and_reservation_hardening.sql` | `deliveries` & `sales` (`stock_deducted_at`, `delivery_details_confirmed`), `stock_reservations.is_confirmed`, `stock_movements` release check, `customer_addresses`, `order_returns`, `order_return_items`, `order_status_history` | Marks `sales(1)` (`completed`) with `stock_deducted_at = created_at` without touching stock movements/batches; creates return & history tables empty. | `043` | **Yes** | Pre-cutover `pg_restore` |

*(Note: `034` does not exist as a standalone file because its catalog changes were consolidated into `032_extensible_catalogue_management.sql`.)*

---

## 3. Manual / Optional Post-Migration Reconciliation Notes

1. **`_migrations` metadata for `016`:** `wube_db` already has `fn_validate_product_size` / `trg_validate_product_size` active on `products`, though `016_enforce_catalogue_constraints.sql` is absent from `wube_db._migrations`. After running `028–045`, `wube_db._migrations` will match `wube_rehearsal` (`36` rows). No DML on `016` is required unless explicit registry symmetry with `wube_status_zero` (`37` rows) is desired (`INSERT INTO _migrations (name) VALUES ('016_enforce_catalogue_constraints.sql') ON CONFLICT DO NOTHING;`).
2. **`delivery_rates.fee_per_unit` nullability (`wube_rehearsal` vs `wube_status_zero`):** `044` sets `DEFAULT 0` and backfills `NULL`s, leaving `fee_per_unit` technically nullable (whereas `wube_status_zero` created it `NOT NULL` with `chk_delivery_rates_unit_fee CHECK (fee_per_unit >= 0)`). All `30` seeded rows have non-null `fee_per_unit >= 0`; keeping hash-locked `migrations_final/` unchanged preserves exact rehearsal parity (`585` constraints). Optionally, after cutover, the owner may tighten `ALTER TABLE delivery_rates ALTER COLUMN fee_per_unit SET NOT NULL;`.
3. **Pre-cutover Runbook Sync:** Ensure [PRODUCTION_RUNBOOK.md](file:///c:/Users/HP/Downloads/wube/docs/PRODUCTION_RUNBOOK.md) uses `-c app.allow_migration=true -c app.allow_prod_migration=true` when executing Step 8.3.

---

## 4. Backup, Cutover Execution & Rollback Procedure

### A. Pre-Migration Mandatory Backup & Restore Check (Once `GO PRODUCTION` Is Given)
```powershell
# 1. Confirm zero active app sessions and confirm identities
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT current_database(), current_user;"
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT COUNT(*) AS sessions FROM pg_stat_activity WHERE datname = 'wube_db' AND pid <> pg_backend_pid();"
psql -v ON_ERROR_STOP=1 -d wube_restore_final -c "SELECT current_database(), (SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public') AS tables;"

# 2. Take fresh pre-cutover dump & prove restore into wube_restore_final BEFORE altering wube_db
$ts = Get-Date -Format "yyyy-MM-dd_HHmmss"
$dumpFile = "backend/db/backups/wube_db_pre_cutover_$ts.dump"
pg_dump -Fc -d wube_db -f $dumpFile
pg_restore --list $dumpFile | Out-Null
pg_restore --no-owner --no-privileges -v -d wube_restore_final $dumpFile
```

### B. Sequential Migration Execution on `wube_db`
```powershell
$env:PGOPTIONS = "-c app.allow_migration=true -c app.allow_prod_migration=true"
$migrations = @(
  "028_expense_void_and_methods.sql",
  "029_damage_management.sql",
  "030_online_ordering_enhancements.sql",
  "031_customer_address_coords.sql",
  "032_extensible_catalogue_management.sql",
  "033_pre_gemini_financial_and_integrity_fixes.sql",
  "035_qebele_delivery_rates.sql",
  "036_pre_deployment_financial_and_integrity_fixes.sql",
  "037_fix_create_sale_with_payment_unit.sql",
  "038_financial_cash_and_order_corrections.sql",
  "039_delivery_transport_drivers_and_confirmations.sql",
  "040_order_requests_and_customer_updates.sql",
  "041_user_password_lifecycle.sql",
  "042_account_recovery_and_security.sql",
  "043_all_authenticated_user_ordering.sql",
  "044_reconcile_qebele_delivery_rates.sql",
  "045_order_lifecycle_returns_and_reservation_hardening.sql"
)
foreach ($m in $migrations) {
  psql -v ON_ERROR_STOP=1 -d wube_db -f "backend/db/migrations_final/$m"
  if ($LASTEXITCODE -ne 0) { throw "Migration halted at $m — restore or inspect immediately!" }
}
```

### C. Failure Handling & Owner-Approved Recovery Procedure
1. On **any** migration failure during cutover: stop immediately, run `Remove-Item Env:PGOPTIONS -ErrorAction SilentlyContinue`, do **not** run remaining migrations, do **not** retry blindly, and do **not** automatically drop or restore over `wube_db`. Preserve logs and exact migration number reached.
2. Recovery requires a separate owner-approved recovery plan: restore `$dumpFile` into a **new disposable database** first and verify it before taking any corrective action on `wube_db`. Never overwrite `wube_db_test`, `beverage_db`, or `beverage_test`.

---

## 5. Post-Migration Verification SQL (Must Pass 100% on `wube_db`)

```sql
-- 1. Verify database & object counts (expected: 46 tables, 20 views, 31 functions, 30 triggers, 0 invalid constraints)
SELECT current_database(), current_user,
  (SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public') AS tables,
  (SELECT COUNT(*) FROM pg_views WHERE schemaname = 'public') AS views,
  (SELECT COUNT(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public') AS functions,
  (SELECT COUNT(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal) AS triggers,
  (SELECT COUNT(*) FROM pg_constraint con JOIN pg_class r ON r.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = r.relnamespace WHERE ns.nspname = 'public' AND NOT con.convalidated) AS invalid_constraints;

-- 2. Confirm trg_products_updated and trg_carts_updated are enabled ('O')
SELECT tgname, tgrelid::regclass::text AS table_name, tgenabled
FROM pg_trigger
WHERE NOT tgisinternal AND tgname IN ('trg_products_updated', 'trg_carts_updated')
ORDER BY tgname;

-- 3. Confirm _migrations reaches 045 (36 rows) and delivery_rates has 30 active Qebele rows
SELECT COUNT(*) AS migration_rows, MAX(id) AS max_id FROM _migrations;
SELECT zone, COUNT(*) AS categories, MIN(fee_per_unit) AS min_fee, MAX(fee_per_unit) AS max_fee
FROM delivery_rates WHERE is_active = true GROUP BY zone ORDER BY zone;

-- 4. Confirm historical totals, user login readiness, and zero double-counting
SELECT
  (SELECT SUM(total_cost)::numeric(14,2) FROM purchases) AS purchases_total,
  (SELECT SUM(amount)::numeric(14,2) FROM supplier_payments) AS supplier_paid,
  (SELECT SUM(total_debt)::numeric(14,2) FROM v_supplier_debt) AS view_supplier_debt,
  (SELECT SUM(quantity_on_hand * unit_cost)::numeric(14,2) FROM stock_batches) AS stock_value,
  (SELECT available_cash FROM v_balance_snapshot) AS available_cash,
  (SELECT COUNT(*) FROM users WHERE user_id IN (1, 3) AND is_active = true AND failed_login_attempts = 0 AND locked_until IS NULL) AS active_users_ok;
```
