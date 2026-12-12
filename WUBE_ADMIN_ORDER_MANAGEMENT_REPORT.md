# Wube Beverage — Admin Order Management Report

**Date:** 2026-12-10  
**Scope:** Admin/Manager/Staff/Driver order management dashboard ([`DeliveriesPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/DeliveriesPage.jsx)), Order Detail Modal ([`OrderDetailModal.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/components/admin/OrderDetailModal.jsx)), and backend RBAC/transition controls ([`online.service.js`](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js)).  
**Verification Basis:** Verified via isolated API tests (`order-lifecycle-stock-returns.test.js` 9/9 PASS), frontend unit tests (`driverAssignment.test.mjs`, `orderLifecycle.test.mjs` PASS), ESLint (`0` errors), and `vite build` (`711 modules`). Live browser + PostgreSQL testing remains **Blocked** (`ETIMEDOUT` on PostgreSQL `5432`).

---

## 1. Dashboard & Workflow Enhancements Implemented

### A. Nine Live Summary KPI Cards
[`DeliveriesPage.jsx`](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/DeliveriesPage.jsx) + `getDeliveries()` (`summary_counts`) track all 9 live order metrics:
1. Total Orders (`total_orders`)
2. Pending Confirmation (`pending_confirmation`) — Amber
3. Confirmed (`confirmed`) — Blue
4. Processing (`processing`) — Purple
5. Ready for Dispatch (`ready_for_dispatch`) — Indigo
6. Dispatched (`dispatched`) — Cyan
7. Delivered (`delivered`) — Green
8. Cancellation Requests (`cancellation_requests`) — Red
9. Return Requests (`return_requests`) — Orange

### B. Search, Filters, Tabs & Paid Pre-Dispatch Eligibility
- Filter by unified status (`awaiting_payment`, `pending_confirmation`, `confirmed`, `processing`, `ready_for_dispatch`, `assigned`, `dispatched`, `delivered`, `failed_delivery`, `cancelled`, `rejected`), search query (`sale_id`, customer name, Ethiopian mobile variants, Qebele, Chapa reference), payment status (`paid` / `unpaid`), date range, and pagination.
- Dedicated **`Customer Requests`** tab (correction & cancellation approvals) and **`Returns & Inspection`** tab (`requested` / `approved` / `rejected`).
- **Pre-Dispatch Paid-Order Compatibility:** Updated `OrderDetailModal.jsx`, `driverAssignment.js`, `getDeliveries()`, `getDeliveryOrderDetail()`, and `assignDriver()` so orders with `payment_status === 'paid' && sale_status !== 'voided'` display as payment-verified and allow driver assignment **before** physical stock deduction at Dispatch.

### C. Contextual Transitions & Confirmation Safeguards
- **Strict Transition Sequence (`ALLOWED_TRANSITIONS`):**
  - `pending` → **Confirm Order** (sets reservation `is_confirmed = true`) or **Reject Order...** (`>= 5` char reason; releases reservations or initiates paid reversal).
  - `confirmed` → **Mark as Processing**.
  - `processing` → **Mark Ready for Dispatch** (or **Ready for Pickup**).
  - `ready_for_dispatch` / `assigned` → **Mark as Dispatched** (blocked unless `payment_status === 'paid'` and `owner_delivery` has Qebele + street/landmark confirmed; calls `ensureStockAllocatedOnce()` once), or **Mark Picked Up / Delivered** (strictly Warehouse Pickup only; `owner_delivery` cannot skip `dispatched`).
  - `dispatched` / `out_for_delivery` / `in_transit` → **Mark as Delivered** / **Delivery Failed**.
- Confirmation dialogs display `{previous_status} -> {new_status}` before mutating status.

### D. Return Inspection Workflow
- Admin/Manager records **`Sellable (Restock)`**, **`Damaged`**, **`Expired`**, and **`Unsuitable`** quantities alongside refund decision (`none`, `approved`, `partial`), amount, reference, and notes (or rejection reason).
- Backend enforces `sellable + damaged + expired + unsuitable === received <= requested`, blocks duplicate inspection (`409 RETURN_ALREADY_PROCESSED`), and restores **only** sellable quantities to unexpired matching-unit `stock_batches`.

---

## 2. Audit Trail & Role Enforcement

- **Backend Route + Service Guards (`online.routes.js`, `online.service.js`):**
  - `admin` / `manager`: Full order lifecycle control, request approval/rejection, return inspection, order rejection, final cancellation (driver assignment & refund payout status restricted strictly to `admin`).
  - `staff`: Scoped to `confirmed`, `processing`, `ready_for_dispatch` (plus `delivered` for Warehouse Pickup only); blocked (`403`) from `dispatched`, `assignDriver`, `reject`, `final-cancel`, and `inspect`.
  - `driver`: Strictly scoped to assigned `owner_delivery` orders (`is_dispatch_eligible` exposed without financial totals/refunds); blocked (`403`) from admin lifecycle/return endpoints.
- Every state change writes `audit_log` + `order_customer_updates` + `order_status_history` (when migration `045` is present).
