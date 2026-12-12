# Wube Beverage — Use Case Diagram Specification (Section 3.4.2)

**Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*  
**Inspection Mode:** Read-Only Static & Database State Audit (no source code, configuration, or database records modified)  
**Target Database Verified:** `wube_db_test` (read-only `SELECT` verification only)

---

## 1. Audit Summary

This specification defines the exact actors, verified use cases, role-permission matrix, UML relationships, and diagram layout rules for **Section 3.4.2 — Use Case Diagram**, derived strictly from implemented and verified backend routes (`backend/routes/*.js`), middleware (`backend/middleware/auth.middleware.js`), controllers (`backend/controllers/*.js`), services (`backend/services/*.js`), and frontend routes/pages (`frontend/src/App.jsx`, `frontend/src/components/layout/AdminLayout.jsx`, `frontend/src/pages/**`).

Key architectural facts confirmed during inspection:

1. **Five Authenticated Internal/Customer Roles Supported:** `admin`, `manager`, `staff`, `retailer`, and `driver` (enforced via `authenticate` + `authorize(...)` in `backend/middleware/auth.middleware.js` and `backend/controllers/auth.controller.js`).
2. **Backend-Enforced Security Model:** Every protected API endpoint reloads the user's `role`, `is_active`, `must_change_password`, `password_changed_at`, and `token_version` from PostgreSQL on every request (`backend/middleware/auth.middleware.js:32-79`). Forced first-login password rotation blocks operational APIs with `403 PASSWORD_CHANGE_REQUIRED` until `POST /api/auth/change-password` succeeds (`backend/middleware/auth.middleware.js:74-79`).
3. **Public & External Interactions:** Unauthenticated visitors can browse public categories, brands, products, and product reviews, or self-register strictly as a `retailer` (`POST /api/auth/register` hardcodes `role: 'retailer'`, `backend/controllers/auth.controller.js:57`). Payment verification integrates with the external **Chapa** payment gateway (`backend/routes/chapa.routes.js`).
4. **Supported Roles vs. Provisioned Accounts (`wube_db_test`):**
   - `admin`: supported and provisioned (`357` total rows, `27` active — includes accumulated automated test fixtures).
   - `manager`: supported and provisioned (`222` total rows, `10` active — includes test fixtures).
   - `staff`: supported and provisioned (`160` total rows, `32` active — includes test fixtures).
   - `retailer`: supported and provisioned (`437` total rows, `61` active — includes test fixtures).
   - `driver`: supported and provisioned (`253` total rows, `23` active — includes test fixtures). In `company_drivers`, official company drivers **Seid** (`company_driver_id = 1`, `Company Car 1`, `has_login = false`) and **Biniyam** (`company_driver_id = 2`, `Company Car 2`, `has_login = true` from prior QA setup) exist in the database.

---

## 2. Verified Actors

### 2.1 `Admin / Owner` (`role: 'admin'`)
- **Role Supported:** Yes (`auth.controller.js:25, 123`).
- **Login & Access:** Yes (`POST /api/auth/login`, `POST /api/login`, `/admin`, `/admin/*`).
- **Permitted Operations:** Full system control, including all Manager/Staff operations plus exclusive owner privileges:
  - User account creation, editing, activation/deactivation, and temporary password resets (`GET/POST /api/auth/users`, `PUT /api/auth/users/:id`).
  - Official company driver login provisioning (`POST /api/online/drivers/:id/provision`) and per-order driver assignment/reassignment (`POST/PATCH /api/online/deliveries/:id/assign`).
  - Product selling price updates (`PUT /api/catalogue/products/:id`, `PUT /api/products/:id`), category/brand mutations (`POST/PUT/DELETE /api/catalogue/categories*`, `/brands*`), and delivery rate configuration (`POST/PUT/DELETE /api/catalogue/delivery-rates*`).
  - Owner cash withdrawals (`GET/POST /api/withdrawals`), expense voiding (`POST /api/expenses/:id/void`), cash flow & balance sheet reports (`GET /api/reports/cash-flow`, `GET /api/reports/balance`, `POST /api/reports/close-month`), and full 20-tool AI BI assistant (including `get_cash_flow`, `get_business_balance`, `get_owner_withdrawals`).
  - Retailer credit authorization & status suspension (`POST /api/retailers/:id/approve`, `PATCH /api/retailers/:id/toggle-status`), one-time credit override on quick-sales (`sale.service.js:550-553`), and online order refund status tracking (`PATCH /api/online/orders/:id/refund-status`).
- **Cannot Perform:** Self-deactivation or changing own role (`auth.service.js:271-276`), placing customer cart orders (`authorize('retailer')` on `/api/online/cart` & `/orders`), or mutating DB via AI assistant (strictly read-only).
- **Status:** **Implemented**.

### 2.2 `Manager` (`role: 'manager'`)
- **Role Supported:** Yes.
- **Login & Access:** Yes (`/admin`, excluding `Users`, `Withdrawals`, `Delivery Rates`).
- **Permitted Operations:**
  - POS & quick-sales checkout, sales voiding (`POST /api/sales/:id/void`), customer payment collection, and sales analytics/balance (`GET /api/sales/balance`).
  - Purchase entry, purchase voiding (`POST /api/purchases/:id/void`), supplier management (`POST/PUT/DELETE /api/suppliers*`), supplier payments, and supplier/purchase debt analytics.
  - Stock monitoring, stock consistency (`GET /api/stock/consistency`), packaging conversions (`PUT /api/stock/packaging-conversions/:id`), and damaged stock approval/rejection (`POST /api/stock/damages/:id/approve|reject`).
  - Retailer profile editing (`PUT /api/retailers/:id`) and retailer debt/analytics (`GET /api/retailers/summary`, `/debt`, `/:id/analytics`).
  - Operating expense creation & payment (`GET/POST /api/expenses`, `POST /api/expenses/:id/pay`).
  - Profitability & operational reports (`overview`, `sales-analytics`, `financial-statement` P&L only, `stock-analytics`, `supplier-analytics`, `dashboard`, `monthly-pnl`, `snapshots` without cash flow columns) and 17-tool AI assistant (excluding owner cash/withdrawal tools).
  - Online order review & delivery coordination: request/approve corrections, final-cancel orders, approve/reject customer correction & cancellation requests, and update order fulfillment statuses.
- **Cannot Perform:** User listing/management (`/api/auth/users*`), owner withdrawals (`/api/withdrawals*`), expense voiding (`/api/expenses/:id/void`), cash-flow/balance reports (`/api/reports/cash-flow`, `/balance`, `/close-month`, `/export/cash-flow`), AI tools `get_cash_flow` / `get_business_balance` / `get_owner_withdrawals`, delivery rate setup, product selling price edits, category/brand mutations, driver provisioning/assignment, refund status updates, or retailer credit approval/suspension.
- **Status:** **Implemented** (with one UI/controller mismatch noted in Section 9 for `ProductForm.jsx`).

### 2.3 `Staff` (`role: 'staff'`)
- **Role Supported:** Yes.
- **Login & Access:** Yes (`/admin/pos`, `/admin/sales`, `/admin/purchases`, `/admin/stock`, `/admin/products`, `/admin/suppliers`, `/admin/retailers`, `/admin/damages`, `/admin/deliveries`, `/admin/assistant`).
- **Permitted Operations:**
  - Process POS checkout & quick-sales at fixed catalogue selling prices (`POST /api/sales/checkout`, `POST /api/sales/quick`), record sale payments, and view sales lists (excluding `/api/sales/balance` and `void`).
  - Record incoming stock purchases without supplier payment settlement (`POST /api/purchases` with `amount_paid = 0`; cost/balance fields redacted from purchase responses in `purchase.controller.js`).
  - View non-financial operational stock quantities, batches, expiry alerts, movements, and submit damaged stock reports (`POST /api/stock/damages`; cost/loss fields redacted in `stock.controller.js`).
  - View product catalogue and selling prices (`GET /api/products`, `GET /api/catalogue/products`, `GET /api/sales/pos-catalog`).
  - View basic supplier & retailer records and create basic retailer profiles (`POST /api/retailers`).
  - Update permitted non-cancellation pickup/warehouse-prep delivery statuses (`PATCH /api/online/deliveries/:id/status`, `POST /api/online/deliveries/:id/delivered`, constrained in `online.service.js:1549-1556`).
  - Query 5 read-only operational AI assistant tools (`get_inventory_summary`, `get_low_stock_products`, `get_expiring_stock`, `get_damage_summary`, `get_online_order_summary`, all cost/revenue-redacted).
- **Cannot Perform:** Change product selling prices, submit custom prices via quick-sale (`sale.service.js`), void sales/purchases/expenses, approve/reject damaged stock, view purchase costs/stock valuations/supplier balances, make supplier payments, create/edit suppliers, approve/suspend/edit retailers, access financial reports/expenses/withdrawals, assign drivers, manage users, or access financial AI tools.
- **Status:** **Implemented**.

### 2.4 `Retailer` (`role: 'retailer'`)
- **Role Supported:** Yes (self-registration supported via `POST /api/auth/register`).
- **Login & Access:** Yes (`/products`, `/cart`, `/checkout`, `/orders`, `/change-password`). Blocked (`403`) across authenticated routes if `retailers.is_active = false` (`auth.middleware.js:82-93`).
- **Permitted Operations:**
  - Browse active online catalog & delivery rates (`GET /api/online/catalog`, `GET /api/catalogue/products`, `GET /api/catalogue/delivery-rates`).
  - Manage shopping cart (`GET/POST/PUT/DELETE /api/online/cart*`).
  - Place online orders choosing `Warehouse Pickup` (`own_transport`, ETB 0) or `Wube Company Car Delivery` (`owner_delivery`, zone-based rate) (`POST /api/online/orders`).
  - Initialize and verify Chapa online payment for own orders (`POST /api/chapa/initialize`, `GET /api/chapa/verify/:txRef`).
  - View own orders (`GET /api/online/orders`, `GET /api/online/orders/:id`), cancel own unpaid pending orders (`POST /api/online/orders/:id/cancel`), submit post-checkout correction/address-correction/cancellation requests (`POST /api/online/orders/:id/requests`), submit requested corrections (`PUT /api/online/orders/:id/correct`), confirm order receipt (`POST /api/online/orders/:id/confirm-delivery`), and submit product reviews (`POST /api/online/reviews`).
- **Cannot Perform:** Access `/admin/*`, POS, stock, purchases, expenses, reports, AI assistant, driver routes, or any other retailer's orders/payments.
- **Status:** **Implemented**.

### 2.5 `Driver` (`role: 'driver'`)
- **Role Supported:** Yes.
- **Login & Access:** Yes (`/driver/dashboard`, `/change-password`). Admin-provisioned driver accounts force password change on first login (`must_change_password = true`).
- **Permitted Operations:**
  - View own assigned `owner_delivery` orders (`GET /api/online/deliveries`, `GET /api/online/deliveries/order/:saleId`) with all monetary/payment fields scrubbed (`online.service.js:1032-1047, 1174-1215`).
  - Progress own assigned delivery statuses (`processing`, `ready_for_dispatch`, `out_for_delivery`, `in_transit`, `delivered`, `failed_delivery`) and mark delivered (`PATCH /api/online/deliveries/:id/status`, `POST /api/online/deliveries/:id/delivered`).
- **Cannot Perform:** View unassigned orders or another driver's orders (`403`), set raw status `cancelled` (`403`), view product prices/catalog (`/api/catalogue/products*`, `/api/online/catalog`, `/api/catalogue/delivery-rates`), view financial/payment data, access `/admin/*`, or use AI assistant.
- **Status:** **Implemented**.

### 2.6 Non-Authenticated / External Actors (Boundary Context)
- **Public Visitor (Guest):** Browses public storefront (`GET /api/products*`, `GET /api/catalogue/categories`, `GET /api/catalogue/brands`, `GET /api/online/reviews/:id`) and registers as Retailer (`POST /api/auth/register`). Included in diagram only if showing public browsing/registration; optional if focusing on authenticated distribution platform users.
- **Chapa Payment Gateway (External System Actor):** Secondary/external actor participating in `Initialize Online Payment`, `Verify Chapa Payment`, and async `Receive Payment Webhook` (`POST /api/chapa/webhook`, `/callback`).

---

## 3. Actor–Use Case Permission Matrix

Legend: `✓` = Permitted & Implemented (verified in backend & frontend) | `✗` = Not Permitted (`403` / `401` enforced) | `?` = Requires Further Verification / Partial Alignment

| # | Verified Use Case | Admin | Manager | Staff | Retailer | Driver | Notes / Discrepancies |
|---|---|:-:|:-:|:-:|:-:|:-:|---|
| UC-01 | Sign In to System | ✓ | ✓ | ✓ | ✓ | ✓ | All active users; `must_change_password` forces UC-03 |
| UC-02 | Register Retailer Account | ✗* | ✗* | ✗* | ✓ (Public) | ✗* | Public endpoint creates `role='retailer'` only |
| UC-03 | Change Own Password | ✓ | ✓ | ✓ | ✓ | ✓ | Mandatory on first login/reset; rotates `token_version` |
| UC-04 | Manage Staff & User Accounts | ✓ | ✗ | ✗ | ✗ | ✗ | Admin only (`GET/POST/PUT /api/auth/users*`) |
| UC-05 | Browse Product Catalogue & Prices | ✓ | ✓ | ✓ | ✓ | ✗ | Driver blocked (`403`) from `/catalogue/products*` & `/online/catalog` |
| UC-06 | Manage Product Metadata (Add/Edit/Toggle) | ✓ | ? | ✗ | ✗ | ✗ | Backend allows Manager without `price`; `ProductForm.jsx:336` still sends `price`, causing `403` |
| UC-07 | Configure Product Selling Prices | ✓ | ✗ | ✗ | ✗ | ✗ | Admin only (`catalogue.routes.js:27`, `product.controller.js:97,118`) |
| UC-08 | Manage Categories & Brands | ✓ | ✗ | ✗ | ✗ | ✗ | Admin only (`catalogue.routes.js:13-22`) |
| UC-09 | Configure Zone Delivery Rates | ✓ | ✗ | ✗ | ✗ | ✗ | Admin only (`catalogue.routes.js:32-36`) |
| UC-10 | View Suppliers | ✓ | ✓ | ✓ | ✗ | ✗ | Staff sees basic directory; debt/analytics omitted (`supplier.controller.js`) |
| UC-11 | Manage Suppliers & View Debt Analytics | ✓ | ✓ | ✗ | ✗ | ✗ | `supplier.routes.js:11-16` |
| UC-12 | Record Stock Purchase Intake | ✓ | ✓ | ✓ | ✗ | ✗ | Staff forced to `amount_paid=0`; cost/balance redacted |
| UC-13 | Void Purchase & Record Supplier Payments | ✓ | ✓ | ✗ | ✗ | ✗ | `purchase.routes.js:10-19` |
| UC-14 | Monitor Stock, Batches, Expiry & Movements | ✓ | ✓ | ✓ | ✗ | ✗ | Staff sees quantities only; valuation/unit costs redacted |
| UC-15 | Report Damaged Stock | ✓ | ✓ | ✓ | ✗ | ✗ | Loss valuation redacted for Staff (`stock.controller.js:154-156`) |
| UC-16 | Approve or Reject Damaged Stock | ✓ | ✓ | ✗ | ✗ | ✗ | `stock.routes.js:21-22` |
| UC-17 | Manage Retailers (Create / View Basic List) | ✓ | ✓ | ✓ | ✗ | ✗ | Staff limited to basic view & creation |
| UC-18 | Edit Retailer Details & View Debt Analytics | ✓ | ✓ | ✗ | ✗ | ✗ | `retailer.routes.js:10-17` |
| UC-19 | Approve Credit Limit & Suspend/Activate Retailer | ✓ | ✗ | ✗ | ✗ | ✗ | `retailer.routes.js:18-19` |
| UC-20 | Process POS & Quick-Sale Transactions | ✓ | ✓ | ✓ | ✗ | ✗ | Staff/Manager locked to DB unit price; Admin may override price/credit |
| UC-21 | Void Sale & View Sales Financial Balance | ✓ | ✓ | ✗ | ✗ | ✗ | `sale.routes.js:13,17` |
| UC-22 | Record Customer Sale Payments | ✓ | ✓ | ✓ | ✗ | ✗ | `sale.routes.js:10,18`, `payment.routes.js:10` |
| UC-23 | Record & Pay Operating Expenses | ✓ | ✓ | ✗ | ✗ | ✗ | `expense.routes.js:9-12` |
| UC-24 | Void Operating Expense | ✓ | ✗ | ✗ | ✗ | ✗ | `expense.routes.js:13` |
| UC-25 | Record & View Owner Cash Withdrawals | ✓ | ✗ | ✗ | ✗ | ✗ | `withdrawal.routes.js:9-10` |
| UC-26 | View Operational & P&L Profitability Reports | ✓ | ✓ | ✗ | ✗ | ✗ | Manager receives P&L/sales/stock/debt without owner cash |
| UC-27 | View Cash Flow, Balance Sheet & Close Month | ✓ | ✗ | ✗ | ✗ | ✗ | `report.routes.js:19-20,29`, `report.controller.js` |
| UC-28 | Manage Online Shopping Cart | ✗ | ✗ | ✗ | ✓ | ✗ | `online.routes.js:22-25` |
| UC-29 | Place Online Order (Pickup or Company Car) | ✗ | ✗ | ✗ | ✓ | ✗ | `online.routes.js:30` |
| UC-30 | Pay Online & Verify Payment via Chapa | ✓ (verify) | ✓ (verify) | ✗ | ✓ | ✗ | Chapa gateway interacts on callback/webhook (`chapa.routes.js`) |
| UC-31 | Request Order Correction / Cancellation & Edit Order | ✗ | ✗ | ✗ | ✓ | ✗ | `online.routes.js:31,33-34` |
| UC-32 | Review Order Requests, Correct & Final-Cancel Orders | ✓ | ✓ | ✗ | ✗ | ✗ | `online.routes.js:35-37,41-43` (`refund-status` Admin only) |
| UC-33 | Update Online Order Refund Status | ✓ | ✗ | ✗ | ✗ | ✗ | `online.routes.js:38` |
| UC-34 | Confirm Online Order Receipt | ✗ | ✗ | ✗ | ✓ | ✗ | `online.routes.js:32` |
| UC-35 | Submit Product Review | ✗ | ✗ | ✗ | ✓ | ✗ | `online.routes.js:58` |
| UC-36 | Provision & Assign Official Company Drivers | ✓ | ✗ | ✗ | ✗ | ✗ | `online.routes.js:47,52-53` |
| UC-37 | Update Assigned Delivery Status & Mark Delivered | ✓ | ✓ | ✓ (prep/pickup) | ✗ | ✓ (own) | Driver strictly scoped to own `owner_delivery` orders; financial fields hidden |
| UC-38 | Query Read-Only AI Business Assistant | ✓ (20 tools) | ✓ (17 tools) | ✓ (5 ops tools) | ✗ | ✗ | Role-scoped tool allowlist (`assistantTools.service.js:28-77`) |

---

## 4. Verified Use Cases (Detailed Specification)

### Group A: Authentication & User Security
| ID | Use Case | Actor(s) | Frontend Page / Component | Backend Route | Controller / Service | Permission Validation | Status |
|---|---|---|---|---|---|---|---|
| UC-01 | Sign In to System | Admin, Manager, Staff, Retailer, Driver | `Login.jsx` | `POST /api/auth/login`, `POST /api/login` | `authController.login` / `authService.login` | Public + `loginLimiter` (5 failed/15m); `bcrypt.compare`; checks `is_active` & `retailers.is_active` | Verified |
| UC-02 | Register Retailer Account | Retailer (Guest) | `Register.jsx` | `POST /api/auth/register` | `authController.register` / `authService.register` | Public + `registerLimiter` (10/hr); hardcodes `role: 'retailer'` | Verified |
| UC-03 | Change Own Password | Admin, Manager, Staff, Retailer, Driver | `ChangePasswordPage.jsx`, `PrivateRoute.jsx` | `POST /api/auth/change-password` | `authController.changePassword` / `authService.changePassword` | `authenticate` + `changePasswordLimiter` (10/15m); increments `token_version`, clears `must_change_password` | Verified |
| UC-04 | Manage Staff & User Accounts | Admin | `UsersPage.jsx` | `GET/POST /api/auth/users`, `PUT /api/auth/users/:id` | `authController.listUsers/createUser/updateUser` / `authService` | `authenticate` + `authorize('admin')`; blocks self-deactivation/role-change; CSPRNG temp passwords | Verified |

### Group B: Catalogue, Pricing & Delivery Rates
| ID | Use Case | Actor(s) | Frontend Page / Component | Backend Route | Controller / Service | Permission Validation | Status |
|---|---|---|---|---|---|---|---|
| UC-05 | Browse Product Catalogue & Prices | Admin, Manager, Staff, Retailer (+ Guest) | `ProductsPage.jsx`, `admin/ProductsPage.jsx` | `GET /api/products*`, `GET /api/catalogue/products*`, `GET /api/online/catalog` | `productController`, `catalogueController`, `onlineController` | Public on `/products`; `authorize('admin','manager','staff','retailer')` on `/catalogue/products*` & `/online/catalog` | Verified |
| UC-06 | Manage Product Metadata | Admin, Manager (see Sec. 9) | `AddProductPage.jsx`, `ProductForm.jsx`, `admin/ProductsPage.jsx` | `POST/PUT/DELETE /api/products*`, `POST /api/catalogue/products` | `productController`, `catalogueController` | `authorize('admin','manager')`; explicit `price` rejected (`403`) for non-admin | Partial (UI sends `price`) |
| UC-07 | Configure Product Selling Prices | Admin | `admin/ProductsPage.jsx` (Price Modal), `ProductForm.jsx` | `PUT /api/catalogue/products/:id`, `PUT /api/products/:id` | `catalogueController.updateProduct`, `productController.updateProduct` | `authorize('admin')` on `/catalogue/products/:id`; `req.user.role !== 'admin'` check on `price` | Verified |
| UC-08 | Manage Categories & Brands | Admin | `ProductForm.jsx` | `POST/PUT/DELETE /api/catalogue/categories*`, `/brands*` | `catalogueController` | `authorize('admin')` (`catalogue.routes.js:13-22`) | Verified |
| UC-09 | Configure Zone Delivery Rates | Admin | `DeliveryRatesPage.jsx` | `POST/PUT/DELETE /api/catalogue/delivery-rates*` | `catalogueController` | `authorize('admin')` (`catalogue.routes.js:32-36`) | Verified |

### Group C: Procurement, Suppliers & Inventory
| ID | Use Case | Actor(s) | Frontend Page / Component | Backend Route | Controller / Service | Permission Validation | Status |
|---|---|---|---|---|---|---|---|
| UC-10 | View Suppliers | Admin, Manager, Staff | `SuppliersPage.jsx` | `GET /api/suppliers`, `GET /api/suppliers/:id` | `supplierController` | `authorize('admin','manager','staff')`; `include_summary` forced `false` for `staff` | Verified |
| UC-11 | Manage Suppliers & Debt Analytics | Admin, Manager | `SuppliersPage.jsx`, `SupplierDetailPage.jsx` | `POST/PUT/DELETE /api/suppliers*`, `GET /api/suppliers/:id/analytics` | `supplierController` / `supplierService` | `authorize('admin','manager')` | Verified |
| UC-12 | Record Stock Purchase Intake | Admin, Manager, Staff | `PurchasesPage.jsx`, `DynamicPurchaseForm.jsx` | `POST /api/purchases`, `GET /api/purchases*` | `purchaseController` / `purchaseService` | `authorize('admin','manager','staff')`; Staff blocked from `amount_paid > 0` (`403`) and costs redacted | Verified |
| UC-13 | Void Purchase & Supplier Payments | Admin, Manager | `PurchasesPage.jsx` | `POST /api/purchases/:id/void`, `POST /:id/payments`, `/supplier-payments*`, `GET /supplier-debt`, `/balance` | `purchaseController` / `purchaseService` | `authorize('admin','manager')` | Verified |
| UC-14 | Monitor Stock, Batches & Expiry | Admin, Manager, Staff | `StockPage.jsx` | `GET /api/stock/kpis`, `/by-product`, `/by-batch`, `/expiring`, `/low`, `/movements`, `/alerts` | `stockController` / `stockService` | `authorize('admin','manager','staff')`; `unit_cost` & valuation fields stripped for `staff` | Verified |
| UC-15 | Report Damaged Stock | Admin, Manager, Staff | `StockPage.jsx`, `DamagesPage.jsx` | `POST /api/stock/damages`, `GET /api/stock/damages*` | `stockController` / `stockService` | `authorize('admin','manager','staff')`; loss values stripped for `staff` | Verified |
| UC-16 | Approve or Reject Damaged Stock | Admin, Manager | `StockPage.jsx`, `DamagesPage.jsx` | `POST /api/stock/damages/:id/approve`, `/reject` | `stockController` / `stockService` | `authorize('admin','manager')` | Verified |

### Group D: Retailers, POS Sales & Payments
| ID | Use Case | Actor(s) | Frontend Page / Component | Backend Route | Controller / Service | Permission Validation | Status |
|---|---|---|---|---|---|---|---|
| UC-17 | View & Create Basic Retailers | Admin, Manager, Staff | `RetailersPage.jsx` | `GET /api/retailers`, `/walk-in`, `/:id`, `POST /api/retailers` | `retailerController` / `retailerService` | `authorize('admin','manager','staff')` | Verified |
| UC-18 | Edit Retailer & Debt Analytics | Admin, Manager | `RetailersPage.jsx`, `RetailerDetailPage.jsx` | `PUT /api/retailers/:id`, `GET /summary`, `/debt`, `/payment-overview`, `/:id/analytics` | `retailerController` / `retailerService` | `authorize('admin','manager')` | Verified |
| UC-19 | Approve Credit Limit & Suspend Retailer | Admin | `RetailersPage.jsx`, `RetailerDetailPage.jsx` | `POST /api/retailers/:id/approve`, `PATCH /api/retailers/:id/toggle-status` | `retailerController` / `retailerService` | `authorize('admin')` (`retailer.routes.js:18-19`) | Verified |
| UC-20 | Process POS & Quick-Sale Transactions | Admin, Manager, Staff | `POSPage.jsx`, `SalesPage.jsx`, `PurchaseSaleForm.jsx` | `POST /api/sales/checkout`, `POST /api/sales/quick`, `GET /pos-catalog` | `saleController` / `saleService` | `authorize('admin','manager','staff')`; custom price (`403`) & credit override (`403`) locked to `admin` | Verified |
| UC-21 | Void Sale & View Sales Balance | Admin, Manager | `SalesPage.jsx` | `POST /api/sales/:id/void`, `GET /api/sales/balance` | `saleController` / `saleService` | `authorize('admin','manager')` | Verified |
| UC-22 | Record Customer Sale Payments | Admin, Manager, Staff | `SalesPage.jsx`, `RetailerDetailPage.jsx` | `POST /api/sales/:id/payments`, `/quick/:id/payments`, `GET/POST /api/payments` | `saleController`, `paymentController` | `authorize('admin','manager','staff')` | Verified |

### Group E: Expenses, Owner Withdrawals & Financial Analytics
| ID | Use Case | Actor(s) | Frontend Page / Component | Backend Route | Controller / Service | Permission Validation | Status |
|---|---|---|---|---|---|---|---|
| UC-23 | Record & Pay Operating Expenses | Admin, Manager | `ExpensesPage.jsx` | `GET /api/expenses/summary`, `GET/POST /api/expenses`, `POST /:id/pay` | `expenseController` / `expenseService` | `authorize('admin','manager')` | Verified |
| UC-24 | Void Operating Expense | Admin | `ExpensesPage.jsx` | `POST /api/expenses/:id/void` | `expenseController` / `expenseService` | `authorize('admin')` (`expense.routes.js:13`) | Verified |
| UC-25 | Record & View Owner Withdrawals | Admin | `WithdrawalsPage.jsx` | `GET/POST /api/withdrawals` | `withdrawalController` / `withdrawalService` | `authorize('admin')` (`withdrawal.routes.js:9-10`) | Verified |
| UC-26 | View P&L & Operational Analytics | Admin, Manager | `DashboardPage.jsx`, `ReportsPage.jsx` | `GET /api/reports/overview`, `/financial-statement`, `/dashboard`, `/snapshots`, `/sales-analytics`, `/stock-analytics`, `/supplier-analytics`, `/debtors`, `/export/:report` | `reportController` / `reportService` | `authorize('admin','manager')`; `includeOwnerCash` & `includeCashFlow` gated to `admin` | Verified |
| UC-27 | View Cash Flow, Balance Sheet & Close Month | Admin | `ReportsPage.jsx` | `GET /api/reports/cash-flow`, `GET /api/reports/balance`, `POST /api/reports/close-month`, `GET /api/reports/export/cash-flow` | `reportController` / `reportService` | `authorize('admin')` (`report.routes.js:19-20,29`; `reportController.exportCsv`) | Verified |

### Group F: Online Ordering, Chapa Payments, Delivery & AI Assistant
| ID | Use Case | Actor(s) | Frontend Page / Component | Backend Route | Controller / Service | Permission Validation | Status |
|---|---|---|---|---|---|---|---|
| UC-28 | Manage Online Shopping Cart | Retailer | `CartPage.jsx`, `ProductsPage.jsx` | `GET/POST/DELETE /api/online/cart`, `PUT /api/online/cart/:productId` | `onlineController` / `onlineService` | `authorize('retailer')` | Verified |
| UC-29 | Place Online Order (Pickup / Company Car) | Retailer | `CheckoutPage.jsx` | `POST /api/online/orders` | `onlineController` / `onlineService` | `authorize('retailer')`; stock reservation & DB zone rate enforced | Verified |
| UC-30 | Pay & Verify Order via Chapa | Retailer (+ Admin, Manager verify; Chapa Gateway) | `CheckoutPage.jsx`, `OrdersPage.jsx`, `DeliveriesPage.jsx` | `POST /api/chapa/initialize`, `GET /api/chapa/verify/:txRef`, `POST /api/chapa/webhook` | `chapaController` / `chapaService` | `authenticate` + ownership or `admin`/`manager`; HMAC-SHA256 on webhook | Verified |
| UC-31 | Request Order Correction / Cancellation | Retailer | `OrdersPage.jsx` | `POST /api/online/orders/:id/cancel`, `POST /:id/requests`, `PUT /:id/correct` | `onlineController` / `onlineService` | `authorize('retailer')` + order ownership check | Verified |
| UC-32 | Review Order Requests & Final-Cancel | Admin, Manager | `DeliveriesPage.jsx`, `OrderDetailModal.jsx` | `GET /api/online/requests`, `POST /requests/:id/approve|reject`, `POST /orders/:id/request-correction|approve-correction|final-cancel` | `onlineController` / `onlineService` | `authorize('admin','manager')` | Verified |
| UC-33 | Update Order Refund Status | Admin | `DeliveriesPage.jsx`, `OrderDetailModal.jsx` | `PATCH /api/online/orders/:id/refund-status` | `onlineController` / `onlineService` | `authorize('admin')` | Verified |
| UC-34 | Confirm Online Order Receipt | Retailer | `OrdersPage.jsx` | `POST /api/online/orders/:id/confirm-delivery` | `onlineController` / `onlineService` | `authorize('retailer')` + paid/ownership check | Verified |
| UC-35 | Submit Product Review | Retailer | `OrdersPage.jsx` | `POST /api/online/reviews` | `onlineController` / `onlineService` | `authorize('retailer')` | Verified |
| UC-36 | Provision & Assign Company Drivers | Admin | `DeliveriesPage.jsx`, `OrderDriverAssignment.jsx` | `POST /api/online/drivers/:id/provision`, `POST/PATCH /api/online/deliveries/:id/assign` | `onlineController` / `onlineService` | `authorize('admin')` (`online.routes.js:47,52-53`) | Verified |
| UC-37 | Track & Update Delivery Fulfillment | Driver (own), Admin, Manager, Staff (prep/pickup) | `DriverDashboardPage.jsx`, `DeliveriesPage.jsx` | `GET /api/online/deliveries*`, `PATCH /deliveries/:id/status`, `POST /:id/delivered` | `onlineController` / `onlineService` | `authorize('admin','manager','staff','driver')`; driver scoped to own `owner_delivery`, financial fields scrubbed | Verified |
| UC-38 | Query Read-Only AI Business Assistant | Admin, Manager, Staff | `AssistantPage.jsx` | `GET /api/assistant/tools`, `POST /api/assistant/run`, `POST /api/assistant/chat` | `assistantController` / `assistantService`, `assistantTools.service.js` | `authorize('admin','manager','staff')` + per-role tool allowlist (`20`/`17`/`5` tools) & `readOnlyQuery` | Verified |

---

## 5. UML Relationships and Explanations

Only genuinely justified UML relationships should appear in the diagram (avoid artificial `<<include>>` / `<<extend>>` clutter):

1. **Association (Primary):** Solid lines connecting each Actor (`Admin / Owner`, `Manager`, `Staff`, `Retailer`, `Driver`, and external `Chapa Payment Gateway`) directly to their permitted use cases.
   - *Why needed:* Represents direct actor participation in verified system interactions.
2. **`<<include>>` Relationships (Only where mandatory sub-behavior always executes):**
   - `Place Online Order` **`<<include>>`** `Browse Product Catalogue & Prices` (or `Manage Online Shopping Cart` when checking out from cart): Online orders are always constructed from active catalogue items in the cart (`CheckoutPage.jsx` loads `getCart()`).
   - `Pay & Verify Order via Chapa` **`<<include>>`** `Verify Chapa Payment` (or modeled together as `Pay Online via Chapa`, which **`<<include>>`** `Authenticate User` / server-side verification): Fulfillment only executes after server-side Chapa verification (`chapaService.verifyPayment`).
   - Optionally, if showing authentication explicitly, `Sign In to System` stands as a shared entry use case; do **not** draw `<<include>>` arrows from all 38 use cases to `Sign In to System` (that creates unreadable spiderweb lines). Instead, state in the diagram legend/note that all internal use cases require an authenticated session, and connect `Sign In` + `Change Own Password` cleanly!
3. **`<<extend>>` Relationships (Only for conditional/optional extensions):**
   - `Change Own Password` **`<<extend>>`** `Sign In to System` (Condition: `{when must_change_password = true}` — forced password rotation interrupts login before accessing any operational module).
   - `Request Order Correction / Cancellation` **`<<extend>>`** `Place Online Order` (Condition: `{optional post-checkout customer request before delivery}`).
   - `Submit Product Review` **`<<extend>>`** `Confirm Online Order Receipt` / `Browse Product Catalogue` (optional post-order customer action).
   - `Approve or Reject Damaged Stock` **`<<extend>>`** `Report Damaged Stock` (only Admin/Manager perform approval/rejection on pending reports).
4. **Actor Generalization:** **Not recommended / unnecessary.** Although `Admin`, `Manager`, and `Staff` share some operational capabilities, `Manager` is blocked from `Staff`-forbidden financial fields only partially, `Admin` has exclusive owner controls, and `Staff` has redacted views. Three independent actor icons (`Admin / Owner`, `Manager`, `Staff`) keep permission boundaries unmistakably clear without implying false full inheritance.

---

## 6. Exact Diagram Construction Instructions

- **System Boundary Name:** `Wube Beverage Distribution & Profitability Analysis Platform`
- **External Actors (Left Side — Internal & Customer Actors):**
  1. `Admin / Owner`
  2. `Manager`
  3. `Staff`
  4. `Retailer`
  5. `Driver`
- **External System Actor (Right Side Outside Boundary):**
  6. `Chapa Payment Gateway` (connected only to `Pay & Verify Order via Chapa`)
- **Recommended Logical Subsystem Grouping (Packages / Visual Clusters Inside Boundary):**
  1. **Authentication & User Security:** `Sign In`, `Register Retailer`, `Change Own Password` (`<<extend>>` Sign In on forced rotation), `Manage User Accounts`.
  2. **Catalogue & Pricing:** `Browse Catalogue & Prices`, `Manage Product Metadata`, `Configure Selling Prices`, `Manage Categories & Brands`, `Configure Delivery Rates`.
  3. **Procurement & Inventory:** `Manage Suppliers & Debt`, `Record Stock Purchase`, `Void Purchase & Supplier Payments`, `Monitor Stock & Batches`, `Report Damaged Stock`, `Approve/Reject Damaged Stock`.
  4. **POS Sales, Retailers & Finance:** `Manage Retailers & Credit`, `Process POS & Quick Sales`, `Record Sale Payments`, `Void Sale`, `Record & Pay Expenses`, `Void Expense`, `Manage Owner Withdrawals`, `View P&L & Operational Reports`, `View Cash Flow, Balance & Close Month`, `Query Read-Only AI Assistant`.
  5. **Online Ordering & Delivery:** `Manage Shopping Cart`, `Place Online Order`, `Pay & Verify Order via Chapa`, `Request Order Correction / Cancellation`, `Review Requests & Cancel Orders`, `Update Refund Status`, `Confirm Order Receipt`, `Submit Product Review`, `Provision & Assign Drivers`, `Track & Update Delivery Status`.
- **Readability / Splitting Guidance:**
  - If placed into a single thesis figure (Section 3.4.2), group fine-grained CRUD endpoints into **20–24 consolidated use cases** across the 5 packages above (e.g., group `Categories & Brands` + `Product Metadata` + `Selling Prices` carefully while keeping Admin-only price/cash/driver-assignment distinctions intact).
  - If the university formatting requires A4 portrait readability without crossing lines, keep **1 High-Level Overview Use Case Diagram** (~18–22 grouped use cases inside the 5 subsystem packages) in Section 3.4.2, and optionally place detailed subsystem diagrams (e.g., *Online Ordering & Delivery*, *Financial & Profitability*) in an Appendix.

---

## 7. Excluded Features (Must NOT Appear in the Diagram)

Do **not** include any of the following in the Use Case Diagram because they are either automated internal system mechanisms, disabled/removed legacy workflows, or non-existent features:

1. **Automated PostgreSQL Triggers & Scheduled/Internal Jobs:** FEFO stock deduction triggers, `complete_sale()` atomic ledger completion, automatic stale reservation expiry (`expireStaleReservations`), and `order_customer_updates` timeline logging (internal system behaviors, not user-initiated use cases).
2. **Legacy Quick Purchase Form:** Explicitly disabled in `PurchaseSaleForm.jsx:229-240` (`"Quick purchase form has been removed"`).
3. **Standalone Payment Ledger Management Page:** No dedicated `/admin/payments` route exists in `App.jsx` or `AdminLayout.jsx` (payments are recorded inside Sales/Purchases/RetailerDetail).
4. **Driver Financial Viewing / Self-Registration / Order Reassignment by Manager or Driver:** Drivers cannot view prices/totals, cannot register themselves, and Managers/Staff cannot assign drivers.
5. **AI Assistant Database Write Actions / Forecasting Modification:** The Gemini AI Assistant (`assistantTools.service.js`) is strictly read-only (`readOnlyQuery`); it cannot create orders, adjust stock, or modify financial entries.
6. **Live Active-User Session Presence Tracking:** Explicitly unimplemented (`assistantTools.service.js:618-622`: `active_online_users_tracked: false`).
7. **Automated Chapa Refund Payout API:** Refund tracking (`PATCH /api/online/orders/:id/refund-status`) is manual status bookkeeping only, not an automated gateway payout API.

---

## 8. Source-Code Evidence Index

- **Auth & Password Lifecycle:** `backend/middleware/auth.middleware.js:13-99`, `backend/routes/auth.routes.js:11-71`, `backend/controllers/auth.controller.js:20-165`, `backend/services/auth.service.js:130-376`.
- **Route Authorization Matrix:** `backend/routes/index.js:24-58`, `catalogue.routes.js:11-37`, `product.routes.js:10-17`, `supplier.routes.js:9-17`, `purchase.routes.js:9-20`, `stock.routes.js:9-32`, `retailer.routes.js:9-20`, `sale.routes.js:9-19`, `payment.routes.js:9-11`, `expense.routes.js:9-14`, `withdrawal.routes.js:9-11`, `report.routes.js:10-31`, `online.routes.js:19-60`, `chapa.routes.js:26-31`, `assistant.routes.js:25-28`.
- **Service/Controller Redactions & Business Rules:** `backend/controllers/product.controller.js:90-130` (Admin-only price enforcement), `backend/controllers/purchase.controller.js` & `stock.controller.js:125-156` (Staff cost/value stripping), `backend/services/sale.service.js:550-553` (Admin-only credit override), `backend/services/online.service.js:1026-1047, 1174-1215, 1542-1567` (Driver scoping & financial scrubbing), `backend/services/assistantTools.service.js:28-77, 381-395, 434-472, 624-627` (AI RBAC allowlist & Staff redaction).
- **Frontend Routes & Guards:** `frontend/src/App.jsx:53-162`, `frontend/src/components/PrivateRoute.jsx:10-34`, `frontend/src/components/layout/AdminLayout.jsx:5-24`, `frontend/src/pages/admin/DeliveriesPage.jsx:83, 516`, `frontend/src/pages/admin/DamagesPage.jsx:39`, `frontend/src/pages/driver/DriverDashboardPage.jsx`, `frontend/src/pages/customer/CheckoutPage.jsx`, `OrdersPage.jsx`, `CartPage.jsx`.

---

## 9. Unresolved Implementation or Permission Issues

1. **Manager Product Metadata Create/Edit UI–Backend Conflict (`ProductForm.jsx` vs. `product.controller.js`):**
   - `App.jsx:123-124` and `product.routes.js:14-15` allow `manager` to access `/admin/products/new` and `/admin/products/:id/edit`.
   - `ProductForm.jsx:730` locks the selling price field (`disabled={!isAdmin}`), **but** `ProductForm.jsx:336` still includes `price: Number(price) || 0` in the submitted JSON payload.
   - `product.controller.js:90-103, 118-124` strictly rejects any request containing `price` from non-admin users (`403 FORBIDDEN: Only admin users can set/edit product selling prices`). Consequently, Manager form submission from `ProductForm.jsx` will fail with `403` unless `price` is omitted from the payload for non-admin users.
2. **Legacy `'owner'` Role String in Frontend Guards:**
   - `DamagesPage.jsx:39` checks `['admin', 'manager', 'owner'].includes(user?.role)`, even though the database enum/Zod schema (`auth.controller.js:25`) only supports `['admin', 'manager', 'staff', 'retailer', 'driver']` (`admin` represents the owner).
3. **Database Account & Migration State (`wube_db_test`):**
   - `company_drivers` currently has `Biniyam` linked to a `user_id` (`has_login: true`, from prior QA setup) while `Seid` has `has_login: false`.
   - `backend/scripts/migrate.js` fails if executed globally due to legacy `009_normalize_catalogue.sql` ordering/state; recent migrations (`041`) required targeted execution.
4. **Live Browser Verification Pending Quota Reset:**
   - Automated browser verification of the Phase 2 UI changes (`http://127.0.0.1:5179`) previously stopped on a `429 RESOURCE_EXHAUSTED` quota error on the browser subagent, leaving visual browser walkthrough uncompleted while backend unit/integration tests (`65/65` passed), frontend ESLint (`0` errors), and Vite build passed.
