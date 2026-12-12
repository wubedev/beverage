# WUBE BEVERAGE — SAFE REMEDIATION PLAN (PHASE 1)

**Plan Type:** Non-Destructive Design & Pre-Implementation Plan (Zero changes applied yet)  
**Source Audit Reference:** [docs/DB_AND_RUNTIME_VERIFICATION_REPORT.md](file:///c:/Users/HP/Downloads/wube/docs/DB_AND_RUNTIME_VERIFICATION_REPORT.md)  
**Target Databases During Verification:** Disposable `wube_status_tmp` and `wube_status_clone` ONLY (`wube_db` and `wube_db_test` remain strictly protected)  
**PostgreSQL Application Role:** `wube_user` *(verified via `SELECT current_user`; zero credentials printed)*

---

## 1. EXISTING PROJECT SAFETY ASSESSMENT

### Git Working Tree Snapshot (`2026-12-08`)
- **Commit History (`git log -n 5 --oneline`):** Only `5` commits exist (`47779f6` -> `a08c58d` -> `f8a62a3` -> `27612a0` -> `e0e985f`, dated `2026-11-16` to `2026-11-17`).
- **Uncommitted Scope (`git status --short` + `git diff --stat`):** **`393` uncommitted working-tree changes** representing ~3 weeks of post-`e0e985f` engineering work:
  - **`96` Modified tracked files** (`99` diff entries total: `+27,251 / -3,108` lines across `backend/controllers/*`, `backend/routes/*`, `backend/services/*`, `backend/middleware/auth.middleware.js`, `backend/server.js`, `backend/package.json`, `frontend/src/App.jsx`, `frontend/src/pages/**`, `frontend/src/services/*`).
  - **`3` Deleted tracked files:** `backend/tests/golden-month.test.js` (replaced by untracked `golden-month.manual.js`), `frontend/src/pages/admin/BrandsPage.jsx`, `frontend/src/pages/admin/CategoriesPage.jsx`.
  - **`294` Untracked files**, grouped by root directory:
    - `backend/`: `179` files (including migrations `005`–`042`, `21` `.test.js` files, `golden-month.manual.js`, `jobs/`, `scripts/`, `utils/`)
    - `frontend/`: `87` files (new admin/driver/public pages, components, utils, `.test.mjs` unit tests)
    - `docs/`: `64` files (`PROJECT_FINAL.md`, `PROJECT_STATUS.md`, `DB_AND_RUNTIME_VERIFICATION_REPORT.md`, `SECURITY_*`, `ACCOUNT_RECOVERY_*`, `uml_and_ui_documentation/`)
    - `scratch/`: `12` files (**includes un-gitignored `scratch/stitch.json` holding an API key**)
    - `.kiro/`: `8` files
    - `db/`: `3` files (`016`, `017`, `PROPOSED_016`)
    - Root workspace: audit/report `.md` files, helper `.ps1`/`.sql` files, `test_schema.sql`, `wube_schema_only.sql`.

### Files That MUST Be Protected Before Any Remediation
1. **All Uncommitted Source, Migrations & Tests:** Every file in `backend/`, `frontend/`, `db/`, and `docs/` not yet committed to Git. **Never run `git reset --hard`, `git checkout -- .`, or `git clean -fd`.**
2. **Environment & Credential Files:** `backend/.env`, `frontend/.env`, `scratch/stitch.json` (sensitive — must not be printed or pushed; `scratch/` should later be added to `.gitignore` or rotated/removed cleanly upon approval).
3. **Protected Databases:** `wube_db` (production) and `wube_db_test` (test baseline with `28` live purchase/stock records).

### Required Pre-Remediation Safety Backup (Snapshot First)
Before modifying a single tracked or untracked file in Phase 2:
1. Verify/back up `wube_db_test` via read-only `pg_dump` to a local timestamped backup file if not already freshly archived (never modifying `wube_db` or `wube_db_test`).
2. Create an isolated safety backup branch in Git or full non-destructive WIP commit (`git checkout -b backup/pre-remediation-2026-12-08` or filesystem backup archive excluding `.env` secrets) so every uncommitted modification across `393` paths can be restored byte-for-byte.

---

## 2. DISPOSABLE DATABASE CREATION PLAN

Verification confirmed via PostgreSQL (`localhost:5432`) that `wube_user` lacks `CREATEDB` permission (`permission denied to create database`) and neither disposable DB exists yet.

### Exact Owner/Superuser SQL Steps (PostgreSQL `psql` or pgAdmin as `postgres` superuser)
Run as PostgreSQL superuser (`postgres`) — **do NOT grant `SUPERUSER` or `CREATEDB` globally to `wube_user` in production**:

```sql
-- 1. Create clean database for Task A (from-scratch migration verification)
CREATE DATABASE wube_status_tmp OWNER wube_user;

-- 2. Create database for Task B (schema-only clone of wube_db_test + deterministic test fixtures)
CREATE DATABASE wube_status_clone OWNER wube_user;

-- 3. Ensure schema permissions inside both disposable databases
\c wube_status_tmp
GRANT ALL ON SCHEMA public TO wube_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO wube_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO wube_user;

\c wube_status_clone
GRANT ALL ON SCHEMA public TO wube_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO wube_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO wube_user;
```

- **Role Identified:** `wube_user` (matches the role authenticated by `DATABASE_URL_TEST` without printing password or URI).
- **Isolation Guarantee:** Both DBs sit alongside `wube_db` and `wube_db_test` with zero shared tablespace/schema mutations; dropping them later is only permitted under explicit owner authorization after verification finishes.

---

## 3. MIGRATION CONSOLIDATION PLAN (COMPLETE `45`-FILE INVENTORY)

### Summary of Structural Problems Across [backend/db/migrations/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations) (`42` files) and [db/migrations/](file:///c:/Users/HP/Downloads/wube/db/migrations) (`3` files)
- **Dual Folders:** `backend/scripts/migrate.js` reads only `backend/db/migrations/`, yet `016` and `017` applied in `wube_db_test._migrations` (`id=11, 12`) reside in `db/migrations/`.
- **Conflicting Prefixes:** `005` (`005_quick_fix` + `005_quick_transactions`), `009` (`009_normalize_catalogue` + `009_partial_payments`), `010` (`010_normalize_catalogue` duplicates `009_normalize_catalogue`), `014` (`014_fix_fefo_expired_stock` + `014_fix_fefo_expired_stock_clean`), `025`/`026` (`025_026_production_deploy_final` sorts **before** `025_category_unit_architecture`).
- **Missing Prefixes:** `013`, `016` (in `db/migrations/`), `017` (in `db/migrations/`), `034`.
- **Hardcoded DB Locks:** `033`, `035`, `036`, `038`, `039`, `040`, `041` abort unless `current_database() = 'wube_db_test'`.
- **Unapplied Critical DDL:** `027_expiry_notifications.sql` (`expiry_notifications` table queried by `backend/jobs/expiryNotifications.js` is absent from `wube_db_test`), while `042_account_recovery_and_security.sql` is intentionally held for explicit approval.

### Full `45`-File Inventory

| # | Folder | Filename | Prefix | Applied in `wube_db_test`? | Dependencies | Conflict / Overlap | Destructive SQL | Safe on Fresh DB? |
|---|---|---|---|---|---|---|---|---|
| 1 | `backend/db/migrations` | `001_users_and_audit.sql` | `001` | Yes (`id=1`) | None | — | None | **Yes** |
| 2 | `backend/db/migrations` | `002_core_schema.sql` | `002` | Yes (`id=2`) | `001` | — | None | **Yes** |
| 3 | `backend/db/migrations` | `003_views.sql` | `003` | Yes (`id=3`) | `001, 002` | — | None | **Yes** |
| 4 | `backend/db/migrations` | `004_functions.sql` | `004` | Yes (`id=4`) | `002, 003` | — | `UPDATE` inside PL/pgSQL funcs | **Yes** |
| 5 | `backend/db/migrations` | `005_quick_fix.sql` | `005` | Yes (`id=5`) | `001` | **Dup `005`** w/ `005_quick_transactions` | None (`IF NOT EXISTS`) | **Redundant** |
| 6 | `backend/db/migrations` | `005_quick_transactions.sql` | `005` | Yes (`id=6`) | `001` | **Dup `005`** + `006` overlap | None (`IF NOT EXISTS`) | **Partial** (`size NOT NULL` conflict vs `005_quick_fix`) |
| 7 | `backend/db/migrations` | `006_delivery_cost.sql` | `006` | Yes (`id=7`) | `005` | Overlaps `005_quick_transactions` | `UPDATE` backfill | **Yes** |
| 8 | `backend/db/migrations` | `007_size_optional.sql` | `007` | Yes (`id=8`) | `005` | References legacy `sale`/`purchase` via `IF EXISTS` | None | **Yes** (no-op on `sale`/`purchase`) |
| 9 | `backend/db/migrations` | `008_products.sql` | `008` | Yes (`id=9`) | `001, 002` | — | None | **Check carefully** (`002` vs `008` schema diff) |
| 10 | `backend/db/migrations` | `009_normalize_catalogue.sql` | `009` | **No** | `002, 008` | **Dup `009`** w/ `009_partial_payments`; **sorts first**; superseded by `010`/`023` | `DELETE FROM`, `UPDATE`, `DROP COLUMN/CONSTRAINT` | **NO** (data cleanup assuming legacy Eden/Ambo rows) |
| 11 | `backend/db/migrations` | `009_partial_payments.sql` | `009` | Yes (`id=10`) | `002, 005` | **Dup `009`** | `UPDATE` backfill | **Yes** |
| 12 | `backend/db/migrations` | `010_normalize_catalogue.sql` | `010` | **No** | `002, 008` | Supersedes `009_normalize_catalogue`; later rebuilt by `023` | `DELETE FROM`, `UPDATE`, `DROP COLUMN/CONSTRAINT` | **NO** (targets dev rows) |
| 13 | `backend/db/migrations` | `011_supplier_phone_unique.sql` | `011` | **No** | `002, 005` | Later normalized by `022`/`025` | `UPDATE` backfill | **Risky** (`SET NOT NULL` + unique index) |
| 14 | `backend/db/migrations` | `012_db_functions.sql` | `012` | **No** *(funcs exist in DB)* | `002, 004` | Functions redefined by `015, 021, 024, 025, 026, 037`; marked `Target: wube_db` | `UPDATE` inside funcs | **Yes** (older function versions; later overwritten) |
| 15 | `backend/db/migrations` | `014_fix_fefo_expired_stock.sql` | `014` | **No** | `004` | **Dup `014`** w/ `014_fix_fefo_expired_stock_clean`; superseded by `025` | `UPDATE` inside `fn_allocate_fefo` | **Redundant** |
| 16 | `backend/db/migrations` | `014_fix_fefo_expired_stock_clean.sql` | `014` | **No** | `004` | **Dup `014`**; superseded by `025` | `UPDATE` inside `fn_allocate_fefo` | **Redundant** |
| 17 | `backend/db/migrations` | `015_fix_inactive_product_protection.sql` | `015` | **No** | `012` | Superseded by `024`, `025`, `026`, `037` | `UPDATE` inside func | **Redundant** |
| 18 | `db/migrations` | `016_enforce_catalogue_constraints.sql` | `016` | Yes (`id=11`) | `002, 008` | **Wrong folder** (`db/migrations`); **Dup** w/ `PROPOSED_016` | None | **Partial** (`032` later extends categories) |
| 19 | `db/migrations` | `PROPOSED_016_enforce_catalogue_constraints.sql` | `PROPOSED_016` | **No** | `002` | Draft duplicate of `016` in `db/migrations` | None | **NO** (unapproved draft) |
| 20 | `db/migrations` | `017_add_image_to_pos_catalog.sql` | `017` | Yes (`id=12`) | `003, 008` | **Wrong folder** (`db/migrations`); `v_pos_catalog` rebuilt by `023`, `025`, `036` | None | **Redundant** (needs `image_url` on `products`) |
| 21 | `backend/db/migrations` | `018_payment_reconciliation.sql` | `018` | **No** | `009, 012` | Historical data fix script | `UPDATE` | **NO** (one-off reconciliation) |
| 22 | `backend/db/migrations` | `019_fix_supplier_debt_view.sql` | `019` | **No** | `003, 009` | Superseded by `023` & `033` | None | **Redundant** |
| 23 | `backend/db/migrations` | `020_reconcile_test_payments.sql` | `020` | **No** | `009` | Test-data fixup | Data fixup (`SELECT`/test fix) | **NO** (one-off data script) |
| 24 | `backend/db/migrations` | `021_sync_initial_sale_payments.sql` | `021` | **No** | `012, 015` | Superseded by `024, 026, 037` | `UPDATE` inside func | **Redundant** |
| 25 | `backend/db/migrations` | `022_purchase_unit_and_cleanup.sql` | `022` | Yes (`id=13`) | `002, 011` | Overlapped by `025_026` | `DELETE FROM`, `UPDATE`, `DROP CONSTRAINT` | **Check carefully** (cleanup + `purchase_unit`) |
| 26 | `backend/db/migrations` | `023_fix_catalogue_and_views.sql` | `023` | Yes (`id=14`) | `002, 003, 022` | Updates views later updated in `025, 033, 036` | `UPDATE`, `DROP CONSTRAINT` | **Yes** |
| 27 | `backend/db/migrations` | `024_protect_inactive_in_create_sale.sql` | `024` | Yes (`id=15`) | `012, 023` | Superseded by `026, 037` | `UPDATE` inside func | **Yes** |
| 28 | `backend/db/migrations` | `025_026_production_deploy_final.sql` | `025_026` | **No** | `022, 023` | **Sorts BEFORE `025_category_unit_architecture`**, duplicates `025`+`026`, targets `wube_db ONLY` | `DISABLE TRIGGER`, `UPDATE`, `DROP CONSTRAINT`, hardcodes IDs `1,12,13` | **NO** (archive/exclude from automated chain) |
| 29 | `backend/db/migrations` | `025_category_unit_architecture.sql` | `025` | Yes (`id=16`) | `022, 023` | Conflicts with `025_026` | `DISABLE TRIGGER`, `UPDATE`, `DROP CONSTRAINT` | **Yes** |
| 30 | `backend/db/migrations` | `026_retailer_activation_status.sql` | `026` | Yes (`id=17`) | `025` | Conflicts with `025_026` | `UPDATE` inside func | **Yes** |
| 31 | `backend/db/migrations` | `027_expiry_notifications.sql` | `027` | **No** | `002` | Required by `expiryNotifications.js` | None | **Yes** (needed on clean DB!) |
| 32 | `backend/db/migrations` | `028_expense_void_and_methods.sql` | `028` | **No** | `002, 003` | Check vs `033` & `038` (`expenses` columns & views) | None | **Check vs `038`** (`expense_payments` / void columns) |
| 33 | `backend/db/migrations` | `029_damage_management.sql` | `029` | Yes (`id=18`) | `002, 025` | — | `UPDATE`, `DROP CONSTRAINT` | **Yes** |
| 34 | `backend/db/migrations` | `030_online_ordering_enhancements.sql` | `030` | Yes (`id=19`) | `002, 025, 026` | — | `DELETE FROM`, `UPDATE`, `DROP CONSTRAINT` | **Yes** |
| 35 | `backend/db/migrations` | `031_customer_address_coords.sql` | `031` | **No** | `030` | Check if already merged into `030`/`035`/`039` | None | **Check column overlap** |
| 36 | `backend/db/migrations` | `032_extensible_catalogue_management.sql` | `032` | **No** | `016, 025` | Drops/relaxes hardcoded `016` constraints for custom categories | `UPDATE`, `DROP CONSTRAINT` | **Check vs live schema** |
| 37 | `backend/db/migrations` | `033_pre_gemini_financial_and_integrity_fixes.sql` | `033` | Yes (`id=20`) | `003, 025, 028, 030` | **Hardcodes `current_database() <> 'wube_db_test'`** | `UPDATE` | **Blocked by DB guard** |
| 38 | `backend/db/migrations` | `035_qebele_delivery_rates.sql` | `035` | Yes (`id=22`) | `025, 030` | **Hardcodes `wube_db_test`** | None | **Blocked by DB guard** |
| 39 | `backend/db/migrations` | `036_pre_deployment_financial_and_integrity_fixes.sql` | `036` | Yes (`id=23`) | `030, 033` | **Hardcodes `wube_db_test`** | `UPDATE` | **Blocked by DB guard** |
| 40 | `backend/db/migrations` | `037_fix_create_sale_with_payment_unit.sql` | `037` | Yes (`id=24`) | `025, 026, 036` | — | `UPDATE` inside func | **Yes** |
| 41 | `backend/db/migrations` | `038_financial_cash_and_order_corrections.sql` | `038` | Yes (`id=25`) | `033, 036, 037` | **Hardcodes `wube_db_test`** | `UPDATE`, `DROP CONSTRAINT` | **Blocked by DB guard** |
| 42 | `backend/db/migrations` | `039_delivery_transport_drivers_and_confirmations.sql` | `039` | Yes (`id=26`) | `030, 035, 038` | **Hardcodes `wube_db_test`** | `UPDATE` | **Blocked by DB guard** |
| 43 | `backend/db/migrations` | `040_order_requests_and_customer_updates.sql` | `040` | Yes (`id=27`) | `038, 039` | **Hardcodes `wube_db_test`** | None | **Blocked by DB guard** |
| 44 | `backend/db/migrations` | `041_user_password_lifecycle.sql` | `041` | Yes (`id=28`) | `001` | **Hardcodes `wube_db_test`** | None | **Blocked by DB guard** |
| 45 | `backend/db/migrations` | `042_account_recovery_and_security.sql` | `042` | **No** *(Approval pending)* | `001, 041` | Intentionally held (`PREPARED - DO NOT APPLY WITHOUT EXPLICIT APPROVAL`) | None | **Hold until approved** |

### Git-Reconstructed Migration History & Consolidation Strategy
- **History:** Only `001`–`004` were committed cleanly in `a08c58d` (`Phase 2`). Every migration from `005` through `042` was authored ad-hoc in the working tree while iterating on `wube_db` and `wube_db_test` (including manual runs of `db/migrations/016–017`, and later protective `wube_db_test`-only guards added to `033–041`).
- **Remediation Design (to execute only after approval):**
  1. **Move deprecated/one-off/duplicate files out of active `backend/db/migrations/` into `backend/db/migrations_archive/`** (preserving files, deleting nothing!):
     - Archive `005_quick_fix.sql` (or reconcile w/ `005_quick_transactions`), `009_normalize_catalogue.sql`, `010_normalize_catalogue.sql`, `014_fix_fefo_expired_stock.sql`, `014_fix_fefo_expired_stock_clean.sql`, `018_payment_reconciliation.sql`, `020_reconcile_test_payments.sql`, `025_026_production_deploy_final.sql`, and `db/migrations/PROPOSED_016_enforce_catalogue_constraints.sql`.
  2. **Consolidate canonical numbered migrations into `backend/db/migrations/`:**
     - Bring `016_enforce_catalogue_constraints.sql` and `017_add_image_to_pos_catalog.sql` from `db/migrations/` into `backend/db/migrations/` (preserving exact filenames so `_migrations` checksum/names in `wube_db_test` continue to match!).
     - Ensure `012_db_functions.sql` runs cleanly or mark idempotent (`CREATE OR REPLACE`), verify `028`/`031`/`032` idempotency (`IF NOT EXISTS`), and keep `027_expiry_notifications.sql` in canonical order (`042` remains excluded or in a `pending/` folder until account recovery is approved).
  3. **Replace hardcoded `wube_db_test` database locks in `033, 035, 036, 038, 039, 040, 041`:**
     - Instead of `current_database() <> 'wube_db_test'`, enforce `IF current_database() NOT IN ('wube_db_test', 'wube_status_tmp', 'wube_status_clone')` during test/remediation — **or** parameterize via an explicit session guard (`current_setting('app.allow_migration_target', true)`) when production `wube_db` migration is explicitly authorized!
  4. **Verification Target:** Run `backend/scripts/migrate.js` from `0` tables against `wube_status_tmp` and verify every single canonical migration succeeds and matches the live schema structure of `wube_db_test`.

---

## 4. CENTRALIZED TEST GUARD DESIGN (ALL `21` SUITES)

Currently, all `21` files in `backend/tests/*.test.js` repeat an inline `assert...(db, 'wube_db_test')` guard — which (a) prevents testing against `wube_status_tmp` / `wube_status_clone`, and (b) ties integration tests to `wube_db_test`.

### Proposed Helper Module: `backend/tests/helpers/testDbGuard.js`
```js
'use strict';

const ALLOWED_DISPOSABLE_DBS = new Set(['wube_status_tmp', 'wube_status_clone']);
const FORBIDDEN_DBS = new Set(['wube_db', 'wube_db_test']);

/**
 * Verifies the live database connection via SELECT current_database() and fails closed.
 * @param {Function} queryFn - pool/client query function
 * @param {{ allowWubeDbTest?: boolean }} opts - default false (rejects wube_db_test too)
 */
async function assertSafeTestDatabase(queryFn, opts = {}) {
  let rows;
  try {
    ({ rows } = await queryFn('SELECT current_database() AS db'));
  } catch (err) {
    throw new Error(`FAIL-CLOSED DB GUARD: Unable to verify current_database(): ${err.message}`);
  }
  const db = rows?.[0]?.db;
  if (!db) {
    throw new Error('FAIL-CLOSED DB GUARD: current_database() returned empty');
  }
  if (db === 'wube_db') {
    throw new Error('ABORT: Refusing to run tests against production database wube_db');
  }
  if (FORBIDDEN_DBS.has(db) && !(db === 'wube_db_test' && opts.allowWubeDbTest === true)) {
    throw new Error(`ABORT: Refusing destructive test run against protected database "${db}". Use wube_status_tmp or wube_status_clone.`);
  }
  const explicitlyApproved = (process.env.WUBE_ALLOW_TEST_DB || '').trim();
  if (!ALLOWED_DISPOSABLE_DBS.has(db) && !(db === 'wube_db_test' && opts.allowWubeDbTest === true)) {
    throw new Error(`ABORT: Database "${db}" is not in approved disposable allowlist (wube_status_tmp, wube_status_clone)`);
  }
  if (explicitlyApproved && explicitlyApproved !== db) {
    throw new Error(`ABORT: Connected DB "${db}" does not match WUBE_ALLOW_TEST_DB="${explicitlyApproved}"`);
  }
  return db;
}

module.exports = { assertSafeTestDatabase, ALLOWED_DISPOSABLE_DBS, FORBIDDEN_DBS };
```

- **Fail-Closed Behavior:** Rejects `wube_db` **unconditionally**; rejects `wube_db_test` by default; fails closed if `SELECT current_database()` throws or returns empty; verifies exact match if `WUBE_ALLOW_TEST_DB` is set.
- **Conf Guard (`backend/conf/db.config.js`):** Also verify in test mode (`NODE_ENV=test`) that `DATABASE_URL_TEST` never points to `/wube_db` before executing any query.

---

## 5. TEST FIXTURE & CLEANUP MATRIX (`21` SUITES)

Inspection of all `21` suites shows **every suite uses `before()` / `after()`**, `14/21` run `DELETE FROM` cleanup in `after()`, and **several suites depend on pre-seeded rows** that do not exist in an empty schema-only clone (`wube_status_clone`):

| Suite Dependency Type | Affected Test Suites (Verified in Static Scan) | Cleanup Pattern |
|---|---|---|
| **Requires pre-existing active Admin/Manager user** | `online-concurrency-financial.test.js`, `chapa-v2-contract.test.js`, `pos-payment-sync.test.js` | Self-created rows deleted in `after()`; assumes admin pre-exists |
| **Requires `Water` / `Soft Drinks` / `Juice` + hardcoded IDs (`cat=1,12,13`, `brand=17,18,20,22`)** | `catalogue-extensibility.test.js`, `products-availability.test.js`, `phase1-purchase-supplier.test.js`, `phase2-login-role-security.test.js`, `phase4-financial-hardening.test.js`, `online-concurrency-financial.test.js`, `chapa-v2-contract.test.js`, `company-driver-assignment.test.js`, `delivery-and-gemini-ui.test.js`, `order-requests-and-messages.test.js`, `workflow-fixes.test.js` | Delete created products/brands/purchases; preserve base categories/brands |
| **Requires active `Qebele 01` / `Qebele 04` `delivery_rates`** | `company-driver-assignment.test.js`, `delivery-and-gemini-ui.test.js`, `order-requests-and-messages.test.js`, `phase2-login-role-security.test.js`, `phase4-financial-hardening.test.js`, `qebele-delivery-cart.test.js`, `workflow-fixes.test.js` | Restore snapshotted rates (`workflow-fixes.test.js`) or delete test zones |
| **Requires `company_drivers` rows** | `company-driver-assignment.test.js`, `delivery-and-gemini-ui.test.js`, `order-requests-and-messages.test.js`, `phase2-login-role-security.test.js`, `user-role-security-cleanup.test.js` | Restore `user_id` or delete created drivers |
| **Requires `Walk-in Customer` retailer row** | `payment-integrity.test.js`, `pos-payment-sync.test.js` | Leave walk-in intact |
| **Self-contained setup (`users`/`retailers`/`products` created dynamically)** | `gemini-assistant.test.js`, `online-security-rbac.test.js`, `phase1-gate.test.js`, `pre-gemini-readiness.test.js`, `security-hardening-and-dashboard.test.js`, `task2-cart-address.test.js` | Tracked `cleanup.*Ids` arrays (`userIds`, `retailerIds`, etc.) |

### Deterministic Test Fixture Plan (`backend/tests/fixtures/seed-clone-baseline.js`)
Create a deterministic, guard-protected fixture script runnable **ONLY** after `assertSafeTestDatabase(query)` verifies `wube_status_clone` or `wube_status_tmp`:
1. Seed canonical categories (`1: Water [Dozen]`, `12: Soft Drinks [Crate]`, `13: Juice [Dozen]`) and advance `categories_category_id_seq`.
2. Seed baseline brands referenced by legacy tests (`17: Dega [Water]`, `18: One [Water]`, `20: Mirinda [Soft Drinks]`, `22: Alang [Juice]`) and advance `brands_brand_id_seq`.
3. Seed one test-fixture `admin` user + `Walk-in Customer` (`phone='WALK-IN'`) + `2` baseline `company_drivers` + `delivery_rates` for `Qebele 01` and `Qebele 04` across `Water`, `Soft Drinks`, `Juice`.
4. Seed `1` sample expired batch + `1` sample valid batch for `product_id = 1` *only* when executing `test_fefo_expired.sql` cleanly in isolation.

---

## 6. GOLDEN MONTH SAFETY & REPAIR DESIGN

### Vulnerabilities in Current [golden-month.manual.js](file:///c:/Users/HP/Downloads/wube/backend/tests/golden-month.manual.js)
1. **Production Wipe Risk (`:12`, `:36-60`):** Imports `db.config.js` (which connects to `wube_db` if `NODE_ENV !== 'test'`) and immediately executes `DISABLE TRIGGER USER` + `DELETE FROM` across `31` tables without checking `current_database()`.
2. **Incomplete `tables` Cleanup List (`:37-47`):** Misses **`8` newer operational tables** present in the current `40`-table schema: `order_customer_updates`, `order_requests`, `expense_payments`, `sale_payments`, `purchase_payments`, `company_drivers`, `quick_sales`, `quick_purchases` (plus `expiry_notifications` after `027`), causing potential FK violations during cleanup.
3. **Bypasses Service/Unit Columns:** Direct SQL inserts omit `purchase_unit`, `sale_unit`, `stock_unit` columns introduced in `022`/`025`/`037` and bypass `purchase.service.js`/`sale.service.js`.

### Safe Replacement Design (`backend/tests/golden-month.manual.js` — hardened in place)
1. **Strict Entry Guard:** Refuse execution unless `process.env.NODE_ENV === 'test'`, `assertSafeTestDatabase(query)` returns `wube_status_tmp` or `wube_status_clone` (explicitly rejecting `wube_db` AND `wube_db_test`), and `--confirm-wipe` flag or `GOLDEN_MONTH_ALLOW_WIPE=yes` env is passed.
2. **Pre-Wipe `SELECT current_database()` Inside Cleanup Transaction:** Re-verify `current_database() IN ('wube_status_tmp', 'wube_status_clone')` inside the same `BEGIN ... COMMIT` block before `DISABLE TRIGGER USER` / `DELETE`.
3. **Complete Dependency-Safe Cleanup List (All `39` non-migration data tables, children before parents):**
   1. `order_customer_updates`, `order_requests`, `reviews`, `deliveries`, `stock_reservations`, `cart_items`, `carts`, `chapa_transactions`
   2. `sale_allocations`, `sale_payments`, `payments`, `sale_items`, `sales`, `quick_sales`
   3. `damage_reports`, `stock_movements`, `stock_batches`
   4. `purchase_payments`, `supplier_payments`, `purchase_items`, `purchases`, `quick_purchases`
   5. `expense_payments`, `expenses`, `owner_withdrawals`, `monthly_snapshots`, `expiry_notifications` *(if exists)*
   6. `product_price_history`, `delivery_rates`, `products`, `brands`, `supplier_categories`, `categories`, `suppliers`
   7. `company_drivers`, `retailers`, `alerts`, `audit_log`, `app_settings`, `users`
4. **Unit-Aware Business Assertions & Structured Summary Table:** Populate `purchase_unit` / `stock_unit` / `sale_unit` explicitly, verify both raw view outputs (`v_monthly_pnl`, `v_cash_flow`, `v_balance_snapshot`, `v_supplier_debt`, `v_retailer_debt`) AND `close_month()` snapshot across all `12` expected figures (`revenue=660`, `cogs=540`, `gross_profit=120`, `expenses=100`, `damage_loss=180`, `net_profit=-160`, `cash_in=660`, `cash_out=950`, `cash_flow=-290`, `inventory_value=1080`, `supplier_owed=1000`, `retailer_owed=0`), printing a tabular expected-vs-actual diff.
5. **Dual Track Option:** Keep SQL-level verification AND optionally add a secondary API/service-layer Golden Month test (against `wube_status_clone`) verifying Zod/controllers/services match the same `12` decimals.

---

## 7. EXACT IMPLEMENTATION ORDER (FOR PHASE 2 AFTER APPROVAL)

1. **Checkpoint 1 — Owner Creates Disposable DBs:** Owner runs Section 2 SQL as superuser to create `wube_status_tmp` and `wube_status_clone` owned by `wube_user`.
2. **Checkpoint 2 — Backup Uncommitted Repo State:** Create backup branch `backup/pre-remediation-2026-12-08` (staging safe non-secret workspace state) and verify `wube_db` + `wube_db_test` untouched.
3. **Checkpoint 3 — Migration Consolidation (No Execution Yet):** Move conflicting/one-off scripts to `backend/db/migrations_archive/`, fold `db/migrations/016–017` into `backend/db/migrations/`, update `current_database()` guards (`033–041`) cleanly, verify `027`/`028`/`031`/`032`.
4. **Checkpoint 4 — Test Guard & Deterministic Fixture:** Add `backend/tests/helpers/testDbGuard.js`, update all `21` `backend/tests/*.test.js` files to use `assertSafeTestDatabase()`, and create `backend/tests/fixtures/seed-clone-baseline.js`.
5. **Checkpoint 5 — Harden `golden-month.manual.js`:** Add strict `assertSafeTestDatabase` + dependency-complete cleanup + structured summary; commit/cleanup deleted `golden-month.test.js` rename cleanly.
6. **Checkpoint 6 — Execute Verification Gate:**
   - Run `backend/scripts/migrate.js` against `wube_status_tmp` from zero -> verify `test_rules.sql` (`68` checks) -> run hardened `golden-month.manual.js` on `wube_status_tmp`.
   - Clone `wube_db_test` schema (`--schema-only`) into `wube_status_clone` -> run `seed-clone-baseline.js` -> run all `21` `backend/tests/*.test.js` suites + `test_fefo_expired.sql`.

---

## 8. RISKS & ROLLBACK STRATEGY

| Risk | Mitigation | Rollback Strategy |
|---|---|---|
| Accidental write to `wube_db` or `wube_db_test` | Fail-closed `assertSafeTestDatabase()` rejects `wube_db` and `wube_db_test`; `wube_status_*` verified via `SELECT current_database()` before every step | N/A — writes blocked at connection/guard layer |
| Archiving a migration breaks `wube_db_test` `_migrations` parity | Compare `wube_status_tmp` post-migration `pg_dump --schema-only` diff directly against `wube_db_test` schema-only dump | Restore files from `backup/pre-remediation-2026-12-08` branch |
| Uncommitted frontend/backend work overwritten | Phase 2 starts with a full non-destructive backup branch/commit before touching tracked or untracked files | `git checkout backup/pre-remediation-2026-12-08 -- <path>` restores exact file state |
| `028`/`031`/`032` conflict when run cleanly after `030` | Inspect column overlaps (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) before archiving or adapting | Adjust single migration SQL in `wube_status_tmp` only and re-test |

---

## 9. FILES EXPECTED TO CHANGE IN PHASE 2 (UPON APPROVAL)

- **New Helper / Seed / Archive Files:**
  - `backend/tests/helpers/testDbGuard.js` (new)
  - `backend/tests/fixtures/seed-clone-baseline.js` (new)
  - `backend/db/migrations_archive/*.sql` (moved duplicate/one-off SQL scripts from `backend/db/migrations/` and draft `PROPOSED_016`)
- **Modified Files:**
  - `backend/db/migrations/` (`016`/`017` moved cleanly from `db/migrations/`, `033, 035, 036, 038, 039, 040, 041` DB-guard update, `028`/`031`/`032` idempotency verification)
  - All `21` files in `backend/tests/*.test.js` (replace hardcoded `assert...(db, 'wube_db_test')` with `assertSafeTestDatabase(query)`)
  - `backend/tests/golden-month.manual.js` (add strict disposable DB guard, `40`-table cleanup order, explicit units, expected-vs-actual summary)
  - `backend/conf/db.config.js` (optional safety check refusing `/wube_db` when `NODE_ENV=test`)
  - `.gitignore` (explicit user decision needed for `scratch/`, root temporary dumps/reports)
- **Git Cleanup (upon approval):** Record deletion of `backend/tests/golden-month.test.js` (superseded by `golden-month.manual.js`) after backup branch is created.

---

## 10. EXPLICIT APPROVAL CHECKPOINTS

Do **not** proceed into implementation until you confirm each checkpoint:
1. **Approval A:** Confirm you have created `wube_status_tmp` and `wube_status_clone` owned by `wube_user` (using Section 2 SQL).
2. **Approval B:** Confirm backup strategy for the `393` uncommitted working-tree entries (e.g., creating `backup/pre-remediation-2026-12-08` first).
3. **Approval C:** Approve the migration consolidation/archival list (Section 3, keeping `042_account_recovery_and_security.sql` out until separately approved).
4. **Approval D:** Approve updating the `21` test suites + `golden-month.manual.js` to enforce `assertSafeTestDatabase()` targeting `wube_status_tmp` and `wube_status_clone`.
