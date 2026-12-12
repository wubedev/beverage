# BeveraFlow (Wube Beverage) — Owner Go-Live Steps (Placeholders Only)

> **GATE NOTICE:** Do **NOT** start the application against production (`wube_db`) until:
> 1. You explicitly authorize the database migration (`GO PRODUCTION = YES`) and Phases 7–9 complete cleanly.
> 2. Pending business/operational items in [DECISIONS_PENDING.md](file:///c:/Users/HP/Downloads/wube/docs/DECISIONS_PENDING.md) are reviewed.

---

## 1. Required Backend Production Environment Variables (`backend/.env` or Host Secrets)

Set these variables in the production host environment (never commit secrets or `.env` files):

| Variable | Required Value / Format | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | Selects `DATABASE_URL` (disables dev localhost CORS wildcard & dev localhost external image allowance). |
| `PORT` | `5670` | Express API port (`server.js` falls back to `5000` if unset; match reverse-proxy upstream). |
| `DATABASE_URL` | `postgresql://<PROD_DB_USER>:<STRONG_DB_PASSWORD>@<DB_HOST>:5432/wube_db` | Original production database connection. Omit or isolate `DATABASE_URL_TEST` in production. |
| `JWT_SECRET` | `<64+_HEX_RANDOM_SECRET>` | Generate via `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Distinct from dev. |
| `FRONTEND_ORIGIN` | `https://<YOUR_APP_DOMAIN>` | Comma-separated allowed browser origin(s) enforced by Express `cors()`. Must include `https://`. |
| `APP_BASE_URL` | `https://<YOUR_APP_DOMAIN>` | Canonical frontend URL used in verification links and Chapa return URLs. |
| `BACKEND_URL` | `https://<YOUR_API_DOMAIN>` | Public HTTPS base URL for Chapa callback/webhook routing. |
| `CHAPA_MODE` | `test` *(or `live` only upon explicit billing approval)* | Controls sandbox vs live Chapa settlement behavior. |
| `CHAPA_BASE_URL` | `https://api.chapa.global` | Chapa v2 API endpoint. |
| `CHAPA_SECRET_KEY` | `CHASECK_TEST-<YOUR_KEY>` *(or `CHASECK-<LIVE_KEY>`)* | Chapa merchant secret key matching `CHAPA_MODE`. |
| `CHAPA_WEBHOOK_SECRET` | `<YOUR_CHAPA_WEBHOOK_HMAC_SECRET>` | Verifies Chapa HMAC-SHA256 webhooks (`req.rawBody`). |
| `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY` | `false` *(recommended default)* | Keeps self-service public email reset off (`410`); admins issue 6-digit recovery codes in `/admin/users`. |
| `EMAIL_PROVIDER` | `resend` *(or SMTP config)* | Used for registration email verification if enabled. |
| `RESEND_API_KEY` | `<YOUR_RESEND_API_KEY>` | Required if sending verification emails via Resend. |
| `EMAIL_FROM` | `BeveraFlow <no-reply@<YOUR_VERIFIED_DOMAIN>>` | Domain-verified sender address (avoid `onboarding@resend.dev` for live customers). |
| `GEMINI_API_KEY` | `<OPTIONAL_GEMINI_KEY>` | Required only if AI Assistant (`/admin/assistant`) is enabled. |

---

## 2. Required Frontend Production Build Variable (`frontend/.env.production` or CI Build Env)

- Set `VITE_API_URL` at build time:
  - **Same-origin reverse proxy (recommended):** `VITE_API_URL=/api` (with Nginx/Caddy routing `/api/*` -> `http://127.0.0.1:5670` and serving `frontend/dist/`).
  - **Separate API subdomain:** `VITE_API_URL=https://<YOUR_API_DOMAIN>/api` (must match `FRONTEND_ORIGIN` on backend).

---

## 3. Build, HTTPS Proxy & Service Startup Commands

1. **Build Frontend Static Bundle (`frontend/dist/`):**
   ```powershell
   npm --prefix frontend run build
   ```
   > **Deployment Note:** The Express backend does **NOT** serve `frontend/dist/`. Host `frontend/dist/` via Nginx, Caddy, Apache, or a static CDN with `try_files $uri /index.html;` for React Router client-side routes, and proxy `/api` + `/health` to `http://127.0.0.1:5670`.

2. **HTTPS Requirements:**
   - Terminate TLS 1.2/1.3 at the reverse proxy (`https://...`) and forward `X-Forwarded-For` and `X-Forwarded-Proto` headers (`app.set('trust proxy', 1)` is active in `backend/server.js`).
   - Do not expose PostgreSQL port `5432` publicly; bind PostgreSQL to `127.0.0.1` or private VPC.

3. **Start Backend API:**
   ```powershell
   $env:NODE_ENV = "production"
   npm --prefix backend start
   ```

4. **Verify Health Check Endpoint:**
   - Query **`GET https://<YOUR_API_DOMAIN>/health`** (or `http://127.0.0.1:5670/health` locally on host). Expected HTTP `200`: `{"success":true,"data":{"status":"ok"}}`. *(Note: `/api/health` is not mounted and returns `404`.)*

---

## 4. First Login, Delivery Rates & Ongoing Backups

1. **First Login & Admin Password Update:**
   - Production `wube_db` retains `admin@wube.com` (`username: admin`, `user_id = 1`). Sign in with existing admin credentials, then **immediately rotate the password** via `/change-password` (which updates `token_version` and revokes older tokens). Provision separate `manager`, `staff`, and `driver` (`Seid` / `Biniyam`) user logins from `/admin/users`.
2. **Delivery Fee Configuration:**
   - Migrations `035` and `044` seed `30` active Qebele rates (`Qebele 01`–`Qebele 10`, origin `Qebele 02` = `0.00 ETB`, `10.00–80.00 ETB` per Crate/Dozen). Review or customize all fees in the Admin UI at **`/admin/delivery-rates`** before enabling online customer deliveries.
3. **Production Backup Procedure:**
   - Schedule daily off-box PostgreSQL custom-format backups and verify TOC integrity:
     ```powershell
     $ts = Get-Date -Format "yyyy-MM-dd_HHmmss"
     pg_dump -Fc -d wube_db -f "C:\Users\HP\wube_external_backups\wube_db_daily_$ts.dump"
     pg_restore --list "C:\Users\HP\wube_external_backups\wube_db_daily_$ts.dump" | Out-Null
     ```
   - Before any future schema change, take a pre-cutover dump (`pg_dump -Fc`) and restore-test it on a disposable database (`wube_restore_final`) before touching `wube_db`.
