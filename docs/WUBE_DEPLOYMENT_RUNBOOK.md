# BeveraFlow (Wube Beverage) — Production Hosting & Deployment Runbook

**Pre-Condition:** Execute live production migration & deployment **ONLY** after owner issues **`GO PRODUCTION = YES`**, finishes `docs/WUBE_PRODUCTION_MIGRATION_PLAN.md` on `wube_db`, rotates `.vscode/mcp.json:7` Stitch credentials, and supplies host production secrets.

---

## 1. Domain, DNS & HTTPS / TLS Architecture

1. **Domain & DNS:**
   - Recommended single-origin setup: point `A` / `AAAA` (or `CNAME`) record for `app.<your-domain>` to the production host / load balancer public IP with TLS 1.2/1.3.
   - If hosting API on a separate subdomain (`api.<your-domain>`), point DNS to the backend proxy, set `VITE_API_URL=https://api.<your-domain>/api` before `vite build`, and set `FRONTEND_ORIGIN=https://app.<your-domain>` in backend secrets.
2. **HTTPS / TLS & Reverse Proxy (`Nginx` / `Caddy`):**
   - `backend/server.js` is API-only (`/api/*` + `GET /health`; `/api/health` is not mounted and returns `404`) and does **not** serve `frontend/dist/`.
   - Terminate TLS 1.2/1.3 (`Let's Encrypt` / ACME / host PKI) at Nginx or Caddy, redirect HTTP (`80`) to HTTPS (`443`), enable HSTS, and forward `X-Forwarded-For` + `X-Forwarded-Proto` (`app.set('trust proxy', 1)` is active in `backend/server.js`).
   - Verified ready-to-use templates:
     - [docs/deploy/nginx.beveraflow.conf.example](file:///c:/Users/HP/Downloads/wube/docs/deploy/nginx.beveraflow.conf.example)
     - [docs/deploy/Caddyfile.beveraflow.example](file:///c:/Users/HP/Downloads/wube/docs/deploy/Caddyfile.beveraflow.example)

---

## 2. Production Environment Variables & Secret Generation (Names Only)

Authoritative zero-secret template: [backend/.env.production.example](file:///c:/Users/HP/Downloads/wube/backend/.env.production.example) (`TEMPLATE_SECRET_HITS=0` verified).
- **Required Core & Security:**
  - `NODE_ENV=production` *(selects `DATABASE_URL`, enforces exact `FRONTEND_ORIGIN` CORS, blocks private/loopback image URLs in `uploadSecurity.js`)*
  - `PORT=5670` *(matches reverse proxy upstream `127.0.0.1:5670`)*
  - `DATABASE_URL` *(production `wube_db` URI — omit `DATABASE_URL_TEST` on live host)*
  - `JWT_SECRET` *(generate fresh per-environment >=48-byte random hex: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)*
  - `FRONTEND_ORIGIN`, `APP_BASE_URL` (`https://<YOUR_APP_DOMAIN>`), `BACKEND_URL` (`https://<YOUR_API_DOMAIN>`)
  - `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY=false` *(recommended default; admin-managed 6-digit recovery codes)*
- **Optional (Disabled/Test Unless Explicitly Enabled by Owner):** `CHAPA_MODE=test`, `CHAPA_BASE_URL`, `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `EMAIL_PROVIDER`/`RESEND_API_KEY`/`EMAIL_FROM`/`SMTP_*`, `GEMINI_API_KEY`.
- **Frontend Build Var (`frontend/.env.production`):** `VITE_API_URL=/api` (same-origin TLS proxy) or `https://api.<your-domain>/api`.

---

## 3. PostgreSQL Connection & Access Restrictions

- Bind PostgreSQL strictly to private network/loopback (`listen_addresses = 'localhost'` in `postgresql.conf`; firewall port `5432` closed to public internet).
- Restrict `pg_hba.conf` to `scram-sha-256` authentication from `127.0.0.1/32` (and private app subnet if separated).
- `backend/conf/db.config.js` opens a `pg.Pool` (`max: 20`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`); ensure PostgreSQL `max_connections` comfortably exceeds `20 * <api_instances> + admin_slots`.
- Dedicated least-privilege role `wube_user` owns `wube_db` tables (optional post-cutover cleanup: revoke legacy `beverage_user` grants on `5` tables).

---

## 4. Backend Process Management, Build, Health Monitoring & Logs

1. **Build Static Frontend Bundle & Install Production Backend Deps:**
   ```powershell
   npm --prefix backend ci --omit=dev
   npm --prefix frontend ci
   npm --prefix frontend run build
   ```
2. **Process Supervision & Graceful Shutdown:**
   - Start with `$env:NODE_ENV = "production"; npm --prefix backend start` under **PM2**, **Windows NSSM**, or **systemd** configured with auto-restart and `kill_timeout >= 12000ms`.
   - `backend/server.js` handles **`SIGTERM` / `SIGINT`** cleanly: stops `reservationCleanupJob()`, closes HTTP listener (`server.close()`), drains & closes PG pool (`pool.end()`), with `10s` force-exit timer.
   - Optional external expiry alert schedule (daily): `node backend/scripts/expiry-alerts.js`.
3. **Health Monitoring & Structured Logs:**
   - Poll **`GET https://<YOUR_APP_DOMAIN>/health`** (or `http://127.0.0.1:5670/health` locally) every `30s`; expect HTTP `200` `{"success":true,"data":{"status":"ok"}}` with `X-Powered-By` absent and `Content-Security-Policy` present.
   - Capture structured JSON request logs (`stdout`: `id`, `method`, `path`, `status`, `duration`, `userId`) and startup/error logs (`stderr`) via logrotate / process manager without ever printing secrets, tokens, or `DATABASE_URL`.

---

## 5. Backup Scheduling, Recovery & Verified Staging Rehearsal Proof

1. **Daily Off-Box Backup Schedule (Task Scheduler / Cron):**
   ```powershell
   $ts = Get-Date -Format "yyyy-MM-dd_HHmmss"
   pg_dump -Fc -d wube_db -U wube_user -f "C:\Users\HP\wube_external_backups\wube_db_daily_$ts.dump"
   pg_restore --list "C:\Users\HP\wube_external_backups\wube_db_daily_$ts.dump" | Out-Null
   ```
   - Retain encrypted off-host daily backups (at least `14`–`30` days); periodically verify `pg_restore` into a disposable database (see `docs/WUBE_ROLLBACK_AND_RECOVERY_PLAN.md`).
2. **Staging Boot Rehearsal Proof (`wube_rehearsal`, Post-Upgrade `zod@4.6.7`, `bcrypt@6.0.0`, `react-router-dom@7.18.7`):**
   - `GET /health` HTTP `200`, `x-powered-by: null`, `has_csp: true`, `GET /api/products?activeOnly=true` HTTP `200` (`8` active SKUs, `Eden Water` excluded), `GET /api/catalogue/categories?activeOnly=true` HTTP `200` (`Water` Dozen, `Soft Drinks` Crate, `Juice` Dozen), `GET /api/reports/overview` unauthenticated HTTP `401`, foreign `Origin` CORS refused (`null`), allowed `Origin` (`https://app.beveraflow.example`) `200`, `SIGTERM` clean shutdown, port closed.
