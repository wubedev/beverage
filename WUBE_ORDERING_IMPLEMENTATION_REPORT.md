# Wube Beverage — Ordering, Stock Reservation, Cancellation & Returns Implementation Report

**Date:** 2026-12-10  
**Scope:** End-to-end upgrade and final stock-deduction safety repair for online ordering, deferred pre-dispatch delivery address confirmation, stock availability & reservation lifecycle, customer cancellation rules, post-delivery return inspection/restocking, and admin order management across backend and frontend.  
**Database Safety:** Neither `wube_db` nor `wube_db_test` was altered, dropped, truncated, or migrated. Schema changes remain proposed cleanly in unapplied forward-only migration [`045_order_lifecycle_returns_and_reservation_hardening.sql`](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/045_order_lifecycle_returns_and_reservation_hardening.sql).

---

## 1. Implementation & Safety Audit Status Classification

- **Implemented & Verified with Mocks:** All backend controller/service/route logic, `protectOrderReservations()`, payment-without-physical-deduction in `chapa.service.js`, dispatch-time `ensureStockAllocatedOnce()`, tightened `ALLOWED_TRANSITIONS`, pre-dispatch paid/unpaid cancellation, return inspection, RBAC, and frontend UI updates.
- **Verified with Unit Tests & Builds:** Frontend unit helpers (`22/22 PASS`), backend/frontend ESLint (`0` errors), Vite production build (`711 modules` in `16.53s`).
- **Verified against PostgreSQL:** None in this session (blocked by offline PostgreSQL).
- **Not Tested / Blocked:** Live PostgreSQL PL/pgSQL triggers (`complete_sale()`, `void_sale()`), constraint behavior on migrations `042`–`045`, and live DB integration suites (`chapa-v2-contract.test.js`, `qebele-delivery-cart.test.js`, `task2-cart-address.test.js`, `online-concurrency-financial.test.js`) remain **Blocked (`ETIMEDOUT` at `127.0.0.1:5432`)**.

---

## 2. Summary of Completed Changes

### A. Stock Deduction Timing Fix & Schema Resilience
- **Added `protectOrderReservations()` in [`stockAvailability.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/stockAvailability.service.js):** Marks active reservations `is_confirmed = true` (when column exists) and extends `expires_at` (`>= NOW() + 24h`) without deducting physical stock.
- **Fixed Payment Verification Timing in [`chapa.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js):**
  - Removed early `ensureStockAllocatedOnce()` / `complete_sale()` from `verifyPayment()`. Chapa verification now protects active reservations, verifies availability excluding the sale itself, records single `payments` + `sale_payments` ledger entries, and sets `sales.payment_status = 'paid'` while leaving `sales.status = 'pending'` and `stock_batches.quantity_on_hand` untouched until Dispatch.
  - Added `lockedSale.payment_status === 'paid'` to the transactional idempotency check in `verifyPayment()`.
- **Updated Downstream Paid Pre-Dispatch Gating ([`online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js), [`driverAssignment.js`](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/driverAssignment.js), [`OrderDetailModal.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/components/admin/OrderDetailModal.jsx), [`OrdersPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/OrdersPage.jsx)):**
  - `assignDriver()`, `getDeliveries()` / `getDeliveryOrderDetail()` (`is_dispatch_eligible`), `getOrderAssignmentState()`, and customer payment receipts now gate on `payment_status === 'paid' && sale_status !== 'voided'` rather than `sale_status === 'completed'`.
  - `confirmOrderDelivery()` calls `ensureStockAllocatedOnce()` idempotently so Warehouse Pickup confirmation allocates physical stock once if staff did not already click Picked Up, while tightening `owner_delivery` confirmation to post-dispatch statuses (`dispatched`, `out_for_delivery`, `in_transit`, `delivered`).
  - Added explicit reservation cancellation in `cancelOnlineOrderInTx()` when `wasPaid === true` alongside `void_sale()`, keeping `refund_status = 'not_started'` and preserving reversed payment rows.
  - Tightened `ALLOWED_TRANSITIONS` (`pending` requires `confirmed`/`rejected`/`cancelled`) and blocked `owner_delivery` from jumping directly to `delivered` without `dispatched`.

### B. Core Ordering, Deferred Address, Cancellation & Return Architecture
- Maintained `045_order_lifecycle_returns_and_reservation_hardening.sql` (unapplied) and dynamic schema checks in [`deliverySchema.js`](file:///c:/Users/HP/Downloads/wube/backend/utils/deliverySchema.js).
- Preserved `defer_delivery_details`, opt-in saved addresses (`GET /api/online/addresses`, `PUT /api/online/orders/:id/delivery-details`), Warehouse Pickup (`0.00 ETB` fee), approved category selling units (`Soft Drinks` -> `Crate`, `Water`/`Juice` -> `Dozen`), pre-dispatch cancellation cutoffs, return request inspection & sellable-only restocking, and the 9-KPI admin order dashboard in [`DeliveriesPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/DeliveriesPage.jsx).

---

## 3. Files Modified During Final Safety Audit & Implementation

- **Migrations (Unapplied):**
  - [`backend/db/migrations/045_order_lifecycle_returns_and_reservation_hardening.sql`](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/045_order_lifecycle_returns_and_reservation_hardening.sql)
- **Backend:**
  - [`backend/utils/deliverySchema.js`](file:///c:/Users/HP/Downloads/wube/backend/utils/deliverySchema.js)
  - [`backend/services/stockAvailability.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/stockAvailability.service.js)
  - [`backend/services/online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js)
  - [`backend/services/chapa.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js)
  - [`backend/services/product.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/product.service.js)
  - [`backend/controllers/online.controller.js`](file:///c:/Users/HP/Downloads/wube/backend/controllers/online.controller.js)
  - [`backend/routes/online.routes.js`](file:///c:/Users/HP/Downloads/wube/backend/routes/online.routes.js)
- **Frontend:**
  - [`frontend/src/services/api.service.js`](file:///c:/Users/HP/Downloads/wube/frontend/src/services/api.service.js)
  - [`frontend/src/utils/driverAssignment.js`](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/driverAssignment.js)
  - [`frontend/src/pages/customer/CheckoutPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/CheckoutPage.jsx)
  - [`frontend/src/pages/customer/OrdersPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/OrdersPage.jsx)
  - [`frontend/src/pages/admin/DeliveriesPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/DeliveriesPage.jsx)
  - [`frontend/src/components/admin/OrderDetailModal.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/components/admin/OrderDetailModal.jsx)
- **Tests:**
  - [`backend/tests/order-lifecycle-stock-returns.test.js`](file:///c:/Users/HP/Downloads/wube/backend/tests/order-lifecycle-stock-returns.test.js)
  - [`backend/tests/all-user-ordering.security.test.js`](file:///c:/Users/HP/Downloads/wube/backend/tests/all-user-ordering.security.test.js)
  - [`frontend/src/utils/driverAssignment.test.mjs`](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/driverAssignment.test.mjs)
  - [`frontend/src/utils/orderLifecycle.test.mjs`](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/orderLifecycle.test.mjs)
