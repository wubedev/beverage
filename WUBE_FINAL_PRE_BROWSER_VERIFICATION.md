# Wube Beverage — Final Pre-Browser Verification Report

**Generated:** 2026-12-03  
**Development/Test Database Verified:** `wube_db_test` (23 migrations through `037_fix_create_sale_with_payment_unit.sql`)  
**Production Database:** `wube_db` — **READ-ONLY INSPECTED, UNTOUCHED** (`19` migrations through `027_expiry_notifications.sql`)  
**Scope Notice:** This report assesses readiness for **manual browser testing** on the development environment (`wube_db_test`) only. It does **not** claim production readiness, and manual UI interaction tests were not run in this verification pass.

---

## Executive Verdict

**VERDICT: `READY FOR MANUAL BROWSER TESTING`**

All backend API, security, financial, Chapa Test Mode, FEFO, Qebele delivery rate, and database integrity verification checks passed after the final code edit (`51/51` backend tests across `13` suites; `2/2` frontend unit tests; production frontend Vite build clean; `100%` mathematical reconciliation across raw SQL, PostgreSQL views, `report.service.js`, and `assistantTools.service.js`; `28` approved active products with zero unapproved/test products). Two explicitly documented non-blocking prerequisites remain for later remediation: `CHAPA_WEBHOOK_SECRET` / webhook Basic Auth is not configured in `backend/.env` (required only if testing external HTTP webhook callbacks; browser return verification via `GET /api/chapa/verify/:txRef` works), and `frontend/src/components/PurchaseSaleForm.jsx` still contains `24` pre-existing `react-hooks/rules-of-hooks` ESLint errors surfaced by the restored linter rules.

---

## 1. Catalogue Verification & Selam Water Remediation

### 1.1 Active Catalogue Audit (`GET /api/products?activeOnly=true`)

Verified via HTTP `GET /api/products?activeOnly=true` (`HTTP 200`): **28 active products** total (`12 Water`, `8 Juice`, `8 Soft Drinks`). No Selam, Eden, Ambo, or automated test products remain active.

| Product ID | Name | Brand | Category | Size | Active | Selling Unit | Unit Price (ETB) | Rule Check |
|---:|---|---|---|---|---|---|---:|---|
| 162 | Alang Juice | Alang | Juice | 0.25L | `true` | Dozen | 264.00 | PASS |
| 72 | Alang Juice | Alang | Juice | 0.5L | `true` | Dozen | 300.00 | PASS |
| 163 | Alang Juice | Alang | Juice | 1L | `true` | Dozen | 400.00 | PASS |
| 164 | Alang Juice | Alang | Juice | 2L | `true` | Dozen | 550.00 | PASS |
| 165 | KK Juice | KK | Juice | 0.25L | `true` | Dozen | 260.00 | PASS |
| 89 | mango | KK | Juice | 0.5L | `true` | Dozen | 300.00 | PASS |
| 166 | KK Juice | KK | Juice | 1L | `true` | Dozen | 400.00 | PASS |
| 167 | KK Juice | KK | Juice | 2L | `true` | Dozen | 550.00 | PASS |
| 10 | Coca-Cola | Coca | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 7 | Fanta Ananas | Coca | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 8 | Fanta Orange | Coca | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 9 | Sprite | Coca | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 4 | 7Up | Mirinda | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 3 | Apple | Mirinda | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 6 | Mirinda Orange | Mirinda | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 5 | Pepsi | Mirinda | Soft Drinks | `null` | `true` | Crate | 50.00 | PASS |
| 90 | dega | Dega | Water | 0.25L | `true` | Dozen | 284.00 | PASS |
| 106 | Dega Water | Dega | Water | 0.5L | `true` | Dozen | 250.00 | PASS (see note) |
| 145 | Dega Water | Dega | Water | 1L | `true` | Dozen | 420.00 | PASS |
| 154 | Dega Water | Dega | Water | 2L | `true` | Dozen | 580.00 | PASS |
| 158 | Delta Water | Delta | Water | 0.25L | `true` | Dozen | 284.00 | PASS |
| 159 | Delta Water | Delta | Water | 0.5L | `true` | Dozen | 320.00 | PASS |
| 160 | Delta Water | Delta | Water | 1L | `true` | Dozen | 420.00 | PASS |
| 161 | Delta Water | Delta | Water | 2L | `true` | Dozen | 580.00 | PASS |
| 155 | One Water | One | Water | 0.25L | `true` | Dozen | 284.00 | PASS |
| 156 | One Water | One | Water | 0.5L | `true` | Dozen | 320.00 | PASS |
| 157 | One Water | One | Water | 1L | `true` | Dozen | 420.00 | PASS |
| 137 | One Water | One | Water | 2L | `true` | Dozen | 580.00 | PASS |

**Category Rules Verified:**
- **Soft Drinks (`8` products):** All `unit = "Crate"`, `requires_size = false`, `allowed_sizes = []`, `size = null`.
- **Water (`12` products):** All `unit = "Dozen"`, `requires_size = true`, sizes strictly within `{0.25L, 0.5L, 1L, 2L}` across brands Dega, Delta, and One.
- **Juice (`8` products):** All `unit = "Dozen"`, `requires_size = true`, sizes strictly within `{0.25L, 0.5L, 1L, 2L}` across brands Alang and KK.
- **Minor Legacy Schema Observation (`product_id = 106`, Dega Water `0.5L`):** Canonical relational fields used by ordering, POS, and pricing (`category_name = "Water"`, `brand_name = "Dega"`, `unit = "Dozen"`, `unit_price = "250.00"`) are valid. Legacy denormalized columns still hold `category: null`, `brand: null`, `price: "0.00"`, `sizes: []`.

### 1.2 Selam Water Investigation & Safe Remediation (`wube_db_test` Only)

Before any modification, a verified backup of `wube_db_test` was created:  
`backend/db/backups/wube_db_test_pre_selam_deact_2026-12-03T08-12-26.sql` (`768,069` bytes).

- **Findings:** `brand_id = 44` (`selam`) had four active products: `product_id = 238` (`0.25L`), `239` (`0.5L`), `240` (`1L`), and `241` (`2L`). Products `238–240` had zero batches, purchases, sales, carts, reservations, or damages. Product `241` had `purchase_id = 184` (`purchase_item = 260`, `10 Dozen @ 568.00 = 5,680.00` from `supplier_id = 62` `el water from d.b`, paid `5,680.00` cash via `supplier_payment = 58` and `purchase_payment = 74`), plus `stock_batch = 247` (`quantity_on_hand = 10`, `stock_movement = 317`), with zero sales, carts, reservations, or damage reports.
- **Remediation Applied (preserving historical accounting records):** Deactivated products `238, 239, 240, 241` (`is_active = false`, `active = false`) and `brand_id = 44`, zeroed `stock_batch = 247` via an audited `'adjustment'` `stock_movement` (`-10` Dozen, `cleanup_unapproved_selam_catalogue`), and wrote `DEACTIVATE_UNAPPROVED_CATALOGUE` into `audit_log`. All historical purchase and supplier payment rows remained intact (`32` previously listed active items minus `4` deactivated Selam variants = `28` approved active items).

---

## 2. Chapa Verification (`CHAPA_MODE=test`)

No secret values are logged or included below.

- **Environment Configuration Observed (`backend/.env`):**
  - `CHAPA_MODE`: `"test"` (enforced by `assertTestModeConfig()`; non-test modes throw `503 CHAPA_MODE_BLOCKED`)
  - `CHAPA_API_VERSION`: unset (`null`; auto-detected in `chapa.service.js` based on key prefix)
  - `CHAPA_BASE_URL`: `"https://api.chapa.global"`
  - `BACKEND_URL`: `"http://localhost:5670"`
  - `FRONTEND_ORIGIN`: `"http://localhost:5174"`
  - `CHAPA_SECRET_KEY`: **Configured (`true`)**
  - `CHAPA_WEBHOOK_SECRET`: **Not configured (`false`)**
  - Alternative webhook auth (`CHAPA_WEBHOOK_BASIC_USER` / `CHAPA_WEBHOOK_BASIC_PASS`): **Not configured (`false`)**
  - `CHAPA_PUBLIC_KEY` / `CHAPA_ENCRYPTION_KEY`: **Not configured (`false`)**

- **Verification Results (`backend/routes/chapa.routes.js`, `backend/services/chapa.service.js`, `backend/tests/chapa-v2-contract.test.js` + harness checks):**
  - **Valid webhook authentication:** Verified. `verifyWebhookAuthentication()` validates raw-body HMAC SHA-256 (`x-chapa-signature` / `chapa-signature`) using `timingSafeEqualStr()` and HTTP Basic Auth (`basicAuthVerifiedMethod: "basic"`) when configured.
  - **Invalid webhook rejection & fail-closed behavior:** Verified. Missing webhook configuration fails closed with `503 WEBHOOK_NOT_CONFIGURED`; invalid/tampered HMAC signatures are rejected with `401`. Rate-limited via `chapaWebhookLimiter` (`60 req/min` on `POST /api/chapa/webhook` and `POST /api/chapa/callback`).
  - **Duplicate callback idempotency:** Verified. Calling webhook fulfillment twice for the same `tx_ref` returned `fulfilled: true` on call 1 and `already_fulfilled: true` on call 2; stock deducted once (`10 -> 8`, `saleMovementCount: 1`, net `-2`), and recorded exactly `1` `payments` row (`1160.00`) and `1` `sale_payments` row (`1160.00`).
  - **Server-side verification (`GET /api/chapa/verify/:txRef`):** Verified. Rejects tampered gateway `tx_ref` with `422 REFERENCE_MISMATCH` and tampered amounts with `422 AMOUNT_MISMATCH`.
  - **Delivery fee included once & unit/total integrity:** Verified. Order for `Qebele 05` (`2` Crates @ `550.00` + `2 * 30.00` delivery = `1,160.00` ETB) initialized at `116,000` santim (`1,160.00` ETB) with delivery counted once.

- **Manual Testing Note for Chapa:** Because `CHAPA_WEBHOOK_SECRET` and Basic Auth credentials are unset in `backend/.env` and `BACKEND_URL` points to `http://localhost:5670`, external Chapa webhook HTTP delivery will not run locally and will return `503` if hit unconfigured. Browser redirect / manual return verification via `GET /api/chapa/verify/:txRef` (and `/api/chapa/callback`) works using `CHAPA_SECRET_KEY`.

---

## 3. Frontend ESLint Correction & Verification

- **Configuration Updated ([eslint.config.js](file:///c:/Users/HP/Downloads/wube/frontend/eslint.config.js)):**
  - Excluded build/vendor outputs (`dist/**`, `node_modules/**`).
  - Configured `globals.browser` for `src/**/*.{js,jsx,mjs}`, `globals.serviceworker` for `public/sw.js`, and `globals.node` for `*.config.js` and `src/**/*.test.{js,mjs}`.
  - Enabled `eslint-plugin-react-hooks` (`reactHooks.configs.recommended.rules`) while keeping `no-unused-vars: ['warn', { argsIgnorePattern: '^_' }]` and zero suppressed error rules.
- **Latest Run (`npm --prefix frontend run lint`):** Exit code `1` — **`238 problems (24 errors, 214 warnings)`**:
  - **`24 errors`** — all `react-hooks/rules-of-hooks` in [PurchaseSaleForm.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/PurchaseSaleForm.jsx) (lines `33–128`), where `useState`, `useAuth`, `useEffect`, and `useCallback` are invoked after an early `if (isBuy) return ...`.
  - **`13 warnings`** — `react-hooks/exhaustive-deps`.
  - **`201 warnings`** — `no-unused-vars` (largely JSX component identifiers because `eslint-plugin-react` is not installed, plus genuine unused local variables).
  - **`0` `no-undef` errors.**
- **Additional Frontend Checks (latest run):**
  - `node --test frontend/src/utils/homeCatalogue.test.mjs`: **2/2 passing (`UNIT_EXIT=0`)**.
  - `npm --prefix frontend run build`: **Vite production build succeeded in `16.78s` (`BUILD_EXIT=0`)**.

---

## 4. Production Migration Readiness (`wube_db` Read-Only Comparison)

> **`wube_db` was NOT modified.** Only read-only inspection queries ran against `wube_db`.

### 4.1 Observed `wube_db` Baseline vs. `wube_db_test`

| Metric / State | `wube_db` (Production, Read-Only) | `wube_db_test` (Dev/Test) |
|---|---:|---:|
| `_migrations` rows | `19` (latest: `027_expiry_notifications.sql`) | `23` (latest: `037_fix_create_sale_with_payment_unit.sql`) |
| `products` (total / active) | `9` / `8` | `254` / `28` |
| `sales` total | `1` | `194` |
| `purchases` total | `4` | `276` |
| `users` total | `2` | `453` |
| `delivery_rates` rows | `0` | `30` |

### 4.2 Schema Drift & Pending Migrations (`028`–`037`)

Note also a pre-existing registry anomaly in `wube_db._migrations`: migrations `018`–`024` are not listed in `wube_db._migrations` (while `025`, `026`, `027` are registered, and `025_026_production_deploy_final.sql` exists as a consolidated deployment file in the repo).

| Migration File | Status on `wube_db` | Exact Schema / Guard Findings & Risks |
|---|---|---|
| `028_expense_void_and_methods.sql` | Unregistered drift | Not in `wube_db._migrations`, **but** `wube_db.expenses` already contains all 7 columns (`status`, `payment_method`, `reference`, `reason`, `voided_at`, `voided_by`, `void_reason`). DDL uses `IF NOT EXISTS`, so applying/registering is idempotent. |
| `029_damage_management.sql` | **Missing** | Missing `products.pieces_per_unit`, `stock_batches.loose_units`, and extended `damage_reports` unit/value/evidence columns. |
| `030_online_ordering_enhancements.sql` | **Missing** | Missing `sales.customer_name`, `customer_phone`, `delivery_address`, `is_online`, `client_order_key`, and idempotency/online indexes. |
| `031_customer_address_coords.sql` | **Missing** | Missing `sales.delivery_subcity`, `delivery_kebele`, `delivery_house_no`, `delivery_landmark`, `delivery_lat`, `delivery_lng`. |
| `032_extensible_catalogue_management.sql` | **Missing** | Missing `categories.is_active`, `requires_size`, `allowed_sizes`, `default_container`. Backfills `Water`/`Juice` (`Dozen`, sized `{0.25L, 0.5L, 1L, 2L}`) and `Soft Drinks` (`Crate`, unsized). |
| `033_pre_gemini_financial_and_integrity_fixes.sql` | **Missing + Hard Blocker** | Missing `quick_sales.unit_cost` backfill. Contains `IF current_database() <> 'wube_db_test' THEN RAISE EXCEPTION ...` — **will abort** on `wube_db` unless reviewed/updated for sanctioned production release. |
| `035_qebele_delivery_rates.sql` | **Missing + Hard Blocker** | Missing `delivery_rates.is_active`, `origin_qebele`, `sales.delivery_rate_applied`, and seeded Qebele 01–10 rates (`wube_db.delivery_rates` currently has `0` rows). Contains `current_database() <> 'wube_db_test'` guard — **will abort** on `wube_db` unless updated. |
| `036_pre_deployment_financial_and_integrity_fixes.sql` | **Missing + Hard Blocker** | Missing `payments`/`sale_payments` (`status`, `voided_at`, `voided_by`), `quick_sales` (`payment_method`, `payment_reference`, `status`, `product_id`), updated `void_sale()`, `close_month()`, and updated reporting views. Contains `current_database() <> 'wube_db_test'` guard — **will abort** on `wube_db`. Also repairs voided-sale payment history. |
| `037_fix_create_sale_with_payment_unit.sql` | **Missing** | Updates `create_sale_with_payment()` to use `category_unit` and Qebele per-unit delivery rates. Depends on `029`, `030`, `035`, `036`. |

### 4.3 Rollback Coverage & Safe Future Production Plan

- **Existing rollback scripts in `backend/db/migrations/rollbacks/`:** `030_rollback.sql`, `031_rollback.sql`, `032_rollback.sql`, `033_rollback.sql`, `035_rollback.sql`. Standalone rollback scripts for **`036`** and **`037`** do **not** exist yet and should be authored/tested before production rollout.
- **Required Pre-Migration Preparation (Future Production Release Only):**
  1. Take a full `pg_dump` backup of `wube_db` and verify non-empty dump + restore test on a staging clone.
  2. Audit `018`–`024` function/view definitions on `wube_db` vs. `wube_db_test` to confirm no silent missing view/trigger dependencies before `028`.
  3. Create staging-tested production-safe equivalents (or controlled flag updates) for the `wube_db_test`-only guards in `033`, `035`, `036`, plus standalone rollback SQL for `036` and `037`.
  4. Apply in strict numeric order inside single transactions: `028 -> 029 -> 030 -> 031 -> 032 -> 033 -> 035 -> 036 -> 037`, then run post-migration verification queries checking `_migrations` count, non-null `category_unit`/`pieces_per_unit`, `delivery_rates` Qebele `01–10` seed completeness, and `v_balance_snapshot` / `v_monthly_pnl` / `v_cash_flow` reconciliation.

---

## 5. Final Financial & Data Verification (`wube_db_test`, Read-Only)

During verification, an issue was detected and fixed in [report.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/report.service.js): `resolvePeriodBounds('custom', customFrom, customTo)` omitted `startDateStr` and `endDateStr`, causing custom-range queries to evaluate operating expenses and owner withdrawals as `0`. That helper was fixed cleanly (`lines 22–34`) and all backend tests (`51/51`) plus consistency checks were re-run after the fix.

### 5.1 Balance Sheet & Operational Position (`wube_db_test`)

| Metric | Raw SQL | DB View (`v_balance_snapshot` / `v_dashboard_kpis`) | `report.service.js` | `assistantTools.service.js` | Match |
|---|---:|---:|---:|---:|---|
| Active Sellable Stock Qty | `1,099` (`93` batches / `28` active products) | — | `1,099` (`466` Water + `248` Juice + `385` Soft Drinks) | `1,099` (`get_inventory_summary`) | **100% Match** |
| Inventory Valuation (ETB) | `163,237.50` | `163,237.50` | `163,237.50` | `163,237.50` (`get_inventory_summary` / `get_business_balance`) | **100% Match** |
| Retailer Receivable (ETB) | `0.00` (`0` debtors) | `0` | `0` (`debtorsCount: 0`) | `0` (`get_retailer_debts`: `0` accounts) | **100% Match** |
| Supplier Payable (ETB) | `253,060.00` (`66` creditor accounts) | `253,060.00` | `253,060.00` | `253,060.00` (`get_supplier_balances` / `get_business_balance`) | **100% Match** |
| Net Working Position (ETB) | `-89,822.50` | — | — | `-89,822.50` (`get_business_balance`) | **100% Match** |
| Low Stock / Expiring Soon | — | `0` / `0` | `0` / `0` | `0` / `0` | **100% Match** |

### 5.2 Profit & Loss and Cash Flow Reconciliation (`2026-11-01` .. `2026-12-31`, `13` Active Sales, `0` Active Quick Sales)

| Metric (ETB) | Raw SQL | `v_monthly_pnl` / `v_cash_flow` Sum | `report.service.js` (`stmtAllTime`) | `assistantTools.service.js` | Match |
|---|---:|---:|---:|---:|---|
| Product Sales Subtotal | `14,350.00` | — | `14,350.00` | `14,350.00` (cat sum: Water `660` + Soft Drinks `4,750` + Juice `8,940`) | **100% Match** |
| Delivery Revenue | `570.00` | — | `570.00` | `570.00` (`get_business_overview` / `get_online_order_summary`) | **100% Match** |
| Gross Sales Revenue | `14,920.00` | `14,920.00` (`660` Nov + `14,260` Dec) | `14,920.00` | `14,920.00` (`get_business_overview` / `get_sales_summary`) | **100% Match** |
| Cost of Goods Sold (COGS) | `8,520.00` | `8,520.00` (`540` Nov + `7,980` Dec) | `8,520.00` | `8,520.00` (`get_business_overview` / `compare_sales_periods`) | **100% Match** |
| Gross Profit | `6,400.00` | `6,400.00` (`120` Nov + `6,280` Dec) | `6,400.00` | `6,400.00` (`get_business_overview`) | **100% Match** |
| Operating Expenses (Active) | `100.00` (`2,703.00` voided excl.) | `100.00` (`100` Nov + `0` Dec) | `100.00` | `100.00` (`get_business_overview` / `get_expense_breakdown`) | **100% Match** |
| Approved Damage Loss | `180.00` (`1` report) | `180.00` (`180` Nov + `0` Dec) | `180.00` | `180.00` (`get_business_overview` / `get_damage_summary`) | **100% Match** |
| **Net Profit** | **`6,120.00`** | **`6,120.00`** (`-160` Nov + `6,280` Dec) | **`6,120.00`** (`41.02%` margin) | **`6,120.00`** (`41.02%` margin) | **100% Match** |
| Cash Inflows (Customer Payments) | `14,920.00` (`payments` & `sale_payments`) | `14,920.00` (`660` Nov + `14,260` Dec) | `14,920.00` (`5,160` cash + `9,760` Chapa) | `14,920.00` (`5,160` cash + `9,760` Chapa) | **100% Match** |
| Cash Outflows (Total) | `143,862.50` (`141,712.50` sup + `100` exp + `2,050` wdr) | `143,862.50` (`15,130` Nov + `128,732.50` Dec) | `143,862.50` | `143,862.50` (`get_cash_flow`: `128,732.50` Dec + `15,130.00` Nov) | **100% Match** |
| **Net Cash Flow** | **`-128,942.50`** | **`-128,942.50`** (`-14,470` Nov + `-114,472.50` Dec) | **`-128,942.50`** | **`-128,942.50`** | **100% Match** |

> Note: `wube_db_test` intentionally preserves historical automated-test purchases/cancelled orders/supplier entries from prior test suites (reflected in `104` historical December purchase rows totaling `307,722.50` ETB and `120` online order records, `117` cancelled/expired and `3` completed), with `202,310.00` ETB unpaid among December test purchases contributing to total supplier payable (`253,060.00` ETB). All modules interpret those persisted rows identically.

---

## 6. Summary of Checks, Remediations, & Remaining Items

### Passed Checks (Run After Final Edit)
- **Backend Automated Test Suite (`npm --prefix backend test`):** **`51/51` passed (`13` suites, `0` failed, `0` skipped, exit `0`).**
- **Frontend Unit Tests (`node --test frontend/src/utils/homeCatalogue.test.mjs`):** **`2/2` passed (`0` failed).**
- **Frontend Production Build (`npm --prefix frontend run build`):** **Passed (`vite build` in `16.78s`, exit `0`).**
- **Catalogue Integrity (`GET /api/products?activeOnly=true`):** **Passed (`28` approved active products; `0` Selam/Eden/Ambo/test products; Juice/Water Dozen sized `{0.25L..2L}`; Soft Drinks Crate unsized).**
- **Financial Cross-Layer Reconciliation (`wube_db_test`):** **Passed (`100%` agreement across raw SQL, PostgreSQL views, `report.service.js`, and all `20` `assistantTools.service.js` admin tools).**
- **Production Database Safety (`wube_db`):** **Verified untouched (`19` migrations, zero write operations executed).**

### Remaining Known Issues / Not-Passed Items
- **Frontend ESLint (`npm --prefix frontend run lint`):** Exit `1` with **`238 problems (24 errors, 214 warnings)`** — specifically **`24` `react-hooks/rules-of-hooks` errors** in [PurchaseSaleForm.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/PurchaseSaleForm.jsx) (`lines 33–128`) caused by calling hooks after `if (isBuy) return ...`, plus `13` `react-hooks/exhaustive-deps` warnings and `201` `no-unused-vars` warnings.
- **Chapa Webhook Environment Secrets:** `CHAPA_WEBHOOK_SECRET` and `CHAPA_WEBHOOK_BASIC_USER`/`CHAPA_WEBHOOK_BASIC_PASS` are unset in `backend/.env` (`webhook` endpoint fails closed with `503` until configured).

### Blocked / Deferred (Not Executed in This Task)
- **Live Public Chapa HTTP Webhook Delivery:** Requires `CHAPA_WEBHOOK_SECRET` (or Basic Auth credentials) in `backend/.env` and a public HTTPS tunnel forwarding to `localhost:5670`.
- **Manual Browser UI Testing:** Explicitly deferred to the user after this pre-browser verification gate.
- **Production Database (`wube_db`) Migration Rollout:** Explicitly prohibited during pre-browser testing; see Section 4.3 for required preparation (`036`/`037` rollback scripts and guard adjustments).
