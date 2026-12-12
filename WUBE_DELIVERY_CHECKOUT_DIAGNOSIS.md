# Wube Beverage — Delivery Checkout Diagnosis Report

**Date:** 2026-12-09  
**Symptom Reported:** Online Checkout displays `"No delivery zones/rates are configured yet by the store owner. Choose Warehouse Pickup or ask admin to configure rates in Delivery Rates."` despite Qebele 01–10 rates having been seeded by migration `035_qebele_delivery_rates.sql`.

---

## 1. Runtime & Database Inspection (`BEGIN READ ONLY`)

Using read-only inspection (`SELECT current_database(), current_user;`) against the runtime configuration (`backend/.env` + `backend/conf/db.config.js`), `DATABASE_URL_TEST` (`wube_db_test`), `DATABASE_URL` (`wube_db`), and the live running server on `http://127.0.0.1:5670`:

### 1.1 Active Backend Process & Environment
- `backend/.env` currently sets:
  - `PORT=5670`
  - `NODE_ENV=test` (meaning `db.config.js` selects `DATABASE_URL_TEST` -> **`wube_db_test`**, user `wube_user`).
  - `DATABASE_URL` points to host `localhost`, database **`wube_db`**.
- **Live HTTP probe on running backend (`PID 24992`, started `12/9/2026 12:04:23 AM`):**
  - `GET /api/online/delivery-rates` -> **HTTP `404 Not Found`** (`{"success":false,"code":"NOT_FOUND","message":"Route not found: GET /api/online/delivery-rates"}`)
  - `GET /api/catalogue/delivery-rates?activeOnly=true` -> **HTTP `200 OK`** returning all 30 Qebele rate records (`Qebele 01` through `Qebele 10`).

### 1.2 Database Comparison: `wube_db_test` vs `wube_db`

| Aspect | `wube_db_test` (`NODE_ENV=test` / Test & Local Dev) | `wube_db` (`NODE_ENV != test` / Production) |
|---|---|---|
| `current_database(), current_user` | `wube_db_test`, `wube_user` | `wube_db`, `wube_user` |
| Latest applied migration | `041_user_password_lifecycle.sql` (28 rows in `_migrations` incl. `035_qebele_delivery_rates.sql`) | `027_expiry_notifications.sql` (19 rows in `_migrations`; `030`–`041` NOT applied) |
| `delivery_rates` columns | `rate_id, category_id, zone, fee_per_order, fee_per_crate, created_at, updated_at, fee_per_unit, is_active, origin_qebele` | `rate_id, category_id, zone, fee_per_order, fee_per_crate, created_at, updated_at, fee_per_unit` (**missing `is_active`, `origin_qebele`**) |
| `categories` columns | Has `is_active`, `requires_size`, `allowed_sizes`, `default_container` (3 active: `Water`, `Soft Drinks`, `Juice`; 35 inactive `TestSparkling_*`) | Has `category_id, name, description, created_at, category_unit` (**missing `is_active`**; 3 categories: `Water`, `Soft Drinks`, `Juice`) |
| `delivery_rates` row count | **30 rows** (`Qebele 01`–`Qebele 10` × 3 active categories, all `is_active = true`, `origin_qebele = 'Qebele 02'`) | **0 rows** (`delivery_rates` is empty) |

### 1.3 Verified `wube_db_test` Qebele Rate Matrix vs Expected Business Matrix

All 10 zones exist in `wube_db_test` across `Water` (`category_id=1`, `Dozen`), `Soft Drinks` (`category_id=12`, `Crate`), and `Juice` (`category_id=13`, `Dozen`), all `is_active = true`, `origin_qebele = 'Qebele 02'`, `fee_per_order = 0.00`:

| Zone | `Water` (`fee_per_unit`) | `Soft Drinks` (`fee_per_unit`) | `Juice` (`fee_per_unit`) | Expected Match |
|---|---:|---:|---:|---|
| `Qebele 01` | 10.00 | 10.00 | 10.00 | Exact match |
| `Qebele 02` (Origin) | 0.00 | 0.00 | 0.00 | Exact match |
| `Qebele 03` | 10.00 | 10.00 | 10.00 | Exact match |
| `Qebele 04` | 20.00 | 20.00 | 20.00 | Exact match |
| `Qebele 05` | 30.00 | 30.00 | 30.00 | Exact match |
| `Qebele 06` | 40.00 | 40.00 | 40.00 | Exact match |
| `Qebele 07` | 50.00 | 50.00 | 50.00 | Exact match |
| `Qebele 08` | 60.00 | 60.00 | 60.00 | Exact match |
| `Qebele 09` | 70.00 | 70.00 | 70.00 | Exact match |
| `Qebele 10` | 80.00 | 80.00 | 80.00 | Exact match |

---

## 2. Exact Root Causes Identified

1. **Immediate Runtime Cause — Stale Backend Process Missing `/api/online/delivery-rates` + Silent Frontend Error Handling:**
   - Vite HMR updated `frontend/src/pages/customer/CheckoutPage.jsx` and `frontend/src/services/api.service.js` to call `getCheckoutDeliveryRates()` (`GET /api/online/delivery-rates`).
   - However, the running backend process (`PID 24992`, `node.exe .\server.js`, started `12:04:23 AM`) predates the addition of `GET /api/online/delivery-rates` to `backend/routes/online.routes.js`, so it returned **`404 Route not found: GET /api/online/delivery-rates`**.
   - In `CheckoutPage.jsx:88-96`, `if (ratesRes?.success)` silently ignored `ratesRes?.success === false`. With `deliveryRates = []`, `availableZones` became `[]`, triggering line 509's false message:  
     `"No delivery zones/rates are configured yet by the store owner. Choose Warehouse Pickup or ask admin to configure rates in Delivery Rates."`

2. **Secondary Backend Schema & Resilience Risk (`wube_db` vs `wube_db_test`):**
   - `onlineService.getCheckoutDeliveryRates()`, `onlineService.placeOnlineOrder()`, and `catalogueService.listDeliveryRates()` reference `dr.is_active` and `dr.origin_qebele` directly inside SQL (`COALESCE(dr.is_active, true)`).
   - PostgreSQL still raises `42703: column "is_active" does not exist` when `COALESCE` references a column absent from `wube_db.delivery_rates`.
   - `wube_db` has **0 delivery rate rows** and has **not** had migrations `030`–`041` (including `035_qebele_delivery_rates.sql`) applied. Running the app with `NODE_ENV=production` or `development` against the current `wube_db` would crash `GET /api/online/delivery-rates` and `GET /api/catalogue/delivery-rates` with HTTP 500 — which `CheckoutPage.jsx` and `DeliveryRatesPage.jsx` would also silently disguise as `"No delivery zones/rates are configured yet..."`.

3. **Frontend Error & Validation Gaps:**
   - `CheckoutPage.jsx` does not track a dedicated `ratesError` state nor fall back/retry clearly when delivery-rate loading fails; an API failure looks identical to "no zones configured".
   - `DeliveryRatesPage.jsx` likewise ignores `rRes?.success === false` on load, calls `listCategories({ activeOnly: true })` (while `listCategories()` takes no parameter), and treats only the first row per zone for zone-level summary without explicitly showing `Water` (`Dozen`), `Soft Drinks` (`Crate`), and `Juice` (`Dozen`) status or missing category details clearly.

---

## 3. Safe Remediation Plan

1. **Backend Resilience & Consistency:**
   - Restarting/serving updated `backend` exposes `GET /api/online/delivery-rates` cleanly for all authenticated active roles (`admin`, `manager`, `staff`, `retailer`, `driver`) with `Cache-Control: no-store`.
   - Make `getCheckoutDeliveryRates()`, `listDeliveryRates()`, and `placeOnlineOrder()` schema-aware (inspect `information_schema.columns` once/safely or query dynamically when `is_active`/`origin_qebele` are absent on unmigrated schemas) so neither `getCheckoutDeliveryRates` nor `listDeliveryRates` throws SQL `42703`.
   - Keep `GET /api/catalogue/delivery-rates` readable (`GET` permitted for `admin`, `manager`, `staff`, `retailer`, `driver`), while keeping create/update/delete strictly `admin`-only.
   - Ensure `createDeliveryRate` / `createZoneDeliveryRate` / `updateZoneDeliveryRate` normalize whitespace, reject duplicates cleanly (`409`), and never create duplicate rows.
2. **Frontend Checkout & Admin Fixes:**
   - Extract pure helper utilities in `frontend/src/utils/deliveryCheckout.js` for zone extraction, Qebele numeric sorting, zone fee summary, per-category mixed fee calculation (`sum(category_qty * rate_per_unit)`), and Warehouse Pickup `0.00`.
   - Update `CheckoutPage.jsx`:
     - Distinguish **API/network load errors** (`ratesError` with a clear retry button; fallback attempt to `/catalogue/delivery-rates?activeOnly=true` ONLY if `/online/delivery-rates` returns 404/route-missing while still logging/reporting error if both fail!) from a genuine empty zone list (`ratesLoaded && availableZones.length === 0`).
     - Ensure partial/per-category missing rate on one Qebele only warns for that selected zone/category (`deliveryCheck.missingCategories`) without hiding valid Qebeles.
     - Force fresh delivery rates load (`cache: 'no-store'` header option or timestamp/server `Cache-Control: no-store`).
   - Update `DeliveryRatesPage.jsx`:
     - Surface load errors visibly instead of showing fake empty state.
     - Display all 10 Qebele zones clearly with origin (`Qebele 02`), active status, per-unit rate, and explicit category coverage for `Water` (`Dozen`), `Soft Drinks` (`Crate`), and `Juice` (`Dozen`).
3. **Database Safety & Forward-Only Reconciliation Script:**
   - **Do NOT modify `wube_db` or `wube_db_test` directly.**
   - Create forward-only reconciliation SQL script `backend/db/migrations/044_reconcile_qebele_delivery_rates.sql` (explicitly guarded for `wube_db` unless session variable or manual DBA approval is set, or safe idempotent column/seed reconciliation) to add missing columns and idempotently seed `Qebele 01`–`Qebele 10` (`ON CONFLICT (category_id, zone) DO NOTHING`) without overwriting admin edits or creating duplicates.
4. **Restart Backend Note:**
   - After code changes and verification tests pass on `wube_db_test`, note in the report that the stale background `node .\server.js` (`PID 24992`) must be restarted so the live port `5670` loads the updated routes (`GET /api/online/delivery-rates`).
