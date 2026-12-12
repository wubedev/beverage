# BeveraFlow (Wube Beverage) — Pre-Go Verification Report (Read-Only)

**Generated At:** `2026-12-12T06:44:00Z`  
**Verification Mode:** Read-Only against `wube_db`, `wube_db_test`, `wube_restore_final`; application/view verification executed strictly on disposable `wube_rehearsal`, `wube_status_clone`, and `wube_status_zero`.  
**Phase 8 Status:** **NOT STARTED** (blocked strictly on owner reply `GO PRODUCTION`).

## Executive Verdict

**VERDICT: `CLEAR FOR GO`**

**Reasons:**
1. **Hash Lock Passed (`37/37` files unchanged):** Zero files in [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) changed after the Phase 4 rehearsal timestamp (`2026-12-12T06:01:58.393Z`). Manifest saved at [migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json).
2. **All 7 Failing Suites Diagnosed (`0` Production Bugs):** Every failure on `wube_status_clone` is either a hardcoded legacy `wube_db_test`/driver-count fixture (`2` suites) or a stale pre-Phase-14/15/16 test assertion checking superseded behavior (deducting physical stock on payment verification instead of dispatch, requiring address at checkout instead of dispatch, assigning driver after `complete_sale`, or blocking `'confirmed'` instead of dispatch) (`5` suites).
3. **App-Against-Migrated-Data Passed (`0` SQL Errors):** All four `reportService` functions (`getOverviewAnalytics`, `getSalesAnalytics`, `getFinancialStatement`, `getStockAnalytics`) and all four `assistantTools.service` tools (`get_business_overview`, `get_sales_summary`, `get_cash_flow`, `get_payment_summary`) executed against `wube_rehearsal` with zero SQL errors and matched the `v_*` views to the cent.
4. **Golden Month Passed (`13/13` checks):** All requested P&L, cash flow, withdrawal, inventory, and payable/receivable figures match `expected === actual`. Both production payment table pairs (`purchase_payments` + `supplier_payments` and `payments` + `sale_payments`) are proven via view SQL (`pg_get_viewdef`) and live `wube_rehearsal` queries never to double-count.
5. **Delivery Rates Verified (`30/30` active rows):** All 10 zones (`Qebele 01`–`Qebele 10`) × 3 categories (`Water`, `Soft Drinks`, `Juice`) exist in `delivery_rates` on `wube_rehearsal`, with exactly `3` zero-fee rows (all 3 categories in origin `Qebele 02`).
6. **Audit Triage Clear of Cutover Blockers:** Dev/install-only `cross-spawn` (`eslint`) and install-time `tar` (`bcrypt` -> `@mapbox/node-pre-gyp`) are unreachable at HTTP request runtime; runtime `zod@3.25.76` (high CWE-770, fix `zod@4.6.7` major) and `react-router@6.30.6` (high ReDoS / moderate SSR & open-redirect advisories, fix `react-router-dom@7.18.7` major) are documented non-blocking advisories for planned post-cutover major upgrades.
7. **Phase 8 Preconditions Satisfied:** `0` active sessions on `wube_db`, `wube_restore_final` empty (`0` tables / `0` views / `0` functions), pre-migration dump (`241,695` bytes) and ZIP archive (`42,798,272` bytes) verified present.

---

## 1. Hash Lock (`backend/db/migrations_final`)

**Comparison Baseline:** [phase4_rehearsal_evidence.json](file:///c:/Users/HP/Downloads/wube/backend/db/backups/phase4_rehearsal_evidence.json) `generated_at = 2026-12-12T06:01:58.393Z`.  
**Manifest Saved:** [migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json) (`migration_count = 37`, `any_changed_after_rehearsal = false`).

| # | Filename | Bytes | Last Modified (UTC) | SHA-256 | Changed After Rehearsal? |
|---:|---|---:|---|---|---|
| 1 | `001_users_and_audit.sql` | 2992 | `2026-12-11T21:06:03.281Z` | `b83c6572f3a0cf539ae9fa86b7ca4ed499d7c704a8149eef4c0f7d4ed2e07c35` | No |
| 2 | `002_core_schema.sql` | 22209 | `2026-12-11T21:06:03.283Z` | `8a5f9d6bfaf9a6c86a1134c33c89d7c2f9bb9f497828679bcd0ba1a04c1e6290` | No |
| 3 | `003_views.sql` | 16615 | `2026-12-11T21:06:03.285Z` | `8d9e3f0d3809fbc9b1e972dc3c6a2e1eacb3f5ab09282936a25d7c424fb53b30` | No |
| 4 | `004_functions.sql` | 14378 | `2026-12-11T21:06:03.288Z` | `63de8f406f38a8c88406cf33cb9c025ef6861fae887801d387ea25b6fa086955` | No |
| 5 | `005_quick_transactions.sql` | 3309 | `2026-12-11T21:06:03.290Z` | `9cf31504baba01960ac9d323d00ce185e9594ec8a9ca5d7fb7b8a13bb337ced1` | No |
| 6 | `006_delivery_cost.sql` | 915 | `2026-12-11T21:06:03.292Z` | `b3ec9a1b594153b16122fe78c87fc6f4a950e13212d9d81da1989d26ff8278aa` | No |
| 7 | `007_size_optional.sql` | 1117 | `2026-12-11T21:06:03.293Z` | `0afe0efee66f0af3370196ef0d45ee0b1dcb86622ee062e172d2fbbf3f3083da` | No |
| 8 | `008_products.sql` | 5783 | `2026-12-11T21:06:03.294Z` | `45fe335c2c5498b9a0a3cf7c85238441dac5668260c04212cf3e876028f6c428` | No |
| 9 | `009_partial_payments.sql` | 5898 | `2026-12-11T21:06:03.296Z` | `c698271e7487a00ffc937299ad18bd49396aab6791b5c9bad15b4da3018e82e0` | No |
| 10 | `010_normalize_catalogue.sql` | 17206 | `2026-12-11T21:06:03.296Z` | `f0b76f39c51ab0b41948eb8318b210d1125a49b3c572ce8333dd216f5dc5e26d` | No |
| 11 | `011_supplier_phone_unique.sql` | 1560 | `2026-12-11T21:06:03.298Z` | `ec8d876a517999f1178b0cd6dc6825af4ff828b85bb76d34188e3cc1eed1c407` | No |
| 12 | `012_db_functions.sql` | 17094 | `2026-12-11T21:06:03.299Z` | `f950806a7e241cae013dc5430d8b120d71ee4014750f97e1bb6fd19ff7eaefda` | No |
| 13 | `014_fix_fefo_expired_stock_clean.sql` | 1547 | `2026-12-11T21:06:03.302Z` | `ed915260a8eb267e4cafc6408bea20a7dae87d6b93ea502a20f46a1314cc20ae` | No |
| 14 | `015_fix_inactive_product_protection.sql` | 8237 | `2026-12-11T21:06:03.303Z` | `ebcf5c9ae5d0e41c11793c5f6637bb88078001de5bb2109227666637e03f5966` | No |
| 15 | `016_enforce_catalogue_constraints.sql` | 5129 | `2026-12-11T21:06:03.305Z` | `5d68395102179db9d9d2c867a7c4393c751907e8e42ed6643e78feaf1cc9deca` | No |
| 16 | `017_add_image_to_pos_catalog.sql` | 979 | `2026-12-11T21:06:03.307Z` | `2c12424c05d36f353f3dfefb71efed29fd6b5f7218bcebbc62b6d340fb1fdd34` | No |
| 17 | `022_purchase_unit_column.sql` | 311 | `2026-12-11T21:06:03.309Z` | `b96bf7e5eb62e490a8d3af862032bcb5c80fbf96f2ed4e34a70e063c832383a7` | No |
| 18 | `025_category_unit_architecture.sql` | 14113 | `2026-12-11T21:06:03.310Z` | `ab45cc945a05fad26e722f388a3c4775c552103abff47016a4d8312cdbc6bcce` | No |
| 19 | `026_retailer_activation_status.sql` | 7209 | `2026-12-11T21:06:03.311Z` | `2b5381ae6868167feaedf229161cc5edd3430579d9ba068d98a707a9ef22a24b` | No |
| 20 | `027_expiry_notifications.sql` | 1170 | `2026-12-11T21:06:03.312Z` | `f821dc914959a26ccbe4ee8a6b82462915040addf7942a0b5c189dd6e79d048d` | No |
| 21 | `028_expense_void_and_methods.sql` | 8004 | `2026-12-11T21:06:03.313Z` | `38157f009321d19e031564ca32eee7c748930beb3c9d12e3629ff57e33e7250e` | No |
| 22 | `029_damage_management.sql` | 7479 | `2026-12-12T05:35:05.710Z` | `e2524c6fd2615081b2c9ff8111c6f8d35d059ea48b41470e82414ce8cc9ae0a0` | No |
| 23 | `030_online_ordering_enhancements.sql` | 10263 | `2026-12-11T21:06:03.316Z` | `36bf23b57352f8a125fd55b202743fdce9a314a07f1f1d90b1eb107fdfc4879b` | No |
| 24 | `031_customer_address_coords.sql` | 607 | `2026-12-11T21:06:03.318Z` | `76b36b8822c52fbc770c59434b3d75ac070c55e1c7be58fa5f7841821b0249af` | No |
| 25 | `032_extensible_catalogue_management.sql` | 1686 | `2026-12-11T21:06:03.320Z` | `59246d177dca34741528f701614672d7cfec3d8592d3f1658fc17e0c26956d7b` | No |
| 26 | `033_pre_gemini_financial_and_integrity_fixes.sql` | 17627 | `2026-12-11T21:07:04.763Z` | `195ca774d02b74ef9d1f26ccd3ebe4c4e193b1d9fb5f68b6ace95f56ce033af1` | No |
| 27 | `035_qebele_delivery_rates.sql` | 2335 | `2026-12-11T21:06:24.978Z` | `9c250e8e3697e9f5ab0e91333d5dce42dd306a864403693dc3955ed4ebbf4fdc` | No |
| 28 | `036_pre_deployment_financial_and_integrity_fixes.sql` | 20797 | `2026-12-11T21:06:24.981Z` | `53ab2073cc8d12a71e6d19e89ec0654bc62a8a7bd7110f92706f08da1df29165` | No |
| 29 | `037_fix_create_sale_with_payment_unit.sql` | 7120 | `2026-12-11T21:06:03.326Z` | `5c0b227af5fc0dd5d04d4a0d0528dc6848cfdf1855a4ca626648b781e1a3c090` | No |
| 30 | `038_financial_cash_and_order_corrections.sql` | 15955 | `2026-12-11T21:06:24.985Z` | `ee3b0d1faf4ac6f740ddb5e1efcbbbf01a3717e5d5ea6dcb86867b7b0efc6caa` | No |
| 31 | `039_delivery_transport_drivers_and_confirmations.sql` | 4251 | `2026-12-11T21:06:24.986Z` | `b2908c6f5482bc3a6d1f6997f11c2c27d8498af51dbc1fbea63db47ebdf82319` | No |
| 32 | `040_order_requests_and_customer_updates.sql` | 4383 | `2026-12-11T21:06:24.988Z` | `489eac38ee8796174ea2fcd8fe1ade693404d7e11b317e7ce36cf498ad4875f1` | No |
| 33 | `041_user_password_lifecycle.sql` | 1406 | `2026-12-11T21:06:24.989Z` | `675d13108ffccafe0064ccfa0d6da4185021ef6150c89dcecf4b552b59fc4ee3` | No |
| 34 | `042_account_recovery_and_security.sql` | 2820 | `2026-12-11T21:06:24.990Z` | `c3783a80ee43c8370d85d2d95c5a88c678be3fac2e17b5764c2f10988206c4eb` | No |
| 35 | `043_all_authenticated_user_ordering.sql` | 5312 | `2026-12-12T05:23:27.841Z` | `db54b30dc3b76662a6771d26449ea1f7a0b88eedeae088db693f1c4eae82b116` | No |
| 36 | `044_reconcile_qebele_delivery_rates.sql` | 2633 | `2026-12-11T21:06:24.993Z` | `50c711bf35588439a46b5b72f0ff4a03e56bf833054163ba03601e3995c5e852` | No |
| 37 | `045_order_lifecycle_returns_and_reservation_hardening.sql` | 9767 | `2026-12-11T21:06:24.994Z` | `53c290ad96a990e45bf62a94835b1abe356fc9b9b9bf7d5728db518650f02e1e` | No |

---

## 2. Failing Test Suites (`7/29` suites on `wube_status_clone`, `8` individual tests failing out of `128`)

All 7 suites were re-executed verbatim with `node --test --test-reporter=spec` against `wube_status_clone` (evidence saved in `backend/db/backups/pre_go_evidence.json`). Zero product bugs exist in any of the 7 suites.

### Suite 1: `tests/delivery-and-gemini-ui.test.js` (`0/1` passed, `1` failed)
- **Test Name:** `Warehouse Pickup transport choices, Official Company Drivers (Seid & Biniyam), Driver Dashboard Scoping, Receipt Confirmation & Gemini BI Artifacts`
- **Class:** Pure Fixture / Seeded-State Assumption
- **Exact Error:**
```text
test at tests\delivery-and-gemini-ui.test.js:205:3
✖ Warehouse Pickup transport choices, Official Company Drivers (Seid & Biniyam), Driver Dashboard Scoping, Receipt Confirmation & Gemini BI Artifacts (25.4782ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  4 !== 2
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\delivery-and-gemini-ui.test.js:216:12)
```
- **Test Assumption vs Current State / Production Proof:** Line `216` assumes `company_drivers` contains strictly `2` active rows (`['Biniyam', 'Seid']`). `wube_status_clone` (restored from `wube_db_test`) holds `4` active company drivers (`Seid`, `Biniyam`, plus `2` driver rows left by prior dev/test runs in `wube_db_test`). On migrated production (`wube_rehearsal`), `039` seeds exactly `Seid` and `Biniyam`, and `GET /api/online/drivers` intentionally returns all active `company_drivers`.

### Suite 2: `tests/online-concurrency-financial.test.js` (`2/3` passed, `1` failed)
- **Test Name:** `Duplicate Chapa webhook + verify race fulfills ONCE with Dozen FEFO COGS & reconciles report split`
- **Class:** Obsolete Pre-Lifecycle Test Assertion
- **Exact Error:**
```text
test at tests\online-concurrency-financial.test.js:259:3
✖ Duplicate Chapa webhook + verify race fulfills ONCE with Dozen FEFO COGS & reconciles report split (354.3293ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  0 !== 2
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\online-concurrency-financial.test.js:345:12)
```
- **Test Assumption vs Current Rule / Production Proof:** Lines `330–344` ALL passed (`payCount.c === 1`, `spCount.c === 1`, `delCount.c === 1` — payment & delivery idempotency verified under race). Line `345` asserts `movRows.length === 2` (`stock_movements WHERE movement_type = 'sale'`) immediately after `verifyPayment` + `handleWebhook`. Under the approved order-lifecycle rule implemented in [chapa.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/chapa.service.js#L719-L742) and [online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L2139-L2142), payment verification protects `stock_reservations` without deducting physical stock; FEFO `stock_movements` execute once at **dispatch** via `ensureStockAllocatedOnce`.

### Suite 3: `tests/online-security-rbac.test.js` (`1/2` passed, `1` failed)
- **Test Name:** `Staff access, Pickup filter, Driver scoping, unpaid dispatch lock & audit trail`
- **Class:** Obsolete Pre-Lifecycle Test Assertion
- **Exact Error:**
```text
test at tests\online-security-rbac.test.js:164:3
✖ Staff access, Pickup filter, Driver scoping, unpaid dispatch lock & audit trail (364.9049ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  200 !== 409
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\online-security-rbac.test.js:222:12)
```
- **Test Assumption vs Current Rule / Production Proof:** Lines `218–222` call `PATCH /api/online/deliveries/${unpaidPendingSaleId}/status` with `{ status: 'confirmed', by_sale: true }` expecting `409`. Under [online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L2105-L2137), `'confirmed'` is permitted on unpaid orders (and calls `protectOrderReservations`) whereas `UNPAID_ORDER_DISPATCH_BLOCKED` (`409`) enforces paid status before `assignDriver` (`line 1883`) and `'dispatched'` / `'out_for_delivery'` / `'in_transit'` / `'delivered'` transitions (`lines 2105–2108`).

### Suite 4: `tests/order-requests-and-messages.test.js` (`2/3` passed, `1` failed)
- **Test Name:** `Cancellation rejection preserves order/stock, order_correction works, driver hides private notes, and unpaid zone update formats numeric rate cleanly`
- **Class:** Obsolete Pre-Lifecycle Fixture Setup
- **Exact Error:**
```text
test at tests\order-requests-and-messages.test.js:566:3
✖ Cancellation rejection preserves order/stock, order_correction works, driver hides private notes, and unpaid zone update formats numeric rate cleanly (236.7757ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  409 !== 200
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\order-requests-and-messages.test.js:665:14)
```
- **Test Assumption vs Current Rule / Production Proof:** Helper `placeAndPayOrder()` on [order-requests-and-messages.test.js](file:///c:/Users/HP/Downloads/wube/backend/tests/order-requests-and-messages.test.js#L207) directly runs `SELECT complete_sale($1)` (setting `sales.status = 'completed'` and allocating batches) before line `660` calls `PATCH /api/online/deliveries/${paidSaleId}/assign`. Under [online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L1890-L1899), `DRIVER_ASSIGNMENT_LOCKED` (`409`) intentionally prevents driver assignment/reassignment once items have left stock (`sale_status === 'completed' || allocRows.length > 0`). In real production flow, paid orders remain `sales.status = 'pending'` until dispatch, so driver assignment before dispatch succeeds cleanly.

### Suite 5: `tests/payment-integrity.test.js` (`6/8` passed, `2` failed)
- **Test Names:**
  1. `Historical 800 ETB payment verification (read-only)` (`line 344`)
  2. `Historical 660 ETB payment verification (read-only)` (`line 370`)
- **Class:** Pure Fixture / Hardcoded Legacy Snapshot Assumption
- **Exact Error:**
```text
test at tests\payment-integrity.test.js:327:1
✖ Historical 800 ETB payment verification (read-only) (6.2701ms)
  AssertionError [ERR_ASSERTION]: Historical payment should be 800
  + actual - expected
  
  + '70000.00'
  - '800.00'
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\payment-integrity.test.js:344:12)

test at tests\payment-integrity.test.js:354:1
✖ Historical 660 ETB payment verification (read-only) (3.9881ms)
  AssertionError [ERR_ASSERTION]: Historical payment should be 660
  + actual - expected
  
  + '1620.00'
  - '660.00'
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\payment-integrity.test.js:370:12)
```
- **Test Assumption vs Current State / Production Proof:** All 6 transactional payment sync tests passed (`6/8`). The two trailing read-only tests hardcode `purchase_id = 1` (`800.00`) and `sale_id = 1` (`660.00`) from an older golden-month seed, whereas `wube_status_clone` has different PK=`1` historical rows (`70000.00` and `1620.00`). Cannot affect production code.

### Suite 6: `tests/phase2-login-role-security.test.js` (`4/5` passed, `1` failed)
- **Test Name:** `5. Driver isolation, catalog/financial restrictions, suspended retailer enforcement & cross-retailer ownership checks`
- **Class:** Obsolete Pre-Lifecycle Fixture Setup
- **Exact Error:**
```text
test at tests\phase2-login-role-security.test.js:707:3
✖ 5. Driver isolation, catalog/financial restrictions, suspended retailer enforcement & cross-retailer ownership checks (2662.2418ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  false !== true
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\phase2-login-role-security.test.js:822:12)
```
- **Test Assumption vs Current Rule / Production Proof:** On [phase2-login-role-security.test.js](file:///c:/Users/HP/Downloads/wube/backend/tests/phase2-login-role-security.test.js#L814), the test executes `SELECT complete_sale($1)` on `orderBId` before calling `PATCH /api/online/deliveries/${orderBId}/assign` on line `817`. Under the current [online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L1890-L1899) guard (`DRIVER_ASSIGNMENT_LOCKED`), assignment is rejected (`409`, `success: false`) precisely because stock already left via `complete_sale()`. Moving driver assignment before dispatch resolves the test expectation without altering business logic.

### Suite 7: `tests/task2-cart-address.test.js` (`1/2` passed, `1` failed)
- **Test Name:** `Checkout validates delivery address & persists structured address + optional coordinates; Pickup is free`
- **Class:** Obsolete Pre-Lifecycle Test Assertion
- **Exact Error:**
```text
test at tests\task2-cart-address.test.js:204:3
✖ Checkout validates delivery address & persists structured address + optional coordinates; Pickup is free (158.328ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  
  201 !== 400
  
      at TestContext.<anonymous> (C:\Users\HP\Downloads\wube\backend\tests\task2-cart-address.test.js:217:12)
```
- **Test Assumption vs Current Rule / Production Proof:** Line `206` sends `POST /api/online/orders` with `delivery_type: 'owner_delivery'` and no address expecting HTTP `400`. Under the approved deferred-address ordering rule ([online.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L539-L540) and [L2122-L2132](file:///c:/Users/HP/Downloads/wube/backend/services/online.service.js#L2122-L2132)), checkout intentionally accepts initial order requests (`201`, marking `delivery_details_confirmed = false`) and enforces `422 DELIVERY_DETAILS_REQUIRED` before dispatch.

---

## 3. App-Against-Migrated-Data (`wube_rehearsal` / `wube_user`)

Executed with process-level connection override to `wube_rehearsal` (`db: wube_rehearsal, usr: wube_user`). **Zero SQL errors occurred across any service function or AI assistant tool.**

### Report Services & Assistant Tools Output (Custom All-History Window `2020-01-01`..`2030-12-31` & `this_month`)

```json
{
  "overviewAll.kpis": {
    "gross_sales": 100,
    "cash_collected": 1040,
    "outstanding_credit": 0,
    "debtors_count": 0,
    "cost_of_goods_sold": 900,
    "operating_expenses": 10000,
    "damage_loss": 0,
    "gross_profit": -800,
    "net_profit": -10800,
    "profit_margin": -10800,
    "sales_count": 1,
    "delivery_revenue": 0,
    "owner_withdrawals": 300,
    "available_cash": -21560,
    "cash_expenses_paid": 10000,
    "total_payable": 3500,
    "supplier_payable": 3500,
    "expense_payable": 0,
    "inventory_value": 14900
  },
  "finAll.income_statement": {
    "net_product_sales": 100,
    "delivery_revenue": 0,
    "gross_sales_revenue": 100,
    "cost_of_goods_sold": 900,
    "gross_profit": -800,
    "operating_expenses": 10000,
    "damage_loss": 0,
    "net_profit": -10800,
    "profit_margin": -10800
  },
  "finAll.cash_flow_statement": {
    "cash_inflows": { "total": 1040, "cash_received": 1040, "bank_transfers": 0, "mobile_money": 0, "chapa_online": 0 },
    "cash_outflows": { "total": 22600, "supplier_payments": 12300, "operating_expenses": 10000, "owner_withdrawals": 300 },
    "net_cash_flow": -21560,
    "available_cash": -21560
  },
  "finAll.balance_sheet": {
    "available_cash": -21560,
    "inventory_value": 14900,
    "total_receivable": 0,
    "supplier_payable": 3500,
    "expense_payable": 0,
    "total_payable": 3500
  },
  "getSalesAnalytics (custom 2020..2030)": {
    "daily_trend": [{ "sale_date": "2026-11-27T21:00:00.000Z", "num_sales": 1, "total_revenue": 100, "product_revenue": 100, "delivery_revenue": 0 }],
    "by_category": [{ "category_name": "Soft Drinks", "sales_count": 1, "total_quantity": 2, "total_revenue": 100, "unit": "Crates" }],
    "top_products": [{ "product_id": 5, "product_name": "Pepsi", "units_sold": 2, "revenue": 100 }],
    "top_retailers": [{ "retailer_id": 2, "business_name": "Walk-in Customer", "sales_count": 1, "period_spend": 100 }]
  },
  "getStockAnalytics().summary": {
    "inventory_value": 13100,
    "total_units": 28,
    "active_products": 2,
    "expired_batches": 0,
    "near_expiry_batches": 0
  }
}
```

```json
{
  "assistantTools.get_business_overview": {
    "gross_sales": 100,
    "cash_collected": 1040,
    "cost_of_goods_sold": 900,
    "operating_expenses": 10000,
    "gross_profit": -800,
    "net_profit": -10800,
    "owner_withdrawals": 300,
    "available_cash": -21560,
    "supplier_payable": 3500,
    "inventory_value": 14900
  },
  "assistantTools.get_sales_summary": {
    "order_payment_split": { "completed_orders": 1, "paid_count": 1, "partial_count": 0, "unpaid_credit_count": 0, "avg_sale_value": "100.00", "regular_sales_total": "100.00" }
  },
  "assistantTools.get_cash_flow": {
    "cash_flow_statement": {
      "cash_inflows": { "total": 1040, "cash_received": 1040, "bank_transfers": 0, "mobile_money": 0, "chapa_online": 0 },
      "cash_outflows": { "total": 22600, "supplier_payments": 12300, "operating_expenses": 10000, "owner_withdrawals": 300 },
      "net_cash_flow": -21560,
      "available_cash": -21560
    },
    "monthly_cash_flow": [{ "month": "2026-11-01", "cash_in": "1040.00", "cash_out_suppliers": "12300.00", "cash_out_expenses": "10000.00", "cash_out_withdrawals": "300.00", "cash_out": "22600.00", "net_cash_flow": "-21560.00" }]
  },
  "assistantTools.get_payment_summary": {
    "total_collected_etb": "1040.00",
    "regular_collected": "1040.00",
    "cash": "1040.00",
    "bank": "0.00",
    "mobile": "0.00",
    "chapa": "0.00",
    "quick_sales_collected": "0.00"
  }
}
```

### Direct Equality vs Canonical `v_*` Views on `wube_rehearsal`

| Metric | Service / Assistant Tool Value | Canonical PostgreSQL View Value | Match? |
|---|---:|---:|---|
| Revenue (All History) | `100` (`overviewAll`, `finAll`, `get_sales_summary`) | `v_monthly_pnl.revenue = 100.00` | Exact (`100 = 100.00`) |
| COGS (All History) | `900` (`overviewAll`, `finAll`) | `v_monthly_pnl.cost_of_goods = 900.00` | Exact (`900 = 900.00`) |
| Gross Profit | `-800` (`overviewAll`, `finAll`) | `v_monthly_pnl.gross_profit = -800.00` | Exact (`-800 = -800.00`) |
| Operating Expenses | `10000` (`overviewAll`, `finAll`) | `v_monthly_pnl.expenses = 10000.00` | Exact (`10000 = 10000.00`) |
| Damage Loss | `0` (`overviewAll`, `finAll`) | `v_monthly_pnl.damage_loss = 0` | Exact (`0 = 0`) |
| Net Profit | `-10800` (`overviewAll`, `finAll`) | `v_monthly_pnl.net_profit = -10800.00` | Exact (`-10800 = -10800.00`) |
| Cash In / Collected | `1040` (`overviewAll`, `finAll`, `get_cash_flow`, `get_payment_summary`) | `v_cash_flow.cash_in = 1040.00` | Exact (`1040 = 1040.00`) |
| Cash Out (Suppliers) | `12300` (`finAll`, `get_cash_flow`) | `v_cash_flow.cash_out_suppliers = 12300.00` | Exact (`12300 = 12300.00`) |
| Cash Out (Expenses) | `10000` (`finAll`, `get_cash_flow`) | `v_cash_flow.cash_out_expenses = 10000.00` | Exact (`10000 = 10000.00`) |
| Cash Out (Withdrawals) | `300` (`overviewAll`, `finAll`, `get_cash_flow`) | `v_cash_flow.cash_out_withdrawals = 300.00` | Exact (`300 = 300.00`) |
| Total Cash Out | `22600` (`finAll`, `get_cash_flow`) | `v_cash_flow.cash_out = 22600.00` | Exact (`22600 = 22600.00`) |
| Net Cash Flow / Available Cash | `-21560` (`overviewAll`, `finAll`, `get_cash_flow`) | `v_cash_flow.net_cash_flow = -21560.00` / `v_balance_snapshot.available_cash = -21560.00` | Exact (`-21560 = -21560.00`) |
| Supplier Payable | `3500` (`overviewAll`, `finAll`, `overviewMonth`) | `v_balance_snapshot.supplier_payable = 3500.00` / `SUM(v_supplier_debt.total_debt) = 3500.00` | Exact (`3500 = 3500.00`) |
| Retailer Receivable | `0` (`overviewAll`, `finAll`, `overviewMonth`) | `v_balance_snapshot.total_receivable = 0` / `SUM(v_retailer_debt.total_debt) = 0.00` / `v_dashboard_kpis.total_receivable = 0` | Exact (`0 = 0.00`) |
| Total Inventory Value | `14900` (`overviewAll`, `finAll`, `overviewMonth`) | `v_balance_snapshot.inventory_value = 14900.00` / `SUM(v_stock_by_product.total_stock_value) = 14900.00` | Exact (`14900 = 14900.00`) |
| Current Month (`2026-12`) | `overviewMonth`: `gross_sales = 0`, `sales_count = 0`, `cash_collected = 0` | `v_dashboard_kpis`: `sales_this_month = 0`, `revenue_this_month = 0`, `collections_this_month = 0` | Exact (`0 = 0`) |

> **Active vs Inactive Batch Note (`getStockAnalytics` vs `v_stock_by_product`):** On `wube_rehearsal`, `getStockAnalytics()` filters `WHERE p.is_active = true` (`2` active products: `7Up` `5,000.00` + `Pepsi` `8,100.00` = `13,100.00`, `28` units), whereas `v_stock_by_product` and `v_balance_snapshot.inventory_value` include all positive `stock_batches` (`14,900.00`, `38` units), including `10` units worth `1,800.00` on deactivated `product_id = 1` (`Eden Water`, `is_active = false`).

---

## 4. Golden Month & Double-Count Proof

### A. Golden Month (`golden-month.manual.js` on `wube_status_zero` — `13/13` checks passed)

Verbatim checks from `stepB6_final_verification.json`:

| Metric | Expected | Actual | Result |
|---|---:|---:|---|
| Revenue | `660.00` | `660.00` | PASS |
| Cost (COGS) | `540.00` | `540.00` | PASS |
| Gross Profit | `120.00` | `120.00` | PASS |
| Expenses | `100.00` | `100.00` | PASS |
| Damage Loss | `180.00` | `180.00` | PASS |
| Net Profit | `-160.00` | `-160.00` | PASS |
| Owner Withdrawals (separate) | `50.00` | `50.00` | PASS |
| Cash In | `660.00` | `660.00` | PASS |
| Cash Out | `950.00` | `950.00` | PASS |
| Cash Flow | `-290.00` | `-290.00` | PASS |
| Inventory Value | `1080.00` | `1080.00` | PASS |
| Supplier Owed | `1000.00` | `1000.00` | PASS |
| Retailer Owed | `0.00` | `0.00` | PASS |

### B. Which Payment Tables Each View Reads & Why Double Counting Is Impossible

Wube production holds mirrored historical payment table pairs (`payments` + `sale_payments` for customer receipts; `supplier_payments` + `purchase_payments` for supplier disbursements):
- **`v_cash_flow` and `v_balance_snapshot`:**
  - Customer cash inflows read **ONLY** `payments p JOIN sales s` (`p.status = 'active' AND s.status <> 'voided'`) + `quick_sales` (`status = 'active'`). Neither view reads `sale_payments`.
  - Supplier cash outflows read **ONLY** `supplier_payments`. Neither view reads `purchase_payments`.
- **`v_sale_balance` and `v_retailer_debt`:** Read **ONLY** `payments` (`status = 'active'`) joined to completed `sales`; never read `sale_payments`.
- **`v_purchase_balance`:** Reads **ONLY** `supplier_payments` (`WHERE sp.purchase_id = p.purchase_id`); never reads `purchase_payments`.
- **`v_supplier_debt`:** Partitions supplier payments strictly by link status: sums `purchase_payments pp` (joined to `purchases p WHERE p.status <> 'voided'`) **PLUS** `supplier_payments WHERE supplier_payments.purchase_id IS NULL` (`legacy_sp`). Any payment row linked to a purchase (`purchase_id IS NOT NULL`) in `supplier_payments` is excluded from `legacy_sp` and read solely via `purchase_payments`, preventing double counting.

### C. SQL Proof Query Results on `wube_rehearsal`

```json
{
  "purchases_total_non_voided": "15800.00",
  "purchases_amount_paid_header": "12300.00",
  "payTableSums": {
    "purchase_payments": { "row_count": 4, "total_amount": "12300.00", "with_purchase_id": "12300.00" },
    "supplier_payments": { "row_count": 4, "total_amount": "12300.00", "with_purchase_id": "12300.00" },
    "payments":          { "row_count": 1, "total_amount": "1040.00",  "active_amount": "1040.00", "with_sale_id": "1040.00" },
    "sale_payments":     { "row_count": 1, "total_amount": "1040.00",  "active_amount": "1040.00", "with_sale_id": "1040.00" },
    "expense_payments":  { "row_count": 0, "total_amount": "0.00" }
  },
  "views_computed": {
    "v_cash_flow.cash_in": "1040.00",
    "v_cash_flow.cash_out_suppliers": "12300.00",
    "v_cash_flow.cash_out": "22600.00",
    "v_cash_flow.net_cash_flow": "-21560.00",
    "v_supplier_debt_sum": "3500.00",
    "v_purchase_balance_sum_balance": "3500.00",
    "v_balance_snapshot.supplier_payable": "3500.00",
    "v_retailer_debt_sum": "0.00"
  }
}
```
Notice `purchase_payments` (`12,300.00`) and `supplier_payments` (`12,300.00`, all `with_purchase_id`) both exist in `wube_rehearsal`, yet:
- `v_cash_flow.cash_out_suppliers` = **`12,300.00`** (NOT `24,600.00`)
- `v_supplier_debt` = `15,800.00 - 12,300.00` = **`3,500.00`** (NOT `15,800 - 24,600 = -8,800`)
- `payments` (`1,040.00`) and `sale_payments` (`1,040.00`) both exist in `wube_rehearsal`, yet `v_cash_flow.cash_in` = **`1,040.00`** (NOT `2,080.00`).

#### Verbatim `pg_get_viewdef(..., true)` Payment Table Definitions on `wube_rehearsal`
```sql
-- v_cash_flow (reads payments + quick_sales for cash_in; supplier_payments for cash_out_suppliers)
ci_reg AS (
  SELECT date_trunc('month'::text, (p.created_at AT TIME ZONE 'Africa/Addis_Ababa'::text))::date AS month,
         sum(p.amount) AS total
  FROM payments p JOIN sales s ON s.sale_id = p.sale_id
  WHERE p.status = 'active'::text AND s.status <> 'voided'::text
  GROUP BY 1
),
sp AS (
  SELECT date_trunc('month'::text, (supplier_payments.created_at AT TIME ZONE 'Africa/Addis_Ababa'::text))::date AS month,
         sum(supplier_payments.amount) AS total
  FROM supplier_payments
  GROUP BY 1
)

-- v_balance_snapshot (reads payments + quick_sales for total_cash_in; supplier_payments for total_cash_out; v_supplier_debt & v_sale_balance for AP/AR)
SELECT COALESCE((SELECT sum(p_1.amount) FROM payments p_1 JOIN sales s ON s.sale_id = p_1.sale_id
                 WHERE p_1.status = 'active'::text AND s.status <> 'voided'::text), 0::numeric)
     + COALESCE((SELECT sum(qs.amount_paid) FROM quick_sales qs WHERE qs.status::text = 'active'::text), 0::numeric) AS total_cash_in,
       COALESCE((SELECT sum(supplier_payments.amount) FROM supplier_payments), 0::numeric)
     + ... AS total_cash_out;

-- v_supplier_debt (reads purchase_payments + ONLY unlinked supplier_payments WHERE purchase_id IS NULL)
COALESCE(payment_totals.total_paid, 0::numeric) + COALESCE(legacy_sp.total_paid, 0::numeric) AS total_paid
-- payment_totals: FROM purchase_payments pp JOIN purchases p ON pp.purchase_id = p.purchase_id WHERE p.status <> 'voided'
-- legacy_sp:      FROM supplier_payments WHERE supplier_payments.purchase_id IS NULL

-- v_purchase_balance (reads ONLY supplier_payments WHERE sp.purchase_id = p.purchase_id)
LEFT JOIN supplier_payments sp ON sp.purchase_id = p.purchase_id

-- v_sale_balance & v_retailer_debt (read ONLY payments WHERE status = 'active')
LEFT JOIN payments p ON p.sale_id = s.sale_id AND p.status = 'active'::text
```

---

## 5. Delivery Rates (`30` Rows on `wube_rehearsal`)

- **Total rows:** `30` (`is_active = true` for all 30, `origin_qebele = 'Qebele 02'`)
- **Rows with fee `0`:** **`3`** (`Qebele 02`: `Water`, `Soft Drinks`, `Juice` — all `0.00`)

| # | `rate_id` | Zone | `category_id` | Category | `fee_per_order` | `fee_per_crate` | `fee_per_unit` | `origin_qebele` | `is_active` |
|---:|---:|---|---:|---|---:|---:|---:|---|---|
| 1 | 1 | `Qebele 01` | 1 | Water | 0.00 | 10.00 | 10.00 | `Qebele 02` | `true` |
| 2 | 3 | `Qebele 01` | 12 | Soft Drinks | 0.00 | 10.00 | 10.00 | `Qebele 02` | `true` |
| 3 | 2 | `Qebele 01` | 13 | Juice | 0.00 | 10.00 | 10.00 | `Qebele 02` | `true` |
| 4 | 4 | `Qebele 02` | 1 | Water | 0.00 | 0.00 | **0.00** | `Qebele 02` | `true` |
| 5 | 6 | `Qebele 02` | 12 | Soft Drinks | 0.00 | 0.00 | **0.00** | `Qebele 02` | `true` |
| 6 | 5 | `Qebele 02` | 13 | Juice | 0.00 | 0.00 | **0.00** | `Qebele 02` | `true` |
| 7 | 7 | `Qebele 03` | 1 | Water | 0.00 | 10.00 | 10.00 | `Qebele 02` | `true` |
| 8 | 9 | `Qebele 03` | 12 | Soft Drinks | 0.00 | 10.00 | 10.00 | `Qebele 02` | `true` |
| 9 | 8 | `Qebele 03` | 13 | Juice | 0.00 | 10.00 | 10.00 | `Qebele 02` | `true` |
| 10 | 10 | `Qebele 04` | 1 | Water | 0.00 | 20.00 | 20.00 | `Qebele 02` | `true` |
| 11 | 12 | `Qebele 04` | 12 | Soft Drinks | 0.00 | 20.00 | 20.00 | `Qebele 02` | `true` |
| 12 | 11 | `Qebele 04` | 13 | Juice | 0.00 | 20.00 | 20.00 | `Qebele 02` | `true` |
| 13 | 13 | `Qebele 05` | 1 | Water | 0.00 | 30.00 | 30.00 | `Qebele 02` | `true` |
| 14 | 15 | `Qebele 05` | 12 | Soft Drinks | 0.00 | 30.00 | 30.00 | `Qebele 02` | `true` |
| 15 | 14 | `Qebele 05` | 13 | Juice | 0.00 | 30.00 | 30.00 | `Qebele 02` | `true` |
| 16 | 16 | `Qebele 06` | 1 | Water | 0.00 | 40.00 | 40.00 | `Qebele 02` | `true` |
| 17 | 18 | `Qebele 06` | 12 | Soft Drinks | 0.00 | 40.00 | 40.00 | `Qebele 02` | `true` |
| 18 | 17 | `Qebele 06` | 13 | Juice | 0.00 | 40.00 | 40.00 | `Qebele 02` | `true` |
| 19 | 19 | `Qebele 07` | 1 | Water | 0.00 | 50.00 | 50.00 | `Qebele 02` | `true` |
| 20 | 21 | `Qebele 07` | 12 | Soft Drinks | 0.00 | 50.00 | 50.00 | `Qebele 02` | `true` |
| 21 | 20 | `Qebele 07` | 13 | Juice | 0.00 | 50.00 | 50.00 | `Qebele 02` | `true` |
| 22 | 22 | `Qebele 08` | 1 | Water | 0.00 | 60.00 | 60.00 | `Qebele 02` | `true` |
| 23 | 24 | `Qebele 08` | 12 | Soft Drinks | 0.00 | 60.00 | 60.00 | `Qebele 02` | `true` |
| 24 | 23 | `Qebele 08` | 13 | Juice | 0.00 | 60.00 | 60.00 | `Qebele 02` | `true` |
| 25 | 25 | `Qebele 09` | 1 | Water | 0.00 | 70.00 | 70.00 | `Qebele 02` | `true` |
| 26 | 27 | `Qebele 09` | 12 | Soft Drinks | 0.00 | 70.00 | 70.00 | `Qebele 02` | `true` |
| 27 | 26 | `Qebele 09` | 13 | Juice | 0.00 | 70.00 | 70.00 | `Qebele 02` | `true` |
| 28 | 28 | `Qebele 10` | 1 | Water | 0.00 | 80.00 | 80.00 | `Qebele 02` | `true` |
| 29 | 30 | `Qebele 10` | 12 | Soft Drinks | 0.00 | 80.00 | 80.00 | `Qebele 02` | `true` |
| 30 | 29 | `Qebele 10` | 13 | Juice | 0.00 | 80.00 | 80.00 | `Qebele 02` | `true` |

---

## 6. Critical & High `npm audit` Triage (`npm audit fix` NOT run)

### Backend (`npm --prefix backend audit --json` + `npm ls`)

| Package | Max Severity | Installed & Affected Range | Dependency Path (`npm ls`) | Reachability | Fix Available |
|---|---|---|---|---|---|
| `cross-spawn` | **Critical** (`GHSA-ghv9-86vm-4v8m`, + 2 High: `GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f`) | `7.0.6` (`7.0.0 - 7.1.0`) | `wube-beverage-backend@0.0.1` → `eslint@9.39.5` → `cross-spawn@7.0.6` (`devDependencies` only) | **Dev/Lint-time only** (absent from `npm ls --omit=dev` & `backend/server.js` runtime) | `fixAvailable: true` |
| `tar` | **Critical** (`GHSA-23hp-3jrh-7fpw`, + 14 High advisories) | `6.2.1` (`<=8.0.1`) | `wube-beverage-backend@0.0.1` → `bcrypt@5.1.1` → `@mapbox/node-pre-gyp@1.0.11` → `tar@6.2.1` | **Install-time only** (`bcrypt.js` calls `nodePreGyp.find(...)` solely to resolve the compiled `.node` path; `tar` extraction executes only during `npm install` binary download/unpack) | `fixAvailable: true` |
| `@mapbox/node-pre-gyp` | **High** (transitive via `rimraf`, `tar`) | `1.0.11` (`<=1.1.0-dev.1`) | `wube-beverage-backend@0.0.1` → `bcrypt@5.1.1` → `@mapbox/node-pre-gyp@1.0.11` | **Install-time / module-load path lookup only** (no tar/HTTP archive parsing at HTTP request runtime) | `fixAvailable: true` |
| `zod` | **High** (`GHSA-mrhx-c7xc-m3w5`: memory exhaustion on oversized constrained collections, CVSS 7.5) | `3.25.76` (`<4.6.6`) | `wube-beverage-backend@0.0.1` → `zod@3.25.76` (direct `dependencies`) | **Runtime reachable** (request schema validation on backend endpoints; mitigated in practice by Express JSON payload size cap) | `{ "name": "zod", "version": "4.6.7", "isSemVerMajor": true }` (breaking v3→v4 migration required post-cutover) |

### Frontend (`npm --prefix frontend audit --json` + `npm ls`)

| Package | Max Severity | Installed & Affected Range | Dependency Path (`npm ls`) | Reachability | Fix Available |
|---|---|---|---|---|---|
| `cross-spawn` | **Critical** (`GHSA-ghv9-86vm-4v8m`, + 2 High) | `7.0.6` (`7.0.0 - 7.1.0`) | `wube-beverage-frontend@0.0.1` → `eslint@9.39.5` → `cross-spawn@7.0.6` (`devDependencies` only) | **Dev/Lint-time only** (absent from `npm ls --omit=dev` & `frontend/dist`) | `fixAvailable: true` |
| `vite` | **High** (`GHSA-587h-7wmj-h5pm` `launch-editor` + 6 Moderate + 1 Low; includes `esbuild`) | `5.4.21` (`<=6.4.3`) | `wube-beverage-frontend@0.0.1` → `vite@5.4.21` & `@vitejs/plugin-react@4.7.0` → `vite@5.4.21` (`devDependencies` only) | **Dev/Build-time only** (production serves static compiled `frontend/dist/`) | `{ "name": "vite", "version": "8.4.2", "isSemVerMajor": true }` |
| `react-router` | **High** (`GHSA-x8j4-g9rr-8j87` ReDoS in trailing-slash matching, + 3 Moderate advisories) | `6.30.6` (`6.0.0 - 7.18.2`) | `wube-beverage-frontend@0.0.1` → `react-router-dom@6.30.6` → `react-router@6.30.6` (runtime `dependencies`) | **Browser runtime** (static SPA client bundle only; SSR `deserializeErrors()` is unused because there is no React Router SSR server; trailing-slash ReDoS is client-browser local) | `{ "name": "react-router-dom", "version": "7.18.7", "isSemVerMajor": true }` (breaking v6→v7 migration required post-cutover) |

---

## 7. Phase 8 Preconditions & Verbatim Cutover Commands

### Live Precondition Check Results
- **Active sessions connected to `wube_db` (`pg_stat_activity` count only):** **`0`**
- **`wube_restore_final` state:** `{"db": "wube_restore_final", "tables": 0, "views": 0, "functions": 0}` (**empty**)
- **Pre-migration dump file:** `C:\Users\HP\Downloads\wube\backend\db\backups\wube_db_pre_migration_2026-12-11.dump` — exists, size **`241,695` bytes** (`LastWriteTimeUtc: 12/11/2026 8:57:35 PM`)
- **Project ZIP archive:** `C:\Users\HP\wube_external_backups\wube_project_2026-12-11.zip` — exists, size **`42,798,272` bytes** (`LastWriteTimeUtc: 12/11/2026 8:54:36 PM`)

### Exact Phase 8 Commands (Verbatim from [docs/PRODUCTION_RUNBOOK.md](file:///c:/Users/HP/Downloads/wube/docs/PRODUCTION_RUNBOOK.md))

#### Step 8.1: Verify Target Database and Reserve Database State
```powershell
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT current_database(), current_user;"
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT COUNT(*) AS tables FROM pg_tables WHERE schemaname = 'public';"
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT id, name FROM _migrations ORDER BY id;"
psql -v ON_ERROR_STOP=1 -d wube_restore_final -c "SELECT current_database(), (SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public') AS tables;"
```

#### Step 8.2: Take Fresh Pre-Cutover Backup & Verify Restore into `wube_restore_final`
```powershell
$ts = Get-Date -Format "yyyy-MM-dd_HHmmss"
pg_dump -Fc -d wube_db -f "backend/db/backups/wube_db_pre_cutover_$ts.dump"
pg_restore --list "backend/db/backups/wube_db_pre_cutover_$ts.dump" | Out-Null
pg_restore --no-owner --no-privileges -v -d wube_restore_final "backend/db/backups/wube_db_pre_cutover_$ts.dump"
```

#### Step 8.3: Apply Canonical Incremental Migrations (`028` – `045`) to `wube_db`
```powershell
$env:PGOPTIONS = "-c app.allow_migration=true"
$migrations = @(
  "028_expense_void_and_methods.sql",
  "029_damage_management.sql",
  "030_online_ordering_enhancements.sql",
  "031_customer_address_coords.sql",
  "032_extensible_catalogue_management.sql",
  "033_pre_gemini_financial_and_integrity_fixes.sql",
  "035_qebele_delivery_rates.sql",
  "036_pre_deployment_financial_and_integrity_fixes.sql",
  "037_fix_create_sale_with_payment_unit.sql",
  "038_financial_cash_and_order_corrections.sql",
  "039_delivery_transport_drivers_and_confirmations.sql",
  "040_order_requests_and_customer_updates.sql",
  "041_user_password_lifecycle.sql",
  "042_account_recovery_and_security.sql",
  "043_all_authenticated_user_ordering.sql",
  "044_reconcile_qebele_delivery_rates.sql",
  "045_order_lifecycle_returns_and_reservation_hardening.sql"
)
foreach ($m in $migrations) {
  psql -v ON_ERROR_STOP=1 -d wube_db -f "backend/db/migrations_final/$m"
  if ($LASTEXITCODE -ne 0) { throw "Migration failed at $m — STOP and inspect/restore!" }
}
```

#### Step 8.4: Post-Migration Production Verification (Read-Only Checks on `wube_db`)
1. **Trigger re-enable check (`tgenabled = 'O'`):**
   ```sql
   SELECT tgname, tgrelid::regclass::text AS table_name, tgenabled
   FROM pg_trigger
   WHERE NOT tgisinternal AND tgname IN ('trg_products_updated', 'trg_carts_updated')
   ORDER BY tgname;
   ```
2. **Migration ledger & Qebele rate check:**
   - `_migrations`: `36` rows (`19` original rows unchanged + `17` new rows `028`..`045`).
   - `delivery_rates`: `30` active rows across `Qebele 01`–`Qebele 10` for `Water`, `Soft Drinks`, and `Juice` (`origin_qebele = 'Qebele 02'`).
3. **Money & constraints check:**
   - Zero invalid constraints (`SELECT conname FROM pg_constraint WHERE NOT convalidated`).
   - Verify pre-cutover vs post-cutover money totals (`sales`, `payments`, `sale_payments`, `purchases`, `purchase_payments`, `supplier_payments`, `expenses`, `owner_withdrawals`, `stock_batches`, `v_supplier_debt`, `v_retailer_debt`) have `0` differences.
   - Verify catalog counts (`46` tables, `20` `v_*` views, `31` public functions, `30` non-internal triggers) and query all `20` views.
   - Verify existing `users` (`user_id = 1, 3`) remain active with `failed_login_attempts = 0`, `locked_until IS NULL`.

#### Step 8.5: Build & Start Services
1. Build frontend production bundle: `npm --prefix frontend run build` (`frontend/dist/`).
2. Start backend API (`NODE_ENV=production npm --prefix backend start`) and verify `GET /api/health` returns `200` connected to `wube_db`.
3. Serve built frontend assets (`frontend/dist/`) behind production reverse proxy / web server with HTTPS.
