# Wube Beverage — Password Recovery Final Readiness Verification

**Verification Type:** Strict Read-Only Readiness Audit  
**Database / Account / Email Impact:** Zero migrations applied, zero writes to `wube_db` or `wube_db_test`, zero emails sent, zero accounts modified, zero deployment actions taken.

---

## Executive Verdict

**NOT YET READY FOR PRODUCTION CUTOVER** (Code & UI are implemented and mock-verified, but **4 prerequisites remain incomplete**: applying reconciled migrations `041`/`042`, resolving the `email_verified` onboarding/backfill gap for Customer/Retailer self-service, configuring mail provider `.env` credentials, and running real PostgreSQL integration tests on a disposable database).

---

## 1. What Is Ready (Verified in Source)

### Role-Based Recovery Enforcement & Admin UI
- **Self-Service vs Privileged Separation (`backend/services/auth.service.js`):**
  - `POST /api/auth/forgot-password` allows `role === 'retailer'` (the single Customer/Retailer role enforced by `users_role_check` in `001_users_and_audit.sql` and `register()`), and blocks `admin`, `manager`, `staff`, and `driver` while returning the identical neutral confirmation (`200`) and writing `PASSWORD_RESET_BLOCKED` to `audit_log`.
  - `POST /api/auth/users/:id/initiate-recovery` enforces `authenticate` + `authorize('admin')` at route level (`backend/routes/auth.routes.js`), and checks `isProtectedOwner(actor)` in `authService.initiatePrivilegedRecovery()` so peer admins can recover `manager`/`staff`/`driver`/`retailer` (`PRIVILEGED_RECOVERY_INITIATED`), whereas only the Protected Owner (`user_id === 1` or `email === 'admin@wube.com'`) can initiate recovery for `admin` or protected owner/system accounts (`403` + `PRIVILEGED_RECOVERY_DENIED` otherwise).
  - Non-admin roles (`manager`, `staff`, `driver`, `retailer`) are rejected with `403 FORBIDDEN`.
- **Admin Recovery UI (`frontend/src/pages/admin/UsersPage.jsx`, `frontend/src/App.jsx`):**
  - `/admin/users` is wrapped in `<PrivateRoute roles={['admin']}>`.
  - `canInitiateRecovery` and `canResetUserEmail` hide Owner-only recovery/email-reset actions on `admin`/protected targets for non-Owner admins, and never display passwords or tokens.

### Owner Recovery CLI Script (`backend/scripts/initiate-owner-recovery.js`)
- Invokes `authService.initiatePrivilegedRecovery()` for the Primary Owner account.
- **No Secret Leakage:** Outputs only `owner.user_id` and `expires_in_minutes` on success (or `err?.message` on failure). Does not select `users.password`, does not receive or print raw reset tokens or 6-digit codes, and relies on SHA-256 hashed persistence in `account_security_tokens`.

### Reset Link URL Safety (`backend/services/email.service.js`)
- `resolveAppBaseUrl()` builds links strictly from server environment variables in order: `APP_BASE_URL` -> `FRONTEND_URL` -> first origin in `FRONTEND_ORIGIN` -> `http://localhost:5174` fallback.
- Validates `http:` / `https:` URL syntax via `new URL(raw)`.
- **Immune to Host/Origin Header Injection:** Never reads `req.headers.host`, `X-Forwarded-Host`, `Origin`, `Referer`, or request body redirect URLs.

### Token Security, Rate Limiting, Password Hashing & Session Revocation
- **Cryptographic Tokens & Storage:** 32-byte CSPRNG hex link token (`crypto.randomBytes(32)`) + CSPRNG 6-digit code (`crypto.randomInt(100000, 1000000)`); DB stores only `SHA-256(rawToken)` and `SHA-256("code:" + email + ":" + code)`.
- **Expiration & One-Time Use:** TTL clamped to `15–30` minutes (`PASSWORD_RESET_TTL_MINUTES`, default `20`). `resetPasswordWithToken()` locks rows with `FOR UPDATE OF t, u`, enforces `!record.used_at` and non-expired `expires_at`, and consumes all pending `password_reset` tokens for the user (`used_at = NOW()`). Re-requesting revokes prior pending tokens; failed email dispatch revokes newly inserted tokens fail-closed (`503`).
- **Rate Limiting:**
  - `/forgot-password`: `5` requests / `15m` per IP.
  - `/reset-password/verify` & `/reset-password`: `10` requests / `15m` per IP.
  - `/users/:id/initiate-recovery`: `5` requests / `15m` keyed by `req.user.user_id`.
  - 6-digit verification code brute-force guard: `MAX_CODE_VERIFY_ATTEMPTS = 5` invalid attempts / `15m` revokes active reset tokens for that email and returns `429`.
- **Password Hashing & Session Invalidation:** Hashes new passwords with `bcrypt` cost `12` (`>= 8` chars, letter + digit). Atomically increments `users.token_version` and updates `password_changed_at = NOW()`. `authenticate` (`backend/middleware/auth.middleware.js`) checks `decoded.tv !== user.token_version` on every request and rejects older JWTs with `401`.

---

## 2. What Is Incomplete / Blockers Found

1. **Migrations `041` & `042` Not Applied on Live Databases (`wube_db` missing `029–042`):**
   - `wube_db` currently stops at `027_expiry_notifications.sql` and lacks `must_change_password`, `password_changed_at`, `token_version` (`041`), `company_drivers` (`039` used by `/admin/users`), and `account_security_tokens` / `email_verified` (`042`).
   - `wube_db_test` has `041` applied, but does **not** yet have `042` applied.
2. **Customer / Retailer `email_verified` Gap (Critical Self-Service Blocker):**
   - `requestPasswordReset()` requires `user.email_verified === true` (`auth.service.js:1002`).
   - However, `042` defines `email_verified BOOLEAN NOT NULL DEFAULT FALSE`, `auth.service.js` `register()` does **not** set `email_verified` on new self-registered retailers, and **no self-service email-verification endpoint exists** yet.
   - **Impact:** Once `042` is applied, all existing retailers (until backfilled/verified) and all newly self-registered retailers will have `email_verified = false` and will be silently blocked (`PASSWORD_RESET_BLOCKED: unverified_email`) unless an admin manually verifies/resets their email via `POST /api/auth/users/:id/reset-email` or a safe migration/onboarding verification policy is added.
3. **Email Provider Credentials Completely Unconfigured (`backend/.env`):**
   - `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM`, `MAIL_FROM`, and `APP_BASE_URL` are all **UNSET**. Public forgot-password and admin recovery initiation will fail closed with `503`.
4. **Real PostgreSQL & Real Mail Integration Tests Missing:**
   - `backend/tests/password-reset.security.test.js` tests against an in-memory JS mock store only. Zero PostgreSQL integration tests execute against real `041` + `042` tables, constraints, triggers, or row locks.

---

## 3. Exact Database Migration Dependencies & Order

### Schema Alignment (`auth.service.js` + `auth.middleware.js` vs DDL)
| Object / Column | Source Migration | Status in `wube_db` | Status in `wube_db_test` | Required By |
|---|---|---|---|---|
| `users`, `audit_log` (immutable triggers) | `001_users_and_audit.sql` | Present | Present | Core auth + audit events (`PASSWORD_RESET_*`, `PRIVILEGED_RECOVERY_*`, `USER_EMAIL_RESET`) |
| `retailers.is_active` | `025_026` / `026_retailer_activation_status.sql` | Present | Present | `retailer_is_active` suspension checks |
| `company_drivers` | `039_delivery_transport_drivers_and_confirmations.sql` | **Missing** | Present | `authService.listUsers()`, `register()`, `updateUser()` in `/admin/users` |
| `users.must_change_password`, `password_changed_at`, `token_version` | `041_user_password_lifecycle.sql` | **Missing** | Present | `authenticate` middleware, `login`, `register`, `changePassword`, `resetPasswordWithToken` |
| `users.email_verified`, `email_verified_at`, `uq_users_lower_email`, `account_security_tokens` | `042_account_recovery_and_security.sql` | **Missing** | **Missing** | `requestPasswordReset`, `initiatePrivilegedRecovery`, `verifyPasswordResetToken`, `resetPasswordWithToken`, `resetUserEmail` |
| `users.failed_login_attempts`, `last_failed_login_at`, `locked_until`, `deactivated_*` | `042_account_recovery_and_security.sql` | **Missing** | **Missing** | Prepared DDL only (not yet referenced by `login()` or `updateUser()`) |

### Exact Dependency & Execution Order
1. Reconcile prerequisite production migrations (`029–040`, especially `039_delivery_transport_drivers_and_confirmations.sql` for `/admin/users`).
2. **Apply `041` prerequisite columns** (`must_change_password`, `password_changed_at`, `token_version`) — note `041_user_password_lifecycle.sql` currently raises an exception unless `current_database() = 'wube_db_test'`, so production reconciliation must use an approved `wube_db`-compatible step (without breaking `wube_db_test` history).
3. Verify `SELECT LOWER(TRIM(email)), COUNT(*) FROM users GROUP BY 1 HAVING COUNT(*) > 1;` returns `0` rows before creating `uq_users_lower_email`.
4. **Apply `042_account_recovery_and_security.sql`** (requires `SET app.allow_prod_migration = 'true'` on `wube_db`, and ensure `_migrations` is updated via `migrate.js` or explicit `INSERT INTO _migrations` — note `042` contains its own `BEGIN`/`COMMIT` block).
5. Decide & execute explicit `email_verified` handling for existing deliverable retailer emails before enabling self-service reset in production.

---

## 4. Exact Configuration & Email Template Audit

### Current `backend/.env` Status (Key Presence Verified, Zero Secrets Read)
- **Set:** `DATABASE_URL`, `DATABASE_URL_TEST`, `JWT_SECRET`, `NODE_ENV`, `FRONTEND_ORIGIN` (length 21).
- **Unset (`UNSET`):** `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM`, `MAIL_FROM`, `APP_BASE_URL`, `FRONTEND_URL`, `PASSWORD_RESET_TTL_MINUTES`, `EMAIL_TIMEOUT_MS`.

### Required Configuration Before Live Mail Testing / Deployment
- **Email Transport (choose Resend or SMTP):**
  - *Resend:* `EMAIL_PROVIDER=resend` + `RESEND_API_KEY=<real key>`
  - *SMTP:* `EMAIL_PROVIDER=smtp` + `SMTP_HOST`, `SMTP_PORT` (`587` STARTTLS or `465` TLS), `SMTP_SECURE` (`false`/`true`), `SMTP_USER`, `SMTP_PASS`
  - *Required Sender & App URL:* `SMTP_FROM=<verified sender>` and `APP_BASE_URL=<exact deployed frontend URL, e.g. https://... or http://localhost:5174>`
  - *Optional Tuning:* `PASSWORD_RESET_TTL_MINUTES=20` (clamped `15..30`), `EMAIL_TIMEOUT_MS=10000` (clamped `3000..30000`).
- **SMTP Client & Template Findings:**
  - `nodemailer` is **not** installed in `backend/package.json`; `email.service.js` falls back to pure-Node `sendViaNativeSmtp()`, which supports **only `AUTH LOGIN`** and standard single-command STARTTLS/TLS. For production SMTP servers requiring `AUTH PLAIN`/`OAuth2` or pooled connections, either configure `EMAIL_PROVIDER=resend` or install `nodemailer` (if/when authorized).
  - Email template (`sendPasswordResetEmail`) includes both HTML and plain-text alternatives, HTML-escapes recipient name/URL/code, renders a `Reset Password` button, fallback copyable URL, and 6-digit email reset code.

---

## 5. Missing Database Integration Tests

The following real PostgreSQL integration checks must be written and executed against a confirmed disposable database (`wube_status_tmp` / `wube_status_clone`) before production migration:

1. **Migration Chain Execution Test:** Applying `041` (reconciled) -> `042` sequentially on `wube_status_tmp`, verifying `_migrations`, columns, and `uq_users_lower_email`.
2. **Real PostgreSQL Recovery Round-Trip:** Inserting/updating real rows in `users`, `retailers`, `account_security_tokens`, and `audit_log` via `forgot-password`, `initiate-recovery`, `reset-email`, `reset-password/verify`, and `reset-password`.
3. **Database Constraint & Trigger Verification:**
   - Case-insensitive duplicate email enforcement (`uq_users_lower_email`).
   - `token_hash UNIQUE` and `token_type` CHECK constraints on `account_security_tokens`.
   - `FOR UPDATE OF t, u` row-lock serialization under concurrent `resetPasswordWithToken` submissions so a token/code can never be consumed twice in parallel requests.
   - `audit_log` append-only immutability triggers (`trg_audit_log_no_update`, `trg_audit_log_no_delete`).
4. **Owner Recovery CLI Integration Test:** Executing `backend/scripts/initiate-owner-recovery.js` against the disposable database with a local/mock SMTP listener (without touching `wube_db` or external recipients).

---

## 6. Remaining Security & Functional Concerns

1. **Retailer `email_verified` Onboarding Gap (Functional):** Self-registered retailers cannot use self-service password reset unless `email_verified` is verified during registration/confirmation or verified by an admin.
2. **Owner CLI `user_id = 1` Silent Fallback (`initiate-owner-recovery.js:22`):** `WHERE LOWER(TRIM(email)) = $1 OR user_id = 1` falls back to `user_id = 1` if an unrecognized email argument is passed on the CLI. Requiring exact match when an email argument is explicitly supplied prevents accidental recovery emails to user `#1` on typos.
3. **In-Memory Rate Limits & Attempt Lockout:** `forgotPasswordLimiter`, `resetPasswordLimiter`, `privilegedRecoveryLimiter`, and `failedCodeAttemptsByEmail` in `auth.service.js` are stored in process memory; they reset on backend restart and are not shared across multiple server instances.
4. **`nodemailer` Absence for Legacy SMTP Providers:** Built-in `sendViaNativeSmtp()` implements `AUTH LOGIN` only; verify compatibility against the chosen SMTP relay (or use Resend HTTPS API) before go-live.
5. **Dual Admin Recovery Paths in `UsersPage.jsx`:** `UsersPage.jsx` supports both **Send Recovery Link** (email-based one-time reset link) and legacy **Reset Password** (admin-generated temporary password with `must_change_password = true`); keep this distinction clear operationally so admins prefer email recovery links whenever an account has a verified email.

---

## 7. Safe Next Steps (Awaiting Owner Approval)

1. **Create / Confirm Disposable Databases:** Ensure `wube_status_tmp` and `wube_status_clone` exist and PostgreSQL (`127.0.0.1:5432`) is running.
2. **Approve Migration Reconciliation + `email_verified` Policy:**
   - Decide how `email_verified` should behave for existing deliverable retailer accounts and new self-registrations (email-verification link on register vs admin verification).
   - Approve reconciling `041` + `042` (and `039` dependency) onto `wube_status_tmp` first.
3. **Configure Email Provider Credentials in `backend/.env`:** Supply either Resend or SMTP credentials + `SMTP_FROM` + `APP_BASE_URL` and test delivery to a controlled inbox.
4. **Add & Run PostgreSQL Integration Tests:** Execute full DB-backed migration and password-recovery tests against `wube_status_tmp` before requesting final cutover approval for `wube_db_test` and `wube_db`.
