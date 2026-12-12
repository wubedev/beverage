# Wube Beverage — Database Migration Proposal & Compatibility Audit (`042`–`045`)

**Document Status:** UNAPPLIED PROPOSAL — **Do NOT run against `wube_db` or `wube_db_test` without explicit owner approval**  
**Prepared Migrations Audited:** `042_account_recovery_and_security.sql`, `043_all_authenticated_user_ordering.sql`, `044_reconcile_qebele_delivery_rates.sql`, `045_order_lifecycle_returns_and_reservation_hardening.sql`  
**Execution Status:** **Not Tested / Blocked** (local PostgreSQL on `127.0.0.1:5432` returned `ETIMEDOUT`; disposable DBs `wube_status_tmp` / `wube_status_clone` unavailable).

---

## 1. Migration Dependency & Scope Chain (`042`–`045`)

1. **[`042_account_recovery_and_security.sql`](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/042_account_recovery_and_security.sql)** *(Password recovery & account security)*
   - **Changes:** Adds `email_verified`, `email_verified_at`, `failed_login_attempts`, `last_failed_login_at`, `locked_until`, `deactivated_by`, `deactivated_at`, `deactivation_reason` to `users`; adds unique index `uq_users_lower_email ON users (LOWER(TRIM(email)))`; creates `account_security_tokens` (`token_hash UNIQUE`, `token_type IN ('password_reset', 'email_verification')`).
   - **Pre-Cutover Compatibility Risk Found:**
     - Does **not** contain `INSERT INTO _migrations (name) ...` (unlike `043`–`045`) — should be recorded in `_migrations` during coordinated cutover.
     - `uq_users_lower_email` will fail if existing `users` contains case/whitespace duplicate emails (`SELECT LOWER(TRIM(email)), COUNT(*) FROM users GROUP BY 1 HAVING COUNT(*) > 1` must be checked first).
2. **[`043_all_authenticated_user_ordering.sql`](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/043_all_authenticated_user_ordering.sql)** *(All authenticated active roles ordering)*
   - **Changes:** Drops `NOT NULL` on `retailer_id` in `carts`, `sales`, `stock_reservations`, `payments`, `order_requests`, `reviews`; adds `user_id` / `customer_user_id` (`REFERENCES users(user_id)`) + partial unique indexes (`uq_carts_user_id`, `uq_sales_user_client_key`) + owner check constraints (`chk_carts_owner`, `chk_sales_owner`, `chk_stock_reservations_owner`); recreates `v_sale_balance` supporting `retailer_id IS NULL`.
   - **Pre-Cutover Compatibility Risk Found:**
     - Backfills `sales.customer_user_id = COALESCE(r.user_id, s.sold_by)` ONLY where `s.is_online = true` before adding `chk_sales_owner CHECK (retailer_id IS NOT NULL OR customer_user_id IS NOT NULL)`. If historical walk-in POS rows (`is_online = false`) in `wube_db` have `retailer_id IS NULL` and `customer_user_id IS NULL`, `chk_sales_owner` will reject existing rows (`SELECT COUNT(*) FROM sales WHERE retailer_id IS NULL AND customer_user_id IS NULL` must be verified first!).
3. **[`044_reconcile_qebele_delivery_rates.sql`](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/044_reconcile_qebele_delivery_rates.sql)** *(Delivery zone & rate reconciliation)*
   - **Changes:** Ensures `categories.is_active`, `delivery_rates.fee_per_unit`, `delivery_rates.is_active`, `delivery_rates.origin_qebele = 'Qebele 02'`, `sales.delivery_rate_applied`; seeds `Qebele 01`..`Qebele 10` per active category using `ON CONFLICT (category_id, zone) DO NOTHING`.
   - **Compatibility:** Additive and non-destructive; preserves custom admin rates where `(category_id, zone)` already exists. Requires unique constraint/index on `delivery_rates (category_id, zone)` (present in `035`).
4. **[`045_order_lifecycle_returns_and_reservation_hardening.sql`](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/045_order_lifecycle_returns_and_reservation_hardening.sql)** *(Order lifecycle, dispatch deduction lock, returns & audit history)*
   - **Changes:**
     - `deliveries`: Widens `deliveries_status_check` (`'dispatched'`, `'rejected'`), adds `delivery_details_confirmed`, `dispatched_at`, `dispatched_by`, `rejected_at`, `rejected_by`, `rejection_reason`; backfills `delivery_details_confirmed = true` for pickup, populated addresses, and historical shipped/delivered rows.
     - `sales`: Adds `stock_deducted_at`, `delivery_details_confirmed`, `rejected_at`, `rejected_by`, `rejection_reason`; backfills `stock_deducted_at` only where `status = 'completed'` AND `sale_allocations` already exist; updates `sales_order_review_status_check`.
     - `stock_reservations`: Adds `is_confirmed`, `converted_at`, `idx_stock_reservations_confirmed_active`, widens status constraint (`'converted'`).
     - `stock_movements`: Widens `stock_movements_movement_type_check` with `'return_restock'` and `'return_writeoff'`.
     - New additive tables: `customer_addresses` (`chk_customer_addresses_owner`), `order_returns`, `order_return_items` (`unit IN ('Crate', 'Dozen')`, `chk_return_item_classification_sum`), `order_status_history`.
   - **Pre-Cutover Dependencies:** Requires `_migrations`, prior delivery/review tables (`028`–`041`, specifically `sales.order_review_status` and `deliveries.status`), and `043` (`order_returns` references both `users` and `retailers`, and `deliveries` supports online non-retailer `sales`). Note `wube_db` (at `027`) MUST be reconciled through `028`–`044` per `WUBE_PRODUCTION_MIGRATION_PLAN.md` before `045`.

---

## 2. Historical Data & Guard Verification

- **Database Guards Present:**
  - `042`, `043`, `044`: Block execution on `wube_db` unless `app.allow_prod_migration = 'true'`.
  - `045`: Blocks execution on BOTH `wube_db` and `wube_db_test` unless `SET LOCAL app.allow_ordering_migration_045 = 'true'`.
- **Preservation of Historical Records:** None of `042`–`045` drop tables, truncate rows, overwrite historical `payments`, modify `delivery_fee` on historical sales, or invent fake retailer rows.

---

## 3. Application Schema Resilience Before Cutover

Until owner-approved cutover executes on PostgreSQL, [`deliverySchema.js`](file:///c:/Users/HP/Downloads/wube/backend/utils/deliverySchema.js) probes `information_schema` dynamically for all `042`–`045` columns/tables (`is_confirmed`, `stock_deducted_at`, `delivery_details_confirmed`, `order_returns`, `order_status_history`, `customer_addresses`, etc.) so unmigrated schemas do not throw SQL `42703` / `42P01` runtime errors.

---

## 4. Rollback Plan & Limitations

- **During Execution:** All four scripts run inside explicit `BEGIN ... COMMIT` blocks, automatically rolling back on any constraint or backfill error.
- **Post-Cutover Rollback Limitations:**
  - Once rows use new `deliveries` statuses (`'dispatched'`, `'rejected'`) or `'return_restock'` stock movements, restoring the old narrower `CHECK` constraints will fail unless rows are migrated back or constraint rollback is omitted.
  - Additive tables (`account_security_tokens`, `customer_addresses`, `order_returns`, `order_return_items`, `order_status_history`) cannot be safely dropped once production return/audit records exist. Always take a verified `pg_dump` custom archive immediately before cutover and restore from backup if full rollback is needed.
