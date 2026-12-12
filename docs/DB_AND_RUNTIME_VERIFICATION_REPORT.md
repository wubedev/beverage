# WUBE BEVERAGE — DATABASE & RUNTIME VERIFICATION REPORT

**Mode:** Verification-Only Audit (zero edits to application source code, migration files, `.env`, packages, or database permissions)  
**Target Environment Checked:** PostgreSQL 18.7 (`localhost:5432`) via `postgres` system catalog  
**Existing Non-Template Databases Found:** `beverage_db`, `beverage_test`, `postgres`, `wube_db`, `wube_db_test`  
**Permitted Disposable Databases:** `wube_status_tmp` (**DOES NOT EXIST**), `wube_status_clone` (**DOES NOT EXIST**)  
**Forbidden Databases (`wube_db`, `wube_db_test`):** **UNTOUCHED** (not migrated, modified, seeded, truncated, or dropped)

---

## EXECUTIVE GATE SUMMARY

Because neither `wube_status_tmp` nor `wube_status_clone` exists on the PostgreSQL server (`database "wube_status_tmp" does not exist`; `database "wube_status_clone" does not exist`) and the configured DB user lacks `CREATEDB` (`permission denied to create database`), all live database-mutating steps in **Tasks A.5–7, B.1–4, C, D, and E runtime execution** **aborted cleanly** under the strict rule:
> *Stop if the database is not one of the two permitted databases.*

Every static audit step across migrations, schema-clone fixture requirements, SQL test dependencies, backend suite database guards, and `golden-month.manual.js` + `golden-month.test.js` Git history **did** complete and is recorded below with exact `file:line` and command evidence.

---

## 1. TASK A — MIGRATION VERIFICATION RESULTS

### Live Execution Result on `wube_status_tmp`
- **Connection / DB Check:** `CHECK_ERROR: database "wube_status_tmp" does not exist` -> **ABORTED BEFORE RUNNING `migrate.js`**.
- **Preceding Successful Migrations Executed in `wube_status_tmp`:** `0` (`NOT EXECUTED`).
- **Predicted First Hard Runtime Failure (if `wube_status_tmp` existed):** Even if early duplicate/missing-table errors in `005`–`025` were passed or skipped, `backend/scripts/migrate.js` executes `backend/db/migrations/*.sql` in strict lexicographical order and would hit hardcoded `wube_db_test` guards starting at `033_pre_gemini_financial_and_integrity_fixes.sql:6-7` (`RAISE EXCEPTION 'Migration 033 is restricted to wube_db_test (connected: %)', current_database()`).

### Static Inspection of Migration Directories
1. **Two Separate Migration Directories Exist:**
   - Primary directory read by `backend/scripts/migrate.js`: `backend/db/migrations/` (**`41` `.sql` files**).
   - Secondary directory **ignored** by `backend/scripts/migrate.js`: `db/migrations/` (**`3` `.sql` files** — `016_enforce_catalogue_constraints.sql`, `017_add_image_to_pos_catalog.sql`, `PROPOSED_016_enforce_catalogue_constraints.sql`), even though `016` and `017` appear in `wube_db_test._migrations`.
2. **Duplicate & Conflicting Migration Prefixes:**
   - `005`: `005_quick_fix.sql` AND `005_quick_transactions.sql` (both create `quick_purchases` / `quick_sales` with conflicting `size` `NULL`/`NOT NULL` constraints).
   - `009`: `009_normalize_catalogue.sql` AND `009_partial_payments.sql`.
   - `010`: `010_normalize_catalogue.sql` overlaps `009_normalize_catalogue.sql`.
   - `014`: `014_fix_fefo_expired_stock.sql` AND `014_fix_fefo_expired_stock_clean.sql` (both redefine `fn_allocate_fefo`).
   - `025` / `026`: `025_026_production_deploy_final.sql` (explicitly marked `Target: wube_db ONLY`) conflicts/overlaps with `025_category_unit_architecture.sql` and `026_retailer_activation_status.sql`.
3. **Missing Numbers & Ordering Problems:**
   - Missing numeric prefixes in `backend/db/migrations/`: `013`, `016`, `017`, `034`.
   - Lexicographical sort places `025_026_production_deploy_final.sql` **before** `025_category_unit_architecture.sql`, and `009_normalize_catalogue.sql` **before** `009_partial_payments.sql`.
4. **Unregistered Migrations (Present in `backend/db/migrations/`, Absent from `wube_db_test._migrations`):**
   - `27` rows applied in `wube_db_test._migrations` (`id=1..28`, `id=21` missing) vs `41` files in `backend/db/migrations/`.
   - **16 unapplied/unregistered files in `backend/db/migrations/`:** `009_normalize_catalogue.sql`, `010_normalize_catalogue.sql`, `011_supplier_phone_unique.sql`, `012_db_functions.sql` *(functions present in DB without `_migrations` row)*, `014_fix_fefo_expired_stock.sql`, `014_fix_fefo_expired_stock_clean.sql`, `015_fix_inactive_product_protection.sql`, `018_payment_reconciliation.sql`, `019_fix_supplier_debt_view.sql`, `020_reconcile_test_payments.sql`, `021_sync_initial_sale_payments.sql`, `025_026_production_deploy_final.sql`, `027_expiry_notifications.sql` *(table `expiry_notifications` missing in `wube_db_test`)*, `028_expense_void_and_methods.sql`, `031_customer_address_coords.sql`, `032_extensible_catalogue_management.sql`, and `042_account_recovery_and_security.sql` *(marked `PREPARED - DO NOT APPLY WITHOUT EXPLICIT APPROVAL`)*.
5. **Hardcoded `current_database()` Restrictions (`7` migrations):**
   - `033_pre_gemini_financial_and_integrity_fixes.sql:6-7` (`<> 'wube_db_test'`)
   - `035_qebele_delivery_rates.sql:6-7` (`<> 'wube_db_test'`)
   - `036_pre_deployment_financial_and_integrity_fixes.sql:9-10` (`<> 'wube_db_test'`)
   - `038_financial_cash_and_order_corrections.sql:6-7` (`<> 'wube_db_test'`)
   - `039_delivery_transport_drivers_and_confirmations.sql:6-7` (`<> 'wube_db_test'`)
   - `040_order_requests_and_customer_updates.sql:6-7` (`<> 'wube_db_test'`)
   - `041_user_password_lifecycle.sql:6-7` (`<> 'wube_db_test'`)

---

## 2. TASK B — EXISTING SCHEMA CLONE (`wube_status_clone`) RESULTS

- **Live Restore Result:** **ABORTED / NOT RUN** because `wube_status_clone` does not exist (`database "wube_status_clone" does not exist`) and DB role lacks `CREATEDB`. No `pg_dump` or restore ran.
- **Fixture Requirements Identified for Integration Tests on a Schema-Only Clone:**
  An empty schema-only clone of `wube_db_test` is **NOT** sufficient to run the integration suite — source inspection shows tests query pre-seeded rows that would be empty in a schema-only restore:
  1. **Active Admin / Manager User:** `online-concurrency-financial.test.js:35` (`SELECT user_id FROM users WHERE role = 'admin' AND is_active = true LIMIT 1`), `chapa-v2-contract.test.js:34-36` (`Need active admin/manager user`), `pos-payment-sync.test.js:33`.
  2. **Pre-seeded Categories (`Water`, `Soft Drinks`, `Juice`) & Category IDs `1, 12, 13`:** Required by `online-concurrency-financial.test.js:36`, `phase2-login-role-security.test.js:153`, `catalogue-extensibility.test.js:128` (`category_id = 1`), `products-availability.test.js:84, 91, 98` (hardcoded IDs `1`, `13`, `12` and brand IDs `17`, `22`, `20`), `phase1-purchase-supplier.test.js:106` (`Brand 18 = One`, `category 1 = Water`).
  3. **Delivery Zones & Active `Qebele 01` / `Qebele 04` Rates:** `delivery-and-gemini-ui.test.js:151-154` (`Expected active Qebele 01 delivery rate`), `order-requests-and-messages.test.js:105` (`Active Qebele zone must exist`), `workflow-fixes.test.js:139` (`Qebele 04`).
  4. **Company Drivers (`company_drivers` rows):** `company-driver-assignment.test.js:132`, `delivery-and-gemini-ui.test.js:157`, `phase2-login-role-security.test.js:215`.
  5. **Walk-in Retailer Row:** `payment-integrity.test.js:187-191` (`SELECT retailer_id FROM retailers WHERE business_name = 'Walk-in Customer'`).

---

## 3. TASK C — SQL TESTS (`test_rules.sql`, `test_fefo_expired.sql`)

- **`backend/db/tests/test_rules.sql` (`68` checks):**
  - **Passed:** `0` / **Failed:** `0` / **Unexecuted:** `68` (**NOT RUN** — no permitted DB `wube_status_tmp` or `wube_status_clone` exists).
- **`backend/db/tests/test_fefo_expired.sql`:**
  - **Passed:** `0` / **Failed:** `0` / **Unexecuted:** `All` (**NOT RUN** — no permitted DB exists).
  - *Static fixture dependency observed (`test_fefo_expired.sql:26-27, 38-39, 60-61`):* Assumes `product_id = 1` already has both expired (`expiry_date < CURRENT_DATE`) and unexpired (`expiry_date >= CURRENT_DATE`) positive-stock rows in `stock_batches`; otherwise Tests 1–3 fail on an empty clone.

---

## 4. TASK D — BACKEND TEST SUITES (`21` `.test.js` FILES)

- **Execution Result:** **0 executed, 0 passed, 0 failed, 21 unexecuted (`BLOCKED`)**.
- **Blocker 1 (Infrastructure):** Neither `wube_status_tmp` nor `wube_status_clone` exists (`database does not exist`), and creating one is blocked by `permission denied to create database`.
- **Blocker 2 (Hardcoded DB Name Guards in ALL `21/21` Suites):** Even after `wube_status_tmp` or `wube_status_clone` is created, running tests with a process-scoped `DATABASE_URL_TEST` override will **fail every single suite** at its `before()` hook because **all 21 files** assert `current_database() === 'wube_db_test'`:
  - `catalogue-extensibility.test.js:34`, `chapa-v2-contract.test.js:23`, `company-driver-assignment.test.js:47`, `delivery-and-gemini-ui.test.js:56`, `gemini-assistant.test.js:38`, `online-concurrency-financial.test.js:24`, `online-security-rbac.test.js:32`, `order-requests-and-messages.test.js:51`, `payment-integrity.test.js:16`, `phase1-gate.test.js:49`, `phase1-purchase-supplier.test.js:31`, `phase2-login-role-security.test.js:74`, `phase4-financial-hardening.test.js:37`, `pos-payment-sync.test.js:24`, `pre-gemini-readiness.test.js:42`, `products-availability.test.js:39`, `qebele-delivery-cart.test.js:39`, `security-hardening-and-dashboard.test.js:110`, `task2-cart-address.test.js:34`, `user-role-security-cleanup.test.js:41`, `workflow-fixes.test.js:53`.

---

## 5. TASK E — GOLDEN MONTH (`golden-month.manual.js`) & `golden-month.test.js` GIT HISTORY

### Execution Status
- **Passed:** `0` / **Failed:** `0` / **Unexecuted:** `12/12` checks (**NOT RUN** — blocked by missing `wube_status_tmp` / `wube_status_clone`).

### Expected 12 Checks (`backend/tests/golden-month.manual.js:179-328`) vs Actuals

| # | Metric / Checkpoint | Expected (`golden-month.manual.js`) | Actual (This Run) | Discrepancy |
|---|---|---|---|---|
| 1 | Stock after purchase (`+10` @ `180`, paid `800`) | `10` | NOT VERIFIED | Not executed |
| 2 | Supplier owed after purchase | `1000.00` | NOT VERIFIED | Not executed |
| 3 | Retailer owes after sale (`3` @ `220 = 660`, paid `300`) | `360.00` | NOT VERIFIED | Not executed |
| 4 | Stock after sale (`10 - 3`) | `7` | NOT VERIFIED | Not executed |
| 5 | Retailer owes after `360` payment | `0.00` | NOT VERIFIED | Not executed |
| 6 | Expenses total (`Electricity 100`) | `100.00` | NOT VERIFIED | Not executed |
| 7 | Stock after approved damage (`-1` @ `180`) | `6` | NOT VERIFIED | Not executed |
| 8 | Snapshot `revenue` (`sales = 660`) | `660.00` | NOT VERIFIED | Not executed |
| 9 | Snapshot `cost_of_goods` (`3 * 180`) | `540.00` | NOT VERIFIED | Not executed |
| 10 | Snapshot `gross_profit` (`660 - 540`) | `120.00` | NOT VERIFIED | Not executed |
| 11 | Snapshot `expenses` / `damage_loss` / `net_profit` | `100.00` / `180.00` / `-160.00` | NOT VERIFIED | Not executed |
| 12 | Snapshot `cash_in` / `cash_out` (`800+100+50`) / `cash_flow` / `inventory_value` | `660.00` / `950.00` / `-290.00` / `1080.00` *(+ supplier owed `1000.00`, retailer owed `0.00`)* | NOT VERIFIED | Not executed |

### Reliability Assessment of `golden-month.manual.js`
**Partially reliable for SQL snapshot math ONLY — unsafe and incomplete as an end-to-end test:**
1. **Destructive wipe on target DB (`:37-63`):** Disables `USER` triggers and executes `DELETE FROM ...` across `31` tables. Running without `NODE_ENV=test` hits `DATABASE_URL` (`wube_db`) and **wipes production data**.
2. **Stale table wipe list (`:37-47`):** Omits newer tables added after `004` (`purchase_payments`, `sale_payments`, `expense_payments`, `order_requests`, `order_customer_updates`, `company_drivers`, `quick_sales`, `quick_purchases`), risking foreign-key delete errors on non-empty DBs.
3. **Bypasses API/Service Layer (`:135-298`):** Inserts rows directly into SQL tables instead of calling HTTP endpoints or `sale.service.js`/`purchase.service.js` (so Zod validation, Chapa, reservation locks, and controller logic are untested), and omits `purchase_unit` / `sale_unit` / `stock_unit` columns added in later migrations.

### Why `backend/tests/golden-month.test.js` Shows as Deleted
- **Git Log (`git log --stat --follow -n 5 -- backend/tests/golden-month.test.js`):**
  - `f8a62a3c12ae369b244397fea9ddcca89da1a1ff` (`2026-11-16 23:46:23 +0300`): Created `backend/tests/golden-month.test.js` (`349` lines).
  - `27612a03193045adff33bbab87d2c978a4130aa4` (`2026-11-16 23:53:01 +0300`): Updated (`6` insertions, `5` deletions) in `Phase 11: Finish`.
- **Working Tree State:** Unstaged `deleted: backend/tests/golden-month.test.js`, paired with untracked identical copy `backend/tests/golden-month.manual.js`.
- **Root Cause (`git diff -- backend/package.json`):** `backend/package.json:12` changed `"test"` to `node --test --test-concurrency=1 tests/*.test.js`. Because `golden-month.test.js` is a standalone self-executing script (`run()` + `pool.end()`), leaving the `.test.js` suffix would trigger `DELETE FROM` table wipes inside `npm test`; renaming it to `.manual.js` (not yet committed) kept it out of the `*.test.js` glob.

---

## 6. EXACT FAILURES & BLOCKERS

1. `wube_status_tmp` and `wube_status_clone` do **not exist** on PostgreSQL (`database "..." does not exist`), and the configured DB user receives `permission denied to create database`.
2. **All 21 `backend/tests/*.test.js` files** hardcode `assert...(db, 'wube_db_test')`, preventing execution against `wube_status_tmp` or `wube_status_clone` even via process-scoped `DATABASE_URL_TEST` override without fixing those test guards.
3. **Migrations `033, 035, 036, 038, 039, 040, 041`** hardcode `IF current_database() <> 'wube_db_test' THEN RAISE EXCEPTION`, blocking `npm run migrate` against `wube_status_tmp` or `wube_db`.
4. **Migration folder conflicts:** `005*`, `009*`, `010*`, `014*`, `025*` duplicates, missing `013`/`034`, split `db/migrations/016, 017`, and `027_expiry_notifications.sql` unapplied (`expiry_notifications` table absent in `wube_db_test`).
5. **Empty-clone fixture gap:** `backend/tests/*.test.js` and `test_fefo_expired.sql` require baseline `users`, `categories`, `brands`, `delivery_rates`, `company_drivers`, `Walk-in Customer`, and expired/valid stock fixtures.

---

## 7. REMAINING RISKS

- **Zero live DB / API regression proof in clean verification environment:** Because `wube_status_tmp` and `wube_status_clone` do not exist and `wube_db_test` cannot be mutated, current code compatibility across the full backend suite, SQL rules, FEFO expiry, and Golden Month remains **unverified against live execution**.
- **Schema reproduction risk on production (`wube_db`):** Running `backend/scripts/migrate.js` directly on `wube_db` will fail on hardcoded `wube_db_test` checks and duplicate migration scripts.
- **Data-loss hazard:** `golden-month.manual.js` performs multi-table `DELETE` operations on whichever DB `db.config.js` selects (`NODE_ENV !== 'test'` targets `wube_db`).

---

## 8. RECOMMENDED ORDER OF FIXES (DO NOT EXECUTE UNTIL APPROVED)

1. **Provision Disposable Databases (Owner/Superuser):** Create `wube_status_tmp` and `wube_status_clone` owned by (or granted full `ALL PRIVILEGES ON DATABASE` and `SCHEMA public` to) the backend DB role.
2. **Make Test DB Guards Configurable:** Update the `21` backend test suites (and `golden-month.manual.js` safety check) to allow an explicit allowlisted disposable test DB (e.g., `wube_db_test`, `wube_status_tmp`, `wube_status_clone`) instead of rejecting non-`wube_db_test` names when running with `DATABASE_URL_TEST` overrides.
3. **Reconcile & Consolidate Migrations:** Archive/deduplicate conflicting historical migrations (`005*`, `009*`, `010*`, `014*`, `025_026*`), fold `db/migrations/016–017` cleanly, apply/fix missing `027_expiry_notifications.sql`, and parameterize/remove `wube_db_test`-only `current_database()` locks so migrations succeed from empty schema on both `wube_status_tmp` and production `wube_db`.
4. **Add Deterministic Test Seed Fixture:** Provide a clean idempotent test-fixture script (`admin`, `Water`/`Soft Drinks`/`Juice`, sample brands, `Qebele` delivery rates, `company_drivers`, `Walk-in Customer`) so schema-only clones pass `npm test` cleanly.
5. **Harden `golden-month.manual.js` & Commit Deletion/Rename:** Require explicit `current_database() IN ('wube_db_test','wube_status_tmp','wube_status_clone')` before `DELETE`, update its table cleanup list + unit columns, and stage/commit `golden-month.test.js -> golden-month.manual.js` alongside cleaned repo history.
6. **Re-run Full Verification:** Execute Task A (`migrate.js`), Task B (`wube_status_clone` + fixture), Task C (`test_rules.sql`, `test_fefo_expired.sql`), Task D (`npm test`), and Task E (`golden-month.manual.js`) to zero failures before production deployment.
