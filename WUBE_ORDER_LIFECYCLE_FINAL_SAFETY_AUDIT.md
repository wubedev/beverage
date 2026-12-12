# Wube Beverage — Order Lifecycle Final Safety Audit

**Audit Date:** 2026-12-10  
**Scope:** End-to-end static security/accounting audit, stock deduction timing correction, state transition hardening, payment/cancellation/return safety verification, RBAC check, and migration `042`–`045` compatibility analysis.  
**Database Safety Status:** Neither `wube_db` nor `wube_db_test` was modified, migrated, dropped, or seeded. Local PostgreSQL (`127.0.0.1:5432` / `::1:5432`) returned `ETIMEDOUT` during this session; live database tests remain explicitly classified as **Blocked**.

---

## 1. Phase 1 — Stock Deduction Timing Audit & Correction

### Defect Found During Audit
- **Finding:** [`chapa.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js) previously invoked `stockAvailability.ensureStockAllocatedOnce(...)` inside `verifyPayment()`, which executed `SELECT complete_sale($1)` (`fn_allocate_fefo`) at **payment verification time** rather than at **dispatch / pickup handover**.
- **Operational & Accounting Impact:**
  1. Physical inventory batches (`stock_batches.quantity_on_hand`) and cost of goods sold were deducted while an order was still at `pending` / `confirmed` / `processing` / `ready_for_dispatch` prior to truck dispatch.
  2. Setting `sales.status = 'completed'` prematurely during Chapa verification caused downstream dispatch gating (`assignDriver`, `OrderDetailModal`, `driverAssignment.js`, customer pickup confirmation) to depend on `sale.status === 'completed'` before dispatch occurred.
- **POS Walk-In Integrity Check:** [`sale.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/sale.service.js) continues to call `complete_sale()` for in-store POS sales (immediate counter handover). Report cash collection queries (`payments WHERE status = 'active' AND s.status <> 'voided'`) continue tracking prepaid deposits separately from dispatched `sales.status = 'completed'` revenue/COGS in [`report.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/report.service.js).

### Corrections Applied
1. **Added `protectOrderReservations(client, saleId)` in [`stockAvailability.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/stockAvailability.service.js):** Sets `is_confirmed = true` (when column exists) and extends `expires_at` (`GREATEST(expires_at, NOW() + INTERVAL '24 hours')`) on active `stock_reservations` for paid/confirmed orders.
2. **Removed Early Physical Deduction from [`chapa.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js#L666-L795):**
   - `verifyPayment()` now calls `stockAvailability.protectOrderReservations()` followed by `stockAvailability.lockAndCheckAvailability(..., { excludeSaleId: txn.sale_id })` without calling `ensureStockAllocatedOnce()` or `complete_sale()`.
   - `sales.payment_status` becomes `'paid'` and `amount_paid = total`, while `sales.status` stays `'pending'` until Dispatch consumes the active reservation (`status = 'used'`) and allocates FEFO batches via `ensureStockAllocatedOnce()`.
   - Updated the transactional triple idempotency check in `verifyPayment()` to include `lockedSale.payment_status === 'paid'`, preventing duplicate `payments` / `sale_payments` inserts or double stock locks on duplicate Chapa webhooks/retries.
3. **Aligned Downstream Pre-Dispatch Paid-Order Gates:**
   - [`online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js): `assignDriver()`, `getDeliveries()` / `getDeliveryOrderDetail()` (`is_dispatch_eligible`), and `confirmOrderDelivery()` now require `payment_status === 'paid' && sale_status !== 'voided'` rather than requiring `sale_status === 'completed'` prior to dispatch.
   - `confirmOrderDelivery()` calls `stockAvailability.ensureStockAllocatedOnce(client, saleId, actorUser)` idempotently on Warehouse Pickup receipt confirmation so pickup handover deducts stock once if staff did not already click Picked Up, while tightening `owner_delivery` customer confirmation to post-dispatch statuses (`dispatched`, `out_for_delivery`, `in_transit`, `delivered`).
   - [`driverAssignment.js`](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/driverAssignment.js#L17), [`OrderDetailModal.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/components/admin/OrderDetailModal.jsx#L162), and [`OrdersPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/OrdersPage.jsx#L620-L1265) updated so paid pre-dispatch orders can assign drivers, view payment receipts, and confirm Warehouse Pickup cleanly.

---

## 2. Phase 2 — Order State Transitions Audit

Verified `ALLOWED_TRANSITIONS` in [`online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L1212-L1225):
- `pending` → `confirmed`, `rejected`, `cancelled` (tightened to prevent skipping `confirmed` directly to `processing`/`assigned`).
- `confirmed` → `processing`, `assigned`, `cancelled`, `rejected`.
- `processing` → `ready_for_dispatch`, `assigned`, `cancelled`.
- `ready_for_dispatch` → `assigned`, `dispatched`, `out_for_delivery`, `delivered` (Warehouse Pickup only — `owner_delivery` is explicitly blocked from skipping `dispatched`), `cancelled`.
- `dispatched` → `out_for_delivery`, `in_transit`, `delivered`, `failed_delivery` (no cancellation allowed once dispatched).
- `delivered` → terminal fulfillment state; post-delivery claims route exclusively to `order_returns`.
- Backend enforces transition authorization, address readiness (`DELIVERY_DETAILS_REQUIRED` for `owner_delivery`), ownership checks (`isOrderOwnedByCustomer`), and logs `audit_log` + `order_customer_updates` + `order_status_history` (when migrated).

---

## 3. Phase 3 — Payment & Cancellation Safety Audit

- **Unpaid Pre-Dispatch Cancellation:** Sets `sales.status = 'voided'`, `refund_status = 'not_applicable'`, cancels `stock_reservations` (`status = 'cancelled'`) and pending `chapa_transactions` (`status = 'cancelled'`). No payment records are deleted.
- **Paid Pre-Dispatch Cancellation & Admin Rejection:**
  - Invokes `void_sale()` (which in migration `036` restores any `sale_allocations` if already deducted, soft-reverses `payments` / `sale_payments` to `status = 'reversed'` without deleting rows, and cancels `'active'` reservations).
  - **Fix Applied in `cancelOnlineOrderInTx()`:** Explicitly added `UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1 AND status = 'active'` inside `if (wasPaid)` so pre-`036` schemas also release reservations deterministically on paid pre-dispatch cancellation.
  - Sets `refund_status = 'not_started'` (never falsely marking a cancellation as `'refunded'`). Subsequent manual refund progression is tracked separately via `PATCH /api/online/orders/:id/refund-status` (`admin` only).
- **Duplicate Chapa Callbacks / Re-Verify:** Idempotency check (`verified_at` / `fulfillment_completed_at` / `lockedSale.payment_status === 'paid'` / `sale_allocations`) guarantees one `payments` record and one `sale_payments` record per `tx_ref`.

---

## 4. Phase 4 — Return Safety Audit

Verified in `createReturnRequest()` and `inspectReturnRequest()` ([`online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js)):
- **Eligibility:** Requires `payment_status === 'paid'`, `status !== 'voided'`, and `delivery_status === 'delivered'` or `customer_confirmed_at IS NOT NULL`.
- **Ownership:** Uses `buildOrderOwnerWhere()` (`customer_user_id` or `retailer_id`) returning `404` on non-owned orders.
- **Cumulative Quantity Caps:** Computes prior requested/approved return quantities per `sale_item_id` (excluding rejected returns) and rejects requests exceeding `purchased_qty - prior_returned_qty` with `422`.
- **Warehouse Inspection & Single Restock:** Enforces `sellable_quantity + damaged_quantity + expired_quantity + unsuitable_quantity === received_quantity <= requested_quantity`. Restores **only** `sellable_quantity` to unexpired unit-matched `stock_batches` (`stock_movements` `'return_restock'`), quarantines non-sellable quantities (`damaged`, `expired`, `unsuitable`), leaves original `sales` / `sale_items` immutable, records `refund_decision` / `refund_amount` separately, and blocks duplicate inspection via `stock_restored_at` (`409 RETURN_ALREADY_PROCESSED`).

---

## 5. Phase 5 — Admin & Role Security Audit

Enforced server-side via `authenticate`, `authorize(...)`, and service-layer role guards in [`online.routes.js`](file:///c:/Users/HP/Downloads/wube/backend/routes/online.routes.js) and [`online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js):
- **Admin:** Full lifecycle control, driver assignment/provisioning (`authorize('admin')`), refund status updates (`authorize('admin')`), reject, final cancel, request/return inspection.
- **Manager:** Lifecycle transitions, request approval/rejection, return inspection, order rejection, final cancel (cannot assign/provision drivers or update final refund payout status directly).
- **Staff:** Restricted to `confirmed`, `processing`, `ready_for_dispatch` (plus `delivered` for Warehouse Pickup only); blocked (`403`) from driver assignment, delivery dispatch, return inspection, order rejection, and final cancel.
- **Driver:** Strictly scoped to own assigned `owner_delivery` rows (`driver_id === actorUser.user_id`); financial fields (`subtotal`, `delivery_fee`, `total`, `payment_status`, `amount_paid`, `refund_status`) are stripped from list/detail payloads; blocked from setting admin statuses.
- **Any Authenticated Active Role Acting as Buyer (`admin`, `manager`, `staff`, `retailer`, `driver`):** Scoped strictly to own carts, orders, delivery confirmations, cancellation requests, and return requests via JWT `req.user.userId` + server-side `is_active` checks.

---

## 6. Phase 6 — Database Compatibility Audit (`042`–`045`)

- Detailed dependency, foreign key, index, constraint, retailer/historical order compatibility, and rollback analysis documented in [`WUBE_ORDERING_DATABASE_MIGRATION_PROPOSAL.md`](file:///c:/Users/HP/Downloads/wube/WUBE_ORDERING_DATABASE_MIGRATION_PROPOSAL.md).
- **Important Pre-Cutover Compatibility Warnings Identified:**
  1. `042` omits `INSERT INTO _migrations` and creates `uq_users_lower_email ON users (LOWER(TRIM(email)))`; check for case-insensitive duplicate emails in `wube_db` before applying.
  2. `043` adds `chk_sales_owner CHECK (retailer_id IS NOT NULL OR customer_user_id IS NOT NULL)` while backfilling `customer_user_id` only where `is_online = true`; verify no walk-in POS `sales` rows in `wube_db` have `retailer_id IS NULL`.
  3. `045` depends on `sales.order_review_status` (`037`/`040`) and prior delivery/request migrations (`028`–`044`) already existing, and carries an execution safety lock refusing `wube_db` / `wube_db_test` unless `app.allow_ordering_migration_045 = 'true'`.

---

## 7. Verification Matrix (Honest Status Classification)

| Area / Feature | Status | Details & Evidence |
|---|---|---|
| Payment verification without physical stock deduction + idempotent duplicate webhook | **Verified with mocks** | `order-lifecycle-stock-returns.test.js` Test 7 (`PASS`, physical stock stayed `100`, `payments.length === 1`, `is_confirmed === true`) & `all-user-ordering.security.test.js` Test 3 (`PASS`) |
| Single physical FEFO deduction on Dispatch + duplicate dispatch/deliver protection | **Verified with mocks** | `order-lifecycle-stock-returns.test.js` Tests 5 & 7 (`PASS`, `100 -> 80` once across repeated dispatch/delivered calls) |
| Paid & unpaid pre-dispatch cancellation, reservation release, preserved payment rows (`refund_status = 'not_started'`), rejected order release | **Verified with mocks** | `order-lifecycle-stock-returns.test.js` Tests 4, 6 & 8 (`PASS`) |
| Return quantity limits, inspection (`sellable`-only restock once), and non-sellable quarantine | **Verified with mocks** | `order-lifecycle-stock-returns.test.js` Tests 6 & 9 (`PASS`) |
| Role permissions (Admin/Manager/Staff/Driver/Customer), ownership isolation, Chapa v2 contract | **Verified with mocks** | `order-lifecycle-stock-returns.test.js` Test 9 (`PASS`), `all-user-ordering.security.test.js` Tests 1–3 (`PASS`), `password-reset.security.test.js` (`8/8 PASS`) |
| Delivery checkout math, paid pre-dispatch driver assignment state, UI builds & lint | **Verified (unit + build)** | Frontend unit tests `22/22 PASS`, backend ESLint `0` errors (`88` pre-existing warnings), frontend ESLint `0` errors (`259` pre-existing warnings), `vite build` `711 modules` (`16.53s`) |
| Live PostgreSQL transactions, PL/pgSQL `complete_sale()` / `void_sale()`, triggers, `wube_db` vs `wube_db_test` parity | **Blocked** | PostgreSQL `127.0.0.1:5432` unreachable (`ETIMEDOUT`); `chapa-v2-contract.test.js` and `qebele-delivery-cart.test.js` cancelled with `AggregateError [ETIMEDOUT]` |
| Migrations `042`–`045` execution against PostgreSQL | **Not tested** | Intentionally unapplied per stop condition; requires disposable DB + PostgreSQL service |
