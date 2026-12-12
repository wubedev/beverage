# WUBE BEVERAGE — PHASE 1: LOGIN & ROLE PERMISSION AUDIT

**Audit Date:** 2026-12-05  
**Target Database Verified:** `wube_db_test` (`PostgreSQL 18.7`, database user `wube_user`)  
**Production Database (`wube_db`):** Not accessed or modified  
**Execution Mode:** Strictly Read-Only (`BEGIN READ ONLY`; zero source edits, migrations, or user/DB mutations)

---

## 1. Database Safety & Current User / Role Inventory

### 1.1 PostgreSQL Verification (`wube_db_test`)
- **Connected Database:** `wube_db_test`
- **Applied Migrations:** `26` records in `_migrations`; latest migration is **ID `27`: `040_order_requests_and_customer_updates.sql`** (applied `2026-12-04T19:42:47.242Z`), preceded by `039_delivery_transport_drivers_and_confirmations.sql` (`ID 26`) and `038_financial_cash_and_order_corrections.sql` (`ID 25`).
- **`users` Schema (`001_users_and_audit.sql`):**
  - Columns: `user_id`, `username` (`UNIQUE NOT NULL`), `email` (`UNIQUE NOT NULL`), `password` (`NOT NULL`), `full_name` (`NOT NULL`), `role` (`CHECK role IN ('admin','manager','staff','retailer','driver')`), `created_at`, `phone`, `is_active` (`DEFAULT true`).
  - Note: There are **no** `updated_at`, `must_change_password`, `password_changed_at`, `token_version`, or lockout columns on `users`.
  - Protection trigger `trg_protect_last_admin` (`001_users_and_audit.sql:73-94`) blocks demoting or deactivating the last active `admin`.

### 1.2 Role Distribution Summary (`wube_db_test.users`)

| Role | Total Rows | Active (`is_active = true`) | Inactive (`is_active = false`) | Real / Persistent Business Accounts | Active Automated/QA Test Residue |
|---|---:|---:|---:|---|---|
| `admin` | 316 | 16 | 300 | **1** (`user_id = 1`, `admin` / `admin@wube.com`) | **15** active (`13` `rbac_admin_*@test.local`, `1` `wf_admin_*@wube.test`, `1` `bv_admin_*@wube.test`) |
| `manager` | 189 | 1 | 188 | **0** (No real manager account exists) | **1** active (`user_id = 503`, `wf_mgr_1796326746974@wube.test`) |
| `staff` | 123 | 13 | 110 | **0** (No real staff account exists) | **13** active (`rbac_staff_*@test.local`) |
| `retailer` | 375 | 32 | 343 | **4** (`user_id = 2`, `241`, `458`, `642`) | **28** active (`rbac_retailer_*@test.local`, `wf_ret_*@wube.test`, `bv_cust_*@wube.test`) |
| `driver` | 202 | 18 | 184 | **0** active real driver logins (`company_drivers` Seid & Biniyam both have `user_id = NULL`) | **18** active (`rbac_driver_A/B*@test.local`) |
| **Total** | **1,205** | **80** | **1,125** | **5 real active accounts** | **75 active test-residue rows** |

### 1.3 Non-Test User Accounts Inventory
*(Credentials and hashes are intentionally omitted.)*

| `user_id` | Username | Email | Full Name | Role | Active | Retailer Status |
|---:|---|---|---|---|---|---|
| `1` | `admin` | `admin@wube.com` | `Wube Admin` | `admin` | Yes | N/A |
| `2` | `wubedev21@gmail.com` | `wubedev21@gmail.com` | `Wube Dev` | `retailer` | Yes | `retailer_id = 8`, `is_approved = false` |
| `241` | `ahmed` | `jema@gmail.com` | `jemal ` | `retailer` | Yes | `retailer_id = 147`, `is_approved = false` |
| `458` | `wubeeditor@gmail.com` | `wubeeditor@gmail.com` | `Wube Editor` | `retailer` | Yes | `retailer_id = 242`, `is_approved = false` |
| `642` | `wube21` | `eliyas@gmail.com` | `Wubshet awraris ABERA` | `retailer` | Yes | `retailer_id = 315`, `is_approved = false` |

> **Key Inventory Findings:**
> 1. **No real Manager or Staff accounts exist** in `wube_db_test` (only leftover active test-suite rows such as `wf_mgr_*` and `rbac_staff_*` which lack bcrypt login hashes and were left active by test cleanups).
> 2. **Seid and Biniyam do not have login accounts** yet (`company_drivers.user_id IS NULL` for both).
> 3. **Neither `manager.qa@wube.test` nor `staff.qa@wube.test` exists** (`0` matches in `users`).

---

## 2. Authentication Architecture

### 2.1 Backend Authentication (`backend/server.js`, `routes/auth.routes.js`, `controllers/auth.controller.js`, `services/auth.service.js`, `middleware/auth.middleware.js`)

| Component | Current Implementation | Security Assessment / Notes |
|---|---|---|
| **Login API** | `POST /api/login` (`routes/index.js:24`) & `POST /api/auth/login` (`auth.routes.js:41`). Zod `.strict()` schema requires `{ email, password }`; `auth.service.js:17` matches `LOWER(email) = $1 OR LOWER(username) = $1`. | Allows login via either email or username (used by drivers/customers). Note: `auth.service.js:27-31` checks `!user.is_active` before `bcrypt.compare`, leaking deactivated status on failed password attempts. |
| **Rate Limiting** | `loginLimiter` (`auth.routes.js:11-23`): `5` requests per `15` minutes per IP (`app.set('trust proxy', 1)` in `server.js:23`). `registerLimiter` (`auth.routes.js:26-38`): `10` requests per `1` hour per IP. | `loginLimiter` counts successful logins too (`skipSuccessfulRequests` is not set), so 5 valid admin/driver switches from the same browser/IP trigger HTTP 429. |
| **Registration API** | `POST /api/auth/register` (`auth.routes.js:42`). `registerSchema` enforces min `8`-char password; `auth.controller.js:50` hardcodes `role: 'retailer'`. | Auto-creates `retailers` row (`is_approved = false`, `credit_limit = 0`, `is_active = true`). Safe against role injection, though unapproved retailers can immediately log in and place prepaid Chapa orders. |
| **Password Hashing** | `bcrypt.hash(..., 12)` in `auth.service.js:72, 191` and `online.service.js:2729` (driver provisioning). Locked unprovisioned FK users use `'!LOCKED!' + bcrypt(randomBytes(32), 10)` (`online.service.js:1306`). | Strong cost factor (`12`) on real accounts; `'!LOCKED!'` placeholder rejects all logins in `<4ms`. |
| **JWT Signing & Expiry** | `auth.service.js:9, 36-40`: `jwt.sign({ userId: user.user_id, role: user.role }, JWT_SECRET, { expiresIn: '8h' })`. App exits at startup if `JWT_SECRET` is unset (`server.js:6-11`). | 8-hour token lifetime. Payload key is `userId` (camelCase). |
| **JWT Verification & Live DB Reload** | `authenticate` (`auth.middleware.js:13-64`): `jwt.verify(token, JWT_SECRET)` (algorithm not explicitly pinned to `['HS256']`). **Reloads fresh `role` and `is_active` from `users` on every request** (`lines 32-44`), ignoring JWT `role`. Attaches `retailer_id` for `retailer` (`lines 50-58`). | Deactivating a user (`is_active = false`) or changing their role takes effect **immediately** on the next request. **Gap:** Does not verify `retailers.is_active = true` at middleware level (only checked on `placeOnlineOrder`, not cart/orders/Chapa). |
| **Role Authorization** | `authorize(...roles)` (`auth.middleware.js:69-81`) checks `roles.includes(req.user.role)` and returns `403 FORBIDDEN`. | Enforced server-side before controllers run; `optionalAuth` does not exist. |
| **Password Change / Reset / Revocation** | **Not implemented.** No `/auth/change-password`, `/auth/forgot-password`, `/auth/reset-password`, `must_change_password` flag, logout blacklist, or `token_version`/`password_changed_at` validation. | If Admin resets a user's password (`PUT /api/auth/users/:id` or `/drivers/:id/provision`), previously issued JWTs remain valid for up to **8 hours**. Users cannot rotate their own temporary passwords. |
| **User Management API** | `GET /api/auth/users` (`admin`, `manager`), `POST /api/auth/users` (`admin`), `PUT /api/auth/users/:id` (`admin`) (`auth.routes.js:49-51`). No `DELETE` or `GET /:id`. Blocks self-role-change & self-deactivation (`auth.service.js:152-157`). | **Policy violation:** `manager` is permitted on `GET /api/auth/users` (`auth.routes.js:49`). Also, `createUser` logs `audit_log.user_id = createdUser.user_id` instead of the creating admin (`auth.service.js:108`), and `updateUser` omits email lowercasing (`lines 171-174`). |

### 2.2 Frontend Authentication & Route Protection (`frontend/src`)

- **Session Handling (`context/AuthContext.jsx`, `utils/tokenUtils.js`, `services/auth.service.js`, `services/api.service.js`):**
  - Stores JWT in `localStorage` (`wube_token`, `wube_user`). `AuthContext` refreshes `GET /api/auth/me` once on app mount (`AuthContext.jsx:64-66`).
  - **Bug (`AuthContext.jsx:26`):** Fallback token decode builds `{ user_id: decoded.user_id, role: decoded.role }`, but backend JWT carries `decoded.userId` (camelCase), leaving `user_id` `undefined` if `wube_user` is missing.
  - **Critical UX/Auth Gap (`api.service.js:3-14`, `auth.service.js:42-73`):** `authFetch()` returns `res.json()` directly without handling HTTP `401`. Mid-session token expiration (`8h`) or account deactivation never clears `localStorage`, never calls `logout()`, and never redirects to `/login` until page reload. `auth.service.js` also sends `"Bearer null"` if called unauthenticated.
  - **Missing Auth UI:** No profile page, change-password modal, forced-password-change screen, or forgot-password link exists in `Login.jsx` or any authenticated layout.
- **Route Guards & Post-Login Redirect (`App.jsx`, `PrivateRoute.jsx`, `AdminLayout.jsx`, `utils/roleUtils.js`):**
  - `PrivateRoute` redirects unauthenticated users to `/login` and disallowed roles to `/unauthorized`.
  - Post-login destinations (`roleUtils.js:31-45`): `admin`/`manager` -> `/admin`, `staff` -> `/admin/pos`, `retailer` -> `/products`, `driver` -> `/driver/dashboard`.
  - `AdminLayout.jsx:5-24` filters sidebar items by role (`admin`: 17 items, `manager`: 14 items, `staff`: 10 items, `driver`: 1 item). `Header.jsx` hides `Driver Dashboard` nav link when a driver visits `/` or `/products`.
- **Admin Users Page (`pages/admin/UsersPage.jsx`):**
  - Protected on frontend by `<PrivateRoute roles={['admin']}>` (`App.jsx:137`) and sidebar (`AdminLayout.jsx:23`).
  - **Incomplete CRUD:** Only lists users (`name`, `email`, `role`, `is_active` — omitting `username` and `phone`), creates new users (`Add User`), and toggles `Activate`/`Deactivate`. Despite dead `editId` state (`line 11`), there is **no Edit User button, no Role Edit UI, no Password Reset UI**, no own-row deactivation guard, and `Add User` allows creating orphaned `'driver'` users disconnected from `company_drivers`.

---

## 3. Full 18-Module Permission Matrix

*Legend: **A** = Admin, **M** = Manager, **S** = Staff, **R** = Retailer, **D** = Driver, **Pub** = Public (unauthenticated), **Auth** = Any authenticated user.*

| # | Module | Intended Roles (Policy) | Actual Backend Enforcement | Actual Frontend Enforcement | Automated Tests | Missing / Conflicting Permissions |
|---:|---|---|---|---|---|---|
| 1 | **Dashboard** | `A`, `M` | `GET /reports/{overview, dashboard, ...}` -> `authorize('admin', 'manager')` (`report.routes.js:10,17`). | `/admin` index (`AdminIndexRoute`, `App.jsx:53-62`): `A, M` (`D`->`/driver/dashboard`, `S`->`/admin/pos`). Sidebar: `A, M`. | `delivery-and-gemini-ui.test.js` (Driver 403 on `/overview`). | Backend `/overview` returns `owner_withdrawals` & `available_cash` to `M` (`report.service.js:341,343`). Missing 401/Staff/Retailer tests on dashboard endpoints. |
| 2 | **Products (Browse / Catalog CRUD)** | Browse: `Pub`; CRUD: `A`, `M` (metadata only for `M`; delete/categories/brands `A`) | `GET /products*` & `/catalogue/{categories,brands}`: **Pub** (`product.routes.js:10-11`, `catalogue.routes.js:11-22`). `GET /catalogue/products*`: **Auth** (`catalogue.routes.js:24-25`). `POST/PUT/DELETE /products*`: `A, M` (`product.routes.js:14-16`). `POST /catalogue/products`: `A, M`; `PUT /catalogue/products/:id` & Categories/Brands CRUD: **`A` only** (`catalogue.routes.js:13-22, 26-27`). | `/products` (**Pub**). `/admin/products` (`A, M, S`). `/admin/products/new` & `/:id/edit` (`A, M`). | `catalogue-extensibility.test.js` (`M` 403 on `/brands`), `company-driver-assignment.test.js` (`D` 403 on `PUT /products/:id`). | **Conflicts:** (1) `ProductsPage.jsx` shows `+ Add Product`, `Edit`, and `Activate/Deactivate` to **`S`** (backend rejects 403). (2) `DynamicPurchaseForm.jsx` lets `S` attempt `POST /catalogue/products`. (3) `M` can modify/deactivate via `PUT/DELETE /api/products/:id` (`product.routes.js:15-16`) despite `PUT /api/catalogue/products/:id` being `A`-only. (4) `GET /products/:id` uses `SELECT *` unmasked; `GET /catalogue/products` allows `R` & `D`. |
| 3 | **Selling Prices** | Selling price updates: `A` only | **Enforced (`A` only):** `PUT /catalogue/products/:id` -> `authorize('admin')` (`catalogue.routes.js:27`); `POST/PUT /products*` & `POST /catalogue/products` reject non-admin `price`/`unit_price` with `403` (`product.controller.js:97-103, 118-124`, `catalogue.controller.js:230-236`). **GAP on Quick Sale:** `POST /sales/quick` accepts client `price` from `A, M, S` (`sale.controller.js:116`, `sale.routes.js:9`). | `ProductsPage.jsx:23,531` hides `Edit Price` from `M, S`. **Conflict in `ProductForm.jsx:310-312, 336`:** Makes `price` mandatory for `M` on `/admin/products/new` & `:id/edit`, guaranteed 403. | `products-availability.test.js` (`M, R` 403), `pre-gemini-readiness.test.js` (`M` 403 on create price), `company-driver-assignment.test.js` (`D` 403). | (1) `POST /api/sales/quick` allows `S` & `M` to pass arbitrary custom unit `price`. (2) `ProductForm.jsx` blocks `M` from adding/editing products without hitting price `403`. (3) No test verifies `S` gets 403 on selling-price edits or that `D` is blocked from viewing product price endpoints. |
| 4 | **Purchases & Suppliers** | Operational purchase entry: `A, M, S` (or restricted `S`); Void/Supplier Mgmt/Analytics: `A, M` | `purchases` `GET`, `POST`, `/balance`, `/supplier-debt`, `/:id/payments`, `/supplier-payments*`: **`A, M, S`** (`purchase.routes.js:9-19`). `POST /purchases/:id/void`: `A, M` (`line 14`). `suppliers` `GET`: `A, M, S`; `POST/PUT/DELETE` & `/analytics`: `A, M` (`supplier.routes.js:9-16`). | `/admin/purchases` & `/admin/suppliers` (`A, M, S`). `/admin/suppliers/:id` (`A, M`). | `pre-gemini-readiness.test.js` (`R, D` 403 on `/purchases`, `/suppliers`; `S` 200). | **UI mismatches:** `PurchasesPage.jsx:249-256` shows `Void Purchase` to `S`; `DynamicPurchaseForm.jsx:873` shows `+ Add New Supplier` (`POST /suppliers`) to `S`; `SuppliersPage.jsx:335-404` shows `Edit`, `Details` analytics, and `/suppliers/:id` links to `S`. **Scope concern:** `S` can read purchase cost prices, supplier debt, `/purchases/balance`, and create supplier payments (`purchase.routes.js:10-19`). |
| 5 | **Sales / POS** | POS & Sales Ops: `A, M, S`; Void: `A, M`; Credit override: `A` | `POS`, `/sales*`, `/checkout`, `/quick*`, `/payments`: **`A, M, S`** (`sale.routes.js:9-18`). `POST /sales/:id/void`: `A, M` (`line 17`). `authorize_credit: true` enforced **`A` only** (`isOwnerOrAdmin` in `sale.service.js:20-22, 205, 510`). | `/admin/pos` & `/admin/sales` (`A, M, S`). `POSPage.jsx:41` & `PurchaseSaleForm.jsx:37` hide `authorize_credit` unless `admin`/`owner`. | `pre-gemini-readiness.test.js` (`R, D` 403 on `/sales`, `/pos-catalog`; `S` 200 on `/pos-catalog`). | (1) `SalesPage.jsx:254-258` shows `Void Sale` button to **`S`** (backend rejects 403). (2) `POST /sales/quick` allows custom `price` by `S`. (3) `GET /sales/balance` exposes cash/sale totals to `S`. (4) No automated HTTP test covers `S`/`M` 403 on `authorize_credit` or `S` 403 on `POST /sales/:id/void`. |
| 6 | **Inventory / Stock** | Operational viewing: `A, M, S` (cost/valuation financial views: `A, M`); Conversions/Consistency: `A, M` | `GET /stock/{kpis, by-product, by-batch, expiring, low, movements, packaging-conversions, alerts}`, `PUT /alerts/:id/read`: **`A, M, S`** (`stock.routes.js:9-15,23,27-28`). `GET /consistency`, `PUT /packaging-conversions/:id`, `GET /expiry-notifications`: `A, M` (`lines 14,24,31`). | `/admin/stock` (`A, M, S`). | `pre-gemini-readiness.test.js` (`R, D` 403 on `/stock/kpis`, `/by-batch`, `/alerts/1/read`; `S` 200 on `/stock/kpis`). | (1) `GET /stock/kpis` & `by-batch` expose `unit_cost` & `batch_value` to **`S`** (even though Gemini AI explicitly strips valuations for `S`). (2) Missing tests for `S` 403 on `PUT /packaging-conversions/:id`, `/consistency`, `/expiry-notifications`. |
| 7 | **Damaged Stock Submission** | `A`, `M`, `S` | `GET /stock/damages*`, `POST /stock/damages`: `A, M, S` (`stock.routes.js:18-20`). | `/admin/damages` (`A, M, S`, `DamagesPage.jsx:418`) & Damage tab on `StockPage.jsx`. | None explicitly isolating submission vs approval in `npm test`. | `GET /stock/damages*` exposes financial `unit_cost`, `damage_value`, and `total_approved_loss` to **`S`**, conflicting with `assistantTools.service.js:448-463`. |
| 8 | **Damaged Stock Approval** | `A`, `M` | `POST /stock/damages/:id/approve` & `/reject`: `authorize('admin', 'manager')` (`stock.routes.js:21-22`). | `DamagesPage.jsx:39, 687-709` hides Approve/Reject from `S`. **Conflict in `StockPage.jsx:1134-1145`:** Unconditionally shows **`Approve` & `Reject` buttons to `S`!** | **None in `tests/*.test.js`**. | `StockPage.jsx` exposes pending Damage `Approve`/`Reject` actions to `staff` (backend returns 403), and no backend test verifies `S` gets 403. |
| 9 | **Retailers** | View/Create POS customer: `A, M, S`; Edit info: `A, M`; Credit Limit / Approve / Suspend: `A` | `GET /retailers*` & `POST /retailers`: `A, M, S` (`retailer.routes.js:9-16`). `PUT /retailers/:id`: `A, M` + controller blocks `credit_limit`/`is_active` for non-admin (`retailer.controller.js:88-94`, 403). `PATCH /:id/toggle-status` & `POST /:id/approve`: **`A` only** (`retailer.routes.js:18-19`). | `/admin/retailers` & `/:id` (`A, M, S`). | `pre-gemini-readiness.test.js` (`R, D` 403 on `/retailers`, `/debt`; `M` 403 on `credit_limit`/`is_active` via `PUT`). | **Major UI mismatches:** `RetailersPage.jsx` & `RetailerDetailPage.jsx` have **zero `useAuth()` checks** — `M` and `S` see `Active/Suspended` toggle, `Credit` approval modal, and `S` sees `Edit Details`. `GET /retailers/:id/analytics` exposes financial analytics to `S`. No tests for `M`/`S` 403 on `/approve` or `/toggle-status`. |
| 10 | **Expenses** | Create/Pay/View: `A`, `M`; Void Reversal: `A` | `GET/POST /expenses`, `POST /:id/pay`: `A, M` (`expense.routes.js:9-12`). `POST /expenses/:id/void`: **`A` only** (`line 13`). | `/admin/expenses` (`A, M`). **Mismatch (`ExpensesPage.jsx:661-670`):** `Void Reversal` shown to **`M`**. | `workflow-fixes.test.js` tests financial math, not role denials. | (1) `ExpensesPage.jsx` exposes `Void Reversal` to `M` (403 on submit). (2) Zero automated RBAC tests denying `S`, `R`, `D` on `/expenses*` or `M` on `POST /expenses/:id/void`. |
| 11 | **Payments** (Chapa, POS/Credit, Supplier, Refunds, Withdrawals) | Customer Chapa: Owning `R`; ERP Collections/Supplier Pay: `A, M, S` (or `A, M`); Refunds & Withdrawals: `A` | `/payments` GET/POST & `/sales/:id/payments` & `/purchases/:id/payments`: `A, M, S`. `withdrawals` GET/POST: **`A` only** (`withdrawal.routes.js:9-10`). `refund-status` PATCH: **`A` only** (`online.routes.js:38`). `chapa` `/initialize` & `/verify/:txRef`: `authenticate` + service checks `A, M` or owning `R` (`chapa.service.js:181,433`). Webhooks: HMAC/Basic Auth (`chapa.service.js:81-117`). | `/admin/withdrawals` (`A`), `/checkout`/`/orders` (`R`), `OrderDetailModal` Refund Status (`A`). | `online-security-rbac.test.js` (Chapa forged amount 400, cross-retailer init 403), `order-requests-and-messages.test.js` (`M` 403 on refund-status), `pre-gemini-readiness.test.js` (`R,D` 403 on `/payments`), `chapa-v2-contract.test.js`. | (1) `GET /chapa/callback` JSONP is unauthenticated (`chapa.controller.js:63-81`). (2) `chapa.initialize` does not check `retailers.is_active`. (3) No automated test for `M`/`S`/`R`/`D` 403 on `/withdrawals` or cross-retailer `GET /chapa/verify/:txRef`. (4) **Driver `GET /deliveries*` still returns `payment_status`, `amount_paid`, and `chapa_attempts`!** |
| 12 | **Financial Reports** | Operational/Financial: `A, M` (Cash Balance / Withdrawals should align across UI/API/AI); Close Month: `A` | All 17 `GET /reports/*` & `/export/:report`: `A, M` (`report.routes.js:10-28,30`). `POST /reports/close-month`: **`A` only** (`line 29`). | `/admin/reports` (`A, M`). **Mismatch (`ReportsPage.jsx:151,975`):** `Close Month` buttons shown to **`M`**. | `delivery-and-gemini-ui.test.js` (`D` 403 on `/reports/overview`). | (1) `ReportsPage.jsx` shows `Close Month` to `M`. (2) **Policy conflict:** `M` can call `GET /reports/cash-flow`, `balance`, and `overview` (seeing `owner_withdrawals` & `available_cash`), whereas AI Assistant hides those exact figures from `M`. (3) Missing RBAC 403 tests for `S`, `R` on `/reports/*` and `M` on `/close-month`. |
| 13 | **Online Orders** | Checkout/Cart/Confirm/Requests: Owning `R`; Review/Corrections/Cancel: `A, M` (`S` read-only in Deliveries) | `/cart*`, `GET/POST /orders*`, `/cancel`, `/confirm-delivery`, `POST /:id/requests`, `PUT /:id/correct`: **`R` only** + SQL ownership checks (`online.routes.js:22-34`). `/request-correction`, `/approve-correction`, `/final-cancel`, `/requests*`: `A, M` (`lines 35-37, 41-43`). | `/cart`, `/checkout`, `/orders` (`R`). `DeliveriesPage` & `OrderDetailModal` guard `Requests` & actions for `A, M`. | `online-security-rbac.test.js`, `order-requests-and-messages.test.js`, `workflow-fixes.test.js`, `delivery-and-gemini-ui.test.js`. | (1) `GET /online/orders` (`online.service.js:696`) filters by `retailer_id` without `AND s.is_online = true` (POS sales for that retailer appear in `/orders`). (2) `GET /online/orders` list scoping & `cancel`/`correct` cross-retailer checks lack dedicated tests. |
| 14 | **Delivery Assignment** | Assign/Change Official Drivers & Provision Logins & Delivery Rates: **`A` only** | `POST/PATCH /online/deliveries/:id/assign`: **`A` only** (`online.routes.js:52-53` + `online.service.js:1194`), strictly Seid/Biniyam (`seid_driver`/`biniyam_driver`). `POST /online/drivers/:id/provision` & Delivery Rates CRUD: **`A` only** (`online.routes.js:47`, `catalogue.routes.js:32-36`). `GET /online/drivers`: `A, M`. `GET /online/deliveries`: `A, M, S, D`. | `DeliveriesPage` & `OrderDetailModal` -> `OrderDriverAssignment` (`isAdmin={user?.role==='admin'}`), `DeliveryRatesPage` (`A`). Matches backend. | `company-driver-assignment.test.js` (`M, S, R` 403 on `/assign`, rogue driver 422), `delivery-and-gemini-ui.test.js` (`S` 403 on `/drivers`, `M` 403 on `/provision`), `qebele-delivery-cart.test.js` (`M, R` 403 on zones). | `GET /online/deliveries` global summary subquery leaks total `pending_customer_requests` count even to `S` and `D` (`online.service.js:970`). |
| 15 | **Driver Dashboard & Delivery Execution** | Own assigned deliveries only; authorized status transitions only; **no product pricing / payment administration** | `GET /online/deliveries` (`line 50`) & `GET /online/deliveries/order/:saleId` (`line 51`): `A, M, S, D` (service forces `owner_delivery` & `d.driver_id = actorUser.user_id` for `D`, else 403). `PATCH /:id/status` & `POST /:id/delivered`: restricts `D` to own deliveries & `['processing', 'ready_for_dispatch', 'out_for_delivery', 'in_transit', 'delivered', 'failed_delivery']` (`online.service.js:1467-1470`). | `/driver/dashboard` (`D`, `App.jsx:150-158`, `DriverDashboardPage.jsx`). | `online-security-rbac.test.js` & `company-driver-assignment.test.js` (Seid vs Biniyam queue & cross-order 403; `D` 403 on `PUT /products/:id`). | **CRITICAL LEAK:** `online.service.js:979-980, 996-998, 1083, 1093-1099` returns `subtotal`, `delivery_fee`, `total`, `payment_status`, `amount_paid`, `unit_price`, `line_total`, and `chapa_attempts` to `D`. `D` can also read prices via `/products`, `/catalogue/products`, `/online/catalog`, `/delivery-rates`. Also `M` can set `deliveries.status = 'cancelled'` via `PATCH /status` bypassing `finalCancelOrder` stock restoration. |
| 16 | **User Management** | **`A` only** | `POST /auth/users` & `PUT /auth/users/:id`: `authorize('admin')` (`auth.routes.js:50-51`). **CONFLICT:** `GET /auth/users` allows **`admin, manager`** (`auth.routes.js:49`). | `/admin/users` (`A`, `App.jsx:137`). `UsersPage.jsx` only supports Create & Toggle Active (Edit/Role/Reset Password UI missing). | **Zero tests** on `/api/auth/users*` in `tests/*.test.js` (only admin self-deactivation tested via `/auth/users/:id` in `pre-gemini-readiness.test.js`). | **High:** `manager` can enumerate all system users/emails/phones via `GET /api/auth/users`. **Medium:** `UsersPage` lacks Edit/Role/Reset Password UI and allows creating unlinked `driver` users. Zero tests confirm `M`/`S`/`R`/`D` get 403 on `POST/PUT /auth/users*` or `M` 403 on `GET`. |
| 17 | **System Settings** | **`A` only** | **No backend API routes exist.** DB table `app_settings` exists (`001_users_and_audit.sql:53-57`) unused over HTTP. | **No frontend page or route exists.** | None (N/A). | Policy/security gaps exist in missing password policy / `must_change_password` settings rather than exposed endpoints. |
| 18 | **Gemini AI Tools** | Role-scoped read-only BI (`A`: all, `M`: operational/report without cash-flow/withdrawals, `S`: non-financial stock/orders) | `assistant.routes.js:25-27` (`A, M, S`). `ROLE_TOOL_ALLOWLIST` (`assistantTools.service.js:28-77`): `A` (20 tools), `M` (17 tools; excludes `get_owner_withdrawals`, `get_cash_flow`, `get_business_balance`), `S` (5 tools; financial values stripped). Forecast SQL uses `BEGIN READ ONLY`. | `/admin/assistant` (`A, M, S`). `AssistantPage.jsx` separates `ADMIN_MANAGER_PROMPTS` vs `STAFF_PROMPTS`. | `gemini-assistant.test.js` verifies `R, D` 403, `M` 403 on 3 cash/withdrawal tools, `S` 403 on 15 financial tools + value scrubbing, and READ ONLY PG guard. | **Leak:** `M` is allowed to run `get_business_overview` and `compare_sales_periods`, both of which return `owner_withdrawals` & `available_cash` via `report.service.js:341,343`. `AssistantPage.jsx:25,503` advertises `"Available cash & balance"` prompt to `M`. |

---

## 4. Existing Security Test Results & Coverage Gap Analysis

*(Note: During this strictly read-only Phase 1 audit, test files were inspected statically; no test suite was executed that writes to `wube_db_test`. Note also from the last Phase 1 prerequisite run, backend tests reached `60/60` passing across `17` suites, leaving some `rbac_*` rows from `online-security-rbac.test.js` active due to incomplete user cleanup in that test file.)*

### Security Requirement Coverage Matrix (`backend/tests/*.test.js`)

| Security Requirement | Current Automated Coverage | Exact Gaps Not Yet Covered |
|---|---|---|
| **1. Unauthenticated access returns `401`** | Covered only for `GET /api/auth/profile` & deactivated JWT (`phase1-gate.test.js:64-104`). | **Missing 401 tests** across `/auth/users`, `/auth/me`, `/reports/*`, `/expenses/*`, `/withdrawals/*`, `/purchases/*`, `/stock/*`, `/retailers/*`, `/sales/*`, `/payments`, `/online/*`, `/chapa/initialize`, `/chapa/verify/:txRef`, `/assistant/*`, `/catalogue/products`. |
| **2. Staff cannot access admin-only APIs** | Partial: `delivery-and-gemini-ui.test.js` (`S` 403 on `/online/drivers`), `company-driver-assignment.test.js` (`S` 403 on `/deliveries/:id/assign`), `order-requests-and-messages.test.js` (`S` 403 on `/online/requests`, `customer_message`), `gemini-assistant.test.js` (`S` 403 on financial AI tools). | **Missing 403 tests** for `staff` on: `/auth/users*`, `/reports/*`, `/expenses/*`, `/withdrawals/*`, `POST/PUT/DELETE /products*` & `/catalogue/*`, `POST/PUT/DELETE /suppliers*` & `/analytics`, `POST /purchases/:id/void`, `POST /sales/:id/void`, `POST /stock/damages/:id/{approve,reject}`, `PUT /stock/packaging-conversions/:id`, `PUT/approve/toggle /retailers*`, `/online/orders/:id/{request-correction,approve-correction,final-cancel,refund-status}`, and HTTP `authorize_credit: true` on `POST /sales/checkout` & `POST /sales/quick`. |
| **3. Manager cannot manage users** | **Not tested.** Only tested: `M` 403 on `/products` price edits, `/catalogue/brands`, `/delivery-rates/zones`, `/deliveries/:id/assign`, `/drivers/:id/provision`, `/refund-status`, `PUT /retailers/:id` `credit_limit`/`is_active`, and 3 AI cash tools. | **Missing tests** for `manager` `403` on `GET /api/auth/users` (currently returns `200`!), `POST /api/auth/users`, `PUT /api/auth/users/:id`, plus `/withdrawals/*`, `POST /expenses/:id/void`, `POST /reports/close-month`, `POST /retailers/:id/approve`, `PATCH /retailers/:id/toggle-status`, `/catalogue/categories*`, and `authorize_credit: true`. |
| **4. Retailers cannot access another retailer's records** | Covered: cross-retailer `403` on `/chapa/initialize`, `confirm-delivery`, `/orders/:id/requests`, `/reviews`, and `404` on `GET /online/orders/:id`. | **Missing tests** for cross-retailer `403/404` on `GET /api/chapa/verify/:txRef`, `POST /api/online/orders/:id/cancel`, `PUT /api/online/orders/:id/correct`, `GET /api/online/orders` list scoping, and `403` on ERP routes not yet checked (`/expenses`, `/withdrawals`, `/reports/*`, `/auth/users*`, `/stock/damages`). |
| **5. Seid cannot access Biniyam's assigned deliveries** | Covered: `GET /online/deliveries` scoping & `403` on `GET /online/deliveries/order/:saleId` (`company-driver-assignment.test.js`, `online-security-rbac.test.js`). | **Missing tests** for Seid calling `PATCH /online/deliveries/:id/status` or `POST /online/deliveries/:id/delivered` on **Biniyam's order**, pickup orders, or unassigned orders, plus attempting disallowed statuses (`confirmed`, `cancelled`) or `customer_message`. |
| **6. Biniyam cannot access Seid's assigned deliveries** | Covered for list scoping (`company-driver-assignment.test.js:386-390`). | **Missing symmetrical tests** for Biniyam calling `GET /deliveries/order/:saleId`, `PATCH /:id/status`, or `POST /:id/delivered` on **Seid's order**. |
| **7. Drivers cannot modify payment or product prices** | Covered: `PUT /api/products/:id` -> `403`; `403` on `/payments`, `/reports/overview`, `/catalogue/products/:id/price-history` (`company-driver-assignment.test.js`, `pre-gemini-readiness.test.js`, `delivery-and-gemini-ui.test.js`). | **Missing & Broken:** (a) **Price/Payment Read Leak:** No test asserts `driver` cannot *read* `unit_price`, `total`, `delivery_fee`, `payment_status`, or `chapa_attempts` on `/online/deliveries*` or `PUT /catalogue/products/:id` / `PATCH /orders/:id/refund-status` (`403`); (b) No test checks `driver` `403` on `/chapa/initialize`, `/chapa/verify`, `/online/orders/:id/*`, `/delivery-rates` mutations, `/expenses`, `/withdrawals`, `/auth/users*`. |
| **8. Frontend route restrictions cannot be bypassed via direct API calls** | Implicit in service/route tests for `retailer`/`driver` against 12 ERP endpoints. | **Critical Bypasses Found Today:** Calling backend directly bypasses UI-only guards for: `GET /auth/users` (`manager`), `POST /sales/quick` custom price (`staff`), `GET /online/deliveries*` price/payment fields (`driver`), `GET /stock/kpis`, `/by-batch`, `/damages*`, `/purchases` cost prices (`staff`), `GET /reports/cash-flow` & `/balance` vs AI parity (`manager`), and `PATCH /online/deliveries/:id/status` cancelling delivery without voiding sale (`manager`). |

---

## 5. Consolidated Missing or Incorrect Permissions

### High / Critical Permission & Security Findings
1. **Manager can read all users (`GET /api/auth/users`)** — `backend/routes/auth.routes.js:49` grants `authorize('admin', 'manager')`, exposing all usernames, emails, phones, roles, and active status of admins, drivers, retailers, and staff even though Managers must not manage users.
2. **Driver delivery payloads expose monetary & payment data** — `backend/services/online.service.js:979-980, 996-998, 1083, 1093-1099` returns product unit prices, line totals, subtotals, delivery fees, order totals, payment status, `amount_paid`, and Chapa transaction details in `/api/online/deliveries` and `/api/online/deliveries/order/:saleId` for role `driver`. Additionally, `GET /api/products`, `/api/catalogue/products`, `/api/online/catalog`, and `/api/catalogue/delivery-rates` remain readable by `driver`.
3. **No Password Change, Temporary Password Forced Rotation, or JWT Revocation on Reset** — No backend endpoint or `users` schema support exists for user self-service password change or admin-issued temporary passwords with forced rotation (`must_change_password`), and resetting a password does not revoke active 8h JWTs.
4. **Staff can pass arbitrary selling price on `POST /api/sales/quick`** — `backend/routes/sale.routes.js:9` and `backend/controllers/sale.controller.js:116` allow `staff` (and `manager`) to submit any `price` payload value for quick sales, bypassing Admin-only selling-price governance.
5. **No Global Frontend `401` Session Expiry Handling** — `frontend/src/services/api.service.js:3-14` (`authFetch`) and `auth.service.js` ignore HTTP `401`, leaving deactivated or expired-token sessions stuck in broken UI states until hard reload.

### Medium Permission, Policy & UI-vs-Backend Mismatches
6. **Admin Users Page (`UsersPage.jsx`) Incomplete & Driver-Conflicting** — Missing Edit User, Role Edit, and Password Reset UI (despite `editId` stub and backend support), allows creating arbitrary `'driver'` users disconnected from `company_drivers`, and lacks `username`/`phone` columns.
7. **Manager AI vs REST Cash-Flow Inconsistency & Leakage** — `manager` is blocked from AI cash-flow/withdrawal tools (`assistantTools.service.js:51-69`), yet can retrieve `owner_withdrawals` and `available_cash` via AI `get_business_overview`/`compare_sales_periods` (`report.service.js:341,343`) and directly via `GET /api/reports/cash-flow` and `/balance` (`report.routes.js:19-20`).
8. **Manager can modify/soft-delete products via `/api/products/:id` vs `/api/catalogue/products/:id`** — `PUT/DELETE /api/products/:id` allow `manager` (`product.routes.js:15-16`), conflicting with `PUT /api/catalogue/products/:id` (`authorize('admin')`, `catalogue.routes.js:27`). Meanwhile `ProductForm.jsx:310-336` makes selling `price` required, causing a guaranteed 403 for Managers on `/admin/products/new` and `:id/edit`.
9. **Extensive UI-Only Action Exposure (Buttons Visible, Backend Returns 403):**
   - `ProductsPage.jsx:196, 540-557`: Shows `+ Add Product`, `Edit`, `Activate/Deactivate` to `staff`.
   - `StockPage.jsx:1134-1145`: Shows pending damage `Approve` and `Reject` buttons to `staff`.
   - `SalesPage.jsx:254-258` & `PurchasesPage.jsx:249-256`: Show `Void Sale` / `Void Purchase` to `staff`.
   - `DynamicPurchaseForm.jsx:873, 1181` & `SuppliersPage.jsx:335-404`: Show `+ Add New Supplier`, inline product creation, `Edit`, and supplier analytics to `staff`.
   - `RetailersPage.jsx:477-526` & `RetailerDetailPage.jsx:208-634`: Show `Active/Suspended` toggle and `Credit` approval modal to `manager` & `staff`, and `Edit Details` to `staff`.
   - `ExpensesPage.jsx:661-670`: Shows `Void Reversal` button to `manager`.
   - `ReportsPage.jsx:151, 975`: Shows `Close Month` button to `manager`.
   - `AssistantPage.jsx:25, 503`: Advertises `"Available cash & balance"` prompt to `manager`.
10. **Staff Exposure to Cost Prices, Purchase Debt, and Balances** — `staff` has access to purchase unit costs, `/purchases/balance`, `/sales/balance`, `/stock/kpis`, `/stock/by-batch`, `/stock/damages*` values, and `/retailers/:id/analytics`, plus creating supplier payments (`/purchases/supplier-payments`) and retailers (`POST /retailers`), exceeding typical daily operational scope unless explicitly desired.
11. **Manager Delivery Cancel Bypass** — `PATCH /api/online/deliveries/:id/status` permits `manager` to transition `deliveries.status` to `'cancelled'` without running `finalCancelOrder` (leaving `sales.status = 'completed'` and stock un-restored).
12. **Inactive Retailer Check Missing in `authenticate` & `chapa.initialize`** — A suspended retailer (`retailers.is_active = false`, `users.is_active = true`) can still read orders/cart and initialize Chapa until `placeOnlineOrder`.

### Low / Hygiene Findings
13. **Deactivated vs Bad Password Enumeration (`auth.service.js:27-34`)** — `login()` checks `!user.is_active` before verifying password.
14. **`AuthContext.jsx:26` Token Fallback Typo** — Reads `decoded.user_id` instead of `decoded.userId`.
15. **`auth.service.js:108` Audit Attribution** — `createUser` logs `audit_log.user_id = createdUser.user_id` instead of admin `req.user.user_id`; `updateUser` omits email normalization and driver unlinking when role changes off `driver`.
16. **Test Residue (`wube_db_test`)** — 75 active leftover test user rows (`rbac_*@test.local`, `wf_*`, `bv_*`) remain in `wube_db_test.users`.
17. **Dead Code** — Unused `'owner'` role checks (`POSPage.jsx:41`, `DamagesPage.jsx:39`, `sale.service.js:20`), unrouted `StorePage.jsx`, missing `Driver Dashboard` link in public `Header.jsx`, and JSONP callback on `GET /chapa/callback`.

---

## 6. Official Company Driver Account Status (`wube_db_test`)

Inspected `company_drivers` joined with `users`:

| `company_driver_id` | Full Name | Suggested Username | Phone | Vehicle Label | Active | Linked `user_id` | Login Account Provisioned? |
|---:|---|---|---|---|---|---|---|
| `1` | `Seid` | `seid_driver` | `0911223322` | `Company Car 1` | `true` | `NULL` | **No** (`has_real_login_account: false`) |
| `2` | `Biniyam` | `biniyam_driver` | `0988776655` | `Company Car 2` | `true` | `NULL` | **No** (`has_real_login_account: false`) |

- **Current Driver Assignment & Provisioning Workflow (`online.service.js` & `DeliveriesPage.jsx`):**
  - Admin can already assign Seid or Biniyam on `/admin/deliveries` (which creates/links an unprovisioned `!LOCKED!` FK user record if needed, with **no hardcoded password**).
  - Driver login credentials for Seid and Biniyam can be safely provisioned later via Admin **`POST /api/online/drivers/:id/provision`** (or the **`Create Login Account`** button in `/admin/deliveries`), which requires a valid email and >= 8-char password (bcrypt cost 12) and activates `users` + links `company_drivers.user_id`.
- **Conflict to Resolve:**
  - `UsersPage.jsx` allows creating arbitrary `role='driver'` accounts that `/admin/deliveries` ignores, and has no password-reset UI once `Seid` or `Biniyam` is provisioned (while `/admin/deliveries` replaces the button with a static `Login Ready` badge).
  - All `18` currently active `users` rows with `role = 'driver'` are leftover `rbac_driver_A/B*@test.local` automated test accounts lacking bcrypt hashes.

---

## 7. Proposed Manager & Staff QA Accounts + Password Lifecycle Design

### 7.1 Account Collision Check (`wube_db_test`)
- `manager.qa@wube.test`: **Does not exist** (ready for creation after approval).
- `staff.qa@wube.test`: **Does not exist** (ready for creation after approval).
- Neither account has been created yet (strictly read-only audit).

### 7.2 Proposed Account Specifications (Pending Approval)

| Email | Username | Full Name | Role | Intended Purpose |
|---|---|---|---|---|
| `manager.qa@wube.test` | `manager.qa` | `QA Operations Manager` | `manager` | Phase 2 realistic Manager workflow & permission boundary QA |
| `staff.qa@wube.test` | `staff.qa` | `QA Counter Staff` | `staff` | Phase 2 realistic Staff daily operations & restriction QA |

### 7.3 Secure Temporary Password & Forced Password Change Architecture
Because the current codebase has **no self-service password change endpoint and no `must_change_password` enforcement**, here is how temporary credentials and forced first-login password rotation should be implemented safely upon approval:

1. **Migration (`041_user_password_lifecycle.sql` on `wube_db_test` only, with rollback + pre-change backup):**
   - Add to `users`:
     - `must_change_password BOOLEAN NOT NULL DEFAULT false`
     - `password_changed_at TIMESTAMPTZ NULL`
     - `token_version INTEGER NOT NULL DEFAULT 1`
2. **Secure Temporary Password Generation:**
   - Generate one-time temporary passwords at creation/reset time using `crypto.randomBytes` (minimum 12–16 chars, mixed character classes), **never** hardcoded in code or migrations, hashed immediately with `bcrypt.hash(tempPassword, 12)`, and set `must_change_password = true`.
   - Present the generated temporary password **once** to Admin in the creation/reset response (or CLI stdout during QA provisioning — never written to source files or reports).
3. **Forced First-Login Password Change Enforcement (Backend + Frontend):**
   - **Backend `auth.service.login`**: Still validates temporary password and issues JWT (`{ userId, role, tv: user.token_version }`), returning `user: { ..., must_change_password }`.
   - **Backend `authenticate` middleware**: Loads `must_change_password` and `token_version` from `users`.
     - If `Number(decoded.tv || 0) !== Number(user.token_version || 1)` -> reject `401 UNAUTHENTICATED` (invalidates old tokens whenever password is changed or reset).
     - If `user.must_change_password === true`, block **every** protected API route with `403 PASSWORD_CHANGE_REQUIRED` **except** `GET /api/auth/me`, `GET /api/auth/profile`, and `POST /api/auth/change-password`.
   - **Backend `POST /api/auth/change-password`** (`authenticate`, rate-limited):
     - Zod `.strict()` validates `{ current_password, new_password }` (`new_password >= 8`, must differ from `current_password`).
     - Verifies `current_password` via `bcrypt.compare`, hashes `new_password` (cost 12), sets `must_change_password = false`, `password_changed_at = NOW()`, increments `token_version = token_version + 1`, logs `PASSWORD_CHANGED` in `audit_log` (without passwords), and returns a fresh JWT (`token_version` updated) + updated user object.
   - **Frontend Gate & UI:**
     - `PrivateRoute.jsx` checks `user?.must_change_password`: if true, forces redirect/modal to a dedicated **`/change-password`** view (allowing only password update or Logout) before entering `/admin`, `/driver/dashboard`, or `/products`.
     - `AdminLayout.jsx` / `Header.jsx` also adds a **Change Password** button/modal for voluntary password rotation by any signed-in user.

---

## 8. Recommended Fixes (Ordered by Severity)

| Priority | Severity | Area | Recommendation |
|---|---|---|---|
| **P0** | **Critical** | Driver Data Isolation | Strip `subtotal`, `delivery_fee`, `total`, `payment_status`, `amount_paid`, `unit_price`, `line_total`, `chapa_*`, and payment `audit_log` details from `getDeliveries` and `getDeliveryOrderDetail` when `actorUser.role === 'driver'`. Block `driver` from `/api/products`, `/api/catalogue/products`, `/api/online/catalog`, and `/api/catalogue/delivery-rates` (or verify driver UI never depends on them). |
| **P0** | **Critical** | Password Lifecycle & Revocation | Implement Migration `041` (`must_change_password`, `password_changed_at`, `token_version`), `POST /api/auth/change-password`, `authenticate` gate enforcing `must_change_password` and `token_version`, and global `401` auto-logout + `/change-password` route in frontend (`api.service.js`, `AuthContext.jsx`, `PrivateRoute.jsx`). |
| **P1** | **High** | Manager User Mgmt Leak | Restrict `GET /api/auth/users` (`backend/routes/auth.routes.js:49`) strictly to `authorize('admin')` (confirm no other UI screen calls it for Managers). Update `UsersPage.jsx` with Edit User, Role Edit, Reset Password (with optional temporary password + force-change flag), `username`/`phone` columns, and protection against creating unlinked rogue `driver` accounts. |
| **P1** | **High** | Staff Quick-Sale Price Tampering | Enforce DB product lookup for `POST /api/sales/quick` (or restrict price overrides strictly to `admin`) so `staff` cannot submit arbitrary selling prices (`sale.controller.js:116`, `sale.routes.js:9`). |
| **P1** | **High** | Missing RBAC Tests (8 Core Vectors) | Expand backend tests (`npm test`) to assert: (1) unauthenticated `401` across all protected routes, (2) `staff` `403` on admin/manager routes & `authorize_credit`, (3) `manager` `403` on `/auth/users*`, `/withdrawals`, `/close-month`, `/expenses/:id/void`, `/retailers/:id/approve|toggle`, (4) cross-retailer `403/404` on `/chapa/verify`, `orders/:id/cancel|correct`, (5) symmetrical Seid <-> Biniyam `403` on status/delivered/detail, (6) driver `403` + stripped pricing/payment fields on `/deliveries*`, `/products*`, `/chapa/*`. |
| **P2** | **Medium** | Staff Financial Scope & UI Sync | Decide and align policy on whether `staff` may view cost prices (`/stock/kpis`, `/by-batch`, `/damages*`, `/purchases`), `/sales/balance`, `/purchases/balance`, or create supplier payments (`purchase.routes.js:15,19`) and retailers (`retailer.routes.js:16`). Clean up all UI buttons rendered without role guards (`ProductsPage`, `ProductForm`, `StockPage`, `SalesPage`, `PurchasesPage`, `DynamicPurchaseForm`, `SuppliersPage`, `RetailersPage`, `RetailerDetailPage`, `ExpensesPage`, `ReportsPage`, `AssistantPage`). |
| **P2** | **Medium** | Manager Cash/Product/Delivery Alignment | Align `manager` access between `/api/reports/{cash-flow, balance, overview}` and AI `get_business_overview` vs blocked `get_cash_flow`/`get_owner_withdrawals`. Align `PUT/DELETE /api/products/:id` vs `PUT /api/catalogue/products/:id` (`ProductForm.jsx` shouldn't force `price` when Manager edits/creates metadata if metadata editing is allowed). Prevent `manager` from cancelling paid deliveries via `PATCH /deliveries/:id/status` without `finalCancelOrder`. |
| **P2** | **Medium** | Retailer Active Status Enforcement | Check `retailers.is_active` inside `authenticate` (for `retailer`) and `chapa.service.initializePayment` so suspended retailers cannot access cart/orders or initiate payments. Filter `getRetailerOrders` by `s.is_online = true` (or verify intentionality). |
| **P3** | **Low** | Auth Hygiene & Test Cleanup | Pin `algorithms: ['HS256']` in `jwt.verify`; check password before `is_active` in `login` or unify error message; fix `AuthContext.jsx:26` (`decoded.userId`); fix `audit_log.user_id` on `createUser` and email lowercasing/driver unlinking on `updateUser`; set `skipSuccessfulRequests: true` (or higher safe threshold with failed-attempt keying) if multi-role switching hits `loginLimiter`; deactivate the 75 leftover `rbac_*`/`wf_*`/`bv_*` active test users in `wube_db_test`. |

---

## 9. Exact Next Implementation Steps (Awaiting Approval)

Do **not** run any writes yet. Once you review and approve this audit:

1. **Back up `wube_db_test`** via `pg_dump` before any database writes.
2. **Apply Migration `041`** on `wube_db_test` only (`must_change_password`, `password_changed_at`, `token_version` on `users`, plus corresponding rollback script `041_rollback.sql`). Also clean up orphaned active `rbac_*@test.local` / stale QA accounts in `wube_db_test`.
3. **Harden Backend Auth & RBAC:**
   - Restrict `GET /api/auth/users` to `admin` only; fix `createUser` audit attribution & `updateUser` normalization.
   - Add `POST /api/auth/change-password`, enforce `must_change_password` & `token_version` in `authenticate`, and check `retailers.is_active` where needed.
   - Strip all pricing/payment/Chapa fields from driver views (`online.service.js`) and block `driver` from internal/product price listing endpoints (`GET /api/catalogue/products`, `/api/online/catalog`, etc.).
   - Lock down `POST /api/sales/quick` pricing & resolve Manager/Staff permission mismatches (`reports` cash flow vs AI, `deliveries/status` `'cancelled'`, and staff financial endpoints per your preference).
4. **Update Frontend Role Guards, Global `401`, `/change-password`, & `UsersPage.jsx`:**
   - Add global `401` handling in `api.service.js` / `AuthContext.jsx`, fix `decoded.userId`, add `ChangePassword` flow and forced-change gate in `PrivateRoute.jsx`.
   - Fix `UsersPage.jsx` (Edit user, Edit role, Reset/Set temporary password with forced rotation, show `username`/`phone`, prevent unlinked fake `driver` creation) and align role visibility across all flagged admin pages (`ProductsPage`, `ProductForm`, `StockPage`, `SalesPage`, `PurchasesPage`, `DynamicPurchaseForm`, `SuppliersPage`, `RetailersPage`, `RetailerDetailPage`, `ExpensesPage`, `ReportsPage`, `AssistantPage`).
5. **Provision Approved QA & Driver Accounts on `wube_db_test`:**
   - Create `manager.qa@wube.test` (`manager`) and `staff.qa@wube.test` (`staff`) using CSPRNG temporary passwords with `must_change_password = true`.
   - Provision/verify Seid (`seid_driver`) and Biniyam (`biniyam_driver`) login accounts cleanly if approved for driver testing.
6. **Add & Run Expanded Automated Security Tests + Live Browser Verification:**
   - Write & execute comprehensive RBAC tests covering all 8 security scenarios (`npm test`, frontend unit tests, ESLint, Vite build) and verify login + forced password change + role boundaries across all 5 roles in desktop and mobile browser sessions on `wube_db_test`.
