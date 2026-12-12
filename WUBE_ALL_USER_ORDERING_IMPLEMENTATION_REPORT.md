# WUBE BEVERAGE — ALL-USER ORDERING IMPLEMENTATION REPORT

**Date:** `2026-12-09`  
**Scope:** Enable online product browsing, cart management, Buy Now, checkout, Chapa payment, and own-order tracking across all 5 authenticated roles (`admin`, `manager`, `staff`, `retailer`, `driver`) with strict ownership, pricing, and stock protections.  
**Database Safety:** `wube_db` and `wube_db_test` untouched; zero fake retailer accounts created; migration `043` held forward-only.

---

## 1. WHY NON-RETAILER USERS WERE REJECTED

1. **Frontend Guardrails:**
   - [ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ProductsPage.jsx#L156-L159) redirected any non-`retailer` clicking Order to `/admin/sales` and hid the `View Cart ->` CTA.
   - [Header.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/layout/Header.jsx#L28) hid `Cart` and `Orders` links from non-`retailer` roles.
   - [App.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/App.jsx#L82-L105) locked `/cart`, `/checkout`, and `/orders` behind `<PrivateRoute roles={['retailer']}>`.
   - Guest visitors were not returned to `/checkout` with a preserved cart after logging in.
2. **Backend Route & Controller Guardrails:**
   - [online.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/online.routes.js) locked `/cart`, `/orders`, `/orders/:id/cancel`, `/orders/:id/confirm-delivery`, `/orders/:id/requests`, `/orders/:id/correct`, and `POST /reviews` to `authorize('retailer')`.
   - [online.controller.js](file:///c:/Users/HP/Downloads/wube/backend/controllers/online.controller.js) explicitly returned `403 FORBIDDEN` (`"Not a retailer"` / `"Not a retailer account"`) whenever `!req.user.retailer_id`.
3. **Database Schema:**
   - Core ordering tables (`carts`, `sales`, `stock_reservations`, `payments`, `order_requests`, `reviews`) required `retailer_id NOT NULL`, and several SQL joins assumed inner `JOIN retailers`.

---

## 2. FRONTEND & BACKEND CHECKS CHANGED

### Frontend Changes
- **[guestCart.js](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/guestCart.js):** Added guest cart persistence (`wube_guest_cart_v1`), open-redirect-safe path sanitization (`sanitizePostLoginRedirect`), and post-login backend cart synchronization (`syncGuestCartToServer`).
- **[ProductCard.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/product/ProductCard.jsx) & [ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ProductsPage.jsx):**
  - Removed the `user?.role !== 'retailer'` redirect so all 5 authenticated roles can use both **Add to Cart** and **Buy Now**.
  - Added guest cart persistence and automatic `/login?redirect=%2Fcheckout` redirect when guests click **Buy Now** or **Checkout**.
  - Exposed `"View Cart ->"` and `"Checkout"` actions for all authenticated roles.
- **[Header.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/layout/Header.jsx#L26-L35) & [App.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/App.jsx#L82-L105):** Allowed `['admin', 'manager', 'staff', 'retailer', 'driver']` on `/cart`, `/checkout`, `/orders`, and header navigation links.
- **[PrivateRoute.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/PrivateRoute.jsx#L22-L28) & [Login.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Login.jsx#L40-L60):** Preserved requested destination on redirect to `/login?redirect=...`, synced saved guest cart items into `/api/online/cart` right after login, enforced `must_change_password` priority, and returned the user directly to `/checkout` (or intended page).
- **[api.service.js](file:///c:/Users/HP/Downloads/wube/frontend/src/services/api.service.js#L202), [CartPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/CartPage.jsx#L26), [CheckoutPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/CheckoutPage.jsx#L80), & [OrdersPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/OrdersPage.jsx#L85):** Switched checkout rate lookups to `/api/online/delivery-rates` so Drivers and all other roles calculate delivery fees cleanly without accessing `/api/catalogue/delivery-rates`.

### Backend Changes
- **[online.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/online.routes.js):**
  - Added `GET /api/online/delivery-rates` and updated `/cart`, customer `/orders` endpoints, and `POST /reviews` to `authorize('admin', 'manager', 'staff', 'retailer', 'driver')`.
  - Preserved all admin/manager-only, staff, driver, and catalogue RBAC boundaries (`GET /api/online/catalog` & `/api/catalogue/delivery-rates` remain closed to drivers per security tests).
- **[online.controller.js](file:///c:/Users/HP/Downloads/wube/backend/controllers/online.controller.js):** Removed all `if (!req.user.retailer_id)` `403` blocks and passed verified JWT identity `{ user_id, retailer_id, role, full_name }` from `req.user` (never trusting body user/retailer/price/status fields).
- **[online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js) & [chapa.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js):**
  - Added `normalizeCustomerRef`, `resolveBuyerAccount`, `isOrderOwnedByCustomer`, and `buildOrderOwnerWhere` enforcing active account status (`users.is_active` and `retailers.is_active` when present) and strict per-order ownership (`sales.customer_user_id === user.user_id` OR `sales.retailer_id === user.retailer_id`).
  - Converted inner `JOIN retailers` queries to `LEFT JOIN retailers` (+ `LEFT JOIN users cu`) across dispatch/deliveries (`online.service.js`), Chapa payment init (`chapa.service.js`), order requests, product reviews, [payment.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/payment.service.js#L6-L15), [report.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/report.service.js#L1145-L1158), and [sale.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/sale.service.js#L306-L345).
  - Preserved all FEFO stock reservation locks, active product & category unit/size checks (Soft Drinks = `Crate`, Water/Juice = `Dozen`), server-calculated totals/delivery fees, and Chapa test-mode/santim verification.

---

## 3. USER-TO-ORDER RELATIONSHIP & MIGRATION

- **No Fake Retailer Accounts:** Admin, Manager, Staff, and Driver accounts are **not** inserted into `retailers`. Their carts, orders, stock reservations, Chapa payments, requests, and reviews link directly via `user_id` / `customer_user_id` (`retailer_id = NULL`), while existing Retailer accounts continue linking via their genuine `retailer_id` plus `customer_user_id`.
- **Required Forward-Only Migration:** [backend/db/migrations/043_all_authenticated_user_ordering.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/043_all_authenticated_user_ordering.sql) makes `retailer_id` nullable across `carts`, `sales`, `stock_reservations`, `payments`, `order_requests`, and `reviews` with owner CHECK constraints, adds `carts.user_id` and `sales.customer_user_id` (backfilling existing online orders), adds `payments.user_id` and `reviews.user_id`, and updates `public.v_sale_balance` to `LEFT JOIN retailers`.
- **Migration Application Status:** Prepared and held forward-only; **not applied** to `wube_db` or `wube_db_test`.
