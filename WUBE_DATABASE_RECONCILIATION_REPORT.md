# WUBE BEVERAGE — DATABASE RECONCILIATION REPORT (`wube_db` vs `wube_db_test`)

**Phase:** Phase 3 — Database Reconciliation & Migration Repair (Read-Only Comparison + Safety Gate)  
**Comparison Mode:** Strictly `BEGIN READ ONLY` against `wube_db` and `wube_db_test` (zero writes to either database)  
**Disposable Execution Status (`wube_status_tmp`, `wube_status_clone`):** **BLOCKED / NOT EXECUTED** — Neither `wube_status_tmp` nor `wube_status_clone` exists on PostgreSQL (`localhost:5432`), and `wube_user` lacks `CREATEDB` (`permission denied to create database`).

---

## 1. TASK 1 — BACKUP READINESS & RESTORATION VERIFICATION STATUS

| Backup Artifact | Location | Size / Verify Check | Status | Notes |
|---|---|---|---|---|
| **Production Full Custom Dump** | `C:/Users/HP/wube_external_backups/2026-12-08/wube_db_full_pre_remediation.dump` | `241,695` bytes; `pg_restore --list` readable (`521` TOC entries) | **READABLE / RESTORE NOT YET TESTED** | A readable dump is NOT proof of successful restoration; disposable restore test pending `wube_status_tmp`/`wube_status_clone`. |
| **Production Full Plain SQL Dump** | `C:/Users/HP/wube_external_backups/2026-12-08/wube_db_full_pre_remediation.sql` | `194,551` bytes | **EXISTS / READABLE** | Human-readable fallback stored outside repo. |
| **Test Schema-Only Dump** | `C:/Users/HP/wube_external_backups/2026-12-08/wube_db_test_schema_only.sql` | `180,806` bytes (`--schema-only --no-owner --no-privileges`) | **EXISTS / RESTORE BLOCKED** | Waiting for `wube_status_clone` creation. |
| **Sanitized Backup Clone & Bundle** | `C:/Users/HP/wube_external_backups/git_backup_repo` & `.../wube_backup_2026-12-08.bundle` | `525` files, `0` secret hits, commit `81088ee`, bundle `17,801,429` bytes (`git bundle verify` = `okay`) | **LOCAL READY / REMOTE NOT PUSHED** | `git ls-remote https://github.com/wubedev/backup.git` is still empty (`0` refs) pending interactive GitHub sign-in by owner. |

---

## 2. TASK 2 — PRODUCTION (`wube_db`) VS TEST (`wube_db_test`) SCHEMA COMPARISON

### A. Global Object Inventory Summary

| Object Category | Production (`wube_db`) | Test (`wube_db_test`) | Comparison Finding |
|---|---|---|---|
| **Database Owner** | `wube_user` | `wube_user` | Identical |
| **Applied `_migrations`** | `19` (`id=1..19`, latest `027_expiry_notifications.sql`) | `27` (`id=1..28` excl. `21`, latest `041_user_password_lifecycle.sql`) | Diverged cleanly after migration `id=10` (`009_partial_payments.sql`). |
| **Public Tables** | `37` | `40` | `1` only in `wube_db` (`expiry_notifications`); `4` only in `wube_db_test` (`company_drivers`, `expense_payments`, `order_customer_updates`, `order_requests`). |
| **Schemas** | `public`, `test` | `public` | Extra legacy schema `test` exists in `wube_db`. |
| **Views** | `20` | `20` | Same 20 names, but **`9` view definitions differ**. |
| **Public Functions** | `32` | `31` | Extra legacy overload `fn_allocate_fefo(uuid, uuid, integer)` only in `wube_db`; **`6` function bodies differ**. |
| **Public Triggers** | `38` | `38` | Identical trigger names & event bindings (`trigDiffs = 0`). |
| **Constraints** | `415` | `494` | `wube_db` retains legacy `products` check constraints & lacks `029–041` checks/FKs. |
| **Indexes** | `86` | `110` | `wube_db` retains `uq_products_category_brand_name` + `expiry_notifications`; lacks `27` indexes from `030–040`. |
| **Enums / Extensions** | `0` enums; `plpgsql 1.0` | `0` enums; `plpgsql 1.0` | Identical. |
| **Sequences** | `35` | `38` | Differs strictly by `1` table (`expiry_notifications`) vs `4` tables (`company_drivers`, `expense_payments`, `order_customer_updates`, `order_requests`). |

### B. Table & Column Differences Across Shared Tables (`0` only in Prod, `72` missing in Prod, `2` type/null diffs)
1. **Tables only in `wube_db` (`1`):** `expiry_notifications` (created by `027_expiry_notifications.sql`, required by `backend/jobs/expiryNotifications.js`, **missing in `wube_db_test`**).
2. **Tables only in `wube_db_test` (`4`):**
   - `expense_payments` (from `038`)
   - `company_drivers` (from `039`)
   - `order_requests`, `order_customer_updates` (from `040`)
3. **Columns present in `wube_db_test` (`72` columns across `11` tables) missing from `wube_db`:**
   - `brands`: `is_active` (`boolean NOT NULL DEFAULT true`)
   - `categories`: `is_active` (`boolean NOT NULL DEFAULT true`), `requires_size` (`boolean NOT NULL DEFAULT false`), `allowed_sizes` (`ARRAY NOT NULL DEFAULT ARRAY[]::text[]`), `default_container` (`varchar NOT NULL DEFAULT 'pet'`) *(from `032`)*
   - `chapa_transactions`: `chapa_reference`, `idempotency_key`, `fulfillment_attempted_at`, `fulfillment_completed_at`, `verification_count` (`NOT NULL DEFAULT 0`), `last_error` *(from `030`, `036`)*
   - `damage_reports`: `damage_unit` (`DEFAULT 'package'`), `package_equivalent`, `damage_value` (`DEFAULT 0`), `description`, `rejection_reason`, `evidence_url` *(from `029`)*
   - `deliveries`: `previous_status`, `status_changed_by`, `status_changed_at`, `driver_assigned_at`, `driver_assigned_by`, `assignment_history` (`jsonb NOT NULL DEFAULT '[]'`), `customer_confirmed_at`, `customer_confirmed_by` *(from `030`, `039`)*
   - `delivery_rates`: `is_active` (`boolean NOT NULL DEFAULT true`), `origin_qebele` (`text NOT NULL DEFAULT 'Qebele 02'`) *(from `035`)*
   - `expenses`: `amount_paid` (`numeric NOT NULL DEFAULT 0`), `payment_status` (`text NOT NULL DEFAULT 'paid'`), `paid_at` *(from `038`)*
   - `payments` & `sale_payments`: `status` (`text NOT NULL DEFAULT 'active'`), `voided_at`, `voided_by` *(from `036`)*
   - `products`: `pieces_per_unit` (`integer`) *(from `029`)*
   - `quick_sales`: `unit_cost` (`numeric NOT NULL DEFAULT 0`), `payment_method` (`varchar NOT NULL DEFAULT 'cash'`), `payment_reference`, `status` (`varchar NOT NULL DEFAULT 'active'`), `product_id` *(from `033`, `036`)*
   - `sales`: `customer_name`, `customer_phone`, `delivery_address`, `is_online` (`boolean NOT NULL DEFAULT false`), `client_order_key`, `delivery_subcity`, `delivery_kebele`, `delivery_house_no`, `delivery_landmark`, `delivery_lat`, `delivery_lng`, `delivery_rate_applied`, `order_review_status` (`text NOT NULL DEFAULT 'none'`), `correction_message`, `correction_requested_by`, `correction_requested_at`, `customer_correction_note`, `correction_resubmitted_at`, `correction_history` (`jsonb NOT NULL DEFAULT '[]'`), `previous_status`, `refund_status` (`text NOT NULL DEFAULT 'not_applicable'`), `refund_reference`, `refund_note`, `refund_updated_by`, `refund_updated_at`, `transport_option` *(from `030`, `031`, `035`, `038`, `039`)*
   - `stock_batches`: `loose_units` (`integer DEFAULT 0`) *(from `029`)*
   - `users`: `must_change_password` (`boolean NOT NULL DEFAULT false`), `password_changed_at`, `token_version` (`integer NOT NULL DEFAULT 1`) *(from `041`)*
4. **Type / Nullability Divergences (`2`):**
   - `damage_reports.reason`: `wube_db` is `NOT NULL`, `wube_db_test` is `NULL` (`029` relaxes `reason` when `description` is used).
   - `delivery_rates.fee_per_unit`: `wube_db` is `NULL`, `wube_db_test` is `NOT NULL` (`030`/`035` backfill + constrain it).
5. **Views & Functions Divergences:**
   - **9 changed views:** `v_balance_snapshot`, `v_cash_flow`, `v_dashboard_kpis`, `v_low_stock`, `v_monthly_pnl`, `v_pos_catalog`, `v_sale_balance`, `v_sales_by_category`, `v_supplier_debt`.
   - **6 changed functions:** `approve_damage`, `close_month`, `create_sale_with_payment`, `fn_allocate_fefo(int, int, int)`, `void_purchase`, `void_sale`.
   - **Extra Prod overload:** `fn_allocate_fefo(uuid, uuid, integer)` (dead UUID overload present only in `wube_db`).
6. **Constraint Divergences:**
   - `wube_db` still has outdated constraints blocking newer features: `products_category_check`, `products_softdrink_needs_brand`, `products_softdrink_no_size`, `uq_products_category_brand_name` (`022`/`023` removed them in `wube_db_test`); narrower `CHECK` lists on `chapa_transactions.status`, `deliveries.status`, `expenses.payment_method`, `stock_movements.unit` (missing `'Bottle'`), `stock_reservations.status` (missing `'cancelled'`).

### C. Intended Target Architecture Assessment
Neither database alone represents 100% of the intended application schema:
- **`wube_db_test` schema (`40` tables, `029–041` enhancements) IS the intended application schema** expected by current backend controllers, services, and React pages — **EXCEPT** it lacks **`expiry_notifications`** (`027_expiry_notifications.sql`), which ALREADY exists in `wube_db` and is actively queried by `backend/jobs/expiryNotifications.js` and `GET /api/stock/expiry-notifications`!
- Therefore, the converged final target schema = **`wube_db_test` schema (`022–041`) PLUS `expiry_notifications` (`027`)**.

---

## 3. TASK 3 — PRODUCTION (`wube_db`) DATA COMPATIBILITY ANALYSIS

Full read-only scan of every table in `wube_db` checked **19 structural & integrity rules** and found:

### Clean Checks (`0` errors / `0` orphans / `0` duplicates)
- `orphan_prod_cat`: `0`, `orphan_prod_brand`: `0`, `orphan_brand_cat`: `0`, `orphan_pi_prod`: `0`, `orphan_si_prod`: `0`
- `null_batch_unit`: `0`, `null_pi_unit`: `0`, `null_si_unit`: `0`, `missing_user_email`: `0`, `missing_retailer_phone`: `0`, `missing_supplier_phone`: `0`, `null_damage_reason`: `0`
- `dup_delivery_sale`: `0`, `dup_cat_names`: `0`, `dup_brand_cat_names`: `0`, `dup_user_emails`: `0`, `dup_supplier_phones`: `0`, `dup_retailer_phones`: `0`

### Critical Historical Production Record Findings (`4` real compatibility nuances)
1. **Historical `Eden Water` (`product_id=1`, `is_active=false`, `category_id=1` Water = `Dozen`):**
   - `purchase_items(item_id=1)`, `stock_batches(batch_id=1)`, and `stock_movements(movement_id=1)` store **`purchase_unit = 'Crate'` / `stock_unit = 'Crate'` / `unit = 'Crate'`** for `Eden Water` (from early Nov 24 setup before Water became `Dozen`).
   - **Migration Implication:** Migrations updating `purchase_items`/`stock_batches` MUST NOT run `UPDATE` on historical unit columns unless triggers (`trg_purchase_items_no_update`, `trg_enforce_stock_batch_unit`) are respected, and `Eden Water` must remain inactive (`is_active=false`) as preserved historical data.
2. **Historical Sale `sales(sale_id=1)` Overpayment (`subtotal=100.00`, `total=100.00`, `amount_paid=1040.00`):**
   - A Nov 28 verification sale (`payments(1)` & `sale_payments(3)` = `1040.00`) has `amount_paid > total`.
   - **Migration Implication:** Do **not** add any table-level `CHECK (amount_paid <= total)` constraint to `sales` — it would fail on `sale_id=1`. (`v_sale_balance` handles balance cleanly via `GREATEST` / negative balance logic; verify view calculation after `036`/`038`.)
3. **Production `expenses(expense_id=1)` (`amount=10000.00`, `payment_method='cash'`, `status='active'`):**
   - Requires the `038` backfill (`UPDATE expenses SET amount_paid = amount, payment_status = 'paid' WHERE payment_method <> 'credit' AND amount_paid = 0`) so `expenses(1)` is not treated as `0.00` paid after `038` adds `amount_paid NOT NULL DEFAULT 0`.
4. **Production `damage_reports(damage_id=1)` (`batch_id=4`, `product_id=4`, `quantity=4`, `status='pending'`, `reason='Broken'`):**
   - When `029` adds `damage_unit DEFAULT 'package'`, `package_equivalent`, and `damage_value DEFAULT 0`, `damage_reports(1)` remains `pending` (`stock_batches(4)` still has `10` on hand) and needs clean defaults/backfill so later approval works cleanly.
5. **Production `quick_purchases` (`5` rows, `total_cost = 16,600.00`) & `products` (`9` rows, `product_id = 1, 3..10`):**
   - Existing `products` rows satisfy `016` and `032` constraints once legacy `products_category_check` / `products_softdrink_*` constraints (`022`/`023`) are safely dropped. `delivery_rates` in `wube_db` has `0` rows, so adding `fee_per_unit NOT NULL` and seeding `Qebele` rates in `035` has zero conflicting existing rows.

---

## 4. TASKS 4 & 5 — DISPOSABLE DB EXECUTION (`wube_status_tmp` & `wube_status_clone`)

- **Task 4 (`wube_status_tmp` migrations):** **NOT EXECUTED (`BLOCKED` at Step 1)** — `wube_status_tmp` does not exist on PostgreSQL.
- **Task 5 (`wube_status_clone` schema restore + `test_rules.sql` + `test_fefo_expired.sql`):** **NOT EXECUTED (`BLOCKED` at Step 1)** — `wube_status_clone` does not exist on PostgreSQL (`0` passed, `0` failed, `68` `test_rules.sql` checks + all `test_fefo_expired.sql` checks remain unexecuted).
