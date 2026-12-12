# Wube Beverage — Password Recovery Email Delivery Failure Audit

**Audit Type:** Strictly Read-Only Diagnosis & Mocked Test Verification  
**Safety Compliance:** Zero source code modified, zero `.env` modified, zero databases modified, zero migrations applied, zero real accounts touched, zero real emails sent, and zero secret values exposed.

---

## 1. Exact Technical Cause of the Failure

When a user submits an email on `http://localhost:5174/forgot-password`, the backend fails closed before querying any user record or dispatching an email and returns **HTTP `503 Service Unavailable`**:

```json
{"success":false,"code":"EMAIL_NOT_CONFIGURED","message":"Unable to send the reset email right now. Please try again later."}
```

**Why:** **No email provider is configured in `backend/.env`.** Specifically, `EMAIL_PROVIDER`, `RESEND_API_KEY`, and `SMTP_HOST` are all `UNSET`, along with sender address (`SMTP_FROM` / `EMAIL_FROM` / `MAIL_FROM`) and `APP_BASE_URL` / `FRONTEND_URL`. Therefore `emailService.isEmailConfigured()` returns `false` and `authService.requestPasswordReset()` throws `AppError(503, 'EMAIL_NOT_CONFIGURED', ...)`.

*(Note on `resendVerificationEmail()` and `initiatePrivilegedRecovery()` as well: all recovery/verification email paths check `emailService.isEmailConfigured()` and fail closed with `503 EMAIL_NOT_CONFIGURED` until a provider is configured.)*

---

## 2. End-to-End Request Trace (Verified Live)

```text
ForgotPasswordPage.jsx :: handleSubmit()
  └─> forgotPasswordApi(trimmed)                     [frontend/src/services/auth.service.js:148]
        POST http://localhost:5670/api/auth/forgot-password
          └─> routes/index.js :: router.use('/auth', authRoutes)
                └─> auth.routes.js :: router.post('/forgot-password', forgotPasswordLimiter, authController.forgotPassword)
                      └─> auth.controller.js :: forgotPassword()  [Zod forgotPasswordSchema validation passes]
                            └─> auth.service.js :: requestPasswordReset()  [lines 1290-1297]
                                  └─> email.service.js :: isEmailConfigured() -> getEmailProvider() -> 'unconfigured' -> false
                                  └─> Logs internal diagnostic summary to stdout/stderr (no secrets)
                                  └─> Throws AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the reset email right now. Please try again later.')
                                        └─> errorResponse.js :: sendError() returns HTTP 503 JSON
                                              └─> ForgotPasswordPage.jsx displays error message to user
```

### Live Runtime Observations
- **Frontend Server:** Listening on `[::1]:5174` (`VITE_API_URL=http://localhost:5670/api`, Vite proxy target `http://localhost:5670`). Routing/API URL alignment is **healthy**.
- **Backend Server:** Listening on `0.0.0.0:5670` (`PORT=5670`, `NODE_ENV=test`, `BACKEND_URL=http://localhost:5670`, `FRONTEND_ORIGIN=http://localhost:5174`). CORS/routing is **healthy** (`GET /health` -> `200 {"success":true,"data":{"status":"ok"}}`).
- **Live Non-Destructive Probe (`POST /api/auth/forgot-password` with `{ "email": "diagnostic-probe@example.invalid" }`):** Returned exact live response **`503 {"success":false,"code":"EMAIL_NOT_CONFIGURED","message":"Unable to send the reset email right now. Please try again later."}`**.
- **Internal Diagnostic Logging:** Preserved cleanly on the backend: `requestPasswordReset()` logs `[AuthService] Password reset unavailable: email provider is not configured` with `getEmailConfigSummary()` (`provider`, `configured`, `app_base_url_set`, `from_address_set`, `timeout_ms`) without exposing any credentials, tokens, or account existence to the client.
- **Secondary Database Dependency Observed (Post-Email-Config):** `backend/.env` sets `NODE_ENV=test`, routing live queries to `wube_db_test`. As verified in [WUBE_POSTGRESQL_READINESS_AUDIT.md](file:///c:/Users/HP/Downloads/wube/WUBE_POSTGRESQL_READINESS_AUDIT.md), migration `042_account_recovery_and_security.sql` (`users.email_verified`, `account_security_tokens`, `uq_users_lower_email`) is not yet applied on `wube_db_test` or `wube_db`, so once email keys are added, `042` must also be tested/applied via an approved disposable DB workflow.

---

## 3. Verification of Reset Link & 6-Digit Code Generation

Audited `backend/services/auth.service.js`, `backend/services/email.service.js`, `backend/controllers/auth.controller.js`, `backend/routes/auth.routes.js`, and `backend/middleware/auth.middleware.js`:

| Security Property | Reset Link (`?token=...`) | 6-Digit Email Code (`{ email, code }`) | Location |
|---|---|---|---|
| **CSPRNG Generation** | `crypto.randomBytes(32).toString('hex')` (256-bit) | `crypto.randomInt(100000, 1000000)` (6 digits) | `auth.service.js` (`issueAndSendRecoveryTokens`) |
| **Hashed DB Storage** | `SHA-256(rawToken)` in `account_security_tokens.token_hash` | `SHA-256("code:" + cleanEmail + ":" + cleanCode)` in `account_security_tokens.token_hash` | `auth.service.js` (`hashResetToken`, `hashResetCode`) |
| **20-Minute Expiry** | `NOW() + ($4::int || ' minutes')::interval`, default `20` (clamped `15–30`) | Same (`expires_at` enforced in DB + JS check) | `auth.service.js` (`getResetTtlMinutes`) |
| **Single-Use & Mutual Invalidation** | Locked via `FOR UPDATE OF t, u`; reset marks **all** pending `password_reset` rows for `user_id` (`used_at = NOW()`), consuming both link & code together | Same atomic `FOR UPDATE OF t, u` + bulk invalidation; prior pending tokens revoked on re-request | `auth.service.js` (`resetPasswordWithToken`, `issueAndSendRecoveryTokens`) |
| **Shared Role & Verification Policy** | `SELF_SERVICE_RECOVERY_ROLES` (`retailer`, `customer`) require `email_verified === true` & active status; privileged roles require `admin_recovery:<actorId>:` tag | Exact same `policyEligible` check in `verifyPasswordResetToken` & `resetPasswordWithToken` | `auth.service.js` (`verifyPasswordResetToken`, `resetPasswordWithToken`) |
| **Rate Limiting & Brute Force** | `forgotPasswordLimiter` (`5/15m`), `resetPasswordLimiter` (`10/15m`) | `resetPasswordLimiter` (`10/15m`) + `MAX_CODE_VERIFY_ATTEMPTS = 5` / `15m` revokes active reset tokens | `auth.routes.js`, `auth.service.js` (`checkCodeAttemptLimit`, `recordFailedCodeAttempt`) |
| **URL Safety** | Base URL strictly from env (`APP_BASE_URL` / `FRONTEND_URL` / `FRONTEND_ORIGIN`); HTTPS enforced in production non-localhost | Delivered alongside reset link in `sendPasswordResetEmail()` | `email.service.js` (`resolveAppBaseUrl`, `buildPasswordResetUrl`) |

**Conclusion:** Both reset link and 6-digit code generation/verification logic are **fully implemented and enforce the exact same security policy**; delivery fails only because `.env` lacks provider configuration.

---

## 4. Email Provider Readiness & Missing Environment Variables

The application expects **either Resend HTTPS API (`EMAIL_PROVIDER=resend`) OR SMTP (`EMAIL_PROVIDER=smtp`)**. Notice `nodemailer` is absent from `backend/package.json`, so SMTP uses built-in `sendViaNativeSmtp()` (`AUTH LOGIN` + TLS/STARTTLS), whereas Resend uses native HTTPS `fetch`.

### Missing Variables in `backend/.env` (Currently `UNSET`)
- **Provider Selector:** `EMAIL_PROVIDER` (`resend` or `smtp`)
- **Option A — Resend (Recommended):** `RESEND_API_KEY`
- **Option B — SMTP:** `SMTP_HOST`, `SMTP_PORT` (`587` or `465`), `SMTP_SECURE` (`false` or `true`), `SMTP_USER`, `SMTP_PASS`
- **Required Sender & URL Variables:**
  - `SMTP_FROM` (or `EMAIL_FROM` / `MAIL_FROM`)
  - `APP_BASE_URL` (or `FRONTEND_URL`; currently falls back to `FRONTEND_ORIGIN` `http://localhost:5174`)
- **Optional Tuning:** `PASSWORD_RESET_TTL_MINUTES` (defaults to `20`), `EMAIL_VERIFICATION_TTL_MINUTES` (defaults to `1440`), `EMAIL_TIMEOUT_MS` (defaults to `10000`)

### Sender-Domain Verification & Safe Local Configuration
- **For Resend:** Add and verify your sending domain (DKIM/SPF DNS records) in Resend before sending from `SMTP_FROM=Wube Beverage <no-reply@yourdomain.com>`.
- **For SMTP:** Configure an authenticated SMTP mailbox whose address matches `SMTP_FROM` and verify SPF/DKIM on the sending domain (note `sendViaNativeSmtp` requires `AUTH LOGIN` compatibility, or use Resend HTTPS API).
- **Safe Storage:** Place credentials **only** inside local git-ignored `backend/.env` (never commit `.env`, never paste secrets into chat, and never put keys in frontend code). Admin can verify non-secret status afterward via `GET /api/auth/email-status`.

---

## 5. Automated Security Test Results (Mocked Email & Store)

Executed read-only against isolated mocks (`Set-Location backend; node --test tests/password-reset.security.test.js`):
- **Result:** **14/14 PASS** (`1 suite`, `0 fail`, `0 skipped`, `duration ~7.68s`, exit code `0`).
- Verified scenarios:
  1. Unknown email receives neutral `200` confirmation with zero tokens created (`Test 2`).
  2. Unverified email does not receive a reset link (`Tests 5, 11`).
  3. Verified `customer` and `retailer` accounts initiate and complete self-service recovery (`Tests 1, 9, 11, 12`).
  4. `admin`, `manager`, `staff`, and `driver` are blocked from public self-service (`Test 4`).
  5. Reset link and 6-digit code expire after `20` minutes (`Test 3`).
  6. Expired, previously used, invalid, and concurrent duplicate tokens/codes are rejected (`Tests 1, 3, 9, 12`).
  7. Successful reset rotates `users.token_version`, invalidating old JWTs with `401` (`Tests 1, 4, 12`).
  8. Rate limits (`5/15m` forgot-password, `10/15m` reset verify, `5` failed code attempts, `5/15m` resend-verification) enforce `429` (`Tests 7, 9, 11`).

---

## 6. Recommended Setup & Exact Next Steps

1. **Recommended Email Provider:** **Resend HTTPS API (`EMAIL_PROVIDER=resend`)** with a verified sender domain (simpler setup than SMTP `AUTH LOGIN`, native HTTPS `fetch`, no extra npm package required).
2. **Approve & Complete Database Prerequisite:** Create disposable DB `wube_status_tmp` (per [WUBE_POSTGRESQL_READINESS_AUDIT.md](file:///c:/Users/HP/Downloads/wube/WUBE_POSTGRESQL_READINESS_AUDIT.md)) and apply migration `042_account_recovery_and_security.sql` there first before testing against real PostgreSQL.
3. **Add Mail Credentials Locally to `backend/.env`:** Set `EMAIL_PROVIDER`, `RESEND_API_KEY` (or `SMTP_*`), `SMTP_FROM`, and `APP_BASE_URL=http://localhost:5174`, then restart the backend on port `5670`.
4. **Verify Health Without Exposing Secrets:** Call `GET http://localhost:5670/api/auth/email-status` as Admin to confirm `configured: true`, then test with dedicated test accounts per [WUBE_PASSWORD_RECOVERY_MANUAL_TESTING_GUIDE.md](file:///c:/Users/HP/Downloads/wube/WUBE_PASSWORD_RECOVERY_MANUAL_TESTING_GUIDE.md).
