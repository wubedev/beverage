# Wube Beverage — Final Order Workflow Stabilization Report

**Date:** 2026-12-05  
**Target Environment:** `wube_db_test` ONLY (`wube_db` production verified untouched)

---

## 1. Root Cause Investigation & Findings

### 1.1 Failing Qebele Delivery Tests (`tests/qebele-delivery-cart.test.js:109` & `:236`)
1. **`Qebele 02` (`5` actual vs `0` expected at line 119):**
   - `backend/db/migrations/035_qebele_delivery_rates.sql` defines `Qebele 02` as the fixed warehouse origin (`origin_qebele = 'Qebele 02'`) with approved rate `ETB 0.00` across all active categories (`Water`, `Soft Drinks`, `Juice`), and `Qebele 01 = 10.00`, `Qebele 03 = 10.00`, `Qebele 04 = 20.00`, `Qebele 05 = 30.00`, `Qebele 06 = 40.00`, `Qebele 07 = 50.00`, `Qebele 08 = 60.00`, `Qebele 09 = 70.00`, `Qebele 10 = 80.00`.
   - Read-only inspection of `wube_db_test.delivery_rates` showed `rate_id` rows `39` (`Water`), `40` (`Juice`), and `41` (`Soft Drinks`) for `Qebele 02` had been modified in the database to `fee_per_unit = 5.00, fee_per_crate = 5.00` with `updated_at = 2026-12-04T05:57:50.324Z` (right after `admin@wube.com` logged in at `2026-12-04T05:55:07.050Z`). Note also that `catalogue.service.js:updateZoneDeliveryRate` does not insert an `audit_log` row on delivery rate edits.
   - Calculation logic in `backend/services/online.service.js` (`lines 439-464`) and `backend/services/sale.service.js` (`lines 152-170`) was verified intact (`fee_per_order + fee_per_unit * quantity` per category).
   - **Resolution:** Restored `Qebele 02` (`rate_id` `39`, `40`, `41`) in `wube_db_test` to the approved Migration `035` origin rate `ETB 0.00`. No historical orders were altered (sales snapshot `delivery_fee` and `delivery_rate_applied` at checkout).
2. **`Qebele 05` (`20` actual vs `270` expected at line 236):**
   - Test 2 in `backend/tests/qebele-delivery-cart.test.js:360-364` did **not** fail because `Qebele 05` calculated `20`; it failed because Test 1 aborted at line `119` (`5 !== 0`) before creating the mixed `Qebele 05` order (`9 * 30 = ETB 270.00`) that Test 1 pushed to `cleanup.saleIds[0]`. Consequently, Test 2's `partialOrder` (`Qebele 01`, `2 * 10 = ETB 20.00`) became `cleanup.saleIds[0]`, and Test 2's historical snapshot check at line `362` queried the wrong order (`20 !== 270`).
   - **Resolution:** Preserved all approved expected values (`0`, `10`, `30`, `80`, `270`, `20`) untouched in `backend/tests/qebele-delivery-cart.test.js` while storing the `Qebele 05` historical order ID explicitly (`qebele05OrderId`) and snapshotting/restoring `Qebele 05` rates (`origQebele05`) cleanly in `before()`/`after()`.

### 1.2 Review of `backend/services/online.service.js`
A full read-only code review of `online.service.js` found two subtle issues, both now fixed:
1. **`validateAndPrepareOrderChanges` (`line 1646` -> updated):** When changing `delivery_zone` on an unpaid order (`sale.payment_status !== 'paid'`), `nextRateApplied` was previously assigned `JSON.stringify({ zone: nextZone, rates: appliedRates })`, which would fail PostgreSQL `NUMERIC(12,2)` casting (`sales.delivery_rate_applied` added in Migration `035`). Fixed to compute the numeric string rate (`formatMoney(...)`) consistently with `placeOnlineOrder`.
2. **`cancelOnlineOrderInTx` (`lines 1715-1724` -> updated):** Moved `UPDATE deliveries SET status = 'cancelled'` outside the `else` branch so both paid and unpaid online order cancellations consistently transition any existing `deliveries` row to `'cancelled'`.

### 1.3 Origin & Integrity of `order_customer_updates` (`298` Rows After Migration 040)
Read-only audit against `wube_db_test` confirmed:
- Migration `040` (`040_order_requests_and_customer_updates.sql`, applied at `2026-12-04T19:42:47.242Z`) executed a one-time baseline backfill (`lines 70-89`) inserting **1** `"Order received"` row (`customer_message = 'Your order has been received.'`, preserving original `s.created_at`) for every existing online order (`WHERE s.is_online = true AND NOT EXISTS (...)`).
- At application time, `wube_db_test` contained **276** historical pre-040 online sales (`created_at < '2026-12-04T19:42:47Z'`), producing **276** baseline `"order_received"` records.
- Subsequent test suites and manual user order actions appended **22** additional post-040 milestone rows (bringing the initial post-migration count to `298`, and later test runs brought non-cleaned/test-preserved activity rows to `368` by final verification).
- **Duplicate / Corruption Check:** `GROUP BY sale_id HAVING COUNT(*) > 1` on `event_type = 'order_received'` returned **`0` rows** (`duplicate_order_received_sales: []`), confirming zero duplicate baseline records and no corruption of historical customer orders or audit logs.

---

## 2. Files Modified & Created During Stabilization

- **Modified:**
  - `backend/services/online.service.js` (fixed `nextRateApplied` numeric formatting on unpaid zone updates; ensured `deliveries.status = 'cancelled'` on paid cancellations)
  - `backend/tests/qebele-delivery-cart.test.js` (fixed `qebele05OrderId` tracking and `origQebele05` rate snapshot/restore in `after()`, preserving all expected delivery fee and rate assertions)
  - `backend/tests/order-requests-and-messages.test.js` (expanded to 3 comprehensive tests covering: cross-customer/role ownership, duplicate pending requests, `address_correction` & `order_correction` approval/rejection, unpaid zone update numeric rate persistence & paid fee-change rejection, `cancellation` approval & rejection, delivered/cancelled/stale-request blocking, single stock restoration, manual Chapa `refund_status = 'not_started'` and evidence validation, `listOrderRequests` voided-status badge accuracy, and driver/customer privacy hiding private admin notes)
- **Created:**
  - `WUBE_FINAL_ORDER_WORKFLOW_STABILIZATION_REPORT.md`

---

## 3. Exact Verification Results

### 3.1 Targeted Suites
- `node --test backend/tests/qebele-delivery-cart.test.js`: **2/2 passed (0 failures)**
- `node --test backend/tests/order-requests-and-messages.test.js`: **3/3 passed (0 failures)**

### 3.2 Two Consecutive Full Backend Test Runs (`npm --prefix backend test`)
- **Run 1 (`node --test --test-concurrency=1 tests/*.test.js`):** **59/59 passed across 16 suites, 0 failures, 0 skipped, duration 68.06s**
- **Run 2 (`node --test --test-concurrency=1 tests/*.test.js`):** **59/59 passed across 16 suites, 0 failures, 0 skipped, duration 52.10s**

### 3.3 Frontend Tests, Lint & Build
- `node --test frontend/src/utils/productFilters.test.mjs frontend/src/utils/homeCatalogue.test.mjs`: **6/6 passed (0 failures)**
- `npm --prefix frontend run lint`: **0 errors** (239 pre-existing warnings)
- `npm --prefix frontend run build`: **Succeeded cleanly** (`vite build`, 702 modules, 22.39s)

### 3.4 Desktop (`1280x800`) & Mobile (`390x844`) Live Browser Verification
Verified against updated backend (`localhost:5670` on `wube_db_test`) and freshly built frontend (`127.0.0.1:5179`) using QA Order `#973`:
- **Desktop `/admin/retailers` Credit Authorization modal (after scrolling down 600px):** card measured `x=416, y=273.20, width=448, height=253.60` (horizontally & vertically centered inside `1280x800` viewport).
- **Mobile (`390x844`) `/admin/retailers` Credit Authorization modal:** card measured `x=16, y=281.20, width=358.40, height=281.60` (`hasHorizontalOverflow: false`).
- **Mobile (`390x844`) `/orders` Request Cancellation modal:** card measured `x=16, y=267, width=343.20, height=310` (`hasHorizontalOverflow: false`).
- **Complete Workflow (`Order #973`):** verified initial `"Order received"` timeline heading and message -> customer address correction request (`Bole Main Blvd 88`) -> admin approval with explanation, public customer message, and private `internal_note` -> admin confirmation with custom status message -> customer `/orders` displayed updated address, timeline headings (`Order received`, `Address correction requested`, `Approved`, `Under review`), public messages, and admin explanation while completely hiding private notes (`secret1InText: false`, `secret1InHtml: false`, `secret2InText: false`, `secret2InHtml: false`) -> customer cancellation request -> admin cancellation approval showing `Order: Cancelled` badge accurately on `Customer Requests`. Zero browser console errors observed; temporary QA fixture `#973` was cleaned up afterwards.

---

## 4. Database Isolation & Known Limitations

- **Database Isolation:** Read-only audit confirmed production `wube_db` latest migration remains `027_expiry_notifications.sql` (`new_tables: []`, `qebele_rates: null`), while `wube_db_test` holds Migrations `028–040` and restored `Qebele 01..10` rates (`Qebele 02 = 0.00`, `Qebele 05 = 30.00`).
- **Remaining Operational Notes:**
  1. `catalogue.service.js:updateZoneDeliveryRate` and `updateDeliveryRate` do not currently emit `audit_log` entries when an admin updates delivery zone rates in the UI; manual rate changes in `wube_db_test` are therefore only visible via `delivery_rates.updated_at`.
  2. When Admin confirms an online order (`delivery_status = 'confirmed'`), `CUSTOMER_STATUS_LABELS.confirmed` displays the customer-facing timeline label `"Under review"` while the top status badge shows `DELIVERY: CONFIRMED`.
  3. On `wube_db_test`, two pre-existing manual user request records (`request_id 16` on `sale_id 875` and `request_id 17` on `sale_id 876`) remain preserved from prior manual testing.
