# WUBE BEVERAGE — PRE-DEPLOYMENT PROJECT STATUS REPORT

**Project:** Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis  
**Inspection Mode:** Strictly READ-ONLY (zero source, configuration, package, or database mutations)  
**Target Database Audited:** `wube_db_test` via `BEGIN READ ONLY` (`wube_db` never accessed or modified)  
**Primary Specification:** `docs/PROJECT_FINAL.md` *(Note: `docs/PROJECT_FINAL.md` in the repository is `89` lines containing Feature List, Page Descriptions, Data Flow, Roles and Permissions, and Testing Conventions; it omits Section 7 "Golden-month figures", Section 11 "Phases 0 to 10", and a migration list. Phase 0–10 structure is cross-referenced against `backend/routes/index.js:29-58` and `docs/CHANGELOG.md:3-137`, while Golden Month assertions are cross-referenced against `backend/tests/golden-month.manual.js:179-329`.)*

---

## 1. SUMMARY

> [!IMPORTANT]
> Under the strict evidence rule (**DONE** requires wired code plus a test or manual check verified in this session), full runtime backend API suites (`backend/tests/*.test.js`), SQL rule tests (`test_rules.sql`, `test_fefo_expired.sql`), and `golden-month.manual.js` could **not** execute in this session: `wube_db_test` cannot be mutated, and creating throwaway database `wube_status_tmp` failed with `permission denied to create database`. Therefore, Phase 0 (where build, linters, static UI unit tests, and PostgreSQL read connectivity passed today) is marked `PARTIAL`, and Phases 1–10 are marked `PARTIAL` or `NOT VERIFIED` for mutating runtime checks while citing all static source, DB schema, `BEGIN READ ONLY` view queries, frontend build (`705` modules), and frontend unit tests (`8/8`) directly observed today.

- **Overall Readiness / Estimated Completion:** **~78% deployment-ready** (Feature code, database schema/views/functions, frontend Vite build, and static linting are broadly in place, but deployment is **blocked** by `CREATEDB`/migration portability issues, unapplied/duplicate migrations, `backend/.env` test-mode & Chapa webhook gaps, exposed secret in un-gitignored `scratch/stitch.json`, unexecuted write-path tests under read-only constraints, and incomplete account-recovery/email automation).

| Phase | Scope (per `backend/routes/index.js` & `docs/CHANGELOG.md`) | Est. % | Status | Summary |
|---|---|---|---|---|
| **Phase 0** | Project Setup, Env, Tooling, Build & Lint | 85% | **PARTIAL** | Node `v24.11.0`, `vite build` (`705` modules) & ESLint (`0` errors) PASS; root `.env` missing, `backend/.env` in `NODE_ENV=test` with duplicate `CHAPA_SECRET_KEY`, `393` uncommitted git changes (`M=96`, `D=3`, `??=294`). |
| **Phase 1** | Auth, RBAC, User Lifecycle & Account Recovery | 75% | **PARTIAL** | JWT + `bcrypt` + per-request DB reload + `token_version` + `must_change_password` wired; `042_account_recovery_and_security.sql` unapplied, `nodemailer` not installed, no `/forgot-password` or lockout implemented; API login tests `NOT VERIFIED` in this session. |
| **Phase 2** | Core Database, Migrations, Views, Triggers & SQL Rules | 72% | **PARTIAL** | `40` tables, `20` views, `31` functions, `36` triggers present & `7` core views queryable in `wube_db_test`; `expiry_notifications` table missing, severe migration numbering drift (`27` applied vs `41` files + `3` in `db/migrations/`), `033–041` hardcoded to `wube_db_test`, SQL rule tests `NOT VERIFIED`. |
| **Phase 3** | Catalogue, Products, Pricing & Suppliers | 85% | **PARTIAL** | Routes, controllers, triggers (`fn_record_price_change`, unit/active guards), and admin UI wired; `wube_db_test` holds `38` categories, `208` brands, `31` products, `2` suppliers; runtime CRUD/API tests `NOT VERIFIED`. |
| **Phase 4** | Purchases, Stock Batches, FEFO & Expiry Alerts | 78% | **PARTIAL** | `record_purchase`/`void_purchase`, FEFO `complete_sale`/`approve_damage`, `stock_movements` wired; `28` purchases = `2,800` units (`ETB 1,460,000.00`) in `wube_db_test`; `expiryNotifications.js` is manual CLI only & targets missing `expiry_notifications` table + `nodemailer`; FEFO tests `NOT VERIFIED`. |
| **Phase 5** | POS, Sales, Payments & Retailer Credit | 85% | **PARTIAL** | Authoritative DB pricing, `shown_total` `409`, credit checks, walk-in customer, partial payments, and voiding wired; runtime POS/concurrency tests `NOT VERIFIED`. |
| **Phase 6** | Expenses & Owner Withdrawals | 85% | **PARTIAL** | Expense CRUD/pay/void (`admin`) & withdrawal creation (`admin` only) wired; P&L exclusion of withdrawals implemented in views; runtime API tests `NOT VERIFIED`. |
| **Phase 7** | Reports, Dashboard, Monthly Close & CSV Export | 85% | **PARTIAL** | Role-scoped `dashboard-summary`, analytics views, `close_month`, and `escapeCsvCell` CSV export wired; all `7` core views queried cleanly in `BEGIN READ ONLY`; write/snapshot tests `NOT VERIFIED`. |
| **Phase 8** | Online Store, Cart, Reservations, Delivery & Driver Portal | 82% | **PARTIAL** | Public storefront, cart, reservations + `5`-min cleanup job, `delivery_rates` (`30` rows), order correction/refund endpoints, and Driver Portal (`/driver/dashboard`) wired; `driverAssignment.test.mjs` + `homeCatalogue.test.mjs` PASS (`4` tests across those files; total `8/8` FE unit tests PASS); runtime API checkout `NOT VERIFIED`. |
| **Phase 9** | Chapa Payment Integration | 60% | **PARTIAL** | Test-mode lock, `<=20`-char merchant refs, and HMAC-SHA256/Basic webhook verification wired in `chapa.service.js`; **blocked** by `CHAPA_WEBHOOK_SECRET=not set` (`503 WEBHOOK_NOT_CONFIGURED`), duplicate `CHAPA_SECRET_KEY`, and `CHAPA_MODE=test`; API contract tests `NOT VERIFIED`. |
| **Phase 10** | Read-Only AI Business Assistant (Gemini) | 80% | **PARTIAL** | Read-only tool declarations, role scoping (`admin`/`manager`/`staff`), and UI (`/admin/assistant`) wired (`GEMINI_API_KEY=set`); live Gemini API and unit tests `NOT VERIFIED`. |

---

## 2. PHASE-BY-PHASE CHECKLIST

### Phase 0 — Project Setup & Baseline Build

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Node.js, npm & PostgreSQL runtime | **DONE** | `node -v` -> `v24.11.0`; `npm -v` -> `11.6.1`; `psql --version` -> `PostgreSQL 18.7` | None |
| Backend ESLint clean | **DONE** | `cd backend; npx eslint . --quiet` -> `exit 0` (`0` errors) | None |
| Frontend ESLint & Vite build clean | **DONE** | `cd frontend; npx vite build --outDir .../scratch/vite_dist_check` -> `exit 0` (`705` modules in `14.46s`); `npx eslint . --quiet` -> `exit 0` | None |
| Repository hygiene & secret protection | **PARTIAL** | `git ls-files` excludes `.env`; `.gitignore:1-32` verified | `scratch/stitch.json` un-gitignored with live key; `git status --short`: `393` pending items (`M=96`, `D=3`, `??=294`), deleted `backend/tests/golden-month.test.js` |
| Production env separation | **PARTIAL** | `backend/server.js:3-11`; `backend/.env` keys `1-43` | Root `.env` missing; `backend/.env` has `NODE_ENV=test`, duplicate `CHAPA_SECRET_KEY` (lines `21, 34`), `CHAPA_WEBHOOK_SECRET` unset |

### Phase 1 — Authentication, RBAC & Account Lifecycle

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| JWT (`HS256`, `8h`) + `bcrypt` login & register | **PARTIAL** | `backend/services/auth.service.js:11, 57-105`; `backend/routes/auth.routes.js:11-58` | Runtime login/register API tests `NOT VERIFIED` today (`wube_status_tmp` denied) |
| Per-request DB user/role reload & `token_version` | **PARTIAL** | `backend/middleware/auth.middleware.js:13-71`; `backend/db/migrations/041_user_password_lifecycle.sql:13-16` | Runtime revocation test `NOT VERIFIED` today |
| Forced temporary password change (`403 PASSWORD_CHANGE_REQUIRED`) | **PARTIAL** | `backend/middleware/auth.middleware.js:73-79`; `frontend/src/App.jsx:110-116`; `frontend/src/services/api.service.js:11-13` | Runtime flow `NOT VERIFIED` today |
| Role-based access (`admin`, `manager`, `staff`, `retailer`, `driver`) | **PARTIAL** | `backend/routes/*.routes.js`; `frontend/src/components/PrivateRoute.jsx:10-34`; `wube_db_test.users` roles queried | `docs/PROJECT_FINAL.md` lists only 4 roles (`driver` omitted from spec); runtime RBAC tests `NOT VERIFIED` |
| Self-service forgot/reset password & lockout | **NOT STARTED** | `backend/db/migrations/042_account_recovery_and_security.sql:1-38`; `docs/ACCOUNT_RECOVERY_IMPLEMENTATION.md:24-47` | `042` not applied; `nodemailer` not in `backend/package.json:16-28`; no `/forgot-password` / `/reset-password` routes in `frontend/src/App.jsx` |

### Phase 2 — Database Schema, Migrations, Views & Triggers

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Core tables, views, functions & triggers present | **PARTIAL** | `wube_db_test` `BEGIN READ ONLY` query: `40` tables, `20` views, `31` functions, `36` triggers | `expiry_notifications` table missing (`027_expiry_notifications.sql` not in `_migrations`) |
| Clean reproducible migration chain | **PARTIAL** | `backend/scripts/migrate.js:1-104`; `wube_db_test._migrations`: `27` applied vs `41` files on disk + `3` in `db/migrations/` | Duplicate/conflicting filenames (`005*`, `009*`, `014*`, `025*`), missing numbers (`013, 034`), and `033/035/036/038/039/040/041` hardcoded `IF current_database() <> 'wube_db_test'` |
| `test_rules.sql` (`68` DB constraint/trigger checks) | **NOT VERIFIED** | `backend/db/tests/test_rules.sql:1-950` | Mutating test; `wube_status_tmp` creation failed (`permission denied to create database`) |
| `test_fefo_expired.sql` | **NOT VERIFIED** | `backend/db/tests/test_fefo_expired.sql` present | Same (`CREATEDB` denied) |

### Phase 3 — Catalogue, Products, Pricing & Suppliers

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Category, Brand, Product CRUD + DB `unit` lock & price history | **PARTIAL** | `backend/routes/catalogue.routes.js:11-28`; `backend/routes/product.routes.js:10-16`; triggers `trg_product_price_change`, `trg_products_category_unit_protection`; `wube_db_test`: `38` categories, `208` brands, `31` products, `7` `product_price_history` rows | Admin product filter unit test PASS (`4/4` in `productFilters.test.mjs`); backend API tests `NOT VERIFIED` |
| Delivery Rates CRUD (category/zone + qebele extensions) | **PARTIAL** | `backend/routes/catalogue.routes.js:31-36`; `frontend/src/App.jsx:142`; `wube_db_test.delivery_rates`: `30` rows | Runtime API test `NOT VERIFIED` |
| Supplier CRUD + phone analytics | **PARTIAL** | `backend/routes/supplier.routes.js:9-16`; `wube_db_test.suppliers`: `2` rows | Runtime API test `NOT VERIFIED` |

### Phase 4 — Purchases, Inventory, FEFO & Damages

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Atomic purchase + stock batch + movement + supplier payments | **PARTIAL** | `backend/routes/purchase.routes.js:9-19`; functions `record_purchase`, `void_purchase`, `pay_supplier`; `wube_db_test`: `28` purchases, `28` `stock_batches`, `28` `stock_movements`, `28` `purchase_payments`, `28` `supplier_payments` | `v_supplier_debt` (`ETB 1,460,000.00` paid, `0.00` debt) verified via `BEGIN READ ONLY`; runtime purchase write tests `NOT VERIFIED` |
| Stock visibility views & consistency | **PARTIAL** | `backend/routes/stock.routes.js:9-15`; views `v_stock_by_product`, `v_stock_by_batch`, `v_expiring_batches`, `v_low_stock`, `v_stock_consistency` present | Runtime endpoint checks `NOT VERIFIED` |
| Damage reporting & manager/admin approval (`approve_damage`) | **PARTIAL** | `backend/routes/stock.routes.js:18-22`; function `approve_damage`; `frontend/src/App.jsx:143` | Runtime approve/reject tests `NOT VERIFIED` |
| Automated expiry email alerts | **PARTIAL** | `backend/jobs/expiryNotifications.js:1-179`; `backend/routes/stock.routes.js:31` | Not scheduled in `server.js` (CLI cron only); depends on `nodemailer` (not in `backend/package.json`), `SMTP_HOST` (not set), and `expiry_notifications` table (`missing` in `wube_db_test`) |

### Phase 5 — POS, Sales, Payments & Retailer Credit

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| POS checkout, DB pricing, `shown_total`, quick sale, partial pay, void | **PARTIAL** | `backend/routes/sale.routes.js:9-18`; `backend/routes/payment.routes.js:9-10`; functions `create_sale_with_payment`, `complete_sale`, `void_sale`, `fn_allocate_fefo` | `0` sales in `wube_db_test`; runtime checkout/FEFO/concurrency tests `NOT VERIFIED` |
| Retailer approval, status toggle, debt & credit limits | **PARTIAL** | `backend/routes/retailer.routes.js:9-19`; view `v_retailer_debt` (`Walk-in Customer`, debt `0`) verified `BEGIN READ ONLY` | Runtime credit-limit tests `NOT VERIFIED` |

### Phase 6 — Expenses & Owner Withdrawals

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Expenses CRUD, payment & admin void | **PARTIAL** | `backend/routes/expense.routes.js:9-13`; tables `expenses`, `expense_payments` | `0` rows in `wube_db_test`; runtime API tests `NOT VERIFIED` |
| Owner withdrawals (`admin` only, excluded from P&L) | **PARTIAL** | `backend/routes/withdrawal.routes.js:9-10`; `frontend/src/App.jsx:140`; table `owner_withdrawals` | `0` rows in `wube_db_test`; runtime API tests `NOT VERIFIED` |

### Phase 7 — Reports, Dashboard, Close Month & CSV

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Role-scoped dashboard summary & analytics | **PARTIAL** | `backend/routes/report.routes.js:10-29`; `backend/controllers/report.controller.js:36-98` | Runtime HTTP role-isolation checks `NOT VERIFIED` |
| `v_monthly_pnl`, `v_cash_flow`, `v_balance_snapshot` accuracy | **PARTIAL** | `BEGIN READ ONLY` query on `wube_db_test`: `v_cash_flow` `cash_out=1460000.00`, `v_balance_snapshot` `inventory_value=1460000.00`, `available_cash=-1460000.00` | Golden Month test (`golden-month.manual.js`) `NOT VERIFIED` in this session |
| `close_month()` snapshot immutability & CSV export | **PARTIAL** | `backend/routes/report.routes.js:30-31`; triggers `trg_monthly_snapshots_no_update`/`no_delete` | Runtime snapshot & CSV formula-escape tests `NOT VERIFIED` |

### Phase 8 — Online Storefront, Reservations, Delivery & Driver Portal

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Storefront catalog, cart, checkout, order corrections, refunds | **PARTIAL** | `backend/routes/online.routes.js:19-43`; `frontend/src/App.jsx:71-104`; `frontend/src/pages/customer/{Cart,Checkout,Orders}Page.jsx` | `homeCatalogue.test.mjs` (`2` tests PASS inside `8/8` run); online order concurrency/RBAC tests `NOT VERIFIED` |
| Background reservation expiry cleanup | **PARTIAL** | `backend/server.js:109, 122`; `backend/jobs/reservationCleanup.js:1-79` (`5`-min interval) | Runtime timer cleanup `NOT VERIFIED` |
| Company drivers, delivery assignment & Driver Dashboard | **PARTIAL** | `backend/routes/online.routes.js:46-55`; `frontend/src/App.jsx:144, 157-166`; `wube_db_test.company_drivers`: `2` rows | `driverAssignment.test.mjs` (`2/2` PASS); API delivery workflow tests `NOT VERIFIED` |

### Phase 9 — Chapa Payment Integration

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Chapa initialize, verify & HMAC-SHA256 webhook | **PARTIAL** | `backend/routes/chapa.routes.js:26-30`; `backend/services/chapa.service.js:12-90`; `chapa_transactions` table present | **BLOCKED for staging/prod webhook:** `CHAPA_WEBHOOK_SECRET` not set (`503 WEBHOOK_NOT_CONFIGURED`), `CHAPA_SECRET_KEY` duplicated in `backend/.env:21, 34`, `CHAPA_MODE=test`; contract tests `NOT VERIFIED` |

### Phase 10 — Read-Only AI Business Assistant

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Role-scoped read-only Gemini assistant | **PARTIAL** | `backend/routes/assistant.routes.js:25-27`; `backend/services/assistant.service.js:1-90`; `frontend/src/App.jsx:147-153`; `GEMINI_API_KEY=set` | Live Gemini API & assistant test suites (`gemini-assistant.test.js`, `delivery-and-gemini-ui.test.js`) `NOT VERIFIED` |

---

## 3. DATABASE

- **Active Test Database Inspected (`BEGIN READ ONLY`):** `wube_db_test` on PostgreSQL `18.7` (`x86_64-windows`). Production database `wube_db` was **never connected to, read from, or modified**.
- **Current Migration Version in `wube_db_test`:** `27` rows in `_migrations`; latest applied entry is `id=28`, `name='041_user_password_lifecycle.sql'` (`applied_at=2026-12-05T07:03:36.166Z`). Note `id=21` is absent in sequence.
- **Migrations on Disk vs Applied (`backend/db/migrations/` has `41` files; `db/migrations/` has `3` additional files):**
  - **Applied (`27` rows in `_migrations`):** `001`, `002`, `003`, `004`, `005_quick_fix`, `005_quick_transactions`, `006`, `007`, `008`, `009_partial_payments`, `016_enforce_catalogue_constraints` *(from `db/migrations/`)*, `017_add_image_to_pos_catalog` *(from `db/migrations/`)*, `022`, `023`, `024`, `025_category_unit_architecture`, `026_retailer_activation_status`, `029`, `030`, `033`, `035`, `036`, `037`, `038`, `039`, `040`, `041`.
  - **On disk in `backend/db/migrations/` NOT in `_migrations` (`16` files):** `009_normalize_catalogue.sql`, `010_normalize_catalogue.sql`, `011_supplier_phone_unique.sql`, `012_db_functions.sql` *(applied functions `create_sale_with_payment`, `record_purchase`, `pay_supplier`, `receive_payment` exist in DB without `_migrations` row for `012`)*, `014_fix_fefo_expired_stock.sql`, `014_fix_fefo_expired_stock_clean.sql`, `015_fix_inactive_product_protection.sql`, `018_payment_reconciliation.sql`, `019_fix_supplier_debt_view.sql`, `020_reconcile_test_payments.sql`, `021_sync_initial_sale_payments.sql`, `025_026_production_deploy_final.sql`, `027_expiry_notifications.sql`, `028_expense_void_and_methods.sql`, `031_customer_address_coords.sql`, `032_extensible_catalogue_management.sql`, `042_account_recovery_and_security.sql` *(explicitly marked `PREPARED - DO NOT APPLY WITHOUT EXPLICIT APPROVAL`)*.
  - **Second migration directory (`db/migrations/`):** `016_enforce_catalogue_constraints.sql`, `017_add_image_to_pos_catalog.sql`, `PROPOSED_016_enforce_catalogue_constraints.sql`.
  - **Critical Portability Gap:** Migrations `033`, `035`, `036`, `038`, `039`, `040`, `041` contain `IF current_database() <> 'wube_db_test' THEN RAISE EXCEPTION ...`, blocking `npm run migrate` on `wube_db` or any new staging/production DB.
- **Database Objects Present in `wube_db_test`:**
  - **Tables (`40`):** `_migrations`, `alerts`, `app_settings`, `audit_log`, `brands`, `cart_items`, `carts`, `categories`, `chapa_transactions`, `company_drivers`, `damage_reports`, `deliveries`, `delivery_rates`, `expense_payments`, `expenses`, `monthly_snapshots`, `order_customer_updates`, `order_requests`, `owner_withdrawals`, `payments`, `product_price_history`, `products`, `purchase_items`, `purchase_payments`, `purchases`, `quick_purchases`, `quick_sales`, `retailers`, `reviews`, `sale_allocations`, `sale_items`, `sale_payments`, `sales`, `stock_batches`, `stock_movements`, `stock_reservations`, `supplier_categories`, `supplier_payments`, `suppliers`, `users`.
  - **Missing Tables vs Code/Migrations:** `expiry_notifications` (queried by `backend/jobs/expiryNotifications.js:55, 99` and created by unapplied `027_expiry_notifications.sql`); `account_security_tokens` (planned in unapplied `042_account_recovery_and_security.sql`).
  - **Views (`20`):** `v_balance_snapshot`, `v_cash_flow`, `v_daily_sales`, `v_dashboard_kpis`, `v_expiring_batches`, `v_low_stock`, `v_monthly_pnl`, `v_pos_catalog`, `v_product_profit`, `v_purchase_balance`, `v_retailer_debt`, `v_sale_balance`, `v_sale_price_drift`, `v_sale_profit`, `v_sales_by_category`, `v_sales_heatmap`, `v_stock_by_batch`, `v_stock_by_product`, `v_stock_consistency`, `v_supplier_debt`.
  - **Functions (`31`):** `approve_damage`, `close_month`, `complete_sale`, `create_sale_with_payment`, `fn_allocate_fefo`, `fn_audit_log_immutable`, `fn_enforce_purchase_item_unit`, `fn_enforce_sale_item_unit`, `fn_enforce_stock_batch_unit`, `fn_guard_active_product`, `fn_monthly_snapshots_immutable`, `fn_payment_reference`, `fn_prevent_category_unit_conflict`, `fn_protect_last_admin`, `fn_purchase_items_immutable`, `fn_record_price_change`, `fn_review_after_delivery`, `fn_sale_allocations_immutable`, `fn_stock_movements_immutable`, `fn_supplier_payment_reference`, `fn_update_timestamp`, `fn_validate_product_brand_category`, `fn_validate_product_size`, `fn_verify_sale_allocation_unit`, `pay_supplier`, `receive_payment`, `record_purchase`, `release_expired_reservations`, `reserve_stock`, `void_purchase`, `void_sale`.
  - **Triggers (`36`):** Active immutability (`audit_log`, `monthly_snapshots`, `purchase_items`, `sale_allocations`, `stock_movements`), unit enforcement (`products`, `purchase_items`, `sale_allocations`, `sale_items`, `stock_batches`), price history (`products`), active product guard (`purchase_items`, `sale_items`), last-admin protection (`users`), review-after-delivery (`reviews`), payment refs, and `updated_at` triggers.
- **Current Data State in `wube_db_test`:** `28` purchases (`28` batches, `2,800` units on hand, `inventory_value = ETB 1,460,000.00`), `2` suppliers (`haylush` `560,000.00` paid, `seya` `900,000.00` paid, `0.00` total debt), `208` brands, `38` categories, `31` products, `30` `delivery_rates`, `2` `company_drivers`, `1` retailer (`Walk-in Customer`), `111` users (`1` active `admin`, `107` inactive `admin`, `1` active `manager`, `1` active `retailer`, `1` active `driver`), `0` `sales`, `0` `expenses`, `0` `owner_withdrawals`, `0` `damage_reports`.

---

## 4. TEST RESULTS

| Check / Suite | Command Executed in This Session | Result | Notes & Gaps |
|---|---|---|---|
| **Frontend Vite Production Build** | `cd frontend; npx vite build --outDir .../scratch/vite_dist_check` | **PASS (`exit 0`, `705` modules, `14.46s`)** | Output directed to scratch folder (read-only compliant) |
| **Frontend Unit Tests** | `cd frontend; node --test src/utils/*.test.mjs` | **PASS (`8/8`, `0` fail, `0` skipped)** | Covers `driverAssignment.test.mjs`, `homeCatalogue.test.mjs`, `productFilters.test.mjs` (`2` nested suites + top-level tests) |
| **Frontend ESLint** | `cd frontend; npx eslint . --quiet` | **PASS (`exit 0`)** | `0` lint errors |
| **Backend ESLint** | `cd backend; npx eslint . --quiet` | **PASS (`exit 0`)** | `0` lint errors |
| **`wube_db_test` Read-Only Financial Views Check** | `node .../scratch/inspect_status_readonly.js` (`BEGIN READ ONLY`) | **PASS (`7/7` views queried cleanly)** | `v_supplier_debt` (`0` debt on `ETB 1,460,000.00`), `v_cash_flow` (`cash_out=1,460,000.00`), `v_balance_snapshot` (`inventory_value=1,460,000.00`, `available_cash=-1,460,000.00`) |
| **Throwaway DB Setup (`wube_status_tmp`)** | `node .../scratch/run_tmp_tests.js` | **FAILED (`permission denied to create database`)** | DB user configured in `DATABASE_URL_TEST` lacks PostgreSQL `CREATEDB` privilege |
| **`backend/db/tests/test_rules.sql` (68 SQL checks)** | *Blocked by `wube_status_tmp` failure* | **NOT VERIFIED** | Mutates/resets `_test_results` and inserts test rows; cannot run on `wube_db_test` |
| **`backend/db/tests/test_fefo_expired.sql`** | *Blocked by `wube_status_tmp` failure* | **NOT VERIFIED** | Same |
| **Golden Month (`backend/tests/golden-month.manual.js`)** | *Blocked by `wube_status_tmp` failure* | **NOT VERIFIED** | Same (`backend/tests/golden-month.test.js` deleted in working tree; `.manual.js` remains) |
| **Backend Integration Suites (`backend/tests/*.test.js`, `21` `.test.js` files)** | *Blocked by `wube_status_tmp` failure* | **NOT VERIFIED** | All backend suites require writable test DB (`22` files total in `backend/tests/` incl. `golden-month.manual.js`) |
| **Dependency Security Audit (`npm audit --omit=dev`)** | `cd backend; npm audit --omit=dev` & `cd frontend; npm audit --omit=dev` | **FAIL (Advisories found)** | Backend: `5` (`1` critical `tar`, `2` high incl. `zod`, `2` moderate `glob`); Frontend: `2` (`1` high `react-router-dom` `6.x`, `1` moderate `react-router`) |

---

## 5. API ENDPOINT COVERAGE

Mounted under `/api` (`backend/routes/index.js:24-67`) plus `/health` (`backend/server.js:99-101`):

| Prefix / File | Endpoints & Auth/Roles | Runtime Test (This Session) |
|---|---|---|
| `/health` (`server.js:99`) | `GET /health` (public) | NOT VERIFIED |
| `/api/login`, `/api/auth` (`auth.routes.js:57-68`) | `POST /login` (rate-limited), `POST /register` (rate-limited), `GET /profile` & `/me` (`auth`), `POST /change-password` (`auth`, rate-limited), `GET/POST/PUT /users` (`admin`) | NOT VERIFIED *(no `/forgot-password`, `/reset-password`, `/verify-email`)* |
| `/api/catalogue` (`catalogue.routes.js:11-36`) | Categories & Brands (`GET` public, `POST/PUT/DELETE` `admin`); Products (`GET` `admin/manager/staff/retailer`, `POST` `admin/manager`, `PUT` `admin`, `GET price-history` `admin/manager`); Delivery Rates (`GET` 4 roles, `POST/PUT/DELETE` `admin`) | NOT VERIFIED |
| `/api/products` (`product.routes.js:10-16`) | `GET /`, `GET /:id` (public); `POST`, `PUT /:id`, `DELETE /:id` (`admin/manager`) | NOT VERIFIED |
| `/api/suppliers` (`supplier.routes.js:9-16`) | `GET /`, `GET /:id` (`admin/manager/staff`); `GET /:id/analytics`, `by-phone/:phone/analytics`, `POST`, `PUT`, `DELETE` (`admin/manager`) | NOT VERIFIED |
| `/api/purchases` (`purchase.routes.js:9-19`) | `GET /`, `GET /:id`, `POST /` (`admin/manager/staff`); `GET /supplier-debt`, `/balance`, `supplier-payments/list`, `POST /:id/void`, `/:id/payments`, `supplier-payments` (`admin/manager`) | NOT VERIFIED |
| `/api/stock` (`stock.routes.js:9-31`) | `GET /kpis`, `/by-product`, `/by-batch`, `/expiring`, `/low`, `/movements`, `/damages*`, `POST /damages`, `GET/PUT /alerts` (`admin/manager/staff`); `GET /consistency`, `expiry-notifications`, `PUT /packaging-conversions/:id`, `POST /damages/:id/approve|reject` (`admin/manager`) | NOT VERIFIED |
| `/api/retailers` (`retailer.routes.js:9-19`) | `GET /`, `/walk-in`, `/:id`, `POST /` (`admin/manager/staff`); `GET /summary`, `/debt`, `/payment-overview`, `/:id/analytics`, `PUT /:id` (`admin/manager`); `PATCH /:id/toggle-status`, `POST /:id/approve` (`admin`) | NOT VERIFIED |
| `/api/sales` (`sale.routes.js:9-18`) | `POST /quick`, `quick/:id/payments`, `/checkout`, `/:id/payments`, `GET /quick-list`, `/pos-catalog`, `/`, `/:id` (`admin/manager/staff`); `GET /balance`, `POST /:id/void` (`admin/manager`) | NOT VERIFIED |
| `/api/payments` (`payment.routes.js:9-10`) | `GET /`, `POST /` (`admin/manager/staff`) | NOT VERIFIED |
| `/api/expenses` (`expense.routes.js:9-13`) | `GET /summary`, `/`, `POST /`, `/:id/pay` (`admin/manager`); `POST /:id/void` (`admin`) | NOT VERIFIED |
| `/api/withdrawals` (`withdrawal.routes.js:9-10`) | `GET /`, `POST /` (`admin`) | NOT VERIFIED |
| `/api/reports` (`report.routes.js:10-31`) | `GET /dashboard-summary` (`admin/manager/staff` role-scoped); `GET` analytics/P&L/profits/debtors/snapshots/export (`admin/manager`); `GET /cash-flow`, `/balance`, `POST /close-month` (`admin`) | NOT VERIFIED |
| `/api/online` (`online.routes.js:19-59`) | Catalog (4 roles); Cart/Orders/Cancel/Confirm/Requests/Correct/Reviews (`retailer`); Requests/Order correction/Final-cancel (`admin/manager`); Refund-status, Company drivers provision, Delivery assign (`admin`); Deliveries list/status/delivered (`admin/manager/staff/driver`) | NOT VERIFIED |
| `/api/chapa` (`chapa.routes.js:26-30`) | `POST /initialize`, `GET /verify/:txRef`, `GET /callback` (`auth` + limiter); `POST /webhook`, `POST /callback` (webhook limiter + HMAC/Basic auth) | NOT VERIFIED |
| `/api/assistant` (`assistant.routes.js:25-27`) | `GET /tools`, `POST /run`, `POST /chat` (`admin/manager/staff` + limiter) | NOT VERIFIED |

---

## 6. FRONTEND

- **Production Build & Quality (`frontend/`):** `npx vite build` **PASS** (`705` modules, `14.46s`), `npx eslint . --quiet` **PASS** (`0` errors), `node --test src/utils/*.test.mjs` **PASS** (`8/8`).
- **Route Inventory (`frontend/src/App.jsx:71-169`):**
  - **Public (`MainLayout`):** `/` (`HomePage`), `/products` (`ProductsPage`), `/about` (`AboutPage`), `/contact` (`ContactPage`), `/unauthorized` (`Unauthorized`), `/store` (`Navigate -> /products`), `*` (`Err`).
  - **Auth (no layout):** `/login` (`Login`), `/register` (`Register`), `/change-password` (`PrivateRoute allowMustChangePassword` -> `ChangePasswordPage`).
  - **Retailer (`MainLayout` + `PrivateRoute roles={['retailer']}`):** `/cart` (`CartPage`), `/checkout` (`CheckoutPage`), `/orders` (`OrdersPage`).
  - **Admin / Operations (`AdminLayout` + `PrivateRoute`):** `/admin` (`AdminIndexRoute` -> redirects `driver` to `/driver/dashboard`, else `admin/manager/staff` `DashboardPage`), `/admin/pos`, `/admin/sales`, `/admin/products` (`admin/manager/staff`), `/admin/products/new` & `/:id/edit` (`admin/manager`), `/admin/suppliers` (`admin/manager/staff`), `/admin/suppliers/:id` (`admin/manager`), `/admin/purchases`, `/admin/stock`, `/admin/retailers` (`admin/manager/staff`), `/admin/retailers/:id` (`admin/manager`), `/admin/expenses` (`admin/manager`), `/admin/withdrawals` (`admin`), `/admin/reports` (`admin/manager`), `/admin/delivery-rates` (`admin`), `/admin/damages`, `/admin/deliveries`, `/admin/assistant` (`admin/manager/staff`), `/admin/users` (`admin`).
  - **Driver (`AdminLayout` + `PrivateRoute roles={['driver']}`):** `/driver/dashboard` (`DriverDashboardPage`).
- **Frontend Gaps & Stale Files:**
  - Live interactive browser checks were **not** executed in this read-only session (`NOT VERIFIED` runtime UI).
  - No `/forgot-password` or `/reset-password` route exists (`App.jsx:106-116`).
  - Dead/backup files remain in `frontend/src/components/`: `ProperPurchaseForm.jsx.backup`, `ProperPurchaseForm.jsx.before-dynamic`, plus legacy `StorePage.jsx`, `ProperPurchaseForm.jsx`, `PurchaseSaleForm.jsx`, `CustomCursor.jsx` (`git status` also shows `BrandsPage.jsx` and `CategoriesPage.jsx` deleted in working tree).

---

## 7. SECURITY & AUTH

- **Implemented Controls (Verified in Source):**
  - Authentication (`backend/middleware/auth.middleware.js:13-99`): `HS256` JWT verified against `JWT_SECRET`; every request reloads `role`, `is_active`, `must_change_password`, `password_changed_at`, `token_version` from `users` (and `retailer_id`/`is_active` for retailers); enforces `403 PASSWORD_CHANGE_REQUIRED` until temporary password rotated.
  - Rate Limiters: Login (`5` failed attempts / `15m`), Password Change (`10` / `15m`), Register (`10` / `1h`), Assistant & Chapa user/webhook & Online mutation limiters.
  - Headers & Validation: Helmet CSP (`defaultSrc 'none'`, `frameAncestors 'none'`), strict `FRONTEND_ORIGIN` CORS in `production` (`backend/server.js:27-59`), `x-powered-by` disabled, parameterized SQL queries (`$1, $2...`), Zod `.strict()` schemas, CSV formula injection protection (`escapeCsvCell` in `report.controller.js`), `chapa.service.js:12-90` fail-closed `CHAPA_MODE=test` & webhook HMAC/Basic verification.
- **Security Gaps & Findings:**
  1. **Un-gitignored Live Secret in Workspace:** `scratch/stitch.json` contains a live API key and `.gitignore:1-32` does not ignore `scratch/`.
  2. **Webhook Fail-Closed Misconfiguration:** `CHAPA_WEBHOOK_SECRET` is unset (and Basic Auth vars are absent) in `backend/.env`, causing `POST /api/chapa/webhook` to return `503 WEBHOOK_NOT_CONFIGURED`.
  3. **No Account Lockout or Password Recovery:** Migration `042` (`failed_login_attempts`, `locked_until`, `account_security_tokens`, `email_verified`) is unapplied; no password-reset endpoints or UI exist.
  4. **Dependency Vulnerabilities (`npm audit --omit=dev`):** Backend reports `5` (`1` critical `tar <=8.0.1` under `@mapbox/node-pre-gyp`, `2` high `zod <4.6.6` & `tar`, `2` moderate `glob`); Frontend reports `2` (`1` high & `1` moderate `react-router` / `react-router-dom 6.x`).

---

## 8. ENVIRONMENT

| File | Variable Name | Status | Notes |
|---|---|---|---|
| **Root `.env`** | *(file)* | **MISSING** | Only `backend/.env` and `frontend/.env` exist |
| `backend/.env` (`:2-3`) | `PORT`, `NODE_ENV` | **set**, **set** | `NODE_ENV` is currently `test` (must be `production` for live deployment) |
| `backend/.env` (`:6-12`) | `DATABASE_URL`, `DATABASE_URL_TEST`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | **all set** | Separate test/prod URLs present |
| `backend/.env` (`:15`) | `JWT_SECRET` | **set** | Must be verified unique strong random secret for production |
| `backend/.env` (`:18`) | `FRONTEND_ORIGIN` | **set** | Must match deployed HTTPS origin when `NODE_ENV=production` |
| `backend/.env` (`:21, 34`) | `CHAPA_SECRET_KEY` | **DUPLICATE (placeholder + set)** | Line `21` has placeholder, line `34` overrides with set key |
| `backend/.env` (`:22`) | `CHAPA_WEBHOOK_SECRET` | **not set** | Causes `503 WEBHOOK_NOT_CONFIGURED` |
| `backend/.env` (`:36-38`) | `CHAPA_MODE`, `CHAPA_BASE_URL`, `BACKEND_URL` | **all set** | `CHAPA_MODE` set to test mode (`chapa.service.js:14` blocks non-test) |
| `backend/.env` (`:25-26`) | `EXPIRY_ALERT_EMAIL`, `EXPIRY_WARNING_DAYS` | **set**, **set** | Email delivery still disabled without SMTP |
| `backend/.env` (`:39, 41-43`) | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_TOOL_ITERATIONS` | **all set** | Live Gemini call `NOT VERIFIED` |
| `backend/.env` vs `.env.example` | `CHAPA_WEBHOOK_BASIC_USER`, `CHAPA_WEBHOOK_BASIC_PASS`, `ONLINE_RESERVATION_TTL_MINUTES`, `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | **missing from `backend/.env`** | SMTP + `nodemailer` absent (`backend/package.json:16-28`) |
| `frontend/.env` (`:1`) | `VITE_API_URL` | **set** | Must point to deployed `/api` origin for production build |

---

## 9. BLOCKERS FOR DEPLOYMENT

Ordered strictly by severity:

1. **[CRITICAL] Runtime Backend & Database Test Suites Unverified Against Clean Schema:** Mutating integration suites (`21` `.test.js` files), `test_rules.sql`, `test_fefo_expired.sql`, and `golden-month.manual.js` could not run (`wube_db_test` is protected read-only, and creating `wube_status_tmp` failed with `permission denied to create database`), while `backend/tests/golden-month.test.js` is deleted in git working tree.
2. **[CRITICAL] Migration Chain Broken & Hardcoded to `wube_db_test`:** Migrations `033, 035, 036, 038, 039, 040, 041` execute `RAISE EXCEPTION` if `current_database() <> 'wube_db_test'`, `backend/db/migrations/` contains duplicate/conflicting files (`005*`, `009*`, `014*`, `025*`), `db/migrations/` splits `016/017` out of folder, and `wube_db_test` only records `27` applied migrations (`expiry_notifications` table missing). Running `npm run migrate` on production `wube_db` will fail.
3. **[HIGH] Un-gitignored Workspace Secret (`scratch/stitch.json`):** Contains a live API key in `scratch/`, which is not listed in `.gitignore:1-32`.
4. **[HIGH] Chapa Payment & Webhook Configuration Incomplete / Locked to Test Mode:** `CHAPA_WEBHOOK_SECRET` is unset (`503 WEBHOOK_NOT_CONFIGURED` in `chapa.service.js:81-88`), `CHAPA_SECRET_KEY` appears twice in `backend/.env:21, 34` (placeholder + value), and `backend/.env` has `NODE_ENV=test` & `CHAPA_MODE=test` (`chapa.service.js:12-16` rejects live mode).
5. **[HIGH] Uncommitted Repository State & Backup Clutter:** `git status --short` reports `393` uncommitted changes (`96` modified, `3` deleted, `294` untracked including root status reports, `.ps1`/`.sql` dumps, `ProperPurchaseForm.jsx.backup`, `ProperPurchaseForm.jsx.before-dynamic`).
6. **[HIGH] Account Recovery & Failed-Login Lockout Unfinished:** `042_account_recovery_and_security.sql` is unapplied, `nodemailer` is absent from `backend/package.json`, `SMTP_*` / `APP_BASE_URL` are missing in `backend/.env`, and no `/forgot-password`, `/reset-password`, or account lockout logic exists.
7. **[MEDIUM] Manual-Only Expiry Alert Job Broken Without `027` & `nodemailer`:** `backend/jobs/expiryNotifications.js` is not scheduled by `server.js` and queries missing `expiry_notifications` table (`027_expiry_notifications.sql` unapplied) plus uninstalled `nodemailer`.
8. **[MEDIUM] Production Dependency Advisories:** `npm audit --omit=dev` flags `1` critical (`tar`) + `2` high (`zod`, `tar`) advisories in `backend/` and `1` high (`react-router` / `react-router-dom 6.x`) in `frontend/`.
9. **[LOW] Spec & Role Documentation Drift:** `docs/PROJECT_FINAL.md` omits `driver` role, Section 7, Section 11, and migration list, while `docs/PROJECT_FINAL.md:84-85` contains contradictory test DB instructions (`Never run destructive tests against wube_db` vs `All automated and manual SQL tests run on wube_db only`).

---

## 10. DEPLOYMENT CHECKLIST

- [ ] Remove/rotate exposed key in `scratch/stitch.json` and add `scratch/` to `.gitignore`.
- [ ] Reconcile, deduplicate, and parameterize database migrations (`001`–`041`, including `027` / `031` / `032`, removing `current_database() <> 'wube_db_test'` locks) and verify clean migration build from zero on a clean throwaway DB.
- [ ] Run full `test_rules.sql` (`68` checks), `test_fefo_expired.sql`, `golden-month.manual.js` (`12` checks), and `cd backend && npm test` (`21` suites) on a throwaway DB with zero failures.
- [ ] Configure production `backend/.env` (`NODE_ENV=production`, strong `JWT_SECRET`, single valid `CHAPA_SECRET_KEY`, set `CHAPA_WEBHOOK_SECRET`, live `FRONTEND_ORIGIN`, `BACKEND_URL`, and `VITE_API_URL` in `frontend/.env`).
- [ ] Decide Chapa go-live policy (`chapa.service.js:12-16` currently blocks `CHAPA_MODE !== 'test'`) and verify webhook signature end-to-end.
- [ ] Approve & apply `042_account_recovery_and_security.sql`, install `nodemailer`, configure `SMTP_*` / `APP_BASE_URL`, implement forgot/reset password & lockout, and schedule `expiryNotifications.js` if email alerts are required.
- [ ] Review/update dependency advisories (`npm audit --omit=dev`), remove backup/stale files, and commit a clean release branch/tag.
- [ ] Verify live startup against target DB (`GET /health`, login/RBAC/POS/Online/Reports/Assistant browser smoke checks).

---

## COMPLETE SYSTEM UNDERSTANDING

### 1. Core Purpose & Users
- **Purpose:** End-to-end ERP and B2B online ordering platform for Ethiopian beverage distribution (`Water` & `Juice` tracked in `Dozen`; `Soft Drinks` in `Crate`), tracking supplier procurement, batch-level FEFO stock & expiry, POS & online sales, partial payments & retailer credit, delivery fees & driver dispatch, operational expenses & owner withdrawals, profitability P&L / cash-flow reporting, and read-only AI analytics.
- **Roles & Capabilities (`backend/routes/*.routes.js`, `frontend/src/App.jsx`):**
  - `admin`: Full access — user CRUD (`UsersPage`), delivery rates (`DeliveryRatesPage`), owner withdrawals (`WithdrawalsPage`), `close_month` (`POST /api/reports/close-month`), cash-flow/balance views, retailer approval & status toggle, company driver provisioning & delivery assignment, category/brand CRUD, expense/refund status mutations, plus all manager/staff operations.
  - `manager`: Operations & financial management — purchases, product creation/management, supplier/retailer analytics, expense creation/payment, damage approve/reject, P&L & sales reports, CSV exports, order request/correction approval, deliveries, POS, assistant. Restricted from `Users`, `Withdrawals`, `Delivery Rates`, `cash-flow`, `balance`, `close-month`, `voidExpense`, retailer approve/toggle, driver provisioning/assignment, category/brand mutations.
  - `staff`: Counter & warehouse operations — POS (`POSPage`), sales & sale payments (`SalesPage`), stock/movements & reporting damages (`StockPage`, `DamagesPage`), purchases creation/listing (`PurchasesPage`), read-only product/supplier/retailer lists, deliveries view/status, role-scoped non-financial dashboard & assistant. Blocked from financials, reports, edits/voids, approvals, and user admin.
  - `retailer`: B2B customer portal — browse catalog (`/products`), manage cart (`/cart`), checkout & Chapa pay (`/checkout`), view/cancel/correct/request/confirm-delivery on own orders (`/orders`), submit delivery-verified reviews. Strictly scoped to `req.user.retailer_id`.
  - `driver`: Dedicated mobile-first portal (`/driver/dashboard`) — view own assigned company-car deliveries only and update delivery status (`transitionStatus` / `markDelivered`). Redirected away from admin dashboard (`App.jsx:56`).
  - `Public Visitor`: Unauthenticated browsing of `/`, `/products`, `/about`, `/contact`, `/login`, `/register`, `GET /api/products`, `GET /api/catalogue/categories|brands`.

### 2. Complete Business Flow
1. **Procurement (`purchases` -> `stock_batches`):** Manager/Staff/Admin selects supplier + products + cost + expiry date (`record_purchase` / `purchase.service`). Atomically creates `purchases`, `purchase_items`, `stock_batches` (capturing category unit via trigger), `stock_movements` (`purchase`), and optional initial `purchase_payments` / `supplier_payments`.
2. **Stock & Reservations:** Available stock equals `quantity_on_hand` minus active non-expired `stock_reservations`. Background job `reservationCleanup.js` (`5`-min interval) expires stale online reservations and voids unpaid pending online orders.
3. **POS & Online Ordering (`sales` -> `sale_allocations`):** Backend reads authoritative `products.unit_price` (comparing `shown_total` to reject stale carts with `409 PRICE_CHANGED`), computes `delivery_rates` fee (`fee_per_order + fee_per_crate * qty` as **revenue**), checks retailer `is_approved` + `credit_limit`, runs `complete_sale()` (`fn_allocate_fefo`) to deduct oldest unexpired `stock_batches` (`expiry_date > CURRENT_DATE`), logs `sale_allocations` & `stock_movements`, and records `sale_payments`/`payments`.
4. **Online Chapa & Order Lifecycle:** Retailer checkout reserves stock and initializes Chapa (`chapa.service.js`); webhook (`POST /api/chapa/webhook`) or `GET /api/chapa/verify/:txRef` finalizes payment idempotently. Orders progress through driver assignment (`deliveries`, `company_drivers`), `DriverDashboardPage` status transitions, and customer delivery confirmation / post-delivery reviews (`fn_review_after_delivery`).
5. **Losses, Expenses & Withdrawals:** Damages start `pending` with zero stock effect until `approve_damage()` deducts batch quantity and records `damage_loss`; `expenses` reduce net profit & cash flow; `owner_withdrawals` reduce cash flow **only** without affecting P&L profit.
6. **Financial Reporting & Month Close:** Views (`v_monthly_pnl`, `v_cash_flow`, `v_balance_snapshot`, `v_product_profit`, `v_retailer_debt`, `v_supplier_debt`) feed `ReportsPage`, role-scoped `DashboardPage`, CSV exports, read-only Gemini assistant tools, and immutable `close_month()` -> `monthly_snapshots`.

### 3. Architecture Map
- **Frontend (`frontend/src/`):** React 18 SPA -> React Router v6 (`App.jsx`) + `AuthContext` -> `api.service.js` / `auth.service.js` (`fetch` with JWT `Authorization` header & `401`/`403 PASSWORD_CHANGE_REQUIRED` event dispatchers) -> `MainLayout` / `AdminLayout`.
- **Backend (`backend/`):** Express app (`server.js`: Helmet, CORS, `express.json` with `rawBody` capture, request UUID JSON logger, `/api` router, `notFound`, `errorHandler`) -> `middleware/auth.middleware.js` + rate limiters -> `routes/*.routes.js` -> `controllers/*.controller.js` (Zod `.strict()` validation) -> `services/*.service.js` (`pg` transactions + `decimal.js` financial arithmetic) -> PostgreSQL `18.7` views, triggers, and PL/pgSQL functions + `jobs/reservationCleanup.js`.

### 4. Technology Stack
- **Runtime / Language:** Node.js `v24.11.0`, npm `11.6.1`, CommonJS backend, ES Module React frontend.
- **Backend Libraries (`backend/package.json`):** `express ^4.21.0`, `pg ^8.13.0` (raw parameterized SQL, no ORM), `decimal.js ^10.4.3`, `zod ^3.23.8`, `jsonwebtoken ^9.0.2`, `bcrypt ^5.1.1`, `helmet ^7.1.0`, `cors ^2.8.5`, `express-rate-limit ^7.4.0`, `@google/genai ^3.6.1`, `dotenv ^16.4.5`, dev `eslint ^9.11.0`.
- **Frontend Libraries (`frontend/package.json`):** `react ^18.3.1`, `react-dom ^18.3.1`, `react-router-dom ^6.26.2`, `recharts ^2.12.7`, `decimal.js-light ^2.5.1`, `tailwindcss ^3.4.13`, `vite ^5.4.8`.
- **Database:** PostgreSQL `18.7` (`psql 18.7`, PL/pgSQL).

### 5. Key Design Decisions & Why
- **Authoritative DB Pricing & Financial Math:** Product prices come strictly from `products` in PostgreSQL and money uses `decimal.js` (`ROUND_HALF_UP`, `precision 20` in `backend/utils/money.js:3-6`) + `NUMERIC(12,2)` columns to eliminate JS floating-point drift and client price tampering.
- **Trigger-Enforced Immutability & Category Units:** `audit_log`, `monthly_snapshots`, `purchase_items`, `sale_allocations`, and `stock_movements` reject `UPDATE`/`DELETE` at the DB layer; category packaging units (`Dozen` vs `Crate`) are locked across purchases, stock batches, and sales via DB triggers so unit mismatches cannot corrupt inventory math.
- **Per-Request DB Auth Reload:** `authenticate()` queries `users` on every protected call rather than trusting stateless JWT claims, ensuring instant revocation on role demotion, deactivation, or `token_version` bump.
- **Read-Only AI Tool Sandbox:** Gemini (`assistant.service.js`) only receives read-only query functions (`assistantTools.service.js`) scoped by `req.user.role`, preventing prompt-injected mutations or unauthorized financial disclosure.

### 6. Edge Cases & Protections Already Implemented
- **Stale Cart / Price Drift Guard:** `shown_total` comparison rejects checkout with `409 PRICE_CHANGED` if prices updated since cart render.
- **FEFO & Expired Stock Isolation:** `fn_allocate_fefo` allocates earliest-expiring batches with `expiry_date > CURRENT_DATE` and `quantity_on_hand > 0`.
- **Concurrent Online & POS Overselling Guard:** `stock_reservations` + row locks + background cleanup prevent double allocation across simultaneous online & walk-in POS checkouts.
- **Last-Admin & Protected Account Locks:** DB trigger `fn_protect_last_admin` + `isProtectedOwner` / `isProtectedSystemAccount` checks in `auth.service.js:14-22` block removing the final active admin.
- **Overpayment, Unpaid Dispatch & Post-Delivery Review Guards:** DB checks/triggers reject overpayments beyond order/purchase balance, dispatch without cleared payment, and reviews prior to verified delivery.
- **Chapa Webhook & CSV Hardening:** Raw-body timing-safe HMAC-SHA256 verification fails closed (`503`) if unconfigured; `escapeCsvCell` neutralizes spreadsheet formula prefixes (`=`, `+`, `@`, `\t`, `\r`, non-numeric `-`).

### 7. Dependencies & External Services
- **PostgreSQL 18.7 (`pg`):** Core relational data store & transactional rule engine (local server; reachable in read-only audit).
- **Chapa Payment API (`https://api.chapa.global` / `v1`):** External payment gateway; restricted to `CHAPA_MODE=test` in code and missing `CHAPA_WEBHOOK_SECRET` in `backend/.env`.
- **Google Gemini API (`@google/genai`):** Powers `/admin/assistant`; `GEMINI_API_KEY` set in `backend/.env` (live call not verified in read-only audit).
- **SMTP Mailer (`nodemailer`):** **Optional / Incomplete** — referenced in `backend/jobs/expiryNotifications.js:75`, not listed in `backend/package.json` dependencies, and `SMTP_HOST` is unset in `backend/.env`.
