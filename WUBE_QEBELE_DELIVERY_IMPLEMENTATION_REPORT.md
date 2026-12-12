# Wube Beverage — Qebele-Based Delivery Rates & Cart Checkout Implementation Report

**Date:** 2026-12-02  
**Environment:** Development (`wube_db_test`, `NODE_ENV=test`, Backend port `5670`, Frontend port `5174`)  
**Production Database (`wube_db`):** Untouched (read-only verification: `{ db: 'wube_db', sales: 1, rates: 0 }`)

---

## 1. Database Changes (`wube_db_test` Only)
- **Pre-Migration Backup:** `wube_db_test_backup_pre035.sql` (`pg_dump` exit `0`).
- **Migration:** [035_qebele_delivery_rates.sql](backend/db/migrations/035_qebele_delivery_rates.sql) (rollback: [035_rollback.sql](backend/db/migrations/rollbacks/035_rollback.sql))
  - Added `is_active BOOLEAN NOT NULL DEFAULT true` and `origin_qebele TEXT NOT NULL DEFAULT 'Qebele 02'` to `delivery_rates`.
  - Added `delivery_rate_applied NUMERIC(12,2)` to `sales` so historical orders preserve the exact per-unit delivery rate applied at checkout even if an admin later edits rates.
  - Seeded `Qebele 01` through `Qebele 10` across all active categories (`Water`, `Soft Drinks`, `Juice`) with `fee_per_order = 0`, `origin_qebele = 'Qebele 02'`, and `is_active = true`.

---

## 2. Delivery-Rate Configuration (Fixed Origin: `Qebele 02`)
| Destination Qebele | ETB per Crate / Dozen |
|---|---:|
| Qebele 01 | 10.00 |
| Qebele 02 (Warehouse / Free) | 0.00 |
| Qebele 03 | 10.00 |
| Qebele 04 | 20.00 |
| Qebele 05 | 30.00 |
| Qebele 06 | 40.00 |
| Qebele 07 | 50.00 |
| Qebele 08 | 60.00 |
| Qebele 09 | 70.00 |
| Qebele 10 | 80.00 |

- **Admin Delivery Rates UI ([DeliveryRatesPage.jsx](frontend/src/pages/admin/DeliveryRatesPage.jsx)):**
  - Displays the fixed distributor location banner (**`Qebele 02`**).
  - Supports adding new Qebele zones, editing per-Crate/per-Dozen rates, activating/deactivating zones, and detecting missing category coverage.
  - Backend endpoints ([catalogue.routes.js](backend/routes/catalogue.routes.js), [catalogue.controller.js](backend/controllers/catalogue.controller.js), [catalogue.service.js](backend/services/catalogue.service.js)) enforce `authorize('admin')` (`403` for non-admins) and duplicate-zone prevention (`409 DUPLICATE_ZONE`).

---

## 3. Checkout & Delivery Calculation Behavior
- **Checkout ([CheckoutPage.jsx](frontend/src/pages/customer/CheckoutPage.jsx), [online.service.js](backend/services/online.service.js)):**
  - **Distributor Delivery:** Displays `Dispatched from: Qebele 02`, a required **Destination Qebele** selector (`Qebele 01`–`Qebele 10` + any custom active zones), the per-Crate/Dozen rate, the calculated delivery fee, and final total (`Subtotal + Delivery Fee`) before payment.
  - **Warehouse Pickup:** Requires no Qebele or delivery address; delivery fee is `0.00 ETB`.
  - **Unconfigured / Inactive Zone Guard:** Both frontend and backend reject unconfigured or inactive zones (`422 DELIVERY_RATE_NOT_CONFIGURED`) and prompt the customer to select Warehouse Pickup instead.
  - **Backend Authority & Chapa:** Backend recalculates `Delivery Fee = Sum of (item quantity × active destination rate)` using `decimal.js`, rejects tampered `shown_total` (`409 PRICE_CHANGED`), snapshots `delivery_fee` and `delivery_rate_applied` on `sales`, and sends the exact final total to Chapa.

### Verified Calculation Example (`Qebele 05` @ `30.00 ETB` / unit)
- `3` Crates Soft Drinks × `30.00` = `90.00 ETB`
- `2` Dozens Water × `30.00` = `60.00 ETB`
- `4` Dozens Juice × `30.00` = `120.00 ETB`
- **Total Delivery Fee:** `270.00 ETB` (`delivery_rate_applied = 30.00`)

---

## 4. Cart Page Improvements
- **Cart ([CartPage.jsx](frontend/src/pages/customer/CartPage.jsx), [online.service.js](backend/services/online.service.js)):**
  - Added per-item **checkboxes** and **Select All / Deselect All** toggle.
  - Displays product name, category, size, unit (`Crate` for Soft Drinks, `Dozen` for Water/Juice), price, quantity controls, and remove button.
  - Computes **Selected Subtotal** dynamically and visually marks unselected items (`Not selected`).
  - Only selected items are passed to `/checkout` and included in the order; `placeOnlineOrder` deletes **only the checked-out `product_id`s** from `cart_items`, leaving unselected items in the cart.

---

## 5. Test Results & Build Verification
- **Backend Test Suites (`node --test --test-concurrency=1` on `wube_db_test`):** **15 / 15 PASS, 0 FAIL, 0 SKIPPED** across 6 suites:
  - [qebele-delivery-cart.test.js](backend/tests/qebele-delivery-cart.test.js) (**2 / 2 PASS**): verified `Qebele 01` (`10`), `Qebele 02` (`0`), `Qebele 03` (`10`), `Qebele 05` (`30`, mixed 3+2+4 = `270 ETB`), `Qebele 10` (`80`, 10 units = `800 ETB`), Warehouse Pickup (`0`), Chapa exact `amount`, selected-item checkout preserving unselected cart items, tampered `shown_total` rejection (`409`), unconfigured/inactive zone rejection (`422`), duplicate zone prevention (`409`), historical rate preservation after admin edits, and `403` RBAC for `retailer`/`manager`.
  - `online-concurrency-financial.test.js` (**3 / 3 PASS**)
  - `online-security-rbac.test.js` (**2 / 2 PASS**)
  - `task2-cart-address.test.js` (**2 / 2 PASS**)
  - `chapa-v2-contract.test.js` (**3 / 3 PASS**)
  - `pre-gemini-readiness.test.js` (**3 / 3 PASS**)
- **Frontend Production Build (`npm --prefix frontend run build`):** **PASS** (`✓ 696 modules transformed`, `✓ built in 18.25s`, exit code `0`).
- **Production Database Safety (`wube_db`):** Verified read-only `{ db: 'wube_db', sales: 1, rates: 0 }` — untouched.

---

## 6. Remaining Issues
- None in backend calculation, RBAC, Chapa amount integrity, or production build. Interactive browser walkthrough of `/admin/delivery-rates`, `/cart`, and `/checkout` was not executed in this turn.
