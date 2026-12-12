# BeveraFlow — Final Pre-Deployment Read-Only Audit

**Audit Date:** 2026-12-11  
**Mode:** Strictly Read-Only (zero source, configuration, migration, or database edits performed)  
**Target Repository:** `c:\Users\HP\Downloads\wube` (`master` @ `e0e985f`)

> ## FINAL VERDICT: **NOT READY — CRITICAL BLOCKERS**
>
> Application builds, static lint, and all in-memory mocked unit tests pass (`32/32` frontend unit tests, `vite build`, `36/36` isolated backend tests, `0` ESLint errors, `0` backend JS syntax errors). However, production deployment is **blocked** because: (1) production database `wube_db` remains on migration `027` while runtime code depends on schemas through `045`, with `7` migrations (`033, 035, 036, 038–041`) hardcoded to abort outside `wube_db_test`; (2) environment and payment gateway configuration remain in local/test mode (`NODE_ENV=test`, empty `CHAPA_WEBHOOK_SECRET`, duplicate `CHAPA_SECRET_KEY`, `chapa.service.js` blocking non-test `CHAPA_MODE`, `localhost` origins); (3) PostgreSQL at `127.0.0.1:5432` returned `ETIMEDOUT` in this session so live DB reconciliation and PostgreSQL integration suites remain unverified against reconciled production schema; and (4) several `HIGH` security, lifecycle, and Light-Mode UI contrast defects remain open.

---

## 1. Executive Severity Matrix

| Severity | Count | Summary of Verified Findings |
| --- | :---: | --- |
| **CRITICAL** | **5** | Production DB `wube_db` schema lag (`028–045` unapplied) + migration runner blockers (`033–041` hardcoded `wube_db_test`, duplicate prefixes, missing `042–045` rollbacks); `backend/.env` `NODE_ENV=test` + `localhost` URLs; empty `CHAPA_WEBHOOK_SECRET` + `chapa.service.js` hardcoding `CHAPA_MODE=test`; unguarded destructive `golden-month.manual.js` + `21` suites hardcoding `wube_db_test`; PostgreSQL `127.0.0.1:5432` `ETIMEDOUT` leaving live DB integration tests unverified. |
| **HIGH** | **5** | Account lockout columns (`failed_login_attempts`, `locked_until` from `042`) never checked/updated in `login`/`authenticate`; `orphanRes` in `jobs/reservationCleanup.js` can void confirmed unpaid online orders; Light-Mode dark-on-dark contrast failures across `ToastContainer`, `FeaturedCarousel`, `ProductCard`, and admin alerts due to unmapped CSS overrides in `index.css`; `ProductsPage.handleToggleActive` shows success toast without checking `res.success`; `Register`/`VerifyEmailPage` promote disabled self-service password recovery and link to `/forgot-password`. |
| **MEDIUM** | **9** | Chapa allows paying deferred-address orders then blocks zone fee changes (`409`); `approveOrderRequest`/`finalCancelOrder` only block `delivered` instead of `dispatched`/`in_transit`; `submitCustomerOrderCorrection` omits schema flags (`42703` risk pre-`043`); inconsistent product-update RBAC/schemas (`product.routes.js` vs `catalogue.routes.js`); `DynamicPurchaseForm` renders no-op `+ Add Supplier` to `staff`; `CartPage.handleClear` ignores response status; `SalesPage` uses `<a href>` reload link; `DeliveriesPage` fires redundant `deliveries` fetch on Returns tab; remaining hardcoded English strings/native dialogs. |
| **LOW** | **11** | In-memory 6-digit code attempt map & stale recovery copy in `verifyEmailToken`; secondary `.catch(() => {})` swallows DB errors in `auth.service.js`; `console.error(error.stack)` in `supplier.service.js`; minor JS `Number()` float arithmetic in `supplier.service.js`/`stock.service.js`/`report.service.js`; unguarded raw amount in `withdrawal.service.js`; `order_returns.refund_amount` not subtracted from cash/P&L views; assistant `available_cash` card & `COUNT(DISTINCT retailer_id)` undercount; `CHAPA_SECRET_KEY` duplicate line + Resend sandbox sender `onboarding@resend.dev`; 3 unlinked dead frontend files (`StorePage.jsx`, `ProperPurchaseForm.jsx`, `SupplierInfoCard.jsx`); unused `forgotPasswordApi`; minor `wube` string leftovers (`DeliveriesPage`, `ReportsPage`, `UsersPage`, `server.js`). |
| **PASS** | **13** | Clean Git worktrees & `.env` Git-ignore hygiene; `0` broken imports; `0` ESLint errors & clean `vite build` (`744` modules); `32/32` frontend unit tests & `36/36` isolated backend tests; strict DB/controller RBAC across all 5 roles + read-only AI assistant (`BEGIN READ ONLY`); FEFO & expiry exclusions; damage approval-only deduction; POS credit/payment sync; deferred physical stock deduction on dispatch + Chapa HMAC/idempotency; parameterized SQL & sanitized HTTP errors; `en.json`/`am.json` `2,379`-key parity & refresh/login persistence; `@media print` receipts; responsive desktop/mobile layouts. |

---

## 2. Phase 1 — Workspace, Git, Dependencies & Cleanup Verification

| Check | Observed Result | Status |
| --- | --- | :---: |
| **Active Branch & HEAD** | `master` @ `e0e985f` (`git branch -a`) | **PASS** |
| **Git Worktrees** | Single active worktree `C:/Users/HP/Downloads/wube` (`e0e985f [master]`); all 3 stale swarm worktrees previously removed cleanly | **PASS** |
| **Working Tree State** | `412` uncommitted/untracked entries in `git status --short` — workspace changes must be committed/tagged before production release | **MEDIUM** |
| **Secret Tracking (`git ls-files`)** | `git ls-files *.env */*.env` returned `NONE`; `.gitignore` excludes `.env`, `.env.*` (`!.env.example`), `*.pem`, `backups/`, `*.log`, `*.bak`, `*.backup`, `scratch/`, `.kiro/` | **PASS** |
| **Broken / Quarantined References** | Static scan of `backend/**/*.js` and `frontend/src/**/*.{js,jsx,mjs}` shows `0` unresolved/broken imports (`brokenImports: []`) | **PASS** |
| **Unlinked Legacy Frontend Files** | Three unimported files remain in `frontend/src/`: [StorePage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/StorePage.jsx), [ProperPurchaseForm.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/ProperPurchaseForm.jsx) (contains missing `${API_URL}` and broken template literals if ever imported), and [SupplierInfoCard.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/SupplierDetailPage/SupplierInfoCard.jsx) | **LOW** |

---

## 3. Phase 2 — Database & Migration Readiness Audit

### 3.1 Live Connectivity & Observed Database Baselines

- **Current Session Live Check (`BEGIN READ ONLY`):** Attempting to inspect `wube_db` (`DATABASE_URL`) and `wube_db_test` (`DATABASE_URL_TEST`) on `127.0.0.1:5432` returned `ETIMEDOUT` on both targets (PostgreSQL service unreachable in this session).
- **Verified Prior-Session Baselines** (from [WUBE_DATABASE_RECONCILIATION_REPORT.md](file:///c:/Users/HP/Downloads/wube/WUBE_DATABASE_RECONCILIATION_REPORT.md) and [WUBE_MIGRATION_042_TEST_DATABASE_REPORT.md](file:///c:/Users/HP/Downloads/wube/WUBE_MIGRATION_042_TEST_DATABASE_REPORT.md)):
  - **`wube_db` (Production):** `37` public tables, `19` applied `_migrations` (latest: `027_expiry_notifications.sql`), live operational records preserved (`user_count = 2`). Missing `4` tables (`expense_payments`, `company_drivers`, `order_requests`, `order_customer_updates`), `72` columns across `11` tables, `9` view definitions, `6` function definitions, plus `042–045`.
  - **`wube_db_test` (Test):** `40` public tables (`115` users), `28` `_migrations` rows after controlled application of [042_account_recovery_and_security.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/042_account_recovery_and_security.sql) (verified backup at `C:\Users\HP\wube_external_backups\wube_db_test_pre_042_2026-12-11_1037.dump`, `283,961` bytes, `509` TOC entries). Missing `027_expiry_notifications.sql` and pending `043–045`.

### 3.2 Critical Migration Inventory & Runner Risks

1. **[CRITICAL] Automated Runner Will Abort / Misorder Migrations ([migrate.js](file:///c:/Users/HP/Downloads/wube/backend/scripts/migrate.js#L1-L104)):**
   - `migrate.js` executes `NODE_ENV === 'test' ? DATABASE_URL_TEST : DATABASE_URL`, reads all `.sql` files sorted strictly alphabetically, and executes each inside `BEGIN...COMMIT`.
   - **7 migrations hardcode `wube_db_test` only:** `033`, `035`, `036`, `038`, `039`, `040`, and `041` immediately raise `EXCEPTION` whenever `current_database() <> 'wube_db_test'`. Running `npm run migrate` against `wube_db` (or any clean staging/production database) aborts at `033`.
   - **Duplicate `.sql` Prefixes:** Four pairs share numeric prefixes in `backend/db/migrations/` and end in `.sql`:
     - `005_quick_fix.sql` vs `005_quick_transactions.sql`
     - `009_normalize_catalogue.sql` vs `009_partial_payments.sql`
     - `014_fix_fefo_expired_stock.sql` vs `014_fix_fefo_expired_stock_clean.sql`
     - `025_026_production_deploy_final.sql` vs `025_category_unit_architecture.sql`
   - **Displaced / Missing Sequence Numbers:** `016_enforce_catalogue_constraints.sql`, `017_add_image_to_pos_catalog.sql`, and `PROPOSED_016_enforce_catalogue_constraints.sql` sit in root `db/migrations/` (outside `backend/db/migrations/`), and `034` does not exist.
   - **Inconsistent Self-Registration:** `042_account_recovery_and_security.sql` omits `INSERT INTO _migrations`, whereas `043`, `044`, and `045` insert themselves into `_migrations` inside their SQL body.

2. **[CRITICAL] Application Code Requires Unapplied Schema `042–045`:**
   - `042_account_recovery_and_security.sql`: Adds 8 `users` columns (`email_verified`, `locked_until`, `failed_login_attempts`, etc.), `uq_users_lower_email`, and `account_security_tokens`.
   - [043_all_authenticated_user_ordering.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/043_all_authenticated_user_ordering.sql): Drops `NOT NULL` on `retailer_id` and adds `user_id` / `customer_user_id` across `carts`, `sales`, `stock_reservations`, `payments`, `order_requests`, `reviews`, and `v_sale_balance`. Without `043`, non-retailer ordering fails (`503 CART_SCHEMA_MIGRATION_REQUIRED`).
   - [044_reconcile_qebele_delivery_rates.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/044_reconcile_qebele_delivery_rates.sql): Reconciles `categories.is_active`, `delivery_rates` (`fee_per_unit`, `is_active`, `origin_qebele`), `sales.delivery_rate_applied`, and seeds `Qebele 01`–`Qebele 10`.
   - [045_order_lifecycle_returns_and_reservation_hardening.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/045_order_lifecycle_returns_and_reservation_hardening.sql): Adds `dispatched`/`rejected` delivery checks, `sales.stock_deducted_at`, `stock_reservations.is_confirmed`/`converted_at`, `customer_addresses`, `order_returns`, `order_return_items`, and `order_status_history`. Without `045`, returns/address reuse return `503`.

3. **[HIGH] Incomplete Rollback Coverage ([rollbacks/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/rollbacks)):**
   - Only `9` rollback SQL files exist (`030`, `031`, `032`, `033`, `035`, `038`, `039`, `040`, `041`).
   - Migrations `028`, `029`, `036`, `037`, `042`, `043`, `044`, and `045` have **no** individual rollback scripts, meaning production cutover rollback must rely on full `pg_restore` from a pre-cutover dump under maintenance mode.

### 3.3 Proposed Migration Reconciliation Plan (Do Not Execute Without Maintenance Window)

- **Track A (Clean Staging / Fresh Disposable DB `wube_status_zero`):**
  1. Remove or supersede duplicate/legacy scripts (`005_quick_fix`, `009_normalize_catalogue`, `014_fix_fefo_expired_stock`, `025_026_production_deploy_final`) only after verifying git/SQL dependency order (`001–027`, incorporating root `016`/`017`).
  2. Refactor `033, 035, 036, 038–041` guards from `<> 'wube_db_test'` to an opt-in session setting (`app.allow_prod_migration = 'true'`) matching `042–044`.
  3. Apply sequentially with `psql -v ON_ERROR_STOP=1`, verify row/object parity, and add rollback scripts for `042–045`.
- **Track B (Existing Production `wube_db` Cutover):**
  1. Enable maintenance mode; take and verify (`pg_restore --list`) a full custom dump under `C:\Users\HP\wube_external_backups\<timestamp>\`.
  2. Run a read-only pre-flight audit on `wube_db` (`sales`, `purchases`, `stock_batches`, `users`, `categories`, `delivery_rates`, `retailers`, duplicate emails violating `uq_users_lower_email`).
  3. Reconcile `028–041` cleanly on a cloned restore of `wube_db` inside a disposable database first, verify data compatibility (remembering historical `Eden Water` `Dozen`/`Crate` records), then apply `042`, `043`, `044`, and `045` in order with explicit session opt-in variables.
  4. Verify post-migration `_migrations` registry count (`19 -> all target migrations`), run non-destructive smoke checks, and confirm rollback readiness via `pg_restore` drill before reopening traffic.

---

## 4. Phase 3 — Backend Business Logic & Security Audit

### 4.1 High & Medium Findings

1. **[HIGH] Dormant Account Lockout Columns ([auth.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/auth.service.js#L73-L121), [auth.middleware.js](file:///c:/Users/HP/Downloads/wube/backend/middleware/auth.middleware.js#L34-L60)):**
   - Migration `042` adds `failed_login_attempts`, `last_failed_login_at`, and `locked_until` to `users`, but `login()` and `authenticate()` never read, increment, or enforce `locked_until`. Only IP-based rate limiting (`loginLimiter`, 5 attempts/15 min in `auth.routes.js:11-24`) protects login.
2. **[HIGH] `orphanRes` Cleanup Can Void Confirmed Unpaid Orders ([reservationCleanup.js](file:///c:/Users/HP/Downloads/wube/backend/jobs/reservationCleanup.js#L15-L33)):**
   - While `expireStaleReservations()` ([stockAvailability.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/stockAvailability.service.js#L22-L97)) respects `sr.is_confirmed = true` and active `deliveries.status` states, `runCleanupOnce()` executes an unguarded `orphanRes` `UPDATE sales SET status = 'voided'` for unpaid online orders older than 1 minute lacking an active unexpired reservation and lacking a successful `chapa_transactions` row. Once a confirmed unpaid order exceeds the 24h `protectOrderReservations` extension, `orphanRes` can void an active confirmed delivery order.
3. **[MEDIUM] Chapa Payment Conflict on Deferred-Address Orders ([chapa.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js#L170-L316), [online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L2466-L2472)):**
   - `initializePayment()` permits paying for an `owner_delivery` order whose address is still unconfirmed (`delivery_details_confirmed = false`, `delivery_fee = 0.00`). Once paid, `updateOrderDeliveryDetails()` hits `validateAndPrepareOrderChanges()` and rejects confirming any non-zero-fee Qebele zone with `409 DELIVERY_ZONE_FEE_CHANGE_BLOCKED`.
4. **[MEDIUM] Incomplete Post-Dispatch Cancellation Guard ([online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L2768-L2772)):**
   - `cancelUnpaidOrder` (`L1104-1113`) and `createCustomerOrderRequest` (`L2837`) properly block cancellation after dispatch, whereas `finalCancelOrder` (`L2768-2772`) and `approveOrderRequest` (`L3080-3089`) only check `sale.delivery_status === 'delivered'`, permitting a stale pre-dispatch cancellation request to void an order already `dispatched` or `in_transit`.
5. **[MEDIUM] Schema Flag Omission & Inconsistent Product Routes ([online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L2585), [product.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/product.routes.js#L15), [catalogue.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/catalogue.routes.js#L27)):**
   - `submitCustomerOrderCorrection()` calls `buildOrderOwnerWhere('s', customer, 2)` without `getOrderSchemaFlags` (throws SQLSTATE `42703` if Migration `043` is absent).
   - `PUT /api/catalogue/products/:id` restricts to `admin`, while `PUT /api/products/:id` permits `admin` and `manager` (controller blocks price updates for non-admins); additionally `catalogue.controller.js:51-60` `productUpdateSchema` omits `image_url`/`description`.

### 4.2 Low & Verified Pass Controls

- **[LOW]** `failedCodeAttemptsByEmail` in `auth.service.js:670-712` is in-memory only; `verifyEmailToken` (`L1043`) mentions disabled self-service recovery; `.catch(() => {})` swallows secondary errors at `auth.service.js:565,573,584,590,596,799`.
- **[LOW]** `supplier.service.js:398-399` logs `error.stack` to server `console.error`; `supplier.service.js:302-309`, `stock.service.js:65-75,417-426,458-476`, and `report.service.js:862-863,1264` use JS `Number()` on display sums; `withdrawal.service.js:24-39` omits `Decimal` formatting and `available_cash` floor check; `order_returns.refund_amount` does not feed `v_monthly_pnl`/`v_cash_flow`/`v_balance_snapshot`.
- **[LOW]** AI Assistant `buildVisualArtifacts` (`assistant.service.js:90`) renders a zeroed `"Owner's Available Cash"` card for `manager`, and `get_online_order_summary` (`assistantTools.service.js:586`) counts `DISTINCT retailer_id` rather than `COALESCE(customer_user_id::text, 'r:' || retailer_id)`.
- **[PASS]** Core RBAC, session revocation (`token_version` + `password_changed_at` + `must_change_password` lock), disabled `410` self-service password reset (`auth.service.js:1160`), admin-managed 6-digit recovery codes with owner-protection & `initiate-owner-recovery.js` CLI controls, FEFO & expiry filters (`expiry_date >= CURRENT_DATE`), damage approval-only deduction (`approve_damage`), POS active catalogue matching & locked credit checks, physical stock deduction exclusively on dispatch (`ensureStockAllocatedOnce`), Chapa raw-body HMAC verification & `FOR UPDATE` payment idempotency, read-only SQL AI assistant (`BEGIN READ ONLY`), parameterized SQL, and sanitized HTTP error responses ([errorResponse.js](file:///c:/Users/HP/Downloads/wube/backend/utils/errorResponse.js#L10-L45)).

---

## 5. Phase 4 — Frontend Audit

### 5.1 High & Medium Findings

1. **[HIGH] Light-Mode Contrast Failures in `index.css` Override Layer ([index.css](file:///c:/Users/HP/Downloads/wube/frontend/src/index.css#L202-L369)):**
   - `html:not(.dark)` maps dark classes (`.bg-slate-900`, `.text-white`, `.text-*-200/300`) to light-mode values, but misses specific `bg-*-900/950` and opacity classes, leaving dark text over dark backgrounds in Light Mode:
     - [ToastContainer.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/common/ToastContainer.jsx#L7-L25): `bg-emerald-950/95`, `bg-rose-950/95`, `bg-amber-950/95`, `bg-sky-950/95` stay near-black while `text-emerald-200/300` & `text-amber-200` become dark `#047857` / `#b45309`.
     - [FeaturedCarousel.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/FeaturedCarousel.jsx#L56-L169): unmapped `bg-slate-900/50`, `bg-slate-950/85 text-white` (text forced to `#0f172a`), and `bg-red-600/90 text-white`.
     - [ProductCard.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/product/ProductCard.jsx#L30-L63): `bg-*-950/85 text-*-300` inside `keep-white`, but `index.css:332-349` overrides `.text-red-300`/`.text-amber-300`/`.text-emerald-300` without `:not(.keep-white, .keep-white *)`.
     - Unmapped `bg-*-950` + `text-*-200/300` banners/badges in [AddProductPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/AddProductPage.jsx#L148-L155), [ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/ProductsPage.jsx#L401-L545), [AssistantPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/AssistantPage.jsx#L316-L743), and [PurchaseSaleForm.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/PurchaseSaleForm.jsx#L298-L299).
2. **[HIGH] Unchecked API Failure in Admin Product Toggle ([ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/ProductsPage.jsx#L138-L145)):**
   - `handleToggleActive()` calls `deleteApiProduct()` / `updateApiProduct()` and sets `successMsg` unconditionally without checking `res.success` (even though `authFetch` returns `{ success: false }` rather than throwing on 4xx/5xx).
3. **[HIGH] Outdated Self-Service Recovery Messaging ([Register.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Register.jsx#L115-L116), [VerifyEmailPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/VerifyEmailPage.jsx#L59-L154)):**
   - Post-registration and email-verification banners advertise disabled *"self-service password recovery"* and [VerifyEmailPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/VerifyEmailPage.jsx#L150-L154) links the Reset Password CTA to `/forgot-password` instead of `/reset-password`.
4. **[MEDIUM] Workflow & UI Polish Gaps:**
   - [DynamicPurchaseForm.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/DynamicPurchaseForm.jsx#L991-L1006): empty-search `+ Add Supplier` button lacks `!isStaff`, creating a no-op button for `staff`.
   - [CartPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/CartPage.jsx#L142-L147): uses `window.confirm(...)` and clears cart state without checking `clearCart()` success.
   - [SalesPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/SalesPage.jsx#L133): uses `<a href="/admin/retailers/...">` causing full-page reload instead of SPA `<Link>`.
   - [DeliveriesPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/DeliveriesPage.jsx#L119-L133): omits `'returns'` guard in `load()`, firing an unnecessary `/online/deliveries?fulfillment_type=returns` call alongside `loadReturns()`.
   - **Hardcoded English Strings:** Auth validation/errors (`Login.jsx`, `Register.jsx`, `ResetPasswordPage.jsx`, `VerifyEmailPage.jsx`, `ChangePasswordPage.jsx`), `CartPage.jsx`, `FeaturedCarousel.jsx`, `CheckoutPage.jsx` address labels, `DynamicPurchaseForm.jsx` errors, and form placeholders (`ProductForm.jsx`, `POSPage.jsx`, `UsersPage.jsx`, `OrdersPage.jsx`, `RetailerDetailPage.jsx`) retain hardcoded English strings despite full `i18n` parity on wired keys.

### 5.2 Low & Verified Pass Controls

- **[LOW]** Unused `forgotPasswordApi` in `auth.service.js:187-197`; minor `wube` references (`${drv.suggested_username}@wube.local` in `DeliveriesPage.jsx:654`, `wube-${reportName}-${period}.csv` in `ReportsPage.jsx:122`, `admin@wube.com` in `UsersPage.jsx:168`); `common/BackButton.jsx` checks `document.referrer`.
- **[PASS]** Role routing (`AdminIndexRoute`, `PrivateRoute`, `/store` → `/products`, `getCanonicalHomePath`), clickable `BeveraFlow` brand logos across headers/footers/auth/error views, `2,379`-key `en.json` ↔ `am.json` parity (`0` missing/empty keys), refresh/login preference persistence, 6-digit admin recovery flow (`ForgotPasswordPage`/`ResetPasswordPage`/`UsersPage`), `@media print` receipts, and responsive tables/mobile drawers.

---

## 6. Phase 5 — Security, Configuration & Test Safety Audit

Inspection performed without printing secret values (names and structural status only):

| Variable / Check | Location | Observed State | Severity |
| --- | --- | --- | :---: |
| `NODE_ENV` | `backend/.env` | Set to `test` — causes [db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js) & [migrate.js](file:///c:/Users/HP/Downloads/wube/backend/scripts/migrate.js) to select `DATABASE_URL_TEST` (`wube_db_test`) instead of `wube_db` | **CRITICAL** |
| `CHAPA_WEBHOOK_SECRET` | `backend/.env` | **EMPTY** — [chapa.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js#L96-L132) fails closed (`503 WEBHOOK_NOT_CONFIGURED`) on webhook events | **CRITICAL** |
| `CHAPA_SECRET_KEY` | `backend/.env` | **Defined twice** (`count=2`, lengths `24` and `45`; last line shadows first) | **HIGH** |
| `CHAPA_MODE` | `backend/.env` & `chapa.service.js` | Set to `test`, AND `assertTestModeConfig()` ([chapa.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js#L27-L31)) throws `503 CHAPA_MODE_BLOCKED` whenever `CHAPA_MODE !== 'test'`, blocking live payments until removed | **CRITICAL** |
| `FRONTEND_ORIGIN`, `BACKEND_URL`, `APP_BASE_URL`, `VITE_API_URL` | `backend/.env`, `frontend/.env` | Localhost URLs (`http://localhost:5174`, `http://localhost:5670`); `email.service.js:82-84` rejects non-HTTPS `APP_BASE_URL` when `NODE_ENV=production` | **CRITICAL** |
| `DATABASE_URL`, `DATABASE_URL_TEST`, `JWT_SECRET`, `GEMINI_API_KEY` | `backend/.env` | All `SET` (non-empty) | **PASS** |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | `backend/.env` | `EMAIL_PROVIDER=resend`, key `SET`, `EMAIL_FROM=onboarding@resend.dev` (restricts registration verification emails to owner/sandbox sink until verified custom domain is configured) | **MEDIUM** |
| **CORS & Helmet** | [server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L26-L60) | Strict Helmet CSP + `FRONTEND_ORIGIN` allowlist active whenever `NODE_ENV=production` | **PASS** |
| **Rate Limiting & Validation** | `backend/routes/`, `controllers/` | IP rate limiters on auth endpoints; Zod `.strict()` validation on core mutations (`checkoutItemSchema`/`quickSaleSchema` slightly less strict) | **PASS** |
| **Test Suite DB Safety** | `backend/tests/` | **`21` test suites** hardcode `assert.*wube_db_test` instead of [testDbGuard.js](file:///c:/Users/HP/Downloads/wube/backend/tests/helpers/testDbGuard.js); **`golden-month.manual.js` has ZERO database guard** and wipes 31 tables with user triggers disabled on whichever DB `NODE_ENV` points to! | **CRITICAL** |

---

## 7. Phase 6 — Safe Verification Results (Executed This Session)

| Check Suite | Command Summary | Result | Coverage / Notes |
| --- | --- | :---: | --- |
| **Frontend ESLint** | `cd frontend; npm run lint` | **PASS** | `0` errors, `271` warnings (`exit 0`) |
| **Frontend Unit Tests** | `cd frontend; node --test src/utils/*.test.mjs` (`9` test files) | **PASS** | `32/32` tests passed, `2` top suites (`exit 0`) |
| **Frontend Production Build** | `cd frontend; npm run build` (`vite build`) | **PASS** | `744` modules transformed cleanly in `22.12s` (`exit 0`) |
| **Backend JS Syntax** | `node --check` across all backend `.js` files | **PASS** | `176/176` files clean, `0` syntax errors (`exit 0`) |
| **Backend ESLint** | `cd backend; npm run lint` | **PASS** | `0` errors, `87` warnings (`exit 0`) |
| **Backend In-Memory Suites** | `node --test` on `5` mocked isolated suites (`all-user-ordering.security.test.js`, `order-lifecycle-stock-returns.test.js`, `password-reset.security.test.js`, `quick-sale-product-match.test.js`, `delivery-rates-checkout.test.js`) | **PASS** | `36/36` tests passed (`exit 0`, zero DB connections/writes) |
| **Live Read-Only DB Audit** | `BEGIN READ ONLY` Node/`pg` probe on `DATABASE_URL` & `DATABASE_URL_TEST` | **BLOCKED** | `ETIMEDOUT` (`127.0.0.1:5432` PostgreSQL unreachable in current session) |
| **Backend PG Integration & SQL Tests** | `integration/password-recovery.pg.test.js`, `21` DB suites, `golden-month.manual.js`, `db/tests/test_rules.sql`, `db/tests/test_fefo_expired.sql` | **NOT RUN** | Requires live PostgreSQL + disposable database setup (`wube_status_tmp`/`wube_status_clone`) and replacing hardcoded `wube_db_test` checks |

---

## 8. Recommended Remediation Order Before Deployment

1. **Stabilize Database & Tests:** Start/restore PostgreSQL access, wrap `golden-month.manual.js` and the `21` test suites in `testDbGuard.js`, create/restore `wube_status_tmp`/`wube_status_clone`/`wube_status_zero`, replace `<> 'wube_db_test'` locks in `033–041`, add `042–045` rollbacks, and run full PostgreSQL integration + Golden Month verification on disposable DBs only.
2. **Fix Security & Lifecycle Bugs:** Enforce `locked_until`/`failed_login_attempts` in `auth.service.js`/`auth.middleware.js`; guard `orphanRes` in `reservationCleanup.js` against `deliveries.status` & `is_confirmed`; block post-dispatch voids in `approveOrderRequest`/`finalCancelOrder`; resolve Chapa deferred-address payment vs zone-fee lock (`chapa.service.js`/`online.service.js`); enable live Chapa mode cleanly (replacing `assertTestModeConfig` test-only block).
3. **Fix High-Impact Frontend Bugs:** Restore Light-Mode readability across `index.css` / `ToastContainer` / `FeaturedCarousel` / `ProductCard` / admin badges; check `res.success` in `ProductsPage.handleToggleActive` & `CartPage.handleClear`; update `Register`/`VerifyEmailPage` recovery links/copy.
4. **Reconcile Production DB & Production Env:** Execute Track B cutover on `wube_db` after verified backup + disposable dry run; switch production env vars (`NODE_ENV=production`, HTTPS domain origins, deduplicated live `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, verified Resend sender domain); re-run build & full integration smoke tests before go-live.
