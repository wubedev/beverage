# BeveraFlow (Wube Beverage) — Production Cutover & Recovery Runbook

> **GATE NOTICE:** Do NOT execute any production write in **Phase 8** (`wube_db`) until the owner replies with the exact authorization phrase **`GO PRODUCTION`**.

---

## 1. Pre-Cutover Checklist (Must All Pass Before Starting Phase 8)

1. **Application processes stopped:** Confirm no running Node.js server processes (`server.js` or Vite dev/preview) and ports `5670` and `5174` are closed.
2. **Database identities verified (never guess `PGDATABASE`):**
   - Production target: `wube_db` (`37` tables, `19` `_migrations` rows, latest `027_expiry_notifications.sql`, owner `wube_user`).
   - Final restore verification target: `wube_restore_final` (`0` tables, empty, reserved strictly for Phase 8 restore verification).
3. **Owner-supplied runtime environment ready (no secrets in Git):**
   - `NODE_ENV=production`
   - Strong `JWT_SECRET` (`>= 48` random bytes hex)
   - `DATABASE_URL` pointing to `wube_db` (never `DATABASE_URL_TEST`)
   - `FRONTEND_ORIGIN` & `APP_BASE_URL` set to production HTTPS URL
   - `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY=false` (admin-managed 6-digit reset codes active by default)
   - `CHAPA_MODE=test` with `CHASECK_TEST-*` until explicit live-payment cutover approval
   - Verified `EMAIL_FROM` + `RESEND_API_KEY` (or SMTP credentials) for registration email verification

---

## 2. Phase 8 — Exact Production Cutover Procedure

### Step 8.1: Verify Target Database and Reserve Database State
```powershell
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT current_database(), current_user;"
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT COUNT(*) AS tables FROM pg_tables WHERE schemaname = 'public';"
psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT id, name FROM _migrations ORDER BY id;"
psql -v ON_ERROR_STOP=1 -d wube_restore_final -c "SELECT current_database(), (SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public') AS tables;"
```
Expected: `wube_db` (`wube_user`), `37` tables, `19` `_migrations` rows (`027_expiry_notifications.sql` last); `wube_restore_final` has `0` tables.

### Step 8.2: Take Fresh Pre-Cutover Backup & Verify Restore into `wube_restore_final`
```powershell
$ts = Get-Date -Format "yyyy-MM-dd_HHmmss"
pg_dump -Fc -d wube_db -f "backend/db/backups/wube_db_pre_cutover_$ts.dump"
pg_restore --list "backend/db/backups/wube_db_pre_cutover_$ts.dump" | Out-Null
pg_restore --no-owner --no-privileges -v -d wube_restore_final "backend/db/backups/wube_db_pre_cutover_$ts.dump"
```
Verify `wube_restore_final` row counts match [prod_baseline_fingerprint.json](file:///c:/Users/HP/Downloads/wube/docs/prod_baseline_fingerprint.json) (and any transactions added since `2026-12-11`) before touching `wube_db`.

### Step 8.3: Apply Canonical Incremental Migrations (`028` – `045`) to `wube_db`
Use ONLY the canonical scripts in [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) (`17` files; `034` is already consolidated into `032`). Pass `-c app.allow_migration=true` and `ON_ERROR_STOP=1`:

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

### Step 8.4: Post-Migration Production Verification (Read-Only Checks on `wube_db`)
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

### Step 8.5: Build & Start Services
1. Build frontend production bundle: `npm --prefix frontend run build` (`frontend/dist/`).
2. Start backend API (`NODE_ENV=production npm --prefix backend start`) and verify `GET /api/health` returns `200` connected to `wube_db`.
3. Serve built frontend assets (`frontend/dist/`) behind production reverse proxy / web server with HTTPS.

---

## 3. Rollback & Emergency Recovery Plan

Each migration runs transactionally (`ON_ERROR_STOP=1`); if an individual migration fails mid-file, PostgreSQL rolls back that migration cleanly without partial DDL.

If post-migration verification fails or an unexpected regression occurs after commit:
1. **Immediately stop backend API** so no new writes reach `wube_db`.
2. **Verify you are restoring from the verified pre-cutover dump** (`backend/db/backups/wube_db_pre_cutover_<ts>.dump`, previously tested on `wube_restore_final`).
3. **Never alter `wube_db_test` or `beverage_db`.** Restore `wube_db` inside a clean empty `public` schema (only after confirming `SELECT current_database()` = `wube_db` and pre-cutover backup checksum):
   ```powershell
   psql -v ON_ERROR_STOP=1 -d wube_db -c "SELECT current_database(); DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
   pg_restore --no-owner --no-privileges -v -d wube_db "backend/db/backups/wube_db_pre_cutover_$ts.dump"
   ```
4. **Rollback application code** to the pre-cutover release tag/bundle and confirm `wube_db` returns to `37` tables / `19` `_migrations` rows and pre-cutover money totals match `100%`.
