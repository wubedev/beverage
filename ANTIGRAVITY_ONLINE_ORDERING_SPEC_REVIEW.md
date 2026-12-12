# ANTIGRAVITY ONLINE ORDERING SPECIFICATION REVIEW

**Project:** Wube Beverage ERP  
**Feature:** `online-ordering-chapa-delivery` (Online Store + Chapa Test Payment + Delivery Management)  
**Stage:** Read-Only Technical Audit & Specification Correction (**Implementation NOT Authorized Yet**)  
**Date:** 2026-12-01  
**Reviewer:** Antigravity  

> **Classification Key Used Throughout This Report:**
> - **`VERIFIED`**: Directly observed in repository files, read-only PostgreSQL database queries (`wube_db` and `wube_db_test`), filesystem inspection, or official Chapa API v2 documentation (`docs.chapa.global`).
> - **`REPORTED BUT NOT VERIFIED`**: Claimed in prior specs or runtime-dependent behavior not safely testable in read-only mode (for example, live/sandbox Chapa runtime edge cases without executing HTTP payment requests).
> - **`PROPOSED`**: Architecture, SQL, API, or UI design recommended in revised specifications pending authorization.
> - **`REQUIRES USER APPROVAL`**: Business policy, financial/refund rule, image asset decision, or production migration decision requiring explicit owner sign-off before coding.

> **Read-Only Guarantee (`VERIFIED`):** Zero application source files (`.js`, `.jsx`), zero migration files (`.sql`), zero `.env` credentials, zero product images, and zero rows/objects in `wube_db` or `wube_db_test` were created, altered, or deleted during this review. Only the three specification documents inside `.kiro/specs/online-ordering-chapa-delivery/` (`requirements.md`, `design.md`, `tasks.md`) and this report (`ANTIGRAVITY_ONLINE_ORDERING_SPEC_REVIEW.md`) were updated/created.

---

## 1. Existing Architecture Discovered

The Wube Beverage ERP already contains partial scaffolding for online ordering alongside mature POS, FEFO inventory, reporting, and delivery-rate modules (`VERIFIED`):

- **Backend (`backend/`):**
  - Routes & Controllers: `routes/online.routes.js`, `controllers/online.controller.js` (`/api/online/catalog`, `/cart`, `/orders`, `/deliveries`, `/reviews`); `routes/chapa.routes.js`, `controllers/chapa.controller.js` (`/api/chapa/initialize`, `/verify/:txRef`, `/callback`); `routes/catalogue.routes.js` & `routes/product.routes.js` (public products/categories/brands & authenticated delivery rates).
  - Services & Helpers: `online.service.js` (cart CRUD, `v_pos_catalog` lookup, retailer orders, basic `deliveries` queries, `releaseExpired()`), `chapa.service.js` (currently a v1 mock generating simulated URLs without real HTTP calls), `sale.service.js` (transactional POS `checkout()` calling `complete_sale()`), `report.service.js` (ETB `Africa/Addis_Ababa` analytics across `sales`, `quick_sales`, `payments`, `expenses`, `damage_reports`), `utils/money.js` (`decimal.js`, precision 20, `ROUND_HALF_UP`), `utils/phone.js` (`normalizeEthiopianPhone`, `ethiopianPhoneVariants`), and `jobs/expiryNotifications.js`.
- **Frontend (`frontend/`):**
  - Storefront & Customer Portal: `StorePage.jsx`, `CartPage.jsx`, `CheckoutPage.jsx`, `OrdersPage.jsx` (`PrivateRoute` restricted to `retailer` plus preview for `admin`/`manager`).
  - Admin Delivery & Rates: `pages/admin/DeliveriesPage.jsx`, `pages/admin/DeliveryRatesPage.jsx`.
  - Public & Shared: `pages/ProductsPage.jsx`, `ProductCard.jsx`, `ProductForm.jsx`, `FeaturedCarousel.jsx`, `AdminLayout.jsx`, `utils/productImages.js`, `utils/driveImage.js`, `utils/format.js`, `decimal.js-light`.
- **Database (`wube_db` PROD & `wube_db_test` TEST):**
  - Tables already exist for `sales`, `sale_items`, `sale_allocations`, `payments`, `sale_payments`, `stock_reservations`, `deliveries`, `delivery_rates`, `chapa_transactions`, `carts`, `cart_items`, `reviews`, `users`, `retailers`, `products`, `categories`, `brands`, `stock_batches`, `stock_movements`, `audit_log`.
  - Functions & Views already exist: `v_pos_catalog`, `v_sale_balance`, `v_retailer_debt`, `fn_allocate_fefo`, `complete_sale`, `void_sale`, `reserve_stock`, `release_expired_reservations`, `fn_payment_reference`, `fn_review_after_delivery`.

### Critical Existing Flaws Discovered (`VERIFIED`)

1. **Premature `complete_sale()` in Online Checkout:** `online.controller.js` `placeOrder()` delegates to `saleService.checkout({ payment_amount: 0, is_online_order: true })`, which calls `complete_sale()` immediately before payment — deducting FEFO batches, creating `sale_allocations`, and marking `sales.status = 'completed'` for unpaid orders.
2. **Broken RBAC on `/api/online/deliveries`:** `App.jsx` and `AdminLayout.jsx` grant `staff` access to `/admin/deliveries`, yet `online.routes.js` restricts routes to `authorize('admin', 'manager', 'driver')` — omitting `'staff'` (causing HTTP 403), while `'driver'` users lack row-level filtering to their assigned `driver_id`.
3. **Empty `delivery_rates` + Silent ETB 0.00 Fallback:** Both `wube_db` and `wube_db_test` currently have **0 rows** in `delivery_rates`, and `sale.service.js` silently sets `delivery_fee = 0` when a delivery zone lacks a rate for a category.
4. **Chapa Missing From Reporting Splits:** `report.service.js` counts `payments` with `method = 'chapa'` inside `total_collected`, but both `collection_split` and `cash_flow_statement.cash_inflows` filter only `'cash'`, `'bank'`, and `'mobile'`. Additionally, `sale_payments.method` CHECK allows only `('cash','bank','mobile','other')` (`sale.service.js` coerces `'chapa'` to `'other'`).
5. **Unserved Product Images:** The 13 current product images in `frontend/assets/images/products/` are not inside Vite's `publicDir` (`frontend/public/`), causing `/assets/images/products/<filename>` URLs stored on `wube_db_test` products (5 Soft Drinks images missing from `public/assets/images/products/`) to return 404.
6. **Legacy `fn_allocate_fefo` Unit Bug & Dead Overload:** Both DBs contain two `fn_allocate_fefo` overloads (one broken `(uuid, uuid, integer)` from Migration `025`, and active `(integer, integer, integer)` from `014`), and the active overload inserts `stock_movements` without filtering `stock_unit = v_unit` or setting `unit`, causing `'Dozen'` Water/Juice movements to record default `'Crate'`.

---

## 2. Files and Database Objects Actually Inspected

- **Specification Files (`3`):** `.kiro/specs/online-ordering-chapa-delivery/requirements.md`, `design.md`, `tasks.md` (inspected in full and updated).
- **Backend Source & Config (`25`+):** `server.js`, `conf/db.config.js`, `scripts/migrate.js`, `.env.example`, `.gitignore`, `package.json`, `middleware/auth.middleware.js`, `routes/{index,online,chapa,catalogue,product,retailer,auth}.routes.js`, `controllers/{online,chapa,sale,report,catalogue,product}.controller.js`, `services/{online,chapa,sale,report,catalogue,product,payment,retailer,stock,auth}.service.js`, `utils/{phone,money}.js`, `jobs/expiryNotifications.js`, `docs/DECISIONS.md`, and backend test files (`tests/payment-integrity.test.js`, `tests/pos-payment-sync.test.js`, `db/tests/test_rules.sql`).
- **Database Migrations (`22` SQL files):** `backend/db/migrations/001`, `002`, `003`, `004`, `006`, `009`, `010`, `012`, `014`, `015`, `018`, `021`, `023`, `024`, `025`, `025_026`, `026`, `027`, `028`, `029`, plus `db/migrations/016`, `017`.
- **Frontend Files (`26` source/config + asset directories):** `App.jsx`, `vite.config.js`, `package.json`, `services/api.service.js`, `context/AuthContext.jsx`, `pages/ProductsPage.jsx`, `pages/Register.jsx`, `pages/customer/{StorePage,CartPage,CheckoutPage,OrdersPage}.jsx`, `pages/admin/{DeliveriesPage,DeliveryRatesPage,ProductsPage,StockPage}.jsx`, `components/product/{ProductCard,ProductForm}.jsx`, `components/home/FeaturedCarousel.jsx`, `components/layout/{Header,AdminLayout}.jsx`, `utils/{productImages,driveImage,format,roleUtils,tokenUtils}.js`, `constants/productHierarchy.js`, plus directory listings of `frontend/assets/images/products/` (`13` files) and `frontend/public/assets/images/products/` (`28` files).
- **Live PostgreSQL Read-Only Inspection (`wube_db` & `wube_db_test`):** Inspected schema columns, `pg_constraint` definitions, indexes, triggers, views (`v_pos_catalog`, `v_sale_balance`, `v_retailer_debt`), SQL routines (`fn_allocate_fefo`, `complete_sale`, `void_sale`, `reserve_stock`, `release_expired_reservations`), `_migrations` rows, and aggregate table counts inside strict `BEGIN READ ONLY; ... ROLLBACK;` sessions.
- **Official Chapa v2 Documentation:** Checked `docs.chapa.global` v2 Hosted Checkout, Verify Payment, and Webhooks references via web search.

---

## 3. Specification Completeness

| Document | Previous State (`VERIFIED`) | Updated v2.0 State (`VERIFIED`) |
|---|---|---|
| `requirements.md` | Referenced nonexistent `tx_ref` v2 contract, wrong image directory serving assumptions, lacked `sales` status conflict resolution & empty `delivery_rates` policy. | Revised to **v2.0** (`380` lines): audited baseline, accurate FR-1 through FR-10, Security, NFRs, Out-of-Scope, and 7 explicit **Open Business Decisions Requiring User Approval**. |
| `design.md` | Contained flawed Migration 030 SQL (conflicting `order_status`/`payment_status`, wrong `_migrations` columns, `sale_payments.payment_id` PK collision, broken `v_pos_catalog` rewrite), queried missing `sale_allocations.sale_id`, sent 27-char `tx_ref` to v2 API, trusted `req.body.amount`, omitted POS reservation locking, and put wrong single-row dropdown on `StorePage`. | Completely rewritten to **v2.0**: separates the 5 lifecycles without `sales.order_status`, adds `stockAvailability.service.js` shared with POS, enforces official Chapa v2 contract + raw-body fail-closed webhook + atomic fulfillment, groups Water/Juice variant `product_id`s cleanly, fixes RBAC/pagination/`report.service.js`/`v_sale_balance`, and includes full `030` UP & rollback SQL. |
| `tasks.md` | **Stopped prematurely at Phase 4, Task 4.5**; Phases 5–10 were completely missing. | Completed **v2.0 across all 10 Phases** (Foundation/Migration 030, Image Sync, Stock Concurrency & Placement, Storefront/Cart/Checkout UI, Chapa v2 Test Mode & Fulfillment, Orders History/Verify, Admin Deliveries RBAC/Timeline, Financial Reconciliation, Automated/Security/Concurrency Tests on `wube_db_test`, and Build/Browser Acceptance & Runbook). Every task states Objective, Files, Dependencies, Implementation Detail, and Verification Criteria. |

---

## 4. Corrected Order / Payment / Delivery Architecture (`PROPOSED`)

**No redundant `sales.order_status` column is added.** Instead, the 5 domain lifecycles remain strictly owned by existing Wube tables:

1. **Order / Sale Lifecycle (`sales.status`):** `'pending'` (awaiting Chapa payment — excluded from revenue & receivables) -> `'completed'` (`complete_sale()` ran after verified payment) -> `'voided'` (payment failed/expired/cancelled before settlement, or admin `void_sale()`). Adds only snapshot fields (`customer_name`, `customer_phone`, `delivery_address`, `is_online`, `client_order_key`) on `sales`.
2. **Payment Lifecycle (`chapa_transactions.status` + `sales.payment_status` + `payments` / `sale_payments`):**
   - `chapa_transactions.status`: `'pending'` | `'success'` | `'failed'` | `'cancelled'` | `'incomplete'` | `'blocked'` | `'expired'`.
   - `sales.payment_status` keeps its exact existing CHECK constraint (`'unpaid'` | `'partial'` | `'paid'`).
   - `payments` and `sale_payments` (`method = 'chapa'`, `reference = merchant_reference`) are written **once** upon verified payment settlement (`sale_payments` uses its own `SERIAL` PK rather than copying `payments.payment_id`).
3. **Sale / Allocation Lifecycle (`complete_sale()` + `sale_allocations` + `stock_movements`):** Triggered solely inside the verified payment transaction, preserving exact historical batch `unit_cost`.
4. **Stock Reservation Lifecycle (`stock_reservations.status`):** `'active'` (holds inventory during payment window) -> `'used'` (consumed by `complete_sale()`) | `'expired'` (TTL elapsed) | `'cancelled'` (customer cancel or failed Chapa attempt).
5. **Delivery Fulfillment Lifecycle (`deliveries.status`):** Created for paid `owner_delivery` orders starting at `'pending'` -> `'confirmed'` -> `'processing'` -> `'ready_for_dispatch'` -> `'assigned'` -> `'out_for_delivery'` (`'in_transit'` alias supported) -> `'delivered'` / `'failed_delivery'` / `'cancelled'`. Transitioning delivery status writes `previous_status`, `status_changed_by`, `status_changed_at`, and immutable `audit_log` rows — and **never** sets `sales.payment_status = 'paid'`.

**Paid Reversals / Refunds (`REQUIRES USER APPROVAL`):** `void_sale()` already reverses batches and `sales`, whereas `payments` enforces `amount > 0` without a refund ledger. Post-payment Chapa refunds (manual dashboard refund vs API refund + accounting adjustment) require explicit business approval before implementation.

---

## 5. Stock Reservation and Concurrency Strategy (`PROPOSED`)

- **View Option Comparison (`v_pos_catalog` vs `v_online_catalog` vs Shared Service):**
  - Creating a separate `v_online_catalog` leaves POS blind to online reservations (`VERIFIED` risk).
  - Rewriting `v_pos_catalog` columns/drops breaks PostgreSQL view compatibility and admin/POS callers (`VERIFIED` risk).
  - **Recommended Hybrid Architecture:** Preserve `v_pos_catalog`'s **exact 14 column names and types**, minimally subtract active unexpired `stock_reservations` from its `available` formula in Migration 030, filter `unit_price IS NOT NULL AND unit_price > 0` cleanly inside `online.service.js` `getOnlineCatalog()`, and enforce a single transactional **`backend/services/stockAvailability.service.js`** shared by **BOTH Online Checkout AND POS (`sale.service.js`)**.
- **Deadlock-Free Serialization:** `stockAvailability.service.js` locks involved `products` rows in ascending `product_id` order (`SELECT ... ORDER BY product_id FOR UPDATE OF p`), expires overdue rows (`expires_at <= NOW()`), and calculates `physical_non_expired_unit_stock - active_unexpired_reservations`.
- **Cleanup & Unapproved Duration (`REQUIRES USER APPROVAL`):** A 5-minute background cleanup job (paired with lazy expiry inside every availability query) marks expired reservations `'expired'`, expires pending `chapa_transactions`, and voids abandoned unpaid `sales` (`'Online payment expired'`). Exact hold TTL (`15` vs `30` minutes) is **not hardcoded as approved** and is flagged for user decision.

---

## 6. FEFO and Exactly-Once Fulfillment Strategy (`PROPOSED`)

- **No DB Locks Over Network I/O:** Chapa HTTP calls (`POST /v2/payments/hosted` and `GET /v2/payments/{ref}/verify`, 10s timeout) execute strictly outside database transactions.
- **Exactly-Once Atomic Fulfillment (`verifyPayment()`):**
  1. Validates `data.status === 'SUCCESS'`, `data.currency === 'ETB'`, `data.merchant_reference === txn.tx_ref`, and santim integer `data.amount === sales.total * 100` (using `decimal.js`).
  2. Acquires `FOR UPDATE` locks on `chapa_transactions`, `sales`, and ordered `products`.
  3. Triple-checks idempotency: `chapa_transactions.fulfillment_completed_at IS NOT NULL` OR `sales.status = 'completed'` OR `EXISTS (SELECT 1 FROM sale_allocations sa JOIN sale_items si ON si.item_id = sa.sale_item_id WHERE si.sale_id = $1)`. Returns clean idempotent success on duplicate webhooks or double verification clicks.
  4. Transitions `stock_reservations` -> `'used'`, runs `SELECT complete_sale($sale_id)` (using corrected unit-safe `fn_allocate_fefo(int, int, int)` enforcing `stock_unit = category_unit` and non-expired batches FIFO), inserts 1 `payments` + 1 `sale_payments` (`method = 'chapa'`, `reference = merchant_reference`), marks `sales.payment_status = 'paid'`, inserts 1 `deliveries` row (`UNIQUE (sale_id)`), and stamps `fulfillment_completed_at = NOW()`.
- **Post-Expiry Late Payment Edge Case (`REQUIRES USER APPROVAL`):** If Chapa clears after the reservation expired and unreserved physical stock was already sold via POS, payment evidence (`chapa_transactions.status = 'success'`, scrubbed payload, `audit_log` anomaly) is preserved safely for manual admin resolution/refund rather than losing payment state or overselling negative stock.

---

## 7. Verified Chapa v2 Details and Remaining Unknowns

| Detail | Status | Audited Specification |
|---|---|---|
| Base URL & Hosted Endpoint | **`VERIFIED`** (`docs.chapa.global`) | `POST https://api.chapa.global/v2/payments/hosted` |
| Auth & Idempotency Headers | **`VERIFIED`** | `Authorization: Bearer <CHAPA_SECRET_KEY>`, `Content-Type: application/json`, `Idempotency-Key: <attempt_key>` |
| Currency & Minor Units | **`VERIFIED`** | `'ETB'`, integer `amount` in santim (`1 ETB = 100`), minimum `100` (`1.00 ETB`), calculated via `decimal.js` |
| Merchant Reference Key & Limit | **`VERIFIED`** | Payload field **`merchant_reference`**, **max 20 characters** (Kiro's 27-char `tx_ref` fails v2 validation) |
| Customer Object Shape | **`VERIFIED`** | Nested `customer: { first_name, last_name, email, phone_number }` |
| Verify Endpoint & Response | **`VERIFIED`** | `GET https://api.chapa.global/v2/payments/{paymentReference}/verify` -> uppercase `data.status` (`SUCCESS`, `PENDING`, `FAILED`, `CANCELLED`, `INCOMPLETE`, `BLOCKED`), `data.amount`, `data.currency`, `data.merchant_reference`, `data.chapa_reference` |
| Webhook Auth & Payload | **`VERIFIED`** | Supports `x-chapa-signature` (HMAC-SHA256 hex digest of **raw body bytes** `req.rawBody` checked with `crypto.timingSafeEqual`) OR HTTP `Basic Auth`; lowercase `event` / `status` |
| Redirect `return_url` & Timeout Unknowns | **`REPORTED BUT NOT VERIFIED` (`UNVERIFIED`)** | Exact optionality of `customer.email`, exact query params appended by Chapa to `return_url`, whether `/hosted` always returns `chapa_reference` synchronously, exact Chapa Hosted Checkout expiry duration, and which webhook auth method is enabled in owner's Chapa Test Dashboard (`x-chapa-signature` vs Basic Auth) must be confirmed during Phase 5/10 sandbox testing. |

Note: `backend/.env` keys exist for `CHAPA_SECRET_KEY` and `CHAPA_WEBHOOK_SECRET`, while `CHAPA_MODE`, `CHAPA_BASE_URL`, and `BACKEND_URL` still need to be added to test env config when implementation starts (values never inspected or printed).

---

## 8. Product Image Mapping Plan (`PROPOSED` / Asset Sync `REQUIRES USER APPROVAL`)

- **Verified Discrepancy (`VERIFIED`):** `frontend/assets/images/products/` holds **13** verified product images (`- Mirinda Orange.jpg`, `7Up.jpg`, `Alang.png`, `Apple mirinda.jpg`, `Coca-Cola.jpg`, `Dega water.jpg`, `Delta water.png`, `Fanta Ananas.jpg`, `Fanta Orange.jpg`, `KK.png`, `one water.jpg`, `pepsi.jpg`, `Sprite.jpg`), while Vite serves `/assets/...` from `frontend/public/assets/images/products/` (**28** files currently present, missing `- Mirinda Orange.jpg`, `7Up.jpg`, `Apple mirinda.jpg`, `Fanta Ananas.jpg`, and `Fanta Orange.jpg`).
- **Plan:**
  1. Preserve originals in `frontend/assets/images/products/` untouched (`REQUIRES USER APPROVAL` before copying).
  2. Copy all 13 verified files cleanly into `frontend/public/assets/images/products/` (confirming with owner whether to retain original filenames vs copy/normalize URL-safe kebab-case names + update `wube_db_test.products.image_url`).
  3. Upgrade `frontend/src/utils/productImages.js` `getProductImage(productName, category, customImageUrl, brandName = '')` to normalize hyphens/whitespace/case, match Soft Drinks by `(brand, product_name)` and Water/Juice by `brand_name` across sizes (`0.25L`–`2L`), preserve 3-arg caller compatibility, and add `<img onError>` fallback to category artwork (`CATEGORY_META[category].image`).

---

## 9. Financial Integrity Safeguards

- **Zero Unpaid Distortion (`PROPOSED`):** Update `v_sale_balance` to filter `WHERE s.status = 'completed'`, preventing uncommitted `pending` Chapa checkouts from inflating `v_retailer_debt`, retailer credit checks, or receivables. Auto-void expired/cancelled unpaid orders (`sales.status = 'voided'`).
- **Exact Collection Reconciliation (`VERIFIED` Bug -> `PROPOSED` Fix):** Fix `report.service.js` (`collection_split` & `cash_flow_statement.cash_inflows`) to add `chapa_collected` (`FILTER (WHERE p.method = 'chapa')`) so `cash + bank + mobile + chapa === total_collected`. Extend `sale_payments.method` CHECK constraint in Migration `030` to include `'chapa'`.
- **Single Delivery Fee & Batch COGS:** Keep `sales.total = subtotal + delivery_fee` once per completed order, disallow ETB 0 silent fallback on unconfigured delivery zones (`422 DELIVERY_RATE_NOT_CONFIGURED`), and source COGS strictly from `sale_allocations` FIFO/FEFO batch `unit_cost`.
- **Retained Limitation (`VERIFIED`):** `close_month()` aggregates `sales (status = 'completed')` and NOT POS `quick_sales`; retain and document cleanly without overclaiming.

---

## 10. Migration 030 Assessment

- **Migration Number & Divergent DB Reality (`VERIFIED`):**
  - `wube_db_test` is cleanly at `029_damage_management.sql` (`18` rows in `_migrations`), making **`030_online_ordering_enhancements.sql`** genuinely next for testing.
  - **`wube_db` (PROD) Divergence Critical Warning:** `wube_db` (`19` rows in `_migrations`) ends at `027_expiry_notifications.sql` and **does not have `022`, `023`, `024`, `028`, or `029`**! Therefore Migration `030` must **only** run on `wube_db_test` once implementation is approved; `wube_db` requires explicit schema-reconciliation sign-off before any future deployment.
- **Migration 030 Scope & Rollback (`PROPOSED`):**
  - Corrects `_migrations` columns to `(id, name)`, preserves `sales.status` and `sales.payment_status`, omits conflicting `sales.order_status`, adds customer snapshot + `client_order_key` columns, allows `'chapa'` in `sale_payments.method`, strengthens `stock_reservations` / `chapa_transactions` / `deliveries` constraints and indexes, fixes `fn_allocate_fefo(int, int, int)` / `void_sale()` unit fidelity (removing dead `(uuid, uuid, int)` overload), updates `v_sale_balance` + `v_pos_catalog` (preserving 14-column signature), and includes full transactional `030_rollback.sql`.

---

## 11. Complete Implementation Phases and Dependencies (`VERIFIED` in `tasks.md` v2.0)

| Phase | Scope | Depends On |
|---|---|---|
| **1. Foundation & Migration 030** | Business approvals, Test `.env` guards, `030` + rollback tested on `wube_db_test`, test `delivery_rates` seed | User Sign-Off |
| **2. Product Image Sync** | Non-destructive copy to `frontend/public/assets/images/products/`, normalized `productImages.js`, `<img onError>` fallback | User Image Sign-Off |
| **3. Stock Availability & Placement** | `stockAvailability.service.js`, POS reservation awareness, unpaid `pending` placement (`online.service.js`), reaper job | Phase 1 |
| **4. Store, Variant Size, Cart & Checkout** | Priced/reserved `GET /online/catalog`, `StorePage` Water/Juice variant grouping, `CartPage` `decimal.js-light`, `CheckoutPage` zone guard & phone validation | Phases 1, 2, 3 |
| **5. Chapa v2 & Exactly-Once Fulfillment** | Real `POST /v2/payments/hosted` & `GET /verify`, `req.rawBody` webhook HMAC/Basic Auth, ownership & rate limits, locked `complete_sale()` | Phases 1, 3 |
| **6. Customer Orders & Return Verify** | `GET /orders/:id`, unpaid cancel, `OrdersPage` `?payment=return&ref=` server verification, printable receipt, retry UX | Phases 3, 4, 5 |
| **7. Admin Deliveries (`/admin/deliveries`)** | Fix `staff` 403 & `driver` scoping, 25/page filters, `PATCH /deliveries/:id/status`, `OrderDetailModal` & audit timeline | Phases 1, 5, 6 |
| **8. Financial Reconciliation** | `report.service.js` `'chapa'` inflows, `v_sale_balance` & `v_retailer_debt` check | Phases 1, 5, 7 |
| **9. Automated & Security Testing** | Chapa mock contract, `Promise.all` concurrency races on `wube_db_test`, RBAC & ERP regression suites | Phases 1–8 |
| **10. Build, Browser Acceptance & Runbook** | `vite build`, 390px/1280px UI walkthrough, Chapa Test Mode E2E runbook, PROD migration sync gate | Phase 9 |

---

## 12. Risks and Unresolved Business Decisions (`REQUIRES USER APPROVAL`)

Before authorization to implement, please decide on these **7 Business Decisions + 1 Production Schema Warning**:

1. **Reservation Hold Duration:** Approve exact reservation TTL (recommended **`15 minutes`** or **`30 minutes`**) before unpaid Chapa checkouts expire and void.
2. **Retailer Portal Eligibility:** In `wube_db`, the 2 existing retailers have `0` portal users (`wube_db_test` has 15 retailers, 9 approved, 1 portal user). Confirm whether active (`is_active = true`) yet unapproved (`is_approved = false`) retailers may checkout using prepaid Chapa immediately, or whether admin approval (`is_approved = true`) is mandatory for online orders.
3. **Checkout Payment Methods:** Confirm whether `/checkout` should support **Chapa-only** online payment, or also retain **Cash on Delivery / Bank / Mobile** options (if COD remains, confirm separate stock reservation/confirmation rule).
4. **Delivery Rates Seed & Unconfigured Zones:** `delivery_rates` currently has `0` rows in both `wube_db` and `wube_db_test`. Confirm initial test/business kebeles + category rates and approve hard-blocking (`422 DELIVERY_RATE_NOT_CONFIGURED`) instead of falling back to ETB 0.00.
5. **Paid Order Cancellation / Refund & Late-Payment Oversell Policy:** Confirm operational policy when a paid Chapa order is cancelled (`void_sale()` + manual Chapa refund vs automated API) or when Chapa payment settles after reservation expiry and POS sold the remaining stock.
6. **Product Image Copying & Naming in `public/assets/images/products/`:** Approve non-destructive copying of the 13 files from `frontend/assets/images/products/` to `frontend/public/assets/images/products/`, and specify whether filenames keep original names (including spaces/leading `-`) or copy with clean URL-safe filenames (`wube_db_test.products.image_url` updated accordingly).
7. **Warehouse Pickup Visibility on `/admin/deliveries`:** Confirm whether paid `delivery_type = 'pickup'` orders should appear under a Pickup filter in `/admin/deliveries` (`ready_for_pickup` / `picked_up`) or remain excluded from courier dispatch views.
8. **Webhook Auth Mode & Test Keys:** Confirm whether Chapa Dashboard Webhook is configured with `x-chapa-signature` (`CHAPA_WEBHOOK_SECRET`) or Basic Auth so Phase 5 aligns cleanly, and supply `delivery_rates` test values when authorizing Phase 1.
9. **Production (`wube_db`) Divergence Gate:** Acknowledge that `wube_db` currently lacks `022/023/024/028/029`; nothing will be applied to `wube_db` during Phases 1–10 (`wube_db_test` only).

---

## 13. Recommended Implementation Sequence

1. **User reviews this report & approves Decisions #1–#8.**
2. **Execute Phases 1 & 2** on workspace + `wube_db_test` (`030` + rollback verification, delivery rates test seed, public image sync).
3. **Execute Phases 3 & 5** in tandem (shared `stockAvailability.service.js`, POS lock update, unpaid `pending` placement, cleanup job, Chapa v2 Hosted Checkout + `verifyPayment` + raw-body webhook).
4. **Execute Phases 4 & 6** (`GET /online/catalog`, `StorePage` variants, `CartPage`, `CheckoutPage`, `OrdersPage` return-URL verification).
5. **Execute Phases 7 & 8** (`/admin/deliveries` RBAC + modal + state machine, `report.service.js` `'chapa'` reconciliation).
6. **Execute Phases 9 & 10** strictly against `wube_db_test` (`vite build`, automated concurrency/financial/security suites, browser acceptance at 1280px & 390px, and Chapa Test Mode E2E sandbox verification) before presenting an honest implementation & verification report.

---

**STOP CONDITION CONFIRMED:** Investigation and specification updates are complete. Awaiting your explicit approval on Section 12 decisions and authorization to begin Phase 1 on `wube_db_test`.
