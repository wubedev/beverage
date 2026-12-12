# Wube Beverage — Sequence Diagram Specification (Section 3.4.3)

**Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*  
**Chapter / Section:** CHAPTER THREE — Section 3.4.3: Sequence Diagram  
**Prepared For:** Alem (Sequence Diagram Author)  
**Inspection Mode:** Strict Read-Only Codebase & `wube_db_test` Schema Audit (zero code, configuration, or database modifications)

---

## 1. Purpose & Diagram Portfolio Strategy

A university Chapter 3 Sequence Diagram section should clearly illustrate **how the actual implemented frontend, backend middleware/controllers/services, PostgreSQL database, and external gateways interact over time** for the platform's core operations—without creating an unmanageable number of diagrams or inventing non-existent layers.

### Structural Facts Verified in Codebase
- **Frontend API Layer:** There is **no** `frontend/src/api/*.js` folder. All HTTP requests go through `frontend/src/services/auth.service.js` and `frontend/src/services/api.service.js` (plus two direct `fetch()` calls in `SalesPage.jsx:28` and `PurchaseSaleForm.jsx:61,216`).
- **Backend Routing:** `backend/server.js:82` mounts `backend/routes/index.js` under `/api`. Delivery dispatch, driver provisioning, and online order corrections live in `online.routes.js`, `online.controller.js`, and `online.service.js` (there are no separate `delivery.*` or `driver.*` backend files).
- **Middleware Gatekeeper:** Every protected endpoint executes `authenticate` (`auth.middleware.js:13-99`) + `authorize(...roles)`. On every request, `authenticate` reloads `users` (`is_active`, `must_change_password`, `token_version`, `password_changed_at`) and rejects stale sessions (`401`) or unrotated temporary passwords (`403 PASSWORD_CHANGE_REQUIRED`).

### Recommended Chapter 3 Sequence Diagram Set (**5 Focused Diagrams**)
1. **SD-1: User Authentication & Forced Password Rotation**
2. **SD-2: POS Multi-Item Checkout, Credit Authorization & FEFO Stock Deduction** *(with Post-Sale Credit Payment note)*
3. **SD-3: Purchase Intake, Product Variant Resolution & Stock Batch Creation** *(with Staff Redaction guard)*
4. **SD-4: Online Order Checkout & Chapa Payment Verification / Fulfillment**
5. **SD-5: Company Driver Assignment & Delivery Status Progression**

*(Consistency Note: Actor names match `WUBE_USE_CASE_DIAGRAM_SPECIFICATION.md` and `WUBE_ACTIVITY_DIAGRAM_SPECIFICATION.md`: `Admin / Owner`, `Manager`, `Staff`, `Retailer`, `Driver`, and `Chapa Payment Gateway`.)*

---

## 2. SD-1: User Authentication & Forced Password Rotation

1. **Diagram Title & Purpose:** *SD-1: Login Authentication & Forced First-Login Password Change* — Documents JWT authentication, login rate-limiting, role-based routing, and revocation/rotation of temporary passwords created by Admin.
2. **Primary Actor:** `User` (`Admin / Owner`, `Manager`, `Staff`, `Retailer`, or `Driver`).
3. **Participating Frontend Components:** `Login.jsx`, `ChangePasswordPage.jsx`, `AuthContext.jsx`, `auth.service.js`, `PrivateRoute.jsx`, `roleUtils.js`.
4. **Backend API Endpoints:**
   - `POST /api/auth/login` (public, `loginLimiter`: max 5 failed attempts per 15 min)
   - `POST /api/auth/change-password` (`authenticate` + `changePasswordLimiter`: max 10 requests per 15 min)
5. **Controllers & Services:** `auth.routes.js`, `auth.controller.js` (`login`, `changePassword`), `auth.service.js` (`login`, `changePassword`, `issueAuthToken`), `auth.middleware.js` (`authenticate`).
6. **Database Entities / Tables:** `users`, `audit_log`.
7. **Ordered Message Sequence:**
   1. `User -> Login.jsx`: Enter email/username and password; click `Sign In`.
   2. `Login.jsx -> auth.service.js`: `loginApi(email, password)`.
   3. `auth.service.js -> auth.routes.js`: `POST /api/auth/login`.
   4. `auth.routes.js`: `loginLimiter` checks failed attempt quota.
   5. `auth.controller.js`: `loginSchema.strict().parse(req.body)`.
   6. `auth.controller.js -> auth.service.js`: `login(email, password)`.
   7. `auth.service.js -> DB (users)`: `SELECT ... WHERE LOWER(email)=$1 OR LOWER(username)=$1`.
   8. `auth.service.js`: `bcrypt.compare(password, user.password)` and verify `user.is_active === true`.
   9. `auth.service.js`: `issueAuthToken(user)` creates HS256 JWT (`8h`, includes `userId`, `role`, `tv: token_version`).
   10. `auth.service.js -> DB (audit_log)`: `INSERT INTO audit_log ('LOGIN', 'users', ...)`.
   11. `auth.controller.js -> Login.jsx`: `200 OK { token, user }`.
   12. `Login.jsx -> AuthContext.jsx`: `login(token, user)` persists `wube_token` & `wube_user` in `localStorage`.
   13. **`[alt must_change_password === true]`:**
       - `Login.jsx`: Redirects to `/change-password` (`ChangePasswordPage.jsx`); `PrivateRoute.jsx` blocks other protected pages. Any non-auth API call returns `403 PASSWORD_CHANGE_REQUIRED`.
       - `User -> ChangePasswordPage.jsx`: Enter current/temp password, new password (`>= 8` chars), confirm; submit.
       - `ChangePasswordPage.jsx -> auth.service.js`: `changePasswordApi(payload)` -> `POST /api/auth/change-password`.
       - `auth.middleware.js`: `authenticate` validates JWT & loads user (`must_change_password = true` allowed for `/change-password`).
       - `auth.controller.js -> auth.service.js`: `changePassword(userId, current_password, new_password)`.
       - `auth.service.js`: Verifies `new_password !== current_password`, compares bcrypt hash, hashes new password (cost `12`).
       - `auth.service.js -> DB (users)`: `UPDATE users SET password=$2, must_change_password=false, password_changed_at=NOW(), token_version=token_version+1`.
       - `auth.service.js -> DB (audit_log)`: `INSERT INTO audit_log ('PASSWORD_CHANGED', ...)`.
       - `auth.controller.js -> ChangePasswordPage.jsx`: `200 OK { token, user }`.
       - `ChangePasswordPage.jsx -> AuthContext.jsx`: `login(newToken, updatedUser)` and redirects via `getDashboardPath(role)`.
   14. **`[else must_change_password === false]`:** `Login.jsx` navigates directly via `getDashboardPath(role)` (`/admin`, `/admin/pos`, `/products`, or `/driver/dashboard`).
8. **Key Validations / Decision Points:** Rate-limit check (`429`), Zod non-empty email/password (`400`), bcrypt match & active flag (`401`), `must_change_password` branch, new password length `>= 8` and different from current (`400`).
9. **Successful Response:** `200 OK` with signed JWT + sanitized user object (never includes password hash).
10. **Failure / Exception Responses:** `400 BAD_INPUT` / `INVALID_VALUE`, `401 UNAUTHENTICATED` (invalid credentials, inactive account, or revoked token), `403 PASSWORD_CHANGE_REQUIRED`, `429 RATE_LIMITED`.

---

## 3. SD-2: POS Multi-Item Checkout, Credit Authorization & FEFO Deduction

*(Must stay 100% consistent with `WUBE_ACTIVITY_DIAGRAM_SPECIFICATION.md` Section 3.4.4.)*

1. **Diagram Title & Purpose:** *SD-2: POS Sales Checkout, Payment Ledger Recording & Atomic FEFO Stock Deduction* — Shows live catalog retrieval, cart & credit validation, price-drift protection, Qebele delivery fee lookup, dual payment ledger insertion, and database FEFO batch deduction.
2. **Primary Actor:** `POS Operator` (`Admin / Owner`, `Manager`, or `Staff`).
3. **Participating Frontend Components:** `POSPage.jsx`, `api.service.js`.
4. **Backend API Endpoints:**
   - Setup calls on mount: `GET /api/sales/pos-catalog`, `GET /api/retailers?is_active=true`, `GET /api/delivery-rates?activeOnly=true`
   - Optional customer actions: `GET /api/retailers/walk-in`, `POST /api/retailers`
   - Primary checkout: `POST /api/sales/checkout`
   - Receipt load: `GET /api/sales/:id`
   - *(Optional `ref`/addendum: Post-sale installment settlement `POST /api/sales/:id/payments` from `SalesPage.jsx` -> `recordSalePayment`)*
5. **Controllers & Services:** `sale.routes.js` (`authorize('admin', 'manager', 'staff')`), `sale.controller.js` (`checkout`, `getSale`), `sale.service.js` (`checkout`, `resolveOrCreateCreditRetailer`, `recordCreditAuthAudit`, `getSale`), `stockAvailability.service.js` (`lockAndCheckAvailability`, `expireStaleReservations`).
6. **Database Entities / Tables & Functions:** `v_pos_catalog`, `retailers`, `products`, `stock_reservations`, `stock_batches`, `delivery_rates`, `sales`, `sale_items`, `payments`, `sale_payments`, `v_sale_balance`, `quick_sales`, `complete_sale(integer)` -> `fn_allocate_fefo()`, `sale_allocations`, `stock_movements`, `audit_log`.
7. **Ordered Message Sequence:**
   1. `POS Operator -> POSPage.jsx`: Open `/admin/pos`.
   2. `POSPage.jsx -> Backend`: Parallel `getPosCatalog()`, `listRetailers('is_active=true')`, `listDeliveryRates('activeOnly=true')` -> queries `v_pos_catalog`, returns `200 OK`.
   3. `POS Operator -> POSPage.jsx`: Add items (UI checks `qty <= available`), choose Walk-in / Registered Retailer / `+ Add New`, select `pickup` or `owner_delivery` + Qebele zone, enter `paymentAmount`, `paymentMethod` (`cash`/`bank`/`mobile`), optional `authorizeCredit` (`Admin` only), click `Complete Sale & Deduct Stock`.
   4. `POSPage.jsx`: Client validation (customer chosen, non-empty cart, zone if delivery, `paidNum <= grandTotal`, credit rules).
   5. `POSPage.jsx -> api.service.js -> sale.routes.js`: `POST /api/sales/checkout` (includes `shown_total`).
   6. `sale.routes.js`: `authenticate` + `authorize('admin','manager','staff')`.
   7. `sale.controller.js`: `checkoutSchema.strict().parse(req.body)` -> `sale.service.checkout(body, req.user)`.
   8. `sale.service.js -> DB`: `BEGIN` transaction.
   9. `sale.service.js -> DB (retailers)`: `SELECT ... WHERE retailer_id = $1` (verify exists & `is_active`).
   10. `sale.service.js -> stockAvailability.service.js`: `lockAndCheckAvailability(client, items)`:
       - Locks `products FOR UPDATE OF p`, verifies active & positive `unit_price`.
       - Calls `expireStaleReservations(client, productIds)`.
       - Sums non-expired unit-matched `stock_batches` minus active `stock_reservations`; rejects `422 INSUFFICIENT_STOCK` if short.
   11. `sale.service.js -> DB (sales, sale_items)`: `INSERT INTO sales` (pending); loops items using DB `prod.unit_price` to `INSERT INTO sale_items`.
   12. **`[opt delivery_type === 'owner_delivery']`:** Queries active `delivery_rates` per category & zone; adds `fee_per_order + (fee_per_unit * catQty)`.
   13. `sale.service.js -> DB (sales)`: `UPDATE sales SET subtotal, delivery_fee, delivery_rate_applied, total`.
   14. `sale.service.js`: Compares DB `total` vs `shown_total` (`[alt mismatch -> ROLLBACK & 409 PRICE_CHANGED]`).
   15. `sale.service.js`: Validates `0 <= payAmount <= total`.
   16. **`[opt credit = total - payAmount > 0]`:**
       - **`[alt authorize_credit === true]`:** Verifies `isOwnerOrAdmin(userRole)` (`[403 FORBIDDEN]` otherwise); if Walk-in, calls `resolveOrCreateCreditRetailer` (`INSERT/SELECT retailers` with phone & name) and updates `sales.retailer_id`; flags `creditAuthorizedThisSale = true`.
       - **`[else authorize_credit === false]`:** Rejects Walk-in or `!is_approved` (`422`); locks `retailers FOR UPDATE`; checks `(v_sale_balance + active quick_sales) + credit <= credit_limit` (`422` if exceeded).
   17. **`[opt payAmount > 0]`:** Dual ledger write: `INSERT INTO payments` AND `INSERT INTO sale_payments`.
   18. `sale.service.js -> DB (sales)`: `UPDATE sales SET amount_paid, payment_status` (`unpaid`/`partial`/`paid`).
   19. `sale.service.js -> DB`: `SELECT complete_sale(sale_id)` -> locks `sales`, loops `sale_items` calling `fn_allocate_fefo()` (locks oldest non-expired matching `stock_batches FOR UPDATE`, deducts `quantity_on_hand`, inserts `sale_allocations` & negative `'sale'` `stock_movements`), updates `sales.status = 'completed'`, inserts `'COMPLETE_SALE'` into `audit_log`.
   20. **`[opt creditAuthorizedThisSale]`:** `recordCreditAuthAudit()` inserts `'AUTHORIZE_SALE_CREDIT'` into `audit_log`.
   21. `sale.service.js -> DB`: `COMMIT`.
   22. `sale.service.js -> getSale(sale_id) -> sale.controller.js -> POSPage.jsx`: Returns `201 Created` with full sale data.
   23. `POSPage.jsx`: Clears cart/form, fetches `GET /api/sales/:id` to show Receipt Modal, calls `loadData()` to refresh stock & credit balances.
8. **Important Validations / Decision Points:** Role check (`authorize`), retailer active check, deterministic `FOR UPDATE OF p` stock lock, `owner_delivery` rate presence, `shown_total` parity, upfront vs credit authorization & limit check, FEFO non-expired batch availability.
9. **Successful Response:** `201 Created { success: true, data: sale }` (receipt rendered in `POSPage.jsx`).
10. **Failure / Exception Responses:** `ROLLBACK` + `400 BAD_INPUT` (overpayment / missing Walk-in phone), `403 FORBIDDEN` (inactive retailer / non-admin credit override), `404 NOT_FOUND`, `409 PRICE_CHANGED`, `422 INSUFFICIENT_STOCK` / `DELIVERY_RATE_NOT_CONFIGURED` / `BUSINESS_RULE` (credit rules).

---

## 4. SD-3: Purchase Intake, Product Variant Resolution & Stock Batch Creation

1. **Diagram Title & Purpose:** *SD-3: Supplier Purchase Entry, Stock Batch Creation & Supplier Payment Recording* — Models incoming stock replenishment, inline variant activation/creation for sized beverages, FEFO batch intake, dual supplier payment ledgers, and role-based financial enforcement for `Staff`.
2. **Primary Actor:** `Operations User` (`Admin / Owner`, `Manager`, or `Staff`).
3. **Participating Frontend Components:** `PurchasesPage.jsx`, `DynamicPurchaseForm.jsx`, `api.service.js`.
4. **Backend API Endpoints:**
   - Setup calls: `GET /api/suppliers`, `GET /api/products`, `GET /api/catalogue/categories`, `GET /api/catalogue/brands`
   - Create purchase: `POST /api/purchases`
5. **Controllers & Services:** `purchase.routes.js` (`authorize('admin', 'manager', 'staff')`), `purchase.controller.js` (`createPurchase`, `stripPurchaseFinancials`), `purchase.service.js` (`createPurchase`, `resolvePurchaseProduct`, `getPurchase`).
6. **Database Entities / Tables:** `suppliers`, `categories`, `brands`, `products`, `purchases`, `purchase_items`, `stock_batches`, `stock_movements`, `purchase_payments`, `supplier_payments`, `audit_log`.
7. **Ordered Message Sequence:**
   1. `Operations User -> PurchasesPage.jsx / DynamicPurchaseForm.jsx`: Select or create Supplier (note: Supplier create & payment inputs are hidden for `Staff`), choose Category/Brand/Product/Size, enter Quantity, Unit Cost (`> 0`), Expiry Date, and Payment (`amount_paid`, `payment_method`, `payment_reference`), confirm in Portal Modal.
   2. `DynamicPurchaseForm.jsx -> api.service.js -> purchase.routes.js`: `POST /api/purchases`.
   3. `purchase.routes.js`: `authenticate` + `authorize('admin', 'manager', 'staff')`.
   4. `purchase.controller.js`: `createSchema.strict().parse(req.body)`.
   5. **`[alt role === 'staff' && amount_paid > 0]`:** Returns `403 FORBIDDEN` immediately (`Staff users cannot record or make supplier payments`).
   6. `purchase.controller.js -> purchase.service.js`: `createPurchase(body, req.user.user_id)`.
   7. `purchase.service.js -> DB`: `BEGIN` transaction.
   8. `purchase.service.js -> DB (suppliers)`: Verify supplier exists (`404`) and `is_active === true` (`400 INACTIVE_SUPPLIER`).
   9. `purchase.service.js`: Compute `totalCost`; verify `0 <= amount_paid <= totalCost` (`400`/`422`); set `payment_status`.
   10. `purchase.service.js -> DB (purchases)`: `INSERT INTO purchases`.
   11. **`[loop for each purchase item]`:**
       - Calls `resolvePurchaseProduct(client, item, userId)`: validates active `product_id`, OR looks up/reactivates/inserts matching sized `products` row (`categories`, `brands`).
       - Validates `purchase_unit === category_unit` (`422 UNIT_MISMATCH`).
       - `INSERT INTO purchase_items`.
       - `INSERT INTO stock_batches` (`quantity_received = qty, quantity_on_hand = qty, unit_cost, expiry_date, stock_unit`).
       - `INSERT INTO stock_movements` (`movement_type = 'purchase'`, `+qty`).
   12. `purchase.service.js -> DB (audit_log)`: `INSERT INTO audit_log ('CREATE_PURCHASE', ...)`.
   13. **`[opt amount_paid > 0]`:** Inserts into BOTH `purchase_payments` AND legacy `supplier_payments`.
   14. `purchase.service.js -> DB`: `COMMIT` and loads `getPurchase(purchase_id)`.
   15. `purchase.controller.js`: **`[opt role === 'staff']`** calls `stripPurchaseFinancials(data)` (redacts `total_cost`, `amount_paid`, `balance`, `payment_status`, `payments`, and item `unit_cost` / totals).
   16. `purchase.controller.js -> DynamicPurchaseForm.jsx`: Returns `201 Created`; `PurchasesPage.jsx` reloads history table and closes modal.
8. **Important Validations / Decision Points:** Staff `amount_paid > 0` block (`403`), active supplier check, product active / sized-category variant check, `purchase_unit == category_unit`, overpayment block (`422`), role-based response cost redaction.
9. **Successful Response:** `201 Created` (full purchase for Admin/Manager; cost-redacted purchase for Staff).
10. **Failure / Exception Responses:** `400 BAD_INPUT` / `INACTIVE_SUPPLIER` / `INVALID_PRODUCT`, `403 FORBIDDEN` (Staff payment attempt), `404 NOT_FOUND`, `422 UNIT_MISMATCH` / `BUSINESS_RULE`.

---

## 5. SD-4: Online Order Placement & Chapa Hosted Payment Verification

1. **Diagram Title & Purpose:** *SD-4: Retailer Online Order Placement, Stock Reservation & Chapa Payment Verification* — Captures temporary 30-minute stock reservation at online checkout, non-locking external Chapa API initialization, webhook/return verification, atomic conversion to `complete_sale()` FEFO deduction, and initial `deliveries` creation.
2. **Primary Actors:** `Retailer` (primary), `Chapa Payment Gateway` (external system).
3. **Participating Frontend Components:** `CheckoutPage.jsx`, `OrdersPage.jsx`, `api.service.js`.
4. **Backend API Endpoints:**
   - `POST /api/online/orders` (`authorize('retailer')`)
   - `POST /api/chapa/initialize` (`authenticate`, `chapaUserLimiter`)
   - `GET /api/chapa/verify/:txRef` (`authenticate`) and/or `POST /api/chapa/webhook` (`chapaWebhookLimiter`, signature/Basic Auth verified)
5. **Controllers & Services:** `online.routes.js`, `online.controller.js` (`placeOrder`), `online.service.js` (`placeOnlineOrder`), `chapa.routes.js`, `chapa.controller.js` (`initialize`, `verify`, `webhook`), `chapa.service.js` (`initializePayment`, `verifyPayment`, `verifyWebhookAuthentication`), `stockAvailability.service.js`.
6. **Database Entities / Tables & Functions:** `retailers`, `products`, `delivery_rates`, `sales`, `sale_items`, `stock_reservations`, `cart_items`, `order_customer_updates`, `chapa_transactions`, `complete_sale(integer)`, `payments`, `sale_payments`, `deliveries`, `audit_log`.
7. **Ordered Message Sequence:**
   1. **Phase A — Place Online Order (`POST /api/online/orders`):**
      - `Retailer -> CheckoutPage.jsx`: Confirms contact phone (`^0[79]\d{8}$`), transport (`own_transport` pickup OR `company_vehicle` + Qebele zone/address/GPS), clicks `Pay ETB X with Chapa`.
      - `CheckoutPage.jsx -> api.service.js -> online.routes.js`: `POST /api/online/orders` (with `shown_total`, `client_order_key`).
      - `online.service.js -> DB`: `BEGIN`; checks active retailer, duplicate `client_order_key`, `lockAndCheckAvailability`, validates beverage size rules, calculates `delivery_rates`, checks `shown_total` (`409 PRICE_CHANGED`), inserts pending unpaid `sales` (`is_online=true`) + `sale_items`, inserts 30-min `stock_reservations` (`status='active'`), clears checked-out `cart_items`, inserts `audit_log` & `order_customer_updates` (`order_received`), `COMMIT` -> returns `201 Created { sale }`.
   2. **Phase B — Initialize Chapa Payment (`POST /api/chapa/initialize`):**
      - `CheckoutPage.jsx -> api.service.js -> chapa.routes.js`: `POST /api/chapa/initialize { sale_id, ... }`.
      - `chapa.service.js -> DB`: `BEGIN`; locks `sales FOR UPDATE`, verifies ownership (`403`) & unpaid status (`422`), ensures valid `stock_reservations`, inserts `chapa_transactions` (`tx_ref`, `pending`), **`COMMIT`s before external HTTP call**.
      - `chapa.service.js -> Chapa Payment Gateway`: `POST /transaction/initialize` (or v2 hosted).
      - `Chapa Payment Gateway -> chapa.service.js`: Returns `checkout_url`; saved to `chapa_transactions` -> returns `200 OK { checkout_url }` to `CheckoutPage.jsx`.
      - `CheckoutPage.jsx`: Redirects browser (`window.location.href = checkout_url`) to `Chapa Payment Gateway`; Retailer completes test payment and Chapa redirects back to `/orders?payment=return&ref=<tx_ref>` (and/or posts server webhook `POST /api/chapa/webhook`).
   3. **Phase C — Verify Payment & Fulfill Order (`GET /api/chapa/verify/:txRef` or `POST /api/chapa/webhook`):**
      - `OrdersPage.jsx` calls `GET /api/chapa/verify/:txRef` (and/or Chapa posts HMAC-signed `POST /api/chapa/webhook`).
      - `chapa.service.js -> Chapa Payment Gateway`: Calls Chapa verify endpoint **outside DB locks**; validates status (`SUCCESS`), `currency === 'ETB'`, `tx_ref`, and `amount` parity.
      - `chapa.service.js -> DB`: `BEGIN`; locks `chapa_transactions` & `sales FOR UPDATE`; guards idempotency (`fulfillment_completed_at` / already completed); re-verifies stock (`lockAndCheckAvailability(..., { excludeSaleId })`).
      - Marks `stock_reservations.status = 'used'`; calls `SELECT complete_sale(sale_id)` (FEFO deduction & `sales.status='completed'`); idempotently inserts `payments` + `sale_payments` (`method='chapa'`); updates `sales` (`amount_paid=total, payment_status='paid'`); inserts `deliveries (sale_id, status='pending') ON CONFLICT DO NOTHING`; marks `chapa_transactions.status='success'` & `fulfillment_completed_at=NOW()`; `COMMIT` -> `200 OK`.
      - `OrdersPage.jsx`: Renders green verified banner and updated 5-step order progress tracker.
8. **Important Validations / Decision Points:** Idempotency (`client_order_key`, `fulfillment_completed_at`), 30-min stock reservation vs expiry, `PRICE_CHANGED` (`409`), Chapa currency/amount/reference verification, late/out-of-stock reconciliation flagging (`CHAPA_LATE_PAYMENT_OUT_OF_STOCK`).
9. **Successful Response:** `201` on order placement, `200 { checkout_url }` on Chapa init, `200 { status: 'success', sale_id }` on verification.
10. **Failure / Exception Responses:** `400 BAD_INPUT`, `403 FORBIDDEN`, `409 PRICE_CHANGED` / `RESERVATION_EXPIRED`, `422 INSUFFICIENT_STOCK` / `AMOUNT_MISMATCH`, `502`/`504` gateway error (CheckoutPage shows `Retry Chapa Redirect` + `View Order in My Orders`).

---

## 6. SD-5: Official Company Driver Assignment & Delivery Status Progression

1. **Diagram Title & Purpose:** *SD-5: Admin Driver Assignment & Driver Delivery Fulfillment* — Documents official company driver enforcement (`Seid` / `Biniyam`), unpaid dispatch blocking, role-restricted state transitions, driver financial-field redaction, and final customer confirmation.
2. **Primary Actors:** `Admin / Owner`, `Driver`, and `Retailer` (receipt confirmation).
3. **Participating Frontend Components:** `DeliveriesPage.jsx`, `OrderDriverAssignment.jsx`, `DriverDashboardPage.jsx`, `OrdersPage.jsx`, `api.service.js`.
4. **Backend API Endpoints:**
   - Assign driver: `PATCH /api/online/deliveries/:id/assign` (`authorize('admin')`)
   - Driver queue load: `GET /api/online/deliveries?fulfillment_type=owner_delivery` (`authorize('admin','manager','staff','driver')`)
   - Status transition: `PATCH /api/online/deliveries/:id/status` (`authorize('admin','manager','staff','driver')`)
   - Customer receipt confirmation: `POST /api/online/orders/:id/confirm-delivery` (`authorize('retailer')`)
5. **Controllers & Services:** `online.routes.js`, `online.controller.js` (`assignDriver`, `listDeliveries`, `updateDeliveryStatus`, `confirmDelivery`), `online.service.js` (`assignDriver`, `getDeliveries`, `scrubDeliveryRecordForDriver`, `transitionDeliveryStatus`, `confirmOrderDelivery`, `recordCustomerUpdate`).
6. **Database Entities / Tables:** `sales`, `deliveries`, `company_drivers`, `users`, `order_customer_updates`, `audit_log`.
7. **Ordered Message Sequence:**
   1. `Admin / Owner -> DeliveriesPage.jsx / OrderDriverAssignment.jsx`: Selects official driver (`Seid` or `Biniyam`) on an eligible Company Car order -> `PATCH /api/online/deliveries/:saleId/assign { company_driver_id, by_sale: true }`.
   2. `online.service.js -> DB`: `BEGIN`; locks `sales`; enforces `!voided/cancelled`, `owner_delivery`, `!own_transport`, `payment_status === 'paid' && status === 'completed'` (`409 UNPAID_ORDER_DISPATCH_BLOCKED`), `!delivered` (`409`); ensures `deliveries` row exists; validates official active row in `company_drivers` (`seid_driver` / `biniyam_driver`, `422 DRIVER_NOT_AUTHORIZED`); rejects duplicate assignment (`409`); updates `deliveries` (`driver_id, status='assigned', driver_assigned_at, assignment_history`), inserts `audit_log` & `order_customer_updates`, `COMMIT` -> `200 OK`.
   3. `Driver -> DriverDashboardPage.jsx`: Opens `/driver/dashboard` -> `GET /api/online/deliveries?fulfillment_type=owner_delivery&page_size=50`.
   4. `online.service.js`: Filters `d.driver_id = actorUser.user_id` AND runs `scrubDeliveryRecordForDriver()` (strips `subtotal`, `delivery_fee`, `total`, `payment_status`, `amount_paid`, etc.) -> returns `200 OK` driver queue.
   5. `Driver -> DriverDashboardPage.jsx`: Clicks stage progression (`Start Preparing` -> `Ready for Dispatch` -> `Start Delivery` -> `Mark Delivered`) -> `PATCH /api/online/deliveries/:saleId/status`.
   6. `online.service.js -> DB`: Validates driver ownership (`403`), permitted driver target statuses (blocks `cancelled` `422`), and `ALLOWED_TRANSITIONS` (`422 INVALID_TRANSITION`); updates `deliveries` (`status`, `delivered_at`), `audit_log`, and `order_customer_updates`, `COMMIT` -> `200 OK`.
   7. **`[opt Customer Confirmation]`:** `Retailer -> OrdersPage.jsx` clicks `"I received my order, thank you!"` -> `POST /api/online/orders/:id/confirm-delivery` -> stamps `deliveries.customer_confirmed_at` & ensures `status='delivered'`, logs `CUSTOMER_DELIVERY_CONFIRMED` & timeline update -> `200 OK`.
8. **Important Validations / Decision Points:** Admin-only assignment, unpaid dispatch block (`409`), official driver whitelist (`422`), duplicate assignment (`409`), driver isolation & financial scrubbing (`online.service.js:1027-1055`), `ALLOWED_TRANSITIONS` state machine (`422`).
9. **Successful Response:** `200 OK` with updated delivery state (financial fields redacted for `driver`).
10. **Failure / Exception Responses:** `403 FORBIDDEN`, `404 NOT_FOUND`, `409 UNPAID_ORDER_DISPATCH_BLOCKED` / `DUPLICATE_ASSIGNMENT` / `ORDER_DELIVERED`, `422 DRIVER_NOT_AUTHORIZED` / `INVALID_TRANSITION` / `BUSINESS_RULE`.
