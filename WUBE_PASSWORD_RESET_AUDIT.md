# WUBE BEVERAGE — AUTHENTICATION & PASSWORD RESET AUDIT

**Audit Mode:** Strictly Read-Only Inspection Prior to Implementation  
**Databases:** `wube_db` and `wube_db_test` untouched (`wube_status_tmp` / `wube_status_clone` absent)  

---

## 1. EXISTING AUTHENTICATION & RECOVERY INVENTORY

| Layer / Component | Current Behavior & Evidence | Readiness for Self-Service Reset |
|---|---|---|
| **Login UI** ([Login.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Login.jsx#L1-L119)) | Email/username + password form (`loginApi`), `sessionMessage` banner, BackButton, Retailer `/register` link. **No "Forgot password?" link exists.** | Needs accessible link near password input -> `/forgot-password`. |
| **Frontend Routing** ([App.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/App.jsx#L106-L116)) | Public auth routes: `/login`, `/register`, `/change-password` (`PrivateRoute allowMustChangePassword`). **No `/forgot-password` or `/reset-password` route.** | Needs two public routes (`/forgot-password`, `/reset-password`). |
| **Auth Service (FE)** ([auth.service.js](file:///c:/Users/HP/Downloads/wube/frontend/src/services/auth.service.js#L1-L108)) | Handles `loginApi`, `registerApi`, `getProfileApi`, `changePasswordApi`, and admin `users` CRUD. **No forgot/reset password API calls.** | Needs `forgotPasswordApi`, `validateResetTokenApi` (optional/backend verify), `resetPasswordApi`. |
| **Change Password UI** ([ChangePasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ChangePasswordPage.jsx#L1-L184)) | Authenticated personal/forced password rotation UI matching dark slate + red brand aesthetic (`#0a0e1a`, `#0f172a`, `bg-red-500`). | Style reference for Forgot/Reset Password pages. |
| **Auth Routes (BE)** ([auth.routes.js](file:///c:/Users/HP/Downloads/wube/backend/routes/auth.routes.js#L11-L71)) | IP rate-limited `/login` (`5`/`15m`) & `/register` (`10`/`1h`), `/profile`, `/me`, `/change-password`, `/users`. **No reset endpoints or limiters.** | Needs rate-limited `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` (plus optional `GET /api/auth/reset-password/validate`). |
| **Auth Controller & Service** ([auth.controller.js](file:///c:/Users/HP/Downloads/wube/backend/controllers/auth.controller.js#L1-L176), [auth.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/auth.service.js#L1-L535)) | `bcrypt` cost `12`, HS256 JWT (`8h` expiry) carrying `tv` (`token_version`), per-request DB reload in `auth.middleware.js:32-71`, `changePassword()` rotates `token_version` & clears `must_change_password`, `updateUser()` supports admin-generated 16-char CSPRNG temporary password + forced first-login change. | **Reuse cleanly:** `bcrypt` cost `12`, `token_version = COALESCE(token_version, 1) + 1`, `password_changed_at = NOW()`, `must_change_password = false`, `audit_log` conventions. |
| **Auth Middleware** ([auth.middleware.js](file:///c:/Users/HP/Downloads/wube/backend/middleware/auth.middleware.js#L31-L94)) | Reloads `role`, `is_active`, `token_version`, `must_change_password`, and `retailers.is_active` on every request; immediately rejects revoked JWTs (`401`) and suspended retailers (`403`). | Automatically invalidates old sessions once `token_version` increments on password reset. |
| **Database Migration** ([042_account_recovery_and_security.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/042_account_recovery_and_security.sql#L1-L38)) | **Already drafted & prepared (not applied):** adds `email_verified`, `email_verified_at`, `failed_login_attempts`, `last_failed_login_at`, `locked_until`, deactivation audit columns, `uq_users_lower_email`, and `account_security_tokens` (`token_type IN ('password_reset', 'email_verification')`, SHA-256 `token_hash UNIQUE`, `expires_at`, `used_at`, `requested_ip`). | **Reuse directly** (forward-only, prepared; do NOT apply to `wube_db` or `wube_db_test`). Also add safe `app.allow_prod_migration` guard compatibility. |
| **Email Service / Env** ([backend/.env.example](file:///c:/Users/HP/Downloads/wube/backend/.env.example#L29-L36), [backend/package.json](file:///c:/Users/HP/Downloads/wube/backend/package.json#L16-L28)) | `.env.example` already defines `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. **No `email.service.js` exists yet**, `nodemailer` is NOT installed in `backend/package.json`, and `SMTP_*`/`APP_BASE_URL` are absent from `backend/.env`. | Implement `backend/services/email.service.js` provider abstraction (supports `RESEND_API_KEY` via native `fetch` HTTPS, optional `nodemailer` SMTP when installed, or safe test capture transport; fails cleanly if unconfigured in prod/dev). |

---

## 2. KEY GAPS & SECURITY FINDINGS

1. **Why Forgot Password Was Missing:** Admin-assisted temp password reset (`UsersPage.jsx`) and DB schema preparation (`042_account_recovery_and_security.sql`) were created in an earlier security pass, while package installation (`nodemailer`) and self-service reset endpoints/UI were deferred pending approval.
2. **All 5 Roles & Account Status Enforcement:**
   - Supports `admin`, `manager`, `staff`, `retailer`, and `driver` uniformly by querying `users` by normalized `LOWER(TRIM(email))` (`uq_users_lower_email`).
   - Enforces `users.is_active = true` AND (for retailers) `retailers.is_active IS NOT FALSE` so suspended/deactivated accounts cannot abuse password reset to regain access.
3. **Unverified Email Limitation:**
   - Legacy/existing `users` rows default to `email_verified = FALSE` once `042` is applied (to prevent attackers from seizing unverified/typo emails or stale test addresses).
   - Self-service reset MUST require `email_verified = TRUE` and **must NOT silently email unverified addresses** — while returning the exact same neutral HTTP `200` confirmation to prevent enumeration.
   - **Admin-Assisted Recovery Procedure (Fallback for Unverified/Employee Accounts):** Active Admins (`UsersPage.jsx` -> *Reset Password*) remain able to generate a one-time 16-char CSPRNG temporary password (`must_change_password = true`, `token_version + 1`), handed directly out-of-band without Admin ever knowing the user's replacement personal password. (Protected Owner/Admin/Manager role-boundaries remain strictly enforced.)
4. **Reset Token Security Guarantees to Implement:**
   - 32-byte (`crypto.randomBytes(32).toString('hex')`) raw token sent only in the email URL; **only SHA-256 hex digest (`token_hash`) stored in `account_security_tokens`**.
   - Single-use (`used_at IS NULL` check + atomic update inside transaction), `20`-minute expiry (`PASSWORD_RESET_TTL_MINUTES` clamped `15–30`), and **prior active reset tokens invalidated** (`UPDATE account_security_tokens SET used_at = NOW() ...`) on new request or reset completion.
   - Zero plaintext tokens or passwords logged in `console.*`, `audit_log`, or HTTP responses.
