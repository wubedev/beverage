# Wube Beverage (BeveraFlow) — Final Production Database Reconciliation Report

**Audit Date:** 2026-12-12  
**Authorization Gate Status:** `NOT GRANTED` (`GO PRODUCTION = YES` required before any write to `wube_db`)  
**Audit Mode:** Strictly Read-Only Live Inspection (`SELECT current_database(), current_user` verified on every connection)  
**Machine-Readable Evidence:** [final_production_pre_migration_evidence.json](file:///c:/Users/HP/Downloads/wube/backend/db/backups/final_production_pre_migration_evidence.json)  
**Fresh Pre-Cutover Backup & Rehearsal Evidence:** `wube_db_pre_cutover_20261212_123213.dump` (`241,695` bytes, `517` TOC entries, SHA-256 `9bef1eed5f3d2701cd3e8de23f66e2c39fa16b82c5f90a8fa9bb7e651ee42b84`) restored & rehearsed in empty `wube_restore_final` ([fresh_rehearsal_evidence_20261212_123213.json](file:///c:/Users/HP/Downloads/wube/backend/db/backups/fresh_rehearsal_evidence_20261212_123213.json))  
**Canonical Migration Set:** [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) (`37` files, `0/37` SHA-256 drift vs [migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json))

---

## Executive Determination

1. **Is `wube_db` (original production) fully migrated?** **NO.** Live catalog inspection proves `wube_db` stops at migration `027_expiry_notifications.sql` and is incompatible with the current application codebase.
2. **Which approved migrations are missing?** All **17 canonical incremental migrations** (`028` through `045`, excluding consolidated `034`): `028`, `029`, `030`, `031`, `032`, `033`, `035`, `036`, `037`, `038`, `039`, `040`, `041`, `042`, `043`, `044`, and `045`. Additionally, `016_enforce_catalogue_constraints.sql` is active at schema level (`trg_validate_product_size`) though missing from `wube_db._migrations`.
3. **Are original historical business records preserved?** **YES (`PASS`).** Zero orphan rows, zero negative stock batches, zero missing categories, zero duplicate case-insensitive emails, and all historical entities (including deactivated `Eden Water 0.5L`) remain intact.
4. **Do financial balances reconcile?** **YES (`PASS`).** Purchase ledgers, supplier payments, dual payment tables, expenses, withdrawals, and inventory valuation reconcile identically across tables and DB views.
5. **Is `wube_db` compatible with the current application?** **NO (`FAIL`).** Current backend services (`auth.service.js`, `online.service.js`, `expense.service.js`, `report.service.js`, `stock.service.js`, `sale.service.js`) fail at runtime against `wube_db` without `028–045` objects.
6. **What remains before deployment?** Owner authorization (`GO PRODUCTION`), fresh pre-cutover backup & restore test into `wube_restore_final`, sequential execution of the 17 canonical scripts (`028–045`) with both `app.allow_migration=true` and `app.allow_prod_migration=true`, and post-migration verification checks.
7. **Is production migration ready for authorization?** **YES — READY FOR `GO PRODUCTION` GATE**, using [FINAL_PRODUCTION_MIGRATION_PLAN.md](file:///c:/Users/HP/Downloads/wube/docs/FINAL_PRODUCTION_MIGRATION_PLAN.md) (verified on `wube_rehearsal` and hash-locked `37/37`).

---

## 1. Live Database Reconciliation Summary Table

| Area | Production Status (`wube_db`) | Required Status (Canonical `migrations_final` / `wube_status_zero`) | Result |
|---|---|---|---|
| **Tables and columns** | `37` public tables, `475` columns (`wube_db_test`: `41` / `608`). Missing `9` tables and `217` columns; `7` nullability diffs (`5` `retailer_id` NOT NULLs, `damage_reports.reason` NOT NULL, `delivery_rates.fee_per_unit` nullable). | `46` public tables, `692` columns. Includes `expense_payments`, `company_drivers`, `order_requests`, `order_customer_updates`, `account_security_tokens`, `customer_addresses`, `order_returns`, `order_return_items`, `order_status_history`. | **FAIL** |
| **Constraints and indexes** | `415` constraints (`0` invalid), `86` indexes (`wube_db_test`: `508` / `115`). Missing `181` constraints (`179` via rehearsal due to nullable `fee_per_unit`) and `48` indexes; retains obsolete `products_category_check`, `products_softdrink_needs_brand`, `products_softdrink_no_size`, `uq_products_category_brand_name`. | `587` constraints (`0` invalid), `133` indexes (`585` / `133` on `wube_rehearsal`), multi-size-per-brand enabled (`032`), lower-email uniqueness (`042`), nullable `retailer_id` for all authenticated roles (`043`). | **FAIL** |
| **Functions and triggers** | `32` public functions, `30` non-internal triggers. `6` transactional functions differ (`approve_damage`, `close_month`, `create_sale_with_payment`, `fn_allocate_fefo(int,int,int)`, `void_purchase`, `void_sale`); includes obsolete overload `fn_allocate_fefo(uuid,uuid,integer)`. | `31` public functions, `30` non-internal triggers. Unused `uuid` overload dropped (`030`); all 6 functions synchronized with unit rules, void filtering, and deferred-dispatch stock deductions. | **FAIL** |
| **Views** | `20` views, `0` materialized views. **9 critical views outdated:** `v_balance_snapshot`, `v_cash_flow`, `v_dashboard_kpis`, `v_low_stock`, `v_monthly_pnl`, `v_pos_catalog`, `v_sale_balance`, `v_sales_by_category`, `v_supplier_debt`. | `20` views matching `028–045` (`available_cash`, non-double-counted dual payments, voided exclusions, unit-aware `v_pos_catalog`, `customer_user_id` support). | **FAIL** |
| **Migration history** | `_migrations` has `19` rows ending at `027_expiry_notifications.sql` (`wube_db_test` stops at `042`, missing `027` & `043–045`). Duplicate `009_normalize_catalogue.sql`; omits `016`. | `_migrations` reconciled through `045_order_lifecycle_returns_and_reservation_hardening.sql` (`36` incremental rows on upgraded prod = `19` baseline + `17` canonical `028–045`, matching `wube_rehearsal`). | **FAIL** |
| **Historical data** | All `37` tables intact (`2` users, `3` suppliers, `3` retailers, `9` products incl. inactive `Eden Water`, `4` purchases, `1` sale, `4` batches = `38` units, `5` movements, `1` damage, `1` expense, `1` withdrawal). `0` orphans, `0` negative batches. | Original production rows, IDs, sequences, quantities, costs, and historical inactive SKUs preserved untouched. | **PASS** |
| **Financial integrity** | Purchases `15,800.00` = Paid `12,300.00` + Supplier Debt `3,500.00`; Inventory `14,900.00`; Sale Payments `1,040.00`; Expenses `10,000.00`; Withdrawals `300.00`; Net Cash Flow `-21,560.00`. | Dual payment pairs non-double-counted; expenses separated from withdrawals; balances reconcile 100%. | **PASS** |
| **Application compatibility** | Missing tables/columns/views cause SQL `42P01`/`42703` errors across auth recovery, online ordering, delivery rates, damage approval, expense settlement, and financial reporting. | Full schema parity with `backend/services/*.js` (`auth`, `online`, `expense`, `report`, `stock`, `stockAvailability`, `purchase`, `sale`). | **FAIL** |

---

## 2. Live Catalog Comparison (`wube_db` vs `wube_db_test` vs `wube_status_zero` & `wube_rehearsal`)

| Object Category | `wube_db` (Prod) | `wube_db_test` (Test) | `wube_rehearsal` (Prod + `028–045`) | `wube_status_zero` (Clean `001–045`) |
|---|---:|---:|---:|---:|
| Public Tables | `37` | `41` | `46` | `46` |
| Columns | `475` | `608` | `692` | `692` |
| Constraints (Invalid) | `415` (`0`) | `508` (`0`) | `585` (`0`) | `587` (`0`) |
| Indexes | `86` | `115` | `133` | `133` |
| Public Views (`matviews`) | `20` (`0`) | `20` (`0`) | `20` (`0`) | `20` (`0`) |
| Public Functions | `32` | `31` | `31` | `31` |
| Non-Internal Triggers | `30` | `30` | `30` | `30` |
| Sequences | `35` | `39` | `44` | `44` |
| `_migrations` Rows | `19` (ends `027`) | `28` (ends `042`) | `36` (`19` + `17` new) | `37` |

### Exact Breakdown of Missing Columns by Table (`217` Missing on `wube_db`)
- **Missing New Tables (`9` tables / `114` columns):** `account_security_tokens` (`9`), `company_drivers` (`9`), `customer_addresses` (`15`), `expense_payments` (`7`), `order_customer_updates` (`13`), `order_requests` (`18`), `order_return_items` (`16`), `order_returns` (`17`), `order_status_history` (`10`).
- **Missing Columns on Existing Tables & Views (`98` table columns + `5` view columns = `103`):** `sales` (`+32`), `deliveries` (`+14`), `users` (`+11`), `chapa_transactions` (`+6`), `damage_reports` (`+6`), `quick_sales` (`+5`), `categories` (`+4`), `payments` (`+4`), `expenses` (`+3`), `sale_payments` (`+3`), `stock_reservations` (`+3`), `delivery_rates` (`+2`), `brands` (`+1`), `carts` (`+1`), `products` (`+1`), `reviews` (`+1`), `stock_batches` (`+1`), `v_balance_snapshot` (`+3`), `v_dashboard_kpis` (`+2`).
- **Total Missing Column Delta (`wube_db` → `wube_status_zero`):** `114 + 98 + 5 = 217`.

### Permissions, Roles & Backup Targets Observed
- `wube_user` (`rolsuper=false`, `rolcreaterole=false`, `rolcreatedb=false`, `rolcanlogin=true`) owns all `37` public tables in `wube_db` and holds grants on `57` tables/views.
- Legacy role `beverage_user` still exists at cluster level with `5` residual grants on `wube_db` (`migrations_final` removes new `beverage_user` grants cleanly).
- `wube_restore_final` verified empty (`0` tables, `current_user = 'wube_user'`).

---

## 3. Wube Business Requirements & Workflow Audit (`wube_db`)

| Requirement | Current `wube_db` Status | Evidence & Migration Dependency |
|---|---|---|
| Categories (`Water`, `Soft Drinks`, `Juice`) + units | **Present** (`category_id` `1` Water/`Dozen`, `12` Soft Drinks/`Crate`, `13` Juice/`Dozen`), `categories.is_active` / `requires_size` / `allowed_sizes` missing. | `032` & `044` add extensible category metadata without altering existing category IDs. |
| Packaging rules (`Soft Drinks = Crate`; `Water/Juice = Dozen` + sizes) | **Active** via `trg_validate_product_size` & `trg_validate_product_brand_category`; legacy constraints block multiple sizes per brand. | `032` drops obsolete `products_softdrink_needs_brand` & `uq_products_category_brand_name`; `037` updates `create_sale_with_payment`. |
| Historical inactive SKUs preserved | **Verified:** `product_id = 1` (`Eden Water 0.5L`, `active=false`, `is_active=false`, `unit_price=220.00`) referenced by `purchase_items(1)` & `stock_batches(1)` (`10` units @ `180.00`). | `029`/`032`/`043` preserve inactive status and legacy `Crate` unit on `batch_id=1` without mutation. |
| Purchases, supplier payments & debt | **Verified:** `4` purchases (`15,800.00`), `4` `purchase_payments` (`12,300.00`), `4` `supplier_payments` (`12,300.00`), `v_supplier_debt` (`3,500.00`); `void_purchase` & `v_supplier_debt` outdated. | `033` updates `v_supplier_debt` & `void_purchase` (no double counting). |
| FEFO allocation & expiry tracking | **Verified:** `stock_batches` (`4` batches, `38` units, expiry `2027-02-28`–`2027-11-27`) + `expiry_notifications` table (`0` rows). `fn_allocate_fefo` outdated + stray UUID overload exists. | `030` drops bogus `fn_allocate_fefo(uuid,uuid,int)` and updates `fn_allocate_fefo` & `v_pos_catalog`. |
| Damaged stock & approval workflow | **Verified:** `damage_reports(1)` (`batch_id=4`, `7Up`, `qty=4`, `reason='Broken'`, `status='pending'`). `pieces_per_unit`, `loose_units`, `damage_value` missing. | `029` adds bottle conversion columns, drops `reason NOT NULL`, and updates `approve_damage()`. |
| Delivery lifecycle & Qebele `01–10` rates | **Incomplete:** `delivery_rates` has `0` rows (`is_active`, `origin_qebele` missing); `company_drivers`, `order_requests`, `order_status_history` missing. | `035` + `044` seed all `30` active Qebele `01–10` × 3 category rows (origin `Qebele 02`); `039`/`040`/`045` add fleet, requests, and returns. |
| Expenses & Owner Withdrawals separation | **Active base:** `expenses(1)` (`10,000.00`), `owner_withdrawals(1)` (`300.00`). Missing `status`/`payment_method`/`void_*`, `expense_payments`, and `available_cash` views. | `028`, `033`, `036`, `038` add void/credit tracking and separate `owner_withdrawals` cleanly in `v_cash_flow` / `v_monthly_pnl`. |
| Authentication & Role Permissions | **Incomplete:** `users` (`2` accounts: `user_id=1` `admin@wube.com` admin, `user_id=3` `wubeofficial24@gmail.com` retailer) lacks `token_version`, `must_change_password`, lockout columns, and `account_security_tokens`. | `041`, `042`, `043` add password lifecycle, account recovery/lockout columns, and all-role online ordering. |

---

## 4. Historical Data Preservation Baseline (`wube_db`)

### Row Counts (`37` Tables — Non-Zero Tables Highlighted)
- `users`: `2` (`1` admin, `1` retailer) · `suppliers`: `3` · `retailers`: `3` (`Test Retailer`, `Walk-in Customer`, `Wube Official`)
- `categories`: `3` · `brands`: `8` · `products`: `9` (`8` active Soft Drinks @ `50.00`, `1` inactive `Eden Water 0.5L` @ `220.00`)
- `purchases`: `4` · `purchase_items`: `4` · `quick_purchases`: `5` (`16,600.00` total, `8,100.00` paid)
- `sales`: `1` (`sale_id=1`) · `sale_items`: `1` (`2` crates `Pepsi`) · `sale_allocations`: `1` (`batch_id=2`, `COGS=450.00/crate`) · `quick_sales`: `0`
- `payments`: `1` · `sale_payments`: `1` · `purchase_payments`: `4` · `supplier_payments`: `4`
- `stock_batches`: `4` (`38` units on hand) · `stock_movements`: `5` (`+40` purchase, `-2` sale)
- `damage_reports`: `1` (pending) · `expenses`: `1` · `owner_withdrawals`: `1`
- `carts`: `1` (`retailer_id=6`) · `cart_items`: `1` · `audit_log`: `37` · `_migrations`: `19`
- Zero rows (`0`): `alerts`, `app_settings`, `chapa_transactions`, `deliveries`, `delivery_rates`, `expiry_notifications`, `monthly_snapshots`, `product_price_history`, `quick_sales`, `reviews`, `stock_reservations`, `supplier_categories`.

### Reconciled Financial Baseline (`wube_db`)
- **Total Purchases / Payables:** `purchases.total_cost` = `15,800.00`; `purchases.amount_paid` = `12,300.00`; `purchase_payments` = `12,300.00`; `supplier_payments` = `12,300.00`; `v_supplier_debt` sum (`Eden 1,000.00` + `bbc coca 2,500.00`) = **`3,500.00`** = `v_balance_snapshot.total_payable`.
- **Inventory Valuation:** `SUM(quantity_on_hand * unit_cost)` across `stock_batches` (`10×180 + 8×450 + 10×450 + 10×500`) = **`14,900.00`** = `v_balance_snapshot.inventory_value` = `SUM(v_stock_by_product.total_stock_value)`. *(Active-only value excluding inactive `Eden Water` is `13,100.00` across `28` units.)*
- **Sales & Cash Flow:** `sales.total` = `100.00` (`2 × 50.00`), `sales.amount_paid` = `1,040.00`, `payments` = `1,040.00`, `sale_payments` = `1,040.00`, `retailer_debt` = `0.00`; `expenses` = `10,000.00`; `owner_withdrawals` = `300.00`; `v_monthly_pnl` net profit = **`-10,800.00`** (`100.00 - 900.00 COGS - 10,000.00 expenses`); `v_cash_flow.net_cash_flow` = **`-21,560.00`** (`1,040.00 - 12,300.00 - 10,000.00 - 300.00`).
- **Distinguished Historical Quirks (Intentional / Preserved, Not Corruption):**
  1. `sales(1)` holds legacy `amount_paid = 1,040.00` on a `100.00` walk-in verification sale (`total < amount_paid`, `COGS = 900.00 > revenue = 100.00`). Migrations intentionally leave non-voided `sales(1)` untouched.
  2. `Eden Water` (`product_id=1`, `batch_id=1`, `purchase_item_id=1`, `movement_id=1`) carries legacy `Crate` unit on `Water` (`Dozen` category) and `is_active = false`. Migrations preserve `batch_id=1` intact (`10` units @ `180.00`).
  3. `delivery_rates.fee_per_unit` is nullable in `wube_db` (`chk_delivery_rates_unit_fee` absent vs `wube_status_zero`); `044` ensures `DEFAULT 0` and non-null values on all `30` seeded rows without touching historical data.
