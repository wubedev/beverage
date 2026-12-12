# Wube Beverage — Account Recovery & Email Lifecycle Status Report

**Audit Reference:** `docs/ACCOUNT_RECOVERY_AUDIT.md`  
**Database Safety:** `wube_db_test` only (`wube_db` untouched; Stage 1 backup verified at `backend/backups/phase2a_20261207_2135/wube_db_test_20261207_2135.dump`).

---

## 1. Completed Without DB Schema Change (`FR-A1` Partial, `FR-A2`, `FR-A6`)

1. **Duplicate Email & Normalization (`backend/controllers/auth.controller.js`, `backend/services/auth.service.js`):**
   - Added `.trim().toLowerCase()` before `.email()` across `registerSchema`, `updateUserSchema`, and `createUser` schema.
   - Enforced case-insensitive email duplicate checks in `authService.register()` and `authService.updateUser()`, returning `409 EMAIL_CONFLICT`.
2. **Admin Recovery Email Management (`frontend/src/pages/admin/UsersPage.jsx`):**
   - Added `Recovery Email` field (`email`) to the Admin `Edit User` modal (audited in `audit_log`; passwords and hashes are never returned to Admin UI).
3. **Forced First-Login Password Rotation (`FR-A2`):**
   - Preserved existing `must_change_password` enforcement in `auth.middleware.js:74-79` (`403 PASSWORD_CHANGE_REQUIRED`), `ChangePasswordPage.jsx`, and `POST /api/auth/change-password`.
4. **Immediate Session Revocation & Deactivation Audit (`FR-A6`):**
   - Updated `authService.updateUser()` so setting `is_active: false` atomically increments `token_version` (immediately revoking all previously issued JWTs alongside live DB `is_active` checks) and writes explicit `DEACTIVATE_USER` / `ACTIVATE_USER` records with `actor_user_id`, `target_user_id`, and timestamp to `audit_log`.
5. **SMTP Environment Template (`backend/.env.example`):**
   - Added `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` placeholders (zero credentials committed).

---

## 2. Prepared Prerequisites Pending Explicit Approval (`FR-A1` Verification, `FR-A3`, `FR-A4`, `FR-A5`)

Per Stage 1 safety rules (*"If a database change, missing prerequisite, or potentially destructive operation is necessary, prepare the change and STOP for approval before executing it"*), the following database and package prerequisites were **prepared without executing DDL or `npm install`**:

1. **Prepared SQL Migration (Not Applied):** `backend/db/migrations/042_account_recovery_and_security.sql`
   - Adds `email_verified`, `email_verified_at`, `failed_login_attempts`, `last_failed_login_at`, `locked_until`, `deactivated_by`, `deactivated_at`, `deactivation_reason` to `users`.
   - Creates unique index `uq_users_lower_email` (`wube_db_test` verified `0` duplicate/empty/invalid emails beforehand).
   - Creates `account_security_tokens` table storing SHA-256 `token_hash` only, `token_type` (`password_reset` | `email_verification`), single-use `used_at`, `expires_at` (`15–30 min`), and `requested_ip`.
2. **Recommended Email Library (Not Installed Yet):**
   - **`nodemailer`** (pure Node.js, compatible with Node `v24.11.0` & Express `4.21.0`, supports real SMTP as well as mock/test `jsonTransport` when `SMTP_HOST` is blank).
3. **Remaining Implementation Steps Once Approved:**
   - Apply `042_account_recovery_and_security.sql` explicitly to `wube_db_test` (do **not** run `npm run migrate` blindly).
   - Install `nodemailer` in `backend/`.
   - Implement `backend/services/email.service.js` (using `APP_BASE_URL`, never `Host` header), `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/verify-email`, per-account temporary login lockout (`failed_login_attempts` / `locked_until`), and frontend `ForgotPasswordPage.jsx` / `ResetPasswordPage.jsx` + `Login.jsx` link.
   - Add automated tests for valid/expired/reused/invalid tokens, unknown email generic response, reset rate limits, session invalidation, failed-login lockout, and mock mail transport.

---

## 3. Still Required for Live Email Sending in Production / Staging

Configure these backend environment variables before enabling real emails:
- `APP_BASE_URL` (exact HTTPS frontend URL)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
Until SMTP credentials are supplied and approved for live testing, recovery emails must run only against the mock/test transport.
