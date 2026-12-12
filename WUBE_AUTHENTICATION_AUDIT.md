# WUBE BEVERAGE — AUTHENTICATION AUDIT REPORT

**Date:** `2026-12-08`  
**Audit Scope:** Full-stack authentication system, public registration, password recovery, email delivery pipeline, database readiness, and UI consistency.  
**Database Safety:** Read-only metadata inspection via `BEGIN READ ONLY` on `wube_db_test` (`current_database() = wube_db_test`, `current_user = wube_user`). Zero rows or schema objects modified in `wube_db` or `wube_db_test`. Disposable databases (`wube_status_tmp`, `wube_status_clone`) were confirmed absent (`pg_database` lists only `beverage_db`, `beverage_test`, `postgres`, `wube_db`, `wube_db_test`).

---

## 1. ROOT-CAUSE INVESTIGATION: WHY PASSWORD RESET DISPLAYS `"Unable to send the reset email right now. Please try again later."`

Checked systematically against all 10 audit questions:

1. **Is the email provider configured?**  
   **No.** Inspecting variable names in `backend/.env` shows zero email settings defined (`EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `APP_BASE_URL` are all absent). Because `emailService.isEmailConfigured()` (`backend/services/email.service.js:27-38`) returns `false`, `authService.requestPasswordReset` (`backend/services/auth.service.js:567-573`) intentionally fails closed with HTTP `503` `EMAIL_NOT_CONFIGURED` (`"Unable to send the reset email right now. Please try again later."`).
2. **Are SMTP credentials or API keys missing?**  
   **Yes.** Both `RESEND_API_KEY` and `SMTP_*` credentials are missing from `backend/.env`. Additionally, `nodemailer` is not listed in `backend/package.json` dependencies (Resend uses Node's built-in `fetch`, whereas SMTP requires `nodemailer`).
3. **Is the email service connecting successfully?**  
   **No.** Outbound connections never run when `isEmailConfigured()` is `false`. Furthermore, `sendViaResend` (`backend/services/email.service.js:73-90`) and `sendViaSmtp` (`lines 92-122`) lack explicit network/socket timeouts.
4. **Is the backend using the correct email configuration?**  
   `backend/server.js:3` loads `backend/.env`, and `email.service.js` reads `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_*`, `SMTP_FROM`, and `APP_BASE_URL`/`FRONTEND_ORIGIN`, matching `backend/.env.example`. The configuration loader is sound, but no provider credentials are supplied in `backend/.env`.
5. **Is the frontend calling the correct backend endpoint?**  
   **Yes.** `frontend/.env` defines `VITE_API_URL=http://localhost:5670/api`, matching `backend/.env` `PORT=5670` and `frontend/vite.config.js:23-29`. `forgotPasswordApi` (`frontend/src/services/auth.service.js:110-120`) sends `POST ${API_URL}/auth/forgot-password` cleanly to `backend/routes/auth.routes.js:87`.
6. **Is CORS or another network issue blocking the request?**  
   **No.** `backend/server.js:47` allows all `http://localhost:<port>` / `http://127.0.0.1:<port>` origins in non-production, and `FRONTEND_ORIGIN=http://localhost:5174` matches Vite `server.port: 5174`.
7. **Is the reset URL configured correctly?**  
   **Partially.** `APP_BASE_URL` is unset in `backend/.env`. `emailService.resolveAppBaseUrl()` falls back to `FRONTEND_ORIGIN` (`http://localhost:5174`), yielding `http://localhost:5174/reset-password?token=...`. Explicit `APP_BASE_URL` should be set for staging/production.
8. **Is the backend swallowing the actual error?**  
   **Yes — diagnostics gap identified:**  
   - `backend/services/auth.service.js:567-573` throws `AppError(503, 'EMAIL_NOT_CONFIGURED', ...)` without logging the missing provider configuration on the server console for administrators.  
   - `backend/services/auth.service.js:679` catches delivery exceptions with `catch {}`, discarding `err.message` / `err.code` instead of logging a sanitized administrator alert.  
   - `backend/services/email.service.js:86-88` throws `EMAIL_DELIVERY_FAILED` on non-OK Resend responses without logging HTTP status or sanitized response error details server-side.
9. **Is the database operation failing (or blocked on live DB)?**  
   On `wube_db_test`, `users` currently has `must_change_password`, `password_changed_at`, and `token_version` (`041_user_password_lifecycle.sql`), **but `users.email_verified` does not exist and `account_security_tokens` is `null` (migration `042_account_recovery_and_security.sql` is NOT applied yet)**. Once an email provider is configured, `authService.requestPasswordReset` will fail against the live schema with PostgreSQL `42703`/`42P01` until `042` is applied.  
   Additionally, `authService.register` (`backend/services/auth.service.js:172-200`) checks duplicate `email`, relies on PostgreSQL `users_username_key` / `retailers_phone_key`, and does **not** check duplicate normalized `phone` across `users` (`ethiopianPhoneVariants`) or case-insensitive duplicate `username` before insert.
10. **Is token generation or email template generation failing?**  
    **No.** `crypto.randomBytes(32)`, SHA-256 `hashResetToken`, `buildPasswordResetUrl`, and `sendPasswordResetEmail` text/HTML template generation function cleanly in isolated tests.

---

## 2. FRONTEND & UI AUDIT FINDINGS

Inspected [Login.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Login.jsx), [Register.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/Register.jsx), [ForgotPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ForgotPasswordPage.jsx), [ResetPasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ResetPasswordPage.jsx), [ChangePasswordPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ChangePasswordPage.jsx), and [index.css](file:///c:/Users/HP/Downloads/wube/frontend/src/index.css):

- **Visual Theme Mismatch vs Requested Direction:** All 4 auth pages currently use the dark slate + red (`bg-[#0a0e1a]`, `bg-red-500`) theme rather than a modern light SaaS surface with deep navy (`#1e3a8a` / `#0f172a`) and blue (`#2563eb` / `#3b82f6`) accents with restrained beverage-distribution branding artwork.
- **Unlayered CSS Specificity Trap (`index.css:55-60`):** `frontend/src/index.css` declares an unlayered global rule `input:not([type="checkbox"]):not([type="radio"]) { @apply bg-slate-900/60 text-white ... }`. Any light-background auth form must wrap or explicitly override input background/text/border classes cleanly so inputs never render white text on light surfaces.
- **UX & Feature Gaps on Existing Auth Pages:**
  - **Login (`Login.jsx`):** Missing a Show/Hide password toggle and inline field-level feedback; dark red palette; no structured brand identity showcase on desktop split view.
  - **Register (`Register.jsx`):** Missing Show/Hide password controls on password & confirm password, missing live password strength/requirements guidance, missing Ethiopian phone hint (`09xxxxxxxx` / `07xxxxxxxx`), and lacks structured duplicate-email/phone/username validation messaging. Public self-registration is strictly restricted to `retailer` (`auth.controller.js:78`, `auth.service.js:131-133`) and requires admin approval before placing orders (`retailers.is_approved = false`) — no Terms/Privacy policy pages exist in `frontend/src/`, so no fake policy checkboxes should be invented.
  - **Forgot Password (`ForgotPasswordPage.jsx`):** Confirmation phrasing (`...reset instructions will be sent.`) differs slightly from `"If an account exists with this email address, password reset instructions will be sent."` and needs light navy/blue SaaS redesign + clean admin-unavailability reporting flow (without exposing internal stack/secrets to end users).
  - **Reset Password (`ResetPasswordPage.jsx`):** Needs consistent light navy/blue SaaS shell matching Login/Register/Forgot Password.

---

## 3. AUTHENTICATION, ROLE & SESSION AUDIT FINDINGS

- **Supported Roles (`5/5`):** `admin`, `manager`, `staff`, `retailer`, `driver` (`users_role_check` constraint).
- **JWT Architecture (`auth.service.js:55-61`, `auth.middleware.js:13-99`):** Uses stateless HS256 JWT (`expiresIn: '8h'`, localStorage `wube_token`) carrying `{ userId, role, tv: token_version }`. There is **no refresh token** table or "Remember me" persistence toggle beyond `8h` token expiry — `auth.middleware.js` reloads the user and checks `token_version` and `password_changed_at` on every API call so password updates/resets immediately revoke active JWTs.
- **Recovery Policy Separation:**
  - Active account + verified email (`email_verified = true` + `retailers.is_active != false`): self-service reset link (`15–30` min single-use hashed token).
  - Active account + unverified/missing email: blocked from self-service email emission; Administrator-only temporary password issuance (`PUT /api/auth/users/:id` with `generate_temporary_password: true` forcing `must_change_password = true`), without viewing user passwords.
  - Duplicate self-registration does not overwrite or reset existing accounts (`EMAIL_CONFLICT`, `USERNAME_CONFLICT`, `PHONE_CONFLICT`).
