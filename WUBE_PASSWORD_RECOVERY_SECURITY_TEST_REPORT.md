# Wube Beverage ERP — Password Recovery Security Test Report

**Important Distinction:** All automated backend tests reported below ran against an **isolated in-memory mock store & mocked email transport** (`NODE_ENV=test`), NOT against real PostgreSQL (`127.0.0.1:5432` returned `ETIMEDOUT`) and NOT against a live SMTP/Resend server.

---

## 1. Executed Test Results (Strictly Observed After Final Edit)

| Suite / Command | Scope & Mode | Result | Notes |
|---|---|---|---|
| `Set-Location backend; node --test tests/password-reset.security.test.js tests/order-lifecycle-stock-returns.test.js tests/all-user-ordering.security.test.js tests/delivery-rates-checkout.test.js` | **Isolated Mocks** (Backend HTTP + Service + CLI) | **31/31 PASS** (`4 suites`, `0 fail`, `0 skipped`) | Includes Tests `1–14` of `password-reset.security.test.js` |
| `Set-Location backend; npm run lint` | **Static Analysis** (ESLint) | **PASS** (exit `0`) | `0 errors`, `88` pre-existing warnings in unrelated files |
| `Set-Location frontend; node --test src/utils/*.test.mjs` | **Unit / Component Contract** | **23/23 PASS** (`2 suites`, `0 fail`) | Includes auth, email verification route, and Admin UI recovery checks |
| `Set-Location frontend; npm run lint` | **Static Analysis** (ESLint) | **PASS** (exit `0`) | `0 errors`, `263` pre-existing warnings |
| `Set-Location frontend; npm run build` | **Production Bundle** (Vite) | **PASS** (exit `0`) | `713` modules transformed (`VerifyEmailPage` bundle generated cleanly) |
| Real PostgreSQL integration suites (`tests/phase2-login-role-security.test.js`, `db/tests/*.sql`) | **Live PostgreSQL** | **BLOCKED / NOT EXECUTED** | `PG_ERR ETIMEDOUT` at `127.0.0.1:5432`; migrations `041`/`042` not applied |
| Live Resend / SMTP outbound dispatch | **External Mail Provider** | **BLOCKED / NOT EXECUTED** | Email `.env` credentials unset; real email sending prohibited without approval |

---

## 2. Detailed Security Coverage in `backend/tests/password-reset.security.test.js` (Mocked)

### A. Email Verification (Tests 10 & 11)
- Public retailer registration dispatches an `email_verification` link while preserving `email_verified = false` and persisting only the SHA-256 token hash.
- Unverified accounts are rejected from self-service password reset and from admin-initiated privileged recovery (`422 EMAIL_NOT_VERIFIED`).
- Valid verification token activates `email_verified = true` and logs `EMAIL_VERIFIED`.
- Invalid, expired, and reused verification tokens return `400 INVALID_OR_EXPIRED_TOKEN`.
- Changing a user's email address (via `PUT /api/auth/users/:id` or `POST /api/auth/users/:id/reset-email`) sets `email_verified = false`, revokes pending tokens, rejects old verification tokens even if unexpired, and requires verification of the new address.
- `POST /api/auth/resend-verification` returns a neutral `200` response for unknown/verified/eligible accounts and enforces HTTP `429` after 5 requests.

### B. Password Recovery (Tests 1, 2, 3, 5, 7, 9, 12)
- Both `customer` and `retailer` accounts complete self-service password reset end-to-end when active and email-verified.
- Unknown emails, malformed emails, and SQL injection payloads return identical generic `200` confirmation with zero DB tokens created.
- Expired links, already-used links, prior links superseded by a newer request, and mismatched password confirmations are rejected.
- `MAX_CODE_VERIFY_ATTEMPTS = 5` failed 6-digit code attempts lock active codes and return `429 RATE_LIMITED`.
- Password resets re-hash via `bcrypt` (cost 12) and increment `users.token_version`, causing pre-existing JWTs to fail with `401` on `/api/auth/me`.
- Concurrent submissions (`Promise.allSettled`) of the same valid token result in **1 success** and **1 rejection (`INVALID_OR_EXPIRED_TOKEN`)**.

### C. Privileged Recovery & Primary Owner CLI (Tests 4, 12, 13)
- `admin`, `manager`, `staff`, and `driver` accounts are blocked from public `/forgot-password` (`PASSWORD_RESET_BLOCKED`).
- `staff`, `driver`, `manager`, and `retailer` receive `403 FORBIDDEN` on `POST /api/auth/users/:id/initiate-recovery`.
- Admin recovers `manager`, `staff`, and `driver` via `/initiate-recovery` with `PRIVILEGED_RECOVERY_INITIATED` audit logging.
- Peer Admin attempting recovery of Protected Owner (`user_id = 1`) receives `403 FORBIDDEN` + `PRIVILEGED_RECOVERY_DENIED`.
- `runOwnerRecovery` CLI (`backend/scripts/initiate-owner-recovery.js`): succeeds for active verified Protected Owner without logging tokens, and **rejects** wrong email (never falls back to `user_id = 1`), non-owner target, missing Owner, multiple Owner matches, and unverified Owner email.

### D. Confidentiality, URL Safety & Auditability (Tests 6, 8, 14)
- `resolveAppBaseUrl()` rejects non-HTTPS URLs when `NODE_ENV=production` for non-loopback domains and ignores `Host`/`Origin` headers.
- Failed mail delivery returns fail-closed `503` and marks unsent `token_id` rows used immediately.
- Console spy + `audit_log` + DB `tokens` inspection confirm plaintext passwords, raw tokens, and 6-digit codes never appear in logs or storage.
