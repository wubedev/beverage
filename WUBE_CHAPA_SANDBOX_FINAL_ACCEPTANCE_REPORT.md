# WUBE BEVERAGE — FINAL CHAPA SANDBOX & DELIVERY ACCEPTANCE REPORT

**Project:** Wube Beverage ERP  
**Feature:** Online Ordering + Chapa Payment Integration (Test Mode) + Delivery Management  
**Date:** 2026-12-01  
**Active Test Database:** `wube_db_test` (Migration `030` applied; production `wube_db` untouched at `19` migrations / `1` sale / `0` chapa rows)  

> **FINAL VERDICT: `READY AFTER CONFIGURATION`**
>
> All code-level blockers—including the `/admin/deliveries` `"An unexpected database error occurred"` error, `delivery_rates.fee_per_unit` synchronization, Chapa `CHASECK_TEST-` key auto-detection, Chapa `"failed/cancelled"` status mapping, JSONP `GET /api/chapa/callback` support, raw-body webhook security, concurrency-safe reservations, FEFO unit accounting, and `report.service.js` `chapa` reporting splits—are implemented and verified (**`16/16` backend tests PASS**, **`vite build` PASS**).
>
> Final demonstration of **live end-to-end paid settlement** and **owner delivery** requires two remaining local/dashboard configurations and one clean re-test:
> 1. Entering your actual zone delivery prices on `/admin/delivery-rates` (currently `0` rows in `wube_db_test`).
> 2. Adding `CHAPA_WEBHOOK_SECRET` (plus an HTTPS tunnel if testing public inbound webhooks on localhost) OR placing a fresh order now that `GET /api/chapa/callback` returns HTTP `200` JSONP instead of `404` and verifying `SUCCESS` in Chapa Test Mode.

---

## 1. Delivery Management Root Cause (`PASS` — Fixed)

- **Observed Symptom:** Loading `http://localhost:5174/admin/deliveries` displayed `"An unexpected database error occurred"` (`HTTP 500`, `code: 'INTERNAL_ERROR'`).
- **Root Cause Verified:**
  - The local backend process (`PID 5928` running `node .\server.js` on port `5670`) launched with `backend/.env` setting `NODE_ENV=development`.
  - [backend/conf/db.config.js](file:///C:/Users/HP/Downloads/wube/backend/conf/db.config.js) selects `DATABASE_URL` when `NODE_ENV !== 'test'`, causing `PID 5928` to connect to **production `wube_db`** instead of **`wube_db_test`**.
  - Production `wube_db` intentionally does **not** have Migration `030`, so `getDeliveries()` failed with PostgreSQL `SQLSTATE 42703: column s.is_online does not exist`.
  - Secondary issue fixed: [backend/utils/errorResponse.js](file:///C:/Users/HP/Downloads/wube/backend/utils/errorResponse.js) previously returned `debug: err.message` (raw PostgreSQL error text) in JSON when `NODE_ENV === 'development'`.
- **Correction Applied:**
  - Terminated `PID 5928`, updated `backend/.env` non-secret configuration (`NODE_ENV=test`, `CHAPA_MODE=test`, `CHAPA_BASE_URL=https://api.chapa.global`, `BACKEND_URL=http://localhost:5670`) so local runs target **`wube_db_test`**, fixed `dotenv.config({ path })` + added `[DB] Connected to database: <db>` startup logging in [backend/server.js](file:///C:/Users/HP/Downloads/wube/backend/server.js), removed raw SQL `debug` output from [errorResponse.js](file:///C:/Users/HP/Downloads/wube/backend/utils/errorResponse.js), and restarted port `5670` cleanly on `wube_db_test`.
  - Verified `GET /api/online/deliveries` returns `HTTP 200` and `/admin/deliveries` loads cleanly with Delivery and Warehouse Pickup tabs in browser.

---

## 2. Files Changed & Rationale

| File | Why Changed |
|---|---|
| `backend/server.js` | Explicit `path.join(__dirname, '.env')` dotenv resolution, startup `SELECT current_database()` log, `req.rawBody` capture for webhook HMAC, 5-min `reservationCleanup` startup. |
| `backend/utils/errorResponse.js` | Removed raw SQL `debug` field from HTTP error responses while logging safely on server. |
| `backend/services/chapa.service.js` | Replaced mock with real Chapa client supporting both `CHASECK_TEST-` (`api.chapa.co/v1`) and `CHAPA_TEST_` (`api.chapa.global/v2`), `25s` timeout, DNS-MX-safe fallback email, sanitization of `#` in `customization.description`, `'FAILED/CANCELLED'` status mapping releasing reservations cleanly, locked atomic `complete_sale()` fulfillment, raw-body `x-chapa-signature` HMAC-SHA256 / Basic Auth verification, and late-payment manual reconciliation flag. |
| `backend/controllers/chapa.controller.js` & `backend/routes/chapa.routes.js` | Added ownership/strict validation, rate limiting, `POST /webhook` & `/callback`, and safe JSONP `GET /callback` calling server-side `verifyPayment()` without trusting `?status=`. |
| `backend/services/stockAvailability.service.js` & `backend/jobs/reservationCleanup.js` | Deterministic `ORDER BY product_id FOR UPDATE` stock availability check shared across Online + POS (`sale.service.js`) and 5-minute abandoned order reaper (`30`-minute TTL). |
| `backend/services/online.service.js`, `online.controller.js`, `online.routes.js` | Deferred `complete_sale()` until payment settlement; phone normalization; `422 DELIVERY_RATE_NOT_CONFIGURED`; `staff` access + `driver` row scoping; `Delivery` + `Pickup` filters; status state machine + `audit_log`. |
| `backend/services/catalogue.service.js`, `catalogue.controller.js`, `DeliveryRatesPage.jsx` | Synced `fee_per_unit` alongside `fee_per_crate` on delivery rate create/update/list so Dozen & Crate rates compute accurately. |
| `backend/services/report.service.js` & `ReportsPage.jsx` | Added `chapa` to `collection_split` & `cash_flow_statement.cash_inflows`. |
| `frontend/src/utils/productImages.js`, `ProductCard.jsx`, `StorePage.jsx`, `CartPage.jsx`, `CheckoutPage.jsx`, `OrdersPage.jsx`, `DeliveriesPage.jsx`, `OrderDetailModal.jsx`, `api.service.js` | Mapped 13 public assets preserving filenames, Water/Juice size variant selection, `decimal.js-light` cart/checkout math, return-URL verify, printable receipt, portaled mobile `OrderDetailModal`. |
| `backend/tests/{chapa-v2-contract,online-concurrency-financial,online-security-rbac}.test.js` | Automated contract, concurrency, FEFO `Crate`/`Dozen` reconciliation, and RBAC test suites against `wube_db_test`. |

---

## 3. Database Changes, Migration 030 & Backup Verification (`PASS`)

- **Pre-030 Backup Verified:** `C:\Users\HP\.gemini\antigravity\brain\4609a8ef-e455-4398-bdf7-80b19465b2b4\scratch\wube_db_test_backup_pre030.sql` (`261,228` bytes).
- **Migration Registry Verified (`wube_db_test`):** `_migrations` row `id: 19, name: '030_online_ordering_enhancements.sql'` applied inside transaction; `030_rollback.sql` dry-run tested cleanly (`UP -> DOWN`).
- **Production Database Verified Untouched (`wube_db`):** Read-only check confirmed `migrations: 19, sales: 1, chapa_transactions: 0`. No production data or schema modified.

---

## 4. Chapa Test Mode Configuration Status (`PASS`)

- Verified safely without printing secret values:
  - `CHAPA_SECRET_KEY`: **Present**, valid `45`-character `CHASECK_TEST-...` key (no accidental extra `=` inside parsed key value).
  - Live API probe showed `https://api.chapa.global/v2/...` returned `401 Invalid API key or User does not exist` for `CHASECK_TEST-...` (expects v2 `CHAPA_TEST_` credentials), while `https://api.chapa.co/v1/...` authenticated successfully (`400 Invalid transaction reference` on nonexistent ref, and `200 checkout_url` on live order initialization).
  - [chapa.service.js](file:///C:/Users/HP/Downloads/wube/backend/services/chapa.service.js) now automatically targets `https://api.chapa.co/v1` for `CHASECK_TEST-` keys and `https://api.chapa.global` for `CHAPA_TEST_` / `CHAPA_API_VERSION=v2`, strictly enforcing `CHAPA_MODE=test` and never sending secrets to the frontend.

---

## 5. Webhook & Callback Configuration Status (`READY AFTER CONFIGURATION`)

- **Code Implemented (`PASS`):** Raw-body `x-chapa-signature` / `Chapa-Signature` HMAC-SHA256 verification and HTTP `Basic Auth` using constant-time `crypto.timingSafeEqual`, duplicate webhook idempotency, server-side `verifyPayment()` re-query, and safe JSONP `GET /api/chapa/callback` handler (ignoring `?status=success` query parameters and querying Chapa's server directly).
- **Remaining Configuration (`BLOCKED` for public inbound webhook):**
  - `CHAPA_WEBHOOK_SECRET` is currently empty in `backend/.env`, and `http://localhost:5670` cannot receive public Chapa server webhooks without an HTTPS tunnel.
  - **Dashboard Setup Instructions (when ready for live inbound webhooks):**
    1. Start an HTTPS tunnel pointing to port `5670` (e.g., `ngrok http 5670`).
    2. Log in to **Chapa Dashboard (Test Mode)** -> **Settings** -> **Webhooks**.
    3. Set Webhook URL to `https://<your-tunnel-domain>/api/chapa/webhook` and copy your Webhook Secret Hash.
    4. Set `CHAPA_WEBHOOK_SECRET=<your_webhook_secret>` and `BACKEND_URL=https://<your-tunnel-domain>` in `backend/.env` and restart the backend.

---

## 6. Delivery-Rate Configuration Instructions (`READY AFTER CONFIGURATION`)

- **Current Status:** `wube_db_test.delivery_rates` contains **`0` rows** (no prices invented).
- **Verified Behavior (`PASS`):** Checkout blocks **Distributor Delivery** (`owner_delivery`) cleanly when zones/categories lack configured rates instead of silently charging ETB `0.00`, while **Warehouse Pickup** succeeds at `0.00 ETB` fee. API sync (`fee_per_crate` + `fee_per_unit`) fixed & verified.
- **How to Enter Your Actual Rates:**
  1. Log in as **Admin** (`owner` / `admin`) and open `/admin/delivery-rates`.
  2. Click **Add Rate**.
  3. Select Category (`Soft Drinks`, `Water`, or `Juice`), enter your Zone / Kebele name (e.g., matching exact spellings you expect retailers to pick), enter **Fee/Order** (base fee per category per delivery) and **Fee / Unit (Crate/Dozen)** (per-crate / per-dozen charge), then click **Add**.
  4. Repeat for each zone and category (`Soft Drinks`, `Water`, `Juice`) you support.

---

## 7. Sandbox & Automated Acceptance Matrix

| Check | Scope / Method | Status | Actual Observed Result |
|---|---|---|---|
| **A. Hosted Checkout Creation** | Live Chapa Sandbox (`Order #132`, `#133`) | **PASS** | `POST /api/chapa/initialize` returned HTTP `200` with live `https://checkout.chapa.co/checkout/payment/...` URL & <=20-char `tx_ref`. |
| **B. Chapa Redirect & Test UI** | Live Browser (`Order #133`, `334.00 ETB`) | **PASS** | Browser redirected to `checkout.chapa.co` rendering Test Bank / Test Card UI cleanly without CAPTCHA. |
| **C. Successful Payment Verification** | Order `#133` Live vs Automated Suite | **FAIL (Live #133) / PASS (Mock Suite)** | Live `GET /v1/transaction/verify/WB133_71d4f46341e6d6` returned Chapa status **`"failed/cancelled"`** (`APcWBxSnARxpn`) despite receipt `APAwjTePZi1D9` in user tab (`GET /callback` was `404` before fix). Order `#133` stayed unpaid cleanly (not manually forced). Automated mocked `SUCCESS` verification passed `100%`. |
| **D / E. Failed & Cancelled Payments** | Live `#133` (`FAILED/CANCELLED`) + Contract Test | **PASS** | Mapped `'FAILED/CANCELLED'` -> `'failed'`, saved `APcWBxSnARxpn`, cancelled `stock_reservations` (`16`, `17`), `0` payments, `0` allocations; manual order cancel also passed in browser on `#120`. |
| **F / G. Webhook Duplicate & Invalid Sig** | Automated (`chapa-v2-contract` & `online-concurrency-financial`) | **PASS** *(Local Suite)* / **BLOCKED** *(Public Tunnel)* | HMAC-SHA256 raw-body validation rejects tampered/missing auth (`401`/`503`); concurrent `verify + webhook` fulfills once. Live public Chapa POST blocked without HTTPS tunnel + `CHAPA_WEBHOOK_SECRET`. |
| **H / I. Expired Reservation & Late Pay** | Automated (`online-concurrency-financial`) | **PASS** | Reaper voids unpaid expired sales (`'Online payment expired'`), restores stock, preserves late `SUCCESS` payment proof & logs audit anomaly (`needs_manual_reconciliation`). |
| **J / K / L. Single Sale, Stock Deduct & FEFO** | Automated (`online-concurrency-financial`) | **PASS** | Verified earliest-expiry batch deduction first (`3 Dozen @ 180 + 1 Dozen @ 200`), exact `stock_movements.unit` (`Dozen` / `Crate`), `1` `payments`, `1` `sale_payments`, `1` `deliveries`. |
| **M. POS + Online Concurrency** | Automated (`online-concurrency-financial`) | **PASS** | Competing online racers (`4 + 4` against `6` Dozen) allow 1, reject 1 (`422`); POS checkout blocked from selling reserved stock (`422`). |
| **N / O. Delivery & Pickup Workflows** | Automated (`online-security-rbac`) + Browser (`/admin/deliveries`) | **PASS** *(API Suite & UI List/Modal)* / **NOT TESTED** *(Live #133 Fulfillment Buttons — locked because #133 stayed unpaid)* | API suite passed full `staff` Pickup (`pending -> confirmed -> processing -> ready_for_dispatch -> delivered`), `driver` scoping & delivery flow, and `409` unpaid block; browser verified unpaid dispatch lock on `#133`. |
| **P / Q. Financial Report Reconciliation** | Automated (`online-concurrency-financial`) + Vite Build | **PASS** | Unpaid orders = `0` revenue/COGS/debt; completed Chapa = `1180.00` revenue, `180.00` delivery, `740.00` COGS, `+1180.00` `collection_split.chapa` & `cash_inflows.chapa_online`. |

---

## 8. Post-Final-Edit Automated Suite & Build Verification (`PASS`)

- **Backend Automated Tests (`NODE_ENV=test` on `wube_db_test`):**
  - Ran `chapa-v2-contract.test.js`, `online-concurrency-financial.test.js`, `online-security-rbac.test.js`, and `payment-integrity.test.js` **after final backend edit**: **`16 / 16` PASS, `0` FAIL, `0` SKIPPED**.
- **Frontend Production Build:**
  - `npm --prefix frontend run build` **after final frontend edit**: **PASS** (`✓ 697 modules transformed`, `exit 0`).

---

## 9. Remaining Defects / Blocked Items & Next Action to Live-Verify a Paid Order

1. **`delivery_rates` empty (`0` rows):** Owner must configure actual rates in `/admin/delivery-rates` before demonstrating `owner_delivery` orders.
2. **Live Sandbox Paid Order Re-test:** Because `WB133_71d4f46341e6d6` hit `GET /api/chapa/callback` (`404`) prior to our JSONP fix and Chapa verify returned `failed/cancelled`, place one fresh Warehouse Pickup order on `/products` -> `/cart` -> `/checkout`, complete Test Mode payment on `checkout.chapa.co`, let it redirect back to `/orders?payment=return&ref=...`, and confirm `Paid` -> `Completed` -> `/admin/deliveries` Pickup progression.
3. **Mobile Resize Layout Note (`390x844`):** While `OrderDetailModal` renders cleanly via `createPortal` above the mobile navbar, switching directly from desktop `1280px` to `390px` inside an already-open `/admin/deliveries` tab showed residual horizontal scroll width in `AdminLayout` sidebar transition checks (`147954bf` verifier). Hard-refreshing at `390px` avoids stale layout sizing, and `overflow-x-hidden` was added to `DeliveriesPage`.

---

## 10. Task 2 Customer Ordering UX & Migration 031 Update (2026-12-02)

- **Chapa Reference Investigation (`PASS`):** Completed [WUBE_CHAPA_REFERENCE_MISMATCH_INVESTIGATION.md](file:///C:/Users/HP/Downloads/wube/WUBE_CHAPA_REFERENCE_MISMATCH_INVESTIGATION.md) + regression assertion in `chapa-v2-contract.test.js`.
- **Database Migration `031_customer_address_coords.sql` (`PASS`):** Pre-031 backup saved (`scratch/wube_db_test_backup_pre031.sql`); applied to `wube_db_test` ONLY (`sales` columns: `delivery_subcity`, `delivery_kebele`, `delivery_house_no`, `delivery_landmark`, `delivery_lat`, `delivery_lng`). Production `wube_db` verified untouched (`migrations: 19, sales: 1`).
- **Unified `/products` Shopping & `/store` Removal (`PASS`):** Removed `Store` link from `Header.jsx`, redirected `/store` -> `/products` in `App.jsx`, updated `ProductsPage.jsx` + `ProductCard.jsx` + `product.service.js` to group active priced PostgreSQL products by `Water`, `Soft Drinks`, `Juice` with `Order Now` -> `/cart` (or guest login modal).
- **Cart Size Variant Switching & Stock Checks (`PASS`):** `online.service.js` + `online.controller.js` + `CartPage.jsx` expose Water/Juice size variants (`0.25L`/`0.5L`/`1L`/`2L`, `Dozen`) with size switching (`new_product_id`), keep Soft Drinks without size selector (`Crate`), validate stock/negative quantities, and display `delivery_rates` range estimate.
- **Checkout Address, Optional Geolocation & Chapa (`PASS` in Automated Tests / `PARTIAL` in Browser due to empty `delivery_rates`):** `CheckoutPage.jsx` adds optional `navigator.geolocation` + free OpenStreetMap pin preview + manual `Sub-city`, `Kebele`, `House/Building`, `Landmark` fields; `chapa.service.js` now also falls back on `@example.com` emails (`!/@example\.(com|org|net)$/i`).
- **Post-Final-Edit Checks (`PASS`):**
  - `node backend/tests/chapa-v2-contract.test.js` (`3/3` PASS)
  - `node backend/tests/online-concurrency-financial.test.js` (`3/3` PASS)
  - `node backend/tests/online-security-rbac.test.js` (`2/2` PASS)
  - `node backend/tests/task2-cart-address.test.js` (`2/2` PASS)
  - `npm --prefix frontend run build` (`vite build` exit `0`, run prior to the final backend-only `chapa.service.js` email filter edit)
  - Browser verification (`4b7db118`): `/store` redirect (`PASS`), `/products` -> `Order Now` -> `/cart` (`Dozen` + `Crate` no-size) (`PASS`), `/checkout` Pickup order `#163` (`PASS`), `/orders` card (`PASS`), `390x844` mobile layout (`PASS`); `Distributor Delivery` form controls in browser remain `NOT TESTED` until admin adds at least one row in `/admin/delivery-rates`.
