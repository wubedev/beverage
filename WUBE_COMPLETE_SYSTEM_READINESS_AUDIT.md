# Wube Beverage — Complete System Readiness, Database, Financial, Payment & AI Audit (Read-Only)

**Audit Date:** 2026-12-03  
**Workspace:** `C:\Users\HP\Downloads\wube`  
**Mode:** Strict **READ-ONLY** architectural, database, security, financial, workflow, payment, AI, dependency, and UI/UX audit.  
**Related Deep-Dive Reports:**
- Security, Complete 16-Route RBAC Table & Frontend Route Matrix: `WUBE_SECURITY_AND_RBAC_AUDIT.md`
- UI/UX, Homepage, Assets, Motion & Page-by-Page Frontend Audit: `WUBE_UI_UX_AND_HOMEPAGE_RECOMMENDATIONS.md`

> **Verification Methodology Notice:** Because this audit is strictly read-only, live servers on ports `5670`/`5174` were not started and state-mutating automated test suites (`backend/tests/*.test.js`) were **inspected in code rather than executed** (mutating tests require a separate approved test run). Database figures were obtained via `BEGIN READ ONLY` PostgreSQL transactions against `wube_db_test` and `wube_db`, bundle/dependency checks via existing `frontend/dist/` and `npm audit --json`, and non-secret env keys via `.env` inspection.

---

## 1. Executive Summary & Honest Readiness Verdict

Wube Beverage implements an ambitious wholesale distribution ERP, B2B online ordering portal, Qebele delivery logistics workflow, Chapa sandbox checkout, and read-only Gemini AI assistant on a solid PostgreSQL transactional foundation. However, independent code and database verification reveals specific **functional bugs**, **test-data clutter**, **financial edge discrepancies**, **high-severity UI/security defects**, and a **major schema divergence between `wube_db_test` and production `wube_db`**.

### Direct Answers to Key Readiness Questions

1. **Is the application ready for a controlled demo on `wube_db_test`?**
   **NO — Not safely without targeted pre-demo cleanup & fixes (~0.5–1 day).** While POS, Purchases, Deliveries, Delivery Rates, Reports (Dec 2026), and Chapa checkout paths are structurally strong, a live demo right now would visibly hit:
   - **Broken Gemini AI queries** (asking about online orders throws a PostgreSQL `is_online_order` undefined-column crash; period comparisons return `0` for COGS/cash collected; chart labels are blank).
   - **Broken Cart quantity editing** (typing a new quantity deletes the item if the input goes empty, plus 44px stretched checkboxes).
   - **Heavily cluttered demo lists** (`41` active test/duplicate products like `Conc Water 17962...`, `47` active `TEST`/`Conc`/`Task2` suppliers, `37` active test retailers, and stale `2026-11-01` closed-month snapshot data).
   - **Hardcoded bogus homepage showcase items** (`Ambo`, `Negus`, `Aqua Addis` with wrong `/ crate` units alongside `Adem Muhye` vs `Wube` branding).
   - **Unconfigured `CHAPA_WEBHOOK_SECRET`** (webhooks fail closed with `503`, relying strictly on client redirect callback verification).

2. **What MUST be fixed before a live demo on `wube_db_test`?**
   1. Fix the 5 confirmed bugs in `assistantTools.service.js` & `assistant.service.js` (`is_online`, `cost_of_goods_sold`/`cash_collected`, `total_units`/`pending_reports`, `sale_date`).
   2. Fix `CartPage.jsx` keystroke-delete bug + `index.css` checkbox height + `DashboardPage.jsx` missing `.catch()` + `Hero`/`FeaturedCarousel` mock SKUs & branding.
   3. Clean test fixtures (`TEST`/`Conc`/`Task2`/`PreGem`/`rbac_*`) out of `wube_db_test` and recompute/clean the stale `2026-11-01` `monthly_snapshots` demo row (plus synthetic `2023-05-01` / `2024-06-01` test rows), **and** execute an approved full test + manual browser Chapa verification run after starting servers cleanly.

3. **What MUST be fixed before production deployment on `wube_db`?**
   1. **Security & RBAC fixes (`WUBE_SECURITY_AND_RBAC_AUDIT.md`):** Fix Stored XSS via `damage_reports.evidence_url` (`H-01`), gate localhost CORS by `NODE_ENV !== 'production'` (`H-02`), prevent `manager` from modifying retailer `credit_limit`/`is_active` via `PUT /api/retailers/:id` (`H-03`), add rate limiting to `/api/auth/register` (`M-01`) and `POST /api/chapa/webhook`, set `trust proxy`, block `manager` setting initial product prices (`M-03`), neutralize CSV formula injection (`M-04`), enforce frontend `<PrivateRoute>` + `AdminLayout` role filters (`M-06`), and update `sw.js` API exclusions.
   2. **Production Database & Config (`wube_db`):** Reconcile migration numbering/idempotency (`009`–`035`), back up `wube_db`, bring `wube_db` forward from `027` to `035`, configure live/prod `DATABASE_URL`, `NODE_ENV=production`, `FRONTEND_ORIGIN`, `VITE_API_URL`, Chapa webhook secret + live-mode toggle review (`chapa.service.js:12-16`), and install/configure `nodemailer` + cron if expiry emails are desired.
   3. **Financial & Workflow Integrity:** Fix `void_sale()` to reverse `payments`/`sale_payments` & cancel `deliveries` (and exclude voided sales from `v_cash_flow` & `report.service.js`), fix `purchaseItemSchema` hardcoded enums, address `quick_sales` `payment_method`/stock/`v_balance_snapshot` gaps, and replace JS float subtraction in `report.service.js` with `Decimal`.

4. **What can safely wait until post-launch (V1.1+)?**
   - Telegram/SMS customer & driver push notifications (`NOT IMPLEMENTED`).
   - Building dedicated `/products/:id` review details page, `/profile` self-service page, `/forgot-password` flow, and Admin Category/Brand/Packaging Conversions CRUD screens (since inline `+ Add` on product creation and seed conversions work today).
   - Converting remaining Admin tables from horizontal scroll to mobile cards (`SalesPage`, `PurchasesPage`, `StockPage`) and upgrading `zod` / `react-router-dom` / `vite` major versions (`npm audit`) on a scheduled maintenance window.

---

## 2. Database Environment, Schema, Migrations & Data Integrity Audit

### Verified Connections & Roles
- `backend/.env` sets `PORT=5670`, `NODE_ENV=test`, `DATABASE_URL` -> `wube_db`, `DATABASE_URL_TEST` -> `wube_db_test`.
- `backend/conf/db.config.js:5-8` switches to `DATABASE_URL_TEST` whenever `NODE_ENV === 'test'`, confirmed by read-only inspection: active test runtime connects to `wube_db_test` using non-superuser `wube_user` (`rolsuper: false, rolcreaterole: false, rolcanlogin: true`).
- Note existing DB roles observed in PostgreSQL: `postgres` (superuser), `beverage_user` (`rolcreaterole: true`), `wube_user` (`rolcreaterole: false, rolcanlogin: true`), `beverage_assistant` (no login), `wube_assistant` (no login).

### `wube_db_test` Schema Inventory (Read-Only Query)
- **PostgreSQL:** `18.7 on x86_64-windows`
- **Objects:** `36` base tables (`_migrations`, `alerts`, `app_settings`, `audit_log`, `brands`, `cart_items`, `carts`, `categories`, `chapa_transactions`, `damage_reports`, `deliveries`, `delivery_rates`, `expenses`, `monthly_snapshots`, `owner_withdrawals`, `payments`, `product_price_history`, `products`, `purchase_items`, `purchase_payments`, `purchases`, `quick_purchases`, `quick_sales`, `retailers`, `reviews`, `sale_allocations`, `sale_items`, `sale_payments`, `sales`, `stock_batches`, `stock_movements`, `stock_reservations`, `supplier_categories`, `supplier_payments`, `suppliers`, `users`), `20` views, `0` materialized views, `94` indexes, `38` triggers, `31` functions.
- **Physical Integrity Checks on `wube_db_test` (`BEGIN READ ONLY`):**
  - Negative `stock_batches.quantity_on_hand`: `0`
  - Active stale (`expires_at <= NOW()`) `stock_reservations`: `0`
  - Pending unpaid `sales`: `0` (`sales_completed: 61`, `purchases_active: 102`, `quick_sales: 12`)
  - Already-expired batches still holding `quantity_on_hand > 0`: `1`
  - Active `delivery_rates`: `30` (10 Qebele zones × 3 active categories)

### Migration Drift (`wube_db_test` vs Disk vs `wube_db`)
1. **35 `.sql` files** exist in `backend/db/migrations/` (including duplicate prefixes `005_*`, `009_*`, `014_*`, `025_*` and missing `013`, `016`, `017`, `034`), while `_migrations` in `wube_db_test` records **21 rows** (`001`–`009_partial_payments`, `016`, `017`, `022`–`026`, `029`, `030`, `033`, `035`). Fifteen disk files (`009_normalize_catalogue`, `010`–`012`, `014*`, `015`, `018`–`021`, `025_026_production_deploy_final`, `027`, `028`, `031`, `032`) lack `_migrations` tracking entries on `wube_db_test`, though their schema changes are largely reflected or superseded (`migrate.js` only tracks files it executed).
2. **Production `wube_db` is far behind:** `19` rows in `_migrations` ending at **`027_expiry_notifications.sql`** (lacks `028`–`035`: expense void/methods, damage management, online ordering/reservations/Chapa, GPS coords, extensible categories, pre-Gemini financial views, and Qebele delivery rates). Counts on `wube_db`: `products: 9`, `sales: 1`, `purchases: 4`, `delivery_rates: 0`.
3. **Heavy Test Clutter in `wube_db_test`:**
   - `categories`: `13` total, `3` active (`Water`, `Soft Drinks`, `Juice`) + `10` inactive `TestSparkling_*`.
   - `brands`: `37` total, `10` active — including `Eden` (`category_id: null`), `Gold`, `selam`, and `27` inactive test brands.
   - `products`: `172` total, `41` active — includes `Alang Mango Juice Test *` (2), `Conc Water *` (6), `Gold Water 1796212556606`, `selam water` (4), `mango`, `dega`.
   - `suppliers`: `87` total, `47` active — overwhelmingly active `TEST Supplier*`, `Contract Sup*`, `Conc Sup*`, `Task2 Sup*`, `PreGem Sup*` test records.
   - `retailers`: `84` total, `37` active — mostly `Alpha Beverage Hub` duplicates and `Conc`/`Task2`/`PreGem` test retailers.
   - `users`: `237` total — dozens of active `rbac_*`, `pg_*`, `t2_*` automated-test accounts.

---

## 3. Financial & Accounting Reconciliation Audit

Direct `BEGIN READ ONLY` comparison of PostgreSQL views (`v_monthly_pnl`, `v_cash_flow`, `v_balance_snapshot`), `monthly_snapshots`, and `report.service.js` calculations:

| Period / Metric Source | Revenue / Gross Sales | COGS | Gross Profit | Expenses | Damage Loss | Net Profit | Cash In | Cash Out | Net Cash Flow | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Dec 2026 — Live Views (`v_monthly_pnl` / `v_cash_flow`)** | 31,000.00 | 18,600.00 | 12,400.00 | 0.00 | 0.00 | 12,400.00 | 33,080.00 | 49,217.50 | -16,137.50 | Canonical |
| **Dec 2026 — `reportService.getOverviewAnalytics` & `getFinancialStatement`** | 31,000.00 (incl. 3,810 delivery) | 18,600.00 | 12,400.00 | 0.00 | 0.00 | 12,400.00 | 33,080.00 (cash 2,080 + chapa 31,000) | 49,217.50 (sup 47,217.5 + wd 2,000) | -16,137.50 | **Exact 100% Match** |
| **Nov 2026 — Live Views (`v_monthly_pnl` / `v_cash_flow`)** | 15,460.00 | 15,916.30 | -456.30 | 100.00 | 1,046.67 | -1,602.97 | 12,585.00 | 15,380.00 | -2,795.00 | Canonical |
| **Nov 2026 — `reportService.getFinancialStatement`** | 15,460.00 (incl. 600 delivery) | 15,916.30 | **-456.2999999999993** | 100.00 | 1,046.67 | **-1,602.9699999999993** | 12,585.00 (cash 12,560 + bank 25) | 15,380.00 (sup 14,980 + exp 100 + wd 300) | -2,795.00 | **Float Drift (`1e-13`)** |
| **Nov 2026 — `monthly_snapshots` (`2026-11-01`, created `2026-11-22`)** | **660.00** | **540.00** | **120.00** | 100.00 | **180.00** | **-160.00** | **660.00** | **950.00** | **-290.00** | **STALE SNAPSHOT** |

### Confirmed Financial Integrity Gaps
1. **Stale Closed Snapshot for `2026-11-01`:** `monthly_snapshots` has an immutable pre-activity row from `2026-11-22` (`revenue: 660.00`) plus two zero-value test rows (`2024-06-01`, `2023-05-01`). `reportService.getMonthlyPnl({ month: '2026-11' })` serves the stale `660.00` snapshot whereas `getFinancialStatement` serves `15,460.00`.
2. **Balance Snapshot vs Overview Receivables (`v_balance_snapshot`):** `v_balance_snapshot` reports `total_receivable: '1075.00'` (with `inventory_value: '211122.50'`, `total_payable: '289220.00'`), omitting **`1,800.00` ETB** of unpaid `quick_sales` debt that `reportService` includes (`outstanding_credit: 2875`).
3. **JS Floating-Point Arithmetic (`report.service.js:254-263`):** Raw JS `Number` subtraction leaks `.2999999999993` / `.9699999999993` into JSON KPI responses instead of using `Decimal`.
4. **`void_sale()` Orphaned Payments & Deliveries (`030:165-224`):** Voiding a sale restores `stock_batches`, **but** leaves existing `payments` / `sale_payments` active (which `v_cash_flow`, `report.service.js:175, 549`, and AI tools count without filtering `sales.status <> 'voided'`) and leaves `deliveries` uncancelled.
5. **`quick_sales` Ledger & Stock Blind Spots (`sale.service.js:400-610`):** No `payment_method` column on `quick_sales` (all payments report as `cash`), no stock deduction, no `void` mechanism, and `unit_cost` silently falls back to `0.00` if free-text SKU matching fails.

---

## 4. Core ERP Modules Audit

- **Catalogue & Purchases (`catalogue.service.js`, `purchase.service.js`, `purchase.controller.js`):**
  - Transactional purchases, batch creation, stock movements, FEFO Dozen/Crate enforcement, and dual `purchase_payments` + `supplier_payments` ledger writes work well.
  - **Defect:** `purchaseItemSchema` (`purchase.controller.js:9, 11`) still hardcodes `category: z.enum(['Water', 'Soft Drinks', 'Juice'])` and `size: z.enum(['0.25L', '0.5L', '1L', '2L'])`, breaking extensible categories/sizes from migration `032` whenever `product_id` is omitted. `supplier.service.js:62-71` executes N+1 queries for categories.
- **Inventory, FEFO & Damage Management (`stock.service.js`, `029_damage_management.sql`):**
  - `fn_allocate_fefo` enforces non-expired (`>= CURRENT_DATE`), unit-consistent batch allocation; `approve_damage` handles full packages and loose bottles.
  - **Defects:** `v_stock_consistency` (`003_views.sql:150-167`) only checks negative or over-received batches (not full `received = on_hand + sold + damaged` balance); `loose_units` opened during bottle damages are invisible to `v_pos_catalog` and `getStockKpis()`; `report.service.js:636, 675` (`<= CURRENT_DATE`) and `v_pos_catalog` (`>= CURRENT_DATE`) disagree on expiry day itself; damage approval allows self-approval and unvalidated `evidence_url`.
- **Sales, POS, Retailers & Credit (`sale.service.js`, `retailer.service.js`):**
  - Server-side pricing, `FOR UPDATE` retailer locking against concurrent overspend, and `shown_total` drift checks work properly.
  - **Defect:** `sale.service.js:152-160` silently defaults missing/inactive `delivery_rates` zones to `0 ETB` fee on POS checkout (unlike `online.service.js:435-441` which enforces `422 DELIVERY_RATE_NOT_CONFIGURED`).
- **Expenses, Withdrawals & Reports (`expense.service.js`, `withdrawal.service.js`, `report.service.js`):**
  - Expenses support active/voided accounting; `withdrawal.service.js:24-30` accepts `withdrawal_date` in Zod (`withdrawal.controller.js:17`) but ignores it in SQL (`CURRENT_DATE`) and filters upper dates exclusively (`<`), unlike `report.service.js:569` (`<=`); `report.service.js:226` has unused `prevNetProfit`; `slowProducts` (`407-430`) counts expired stock on hand.

---

## 5. Online Storefront, Qebele Delivery & Fulfillment Audit

- **Qebele Delivery Pricing:** `035_qebele_delivery_rates.sql` configures `Qebele 01`–`Qebele 10` (`origin_qebele = 'Qebele 02'`, `Qebele 02 = 0 ETB`, incremental per-Crate/Dozen fees for `01, 03..10`), replicated cleanly across active categories. Admin zone edits auto-backfill newer categories (`catalogue.service.js:521-530`).
- **Cart, Selected Checkout & Orders (`online.service.js`):** Atomic stock locking (`ORDER BY product_id FOR UPDATE`), reservation availability (`physical_qty - reserved_qty`), variant switching, selected-item cart removal, structured address + GPS coords, and idempotency (`client_order_key`) are well-engineered.
- **Logistics & Driver Workflow:** `deliveries` enforces strict `driver` row-level isolation, unpaid dispatch lock (`409 UNPAID_ORDER_DISPATCH_BLOCKED`), pickup completion by `staff`, and audited delivery status state transitions.

---

## 6. Chapa Payment Integration Audit

**Architecture Rating: Strong Core Controls, Blocked Webhook Config in Current `.env`**

- **Verified Controls in Code:**
  - Server-side totals & minor-unit santim calculation only (`chapa.controller.js:18-25` rejects client `amount`).
  - Zero DB locks held during external HTTP calls to Chapa (`chapa.service.js:236-243, 426-457`).
  - Webhook fails closed (`503 WEBHOOK_NOT_CONFIGURED`) if secret/Basic creds are absent and verifies raw-body HMAC-SHA256 via `crypto.timingSafeEqual` (`chapa.service.js:69-117`).
  - `GET /api/chapa/callback` ignores query `status` and triggers server-side `verifyPayment()` (`chapa.controller.js:63-81`).
  - Triple idempotency (`fulfillment_completed_at`, `sales.status === 'completed'`, `sale_allocations` existence) prevents double stock deduction or duplicate ledger rows, writing once into both `payments` and `sale_payments` (`chapa.service.js:580-725`).
  - Late-payment reconciliation (`CHAPA_LATE_PAYMENT_VOIDED_ORDER` / `OUT_OF_STOCK_AFTER_EXPIRY`) records `needs_manual_reconciliation: true` and writes `audit_log` rather than corrupting stock (`chapa.service.js:620-657, 743-779`).
- **Gaps Found:**
  1. `CHAPA_WEBHOOK_SECRET`, `CHAPA_WEBHOOK_BASIC_USER`, and `CHAPA_WEBHOOK_BASIC_PASS` are unset in `backend/.env`, causing `POST /api/chapa/webhook` to return `503`.
  2. `chapa.service.js:602, 631, 724, 753` write `data.chapa_reference || null` without `|| data.reference` fallback (leaving `chapa_reference` null on Chapa v1 responses).
  3. `POST /api/chapa/webhook` and `POST /api/chapa/callback` lack `rateLimit`; `initializePayment` rolls back lazy reservation voiding on `409` (`189-207`).
  4. Automated Chapa tests mock `fetchImpl`; **no executed live sandbox gateway E2E verification** was run in this read-only audit.

---

## 7. Gemini AI Business Assistant Audit (`BROKEN` — 5 Confirmed Defects)

While RBAC allowlists (`admin`: 20 tools, `manager`: 17, `staff`: 5, `retailer`/`driver`: `403`), Zod `.strict()` schemas, rate limiting (`30/min`), timeout enforcement (`25s`), API-key hiding, and PostgreSQL `BEGIN READ ONLY` enforcement are solidly built, direct source audit uncovered **5 confirmed bugs**:

1. **SQL Crash (`assistantTools.service.js:567`):** `get_online_order_summary` queries `WHERE is_online_order = true`, which **does not exist** (`sales` column is `is_online` per `030:9`), causing PostgreSQL error `42703`.
2. **Silent Zeroes (`assistantTools.service.js:189, 194`):** `compare_sales_periods` reads `cur.kpis.cogs` and `cur.kpis.total_collected`, but `report.service.js:274, 277` returns `cost_of_goods_sold` and `cash_collected` — both metrics silently return `0`.
3. **`staff` Inventory `undefined` (`assistantTools.service.js:360-363`):** Reads `total_units_on_hand`, `active_products_count`, `expired_batches_count`, `near_expiry_batches_count` instead of `report.service.js:690-696` keys (`total_units`, `active_products`, `expired_batches`, `near_expiry_batches`).
4. **`staff` Damage Summary `undefined` (`assistantTools.service.js:441-443`):** Reads `pending_count`, `approved_count`, `rejected_count` instead of `stock.service.js:315-323` keys (`pending_reports`, `approved_reports`, `rejected_reports`).
5. **Broken Chart Labels (`assistant.service.js:67`):** `buildVisualArtifacts` reads `d.date` for `get_sales_summary`, whereas `report.service.js:328` returns `sale_date`, producing blank/undefined X-axis labels.

---

## 8. Security, Notifications, UI/UX & Supply-Chain Summary

- **Security (`WUBE_SECURITY_AND_RBAC_AUDIT.md`):** `0` Critical, `3` High (Stored XSS via `damage_reports.evidence_url` + `localStorage` JWT; unconditional `localhost:*` CORS; `manager` altering retailer `credit_limit`/`is_active` via `PUT /api/retailers/:id`), `7` Medium (unthrottled `/register`, missing `trust proxy`, `manager` setting initial price on `POST`, CSV injection, unvalidated `image_url`, frontend admin RBAC/sidebar gaps, REST vs AI `withdrawals`/`unit_cost` disparity), `5` Low, `4` Informational.
- **Notifications & Uploads (`backend/jobs/*`):** Zero Telegram/SMS/order notifications. `reservationCleanup.js` auto-runs every 5 min; `expiryNotifications.js` is not scheduled in `server.js` and `require('nodemailer')` fails because `nodemailer` is absent from `backend/package.json` (`SMTP_HOST` also unset). No multipart file uploads exist.
- **Frontend UI/UX (`WUBE_UI_UX_AND_HOMEPAGE_RECOMMENDATIONS.md`):** `CartPage` keystroke delete bug, `index.css` 44px checkbox distortion, hardcoded mock carousel (`FeaturedCarousel`), contradictory brand/hours/sandbox text, `1.13 MB` monolithic JS bundle (`index-B2Biu9fi.js`), `4.13 MB` `ice-cube.jpg` & `2.74 MB` `Coca-Cola.jpg`, `sw.js` missing `/api/online`/`/api/chapa`/`/api/assistant` exclusions, light-themed 403/404 pages, missing `.catch()` on `DashboardPage` & `OrdersPage`, and `prefers-reduced-motion` timer bypasses.
- **`npm audit --json` Supply-Chain Vulnerabilities:**
  - **Backend (`total: 4` — `2 high`, `2 critical`):** `zod <4.6.6` (**direct**, high), `tar <=8.0.1` (critical), `@mapbox/node-pre-gyp <=1.0.11` (high), `cross-spawn 7.0.0-7.0.6` (critical).
  - **Frontend (`total: 5` — `2 moderate`, `2 high`, `1 critical`):** `react-router-dom` / `react-router` (direct, high/moderate), `vite <=6.4.3` & `esbuild <=0.24.2` (direct dev, high/moderate), `cross-spawn` (critical).
- **Environment Check (`backend/.env` & `frontend/.env`):** `CHAPA_MODE=test` (`CHASECK_TEST*`, duplicate `CHAPA_SECRET_KEY` line), `GEMINI_API_KEY` set (`gemini-3.5-flash-lite`), `CHAPA_WEBHOOK_SECRET` unset, `frontend/.env` sets `VITE_API_URL=http://localhost:5670/api`.

---

## 9. Test Suite Inventory & Verification Coverage (`backend/tests/*`)

> **Important:** Automated suites in `backend/tests/*.test.js` were audited in source code only and **were NOT executed** during this read-only review because they insert/modify rows in `wube_db_test`. Separate approved execution is required for live pass/fail confirmation.

### Automated Suites (`npm test` -> `node --test tests/**/*.test.js`)
| Test File | Verified Scope in Code | Key Verification Gaps / Mocks |
|---|---|---|
| `catalogue-extensibility.test.js` | Brand/category RBAC, custom sizes, Soft Drinks without size, price history, toggle active | Assumes clean DB; leaves inactive test brands/categories in `wube_db_test` |
| `chapa-v2-contract.test.js` | `<=20` char `tx_ref`, HMAC rawBody webhook check, v2 santim/customer payload, amount mismatch `422`, callback spoof protection | **Mocks `fetchImpl`**; skips `v1`, Basic Auth webhook, HTTP `/webhook` route |
| `online-concurrency-financial.test.js` | Pending 0 deduction, 2x online + POS oversell prevention, reaper restore, verify+webhook race (single deduct + dual payment + report match) | **Mocks `fetchImpl`**; no real Chapa gateway latency |
| `online-security-rbac.test.js` | Forged `amount` `400`, retailer isolation, driver row scoping, pickup by staff, unpaid dispatch `409` | Does not test `failed_delivery -> reassign -> delivered` |
| `qebele-delivery-cart.test.js` | Seeded Qebele 01–10 fees (`0..80`), mixed unit totals, selected cart items, `shown_total` `409`, historical snapshot | Optional live init skipped/conditional on secret key |
| `task2-cart-address.test.js` | Size-variant cart switching, structured address + GPS coords, pickup free | Backend API only (no browser map UI test) |
| `products-availability.test.js` | Public stock hiding, unpaid/reserved/damaged/expired exclusions, admin price edits | Code-level integration test only |
| `phase1-purchase-supplier.test.js` | Phone normalization/search, duplicate prevention, Dozen vs Crate guard, auto-variant resolve, purchase settlements | **Hardcodes legacy categories**; doesn't test custom category w/o `product_id` |
| `pre-gemini-readiness.test.js` | 12-route RBAC blocks, login rate limiter `429`, concurrent credit lock, `getFinancialStatement` vs `v_monthly_pnl`/`v_cash_flow`/`close_month` | Does not execute `void_sale` payment cash-flow check |
| `gemini-assistant.test.js` | Allowlists (20/17/5/403), `BEGIN READ ONLY` `25006` write block, forecast, live Gemini tool call & prompt injection | **Never runs `get_online_order_summary`, checks keys (not zeroes) on `compare_sales_periods`, never tests `staff` tool outputs or chart artifacts** |
| `payment-integrity.test.js` | Direct SQL sync checks on `purchase_payments`/`supplier_payments`, `sale_payments`/`payments`, `purchase_id=1`/`sale_id=1` | Direct DB SQL, not HTTP endpoints |
| `pos-payment-sync.test.js` | Tests legacy DB fn `create_sale_with_payment()` | `sale.service.js` actually uses JS `checkout()`, not `create_sale_with_payment()` |
| `phase1-gate.test.js` | Hardcoded `localhost:5670` `admin@wube.com/admin123` login + deactivate check (`calls process.exit()`) | **Brittle in `*.test.js` glob** (requires live server on `5670`!) |

### Manual / Non-Runner Scripts & Missing Coverage
- `golden-month.manual.js` (not matching `*.test.js`), `db/tests/test_rules.sql` (`npm run test:db` `db/tests/**/*.test.js` finds **0** JS files!).
- Untested flows requiring separate approved tests: live Chapa Hosted Checkout + real webhook redirect, late-payment voided/OOS reconciliation paths, `void_sale` HTTP + financial ledger effect, `quick_sales` & `authorize_credit` credit override, full HTTP `damage_reports` lifecycle, and `purchaseItemSchema` with extensible categories.

---

## 10. Master Stage Checklist (20 Stages)

*(Statuses strictly use ONLY: `COMPLETE AND VERIFIED`, `IMPLEMENTED BUT NOT FULLY VERIFIED`, `PARTIALLY COMPLETE`, `NOT IMPLEMENTED`, `BROKEN`, `BLOCKED`.)*

| # | Stage / Subsystem | Status | Verification Evidence & Blocking Details |
|---:|---|---|---|
| 1 | **DB Connection, Roles & Read-Only Separation (`wube_db_test`)** | `COMPLETE AND VERIFIED` | Verified via read-only PG query + `.env` + `db.config.js`: connects to `wube_db_test` (PG 18.7) as non-superuser `wube_user`. |
| 2 | **Migration Hygiene & Test Data Separation (`wube_db_test` vs `wube_db`)** | `PARTIALLY COMPLETE` | Verified via PG `_migrations` vs disk: `wube_db_test` tracks 21/35 files and contains heavy `TEST`/`Conc`/`Task2`/`rbac_*` clutter; `wube_db` stopped at `027`. |
| 3 | **Authentication, JWT Session & User Account Lifecycle** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Verified in code (`auth.*`, `PrivateRoute.jsx`): `loginLimiter` works on `/login`, JWT checks `is_active`; `/register` lacks rate limit, forgot-password UI missing, admin can self-deactivate; live tests not run. |
| 4 | **Role-Based Access Control (Backend & Frontend)** | `PARTIALLY COMPLETE` | Verified across all 16 route files + `App.jsx`: High finding (`H-03` `manager` changing `credit_limit`/`is_active` via `PUT /retailers/:id`), `M-03`, `M-06` (`AdminLayout` + `/admin/*` URL guards missing for `driver`/`staff`). |
| 5 | **Extensible Catalogue, Products & Google Drive Images** | `PARTIALLY COMPLETE` | Verified in code (`catalogue.*`, `product.*`, `ProductForm.jsx`): works dynamically, but `POST` allows `manager` pricing, `image_url` lacks protocol validation, no `/products/:id` page, no standalone Categories/Brands CRUD UI. |
| 6 | **Suppliers & Purchases (Auto-Variants & Dual Payments)** | `PARTIALLY COMPLETE` | Verified in code (`purchase.*`, `supplier.*`): transactions & debt views work; `purchaseItemSchema` (`purchase.controller.js:9-11`) hardcodes `Water`/`Soft Drinks`/`Juice` + 4 sizes, breaking extensible categories when `product_id` omitted; N+1 in `listSuppliers`. |
| 7 | **Inventory, FEFO Batching & Expiry Controls** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Verified in code + PG (`030`, `stock.service.js`, `0` neg batches): FEFO works; `v_stock_consistency` incomplete, `loose_units` unsellable in catalog, expiry-day `<=` vs `<` mismatch in `report.service.js`; mutating tests not run. |
| 8 | **Damage Management (Crate/Dozen & Bottle Write-Offs)** | `PARTIALLY COMPLETE` | Verified in code (`029`, `stock.controller.js:121`, `DamagesPage.jsx:1142`): High Stored XSS via `evidence_url`, self-approval allowed, Packaging Conversion settings UI missing, HTTP/bottle flow lacks automated test coverage. |
| 9 | **Sales, POS Checkout & Credit Enforcement** | `PARTIALLY COMPLETE` | Verified in code (`sale.service.js`, `030`): POS works with credit locking; `void_sale` leaves `payments` & `deliveries` unreversed, `quick_sales` lacks `payment_method` + stock deduction, missing delivery rate defaults to `0` on POS. |
| 10 | **Payments & Retailer/Supplier Debt Reconciliation** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Read-only PG reconciliation matches Dec 2026 & live Nov 2026 views (`total_payable: 289220.00`), except `v_balance_snapshot` omits `quick_sales` debt (`1800.00`) and `v_cash_flow` doesn't filter voided sales. |
| 11 | **Expenses, Owner Withdrawals & Monthly Closing** | `PARTIALLY COMPLETE` | Code & PG check: expenses void cleanly, **but** `createWithdrawal` ignores `withdrawal_date`, and `monthly_snapshots` (`2026-11-01`) is stale (`660.00` vs `15460.00` live) plus contains `2023/2024` test rows. |
| 12 | **Financial Reports, Analytics & CSV Export** | `PARTIALLY COMPLETE` | Dec 2026 reconciles 100% across views/services; Nov 2026 shows JS float drift, CSV export has formula injection (`M-04`), `DashboardPage` lacks `.catch()`, `ReportsPage` fires 6 eager parallel fetches. |
| 13 | **Public Homepage, Brand Identity & Marketing Pages** | `PARTIALLY COMPLETE` | `FeaturedCarousel` & `CategoryBento` render hardcoded nonexistent SKUs & wrong units, split `Adem Muhye`/`Wube` naming, `+251-XX-XXX-XXXX` placeholder, missing `/about`/`/contact` links, light-mode 403/404 pages. |
| 14 | **Retailer Storefront, Cart, Checkout & Orders UX** | `PARTIALLY COMPLETE` | `CartPage` deletes item on clearing quantity input while typing (`296-305`), global CSS distorts checkboxes (`44px`), `ProductsPage` forces bounce-to-cart (orphaning `StorePage`), `OrdersPage` has no error state or print CSS. |
| 15 | **Qebele Delivery Pricing & Logistics / Driver Tracking** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Seeded 30 active Qebele rates (`Qebele 02 = 0`), driver scoping & unpaid lock verified in code & test definitions; POS zone mismatch remains & live end-to-end server/browser check was not running during audit. |
| 16 | **Chapa Payment Gateway Integration (Test Mode)** | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Server amounts, atomic single deduction, dual-table sync, reservation TTL, late reconciliation, raw-body HMAC check verified in code; **webhooks fail closed `503` in current `.env` (secret unset)**, v1 `chapa_reference` fallback missing, live gateway E2E unverified in this audit. |
| 17 | **Gemini AI Business Assistant (Read-Only Analyst)** | `BROKEN` | Verified in code (`assistantTools.service.js:189,194,360-363,441-443,567`, `assistant.service.js:67`): **5 confirmed bugs** cause `get_online_order_summary` PG crash (`is_online_order`), `0` COGS/collected comparisons, `undefined` `staff` stats, and blank chart labels. |
| 18 | **Notifications & Background Jobs** | `PARTIALLY COMPLETE` | `reservationCleanup.js` runs every 5m; `expiryNotifications.js` isn't scheduled in `server.js` and breaks (`nodemailer` missing from `package.json` + `SMTP_HOST` unset); Telegram/SMS/order notifications `NOT IMPLEMENTED`. |
| 19 | **PWA, Service Worker & Performance Optimization** | `PARTIALLY COMPLETE` | `sw.js` caches `/api/online`/`/api/chapa`/`/api/assistant` under rule 7, `index` JS is `1.13 MB` unsplit, `ice-cube.jpg` (`4.13 MB`) & `Coca-Cola.jpg` (`2.74 MB`) unoptimized, carousels ignore `prefers-reduced-motion`, `CustomCursor` causes layout thrash. |
| 20 | **Production Deployment Readiness (`wube_db`, `.env`, Security)** | `BLOCKED` | Blocked by: `wube_db` missing migrations `028`–`035`, `NODE_ENV=test`, unguarded localhost CORS, `CHAPA_MODE=test` hard-block + missing webhook secret, `frontend/.env` localhost API URL, High Stored XSS (`H-01`) & privilege escalations (`H-03`). |

---

## 11. Prioritized Action Roadmap

### Phase A — Must Complete Before Live Demo (`wube_db_test`)
1. Fix all 5 Gemini AI bugs (`assistantTools.service.js` & `assistant.service.js`) and add numeric/error assertions to `gemini-assistant.test.js`.
2. Fix `CartPage.jsx` quantity edit-on-blur bug, `index.css` checkbox `min-height` exclusion, `DashboardPage.jsx` error handling, and homepage `FeaturedCarousel`/`CategoryBento`/`Hero`/branding mocks.
3. Scrub test clutter from `wube_db_test` (including test `monthly_snapshots` & `rbac_*`/`Conc`/`TEST` rows — taking a backup first!), configure `CHAPA_WEBHOOK_SECRET`, start servers cleanly, and execute an approved test + manual browser Chapa verification pass.

### Phase B — Must Complete Before Production Launch (`wube_db`)
4. Remediate all **High & Medium Security/RBAC findings** in `WUBE_SECURITY_AND_RBAC_AUDIT.md` (`H-01`..`H-03`, `M-01`..`M-07`, `sw.js` exclusions).
5. Fix **Financial & Workflow Integrity defects**: `void_sale()` payment/delivery reversal + voided-sale exclusion in `v_cash_flow`/`report.service.js`, `Decimal` rounding in `report.service.js`, `purchaseItemSchema` extensible categories/sizes, `v_balance_snapshot` + `quick_sales` method/stock/cost tracking, `createWithdrawal` date persistence, and POS delivery rate `422` consistency.
6. Standardize migration numbering & idempotency, back up `wube_db`, migrate `wube_db` cleanly from `027` to latest, set `NODE_ENV=production` / live Chapa / prod CORS & Vite URL, install `nodemailer` (if expiry emails enabled), compress hero/product images & split frontend routes, and run a production smoke test.

### Phase C — Post-Launch (V1.1+)
7. Build missing UX screens (`/products/:id` reviews page, `/profile`, `/forgot-password`, Admin Category/Brand/Packaging Settings UI), complete remaining Admin mobile table cards & pagination, fix `CustomCursor.jsx`, and schedule package upgrades (`zod`, `react-router-dom`, `vite`, `tar`).
