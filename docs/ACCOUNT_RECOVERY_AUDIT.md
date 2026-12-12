# Wube Beverage — Account Recovery & Password Lifecycle Audit (`Stage 1`)

**Audit Date:** 2026-12-07  
**Target Database Verified (Read-Only):** `wube_db_test` (Backup verified at `backend/backups/phase2a_20261207_2135/wube_db_test_20261207_2135.dump`)

---

## 1. Existing Authentication & Password Lifecycle Inventory

| Feature | Current Implementation | Verified Files | Status |
|---|---|---|---|
| **Login & Rate Limit** | Email or username + `bcrypt.compare` (`cost 12`), HS256 JWT (`8h` expiry, `token_version`), IP `loginLimiter` (`5` failed attempts / `15m`), `LOGIN` audit entry. | `auth.routes.js`, `auth.controller.js`, `auth.service.js` | **Implemented** |
| **Forced First-Login Rotation** | `must_change_password` (migration `041`), enforced globally in `auth.middleware.js:74-79` (`403 PASSWORD_CHANGE_REQUIRED`), rotates `token_version` and clears flag on `POST /api/auth/change-password`. | `auth.middleware.js`, `ChangePasswordPage.jsx` | **Implemented** |
| **JWT Revocation** | Every request reloads `users.is_active`, `token_version`, and `password_changed_at` from DB (`auth.middleware.js:32-70`). | `auth.middleware.js` | **Implemented** |
| **User Management UI** | Admin creates users (optional 16-char CSPRNG temp password), resets temp passwords, edits `full_name`/`phone`/`role`/`is_active`, blocks self-demotion/self-deactivation + DB `fn_protect_last_admin()`. | `UsersPage.jsx`, `auth.service.js:270-374` | **Partial** (no email edit field in modal) |
| **Forgot Password / Reset Flow** | **Not implemented.** No link on `Login.jsx`, no `/forgot-password` or `/reset-password` routes/endpoints, no token table. | `Login.jsx`, `auth.routes.js` | **Missing** |
| **Email Verification** | **Not implemented.** `users` table has no `email_verified` or `email_verified_at` column. | `users` schema (`wube_db_test`) | **Missing** |
| **Email Transport (`SMTP`)** | **No email library** in `backend/package.json`; no `SMTP_*` / `APP_BASE_URL` env vars configured. | `backend/package.json`, `backend/.env` | **Missing** |
| **Per-Account Failed-Login Tracking** | Only IP-based `express-rate-limit` exists; failed login attempts are not recorded in `users` or `audit_log` and no temporary account lock/cooldown exists. | `auth.routes.js`, `auth.service.js` | **Missing** |
| **Deactivation Audit Metadata** | `is_active` boolean toggle works (`auth.middleware.js` rejects inactive users), but `auth.service.js` does not increment `token_version` on deactivation or record `deactivated_by`/`deactivated_at`/`deactivation_reason`. | `auth.service.js:302-369` | **Partial** |

---

## 2. Database User Email Hygiene Check (`wube_db_test`, Read-Only)

Aggregate query against `wube_db_test.users` confirmed:
- **Total user rows:** `1,429` (`915` using `@test...` or `example.com` test fixture domains from earlier automated tests).
- **Empty/null emails:** `0`
- **Malformed email formats:** `0`
- **Duplicate lowercased emails:** `0`
- **Official Company Drivers (`company_drivers`):** `seid_driver` (`user_id = NULL`, unprovisioned) and `biniyam_driver` (`user_id = 1446`, linked).

### Migration Recommendation for Existing Users Without Verified Email
- Do **not** blindly auto-mark unverified test/legacy accounts as email-verified (`email_verified = FALSE` default).
- Allow Admin (`UsersPage.jsx`) to set/update a user's recovery email (`audit_log` recorded, uniqueness enforced via `uq_users_lower_email`), provide an Admin-triggered or user-triggered email verification flow (and allow Admin-assisted onboarding/temp-password reset when an employee has not yet verified their email), and strictly require **both `is_active = TRUE` AND `email_verified = TRUE`** before self-service `Forgot Password` issues a reset token (while returning the same generic HTTP `200` message to prevent account enumeration).

---

## 3. Missing Prerequisites Requiring Approval Before Execution

1. **PostgreSQL Schema Migration (`042_account_recovery_and_security.sql`):**
   - `users` columns: `email_verified`, `email_verified_at`, `failed_login_attempts`, `last_failed_login_at`, `locked_until`, `deactivated_by`, `deactivated_at`, `deactivation_reason`.
   - Case-insensitive unique index: `uq_users_lower_email` on `users (LOWER(TRIM(email)))`.
   - New table: `account_security_tokens` (storing **only SHA-256 `token_hash`**, `token_type` `'password_reset'|'email_verification'`, `user_id`, `target_email`, `expires_at` 15–30 min, `used_at`, `requested_ip`, `created_at`).
2. **Email Package (`nodemailer`):**
   - Verified compatibility with Node `v24.11.0` and Express `4.21.0`: **`nodemailer`** (`^6.9.16` or latest `^6.x`/`^7.x`, zero native C++ build dependencies, built-in SMTP + `jsonTransport`/`streamTransport` mock mode when `SMTP_HOST` is not set).
   - Must **not** be installed until dependency approval is granted (`FR-A4`).
3. **Environment Variables (Names Only — Never Hardcoded):**
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `APP_BASE_URL` (prevents untrusted `Host` header reset-link poisoning).
