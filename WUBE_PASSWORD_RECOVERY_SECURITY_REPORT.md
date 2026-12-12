# Wube Beverage — Role-Based Password Recovery Security Report

**Status:** Code & isolated mock-suite verification complete; live PostgreSQL integration & real email delivery **BLOCKED** pending database connectivity, migration approval (`042`), and mail provider credentials.  
**Safety Compliance:** No migrations (`042`–`045`) were applied, neither `wube_db` nor `wube_db_test` was modified, no real user passwords were reset, no fake accounts were created, and no real emails were sent.

---

## 1. Existing Implementation & Database Audit

### Authentication & Session Model
- **Password Hashing:** `bcrypt` (cost factor 12) in `backend/services/auth.service.js`.
- **Sessions / JWT Revocation:** `backend/middleware/auth.middleware.js` uses stateless HS256 JWTs paired with a stateful database check on every authenticated request:
  - Reloads the user record (`role`, `is_active`, `token_version`, `password_changed_at`).
  - Rejects tokens whenever `decoded.tv !== user.token_version` or via `password_changed_at` fallback.
  - Enforces `must_change_password` gating when set.
  - There is no separate `refresh_tokens` table; rotating `users.token_version` immediately invalidates all active JWT sessions.

### Migration `041` & `042` Audit
- **`backend/db/migrations/041_user_password_lifecycle.sql`:** Adds `must_change_password`, `password_changed_at`, and `token_version` to `users`. Hardcoded restriction prevents running outside `wube_db_test` (already applied on `wube_db_test`, not yet applied on `wube_db`).
- **`backend/db/migrations/042_account_recovery_and_security.sql`:**
  - Adds `email_verified`, `email_verified_at`, `failed_login_attempts`, `last_failed_login_at`, `locked_until`, `deactivated_at`, `deactivated_by`, and unique case-insensitive index `uq_users_lower_email` on `users`.
  - Creates `account_security_tokens` storing only hashed tokens (`token_hash`), `purpose`, `expires_at`, `used_at`, `requested_ip`, `user_id`, etc.
  - **Audit Findings:**
    1. `042` is **not yet applied** to `wube_db` or `wube_db_test` (live PostgreSQL at `127.0.0.1:5432` returned `DB_ERR ETIMEDOUT` during this audit; `wube_status_tmp` and `wube_status_clone` were unavailable).
    2. `042_account_recovery_and_security.sql` does not currently include an `INSERT INTO _migrations` statement, so migration registry tracking must be included when reconciling and executing it.
    3. `uq_users_lower_email` requires pre-checking `wube_db` for duplicate case-insensitive emails before execution.

### Email Service Audit
- Inspected `backend/.env` keys safely (no secret values printed):
  - `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `MAIL_FROM`, `APP_BASE_URL`, `FRONTEND_URL` are all **UNSET**.
  - Only `FRONTEND_ORIGIN` (length 21) and `NODE_ENV` (length 4) were set.
- `nodemailer` is **not installed** in `backend/package.json`.

---

## 2. Role-Based Account Recovery Policy

Implemented strict separation between Customer/Retailer self-service recovery and privileged team account recovery:

| Target Role | Public Self-Service (`POST /api/auth/forgot-password`) | Admin-Initiated Recovery (`POST /api/auth/users/:id/initiate-recovery`) | Primary Owner Recovery CLI (`backend/scripts/initiate-owner-recovery.js`) |
|---|---|---|---|
| `retailer` (Customer / Retailer) | **Allowed** (must be active & `email_verified = true`) | Allowed (Admin or Owner) | Supported |
| `manager` | **Blocked** (neutral 200 returned; `PASSWORD_RESET_BLOCKED` logged) | **Allowed** (Admin or Owner) | Supported |
| `staff` | **Blocked** (neutral 200 returned; `PASSWORD_RESET_BLOCKED` logged) | **Allowed** (Admin or Owner) | Supported |
| `driver` | **Blocked** (neutral 200 returned; `PASSWORD_RESET_BLOCKED` logged) | **Allowed** (Admin or Owner) | Supported |
| `admin` / Protected Owner (`user_id === 1` or `email === 'admin@wube.com'`) | **Blocked** (neutral 200 returned; `PASSWORD_RESET_BLOCKED` logged) | **Owner-only** (`403 FORBIDDEN` + `PRIVILEGED_RECOVERY_DENIED` if non-Owner peer admin attempts) | **Allowed** (Authorized Owner-controlled host script) |

### Key Policy Guarantees
- **No Self-Service Leakage:** Submitting any privileged account's email on `/forgot-password` creates no token, sends no email, logs `PASSWORD_RESET_BLOCKED` (`reason: 'privileged_role_self_service_blocked'`), and returns the exact same neutral `200` message as unknown or retailer emails.
- **Role Restrictions Enforced Server-Side:** `manager`, `staff`, `driver`, and `retailer` receive `403 FORBIDDEN` if calling `/api/auth/users/:id/initiate-recovery`.
- **No Plaintext Exposure:** Passwords and raw reset tokens are never retrieved, stored in plaintext, logged, or returned in API responses or CLI output.
- **Admin Email Assignment:** Authorized Admins/Owners can update/correct eligible users' registered email addresses (`POST /api/auth/users/:id/reset-email`) when recovery requires a verified/updated destination, enforcing Owner protection rules.

---

## 3. Backend & Frontend Changes

### Backend Changes
1. **`backend/services/email.service.js`**
   - Added pure-Node TLS/STARTTLS SMTP fallback (`sendViaNativeSmtp`) so SMTP delivery works without requiring `nodemailer` to be installed.
   - Expanded configuration detection across `EMAIL_FROM`, `MAIL_FROM`, and `FRONTEND_URL` (`getEmailConfigSummary()`).
   - Updated `sendPasswordResetEmail()` to deliver both the one-time reset link (`resetUrl`) and a 6-digit verification code (`resetCode`).
2. **`backend/services/auth.service.js`**
   - Restricted `requestPasswordReset()` strictly to `user.role === 'retailer'` (`is_active = true`, `retailer_is_active !== false`, `email_verified = true`), logging `PASSWORD_RESET_BLOCKED` for privileged roles.
   - Extracted shared `issueAndSendRecoveryTokens()` helper: generates CSPRNG 20-minute reset tokens + 6-digit codes, stores only SHA-256 hashes (`hashResetCode`) in `account_security_tokens`, invalidates prior outstanding tokens, sends email, and revokes unsent tokens if delivery fails (fail-closed `503`).
   - Added `initiatePrivilegedRecovery()` enforcing Owner-only authorization for Primary Owner / `admin` accounts and Admin/Owner authorization for `manager`, `staff`, `driver` (`requested_ip` tagged `admin_recovery:<actorId>:<ip>`, `PRIVILEGED_RECOVERY_INITIATED` logged in `audit_log`).
   - Added `resetUserEmail()` for controlled user email updates.
   - Added `MAX_CODE_VERIFY_ATTEMPTS = 5` brute-force lock and policy enforcement in `verifyPasswordResetToken()` and `resetPasswordWithToken()`.
   - On successful password reset: hashes with `bcrypt` (cost 12), updates password transactionally, marks token used, and increments `users.token_version` to invalidate all active JWT sessions.
3. **`backend/controllers/auth.controller.js`**
   - Added `resetUserEmailSchema`, `initiateRecoverySchema`, `resetUserEmail()`, and `initiateRecovery()`.
   - Extended verify/reset Zod schemas to support `{ email, code }` alongside `{ token }`.
4. **`backend/routes/auth.routes.js`**
   - Added `privilegedRecoveryLimiter` (`max: 5` per 15 minutes keyed by `req.user.user_id`).
   - Registered `POST /users/:id/reset-email` and `POST /users/:id/initiate-recovery` behind `authenticate` and `authorize('admin')`.
5. **`backend/scripts/initiate-owner-recovery.js`**
   - Added host-only CLI script invoking `authService.initiatePrivilegedRecovery` for Primary Owner recovery without printing tokens or passwords.

### Frontend Changes
1. **`frontend/src/services/auth.service.js`**
   - Added `resetUserEmailApi`, `initiateUserRecoveryApi`, and `{ email, code }` support in `verifyResetTokenApi`.
2. **`frontend/src/pages/Login.jsx`**
   - Preserved **Forgot password?** navigation to `/forgot-password`.
3. **`frontend/src/pages/ForgotPasswordPage.jsx`**
   - Updated copy and UI to clearly distinguish Customer/Retailer self-service recovery from Owner/Admin-initiated recovery for internal team roles (`admin`, `manager`, `staff`, `driver`), adding link + 6-digit code confirmation and link to `/reset-password?mode=code`.
4. **`frontend/src/pages/ResetPasswordPage.jsx`**
   - Added **Reset Link** / **6-Digit Email Code** tab switcher, server-side verification step, password visibility toggles, requirements guidance, and loading/error/success states.
5. **`frontend/src/pages/admin/UsersPage.jsx`**
   - Added role-aware authorization checks (`canResetUserEmail`, `canInitiateRecovery`), **Reset Email** modal, and **Send Recovery Link** modal calling `POST /auth/users/:id/initiate-recovery`.

---

## 4. Database Migration Requirements

- **No New Migration Needed Beyond `042`:** `backend/db/migrations/042_account_recovery_and_security.sql` already defines `account_security_tokens` and the user email-verification/lockout columns required by this implementation.
- **Pre-Migration Checklist (Requires Owner Approval & PostgreSQL Access):**
  1. Ensure `041_user_password_lifecycle.sql` (or its columns `must_change_password`, `password_changed_at`, `token_version`) is reconciled on `wube_db` before `042`.
  2. Check `wube_db` for duplicate case-insensitive emails (`LOWER(email)`) before creating `uq_users_lower_email`.
  3. Add `_migrations` registration tracking when executing `042_account_recovery_and_security.sql`.
  4. Verify on a disposable database (`wube_status_tmp` / `wube_status_clone`) prior to production migration.

---

## 5. Email Provider Requirements

No email provider credentials are configured in `backend/.env`. Real password-reset emails **cannot** be sent until environment variables listed in `backend/.env.example` are supplied in `backend/.env`:

- **Option A — Resend:**
  - `EMAIL_PROVIDER=resend`
  - `RESEND_API_KEY=<valid Resend API key>`
- **Option B — SMTP (uses built-in TLS/STARTTLS client `sendViaNativeSmtp`):**
  - `EMAIL_PROVIDER=smtp`
  - `SMTP_HOST=<smtp host>`
  - `SMTP_PORT=587` (or `465` with `SMTP_SECURE=true`)
  - `SMTP_USER=<smtp username>`
  - `SMTP_PASS=<smtp password or app password>`
- **Required Common Variables:**
  - `SMTP_FROM=<verified sender address>` (or `EMAIL_FROM` / `MAIL_FROM`)
  - `APP_BASE_URL=<frontend origin, e.g. http://localhost:5174>` (or `FRONTEND_URL` / `FRONTEND_ORIGIN`)

---

## 6. Test Results

### Executed & Passed (Isolated Mocks / Unit / Build / Lint)

| Check | Mode | Result | Coverage Summary |
|---|---|---|---|
| `Set-Location backend; node --test tests/password-reset.security.test.js tests/order-lifecycle-stock-returns.test.js tests/all-user-ordering.security.test.js tests/delivery-rates-checkout.test.js` | **Verified with mocks** | **27/27 PASS** (`4 suites`, `0 fail`, `0 skipped`) | Covers all 10 tests in `password-reset.security.test.js` + ordering & delivery suites |
| `Set-Location frontend; node --test src/utils/*.test.mjs` | **Verified (unit)** | **22/22 PASS** (`2 suites`, `0 fail`) | Frontend utility unit tests |
| `Set-Location backend; npm run lint` | **Verified (static)** | **PASS (exit 0)** | `0 errors`, `88` pre-existing warnings in unrelated files |
| `Set-Location frontend; npm run lint` | **Verified (static)** | **PASS (exit 0)** | `0 errors`, `259` pre-existing warnings |
| `Set-Location frontend; npm run build` | **Verified (build)** | **PASS (exit 0)** | `712` modules transformed in `13.43s` |

**Covered Scenarios in `backend/tests/password-reset.security.test.js` (Mocked DB & Mocked Mail Transport):**
1. Retailer self-service recovery: SHA-256 hashed token storage (never plaintext), single-use reset, `bcrypt` hashing, and active JWT invalidation via `token_version` rotation.
2. Unknown email, invalid email syntax, and SQL injection payloads return identical generic `200` confirmation with zero DB token writes.
3. Expired token rejection, token reuse rejection, prior token invalidation on re-request, and mismatched password confirmation rejection.
4. Role-based privilege separation: `admin`, `manager`, `staff`, `driver` blocked from public `/forgot-password` (`PASSWORD_RESET_BLOCKED`); `staff`/`driver`/`manager`/`retailer` blocked (`403`) on `/initiate-recovery`; peer `admin` can recover `manager`/`staff`/`driver` (`PRIVILEGED_RECOVERY_INITIATED`) but is blocked (`403` + `PRIVILEGED_RECOVERY_DENIED`) from recovering Primary Owner `#1`; Owner can recover `admin`; `staff` completes reset and prior JWT fails with `401`.
5. Inactive, suspended, and unverified email accounts blocked from self-service; temporary-credential fallback support verified.
6. Fail-closed `503` behavior and automatic token revocation when email delivery fails.
7. HTTP `429` rate limiting on `POST /api/auth/forgot-password` (`5 / 15m`) and `POST /api/auth/reset-password` (`10 / 15m`).
8. Existing login, registration, and email-status compatibility preserved.
9. 6-digit email verification code flow + brute-force `429` lock after `5` invalid attempts.
10. Admin/Owner `reset-email` updates for special/manager/unverified accounts.

### Blocked / Not Tested Against Live Infrastructure

| Check | Status | Reason |
|---|---|---|
| Live PostgreSQL migration & integration tests (`wube_status_tmp`, `042`) | **BLOCKED / NOT TESTED** | PostgreSQL at `127.0.0.1:5432` returned `ETIMEDOUT`; disposable DBs unavailable and live migrations prohibited without approval |
| Real SMTP / Resend email delivery | **BLOCKED / NOT TESTED** | Email credentials are unset in `backend/.env` and sending real emails during testing is prohibited |

---

## 7. Remaining Security Risks & Operational Notes

1. **Migration `042` Not Applied Yet:** Until `042_account_recovery_and_security.sql` (and prerequisite `041` columns on `wube_db`) is approved, tested on a disposable DB, and applied, `account_security_tokens` and `email_verified` do not exist in the live schemas.
2. **Email Provider Unconfigured:** Self-service and admin-initiated recovery emails will return fail-closed `503` (with error logged server-side) until Resend or SMTP credentials are configured in `backend/.env`.
3. **In-Memory Rate Limits & Brute-Force Counters:** `forgotPasswordLimiter`, `resetPasswordLimiter`, `privilegedRecoveryLimiter`, and `failedCodeAttemptsByEmail` reside in process memory; they reset on server restart and do not synchronize across multiple backend instances unless backed by shared store/Redis later.
4. **Legacy Password-Reset Artifacts:** Ensure any previously unverified accounts in `wube_db` have verified emails assigned by an Authorized Owner/Admin before relying on email reset links, or use the existing forced-rotation temporary credential fallback (`must_change_password = true`).
