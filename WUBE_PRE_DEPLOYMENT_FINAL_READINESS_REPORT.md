# Wube Beverage — Pre-Deployment Hardening & Final Readiness Report

**System:** Wube Beverage — Beverage Distribution Management and Profitability Analysis System  
**Date:** 2026-12-03  
**Workspace:** `c:\Users\HP\Downloads\wube`  
**Target Development Database:** `wube_db_test` (`PostgreSQL`, backend port `5670`)  
**Production Database Status (`wube_db`):** **UNTOUCHED / NEVER MODIFIED**

---

## 1. Final Deployment Verdict

### Verdict: **READY WITH CONDITIONS**

All application-level security/RBAC fixes, financial & void-reversal invariants, Chapa webhook fallback & fail-closed checks, Gemini AI Business Assistant tool & label fixes, frontend UI/accessibility/error-handling upgrades, route code-splitting (`117.48 kB` entry JS, zero Vite warnings), all **51/51** backend automated tests across all 14 `.test.js` files, all **2/2** frontend homepage utility tests, and `wube_db_test` cleanup & read-only reconciliation are complete and verified.

Deployment to production (`wube_db`) is **conditional** on completing four operational cutover steps before go-live:

1. **Production Environment Secrets (`.env`):** Set `NODE_ENV=production`, a production-strength `JWT_SECRET`, live `CHAPA_MODE` / `CHAPA_SECRET_KEY`, and **either `CHAPA_WEBHOOK_SECRET` or `CHAPA_WEBHOOK_BASIC_USER` / `CHAPA_WEBHOOK_BASIC_PASS`** (currently unset in `.env`, causing Chapa webhook endpoints to fail closed with HTTP `503`).
2. **Production Database Migration Alignment (`wube_db`):** Production `wube_db` was intentionally left untouched at **19 applied migrations** (latest: `027_expiry_notifications.sql`), while `wube_db_test` has **23 applied migrations** (up through `037_fix_create_sale_with_payment_unit.sql`). Before cutting over to `wube_db`, take a verified `pg_dump` backup and review/apply the required schema & function migrations (`028`–`037`) deliberately (do not blindly run legacy duplicate files in `backend/db/migrations/`).
3. **Manual User Browser Acceptance Pass:** Execute the manual browser checklist in Section 11 against `wube_db_test`.
4. **Optional Frontend ESLint Configuration:** `npm --prefix frontend run lint` currently fails because `eslint .` scans generated `frontend/dist/` output and lacks a configured browser globals environment (unrelated to runtime builds, which pass cleanly with `vite build`).

---

## 2. Database Safety, Verified Backups & Production Isolation

Every database modification was guarded by `SELECT current_database() = 'wube_db_test'` and preceded by verified non-empty `pg_dump` backups in `backend/db/backups/`:

| Backup File | Target DB | Verified Size (Bytes) | Purpose |
|---|---|---:|---|
| `backend/db/backups/wube_db_test_pre_036_2026-12-03T07-00-01.sql` | `wube_db_test` | `530,957` | Pre-Migration `036` backup |
| `backend/db/backups/wube_db_test_pre_cleanup_2026-12-03T07-10-17.sql` | `wube_db_test` | `569,169` | Pre-Phase 6 test-data cleanup backup |
| `backend/db/backups/wube_db_test_pre_037_2026-12-03T07-58-19.sql` | `wube_db_test` | `726,514` | Pre-Migration `037` backup |

### Production vs Development Database Comparison (Observed Post-Verification Read-Only Check)

| Metric | `wube_db_test` (Development / Test) | `wube_db` (Production — Untouched) |
|---|---:|---:|
| `_migrations` count | `23` | `19` |
| Latest `_migrations` entry | `037_fix_create_sale_with_payment_unit.sql` | `027_expiry_notifications.sql` |
| `products` (total / active) | `240` / `32` | `9` / `8` |
| `sales` (total rows) | `179` | `1` |
| `purchases` (total rows) | `259` | `4` |
| `users` (total rows) | `423` | `2` |
| `delivery_rates` (total rows) | `30` (`10` zones `Qebele 01`–`10`) | `0` |

> [!WARNING]
> **Migration Registry Advisory (`backend/db/migrations/`):** On disk, `backend/db/migrations/` contains 40 files including historical superseded/duplicate files (e.g., `009_normalize_catalogue.sql`, `010_normalize_catalogue.sql`, `014_fix_fefo_expired_stock_clean.sql`, `025_026_production_deploy_final.sql`, `028_expense_void_and_methods.sql`, `031_customer_address_coords.sql`, `032_extensible_catalogue_management.sql`) alongside `.bak`/`.disabled`/`.completed` artifacts. When preparing `wube_db`, reconcile `_migrations` explicitly rather than running unreviewed duplicate `.sql` files blindly.

---

## 3. Schema & Database Function Changes Applied (`wube_db_test` Only)

1. **`backend/db/migrations/036_pre_deployment_financial_and_integrity_fixes.sql`** (rollback: `backend/db/rollbacks/036_rollback.sql`):
   - Added soft-reversal columns (`status IN ('active', 'reversed')`, `voided_at`, `voided_by`) to `payments` and `sale_payments`; repaired `4` previously voided sales (`248`, `260`, `272`, `284`) with stale `amount_paid = 520`.
   - Added `payment_method`, `payment_reference`, `status IN ('active', 'voided')`, and `product_id` to `quick_sales`.
   - Updated `void_sale()` to reject already-delivered orders, cancel pending `deliveries`, cancel active `stock_reservations`, restore FEFO `stock_batches` with `stock_movements` (`void_sale`), soft-reverse active `payments` & `sale_payments`, reset `sales.amount_paid = 0` and `payment_status = 'unpaid'`, and record `VOID_SALE` audit details.
   - Updated `v_sale_balance`, `v_balance_snapshot` (including active `quick_sales` receivables and `quantity_on_hand > 0`), `v_monthly_pnl`, `v_cash_flow`, `v_dashboard_kpis`, `v_sales_by_category` (joining `sales WHERE status = 'completed'`), and `close_month()`.
2. **`backend/db/migrations/037_fix_create_sale_with_payment_unit.sql`** (rollback: `backend/db/rollbacks/037_rollback.sql`):
   - Fixed a latent stored-procedure mismatch in `create_sale_with_payment()` discovered while running `pos-payment-sync.test.js` against Water products: updated it to fetch `COALESCE(c.category_unit, 'Crate')` from `categories` and populate `sale_items.sale_unit`, preventing `fn_enforce_sale_item_unit()` failures for `Water`/`Juice` (`Dozen`), and updated its `owner_delivery` calculation to apply active Qebele per-unit rates.

---

## 4. Gemini AI Business Assistant Fixes

- **`backend/services/assistantTools.service.js`:**
  - `compare_sales_periods`: enforced `assertPeriodCustomBounds()` across both current and previous periods, aligned `cogs`/`cost_of_goods_sold` and `total_collected`/`cash_collected`, and exposed `outstanding_credit`.
  - `get_monthly_profitability`: returned `created_at::text AS closed_at` cleanly.
  - `staff` `get_inventory_summary` & `get_damage_summary`: standardized output keys (`total_units`, `active_products`, `expired_batches`, `near_expiry_batches`, `total_reports`, `pending_reports`, `approved_reports`, `rejected_reports`, `total_loose_bottles`).
  - `get_online_order_summary`: filtered explicitly by `is_online = true`.
- **`backend/services/assistant.service.js`:** Added `formatTrendDateLabel()` handling both `d.sale_date` and `d.date` (`Date` objects and `YYYY-MM-DD` strings).
- **`backend/services/report.service.js`:** Converted KPI and financial statement arithmetic to `Decimal` (`.toDecimalPlaces(2)`) and fixed `getStockAnalytics().by_category` to filter `WHERE COALESCE(c.is_active, true) = true` using dynamic `c.category_unit`.
- **`backend/tests/gemini-assistant.test.js`:** Expanded verification covering all tool fixes and visual trend labels (passing including live Gemini calls).

---

## 5. Security & RBAC Hardening

Updated `WUBE_SECURITY_AND_RBAC_AUDIT.md` Section 6 with complete remediation details:

- **Input/URL/ID/CSV Validation & Privilege Controls:**
  - `backend/controllers/stock.controller.js` (`safeEvidenceUrlSchema` `^https?://`, positive `parseId`, capped `limit <= 200`) & `frontend/src/pages/admin/DamagesPage.jsx` (`^https?://` link check).
  - `backend/controllers/product.controller.js` (`safeImageUrlSchema` `^https?://` or `/assets/`, blocked non-admin initial `price` on `POST`, positive `parseId`).
  - `backend/controllers/catalogue.controller.js` (blocked non-admin initial `unit_price` on `POST`, positive `parseId`).
  - `backend/controllers/retailer.controller.js` (`403` for non-admin `credit_limit`/`is_active` mutations, positive `parseId`).
  - `backend/controllers/report.controller.js` (`escapeCsvCell` neutralizing leading `^[=+\t\r@]` and non-numeric `-` formulas in CSV exports).
  - `backend/services/supplier.service.js` (`400` instead of `500` on empty `PUT`).
- **Auth, Rate Limiting & Transport Security:**
  - `backend/server.js` (`app.set('trust proxy', 1)` and gated `^http://localhost:\d+$` CORS to `NODE_ENV !== 'production'`).
  - `backend/routes/auth.routes.js` (`registerLimiter` 10/hr/IP on `POST /register`) & `backend/services/auth.service.js` (`LOWER(email)` normalization, blocked admin self-deactivation with `403`).
  - `backend/routes/chapa.routes.js` (`chapaWebhookLimiter` 60/min on `POST /webhook` & `POST /callback`); cleaned dead `'owner'` roles in `stock.routes.js`, `expense.routes.js`, `report.routes.js`.
  - Updated `backend/tests/phase1-gate.test.js` into a `node:test` suite running strictly against `wube_db_test` on an ephemeral port (`0`), eliminating legacy direct connections to `DATABASE_URL` (`wube_db`) and hardcoded port `5670`.
- **Frontend Route & PWA Guards:**
  - `frontend/src/App.jsx` (per-role `<PrivateRoute>` guards, `AdminIndexRoute`, `roles={['retailer']}` on `/cart`, `/checkout`, `/orders`) & `frontend/src/components/layout/AdminLayout.jsx` (explicit `roles` on all 17 admin nav entries).
  - `frontend/public/sw.js` (`v4`, excluded `/api/` caching except `GET /api/products`).

---

## 6. Financial, POS & Data Integrity Fixes

- `backend/services/sale.service.js`: POS enforces configured delivery zones (`422 DELIVERY_RATE_NOT_CONFIGURED`) and records `delivery_rate_applied`; `quickSale()` validates active products, executes FEFO stock deduction with `stock_movements`, records weighted `unit_cost`, and persists `payment_method`.
- `backend/services/payment.service.js`, `report.service.js`, `retailer.service.js`, `assistantTools.service.js`, `assistantForecast.service.js`: consistently exclude reversed/voided payments (`status = 'active'`) and report accurate method breakdowns.
- `backend/services/withdrawal.service.js` & `withdrawal.controller.js`: cast `withdrawal_date::text`, enforce `<=` end-date bounds, and persist clean `YYYY-MM-DD` dates across UTC+3 boundaries.
- `backend/controllers/purchase.controller.js`: accepts extensible category/size/unit strings; `frontend/src/pages/admin/POSPage.jsx` fetches `activeOnly=true`.

---

## 7. Chapa Payment & Webhook Readiness

- `backend/services/chapa.service.js`: added `data.chapa_reference || data.reference || null` fallback across all four database reference persistence sites and expanded `handleWebhook` reference extraction (`body.reference`, `body.data.*`).
- `backend/tests/chapa-v2-contract.test.js`: verifies v1 `data.reference` fallback persistence, `503 WEBHOOK_NOT_CONFIGURED`, and HTTP `401` invalid HMAC rejection.
- **Current Environment Flags Observed (Values Redacted):**
  - `PORT=5670`, `CHAPA_MODE=test`
  - `HAS_DATABASE_URL=true`, `HAS_DATABASE_URL_TEST=true`, `HAS_JWT_SECRET=true`, `HAS_GEMINI_API_KEY=true`, `HAS_CHAPA_SECRET_KEY=true`
  - `HAS_CHAPA_WEBHOOK_SECRET=false`, `HAS_WEBHOOK_BASIC_AUTH=false`

---

## 8. Test-Database Cleanup & Post-Cleanup Reconciliation (`wube_db_test`)

After running the final automated test suite, an idempotent transactional cleanup pass ran on `wube_db_test` (using sanctioned `void_sale()`, `void_purchase()`, soft deactivation `is_active = false`, `quick_sales` `'voided'` updates, and `'adjustment'` `stock_movements` on deactivated test products):

- **Restored `Qebele 02` Warehouse Rate:** On `2026-12-02T19:04:02Z`, `Qebele 02` had been modified to `5.00 ETB` during manual UI exploration, which caused `qebele-delivery-cart.test.js` to fail on initial run; restored `Qebele 02` to `0.00 ETB` (warehouse zone default; re-editable anytime at `/admin/delivery-rates`).
- **Protected Genuine & Baseline Records:** Kept active categories (`3`: `Water`, `Soft Drinks`, `Juice`), active brands (`9`: `Dega`, `One`, `Delta`, `Mirinda`, `Coca`, `Alang`, `KK`, `Gold`, `selam`), active genuine catalogue products (`32`), genuine active users (`3`: `admin@wube.com`, `wubedev21@gmail.com`, `jema@gmail.com`), genuine active retailers (`3`: `Walk-in Customer`, `Wube Dev`, `jemal `), genuine suppliers (`7`: `2, 3, 4, 57, 61, 62, 66`), `damage_id = 1`, `withdrawal_id IN (1, 3)`, and genuine orders (`sale_id IN (1, 199, 309, 310)`).
- **Cleaned Synthetic Test Clutter (Pre- + Post-Test Cleanup):** Voided non-delivered synthetic test sales (`62` + `16`), voided synthetic `quick_sales` (`14` + `5`, `0` remaining active), removed synthetic `TEST_` `damage_reports` (`5`) and `Auto date test` / `Ph4 date check` `owner_withdrawals` (`4` + `5`), voided untouched unpaid synthetic purchases (`33` + `10`), deactivated synthetic users/retailers/suppliers/products (`119+30` users, `39+10` retailers, `45+15` suppliers, `14+10` test products), and zeroed leftover batches on inactive test products (`27` + `10`).

### Post-Cleanup `wube_db_test` State (Observed Read-Only Verification)

- **Active Counts:** `3` categories, `9` brands, `32` products (`GET /api/products?activeOnly=true` returns `32`), `3` users, `3` retailers, `7` suppliers, `0` active `quick_sales`, `1` open delivery (`sale_id = 309` for `Wube Dev`), `10` active Qebele delivery zones (`Qebele 02 = 0.00 ETB`), `3` low-stock products (`selam water` `0.25L`, `0.5L`, `1L`), `0` expired active stock batches.
- **`v_balance_snapshot`:**
  - `inventory_value`: `165,765.00` ETB
  - `total_receivable`: `0` ETB
  - `total_payable`: `247,390.00` ETB (includes `112,000.00` sample catalogue stock from `wub and alem` plus historical/partial-payment test-run purchases whose immutable `supplier_payments`/`purchase_items` were preserved)
- **Historical & Trigger Reconciliation Notes:**
  - `2026-11-01` `v_monthly_pnl` (`revenue 660.00, cost_of_goods 540.00, gross_profit 120.00, expenses 100.00, damage_loss 180.00, net_profit -160.00`) reconciles to the cent with immutable `monthly_snapshots` (`snapshot_id = 1`).
  - `2026-11-01` `v_cash_flow` `cash_out` (`15,130.00`) remains higher than `snapshot_id = 1` (`950.00`) due to immutable Nov 26–28 `supplier_payments` records, and `active_sales = 12` includes `8` `delivered` test fixtures that `void_sale()` properly refuses to void.
  - Historical directly-inserted SQL test `stock_batches` pre-cleanup had missing initial `'purchase'` rows in immutable `stock_movements`; all application purchase, sale, quick-sale, damage, and void paths now emit `stock_movements` consistently.

---

## 9. Frontend UI/UX, Accessibility & Bundle Optimization

- Fixed dynamic homepage carousel/category bento (`frontend/src/utils/homeCatalogue.js`, `HomePage.jsx`, `FeaturedCarousel.jsx`, `CategoryBento.jsx`) using live `/api/products?activeOnly=true` and `/api/catalogue/categories?activeOnly=true` with error/loading/retry states.
- Fixed `CartPage.jsx` numeric draft quantity input (commit on blur/`Enter`, `min="1"`, `✕` delete), stretched checkboxes (`index.css`), `DashboardPage.jsx` & `OrdersPage.jsx` error banners + Retry buttons, `CustomCursor.jsx` `(pointer: fine)` + reduced-motion gating, and dark-theme alignment on `Err.jsx` (`404`) and `Unauthorized.jsx` (`403`).
- Unified `Wube Beverage` branding (`Qebele 02`, `info@wubebeverage.com`, `0` matches for `Adem|Muhye|hello@wubebeverage`).
- Added route-level `React.lazy()` + `Suspense` in `frontend/src/App.jsx` and chunk splitting (`d3-vendor`, `charts`) in `frontend/vite.config.js`: entry bundle reduced from `1,138.15 kB` to **`117.48 kB`** (`32.81 kB` gzip), largest chunk **`491.54 kB`** (`charts`), **zero build warnings**.

---

## 10. Automated Verification Summary (Executed After Final Edits)

| Verification Command | Scope | Result | Notes |
|---|---|---:|---|
| `npm --prefix backend test` (`node --test --test-concurrency=1 tests/*.test.js`) | All `14` backend `.test.js` files (`13 suites`, `51` test cases) | **`51 passed, 0 failed, 0 skipped`** (`36,281 ms`) | Run after final edit (`037`, `pos-payment-sync.test.js`, `payment-integrity.test.js`, `phase1-gate.test.js`, `backend/package.json`); includes live Gemini & Chapa sandbox contract checks. Followed by idempotent post-test DB cleanup + read-only verification. |
| `node --test frontend/src/utils/homeCatalogue.test.mjs` | Storefront homepage product/category aggregation | **`2 passed, 0 failed, 0 skipped`** | Ran sandboxed (`BypassSandbox: false`). |
| `npm --prefix frontend run build` | Production Vite build (`698` modules) | **Passed (`0` errors, `0` warnings)** (`7.54s`) | Largest chunk `charts`: `491.54 kB`; entry `index`: `117.48 kB` (`32.81 kB` gzip). |
| `Get-ChildItem ... \| Select-String "Adem\|Muhye\|hello@wubebeverage"` | `frontend/src`, `frontend/public`, `frontend/index.html` | **`0` matches** | Clean branding sweep. |
| Post-cleanup read-only API & DB verification (`verify_post_cleanup_readonly.js`, `verify_prod_untouched.js`) | `wube_db_test` state & `wube_db` untouched check | **Passed** | Confirmed `32` API products, `3` categories, `10` zones (`Qebele 02 = 0.00`), `total_receivable = 0`, `wube_db` untouched at `19` migrations (`027`). |

> [!NOTE]
> `npm --prefix frontend run lint` (`eslint .`) failed (`430` errors, `77` warnings) primarily because `eslint .` scans `frontend/dist/` build artifacts and lacks a browser globals config; `backend/db/tests/test_fefo_expired.sql` and `test_rules.sql` were not executed because they expect legacy `Eden` seed fixtures / mutate rows directly.

---

## 11. Manual Browser Testing Checklist for the User

Start backend (`PORT=5670`) and frontend (`npm --prefix frontend run dev` on `http://localhost:5174`), then verify:

1. **Public Storefront (`/` & `/products`, `/about`, `/contact`, `/nonexistent`):**
   - Homepage Featured Products and Category Bento match live active catalogue (`32` items across `3` categories, no hardcoded `Adem`/`Muhye` references).
   - Product search, category filters, Water/Juice size filters, and Google Drive image fallbacks render cleanly; `/nonexistent` renders the dark `Wube Beverage` `404` page.
2. **Retailer Cart, Qebele Checkout & Chapa (`wubedev21@gmail.com` or `jema@gmail.com`):**
   - `/cart`: typing or clearing quantity commits cleanly on blur/`Enter`, checkboxes stay square, and selective item checkout preserves unselected cart items.
   - `/checkout`: selecting `Qebele 02` shows `0 ETB` delivery fee; `Qebele 05` calculates `30 ETB × total units`; pickup shows `0 ETB`.
   - Initialize Chapa test checkout, complete sandbox payment/return redirect, and verify `/orders` status & error/Retry banner behavior (`GET /health` returns `{ success: true, data: { status: "ok" } }`).
3. **RBAC & Admin Portal (`admin@wube.com` + Staff/Driver/Retailer accounts):**
   - Retailer account cannot access `/admin` routes (`403` / redirect to dark `/unauthorized`); Driver sees Deliveries only; Staff cannot create/edit product prices or access `/admin/reports`, `/admin/expenses`, `/admin/withdrawals`, `/admin/delivery-rates`, or `/admin/users`.
   - `/admin/products/new`: dynamic Water/Juice multi-size creation + inline `+ Add New Brand` + Drive image preview.
   - `/admin/delivery-rates`: confirm `Qebele 02` fixed distributor location badge and `Qebele 01`–`10` rates.
   - `/admin/assistant`: test Gemini queries (`compare sales`, `monthly profitability`, `low stock`, `damage summary`, `online orders`) and confirm trend charts render with formatted dates.
   - `/admin/pos`, `/admin/sales`, `/admin/withdrawals`, `/admin/damages`: record a quick sale/POS sale, void an un-delivered sale (confirm stock & payments reverse cleanly), log an owner withdrawal and filter by date, and review safe damage evidence URLs.
