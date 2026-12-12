# WUBE BEVERAGE — ALL-USER ORDERING AUTHORIZATION AUDIT

**Date:** `2026-12-09`  
**Audit Scope:** Full online shopping, cart, checkout, order placement, Chapa payment, order ownership, and PostgreSQL schema constraints across all 5 authenticated roles (`admin`, `manager`, `staff`, `retailer`, `driver`).  
**Database Safety:** Metadata inspected via `BEGIN READ ONLY` on `wube_db_test` (`current_database() = wube_db_test`, `current_user = wube_user`). Zero rows or schema objects altered in `wube_db` or `wube_db_test`.

---

## 1. EXACT ROOT CAUSES BLOCKING NON-RETAILER AUTHENTICATED USERS

### A. Frontend Restrictions
1. **[ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ProductsPage.jsx#L156-L159):** `handleQuickOrder` hardcoded `if (user?.role !== 'retailer') { navigate('/admin/sales'); return; }`, blocking `admin`, `manager`, `staff`, and `driver` accounts from adding items to the online cart.
2. **[ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ProductsPage.jsx#L292):** The `"View Cart ->"` button only rendered when `user?.role === 'retailer'`.
3. **[ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ProductsPage.jsx#L380-L409) & [Login.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Login.jsx#L36-L43):** Guest visitors clicking order were offered only `/login` without saving their cart items or returning them to `/checkout` after authentication.
4. **[Header.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/layout/Header.jsx#L28-L37):** `Cart` and `Orders` links rendered only when `user.role === 'retailer'`.
5. **[App.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/App.jsx#L82-L105):** `/cart`, `/checkout`, and `/orders` routes wrapped inside `<PrivateRoute roles={['retailer']}>`, bouncing other authenticated roles to `/unauthorized`.

### B. Backend Route & Controller Restrictions
1. **[online.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/online.routes.js#L21-L59):**
   - Cart endpoints (`GET /cart`, `POST /cart`, `PUT /cart/:productId`, `DELETE /cart`) hardcoded `authorize('retailer')`.
   - Customer order endpoints (`GET /orders`, `GET /orders/:id`, `POST /orders`, `POST /orders/:id/cancel`, `POST /orders/:id/confirm-delivery`, `POST /orders/:id/requests`, `PUT /orders/:id/correct`, `POST /reviews`) hardcoded `authorize('retailer')`.
2. **[online.controller.js](file:///c:/Users/HP/Downloads/wube/backend/controllers/online.controller.js#L43-L505):**
   - `getCart`, `addToCart`, `updateCartItem`, `clearCart`, `placeOrder`, `cancelOrder`, `correctOrder`, `confirmDelivery`, and `createOrderRequest` explicitly checked `if (!req.user.retailer_id)` and returned HTTP `403 FORBIDDEN` with `"Not a retailer"` / `"Not a retailer account"`.
3. **[catalogue.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/catalogue.routes.js#L31):**
   - `GET /api/catalogue/delivery-rates` allows `['admin', 'manager', 'staff', 'retailer']` (and existing security test `phase2-login-role-security.test.js:852` enforces `403` for `driver` on catalogue routes). Therefore, checkout needs a dedicated active-rate endpoint `/api/online/delivery-rates` accessible to all 5 roles so Drivers can calculate delivery fees at checkout without weakening catalogue/financial RBAC.

### C. PostgreSQL Schema Constraints (Observed via `BEGIN READ ONLY`)
Every core online-ordering table currently defines **`retailer_id INTEGER NOT NULL REFERENCES retailers(retailer_id)`**:
- `carts.retailer_id` (`NOT NULL`, `carts_retailer_id_fkey`)
- `sales.retailer_id` (`NOT NULL`, `sales_retailer_id_fkey`), alongside `sales.sold_by` (`NOT NULL`, `users(user_id)`)
- `stock_reservations.retailer_id` (`NOT NULL`, `stock_reservations_retailer_id_fkey`)
- `payments.retailer_id` (`NOT NULL`, `payments_retailer_id_fkey`)
- `order_requests.retailer_id` (`NOT NULL`, `order_requests_retailer_id_fkey`)
- `reviews.retailer_id` (`NOT NULL`, `reviews_retailer_id_fkey`)

In addition, multiple backend queries (`chapa.service.js:171`, `online.service.js:942, 1093, 1691, 2378`, `payment.service.js:12`, `report.service.js:1157`, `sale.service.js:314, 339`, and SQL view `v_sale_balance`) use inner `JOIN retailers r ON r.retailer_id = ...`, which would drop or fail on orders where `retailer_id IS NULL`.

---

## 2. RECOMMENDED ARCHITECTURE (NO FAKE RETAILER ROWS)

1. **Preserve Genuine Retailers & Introduce Direct User Ownership (`043_all_authenticated_user_ordering.sql`):**
   - Never fabricate dummy `retailers` rows for `admin`, `manager`, `staff`, or `driver` users.
   - Add nullable `retailer_id` + explicit `user_id` / `customer_user_id` ownership (`CHECK (retailer_id IS NOT NULL OR user_id IS NOT NULL)` / `customer_user_id IS NOT NULL`) across `carts`, `sales`, `stock_reservations`, `payments`, `order_requests`, and `reviews`.
   - Backfill existing `sales.customer_user_id` for online orders from `COALESCE(r.user_id, s.sold_by)` and update `v_sale_balance` + service queries to `LEFT JOIN retailers r`.
2. **Strict Ownership vs Role Boundaries:**
   - All 5 active roles (`admin`, `manager`, `staff`, `retailer`, `driver`) can browse products, manage their own cart, place prepaid Chapa online orders, pay/verify their own orders, cancel their own unpaid orders, confirm delivery/submit requests for their own orders, and review their own delivered products.
   - Cross-user privacy remains strictly enforced: a user can ONLY view/pay/modify/cancel an order if `(sale.customer_user_id === req.user.user_id)` OR `(req.user.retailer_id && sale.retailer_id === req.user.retailer_id)` (with existing `admin`/`manager` operational delivery/review permissions preserved where appropriate, and `staff`/`driver` strictly blocked from reading unrelated users' orders).
   - Suspended/inactive accounts (`users.is_active = false` or suspended `retailers.is_active = false`) remain blocked in `authenticate` / `placeOnlineOrder`.
