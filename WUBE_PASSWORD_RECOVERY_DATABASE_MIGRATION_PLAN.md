# Wube Beverage ERP — Password Recovery Database Migration Plan

**Status:** **PREPARED ONLY — DO NOT EXECUTE WITHOUT EXPLICIT APPROVAL**  
**Protected Databases:** Neither `wube_db` nor `wube_db_test` was modified during this task (`127.0.0.1:5432` returned `ETIMEDOUT`).

---

## 1. Current Database Gap Summary

| Database | Latest `_migrations` Recorded | Password Lifecycle (`041`) | Recovery & Email Verification (`042`) | Admin Drivers Join (`039`) |
|---|---|---|---|---|
| `wube_db` (Production) | `027_expiry_notifications.sql` | **Missing** (`must_change_password`, `password_changed_at`, `token_version`) | **Missing** (`email_verified*`, `account_security_tokens`, `uq_users_lower_email`, lockout/deactivation columns) | **Missing** (`company_drivers`) |
| `wube_db_test` (Existing Test) | `041_user_password_lifecycle.sql` | **Applied** | **Missing** | **Applied** |

---

## 2. Exact Migration Dependencies & Ordering

1. **Core Base Tables (`001_users_and_audit.sql`, `002_core_schema.sql`, `025_026` / `026_retailer_activation_status.sql`):**
   - `users(user_id, email, is_active, role)`
   - `audit_log` (immutable append-only table written by all recovery/verification events)
   - `retailers(user_id, is_active)` (queried to block suspended retailers)
2. **`039_delivery_transport_drivers_and_confirmations.sql` (Prerequisite for `/admin/users`):**
   - `authService.listUsers()` joins `LEFT JOIN company_drivers cd ON cd.user_id = u.user_id`. Reconcile `029–040` on `wube_db` prior to loading `/admin/users`.
3. **`041_user_password_lifecycle.sql` (Prerequisite for `authenticate` + Password Reset):**
   - Adds `must_change_password BOOLEAN NOT NULL DEFAULT false`, `password_changed_at TIMESTAMPTZ NULL`, and `token_version INTEGER NOT NULL DEFAULT 1` to `users`.
   - **Blocker on `041`:** Currently contains `IF current_database() <> 'wube_db_test' THEN RAISE EXCEPTION ...`. Do **not** alter `wube_db_test`'s historical migration silently; prepare an approved production reconciliation SQL script applying those idempotent `ADD COLUMN IF NOT EXISTS` columns on `wube_status_tmp` -> `wube_db`.
4. **`042_account_recovery_and_security.sql`:**
   - Adds `email_verified`, `email_verified_at`, `failed_login_attempts`, `last_failed_login_at`, `locked_until`, `deactivated_by`, `deactivated_at`, `deactivation_reason`.
   - Creates `uq_users_lower_email` on `users (LOWER(TRIM(email)))`.
   - Creates `account_security_tokens` (`token_type IN ('password_reset', 'email_verification')`, `token_hash UNIQUE`, `target_email`, `expires_at`, `used_at`, `requested_ip`) and indexes `idx_account_security_tokens_user_type`, `idx_account_security_tokens_expires`.
   - Guarded by `app.allow_prod_migration = 'true'` on `wube_db`.

---

## 3. Existing User Verification Policy (No Auto-Verify)

- `042` adds `email_verified BOOLEAN NOT NULL DEFAULT FALSE`.
- Per security policy: **existing unverified accounts remain unverified (`false`) until ownership is proven** via `POST /api/auth/verify-email` (`VerifyEmailPage`), using **Resend Verification** or an admin-triggered **Send Verification** link. Never blindly run `UPDATE users SET email_verified = true` across unverified rows!
- Pre-check for `uq_users_lower_email`:
  ```sql
  SELECT LOWER(TRIM(email)) AS clean_email, COUNT(*)
  FROM users
  GROUP BY 1
  HAVING COUNT(*) > 1;
  ```
  Must return `0` rows before creating `uq_users_lower_email`.

---

## 4. Safe Execution Sequence (After Approval)

1. Verify fresh pre-cutover `pg_dump` backups exist outside the repo.
2. Confirm PostgreSQL connectivity (`SELECT current_database(), current_user;`).
3. **Disposable Verification (`wube_status_tmp` & `wube_status_clone`):**
   - Restore schema/data backup cleanly into disposable DB.
   - Apply reconciled `029–041` -> `042`, recording `_migrations` entries (`042` contains its own `BEGIN`/`COMMIT` block; record `INSERT INTO _migrations (name) VALUES ('042_account_recovery_and_security.sql') ON CONFLICT DO NOTHING;`).
   - Run real PostgreSQL integration tests (email verification, password reset, `FOR UPDATE OF t, u` concurrency, `audit_log` triggers, Owner CLI).
4. **Test DB (`wube_db_test`) Verification:**
   - Verify `current_database() = 'wube_db_test'` and apply `042` cleanly.
5. **Production (`wube_db`) Cutover (Requires Separate Explicit Sign-Off):**
   - Enable `SET LOCAL app.allow_prod_migration = 'true';` in approved cutover window after backup verification.
   - Preserve all existing users, password hashes, and roles.

---

## 5. Rollback Strategy

- **Application Rollback:** Revert to pre-deployment commit if schema cutover is not taken; pre-`042` read guards (`hasEmailVerifiedColumn`) ensure `listUsers` / `resetUserEmail` degrade gracefully.
- **Database Rollback:** Restore from the verified pre-cutover `wube_db` custom dump (`pg_restore`) rather than dropping columns ad-hoc on production records. Never truncate `users` or `audit_log`.
