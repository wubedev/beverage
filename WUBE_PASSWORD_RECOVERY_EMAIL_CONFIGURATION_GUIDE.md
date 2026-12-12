# Wube Beverage ERP — Email Configuration Guide

**Current Status in `backend/.env`:** No email provider credentials are configured (`EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM`, `MAIL_FROM`, and `APP_BASE_URL` are all `UNSET`; only `FRONTEND_ORIGIN` is set).  
Self-service verification, resend verification, forgot-password, and admin-initiated recovery emails fail closed (`503`) until configured.

---

## Option A — Resend HTTPS API (Recommended)

`backend/services/email.service.js` natively calls `https://api.resend.com/emails` using Node's built-in `fetch` and `AbortSignal.timeout`.

Add to `backend/.env`:
```env
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_your_real_api_key
SMTP_FROM=Wube Beverage <no-reply@yourdomain.com>
APP_BASE_URL=http://localhost:5174
PASSWORD_RESET_TTL_MINUTES=20
EMAIL_VERIFICATION_TTL_MINUTES=1440
EMAIL_TIMEOUT_MS=10000
```

In production, set `APP_BASE_URL` to your exact HTTPS frontend origin (e.g. `https://erp.wubebeverage.com`). Non-HTTPS URLs on non-loopback hosts are rejected when `NODE_ENV=production`.

---

## Option B — SMTP Server (TLS / STARTTLS)

Add to `backend/.env`:
```env
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.yourprovider.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_smtp_username
SMTP_PASS=your_smtp_password
SMTP_FROM=no-reply@yourdomain.com
APP_BASE_URL=http://localhost:5174
```

**Important SMTP Notes:**
- Use `SMTP_PORT=465` and `SMTP_SECURE=true` for implicit TLS, or `SMTP_PORT=587` and `SMTP_SECURE=false` for STARTTLS.
- `nodemailer` is not installed in `backend/package.json`, so `email.service.js` uses `sendViaNativeSmtp()`, which supports standard `AUTH LOGIN`. If your SMTP relay requires `AUTH PLAIN` or OAuth2, either use **Resend (Option A)** or request approval to install `nodemailer`.
- Never commit `backend/.env` or print credentials in logs or reports.

---

## Verifying Configuration Safely

1. Start the backend locally (`Set-Location backend; npm run dev`).
2. Sign in as Admin and call `GET /api/auth/email-status` (never exposes secrets):
   - Confirm `configured: true`, `provider` matches `'resend'` or `'smtp'`, `app_base_url_set: true`, and `from_address_set: true`.
3. Follow [WUBE_PASSWORD_RECOVERY_MANUAL_TESTING_GUIDE.md](file:///c:/Users/HP/Downloads/wube/WUBE_PASSWORD_RECOVERY_MANUAL_TESTING_GUIDE.md) using dedicated test accounts only.
