# WUBE BEVERAGE — FORGOT PASSWORD EMAIL-LINK REPORT

**Final Verdict:** `INCOMPLETE — External Resend custom domain verification is still required before sending to arbitrary recipients (EMAIL_FROM=onboarding@resend.dev restricts delivery to the Resend account owner and test sinks), and the prompt left the owner Resend account address as the literal placeholder [REPLACE THIS WITH YOUR RESEND ACCOUNT EMAIL], so no real-inbox email could be dispatched safely without guessing.`

---

## 1. Existing Implementation Audited

- **Backend:**
  - [auth.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/auth.routes.js): `POST /api/auth/forgot-password`, `POST /api/auth/reset-password/verify`, `POST /api/auth/reset-password`
  - [auth.controller.js](file:///c:/Users/HP/Downloads/wube/backend/controllers/auth.controller.js): `forgotPasswordSchema`, `verifyResetTokenSchema`, `resetPasswordSchema` (8+ chars, at least one letter, at least one digit, `confirm_password` match check)
  - [auth.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/auth.service.js): `requestPasswordReset()`, `issueAndSendRecoveryTokens()`, `verifyPasswordResetToken()`, `resetPasswordWithToken()`, `hashResetToken()` (SHA-256)
  - [email.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/email.service.js): `sendViaResend()` (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_BASE_URL`), `buildPasswordResetUrl()`, `sendPasswordResetEmail()`
  - [042_account_recovery_and_security.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/042_account_recovery_and_security.sql): verified present on `wube_db_test` (`account_security_tokens`, `uq_users_lower_email`, `users.email_verified*`, lockout/deactivation columns)
- **Frontend:**
  - [Login.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Login.jsx): `Forgot password?` link to `/forgot-password`
  - [ForgotPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ForgotPasswordPage.jsx): email validation, submit state, neutral confirmation
  - [ResetPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ResetPasswordPage.jsx): reads `?token=` from URL, backend token verification, new/confirm password inputs, show/hide controls, requirement checklist, error/success states, `Sign In Now` return link

---

## 2. Files Changed

1. [auth.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/auth.routes.js): Added `forgotPasswordEmailLimiter` (`max: 5` per 15 minutes keyed by normalized email, using `skip` when email is blank) alongside existing IP-based `forgotPasswordLimiter` on `POST /api/auth/forgot-password`.
2. [password-reset.security.test.js](file:///c:/Users/HP/Downloads/wube/backend/tests/password-reset.security.test.js): Extended Test 7 to verify **both** per-email rate limiting across distinct `X-Forwarded-For` IPs and per-IP rate limiting across distinct emails.
3. [ResetPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ResetPasswordPage.jsx): Added `verifyResetTokenInFlight(token)` so concurrent React StrictMode double-mounts share a single in-flight `POST /api/auth/reset-password/verify` request instead of consuming double rate-limit quota on mount (without caching settled results so reused/expired links always re-check the backend).
4. [FORGOT_PASSWORD_REPORT.md](file:///c:/Users/HP/Downloads/wube/docs/FORGOT_PASSWORD_REPORT.md): Added this report.

---

## 3. Backend Endpoint Behavior

- **`POST /api/auth/forgot-password` (`{ email }`):**
  - Enforces **per-IP** (`forgotPasswordLimiter`, 5/15m) **and per-email** (`forgotPasswordEmailLimiter`, 5/15m) HTTP `429 RATE_LIMITED` limits.
  - Fails closed (`503 EMAIL_NOT_CONFIGURED`) before account lookup if email delivery is not configured.
  - Returns the identical `200` neutral confirmation (`"If an account exists with this email address, password reset instructions will be sent."`) for eligible, unknown, inactive, suspended, unverified, and privileged accounts.
  - For eligible verified accounts (`retailer` / `customer`), transactionally invalidates prior unused `password_reset` tokens (`used_at = NOW()`), generates a cryptographically random 32-byte token (`crypto.randomBytes(32).toString('hex')`), stores only its SHA-256 hash in `account_security_tokens` with a 20-minute TTL (`getResetTtlMinutes()`), logs `PASSWORD_RESET_REQUESTED` in `audit_log` without raw tokens/passwords, and sends `${APP_BASE_URL}/reset-password?token=...` via Resend (revoking the newly created tokens if email dispatch fails).
- **`POST /api/auth/reset-password/verify` & `POST /api/auth/reset-password`:**
  - Validates SHA-256 token hash, `used_at IS NULL`, `expires_at > NOW()`, active user/retailer status, and policy eligibility.
  - Validates new password strength (min 8 chars, letter + number) and confirmation match.
  - Hashes password with `bcrypt` (`cost = 12`), updates `password`, resets `must_change_password = false`, updates `password_changed_at = NOW()`, increments `token_version = COALESCE(token_version, 1) + 1`, marks pending reset tokens `used_at = NOW()`, records `PASSWORD_RESET_COMPLETED`, and does **not** return a login JWT.

---

## 4. Frontend Workflow Verification

Verified in live browser QA (`http://localhost:5174` against live backend `http://localhost:5670` / `wube_db_test`) across desktop (`1280x800`) and mobile (`390x844`):

| Step / Page | Verified Result |
|---|---|
| `/login` ("Forgot password?" link + navigation to `/forgot-password`, desktop & mobile) | **PASS** (0 horizontal overflow) |
| `/forgot-password` (invalid email validation, neutral confirmation, mobile responsiveness) | **PASS** |
| `/reset-password?token=<invalid>` (clear error alert + link back to `/forgot-password`) | **PASS** |
| `/reset-password?token=<valid>` (StrictMode-safe verification, mismatch check, show/hide toggles, requirement checklist, password reset success, `Sign In Now` -> `/login`, mobile layout) | **PASS** |
| Post-reset `/login` with new password (`-> /products`) & `Sign Out` (`-> /login`) | **PASS** |
| Frontend Unit Tests (`Set-Location frontend; node --test src/utils/*.test.mjs`) | **23/23 PASS** |
| Frontend ESLint (`Set-Location frontend; npm run lint`) | **PASS** (`0` errors, `263` warnings) |
| Frontend Vite Production Build (`Set-Location frontend; npx vite build --logLevel info`) | **PASS** (`713` modules, `17.99s`) |

---

## 5. Security & Backend Test Results

### A. 13-Point Synthetic Forgot-Password Email-Link Suite on `wube_db_test` (with Live Resend Test Sink)
All 13 checks passed (`ALL_13_PASSED`):
1. Unknown email returns identical `200` neutral response as eligible account.
2. Eligible synthetic retailer receives reset email via Resend test sink (`HTTP 200`).
3. Valid reset link changes password and does not auto-login (`data.token === undefined`).
4. Old password fails with `401`.
5. New password succeeds with `200`.
6. Expired token rejected with `400`.
7. Reused token rejected with `400`.
8. Invalid token rejected with `400`.
9. Requesting again invalidates prior unused tokens (`used_at IS NOT NULL`).
10. Existing Bearer JWT session invalidated after reset (`GET /api/auth/me` -> `401`).
11. Rate limiting enforced both **per-email** (`429` across distinct IPs) and **per-IP** (`429` across distinct emails).
12. Inactive synthetic user receives identical `200` neutral response with `0` tokens created and `0` emails sent.
13. Raw reset token absent from `account_security_tokens.token_hash`, `audit_log.details`, console logs, and API responses.

### B. Automated Backend Test Suites & Lint
| Check | Scope / Command | Latest Result |
|---|---|---|
| Isolated Forgot & Reset Security Suite | `Set-Location backend; node --test tests/password-reset.security.test.js` | **16/16 PASS** (`9716.2584ms`, exit code `0`, zero `ValidationError`) |
| Disposable PG Integration Suite (`wube_status_tmp`) | `Set-Location backend; node --test tests/integration/password-recovery.pg.test.js` | **5/5 PASS** (`4943.7342ms`, exit code `0`) |
| Backend ESLint & Syntax Checks | `Set-Location backend; npm run lint; node --check ...` | **PASS** (`0` errors, `88` warnings, `BACKEND_LINT_SYNTAX_OK`) |

*(Note: Legacy PG-coupled RBAC suite `tests/phase2-login-role-security.test.js` was blocked inside the sandbox `127.0.0.1:5432 ETIMEDOUT` and intentionally not executed outside sandbox against `wube_db_test` to avoid mutating existing test database state.)*

---

## 6. Resend API Documentation URL & Alignment

- **Official Resend Documentation Checked:** `https://resend.com/docs`
- **Verified Alignment in [email.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/email.service.js):**
  - Endpoint: `POST https://api.resend.com/emails`
  - Authentication header: `Authorization: Bearer <RESEND_API_KEY>` (never logged)
  - Request fields: `from` (`EMAIL_FROM`), `to` (array `[to]`), `subject`, `text`, `html`
  - Built-in Node.js `fetch` used (no extra email dependency added); environment variables strictly reuse `RESEND_API_KEY`, `EMAIL_FROM`, and `APP_BASE_URL` (`http://localhost:5174`).

---

## 7. Test Email Result

- **Resend Test Sink Dispatch (Synthetic Account `delivered+fp13_<ts>@resend.dev`):**
  - **HTTP Status:** `200`
  - **Resend Message ID:** `01a26522-3a8f-7b11-a080-de8752060786`
  - *(No secrets, API keys, passwords, or reset links printed.)*
- **Owner Resend Account Email Dispatch:**
  - **Not sent** because the prompt retained the literal placeholder `[REPLACE THIS WITH YOUR RESEND ACCOUNT EMAIL]` rather than an email address; no customer or unverified recipient addresses were contacted.

---

## 8. Whether a Verified Custom Domain Is Still Required

**Yes.** Because `backend/.env` sets `EMAIL_FROM=onboarding@resend.dev`, Resend restricts outbound delivery strictly to Resend test sink recipients (`delivered@resend.dev` / `delivered+...@resend.dev`) and your own Resend account email address. Sending password-reset emails to arbitrary customer/retailer addresses requires verifying a custom sending domain in Resend and updating `EMAIL_FROM`.

---

## 9. Confirmation That `wube_db` Was Not Modified

Verified strictly inside `BEGIN READ ONLY` after all tests:
- `current_database() = 'wube_db'`, `current_user = 'wube_user'`
- `37` public tables, `19` `_migrations` rows (latest `id = 19`, `027_expiry_notifications.sql`), `hasEmailVerified = false`, `2` users. **Completely untouched.**

---

## 10. Confirmation That Existing Customer Passwords & Business Data Were Not Changed

Verified strictly inside `BEGIN READ ONLY` on `wube_db_test` after all tests and cleanup:
- All synthetic QA accounts (`user_id >= 1612`) were deactivated (`is_active = false`, `activeSyntheticUsers = 0`) and unused synthetic tokens revoked.
- Existing `115` users (`user_id <= 1611`) retain the exact MD5 fingerprint `3a5dfc05efe509a1ba4cbe68cfc812ed` across `(user_id, email, password, role, is_active, must_change_password, token_version)`. No existing customer passwords or business data were modified.

---

## 11. Remaining External Actions

1. **Verify a custom domain in Resend** and update `EMAIL_FROM` in `backend/.env` (then restart the live backend on port `5670` so the new `EMAIL_FROM` and `auth.routes.js` per-email limiter are active in the running process).
2. *(Optional real-inbox check before custom domain verification)* Provide your Resend account email address (do not share API keys) to run the single live-inbox delivery check under `onboarding@resend.dev`.
