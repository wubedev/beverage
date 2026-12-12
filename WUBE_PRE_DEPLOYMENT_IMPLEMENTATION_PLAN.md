# Wube Beverage — Pre-Deployment Hardening & Readiness Implementation Plan

**Created:** 2026-12-03  
**Target Environment:** `C:\Users\HP\Downloads\wube` connected to **`wube_db_test`** ONLY (confirmed via `SELECT current_database(), current_user` -> `wube_db_test` / `wube_user`). Production database **`wube_db`** must remain **100% untouched**.

---

## 1. Phase Zero Verified Findings (Repository & Schema Reconciliation)

### A. Migration & Database Drift Verified Against `wube_db_test`
- **Connection Verified:** `backend/conf/db.config.js` routes `NODE_ENV=test` to `DATABASE_URL_TEST` (`wube_db_test` as non-superuser `wube_user`). Production `wube_db` (`DATABASE_URL`) is untouched.
- **Registry Drift:** `35` `.sql` files exist in `backend/db/migrations/` (plus disabled/completed helper scripts), whereas `_migrations` on `wube_db_test` contains **21 rows** (`001`–`009_partial_payments`, `016`, `017`, `022`–`026`, `029`, `030`, `033`, `035`). Files such as `028_expense_void_and_methods.sql`, `031_customer_address_coords.sql`, and `032_extensible_catalogue_management.sql` already applied their columns/constraints in `wube_db_test` (verified in `information_schema.columns` / `pg_constraint`), even though `_migrations` omitted their filenames. Re-applying old migrations blindly is unsafe and unnecessary; any new pre-deployment DB change will be a clean forward migration `036_*` (or tracked cleanly on `wube_db_test` only after full backup).
- **Quick Transactions Audit (`quick_sales` & `quick_purchases`):**
  - **`quick_purchases`:** Referenced by **zero** active routes, **zero** views (`VIEW_QP_REFS: []`), and **zero** functions (`FN_QP_REFS: []`). `PurchaseSaleForm.jsx:19-30` already states `"Quick purchase form has been removed"`. Table holds only `5` November 2026 test rows (`tare`, `wuyuu`, `bbc`, `ayaaluu`, `yayu`). **Plan:** Keep table intact without dropping historical schema (avoiding destructive DDL without approval), formally document its deprecation, and clean only verified test rows from `wube_db_test` if safe.
  - **`quick_sales`:** Actively integrated into `sale.routes.js`, `sale.service.js`, `report.service.js`, `retailer.service.js`, `assistantTools.service.js`, `assistantForecast.service.js`, `v_monthly_pnl`, `v_cash_flow`, `close_month()`, and `SalesPage.jsx` (holds `12` test rows from `2026-11-28`: `Alpha Beverage Hub` & `Known Test Customer`). Verified gaps:
    1. Lacks `payment_method` (all quick sale receipts assumed cash in `report.service.js` & `v_cash_flow`).
    2. Lacks `status` (`active`/`voided`) and payment ledger tracking (`quick_sale_payments` or void reversal).
    3. Does **not** deduct stock batches (`stock_batches`) or record `stock_movements` when a matching active product exists (or fails to require stock check).
    4. Excluded from `v_balance_snapshot.total_receivable` (`1075.00` vs `2875.00` actual receivables including `1800.00` `quick_sales` debt).

### B. Gemini AI Bugs Verified via Live Read-Only Smoke Execution on `wube_db_test`
Running all 20 tools in `assistantTools.service.js` read-only against `wube_db_test` confirmed **6 distinct issues** (exceeding the original audit's 4 categories):
1. **`get_online_order_summary` (`assistantTools.service.js:567`):** Queries `is_online_order = true` -> crashes with `PG 42703: column "is_online_order" does not exist` (column is `is_online`).
2. **`get_monthly_profitability` (`assistantTools.service.js:219`):** Queries `closed_at` from `monthly_snapshots` -> crashes with **`PG 42703: column "closed_at" does not exist`** (actual column is **`created_at`**). **(This is the hidden bug not itemized in Section 7 of the previous audit!)**
3. **`compare_sales_periods` (`assistantTools.service.js:187-195`):** Reads `cur.kpis.cogs` & `cur.kpis.total_collected` (actual keys in `report.service.js:274,277` are `cost_of_goods_sold` & `cash_collected`), returning `0`; also omits `outstanding_credit` and custom period bounds validation (`assertPeriodCustomBounds`).
4. **`staff` `get_inventory_summary` (`assistantTools.service.js:359-370`):** Reads `total_units_on_hand`, `active_products_count`, `expired_batches_count`, `near_expiry_batches_count` -> all `undefined` (`report.service.js:690-696` returns `total_units`, `active_products`, `expired_batches`, `near_expiry_batches`); also `report.service.js:655-658` lists inactive `TestSparkling_*` categories with `0` stock.
5. **`staff` `get_damage_summary` (`assistantTools.service.js:440-445`):** Reads `pending_count`, `approved_count`, `rejected_count` -> all `undefined` (`stock.service.js:315-323` returns `pending_reports`, `approved_reports`, `rejected_reports`).
6. **`buildVisualArtifacts` (`assistant.service.js:67`):** Reads `d.date` instead of `d.sale_date` (`report.service.js:328`) -> blank X-axis chart labels.

### C. Frontend & Cart Bugs Verified
- `CartPage.jsx:60, 296-305`: `onChange` calls `handleUpdate` on every keystroke (`parseInt("", 10) || 0` immediately deletes the item!).
- `index.css:55-60`: `input { min-height: 44px; }` stretches `w-4 h-4` checkboxes to `44px`.
- `FeaturedCarousel.jsx:5-54` & `CategoryBento.jsx:10-49`: Hardcode non-existent `Ambo Mineral Water`, `Negus Mango Juice`, `Aqua Addis Spring Water` with `/ crate` units and outdated descriptions; `Hero.jsx` has duplicate `/products` CTAs and ignores `useReducedMotion()`.
- `DashboardPage.jsx:38-48`: Lacks `.catch()` / error state; stalls on infinite spinner on API failure.
- Brand contradictions across `index.html`, `manifest.webmanifest`, `sw.js`, `offline.html`, `InstallPrompt.jsx`, `Header.jsx`, `Footer.jsx`, `Login.jsx`, `Register.jsx`, `AboutPage.jsx`, `ContactPage.jsx` (`Adem Muhye Beverages` / `info@ademmuhye.com` / `+251-XX-XXX-XXXX` / `Wube`).
- Light-mode `Err.jsx` & `Unauthorized.jsx`, `<main>` nested in `ProductsPage.jsx:213`, and stale `/store` link in `OrdersPage.jsx:207`.

### D. Security, Financial & Chapa Findings Verified
- **Security:** `damage_reports.evidence_url` XSS (`stock.controller.js:121`, `DamagesPage.jsx:1142`); wildcard `localhost:*` CORS in `server.js:31-32`; `manager` able to set `credit_limit`/`is_active` via `PUT /api/retailers/:id` (`retailer.controller.js:28-35`) & initial `price` on `POST /api/products` / `POST /api/catalogue/products`; missing rate limiters on `/api/auth/register` & `POST /api/chapa/webhook`+`/callback`; missing `trust proxy` configuration; CSV formula injection (`report.controller.js:191-197`); frontend `App.jsx` & `AdminLayout.jsx` missing per-role guards; `sw.js` missing `/api/online`, `/api/chapa`, `/api/assistant` exclusions.
- **Financial:** `void_sale()` (`030:165-224`) does not void/reverse `payments`/`sale_payments`, reset `sales.amount_paid`/`payment_status`, cancel `deliveries` / `stock_reservations`, and `v_cash_flow` + `report.service.js` do not filter out payments on voided sales; `report.service.js` uses JS float arithmetic (`-456.2999999999993`); `purchase.controller.js:9,11` hardcodes `category` & `size` enums; `withdrawal.service.js:24-30` ignores `withdrawal_date` and uses `<` instead of `<=`; `v_balance_snapshot` omits `quick_sales` receivables; `sale.service.js:152-160` silently defaults missing POS delivery zone rate to `0` instead of rejecting unconfigured zone (`422`); `quick_sales` lacks `payment_method`, `status` (`active`/`voided`), and stock deduction/sync.
- **Chapa Webhook:** `CHAPA_WEBHOOK_SECRET`, `CHAPA_WEBHOOK_BASIC_USER`, `CHAPA_WEBHOOK_BASIC_PASS` are unset (`503`); `chapa.service.js:602,631,724,753` lack `|| data.reference` fallback; `chapa.routes.js` webhook POST lacks rate limiting.

---

## 2. Files & Database Objects Affected

- **Backend Services/Controllers/Routes/Jobs:** `server.js`, `routes/{auth,chapa,retailer,catalogue,product}.routes.js`, `controllers/{auth,purchase,product,catalogue,retailer,stock,report,sale,withdrawal}.controller.js`, `services/{assistant,assistantTools,assistantForecast,report,sale,quick? (sale),purchase,retailer,catalogue,product,withdrawal,chapa,stock}.service.js`.
- **Database (`wube_db_test` ONLY via new migration `036_pre_deployment_financial_and_integrity_fixes.sql` + verified backup before any change):** `quick_sales` (`payment_method`, `status`, `product_id`, `sale_unit`), `sale_payments`/`payments` void/reversal tracking (`is_voided` / `status` instead of deleting immutable rows!), `void_sale()` updated atomically, `v_cash_flow`, `v_monthly_pnl`, `v_balance_snapshot`, `close_month()`, `v_sale_balance`, plus safe sample-data cleanup (and resolution of stale `2026-11-01` `monthly_snapshots` only after investigating exact Nov 2026 transactions).
- **Frontend:** `index.html`, `manifest.webmanifest`, `sw.js`, `offline.html`, `src/index.css`, `src/App.jsx`, `src/utils/{productImages.js,roleUtils.js}`, `src/components/{CustomCursor.jsx,InstallPrompt.jsx}`, `src/components/layout/{Header.jsx,Footer.jsx,AdminLayout.jsx}`, `src/components/home/{Hero.jsx,FeaturedCarousel.jsx,CategoryBento.jsx,StatsStrip.jsx,WhyChooseUs.jsx,CtaBanner.jsx}`, `src/pages/{HomePage.jsx,ProductsPage.jsx,AboutPage.jsx,ContactPage.jsx,Login.jsx,Register.jsx,Err.jsx,Unauthorized.jsx}`, `src/pages/admin/{DashboardPage.jsx,DamagesPage.jsx,SalesPage.jsx,PurchasesPage.jsx,WithdrawalsPage.jsx}`, `src/pages/customer/{CartPage.jsx,CheckoutPage.jsx,OrdersPage.jsx}`.
- **Tests:** `backend/tests/gemini-assistant.test.js`, `pre-gemini-readiness.test.js`, `payment-integrity.test.js`, `chapa-v2-contract.test.js`, `phase1-purchase-supplier.test.js`, plus new comprehensive `tests/pre-deployment-hardening.test.js` covering void sale + reversals, quick_sales stock/payment/balance, decimal precision, RBAC/XSS/CORS/CSV, extensible purchases, withdrawal dates, and `frontend` unit/build verification!

---

## 3. Dependencies, Risks & Mitigations

1. **Immutability Triggers:** `payments`, `audit_log`, `sale_allocations`, `purchase_items`, `stock_movements`, and `monthly_snapshots` have immutability triggers (`trg_*_no_update`/`no_delete`).
   - *Mitigation:* Never bypass or disable triggers to delete audit history! For `payments` / `sale_payments` void reversals during `void_sale()`, add an explicit status/reversal mechanism (or `status TEXT NOT NULL DEFAULT 'active'` + `voided_at` / `voided_by` or exclude voided sales `s.status <> 'voided'` in `v_cash_flow`/`report.service.js`/`payments` queries AND record reversal audit trail without breaking trigger rules on immutable audit logs). Wait: verify whether `payments` or `sale_payments` has `UPDATE` triggers — from `phase0_db_check.json`, `payments` only has `BEFORE INSERT trg_payment_reference` (no no-update trigger!), and `sale_payments` has no no-update trigger! So marking `payments.status = 'voided'` (and `sale_payments.status = 'voided'`, keeping the historical row intact + setting `sales.amount_paid = 0` or preserving historical metadata + `audit_log` entry!) works 100% transactionally without deleting rows OR disabling any triggers!
2. **`monthly_snapshots` Immutability Trigger:** `trg_monthly_snapshots_no_update` and `trg_monthly_snapshots_no_delete` enforce strict immutability. We must inspect Nov 2026 transactions in Phase 6 **before** touching or reporting `2026-11-01`. If `2026-11-01` was an early test snapshot (`created_at = 2026-11-22`, 6 days before real Nov 21–28 activity), do NOT disable triggers silently; investigate first!
3. **`quick_sales` Free-Text Inputs & Historical Rows:** Some historical `quick_sales` rows (`1..12`) used `Eden` (inactive/excluded brand) or didn't match an active product or have stock today. Migration must cleanly preserve historical `quick_sales` rows while adding `payment_method`, `status` (`active`), and integrating future `quickSale()` calls with stock deduction (or FEFO allocation when matching an active product / optional validation so existing historical data stays consistent!).

---

## 4. Ordered Implementation & Test Strategy

1. **Phase 1 — Gemini Assistant (`assistantTools.service.js`, `assistant.service.js`, `report.service.js`, `gemini-assistant.test.js`):** Fix all 6 verified assistant defects + full assertions.
2. **Phase 2 — Cart, Homepage Data, Branding & Dashboard (`CartPage`, `index.css`, `FeaturedCarousel`, `CategoryBento`, `Hero`, `DashboardPage`, branding/error pages):** Real catalogue homepage, safe quantity blur/Enter, normal checkboxes, loading/error states.
3. **Phase 3 — Security & RBAC Hardening:** XSS `evidence_url` validation, CORS `NODE_ENV` guard, retailer `credit_limit`/`is_active` & product initial `price` RBAC, `/register` & webhook rate limits, `trust proxy`, CSV formula sanitization, frontend `PrivateRoute` + `AdminLayout`, `sw.js` exclusions, update `WUBE_SECURITY_AND_RBAC_AUDIT.md`.
4. **Phase 4 — Financial & Business Logic Corrections (+ Backup & Migration `036` on `wube_db_test` ONLY):** Full verified `wube_db_test` backup first -> atomic `void_sale()` + payment/delivery reversals + `v_cash_flow`/`report.service.js` void exclusions, `Decimal` in `report.service.js`, `purchaseItemSchema` extensibility, `quick_sales` stock/method/status/`v_balance_snapshot`, `quick_purchases` deprecation verification, `withdrawal_date` fix, POS missing-zone guard, comprehensive reconciliation & tests.
5. **Phase 5 — Chapa Webhook Readiness:** Verify Chapa v1/v2 signature/Basic Auth/reference extraction (`data.chapa_reference || data.reference`), rate limiting, tests with configured temporary test env inside test runner only (never fabricating real `.env` secrets), document exact `.env` step for user.
6. **Phase 6 — Test DB Sample Data Cleanup (`wube_db_test` ONLY):** Fresh verified backup -> inspect all test vs genuine records & Nov 2026 snapshot -> safe FK-preserving cleanup of verified test fixtures -> full post-cleanup balance & view reconciliation.
7. **Phase 7 — Homepage & UI Polish:** Refined typography/spacing/SVG/existing imagery, restrained GPU-only `prefers-reduced-motion`-safe motion, accessible contrast/modals, navigation/footer completeness, image/bundle build optimization check.
8. **Phase 8 — Automated Verification:** Execute full backend test suite, DB integrity/view/FK verification scripts, confirm `wube_db` untouched, build frontend (`npm run build`), run frontend unit/sanity checks.
9. **Phase 9 — Final Readiness Report (`WUBE_PRE_DEPLOYMENT_FINAL_READINESS_REPORT.md`).**
