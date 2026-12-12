# WUBE BEVERAGE — EMAIL CONFIGURATION GUIDE

This guide lists the exact environment variables and verification steps required to activate live password-reset email delivery for Wube Beverage without placing credentials in source code.

---

## 1. OPTION A — RESEND HTTPS API (RECOMMENDED, ZERO EXTRA PACKAGES)

Resend uses Node.js's built-in `fetch` API inside [email.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/email.service.js), requiring no additional `npm install`.

Add these keys to `backend/.env`:

```env
APP_BASE_URL=http://localhost:5174
EMAIL_PROVIDER=resend
PASSWORD_RESET_TTL_MINUTES=20
EMAIL_TIMEOUT_MS=10000
RESEND_API_KEY=<your-resend-api-key>
SMTP_FROM=<verified-sender-address@yourdomain.com>
```

*(Note: Ensure the domain/sender in `SMTP_FROM` is verified in Resend, or use Resend's sandbox sender during authorized testing.)*

---

## 2. OPTION B — SMTP (GMAIL APP PASSWORD, MAILTRAP, BREVO, OR CORPORATE RELAY)

1. Install `nodemailer` in `backend/`:
   ```powershell
   Set-Location backend
   npm install nodemailer
   ```
2. Add these keys to `backend/.env`:
   ```env
   APP_BASE_URL=http://localhost:5174
   EMAIL_PROVIDER=smtp
   PASSWORD_RESET_TTL_MINUTES=20
   EMAIL_TIMEOUT_MS=10000
   SMTP_HOST=<smtp.yourprovider.com>
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=<your-smtp-username>
   SMTP_PASS=<your-smtp-password-or-app-password>
   SMTP_FROM=no-reply@wubebeverage.com
   ```
   *(Set `SMTP_SECURE=true` only when using implicit TLS port `465`.)*

---

## 3. ENVIRONMENT VARIABLE REFERENCE

| Variable | Required | Default / Notes |
|---|---|---|
| `APP_BASE_URL` | Yes (Staging/Prod) | Frontend base URL used for `/reset-password?token=...` links (falls back to first `FRONTEND_ORIGIN` entry or `http://localhost:5174` locally). Never derived from HTTP `Host` headers. |
| `EMAIL_PROVIDER` | Yes | `resend` or `smtp`. |
| `RESEND_API_KEY` | When `EMAIL_PROVIDER=resend` | Stored in `backend/.env` / deployment secret store only. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | When `EMAIL_PROVIDER=smtp` | Standard SMTP transport credentials; `nodemailer` package must be installed. |
| `SMTP_FROM` | Recommended | Sender address displayed on password-reset emails (fallback `no-reply@wubebeverage.com`). |
| `PASSWORD_RESET_TTL_MINUTES` | Optional | Clamped between `15` and `30` minutes (`20` by default). |
| `EMAIL_TIMEOUT_MS` | Optional | Network/SMTP timeout bounded `3000–30000` ms (`10000` by default). |

---

## 4. ADMIN DIAGNOSTICS & SAFE REAL-EMAIL TEST PROCEDURE

1. Ensure migration [042_account_recovery_and_security.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations/042_account_recovery_and_security.sql) is applied to your target staging/test database (after disposable `wube_status_tmp` testing — never run unapproved migrations on `wube_db`), and mark the test account `email_verified = true`.
2. Restart the backend server (`PORT=5670`) so `dotenv` loads the new `backend/.env` settings.
3. As an authenticated Administrator, check readiness without exposing secrets via:
   - `GET /api/auth/email-status` -> verify `configured: true`, `provider: "resend"` (or `"smtp"`), and `app_base_url_set: true`.
4. Open `/forgot-password`, enter the verified test account's email, submit **Send Reset Link**, confirm email arrival in the inbox, click `/reset-password?token=...`, set a new password, and verify login succeeds with the new password and fails with the old password.
5. **Security Reminder:** Never commit `backend/.env` or paste real `RESEND_API_KEY` / `SMTP_PASS` values into code, docs, or Git.
