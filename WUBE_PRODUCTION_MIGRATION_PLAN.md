# WUBE BEVERAGE — PRODUCTION & FRESH-INSTALL MIGRATION PLAN

**Phase:** Phase 3 — Migration Strategy (Design Complete — Do NOT Run on `wube_db` Without Explicit Cutover Approval)  
**Target Converged Schema:** `wube_db_test` canonical structure (`001–041`) + `expiry_notifications` (`027`)  

---

## 1. MIGRATION HISTORY & CONVERGENCE ARCHITECTURE

Historical drift happened because migrations `009`–`041` diverged between `wube_db` (`19` applied, stopped at `027`) and `wube_db_test` (`27` applied, includes `016, 017, 022–024, 029–041`, skipped `014, 015, 027`). Meanwhile, `backend/db/migrations/` accumulated duplicate prefixes (`005*`, `009*`, `014*`, `025_026*`), hardcoded `wube_db_test` guards (`033, 035, 036, 038–041`), and split `016/017` out into `db/migrations/`.

We **must preserve `_migrations` history** in both `wube_db` and `wube_db_test` without rewriting past history destructively. Therefore, fresh installations and existing production databases will converge using two coordinated tracks validated first on `wube_status_tmp` and `wube_status_clone`:

---

## 2. TRACK A — FRESH INSTALLATIONS (NEW DB / `wube_status_tmp`)

1. **Archive Non-Canonical Historical Scripts (preserve in `backend/db/migrations_archive/`, zero deletion):**
   - Move duplicate/one-off/manual scripts out of the active runner directory: `005_quick_fix.sql`, `009_normalize_catalogue.sql`, `010_normalize_catalogue.sql`, `014_fix_fefo_expired_stock.sql`, `014_fix_fefo_expired_stock_clean.sql`, `018_payment_reconciliation.sql`, `020_reconcile_test_payments.sql`, `025_026_production_deploy_final.sql`, `db/migrations/PROPOSED_016_enforce_catalogue_constraints.sql`.
   - Keep `042_account_recovery_and_security.sql` in `backend/db/migrations_pending/` until Account Recovery (`nodemailer` + routes) is explicitly approved.
2. **Consolidate Missing Active Files into `backend/db/migrations/` (preserving exact filenames recorded in `_migrations`):**
   - Move `db/migrations/016_enforce_catalogue_constraints.sql` and `db/migrations/017_add_image_to_pos_catalog.sql` into `backend/db/migrations/`.
   - Keep `027_expiry_notifications.sql` in `backend/db/migrations/` (`CREATE TABLE IF NOT EXISTS`).
   - Audit and ensure idempotency (`ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE`) on `028_expense_void_and_methods.sql`, `031_customer_address_coords.sql`, `032_extensible_catalogue_management.sql` so no overlap fails when executed after `030`.
3. **Replace Hardcoded `wube_db_test` Locks in `033, 035, 036, 038, 039, 040, 041`:**
   - Replace `IF current_database() <> 'wube_db_test'` with a protective production-safety helper pattern:
     - **Unconditionally allow** `('wube_status_tmp', 'wube_status_clone', 'wube_db_test')`.
     - **Require explicit session approval for any other DB (incl. `wube_db`):** `current_setting('app.allow_prod_migration', true) = 'true'` (preventing accidental execution on `wube_db` while allowing authorized production cutover or fresh staging installs!).
4. **Update `backend/scripts/migrate.js`:** Verify `current_database()`, allow explicit disposable target via CLI/env when authorized, and support setting `app.allow_prod_migration = 'true'` ONLY when intentionally confirmed in production cutover.

---

## 3. TRACK B — EXISTING PRODUCTION INSTALLATION (`wube_db`) CONVERGENCE

Because `wube_db` ALREADY ran `010`, `011`, `012`, `014`, `015`, `025`, `026`, and `027`, blindly running `022`–`041` without reconciling pre-existing constraints and historical records would fail on `products_category_check`, duplicate constraint creations, or missing `032` columns.

### Step-by-Step Safe Production Reconciliation Sequence (Do NOT Execute Until Phase 11 Approval)

1. **Pre-Cutover Verification & Fresh Backup:**
   - Run `pg_dump -Fc` and plain SQL dump right before cutover; confirm restore succeeds in a temporary DB first.
2. **Transactional Pre-Reconciliation Checks inside `wube_db` (Preserving All Live Data):**
   - Verify `current_database() = 'wube_db'`.
   - Record missing already-superseded historical markers or keep `_migrations` intact (never delete existing rows `1..19`).
3. **Apply Missing Canonical Migrations in Exact Dependency Order (preserving `products(1..10)`, `purchases(1..4)`, `sales(1)`, `expenses(1)`, `owner_withdrawals(1)`, `damage_reports(1)`):**
   - **Step B1 (`022`/`023` safe diff):** Safely `DROP CONSTRAINT IF EXISTS products_category_check`, `products_softdrink_needs_brand`, `products_softdrink_no_size`, `DROP INDEX IF EXISTS uq_products_category_brand_name`; confirm `purchase_items.purchase_unit` exists (already exists!) without rewriting `purchase_items(1)` historical `'Crate'` row; ensure `v_pos_catalog`, `v_supplier_debt`, `v_balance_snapshot` are aligned (`CREATE OR REPLACE VIEW`). Do **not** reactivate `product_id=1` (`Eden Water`) or `supplier_id=1` (`Eden Supplier`).
   - **Step B2 (`016`/`017`/`032` catalogue extensibility):** Add `brands.is_active`, `categories.is_active`, `categories.requires_size`, `categories.allowed_sizes`, `categories.default_container` (all with safe `NOT NULL DEFAULT` values matching existing `Water`/`Soft Drinks`/`Juice` categories!), add `uq_categories_lower_name` and `uq_brands_category_lower_name` (`0` duplicates verified in `wube_db`!).
   - **Step B3 (`029` damage management):** Add `products.pieces_per_unit`, `stock_batches.loose_units DEFAULT 0`, `damage_reports` columns (`damage_unit`, `package_equivalent`, `damage_value`, `description`, `rejection_reason`, `evidence_url`), drop `NOT NULL` on `damage_reports.reason`, backfill `damage_reports(1)` `package_equivalent = 4` cleanly, update `approve_damage`.
   - **Step B4 (`030` + `031` online ordering & customer coords):** Add `sales` online/address/coords columns (`is_online DEFAULT false`, `client_order_key`, delivery address/coords), extend `chapa_transactions` (`chapa_reference`, expanded status `CHECK`), extend `deliveries.status` `CHECK` + `UNIQUE (sale_id)` (`0` duplicates verified in `wube_db`!), extend `stock_reservations.status` `CHECK`, update checkout/reservation functions.
   - **Step B5 (`033` financial integrity & views):** Update `quick_sales` columns (`unit_cost DEFAULT 0`, `payment_method DEFAULT 'cash'`, `payment_reference`, `status DEFAULT 'active'`, `product_id`), update `v_low_stock`, `v_supplier_debt`, `v_monthly_pnl`, `v_cash_flow`.
   - **Step B6 (`035` qebele delivery rates):** Add `delivery_rates.is_active`, `origin_qebele DEFAULT 'Qebele 02'`, `fee_per_unit NOT NULL`, `sales.delivery_rate_applied`, and **review with owner whether to seed `Qebele 01..10` default rates in `wube_db`** (`wube_db.delivery_rates` currently has `0` rows).
   - **Step B7 (`036` + `037` chapa & payment reversals):** Add `payments`/`sale_payments` reversal columns (`status DEFAULT 'active'`, `voided_at`, `voided_by`), `chapa_transactions` idempotency/fulfillment columns, update `create_sale_with_payment` / views (**preserving `sales(1)` `amount_paid=1040.00` untouched**).
   - **Step B8 (`038` expense payments & order corrections):** Create `expense_payments`, extend `expenses.payment_method` + `amount_paid` + `payment_status`, backfill `expenses(1)` (`10,000.00` cash -> `amount_paid=10000.00`, `payment_status='paid'`), add `sales` correction/refund columns.
   - **Step B9 (`039` + `040` drivers, order requests & customer updates):** Create `company_drivers`, `order_requests`, `order_customer_updates`, add `deliveries` audit history columns + `sales.transport_option`, plus indexes.
   - **Step B10 (`041` user password lifecycle):** Add `users.must_change_password DEFAULT false`, `users.password_changed_at`, `users.token_version DEFAULT 1` (safe for both existing `users(1, 3)`).
   - **Optional Cleanup Check:** Drop dead legacy `fn_allocate_fefo(uuid, uuid, integer)` overload & empty `test` schema ONLY if verified unused.

---

## 4. TEST PLAN & ROLLBACK STRATEGY

- **Pre-Production Mandatory Proof:** First test Track A on `wube_status_tmp`, restore `wube_db_full_pre_remediation.dump` into a temporary disposable test copy (`postgres`-created if approved) to dry-run Track B end-to-end against real `wube_db` data, and verify `pg_dump --schema-only` parity with `wube_db_test` + `expiry_notifications`.
- **Rollback Strategy on Any Cutover Error:**
  1. Wrap DDL changes in explicit PostgreSQL transactions (`BEGIN ... COMMIT` per migration step) so any failed statement auto-rolls back.
  2. If partial multi-migration cutover must be reverted after commit, restore `C:/Users/HP/wube_external_backups/<cutover_timestamp>/wube_db_full_pre_cutover.dump` cleanly using `pg_restore` under maintenance mode.
