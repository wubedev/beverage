# Wube Beverage ERP — Admin-Managed Password Recovery Completion Report

**Verdict:** `COMPLETE`

---

## 1. Executive Summary

Self-service password reset email delivery through Resend has been discontinued across both backend and frontend. Wube Beverage now operates a reliable, auditable **Admin-Managed Password Reset** workflow powered by cryptographically secure one-time 6-digit reset codes (`account_security_tokens` + `token_version` session revocation), while **registration email verification** (`register`, `/verify-email`, `resend-verification`, admin `Send Verification`, and `resetUserEmail`) remains fully preserved.

---

## 2. Summary of Discontinued Self-Service Password Reset

- **`backend/services/email.service.js`**
  - `sendPasswordResetEmail()` now fails closed with `AppError(410, 'SELF_SERVICE_RESET_DISABLED', 'Password reset email delivery is disabled. Ask an administrator to generate a reset code.')` and never invokes Resend.
  - `sendVerificationEmail()` and `sendEmail()` remain active so registration email verification continues working uninterrupted.
- **`backend/services/auth.service.js`**
  - Removed `issueAndSendRecoveryTokens` and self-service link/code email dispatch.
  - `requestPasswordReset()` unconditionally throws `AppError(410, 'SELF_SERVICE_RESET_DISABLED', 'Self-service email password reset is disabled. Please contact your administrator to reset your password.')`.
  - `verifyPasswordResetToken()` and `resetPasswordWithToken()` reject raw URL `token` links with HTTP `410 SELF_SERVICE_RESET_DISABLED` and accept only `{ email, code }` pairs bound to admin-issued `admin_recovery:` rows in `account_security_tokens`.
- **`frontend/src/pages/Login.jsx`**
  - Removed the self-service `/forgot-password` link and added the notice: `"Forgot your password? Please contact your administrator to reset your password."` alongside a direct link to `/reset-password` for entering an admin-issued 6-digit reset code.
- **`frontend/src/pages/ForgotPasswordPage.jsx`**
  - Removed the public email submission form (`forgotPasswordApi`) and Resend instructions.
  - Displays the admin-contact instruction, 3-step recovery guide, `"Enter 6-Digit Reset Code"` button (`/reset-password`), and links to `/login` and `/verify-email`.
- **`frontend/src/pages/ResetPasswordPage.jsx`**
  - Removed the discontinued Email Link tab and explains that a one-time 6-digit reset code must be obtained from an authorized administrator. Legacy `?token=...` URLs show a clear discontinuation alert and prompt for email + 6-digit code entry.

---

## 3. Admin User Search, Pinning, & User Details Workflow

Implemented in **`frontend/src/pages/admin/UsersPage.jsx`**:

- **Prominent Search Bar (`#admin-user-search`):** Case-insensitive, whitespace-trimmed search matching user email, full name, username, and phone, with live result count and Clear button. Preserves role tabs and inactive account toggle.
- **Pin / Unpin Priority Users (No DB Migration Needed):** Admins can pin or unpin any user row or from the User Details modal. Pin preferences are stored cleanly in browser `localStorage` (`wube_admin_pinned_user_ids`) with zero hardcoded user IDs. Pinned users appear in a dedicated **Pinned Users** table at the top of the page (respecting active search and status filters) and sort first within each role section.
- **User Details Modal:** Clicking a user's name or **Details** opens a complete details view showing email, email verification status, username, phone, account status, password status, Pin/Unpin toggle, Edit, Reset Email, Send Verification, Temp Password, and **Reset Password (6-Digit Code)**.
- **One-Time 6-Digit Reset Code Generation Modal:** Selecting **Reset Password** lets the authorized admin optionally record an audit reason, calls `POST /api/auth/users/:id/initiate-recovery`, and displays the generated 6-digit code **only once** with a prominent 20-minute expiration security warning, one-click Copy button, and **Done & Clear Code** cleanup.

---

## 4. Security & Role Hierarchy Verification

All security controls are enforced server-side in `backend/services/auth.service.js`, `backend/controllers/auth.controller.js`, and `backend/routes/auth.routes.js`:

1. **CSPRNG Code & Hashing:** Generates cryptographically random 6-digit codes (`crypto.randomInt(0, 1_000_000)`) and stores only SHA-256 (`hashResetCode(email, code)`) in `account_security_tokens`.
2. **No Plaintext Exposure:** Codes and passwords never appear in PostgreSQL token storage, `audit_log`, or console error/request logs. Reset code is returned once to the authorized initiating administrator.
3. **20-Minute Expiry & Single-Use:** Codes expire after `PASSWORD_RESET_TTL_MINUTES` (default 20 minutes), prior unused codes for the user/email are revoked when a new code is issued, and consumption uses row-level locking (`FOR UPDATE OF t, u`) so concurrent submissions allow at most one reset.
4. **Rate Limiting & Brute-Force Protection:** `resetPasswordLimiter` (10 req / 15 min) + `privilegedRecoveryLimiter` (20 req / 15 min per admin user) + 5 failed verification attempt lockout (`RATE_LIMITED` / HTTP `429`) that revokes the active code.
5. **Owner / Admin RBAC:**
   - Public `POST /api/auth/forgot-password` returns `410 SELF_SERVICE_RESET_DISABLED` for all roles.
   - Customer, Retailer, Staff, Driver, and Manager receive `403 FORBIDDEN` if attempting `POST /api/auth/users/:id/initiate-recovery`.
   - Non-owner Admin can issue codes for Manager, Staff, Driver, and Retailer, and receives `403 FORBIDDEN` (`PRIVILEGED_RECOVERY_DENIED`) when targeting the Protected Owner or another Admin.
   - Protected Owner can issue codes for any active role, including Admins and the Primary Owner account.
6. **Password Hashing & Session Invalidation:** New password is hashed with bcrypt cost 12, `token_version` increments atomically to revoke all existing JWTs, and old passwords immediately fail with `401`.
7. **Preserved Email Verification:** Registration email verification (`POST /api/auth/register`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/users/:id/send-verification`, `POST /api/auth/users/:id/reset-email`) continues using Resend with single-use SHA-256 links.

---

## 5. Modified Files

| File | Summary of Changes |
|---|---|
| `docs/ADMIN_MANAGED_PASSWORD_RECOVERY_AUDIT.md` | Phase 1 read-only audit report |
| `backend/services/email.service.js` | Disabled `sendPasswordResetEmail()` (`410`); preserved `sendVerificationEmail()` & `sendEmail()` |
| `backend/services/auth.service.js` | Disabled `requestPasswordReset()` (`410`) and raw `token` links; removed `issueAndSendRecoveryTokens`; updated `initiatePrivilegedRecovery()` to generate/return 6-digit SHA-256 reset codes without Resend |
| `backend/routes/auth.routes.js` | Updated `privilegedRecoveryLimiter` capacity (`20` / 15 min) for admin support operations |
| `frontend/src/pages/Login.jsx` | Replaced `/forgot-password` link with administrator-reset message + `/reset-password` link |
| `frontend/src/pages/ForgotPasswordPage.jsx` | Replaced email reset form with administrator-contact notice & code entry link |
| `frontend/src/pages/ResetPasswordPage.jsx` | Discontinued email-link tab; updated page for email + admin 6-digit reset code workflow |
| `frontend/src/pages/admin/UsersPage.jsx` | Added prominent email search, `localStorage` pin/unpin with top Pinned Users table, User Details modal, and one-time 6-digit Reset Password modal |
| `frontend/src/utils/passwordReset.test.mjs` | Updated assertions for admin-managed 6-digit reset UI, Users search/pin/details, and preserved email verification UI |
| `backend/tests/password-reset.security.test.js` | Updated 16-test security suite for admin-managed 6-digit reset codes, `410` self-service disablement, and preserved email verification |
| `backend/tests/integration/password-recovery.pg.test.js` | Updated 5-test PostgreSQL integration suite against disposable `wube_status_tmp` |
| `docs/ADMIN_MANAGED_PASSWORD_RECOVERY_REPORT.md` | This completion report |

---

## 6. Verification & Test Results

| Check | Target / Mode | Result | Details |
|---|---|---|---|
| `node --test tests/password-reset.security.test.js` | Isolated HTTP + mock DB | **16/16 Passed** | Admin 6-digit code lifecycle, `410` self-service blocks, expiry/reuse/mismatch, 5-attempt lockout, rate limits, Owner/Admin RBAC, offline no-Resend reset, zero code/password logging, preserved email verification, `testDbGuard` |
| `node --test tests/integration/password-recovery.pg.test.js` | Real PostgreSQL (`wube_status_tmp` ONLY) | **5/5 Passed** | SHA-256 storage & 20m TTL, `FOR UPDATE` single-use race, `token_version` JWT invalidation, 5-attempt lockout, immutable `audit_log` without plaintext codes, `410` forgot-password, Owner CLI, full HTTP login after reset |
| `node --test src/utils/*.test.mjs` | Frontend unit suites | **23/23 Passed** | Includes Login, Register, Forgot, Reset, VerifyEmail, and Admin Users page contract tests |
| `backend` `npm run lint` + `node --check` | Backend ESLint & Node syntax | **0 Errors** | Verified `server.js`, `routes/auth.routes.js`, `controllers/auth.controller.js`, `services/auth.service.js`, `services/email.service.js` |
| `frontend` `npm run lint` | Frontend ESLint | **0 Errors** | Clean lint across updated auth and admin pages |
| `frontend` `npx vite build --logLevel info` | Production bundle | **Succeeded** | Built in `21.86s`, `UsersPage`, `Login`, `ForgotPasswordPage`, `ResetPasswordPage` bundled cleanly |
| Live Browser E2E Verification (`browser` subagent) | `http://localhost:5174` + restarted `5670` backend (`1280x800` & `390x844`) | **Passed** | `0` console/page errors; verified `/login`, `/forgot-password`, `/reset-password`, `?token=legacy-expired-demo`, invalid-code `POST /api/auth/reset-password/verify` handling, and mobile layout |

---

## 7. Protected Database Safety Check

- Read-only verification on `wube_db` confirmed:
  - `current_database() = 'wube_db'`, `current_user = 'wube_user'`
  - Migration registry unchanged (`19` applied migrations, latest `027_expiry_notifications.sql`)
  - No schema changes, no migrations executed, no production records altered.
- No `.env` credentials were modified or printed, no new packages were installed, and no plaintext reset codes or passwords were logged.

---

## 8. Final Verdict

**COMPLETE** — Self-service password reset email delivery through Resend is safely discontinued, Registration Email Verification remains intact, and the Admin-Managed 6-Digit Password Reset system (including Admin email search, top-pinned priority users, User Details view, one-time code display, rate limiting, and session revocation) is implemented, built, tested against PostgreSQL (`wube_status_tmp`), and verified live in the browser.
