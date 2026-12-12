# Wube Beverage — Ordering, Stock Reservation, Cancellation, Delivery & Admin Order Management Audit

**Audit Date:** 2026-12-10  
**Scope:** End-to-end read-only inspection of customer ordering, stock reservations, FEFO allocations, cancellations, returns/refunds, delivery/pickup workflows, and admin order management across frontend, backend, and database migrations (`001`–`044`).  
**Database Safety:** Read-only code & schema inspection only. No schema migrations or writes were executed against `wube_db` or `wube_db_test`.

---

## 1. Executive Summary

Wube Beverage already implements a substantial wholesale online ordering foundation backed by PostgreSQL (`carts`, `cart_items`, `sales`, `sale_items`, `stock_reservations`, `stock_batches`, `sale_allocations`, `stock_movements`, `deliveries`, `order_requests`, `chapa_transactions`, `audit_log`), Chapa v2 sandbox checkout, FEFO allocation (`fn_allocate_fefo` / `complete_sale`), and role-based order management (`admin`, `manager`, `staff`, `driver`, `retailer`).

However, this Phase 1 audit identified **7 structural and workflow gaps** that prevent the platform from operating cleanly like a real beverage distribution ERP:

1. **Early Delivery Address Requirement:** `placeOnlineOrder` (`backend/services/online.service.js`) and `CheckoutPage.jsx` currently force customers choosing Wube Company Delivery (`owner_delivery`) to supply a full Qebele + street/area + landmark address at initial order submission, blocking customers who want to submit an initial order request first and finalize/confirm delivery details prior to dispatch.
2. **Saved Address Opt-In Missing:** While customers place multiple orders, Checkout does not retrieve previously used addresses for explicit selection (and must never auto-submit an unconfirmed old address).
3. **Reservation TTL & Stock Deduction Lifecycle:**
   - Unpaid orders hold stock in `stock_reservations` for 30 minutes (`expires_at`), after which `expireStaleReservations()` marks them `'expired'`. Confirmed orders with unpaid/deferred payment, or reservations extended across confirmation stages, lack an explicit exemption so active confirmed reservations cannot accidentally expire before payment/dispatch.
   - Stock deduction via `complete_sale()` (`fn_allocate_fefo`) currently runs on **Chapa payment verification** (`chapa.service.js:738-746`), which does safely consume `'active'` reservations (`status = 'used'`) before invoking `complete_sale()` — avoiding double subtraction in `v_pos_catalog` — **however**, if a workflow requires confirmed orders to retain reservations until dispatch OR prevents duplicate physical deductions across confirmation/dispatch/pickup actions, explicit reservation-to-dispatch state tracking (`reservation_consumed` / idempotent `convertReservationToDispatch`) and `complete_sale` alignment are needed.
4. **Customer Cancellation Blocked Too Late:** `createCustomerOrderRequest()` (`online.service.js`) currently allows customer cancellation requests on orders already in `out_for_delivery` or `in_transit`, instead of enforcing cancellation strictly **before dispatch** (`pending`, `confirmed`, `processing`, `ready_for_dispatch`) and blocking/explaining once `dispatched` / `out_for_delivery` / `in_transit` / `delivered`.
5. **Missing Order Rejection State & Transition Enforcement:** `deliveries.status` check constraint (`030_online_ordering_enhancements.sql`) allows `'pending'`, `'confirmed'`, `'processing'`, `'ready_for_dispatch'`, `'assigned'`, `'in_transit'`, `'out_for_delivery'`, `'delivered'`, `'failed_delivery'`, `'cancelled'`, but lacks `'rejected'` and `'dispatched'` as canonical lifecycle states, and `transitionDeliveryStatus()` does not block dispatching an `owner_delivery` order if delivery zone or address details are missing.
6. **No Return & Refund Request / Inspection Workflow:** Delivered orders have no `order_returns` / `order_return_items` workflow allowing customers to submit damaged/expired/unwanted item return requests, nor an admin inspection gate classifying returned items as **`sellable`**, **`damaged`**, **`expired`**, or **`unsuitable`** so **only approved sellable stock** returns to `stock_batches`.
7. **Admin Order Management Dashboard Gaps:** `DeliveriesPage.jsx` displays 6 summary cards (missing `Confirmed`, `Processing`, `Ready for Dispatch`, `Cancellation Requests`, `Return Requests`), lacks confirmation dialogs on critical status transitions in `OrderDetailModal.jsx`, and uses mixed status badge hues rather than a unified semantic status palette.

---

## 2. Detailed Current-State Findings by Component

### 2.1 Products, Cart & Availability (`ProductsPage.jsx`, `CartPage.jsx`, `online.service.js`)
- **Catalog & Stock Visibility:** `v_pos_catalog` (`030_online_ordering_enhancements.sql:242-277`) calculates `available = GREATEST(0, SUM(unexpired matching-unit quantity_on_hand) - SUM(active unexpired stock_reservations))`.
- **Category Selling Units:** `Soft Drinks` uses `Crate` (`requires_size = false`); `Water` and `Juice` use `Dozen` (`requires_size = true`, sizes `0.25L`, `0.5L`, `1L`, `2L`).
- **Cart Persistence & Checks:** Cart is PostgreSQL-backed (`carts` + `cart_items`). `addToCart` and `updateCartItem` check `newQty > available` against `v_pos_catalog.available` without deducting physical stock or creating a permanent `stock_reservations` row yet.
- **Role Compatibility Gap (`online.routes.js:19` vs `043`):** Routes `/online/cart` and `/online/orders` accept all 5 roles (`admin`, `manager`, `staff`, `retailer`, `driver`), backed by `getOrderSchemaFlags()` in `deliverySchema.js`. Note `043_all_authenticated_user_ordering.sql` is still **unapplied** on `wube_db` and `wube_db_test`, so non-retailer carts/orders return controlled `503` guidance until cutover unless `carts.user_id` and `sales.customer_user_id` exist.

### 2.2 Checkout & Initial Order Creation (`CheckoutPage.jsx`, `online.service.js`)
- `CheckoutPage.jsx` currently enforces `deliveryZone`, `deliverySubcity`, and `deliveryLandmark` whenever `delivery_type === 'owner_delivery'` before submitting `placeOnlineOrder`.
- `online.service.js` lines 492–499 likewise throw `BAD_INPUT` on initial order creation if `delivery_zone` or street address is omitted for `owner_delivery`.
- For **Warehouse Pickup** (`delivery_type === 'pickup'`, `transport_option === 'own_transport'`), address fields are already skipped and delivery fee is `0.00`.
- **Missing capability:** Initial order submission with **deferred delivery arrangement confirmation** (`delivery_details_confirmed = false`), plus optional customer selection from previously used confirmed addresses (`customer_addresses` / prior order snapshots) without silent auto-submission.

### 2.3 Stock Reservations, Transactions & FEFO (`stockAvailability.service.js`, `chapa.service.js`, `014`, `030`, `037`)
- `lockAndCheckAvailability(client, items, { excludeSaleId })` locks `products` rows sorted by `product_id` (`FOR UPDATE OF p`) to prevent deadlocks and overselling under concurrency.
- `placeOnlineOrder` inserts `sales` (`status = 'pending'`, `payment_status = 'unpaid'`), `sale_items`, `stock_reservations` (`status = 'active'`, 30-minute TTL), and `deliveries` (`status = 'pending'`).
- **Critical Observation:**
  1. When `expireStaleReservations` runs, it marks ANY `stock_reservations` row with `status = 'active' AND expires_at <= NOW()` as `'expired'`, even if the parent order's fulfillment status was manually or pre-dispatch confirmed. Confirmed/processing/ready orders must never lose active holds until fulfilled/dispatched or cancelled!
  2. When `complete_sale(p_sale_id)` runs (`014` + `030`), it calls `fn_allocate_fefo()` for each `sale_item`, deducting `stock_batches.quantity_on_hand` immediately and inserting `sale_allocations` + `stock_movements ('sale')`.
  3. **Dispatched Orders vs Online Payment Deduction:** In Chapa online checkout (`chapa.service.js:738-746`), `stock_reservations` rows are flipped to `'used'` and `complete_sale(sale_id)` allocates FEFO batches at payment verification, so subsequent dispatch does **not** run `complete_sale()` a second time. However:
     - For orders whose fulfillment moves through `pending -> confirmed -> processing -> ready_for_dispatch -> dispatched` **or** deferred/on-delivery flows where `stock_batches` were not yet allocated, a unified idempotent fulfillment allocation helper is needed so physical stock deduction happens **exactly once** (never duplicated on repeated admin clicks, never missing when dispatched).
     - Tracking `stock_deducted_at` / `sale_allocations` existence guarantees atomic idempotency across both payment verification and dispatch transitions.

### 2.4 Cancellations, Rejections & Audit Trail (`online.service.js`, `038`, `040`)
- Unpaid pending orders can be cancelled via `cancelUnpaidOrder` (`sales.status = 'voided'`, `stock_reservations.status = 'cancelled'`).
- Paid orders use `order_requests` (`request_type = 'cancellation'`) reviewed by admin/manager (`approveOrderRequest` -> `cancelOnlineOrderInTx` -> calls `void_sale`, restores `sale_allocations` to `stock_batches`, cancels reservations, marks `refund_status = 'not_started'`).
- **Gaps identified:**
  - `createCustomerOrderRequest` allows customers to file `cancellation` while `out_for_delivery` or `in_transit`. It must enforce pre-dispatch eligibility (`pending`, `confirmed`, `processing`, `ready_for_dispatch`) and return a clear `422` explanation once `dispatched` / `out_for_delivery` / `in_transit` / `delivered`.
  - No first-class `rejectOrder` workflow exists for `pending` orders (`status = 'rejected'` + release reservation + audit log + customer reason).
  - `void_sale()` blocks voiding if `deliveries.status = 'delivered'`, preserving historical delivery records.

### 2.5 Returns & Refunds (`stock.service.js`, `damage_reports`, `029`)
- No online customer return request module exists (`order_returns` / `order_return_items`).
- Existing damaged stock tracking lives in `damage_reports` and `stock.service.js` (`approve_damage` PL/pgSQL function in `029_damage_management.sql`).
- Return inspection must classify quantities into:
  - `sellable` -> Restored to `stock_batches` + logged in `stock_movements`
  - `damaged` / `expired` / `unsuitable` -> **Never** returned to sellable `stock_batches`; logged separately in `order_return_items` & `audit_log` (and damage reporting where batch-linked).

### 2.6 Admin Order Management UI (`DeliveriesPage.jsx`, `OrderDetailModal.jsx`, `OrdersPage.jsx`)
- `DeliveriesPage.jsx` currently displays 6 KPI summary cards and 4 tabs (`All`, `Deliveries`, `Pickup`, `Requests`), plus search and status filter dropdown.
- **Gaps:**
  - Missing KPI cards for `Confirmed`, `Processing`, `Ready for Dispatch`, `Cancellation Requests`, and `Return Requests`.
  - Missing date-range & payment-status filters on the order table.
  - Missing **Confirm Delivery Details** gate before dispatch when an `owner_delivery` order was submitted without full address details.
  - Missing confirmation dialogs on critical admin transitions (`Confirm`, `Reject`, `Ready for Dispatch`, `Dispatch`, `Deliver`, `Cancel`).
  - Missing dedicated **Returns Review** tab / modal and customer **Request Return** modal + tracking on `OrdersPage.jsx`.

---

## 3. Database & Schema Compatibility Status

- **Real Databases:** `wube_db` (up to `027`) and `wube_db_test` (up to `041`) remain untouched. Migrations `042`, `043`, `044` exist as SQL files on disk (`backend/db/migrations/`), not yet applied to either real database.
- **Compatibility Pattern:** All new schema capabilities introduced for deferred delivery details, `rejected` / `dispatched` statuses, reservation protection, and `order_returns` / `order_return_items` must be:
  1. Proposed cleanly in `backend/db/migrations/045_order_lifecycle_returns_and_reservation_hardening.sql` + `WUBE_ORDERING_DATABASE_MIGRATION_PROPOSAL.md`.
  2. Guarded dynamically in `backend/utils/deliverySchema.js` (`getOrderSchemaFlags`) so existing runtime queries on pre-`045` databases never fail with SQLSTATE `42703` (`undefined column`) or `42P01` (`undefined table`).

---

## 4. Recommended Implementation Order

1. **Migration Proposal (`045`):** Define forward-only SQL for `deliveries`/`sales` status extensions (`rejected`, `dispatched`), `delivery_details_confirmed`, `stock_reservations` confirmed-order expiry protection, `order_returns`, `order_return_items`, and `stock_movements.movement_type` (`return_restock`, `return_writeoff`). **Do not apply to real DBs.**
2. **Backend Hardening:** Update `deliverySchema.js`, `stockAvailability.service.js`, `online.service.js`, `online.controller.js`, `online.routes.js`, and `stock.service.js` integration.
3. **Frontend Experience:** Update `ProductsPage.jsx` (available quantity checks & feedback), `CartPage.jsx`, `CheckoutPage.jsx` (optional initial address + saved-address explicit opt-in), `OrdersPage.jsx` (full status timeline, pre-dispatch cancellation guard, return requests & tracking, complete missing delivery details flow), `DeliveriesPage.jsx` & `OrderDetailModal.jsx` (9 KPI cards, filters, semantic badge palette, confirmation dialogs, dispatch address guard, return inspection UI).
4. **Tests & Verification:** Add isolated unit/integration tests covering all Phase 11 customer, stock concurrency/reservation/deduction/return, and admin transition scenarios, plus frontend Vitest/Node unit tests, ESLint, and Vite production build.
