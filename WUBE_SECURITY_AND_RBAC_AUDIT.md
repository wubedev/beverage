# Wube Beverage — Complete Security, Route & RBAC Audit (Read-Only)

**Audit Date:** 2026-12-03  
**Scope:** Strict read-only inspection of `backend/server.js`, all 16 route files in `backend/routes/*.js`, controllers, services, auth/error middleware, PostgreSQL schema/roles (`wube_db_test` & `wube_db`), `frontend/src/App.jsx`, `AdminLayout.jsx`, `Header.jsx`, `PrivateRoute.jsx`, `tokenUtils.js`, `sw.js`, `.env` key layout, and `npm audit`.  
**No files, environment variables, database records, or permissions were modified during this audit.**

---

## 1. Executive Security Summary

Wube Beverage has a solid foundational backend security posture compared to typical early-stage apps:
- Parameterized SQL queries (`$1..$n`) are used consistently across backend services; no string-interpolated user-input SQL injection was observed.
- JWT authentication (`backend/middleware/auth.middleware.js`) reloads active user status and `retailer_id` from PostgreSQL on every request, blocking deactivated accounts immediately.
- PostgreSQL runtime connections run under the non-superuser role `wube_user` (`rolsuper: false, rolcreaterole: false, rolcanlogin: true`).
- Chapa checkout prices, delivery fees, and minor-unit amounts (santim) are derived exclusively server-side (`chapa.controller.js:18-25` `.strict()` rejects client `amount`); Chapa webhooks fail closed (`503 WEBHOOK_NOT_CONFIGURED`) when secrets are unset and use timing-safe HMAC-SHA256 verification on `req.rawBody` (`server.js:43-50`, `chapa.service.js:69-117`).
- Gemini AI tools enforce strict role allowlists, Zod `.strict()` schemas, and PostgreSQL `BEGIN READ ONLY` transactions.

However, direct code and environment inspection identified **0 Critical**, **3 High**, **7 Medium**, **5 Low**, and **4 Informational** security/RBAC findings—most notably **Stored XSS via unvalidated `damage_reports.evidence_url` combined with JWT storage in `localStorage`**, **unconditional wildcard `localhost:*` CORS regardless of `NODE_ENV`**, **`manager` privilege escalation over retailer `credit_limit`/`is_active` via `PUT /api/retailers/:id`**, **CSV formula injection in report exports**, **frontend sidebar/route RBAC leaks**, and **missing `CHAPA_WEBHOOK_SECRET` in `backend/.env`**.

| Severity | Count | Highlights |
|---|---:|---|
| **CRITICAL** | 0 | None (no unauthenticated auth bypass, SQLi, or RCE observed) |
| **HIGH** | 3 | Stored XSS via `evidence_url` + `localStorage` JWT; unconditional `localhost:*` CORS (`credentials: true`); `manager` modifying retailer `credit_limit` & `is_active` |
| **MEDIUM** | 7 | Unthrottled `/api/auth/register`; missing `trust proxy`; `manager` setting initial product prices; CSV formula injection; unvalidated `image_url`; frontend admin sidebar/route gaps; REST vs AI Assistant `owner_withdrawals` & `unit_cost` inconsistency |
| **LOW** | 5 | Unauthenticated Chapa `GET /callback` probing & JSONP; empty `PUT /api/suppliers/:id` causing 500 & loose `parseId`/pagination checks; admin self-deactivation; self-approval of damage reports; ghost `'owner'` role refs & broken `is_online_order` query |
| **INFORMATIONAL** | 4 | `staff` auto-creating products via purchases & linking `user_id`; Chapa live mode hard-blocked (`503`); verbose supplier error logging; `sw.js` missing explicit exclusion for `/api/online`, `/api/chapa`, `/api/assistant` |

---

## 2. Detailed Security & RBAC Findings

### CRITICAL
None observed that allow unauthenticated remote code execution, SQL injection, or direct authentication/payment bypass.

---

### HIGH

#### H-01: Stored XSS via Unvalidated `damage_reports.evidence_url` + JWT in `localStorage`
- **Files & Lines:**
  - `backend/controllers/stock.controller.js:121` (`evidence_url: z.string().optional().nullable()`)
  - `frontend/src/pages/admin/DamagesPage.jsx:1142` (`<a href={selectedReport.evidence_url} target="_blank" rel="noreferrer">`)
  - `frontend/src/utils/tokenUtils.js:6-15` (stores `wube_token` JWT in `window.localStorage`)
- **Affected Endpoint / Role:** `POST /api/stock/damages` (`staff`, `manager`, `admin`) -> executes when `admin` or `manager` views and clicks the evidence link in `/admin/damages`.
- **Impact:** A malicious or compromised `staff` account can submit `evidence_url: "javascript:..."`. Clicking the rendered `<a>` link executes arbitrary JavaScript in the admin's browser origin with full read access to `localStorage.wube_token`, enabling admin account takeover.
- **Recommended Fix:** Enforce `https://` / `http://` protocol validation in Zod on `damageSchema` (`z.string().url().refine(u => /^https?:\/\//i.test(u))`) and verify `^https?://` in `DamagesPage.jsx` before rendering an `href`. Long-term, migrate JWT storage from `localStorage` to `HttpOnly; Secure; SameSite=Lax` cookies.

#### H-02: CORS Unconditionally Whitelists Any `http://localhost:<port>` Origin in Production (`credentials: true`)
- **File & Line:** `backend/server.js:27-39` (specifically lines 31-32: `if (/^http:\/\/localhost:\d+$/.test(origin)) return callback(null, true);`)
- **Affected Endpoint / Role:** All `/api/*` endpoints.
- **Impact:** Because the regex has no `process.env.NODE_ENV !== 'production'` guard, production deployments still allow cross-origin credentialed requests from any locally running service or page on `http://localhost:*`.
- **Recommended Fix:** Gate `/^http:\/\/localhost:\d+$/` behind `process.env.NODE_ENV !== 'production'` (and avoid leaving `NODE_ENV=test` or `development` active in production).

#### H-03: RBAC Privilege Escalation — `manager` Can Modify Retailer `credit_limit` & `is_active` via `PUT /api/retailers/:id`
- **Files & Lines:**
  - `backend/routes/retailer.routes.js:17-19` (`PUT /:id` allows `'admin', 'manager'`, while `PATCH /:id/toggle-status` and `POST /:id/approve` allow `'admin'` only)
  - `backend/controllers/retailer.controller.js:28-35` (`updateSchema` permits `credit_limit` and `is_active`)
  - `backend/services/retailer.service.js:244-245`
- **Affected Endpoint / Role:** `PUT /api/retailers/:id` (`manager`).
- **Impact:** A `manager` can alter a retailer's `credit_limit` or reactivate/deactivate accounts directly through `PUT /api/retailers/:id`, completely bypassing the `admin`-only restrictions on `/approve` and `/toggle-status`.
- **Recommended Fix:** Restrict `credit_limit` and `is_active` mutations inside `retailer.controller.js` / `retailer.service.js` to `req.user.role === 'admin'` (matching the pattern used for product prices in `product.controller.js:92`), returning `403 FORBIDDEN` if a `manager` supplies them.

---

### MEDIUM

#### M-01: Missing Rate Limiting on Public Registration (`POST /api/auth/register`)
- **Files & Lines:** `backend/routes/auth.routes.js:27`, `backend/controllers/auth.controller.js:47-62`
- **Affected Endpoint / Role:** `POST /api/auth/register` (Unauthenticated).
- **Impact:** Unlike `/api/login` and `/api/auth/login` (which enforce `loginLimiter` at 5 requests / 15 min), `/api/auth/register` is unthrottled. Attackers can flood the `users` and `retailers` tables with spam accounts or enumerate existing emails/usernames via PostgreSQL `23505` (`409 DUPLICATE`) responses.
- **Recommended Fix:** Apply a strict IP-based registration rate limiter (e.g., 5–10 requests/hour) and normalize email casing consistently on registration and login.

#### M-02: Missing `trust proxy` Setting for Reverse-Proxied Rate Limiters
- **Files & Lines:** `backend/server.js` (absent), `backend/routes/auth.routes.js:11`, `backend/routes/online.routes.js:10`, `backend/routes/chapa.routes.js:10`
- **Affected Endpoint / Role:** Rate-limited routes (`/login`, `/api/online/*`, `/api/chapa/*`).
- **Impact:** Behind a reverse proxy (Nginx, Render, Cloudflare, etc.), `express-rate-limit` falls back to `req.socket.remoteAddress`, causing all legitimate users to share one IP bucket (mass false-positive `429` lockouts) or making IP throttling bypassable.
- **Recommended Fix:** Configure `app.set('trust proxy', 1)` (matching exact reverse-proxy hop count) when deploying behind a proxy.

#### M-03: `manager` Can Set Arbitrary Initial Selling Prices via `POST` While Blocked on `PUT`
- **Files & Lines:**
  - `backend/routes/catalogue.routes.js:26-27` (`POST /api/catalogue/products` allows `admin, manager`; `PUT` allows `admin` only)
  - `backend/controllers/catalogue.controller.js:47` (accepts `unit_price` on `POST`)
  - `backend/routes/product.routes.js:14-15`, `backend/controllers/product.controller.js:30, 92`
- **Affected Endpoint / Role:** `POST /api/products` and `POST /api/catalogue/products` (`manager`).
- **Impact:** `PUT /api/products/:id` (`product.controller.js:92`) explicitly enforces `"Only admin users can edit product selling prices"`, and `PUT /api/catalogue/products/:id` is `admin`-only. Yet both `POST` endpoints allow `manager` to set an arbitrary initial selling price, and `POST /api/catalogue/products` bypasses `product.service.js` category-size validation.
- **Recommended Fix:** Block non-admin callers from setting `price`/`unit_price` on `POST` as well (or restrict product creation endpoints to `admin`), and unify product creation validation.

#### M-04: CSV Formula Injection in Report Exports
- **File & Line:** `backend/controllers/report.controller.js:191-197`
- **Affected Endpoint / Role:** `GET /api/reports/export/:report` (`admin`, `manager`, `owner`).
- **Impact:** `exportCsv` escapes commas and quotes, but does not neutralize values beginning with `=`, `+`, `-`, `@`, `\t`, or `\r`. Malicious retailer names, product names, or notes can trigger spreadsheet formula execution when opened in Excel or LibreOffice.
- **Recommended Fix:** Prefix any cell matching `/^[=+\-@\t\r]/` with a leading `'` before CSV quoting.

#### M-05: Unvalidated `image_url` Scheme on Product Creation & Update
- **Files & Lines:** `backend/controllers/product.controller.js:31, 43` (`z.string().trim().nullable().optional()`), `frontend/src/utils/productImages.js:123-126`
- **Affected Endpoint / Role:** `POST/PUT /api/products` (`admin`, `manager`) -> rendered publicly on `/products`.
- **Impact:** Accepts non-HTTP schemes or arbitrary external tracking URLs without protocol validation.
- **Recommended Fix:** Restrict `image_url` to `^https?://` or safe relative `/assets/` paths.

#### M-06: Frontend Admin Route & Sidebar RBAC Gaps
- **Files & Lines:** `frontend/src/App.jsx:88-122`, `frontend/src/components/layout/AdminLayout.jsx:5-23`
- **Affected Roles:** `driver`, `staff`, `manager`.
- **Impact:** Backend authorization still rejects unauthorized API calls with `403`, **but** in the frontend:
  1. Only `/admin/assistant` has a nested `<PrivateRoute>`. Admin-only routes (`/admin/users`, `/admin/withdrawals`, `/admin/delivery-rates`) and manager/admin routes (`/admin/reports`, `/admin/expenses`, `/admin/products/new`) are directly navigable via URL by `driver` and `staff`.
  2. `AdminLayout.jsx:6-17` omits `roles` filtering on 11 sidebar links (`Dashboard`, `POS`, `Sales`, `Purchases`, `Stock`, `Products`, `Add Product`, `Suppliers`, `Retailers`, `Expenses`, `Reports`), displaying ERP links to `driver` and management links to `staff`—resulting in broken `403` views when clicked.
- **Recommended Fix:** Add per-route `<PrivateRoute roles={[...]}>` guards in `App.jsx` and explicit `roles` arrays on all 17 nav entries in `AdminLayout.jsx` matching backend RBAC.

#### M-07: Inconsistent Access to `owner_withdrawals` & Stock Valuation (`unit_cost`) Across REST vs AI Assistant
- **Files & Lines:**
  - `backend/routes/withdrawal.routes.js:9` (`authorize('admin')`) vs `backend/routes/report.routes.js:12, 19` (`authorize('admin', 'manager', 'owner')`) and `backend/services/report.service.js:567, 620`
  - `backend/routes/stock.routes.js:9, 11` (`authorize('admin', 'manager', 'staff')`) vs `backend/services/assistantTools.service.js:358, 410, 433`
- **Affected Roles:** `manager`, `staff`.
- **Impact:** `manager` is blocked from `/api/withdrawals` and AI `get_owner_withdrawals`/`get_cash_flow`, yet can read `owner_withdrawals` totals via `GET /api/reports/financial-statement` and `GET /api/reports/cash-flow`. Similarly, `staff` is scrubbed of `unit_cost`/`batch_value` in AI Assistant tools, yet receives raw `unit_cost` and `sellable_inventory_value` from `GET /api/stock/by-batch` and `GET /api/stock/kpis` (and `POST /api/purchases` allows `staff`).
- **Recommended Fix:** Decide whether `staff` should see supplier unit costs and whether `manager` should see owner withdrawal totals, and enforce one consistent policy across REST and AI Assistant endpoints.

---

### LOW

#### L-01: Unauthenticated Chapa `GET /api/chapa/callback` Probe & JSONP Surface
- **Files & Lines:** `backend/routes/chapa.routes.js:22`, `backend/controllers/chapa.controller.js:63-81`, `backend/services/chapa.service.js:38-44`
- **Impact:** `GET /api/chapa/callback` is unauthenticated (30 req/min rate limit) and accepts `?callback=` JSONP while verifying any supplied `tx_ref`. Because `WB{saleId}_{hex}` is capped at 20 chars, randomness shrinks to 4 hex chars if `sale_id` reaches large integers.
- **Recommended Fix:** Remove `res.jsonp(payload)` if JSONP is unused, and ensure `chapaWebhook` `POST /webhook` + `POST /callback` also enforce rate limiting.

#### L-02: Input Validation & Edge Errors (500 on Empty `PUT /api/suppliers/:id`, Unbounded Limits, Missing `.strict()`)
- **Files & Lines:**
  - `backend/services/supplier.service.js:194-208`: Sending `{}` produces invalid SQL `UPDATE suppliers SET  WHERE ...`, returning `500 INTERNAL_ERROR`.
  - `backend/controllers/catalogue.controller.js:93-97`, `purchase.controller.js:49-53`, `retailer.controller.js:7-11`, `sale.controller.js:7-11`, `stock.controller.js:7-11`, `supplier.controller.js:24-28`: `parseId` checks `isNaN(id)` without `id <= 0` (unlike `online.controller.js:20`).
  - `backend/controllers/stock.controller.js:70, 106` & `report.controller.js:87, 122`: Unbounded `limit`/`n` query parameters; `from`/`to` dates are passed to PostgreSQL without regex validation (triggering `22P02` -> 400).
  - `backend/controllers/product.controller.js`, `sale.controller.js` (`quickSaleSchema`, `salePaymentSchema`), `purchase.controller.js` (`purchasePaymentSchema`): Missing `.strict()` on Zod schemas.
- **Recommended Fix:** Reject empty update objects with `400 BAD_INPUT`, require positive integer IDs (`id > 0`), cap pagination `limit` (`<= 200`), validate `YYYY-MM-DD` date strings, and add `.strict()` to remaining schemas.

#### L-03: Admin Can Self-Deactivate via `PUT /api/auth/users/:id`
- **File & Line:** `backend/services/auth.service.js:138-141, 167-170`
- **Impact:** `updateUser` blocks changing one's own `role`, and a DB trigger blocks deactivating the *last* active admin, but if 2+ active admins exist, an admin can still set `is_active: false` on their own `user_id`.
- **Recommended Fix:** Block `targetId === currentUserId && updates.is_active === false` in `auth.service.js`.

#### L-04: No Separation of Duties on Damage Report Self-Approval
- **Files & Lines:** `backend/routes/stock.routes.js:20-21`, `backend/services/stock.service.js:516-528`
- **Impact:** An `admin` or `manager` who submits a damage report (`reported_by`) can immediately approve their own report (`approved_by`).
- **Recommended Fix:** Consider forbidding `reported_by === approved_by` when other approvers exist.

#### L-05: Dead `'owner'` Role Checks & Broken `is_online_order` Query in AI Assistant
- **Files & Lines:**
  - `backend/routes/stock.routes.js:20-22, 24`, `expense.routes.js:9-12`, `report.routes.js:10-30`, `sale.service.js:21`: Reference `'owner'`, which is impossible to create because `001_users_and_audit.sql:11` enforces `CHECK (role IN ('admin', 'manager', 'staff', 'retailer', 'driver'))`.
  - `backend/services/assistantTools.service.js:567`: `get_online_order_summary` queries `WHERE is_online_order = true` instead of `is_online = true` (`030_online_ordering_enhancements.sql:9`), failing with PostgreSQL `42703` (`undefined column`).

---

### INFORMATIONAL

1. **I-01 — `staff` Auto-Creation of Products & Retailer Linking:** `purchase.service.js:104` lets `staff` auto-create Water/Juice products during purchase entry when `product_id` is omitted, and `retailer.controller.js:25` lets `staff` pass arbitrary `user_id` when creating a retailer.
2. **I-02 — Chapa Live Mode Hard-Blocked in Code:** `chapa.service.js:12-16` throws `503 CHAPA_MODE_BLOCKED` if `CHAPA_MODE !== 'test'`. Intended safety guard right now; must be updated when intentionally moving to production.
3. **I-03 — Verbose Server-Side Logs:** `supplier.service.js:237, 241, 340, 358-360` logs supplier details and full error stacks to server stdout, and `errorResponse.js:21-29` logs PG `detail`/`hint` (HTTP responses remain safely masked via `pgErrors.js`).
4. **I-04 — Service Worker Exclusion List (`frontend/public/sw.js:58-72`):** Lists `/api/auth`, `/api/admin`, `/api/sales`, etc., as network-only, omitting `/api/online`, `/api/chapa`, and `/api/assistant`. GETs to those paths fall into rule 7 (`static JS/CSS stale-while-revalidate` cache)! **Add `/api/online`, `/api/chapa`, `/api/assistant`, and `/api/` prefix exclusion to `sw.js` before production.**

---

## 3. Complete Backend Endpoint & Authorization Matrix (All 16 Route Files + `server.js`)

> Authentication (`backend/middleware/auth.middleware.js`): `authenticate` validates Bearer JWT (`JWT_SECRET`), queries active user in `users` (`is_active = true`), and sets `req.user.retailer_id` when `role === 'retailer'`. Note: DB schema only permits roles `'admin' | 'manager' | 'staff' | 'retailer' | 'driver'`.

### `server.js` & `routes/index.js` (`/api`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/health` | No | Public | `server.js:79` static OK | Safe |
| GET | `/api/` | No | Public | `routes/index.js:59` API info | Safe |
| POST | `/api/login` | No | Public | `loginLimiter` (5/15m) + `authController.login` | Case-sensitive email; needs `trust proxy` if proxied |

### `routes/auth.routes.js` (`/api/auth`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| POST | `/api/auth/login` | No | Public | `loginLimiter` + Zod `.strict()` | Same as `/api/login` |
| POST | `/api/auth/register` | No | Public | Forces `role='retailer'`, `is_approved=false` | **M-01:** No rate limiter |
| GET | `/api/auth/profile` | Yes | Any active user | Own `req.user.user_id` | Safe |
| GET | `/api/auth/me` | Yes | Any active user | Own `req.user.user_id` | Safe |
| GET | `/api/auth/users` | Yes | `admin`, `manager` | All users list | `manager` can list admin/staff emails & phones (used by `DeliveriesPage` to list drivers) |
| POST | `/api/auth/users` | Yes | `admin` | Zod `.strict()` any of 5 valid roles | Safe |
| PUT | `/api/auth/users/:id` | Yes | `admin` | Cannot change own `role`; last-admin trigger | **L-03:** Admin can deactivate self |

### `routes/catalogue.routes.js` (`/api/catalogue`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/api/catalogue/categories`, `/categories/:id` | No | Public | Categories read | `parseId` lacks `<= 0` guard |
| POST/PUT/DELETE | `/api/catalogue/categories*` | Yes | `admin` | Zod `.strict()` | Safe |
| GET | `/api/catalogue/brands`, `/brands/:id` | No | Public | Brands read | `?category_id=abc` -> 400 `BAD_INPUT` |
| POST/PUT/DELETE | `/api/catalogue/brands*` | Yes | `admin` | Zod `.strict()` | Safe |
| GET | `/api/catalogue/products`, `/products/:id` | Yes | Any authenticated | All products including inactive & `unit_price` | Intentional internal/auth read |
| POST | `/api/catalogue/products` | Yes | `admin`, `manager` | Zod `.strict()` | **M-03:** Allows `manager` to set `unit_price` & bypasses `product.service.js` validation |
| PUT | `/api/catalogue/products/:id` | Yes | `admin` | Price history logged | `container` schema loose |
| GET | `/api/catalogue/products/:id/price-history` | Yes | `admin`, `manager` | Price history + user names | Safe |
| GET | `/api/catalogue/delivery-rates` | Yes | Any authenticated | Active & inactive Qebele rates | Safe |
| POST/PUT/DELETE | `/api/catalogue/delivery-rates*` | Yes | `admin` | Zod `.strict()`, Qebele zone mgmt | Safe |

### `routes/product.routes.js` (`/api/products`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/api/products/`, `/:id` | No | Public | Hides exact stock count (`availability_status`) | `/:id` `SELECT *` exposes `created_by` ID |
| POST | `/api/products/` | Yes | `admin`, `manager` | Validates category/brand/size | **M-03, M-05:** `manager` sets initial `price`; no `.strict()`; unvalidated `image_url` |
| PUT | `/api/products/:id` | Yes | `admin`, `manager` | Line 92 restricts `price` edits to `admin` | **M-05:** Unvalidated `image_url`; no `.strict()` |
| DELETE | `/api/products/:id` | Yes | `admin`, `manager` | Soft-deactivates (`active=false, is_active=false`) | Safe |

### `routes/supplier.routes.js` (`/api/suppliers`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/api/suppliers/`, `/:id` | Yes | `admin`, `manager`, `staff` | Suppliers + optional purchase summary | N+1 query in `listSuppliers` |
| GET | `/api/suppliers/:id/analytics`, `/by-phone/:phone/analytics` | Yes | `admin`, `manager` | Supplier analytics | Verbose error logging (`supplier.service.js:358`) |
| POST | `/api/suppliers/` | Yes | `admin`, `manager` | Zod `.strict()`, Ethiopian phone norm | Safe |
| PUT | `/api/suppliers/:id` | Yes | `admin`, `manager` | Zod `.strict()` | **L-02:** Empty `{}` causes 500 PG syntax error |
| DELETE | `/api/suppliers/:id` | Yes | `admin`, `manager` | Soft-deactivate | Safe |

### `routes/purchase.routes.js` (`/api/purchases`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/`, `/supplier-debt`, `/balance`, `/:id`, `/supplier-payments/list` | Yes | `admin`, `manager`, `staff` | Purchases & supplier debt | Safe |
| POST | `/api/purchases/` | Yes | `admin`, `manager`, `staff` | Zod `.strict()`, `purchased_by` from JWT | Hardcoded `category`/`size` enums (`purchase.controller.js:9-11`); `staff` can auto-create products |
| POST | `/api/purchases/:id/void` | Yes | `admin`, `manager` | Zod `.strict()`, DB `void_purchase` | Safe |
| POST | `/api/purchases/:id/payments`, `/supplier-payments` | Yes | `admin`, `manager`, `staff` | Dual payment sync | Missing `.strict()` on `purchasePaymentSchema` |

### `routes/stock.routes.js` (`/api/stock`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/kpis`, `/by-batch`, `/expiring`, `/by-product`, `/low`, `/movements`, `/damages*`, `/packaging-conversions`, `/alerts` | Yes | `admin`, `manager`, `staff` | Warehouse stock, batches, damages, alerts | **M-07:** Exposes `unit_cost` & valuation to `staff`; **L-02:** unbounded `limit` |
| GET | `/consistency`, `/expiry-notifications` | Yes | `admin`, `manager` | Integrity views & email logs | Safe |
| POST | `/api/stock/damages` | Yes | `admin`, `manager`, `owner`, `staff` | Zod `.strict()` | **H-01:** `evidence_url` XSS risk; **L-05:** ghost `'owner'` |
| POST | `/api/stock/damages/:id/approve` | Yes | `admin`, `manager`, `owner` | Calls `approve_damage` | **L-04:** Self-approval allowed |
| POST | `/api/stock/damages/:id/reject` | Yes | `admin`, `manager`, `owner` | Zod `.strict()` | Safe |
| PUT | `/api/stock/packaging-conversions/:id` | Yes | `admin`, `manager`, `owner` | Zod `.strict()` | Safe |
| PUT | `/api/stock/alerts/:id/read` | Yes | `admin`, `manager`, `staff` | Marks alert read | Silent success on invalid ID |

### `routes/retailer.routes.js` (`/api/retailers`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/`, `/summary`, `/debt`, `/payment-overview`, `/walk-in`, `/:id*` | Yes | `admin`, `manager`, `staff` | Retailers & receivables | `from`/`to` unvalidated date strings |
| POST | `/api/retailers/` | Yes | `admin`, `manager`, `staff` | Zod `.strict()` | Allows `staff` to supply `user_id` |
| PUT | `/api/retailers/:id` | Yes | `admin`, `manager` | Zod `.strict()` | **H-03:** `manager` can modify `credit_limit` & `is_active` |
| PATCH/POST | `/:id/toggle-status`, `/:id/approve` | Yes | `admin` | Admin approval/activation | Bypassable by `manager` via `PUT /:id` |

### `routes/sale.routes.js` (`/api/sales`) & `routes/payment.routes.js` (`/api/payments`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| POST | `/api/sales/checkout`, `/quick` | Yes | `admin`, `manager`, `staff` | DB prices; `authorize_credit` restricted to `admin`/`owner` in service | `quickSaleSchema` lacks `.strict()` |
| POST | `/api/sales/:id/payments`, `/quick/:id/payments`, `/api/payments/` | Yes | `admin`, `manager`, `staff` | Payment recording | `salePaymentSchema` lacks `.strict()` |
| GET | `/`, `/quick-list`, `/pos-catalog`, `/balance`, `/:id`, `/api/payments/` | Yes | `admin`, `manager`, `staff` | Sales & payments reads | Unvalidated `from`/`to` dates |
| POST | `/api/sales/:id/void` | Yes | `admin`, `manager` | Zod `.strict()`, `void_sale` | Financial `payments`/`deliveries` not reversed |

### `routes/expense.routes.js` (`/api/expenses`) & `routes/withdrawal.routes.js` (`/api/withdrawals`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET/POST | `/api/expenses/summary`, `/`, `POST /` | Yes | `admin`, `manager`, `owner` | Operating expenses | Ghost `'owner'`; unvalidated date format |
| POST | `/api/expenses/:id/void` | Yes | `admin`, `owner` | Zod `.strict()` | Safe |
| GET/POST | `/api/withdrawals/` | Yes | `admin` | Owner withdrawals | `withdrawal_date` ignored in `createWithdrawal` (`withdrawal.service.js:27`) |

### `routes/report.routes.js` (`/api/reports`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | All 16 analytics/view GET routes | Yes | `admin`, `manager`, `owner` | Financial P&L, cash flow, stock, debtors | **M-07:** Exposes `owner_withdrawals` to `manager`; unbounded `limit`/`n` |
| GET | `/api/reports/export/:report` | Yes | `admin`, `manager`, `owner` | Switch-validated CSV export | **M-04:** CSV formula injection |
| POST | `/api/reports/close-month` | Yes | `admin`, `owner` | Zod `.strict()`, `close_month()` | Safe |

### `routes/online.routes.js` (`/api/online`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| GET | `/api/online/catalog`, `/reviews/:id` | Yes | Any authenticated | Priced active stock & product reviews | Safe |
| GET/POST/PUT/DELETE | `/api/online/cart*` | Yes | `retailer` | Scoped to `req.user.retailer_id` + `onlineMutationLimiter` + Zod `.strict()` | Safe |
| GET/POST | `/api/online/orders*`, `/reviews` | Yes | `retailer` | Scoped to `req.user.retailer_id` + DB trigger for delivered review | Safe (unapproved active retailers allowed Chapa upfront) |
| GET | `/api/online/deliveries`, `/order/:saleId` | Yes | `admin`, `manager`, `staff`, `driver` | `driver` scoped strictly to own `owner_delivery` assignments | Safe |
| POST/PATCH | `/api/online/deliveries/:id/assign` | Yes | `admin`, `manager` | Zod `.strict()`, checks target `role === 'driver'` | Safe |
| PATCH/POST | `/deliveries/:id/status`, `/delivered` | Yes | `admin`, `manager`, `staff`, `driver` | Zod `.strict()` + per-role state machine + unpaid lock (`409`) | Safe |

### `routes/chapa.routes.js` (`/api/chapa`) & `routes/assistant.routes.js` (`/api/assistant`)
| Method | Path | Auth | Allowed Roles | Controller / Scoping | Audit Note |
|---|---|---|---|---|---|
| POST | `/api/chapa/initialize` | Yes | Any authenticated | `chapaUserLimiter`, Zod `.strict()`, `admin`/`manager` OR owning `retailer_id`, server total | Hard-blocks `CHAPA_MODE !== 'test'` (`503`) |
| GET | `/api/chapa/verify/:txRef` | Yes | Any authenticated | `chapaUserLimiter`, `admin`/`manager` OR owning `retailer_id`, server-to-server verify | Safe |
| POST | `/api/chapa/webhook`, `/callback` | No | Chapa server | Fails closed (`503`) if unconfigured; HMAC-SHA256 / Basic Auth | **L-01:** Lacks rate limiter |
| GET | `/api/chapa/callback` | No | Public redirect | `chapaUserLimiter`, ignores query `status`, verifies via Chapa | **L-01:** Unauthenticated `txRef` verify + JSONP |
| GET | `/api/assistant/tools` | Yes | `admin`, `manager`, `staff` | Role allowlist (`20` / `17` / `5` tools) | Safe |
| POST | `/api/assistant/run`, `/chat` | Yes | `admin`, `manager`, `staff` | `assistantLimiter` (30/m), Zod `.strict()`, `BEGIN READ ONLY` | **L-05:** SQL bug in `get_online_order_summary`; indirect prompt injection mitigated by prompt + read-only DB TX |

---

## 4. Complete Frontend Route vs Navigation Visibility Matrix (`App.jsx` & `AdminLayout.jsx` & `Header.jsx`)

| Route | Guard in `App.jsx` | Sidebar / Header Visibility | Alignment Status |
|---|---|---|---|
| `/`, `/products`, `/about`, `/contact`, `/login`, `/register`, `/unauthorized`, `*` | Public (`MainLayout` or bare) | `/about` & `/contact` missing from `Header`/`Footer` | Public OK (nav links missing) |
| `/store` | Public redirect -> `/products` | Unused `StorePage.jsx` dead code | Safe (UX waste) |
| `/cart`, `/checkout`, `/orders` | `['retailer', 'admin', 'manager']` | `Header.jsx:28`: only `'retailer'` | Admin/Manager get `403` on `/api/online/cart` |
| `/admin` (Dashboard), `/pos`, `/sales`, `/purchases`, `/stock`, `/products`, `/products/new`, `/products/:id/edit`, `/suppliers*`, `/retailers*`, `/expenses`, `/reports` | `['admin', 'manager', 'staff', 'driver']` | `AdminLayout.jsx:6-15,17`: **NO `roles` filter** (shown to all including `driver`) | **Mismatch (M-06):** `driver`/`staff` see restricted items & hit 403s |
| `/admin/withdrawals`, `/admin/delivery-rates`, `/admin/users` | `['admin', 'manager', 'staff', 'driver']` (no nested guard) | `AdminLayout.jsx:16,18,22`: `['admin']` | **Mismatch (M-06):** Non-admins can open routes directly by URL |
| `/admin/damages` | `['admin', 'manager', 'staff', 'driver']` | `AdminLayout.jsx:19`: `['admin', 'manager', 'staff']` | **Mismatch (M-06):** `driver` can open URL directly |
| `/admin/deliveries` | `['admin', 'manager', 'staff', 'driver']` | `AdminLayout.jsx:20`: `['admin', 'manager', 'staff', 'driver']` | Matches sidebar; `Header.jsx:38` hides Admin Portal link from `driver` |
| `/admin/assistant` | Nested `['admin', 'manager', 'staff']` | `AdminLayout.jsx:21`: `['admin', 'manager', 'staff']` | **Properly aligned** |

---

## 5. Notifications, File Uploads, Environment & Supply Chain (`npm audit`)

### Notifications & Background Jobs
- **Telegram / SMS / Push:** None implemented anywhere in the codebase.
- **Expiry Email Job (`backend/jobs/expiryNotifications.js`):** Intended as external cron script (not started in `server.js`). Calls `require('nodemailer')` at line 75, **but `nodemailer` is absent from `backend/package.json`** and `SMTP_HOST` is unset in `.env`, so email sending always falls back to `'failed'` (`'SMTP not configured'`).
- **In-App Alerts (`backend/scripts/expiry-alerts.js`):** `INSERT INTO alerts ... ON CONFLICT DO NOTHING`, but `002_core_schema.sql:244-252` lacks a unique constraint, allowing duplicate rows across runs.
- **Online Reservation Reaper (`backend/jobs/reservationCleanup.js`):** Starts in `server.js:102` every 5 min (`300000ms`), expires overdue reservations, voids unpaid online sales, and marks pending Chapa transactions `'expired'`.

### File Uploads
- **Zero multipart binary uploads exist.** Images (`products.image_url`) and damage evidence (`damage_reports.evidence_url`) are stored strictly as URL text strings (`damage_reports.evidence_url` lacks protocol validation -> Finding H-01).

### Dependency Vulnerabilities (`npm audit --json`)
- **Backend (`total: 4` — `2 high`, `2 critical`):**
  - `zod <4.6.6` (**direct**, `high` — GHSA-mrhx-c7xc-m3w5 memory exhaustion on oversized constrained collections; installed `^3.23.8`).
  - `tar <=8.0.1` (`critical` transitive), `@mapbox/node-pre-gyp <=1.0.11` (`high` transitive via `bcrypt` native install helper), `cross-spawn 7.0.0 - 7.0.6` (`critical` transitive).
- **Frontend (`total: 5` — `2 moderate`, `2 high`, `1 critical`):**
  - `react-router` / `react-router-dom` (**direct**, `react-router: high`, `react-router-dom: moderate`; ReDoS & open-redirect advisories).
  - `vite <=6.4.3` & `esbuild <=0.24.2` (**direct dev**, `high`/`moderate`; dev-server/Windows path traversal).
  - `cross-spawn 7.0.0 - 7.0.6` (`critical` dev transitive).

### Runtime Environment Findings (`backend/.env` & `frontend/.env` Key Inspection)
- `PORT=5670`, `NODE_ENV=test` (selects `DATABASE_URL_TEST` = `wube_db_test`), `DATABASE_URL` points to `wube_db`.
- Duplicate `CHAPA_SECRET_KEY` entry present in `backend/.env` (`CHASECK_TEST*`, `CHAPA_MODE=test`).
- `CHAPA_WEBHOOK_SECRET`, `CHAPA_WEBHOOK_BASIC_USER`, and `CHAPA_WEBHOOK_BASIC_PASS` are **all unset**, meaning `POST /api/chapa/webhook` and `POST /api/chapa/callback` currently fail closed with `503 WEBHOOK_NOT_CONFIGURED`.
- `frontend/.env` sets `VITE_API_URL=http://localhost:5670/api` (must be overridden when building for production).

---

## 6. Pre-Deployment Security & RBAC Remediation Status (Verified 2026-12-03)

The following findings from Sections 2–4 were remediated and verified in code and automated tests (`node --test backend/tests/pre-gemini-readiness.test.js`, `frontend` Vite build):

| Finding | Resolution Applied | Verification |
|---|---|---|
| **H-01** (`evidence_url` XSS) | Enforced `http://` / `https://` Zod URL validation in `backend/controllers/stock.controller.js` (`safeEvidenceUrlSchema`) and sanitized `<a href>` rendering in `frontend/src/pages/admin/DamagesPage.jsx` | `POST /api/stock/damages` rejects `javascript:` with `400 BAD_INPUT`; verified in `pre-gemini-readiness.test.js` |
| **H-02 / M-02** (CORS + `trust proxy`) | Configured `app.set('trust proxy', 1)` and gated `^http://localhost:\\d+$` CORS regex behind `NODE_ENV !== 'production'` in `backend/server.js` | Verified in `server.js` |
| **H-03** (`manager` retailer `credit_limit` / `is_active`) | Added `req.user.role !== 'admin'` check in `backend/controllers/retailer.controller.js` returning `403 FORBIDDEN` when `credit_limit` or `is_active` is modified | Verified `403` for `manager` on both fields in `pre-gemini-readiness.test.js` |
| **M-01 / L-03** (Registration rate limit, email case, admin self-deactivation) | Added `registerLimiter` (10 req/hr per IP) in `backend/routes/auth.routes.js`; normalized email casing in `auth.service.js`; blocked admin self-deactivation (`403 FORBIDDEN`) | Verified `429` burst and `403` self-deactivation in `pre-gemini-readiness.test.js` |
| **M-03 / M-05** (`manager` initial selling price & `image_url`) | Restricted non-empty `price`/`unit_price` on `POST /api/products` and `POST /api/catalogue/products` to `admin`; added `safeImageUrlSchema` (`https?://` or `/assets/`) in `product.controller.js` | Verified `403` for `manager` price and `400` for `javascript:` `image_url` |
| **M-04** (CSV injection) | Escaped formula prefixes (`=`, `+`, `@`, `\t`, `\r`, and non-numeric `-`) with leading `'` in `backend/controllers/report.controller.js` `exportCsv` | Verified in `report.controller.js` |
| **M-06 / I-04** (Frontend route/sidebar RBAC + `sw.js`) | Added per-role `<PrivateRoute>` guards & `AdminIndexRoute` in `frontend/src/App.jsx`, role filters on all 17 nav items in `AdminLayout.jsx`, and `/api/` exclusion (except `GET /api/products`) in `frontend/public/sw.js` (`v4`) | Verified via `vite build` |
| **L-01 / L-02 / L-05** (Webhook limiter, empty supplier PUT, positive IDs, dead `'owner'` refs) | Added `chapaWebhookLimiter` (`chapa.routes.js`), empty-body `400` guard (`supplier.service.js`), positive-int `parseId`, and removed unused `'owner'` role literals in route guards | Verified `400` on empty `PUT /api/suppliers/:id` in `pre-gemini-readiness.test.js` |
| **L-05** (`get_online_order_summary`) | Fixed `is_online = true` column name in `backend/services/assistantTools.service.js` | Verified in `gemini-assistant.test.js` |

**Open items / Operational Notes:**
- `CHAPA_WEBHOOK_SECRET` (or Basic Auth credentials) must still be configured in deployment `.env`; webhook endpoints fail closed (`503`) by design until set.
- `M-07` policy note: `manager` retains summary KPI access to `GET /api/reports/financial-statement` & `/cash-flow` while individual `/api/withdrawals` records remain `admin`-only; `staff` retains warehouse batch costs (`GET /api/stock/by-batch`) for POS/receiving workflows while AI Assistant operational summaries mask valuation fields.
- Dependency advisories (`npm audit`: `zod`, `react-router-dom`) remain tracked for post-readiness major upgrade testing.

