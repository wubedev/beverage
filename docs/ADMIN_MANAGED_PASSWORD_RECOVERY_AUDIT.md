# WUBE BEVERAGE — ADMIN-MANAGED PASSWORD RECOVERY (PHASE 1 AUDIT)

## 1. Initial Audit Findings (Read-Only)

### A. Backend Authentication & Reset Code Architecture
- **[auth.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/auth.routes.js):**
  - Self-service Resend email-link endpoints: `POST /api/auth/forgot-password` (rate-limited 5/15m per IP & 5/15m per email).
  - Token/code verification & consumption endpoints: `POST /api/auth/reset-password/verify` and `POST /api/auth/reset-password` (rate-limited 10/15m per IP via `resetPasswordLimiter`).
  - Email verification endpoints (preserve intact): `POST /api/auth/register`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/users/:id/send-verification`, `POST /api/auth/users/:id/reset-email`.
  - Admin recovery endpoint: `POST /api/auth/users/:id/initiate-recovery` (`authenticate`, `authorize('admin')`, `privilegedRecoveryLimiter`).
- **[auth.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/auth.service.js):**
  - Already implements cryptographically random 6-digit codes (`generateSixDigitCode()` using `crypto.randomInt(100000, 1000000)`), SHA-256 salted hashing (`hashResetCode(email, code)`), 20-minute TTL (`getResetTtlMinutes()`), atomic single-use consumption (`FOR UPDATE OF t, u` + setting `used_at = NOW()` across all unused `password_reset` rows), 5-attempt failed-code throttling (`MAX_CODE_VERIFY_ATTEMPTS = 5`), bcrypt (`cost = 12`) hashing, `token_version` rotation (invalidating active JWTs), and `audit_log` recording without plaintext secrets.
  - **Gap for Admin-Managed Code Reset:**
    1. `initiatePrivilegedRecovery()` previously called `issueAndSendRecoveryTokens()`, which dispatched reset links + codes through Resend (`emailService.sendPasswordResetEmail()`) and required `target.email_verified === true` (blocking reset for unverified users even when an admin hands the code directly out-of-band).
    2. `verifyPasswordResetToken()` and `resetPasswordWithToken()` required `record.email_verified === true` for `retailer`/`customer` roles even when `isAuthorizedAdminRecovery === true` (`requested_ip` prefixed with `admin_recovery:`).
    3. `requestPasswordReset()` remained active for public self-service Resend reset links.
- **[email.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/email.service.js):**
  - Only `sendPasswordResetEmail()` is specific to password recovery; `sendVerificationEmail()` and `sendEmail()` support registration email verification and unrelated notifications and must be preserved.

### B. Frontend Pages Audited
- **[Login.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Login.jsx):** Currently displays a clickable `"Forgot password?"` link to `/forgot-password`. Must be replaced with `"Forgot your password? Please contact your administrator to reset your password."` plus safe navigation to `/reset-password` for users who already received a 6-digit admin code.
- **[ForgotPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ForgotPasswordPage.jsx):** Currently renders an email submission form calling `POST /api/auth/forgot-password` and promises to email reset links/codes. Must be converted to a clear admin-assisted guidance notice (no email submission form or Resend promises).
- **[ResetPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ResetPasswordPage.jsx):** Currently defaults to `Reset Link` mode (`?token=`) and also has `6-Digit Email Code` mode. Must discontinue the public email-link flow and clearly instruct users to enter their email + 6-digit reset code obtained from an authorized administrator.
- **[UsersPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/admin/UsersPage.jsx):**
  - Lacks any user search field (cannot filter by email/name/username).
  - Lacks pin/unpin functionality or pinned-at-top ordering (and must avoid hardcoding special `user_id`s and avoid unneeded DB migrations by persisting pins via `localStorage`).
  - Lacks a dedicated User Details view before clicking `"Reset Password"`.
  - Still renders `"Send Recovery Link"` (Resend email-link flow) while `"Reset Password"` generated a temporary password rather than a one-time 6-digit reset code.
- **[VerifyEmailPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/VerifyEmailPage.jsx) & [Register.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Register.jsx):** Preserve email verification intact.

### C. Schema Readiness
- No database migration is required: `wube_db_test` already has `account_security_tokens`, `uq_users_lower_email`, and `users.token_version`.
