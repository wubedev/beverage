# Wube Beverage — Add to Cart Root Cause Report

**Date:** 2026-12-09  
**Symptom Reported:** Clicking **Add to Cart** on `http://localhost:5174/products` displays `"An unexpected database error occurred."`

---

## 1. Exact Runtime Environment & Active Database

- **Running Backend Process:** `node server.js` on port `5670` (`backend/.env` sets `NODE_ENV=test`, so `backend/conf/db.config.js` selects `DATABASE_URL_TEST`).
- **Active Runtime Database (`SELECT current_database(), current_user;`):** `wube_db_test`, user `wube_user`.
- **Production Database (`DATABASE_URL`):** `wube_db`, user `wube_user` (latest migration `027_expiry_notifications.sql`; 0 `delivery_rates` rows; missing `is_active` and `origin_qebele` on `delivery_rates`, and missing migrations `030`–`043`).

---

## 2. Reproduced Failing Request & PostgreSQL Error

- **HTTP Request:** `POST http://127.0.0.1:5670/api/online/cart`
- **Payload (non-sensitive):** `{ "product_id": 90, "quantity": 1, "expected_size": "0.25L" }`
- **HTTP Response Status:** `500 Internal Server Error`
- **Response Body:** `{"success":false,"code":"INTERNAL_ERROR","message":"An unexpected database error occurred"}`
- **Original PostgreSQL Error:**
  - **SQLSTATE:** `42703` (`undefined_column`)
  - **Severity:** `ERROR`
  - **Message:** `column "user_id" does not exist`
  - **Stack Frame:** `getOrCreateCart` (`backend/services/online.service.js:120` and `line 131`) called by `addToCart` (`backend/services/online.service.js:244`).
- **Exact Failing SQL Queries:**
  - Non-retailer / unlinked users (`admin`, `manager`, `staff`, `driver`, or `retailer` without a `retailers` row):
    `SELECT * FROM carts WHERE user_id = $1 LIMIT 1`
  - Linked retailer users (even `user_id=1608` -> `retailer_id=649` on `wube_db_test`):
    `SELECT * FROM carts WHERE user_id = $1 OR retailer_id = $2 ORDER BY cart_id ASC LIMIT 1`

---

## 3. Complete Root Cause Breakdown (Schema + Backend + Frontend)

This failure was a **combination of Schema, Backend, and Frontend causes**:

1. **Schema (`wube_db_test` and `wube_db`):**
   - Latest applied migration in `wube_db_test._migrations` is `041_user_password_lifecycle.sql` (and `027` in `wube_db`).
   - Migration `043_all_authenticated_user_ordering.sql` (which adds `carts.user_id`, makes `carts.retailer_id` nullable, and adds `sales.customer_user_id`, `stock_reservations.user_id`, `payments.user_id`, `reviews.user_id`) was **not applied** to either `wube_db_test` or `wube_db`.
   - In both `wube_db_test` and `wube_db`, `carts` only has columns `(cart_id, retailer_id NOT NULL, created_at, updated_at)`.
2. **Backend:**
   - `online.service.js`, `chapa.service.js`, `payment.service.js`, and `report.service.js` assumed migration `043` was already present and unconditionally referenced `carts.user_id`, `sales.customer_user_id`, `stock_reservations.user_id`, `payments.user_id`, and `reviews.user_id` — crashing even for genuine linked retailers during Add to Cart, Order History (`GET /api/online/orders`), and Checkout.
   - `addToCart` and `updateCartItem` in `online.service.js` also inserted into `cart_items (cart_id, product_id, quantity)` without supplying `unit` (causing `Water` / `Juice` rows to fall back to the column default `'Crate'` instead of `'Dozen'`).
   - `pgErrors.js` does not map `42703`, returning HTTP `500` `"An unexpected database error occurred"`.
3. **Frontend & Runtime State:**
   - `ProductsPage.jsx` displayed raw backend `res.message` (`"An unexpected database error occurred"`) on failures instead of user-safe contextual messages, and `Header.jsx` / `ProductsPage.jsx` had no live authenticated cart count sync.
   - Additionally, an earlier backend process had to be restarted so port `5670` served the updated code against `wube_db_test` (which holds all **30 active rows** across **Qebele 01–Qebele 10**, whereas `wube_db` has **0** delivery-rate rows).

---

## 4. Migration Requirement Decision

- **Is a migration required?** **Yes.**
  - For **all 5 roles** (`admin`, `manager`, `staff`, `retailer`, `driver`) and unlinked retailer users (`wubedev21@gmail.com`) to own PostgreSQL carts and place online orders without inventing fake `retailers` rows or bypassing `NOT NULL` constraints, **[043_all_authenticated_user_ordering.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/043_all_authenticated_user_ordering.sql)** must be applied after approval (updated in this task to register itself in `_migrations`).
  - For **production (`wube_db`)** delivery zones/checkout parity, missing migrations (`030`–`043`) and **[044_reconcile_qebele_delivery_rates.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/044_reconcile_qebele_delivery_rates.sql)** are required after DBA approval.
  - Per strict safety rules, **neither migration was executed against `wube_db` or `wube_db_test`**.
