# Wube Beverage — Retailers Modal Fix & Order Correction / Cancellation System Report

**Date:** 2026-12-04  
**Target Environment:** `wube_db_test` ONLY (`wube_db` production confirmed untouched)

---

## 1. Root Cause & Implemented Fixes

### 1.1 Retailer Credit Limit & Action Modals Centered in Viewport
- **Root Cause:** `AdminPageShell.jsx` wraps page content inside `.animate-fadein`, and `frontend/src/index.css` defines `@keyframes fadein` ending at `transform: translateY(0)` with `animation-fill-mode: both`. In CSS, a transformed ancestor creates a containing block that traps `position: fixed` descendants so modals render offset or require scrolling down on `/admin/retailers` and `/admin/retailers/:id`.
- **Changes Made:**
  - Created `frontend/src/components/common/ModalPortal.jsx` rendering overlays into `document.body` via `ReactDOM.createPortal` at `z-[150]` (distinct from and below top-positioned `ToastContainer` at `z-[250]`), with `fixed inset-0 ... flex items-center justify-center p-4 overflow-y-auto`, backdrop click / Escape close handling, and scrollable `my-auto` viewport centering on desktop and mobile.
  - Updated `frontend/src/pages/admin/RetailersPage.jsx` to wrap the Register New Retailer (`showAddModal`), Suspend/Activate Confirmation (`confirmToggleRetailer`), and Credit Authorization (`creditModalRetailer`) modals in `ModalPortal`.
  - Updated `frontend/src/pages/admin/RetailerDetailPage.jsx` to wrap the Credit Authorization (`showCreditModal`), Edit Customer Details (`showEditModal`), Record Settlement Payment (`showPaymentModal`), and Sale Line Items (`selectedSaleDetail`) modals in `ModalPortal`.

### 1.2 Customer-Initiated Order Correction & Cancellation Requests
- **Database Migration `040` (`wube_db_test` only):**
  - Pre-change backup created: `backend/db/backups/wube_db_test_pre_040_2026-12-04.sql`.
  - Applied `backend/db/migrations/040_order_requests_and_customer_updates.sql` (with companion `backend/db/migrations/rollbacks/040_rollback.sql`).
  - Added `order_requests` (with partial unique index `uq_order_requests_one_pending_per_type` preventing duplicate pending requests per `(sale_id, request_type)`) and `order_customer_updates` (separating public `customer_message` / `is_customer_visible` from private `internal_note`), plus baseline `"Order received"` milestone rows for existing online orders.
- **Backend API & Service Rules:**
  - `backend/routes/online.routes.js`: added `POST /api/online/orders/:id/requests` (`retailer`), `GET /api/online/requests` (`admin`, `manager`), `POST /api/online/requests/:requestId/approve` (`admin`, `manager`), `POST /api/online/requests/:requestId/reject` (`admin`, `manager`).
  - `backend/controllers/online.controller.js`: added strict Zod `.strict()` validation for `createOrderRequest`, `listOrderRequests`, `approveOrderRequest`, `rejectOrderRequest`, and updated `transitionStatus` to allow `customer_message` only for `admin` / `manager` (`403` otherwise).
  - `backend/services/online.service.js`:
    - Implemented `createCustomerOrderRequest`, `listOrderRequests`, `approveOrderRequest`, `rejectOrderRequest`, and `recordCustomerUpdate`.
    - Shared atomic helpers `validateAndPrepareOrderChanges` and `cancelOnlineOrderInTx` ensure Ethiopian mobile validation, delivery fee integrity, single stock restoration on voided paid orders, and safe manual Chapa refund status (`not_started` when paid; never auto-marked `refunded`).
    - Orders already `delivered` or `cancelled`/`voided` reject new correction or cancellation requests (`409`).
    - Private `internal_note` and operational `note` values are never exposed in customer-facing endpoints (`ORDER_SELECT_SQL`) or `driver` views.

### 1.3 Admin Request Management & Custom Customer Status Messaging
- Updated `frontend/src/services/api.service.js` with `submitOrderRequest`, `listAdminOrderRequests`, `approveAdminOrderRequest`, and `rejectAdminOrderRequest`.
- Updated `frontend/src/pages/admin/DeliveriesPage.jsx` to add a `Customer Requests` tab (visible to `admin` and `manager`) with status/type/search filters, Before vs Requested snapshot diff cards, customer reason display, pending request count badges on order rows, and a `ModalPortal` Review & Decide dialog requiring a mandatory customer explanation plus optional custom customer message and optional private internal note.
- Updated `frontend/src/components/admin/OrderDetailModal.jsx` so `admin`/`manager` users can include an optional `Message to Customer` alongside a private `Internal Operational Note` during fulfillment transitions, view/approve/reject customer requests inline, and inspect the `Customer-Visible Status Updates` list.

### 1.4 Customer Order Tracking Timeline & Request Controls (`/orders`)
- Updated `frontend/src/pages/customer/OrdersPage.jsx` to render:
  - Chronological `Order Tracking & Updates` with clear status labels (`Order received`, `Address correction requested`, `Address correction approved`, `Order confirmed`, etc.), timestamps, and Wube customer messages (with zero internal notes rendered).
  - `Your Correction & Cancellation Requests` history showing request type, status (`pending` / `approved` / `rejected`), reason, and admin response.
  - Eligible orders (`status !== 'voided'` and `delivery_status` not `'delivered'` or `'cancelled'` and not confirmed delivered) show `Request Address / Order Correction` (or `Request Order Correction` on pickup orders) and `Request Cancellation` buttons opening `ModalPortal` forms with mandatory reason validation (`min 5` characters) and admin-review notices, disabling duplicate submissions while a request is pending.

---

## 2. Files Created & Modified

### Created
- `backend/db/migrations/040_order_requests_and_customer_updates.sql`
- `backend/db/migrations/rollbacks/040_rollback.sql`
- `backend/db/backups/wube_db_test_pre_040_2026-12-04.sql`
- `backend/tests/order-requests-and-messages.test.js`
- `frontend/src/components/common/ModalPortal.jsx`
- `WUBE_ORDER_CORRECTION_CANCELLATION_IMPLEMENTATION_REPORT.md`

### Modified
- `backend/routes/online.routes.js`
- `backend/controllers/online.controller.js`
- `backend/services/online.service.js`
- `frontend/src/services/api.service.js`
- `frontend/src/pages/admin/RetailersPage.jsx`
- `frontend/src/pages/admin/RetailerDetailPage.jsx`
- `frontend/src/pages/admin/DeliveriesPage.jsx`
- `frontend/src/components/admin/OrderDetailModal.jsx`
- `frontend/src/pages/customer/OrdersPage.jsx`

---

## 3. Verification Results

- **New Feature Test Suite (`node --test backend/tests/order-requests-and-messages.test.js`):** **Passed (2/2 tests, 0 failures)** against `wube_db_test` after final edits.
- **Full Backend Test Suite (`npm --prefix backend test`, prior to the 1-line `listOrderRequests` voided-status query alignment):** **56/58 passed** across 16 suites; the only 2 failures were pre-existing data mismatches in `tests/qebele-delivery-cart.test.js:109` and `:236` (`Qebele 02` rate `5` vs expected `0`, and `Qebele 05` rate `20` vs expected `270` in `wube_db_test`). *(Note: `order-requests-and-messages.test.js` and frontend suites were re-run after all final edits.)*
- **Frontend Utility Tests (`node --test frontend/src/utils/productFilters.test.mjs frontend/src/utils/homeCatalogue.test.mjs`):** **Passed (6/6 tests, 0 failures)** after final edits.
- **Frontend Lint (`npm --prefix frontend run lint`):** **0 errors** (239 pre-existing warnings) after final edits.
- **Frontend Production Build (`npm --prefix frontend run build`):** **Succeeded cleanly** (`vite build`, 702 modules) after final edits.
- **Live Browser Verification (`http://127.0.0.1:5179` backed by updated API on `http://localhost:5670` and `wube_db_test`):**
  - Desktop (`1280x800`) and Mobile (`390x844`) `/admin/retailers` Credit Authorization modal opened cleanly centered inside the viewport after scrolling down, with zero horizontal overflow and zero console errors.
  - Completed full customer -> admin -> customer workflow for Order `#872`: customer submitted address correction (`Bole Brass Street 77`), admin approved with explanation + custom customer message + private `internal_note`, admin sent custom status message on order confirmation, customer `/orders` displayed the updated address, explanation, and public messages while hiding all private `internal_note` strings, customer submitted cancellation request, and admin approved cancellation (`voided / unpaid`).
  - Minor fixes identified during browser inspection (`upd.status_label || upd.title` display fallback in `OrdersPage.jsx` / `OrderDetailModal.jsx`, and voided `delivery_status` projection on `listOrderRequests` in `online.service.js`) were applied, verified via updated lint/build/unit/API tests, and temporary browser QA records (`sale_id=872`) were cleaned up.

---

## 4. Database Isolation Confirmation

Read-only verification against both databases confirmed:
- **`wube_db` (production):** `order_requests` and `order_customer_updates` tables are absent (`[]`); **production database was not modified**.
- **`wube_db_test` (test):** Migration `040` tables (`order_requests`, `order_customer_updates`) are active and browser QA fixtures have been cleaned up.
