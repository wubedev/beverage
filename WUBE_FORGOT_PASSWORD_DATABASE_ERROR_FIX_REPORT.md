# Wube Beverage — Forgot Password Database Error Investigation Report

**Investigation Status:** Root cause pinpointed in live runtime; **no databases (`wube_db`, `wube_db_test`), source files, `.env`, or real user accounts were modified**.  
**Safe Stop Notice:** Because migration `042` is strictly required and must not be bypassed or applied to `wube_db` / `wube_db_test` without approval, live `POST /api/auth/forgot-password` remains blocked until migration `042` is applied to an approved disposable database (or approved test database).

---

## 1. Exact Original Error & Root Cause

### Live HTTP Response Observed
Probing the running backend (`PID 17944` on port `5670`) with a synthetic email (`synthetic-recovery-probe@example.invalid`) returned:

- **HTTP Status:** `500 Internal Server Error`
- **Response Body:**
  ```json
  {"success":false,"code":"INTERNAL_ERROR","message":"An unexpected database error occurred"}
  ```

### Exact PostgreSQL Error Observed (`BEGIN READ ONLY`)
Executing the exact SQL query from `authService.requestPasswordReset()` (`backend/services/auth.service.js:1299-1307`) against the active database threw:

```json
{"code":"42703","severity":"ERROR","message":"column u.email_verified does not exist","position":"62"}
```

### Why It Produced `"An unexpected database error occurred"`
1. Now that `RESEND_API_KEY`, `EMAIL_PROVIDER=resend`, `EMAIL_FROM=onboarding@resend.dev`, and `APP_BASE_URL=http://localhost:5174` are configured and the backend restarted (`9:48:48 AM`), `emailService.isEmailConfigured()` passes `true`.
2. `requestPasswordReset()` therefore proceeds past the mail-configuration check and queries `u.email_verified` (`users` + `retailers`).
3. Because migration `042_account_recovery_and_security.sql` is **not applied** on `wube_db_test` (nor on `wube_db`), PostgreSQL raises **SQLSTATE `42703`** (`column u.email_verified does not exist`). In addition, table `account_security_tokens` and index `uq_users_lower_email` from `042` do not exist yet.
4. `backend/conf/pgErrors.js` does not map `42703` in `SQLSTATE_MAP`, so `mapPgError()` defaults to `{ status: 500, code: 'INTERNAL_ERROR', message: 'An unexpected database error occurred' }`, which `ForgotPasswordPage.jsx` displays cleanly without exposing SQL text to clients.

---

## 2. Actual Connected Database & Schema Status

Verified via `SELECT current_database() AS db, current_user AS usr` inside `BEGIN READ ONLY`:

- **Connected Database:** `wube_db_test` (because `backend/.env` has `NODE_ENV=test`, so `backend/conf/db.config.js` selects `DATABASE_URL_TEST`)
- **Connected User:** `wube_user` (`rolcreatedb = false`)
- **Migrations Recorded (`041` / `042`):**
  - `041_user_password_lifecycle.sql` **is applied** (`id=28`; `users.must_change_password` and `users.token_version` exist).
  - **`042_account_recovery_and_security.sql` is MISSING** (`HAS_ACCOUNT_SECURITY_TOKENS: false`; `users.email_verified` and `users.email_verified_at` do not exist).
- **Is Migration `042` Required?** **Yes — strictly required.** Attempting to bypass `042` would violate password-recovery security rules (verified email requirement, `uq_users_lower_email`, single-use hashed storage in `account_security_tokens`).

---

## 3. Email Configuration Status (No Secrets Exposed)

Checked `backend/.env` and running backend `PID 17944`:

| Setting / Check | Status | Verified Details |
|---|---|---|
| `EMAIL_PROVIDER` | **SET (`resend`)** | Loaded by restarted backend (`emailService.getEmailConfigSummary().provider === 'resend'`) |
| `RESEND_API_KEY` | **SET (Valid Send-Only Key)** | Starts with `re_`, length `36`, not a placeholder (`YOUR_NEW_API_KEY` / `xxxx`). Anonymous `GET https://api.resend.com/domains` authenticated against Resend API and returned HTTP `401 {"statusCode":401,"message":"This API key is restricted to only send emails","name":"restricted_api_key"}` |
| `EMAIL_FROM` | **SET (`onboarding@resend.dev`)** | `from_address_set: true` *(Note: Resend's `onboarding@resend.dev` sender only delivers to your own Resend account email; sending to external addresses requires verifying your custom domain in Resend.)* |
| `APP_BASE_URL` | **SET (`http://localhost:5174`)** | `app_base_url_set: true` |
| `PORT` / `FRONTEND_ORIGIN` | **SET (`5670` / `http://localhost:5174`)** | Backend `PID 17944` (started `12/11/2026 9:48:48 AM`) and Frontend `PID 9312` (`5174`) are running and aligned (`VITE_API_URL=http://localhost:5670/api`) |

---

## 4. Files Changed

- **Zero application source files, database files, or `.env` files were changed during this investigation.**
- Only diagnostic read-only trace script (`trace_forgot_pw_sql.js` in the agent scratch directory) and this report (`WUBE_FORGOT_PASSWORD_DATABASE_ERROR_FIX_REPORT.md`) were created.

---

## 5. Tests & Verification Results (Strictly Observed)

| Check | Mode | Result | Notes |
|---|---|---|---|
| `Set-Location backend; node --test tests/password-reset.security.test.js` | **Isolated Mocks** (mocked DB + mocked Resend/transport) | **15/15 PASS** (`0` fail, `0` skipped) | Verifies forgot-password, 6-digit code, email verification, Resend API integration, CLI, and role policy |
| `Set-Location backend; npm run lint` + `node --check` on auth/email/server files | **Static Analysis & Syntax** | **PASS** (exit `0`) | `0` ESLint errors (`88` pre-existing warnings); `BACKEND_CHECKS_OK` |
| `Set-Location frontend; node --test src/utils/*.test.mjs; npm run lint` | **Frontend Unit + ESLint** | **23/23 PASS** + **PASS** (`0` errors) | `2` unit suites, `263` pre-existing lint warnings |
| `Set-Location frontend; npx vite build --logLevel info` | **Production Bundle** | **PASS** (exit `0`) | `713` modules transformed, built in `29.18s` |
| Live `POST http://localhost:5670/api/auth/forgot-password` (synthetic email) | **Live Runtime HTTP Probe** | **FAIL (`500 INTERNAL_ERROR`)** | Fails on SQL `42703: column u.email_verified does not exist` in `wube_db_test` |
| Live Resend Auth (`GET https://api.resend.com/domains`) | **Live Resend Auth Check** | **API Key Authenticated (`401 restricted_api_key`)** | Confirms key is valid and scoped specifically to sending emails; **real email send NOT yet verified end-to-end** due to `042` DB blocker |
| Safe PostgreSQL Integration Tests on Disposable DB | **Blocked** | **NOT EXECUTED** | No approved disposable DB (`wube_status_tmp`) exists yet |

---

## 6. Safe Disposable Database Migration Procedure (Next Steps — Awaiting Approval)

Because `wube_user` lacks `CREATEDB`, a superuser (`postgres`) must create a disposable database first, leaving `wube_db` and `wube_db_test` untouched:

1. **Create Disposable DB (as `postgres`, requires your approval):**
   ```sql
   SELECT current_database(), current_user;
   CREATE DATABASE wube_status_tmp OWNER wube_user;
   ```
2. **Copy `wube_db_test` Schema (with `001–041`, no test/prod mutations) into `wube_status_tmp`:**
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" --schema-only --no-owner --no-privileges -h 127.0.0.1 -p 5432 -U wube_user -d wube_db_test -f "C:\Users\HP\wube_external_backups\wube_db_test_schema_latest.sql"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -v ON_ERROR_STOP=1 -f "C:\Users\HP\wube_external_backups\wube_db_test_schema_latest.sql"
   ```
3. **Apply Migration `042` ONLY to `wube_status_tmp` and verify:**
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -v ON_ERROR_STOP=1 -f "c:\Users\HP\Downloads\wube\backend\db\migrations\042_account_recovery_and_security.sql"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -c "INSERT INTO _migrations (name) VALUES ('042_account_recovery_and_security.sql') ON CONFLICT (name) DO NOTHING;"
   ```
4. **Run PostgreSQL Recovery + Live Resend Onboarding Delivery Test on `wube_status_tmp`:**
   - Insert/seed a dedicated **synthetic verified retailer test user** whose email matches your Resend account owner email (because `onboarding@resend.dev` delivers only to your Resend owner email until a domain is verified), run the full Forgot Password -> Resend Email -> Reset Link/Code -> Login -> Session Revocation test against `wube_status_tmp`, and verify end-to-end delivery.
   - Only after disposable verification passes, request explicit approval before applying `042` to `wube_db_test` and reconciling/migrating `wube_db`.

---

## 7. Remaining Blockers

1. **Migration `042` Not Applied Yet (`42703` / missing `account_security_tokens`):** Live Forgot Password requests fail `500 INTERNAL_ERROR` until `042` is applied to an approved disposable database (and later `wube_db_test` / `wube_db`).
2. **Real Email Delivery Verification Not Completed:** Blocked behind missing `042` schema on the active runtime database; additionally, `EMAIL_FROM=onboarding@resend.dev` can send test emails only to your own Resend account email until a custom sending domain is verified in Resend.
