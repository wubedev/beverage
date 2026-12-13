# BeveraFlow (Wube Beverage) — Vercel + Render + Supabase Deployment Guide

**Approved Target Architecture:**
- **Frontend:** Vercel (`Root Directory: frontend`, Vite + React SPA)
- **Backend:** Render Web Service (`Root Directory: backend`, Node.js + Express API)
- **Database:** Supabase Managed PostgreSQL (`postgres` via Supavisor Session Pooler, port `5432`)
- **Source Repository:** `https://github.com/wubedev/beverage.git` (branch `main`)

> **Critical Safety Rule:** Never connect Render, Vercel, or CI to your local `wube_db` or `wube_db_test` databases. Treat Supabase as an isolated cloud PostgreSQL instance, and never import real historical records from `wube_db` without explicit owner approval (`GO PRODUCTION = YES`).

---

## 1. Vercel Setup Instructions (Frontend)

1. Log in to **Vercel Dashboard** → **Add New…** → **Project**.
2. Import the GitHub repository `wubedev/beverage` (`main`).
3. Configure **Build & Output Settings**:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm ci`
4. Verify [frontend/vercel.json](file:///c:/Users/HP/Downloads/wube/frontend/vercel.json) is committed so all React Router `BrowserRouter` deep routes (`/products`, `/cart`, `/checkout`, `/orders`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/change-password`, `/admin/*`, `/driver/dashboard`) rewrite cleanly to `/index.html`:
   ```json
   {
     "rewrites": [
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```
5. Add **Environment Variable** in Vercel Project Settings (Production & Preview as needed):
   - `VITE_API_URL` = `https://<your-render-api-service>.onrender.com/api`
   - *Never place `DATABASE_URL`, `JWT_SECRET`, or API keys in `VITE_*` variables — Vite embeds all `VITE_*` variables into public browser JavaScript.*
6. Deploy and record your exact live Vercel HTTPS origin (for example `https://beveraflow.vercel.app`) to configure `FRONTEND_ORIGIN` and `APP_BASE_URL` on Render.

---

## 2. Render Setup Instructions (Backend API)

1. Log in to **Render Dashboard** → **New +** → **Blueprint** (or **Web Service**), connect `wubedev/beverage` (`main`), and point to [render.yaml](file:///c:/Users/HP/Downloads/wube/render.yaml).
2. Confirm the `beveraflow-api` Web Service settings:
   - **Runtime:** `Node`
   - **Root Directory:** `backend`
   - **Build Command:** `npm ci --omit=dev`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
   - **Auto-Deploy:** `No` initially (`autoDeploy: false` in `render.yaml`). Enable **Auto-Deploy: After CI Checks Pass** only after all environment variables and Supabase initialization are verified.
3. Choose the **same cloud region** as your Supabase project (e.g., Frankfurt `eu-central-1` or Virginia `us-east-1`) to keep multi-query database latency low.
4. Confirm [backend/server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js) binds `0.0.0.0:$PORT`, sets `app.set('trust proxy', 1)`, exposes `/health`, and shuts down cleanly (`pool.end()`) on `SIGTERM`.

---

## 3. Supabase Project Setup & API Security Lockdown

1. Log in to **Supabase Dashboard** → **New Project**.
2. Select an organization, strong database password (stored safely outside Git), and a region matching Render.
3. **CRITICAL SECURITY LOCKDOWN (Before Loading Tables or Data):**
   - BeveraFlow enforces authentication and role-based access control (RBAC) in Express ([auth.middleware.js](file:///c:/Users/HP/Downloads/wube/backend/middleware/auth.middleware.js)), **not** Supabase Row-Level Security (`RLS`). None of the 37 migrations enable RLS.
   - Because Express connects directly to PostgreSQL over `pg.Pool`, **disable public Supabase Data API access**:
     1. Go to **Supabase Dashboard → Project Settings → Data API** and turn **OFF** Data API / remove `public` from Exposed Schemas.
     2. In **Supabase SQL Editor**, revoke `anon` and `authenticated` privileges on `public` so external REST/GraphQL tokens cannot read or mutate application tables:
        ```sql
        REVOKE ALL ON SCHEMA public FROM anon, authenticated;
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
        REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
        REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
        ```
   - **Consequences of disabling Data API:** `supabase-js` client-side queries are disabled (intended — our React frontend exclusively calls our Render Express API), while Render Express API connections via `postgres.<project-ref>` remain completely unaffected. Do **not** replace Express RBAC with ad-hoc RLS policies without a dedicated security design review.

---

## 4. Obtaining the Supabase Supavisor Session Pooler String (Port 5432)

1. In **Supabase Dashboard**, click **Connect** (top bar) → **Connection String** → **Method: Session pooler** (NOT *Direct connection* and NOT *Transaction pooler*).
2. Why **Session Pooler (`:5432`)**:
   - **Not Direct (`db.<ref>.supabase.co:5432`):** Supabase Direct endpoints are IPv6-only unless the paid IPv4 add-on is enabled, whereas Render Web Services use IPv4 outbound networking by default.
   - **Not Transaction Pooler (`:6543`):** Our persistent Express `pg.Pool` backend assumes full PostgreSQL session behavior (including [catalogue.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/catalogue.service.js#L294) setting `app.current_user_id` and migration session GUCs `app.allow_migration` / `app.allow_supabase_migration`).
3. Copy the URI template:
   ```text
   postgresql://postgres.<project-ref>:<your-db-password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```
4. URL-encode any special characters in the password before placing it in Render's `DATABASE_URL` secret.
5. Note on pool sizing: [backend/conf/db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js#L17-L29) defaults `DB_POOL_MAX` to `10` (safe for Supabase Free / Nano compute's ~15 Session Pooler client limit) and sets `DATABASE_SSL=true` TLS (`connectionTimeoutMillis: 10000`).

---

## 5. Exact Environment Variable Configuration (Names Only)

### Vercel (`frontend`)
| Variable | Required | Value Pattern / Guidance |
|---|---|---|
| `VITE_API_URL` | **Yes** | `https://<your-render-api-service>.onrender.com/api` |

### Render (`beveraflow-api`)
| Variable | Required | Value Pattern / Guidance |
|---|---|---|
| `NODE_ENV` | **Yes** | `production` |
| `PORT` | **Yes** | `5670` *(or Render-managed port)* |
| `DATABASE_URL` | **Yes** | Supabase **Session Pooler** URI (`:5432/postgres`) |
| `DATABASE_SSL` | **Yes** | `true` |
| `DB_POOL_MAX` | **Recommended** | `10` *(Free/Nano Supabase)*; `15`–`20` *(Pro)* |
| `JWT_SECRET` | **Yes** | Auto-generated 64+ hex secret distinct from local dev |
| `FRONTEND_ORIGIN` | **Yes** | Exact Vercel HTTPS URL (e.g. `https://beveraflow.vercel.app`) |
| `APP_BASE_URL` | **Yes** | Same exact Vercel HTTPS URL |
| `BACKEND_URL` | **Yes** | Exact Render HTTPS URL (e.g. `https://beveraflow-api.onrender.com`) |
| `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY` | **Yes** | `false` *(safe default until domain-verified Resend is active)* |
| `CHAPA_MODE` | **Yes** | `test` *(never enable `live` without explicit owner approval)* |
| `CHAPA_BASE_URL` | **Yes** | `https://api.chapa.global` |
| `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET` | Optional | Leave empty unless Chapa is enabled |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | Optional | Set `EMAIL_PROVIDER=resend` + verified domain if outbound mail is enabled |
| `GEMINI_API_KEY` | Optional | Leave empty unless read-only AI Assistant is enabled |

Full template reference: [backend/.env.example](file:///c:/Users/HP/Downloads/wube/backend/.env.example) and [frontend/.env.example](file:///c:/Users/HP/Downloads/wube/frontend/.env.example).

---

## 6. Database Initialization Instructions (Clean Cloud Schema)

Execute only **after** Supabase Data API lockdown (Section 3) and **after** owner approval to provision cloud infrastructure:

1. Verify `docs/migrations_final_manifest.json` SHA-256 integrity locally before applying (`backend/scripts/migrate.js` verifies all 37 checksums automatically).
2. On a brand-new empty Supabase `postgres` database, migrations `001`–`031` must be followed by baseline categories (`Water`, `Soft Drinks`, `Juice`) before `032` runs (the same deterministic sequence proven in [.github/workflows/ci.yml](file:///c:/Users/HP/Downloads/wube/.github/workflows/ci.yml#L89-L135)).
3. Run via `psql` against the **Supabase Session Pooler (`:5432`)** with `sslmode=require` and explicit opt-in flags:
   - Apply `001_users_and_audit.sql` through `031_customer_address_coords.sql` sequentially (`-v ON_ERROR_STOP=1`, `-c app.allow_migration=true -c app.allow_supabase_migration=true`).
   - Insert baseline categories (`('Water', 'Dozen')`, `('Soft Drinks', 'Crate')`, `('Juice', 'Dozen')`) and `Walk-in Customer` (`0900000000`) if not already present, plus any non-production baseline seed if staging.
   - Apply `032_extensible_catalogue_management.sql` through `045_order_lifecycle_returns_and_reservation_hardening.sql` with `app.allow_migration=true` and `app.allow_supabase_migration=true` (or run `ALLOW_MIGRATION=true ALLOW_SUPABASE_MIGRATION=true DATABASE_SSL=true node scripts/migrate.js` from `backend/` once `001..031` + categories are in place, or for subsequent migrations `033+`).
4. Create the initial cloud admin using `backend/scripts/create-admin.js` (never leave default demo credentials unchanged) and **rotate the password immediately via `/change-password`**.
5. Verify post-migration state on Supabase (`psql` read-only checks):
   - `_migrations` has all `37` entries ending at `045_order_lifecycle_returns_and_reservation_hardening.sql`.
   - `delivery_rates` contains `30` active Qebele rows (`Qebele 01`..`Qebele 10`).
   - `company_drivers` contains `2` rows (`Seid`, `Biniyam`).

---

## 7. Migration Order & Safety Requirements

- **Canonical Source Only:** Always use [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) (`001` through `045`, `37` files). Never run older non-canonical drafts.
- **SHA-256 Checksum Guard:** [backend/scripts/migrate.js](file:///c:/Users/HP/Downloads/wube/backend/scripts/migrate.js) compares all `37` `.sql` files against [docs/migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json) and aborts on any mismatch or missing entry.
- **Explicit Session Opt-Ins Preserved:**
  - Guarded migrations (`033`, `035`, `036`, `038`–`045`) continue blocking `template0`, `template1`, `beverage_db`, `beverage_test`, and `wube_db_test`.
  - `postgres` (Supabase's database name) remains **blocked by default** on local PostgreSQL and unlocks **only** when `app.allow_supabase_migration = 'true'` is explicitly set alongside `app.allow_migration = 'true'`.
  - `wube_db` remains blocked unless `app.allow_prod_migration = 'true'` is also set.
- **Role Compatibility:** [005_quick_transactions.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/005_quick_transactions.sql#L55-L62) and [012_db_functions.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/012_db_functions.sql#L482-L489) wrap `GRANT ... TO wube_user` in `EXCEPTION WHEN undefined_object THEN NULL`, matching [008_products.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/008_products.sql#L93-L98).

---

## 8. CORS Configuration

[backend/server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L42-L59) enforces strict origin matching in production (`NODE_ENV=production`):
- Set `FRONTEND_ORIGIN` on Render to the **exact** Vercel HTTPS origin without a trailing slash:
  - Single origin: `https://beveraflow.vercel.app`
  - Custom domain + `.vercel.app` alias: `https://beveraflow.com,https://beveraflow.vercel.app`
- Do **not** set `*` (incompatible with `credentials: true` and unsafe).
- Keep `APP_BASE_URL` set to the primary canonical Vercel HTTPS URL so password recovery / verification URLs generated by [email.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/email.service.js#L59-L96) cannot fall back to localhost or unencrypted HTTP.
- Notice: Automatically generated Vercel preview URLs (`https://<branch>-<hash>.vercel.app`) are blocked in production unless explicitly added to `FRONTEND_ORIGIN`.

---

## 9. First Deployment Verification Checklist

1. **Render Health:** `GET https://<render-api>/health` returns HTTP `200` `{"success":true,"data":{"status":"ok"}}` with no `X-Powered-By` header.
2. **Vercel SPA Deep Links:** Open `https://<vercel-app>/`, `/products`, `/login`, and `/admin/sales`, then hard-refresh (`Ctrl+Shift+R`) each URL — all must return HTTP `200` (no Vercel `404`).
3. **API Connectivity & CORS:** `/products` loads catalogue categories and active products from Render; browser console shows zero CORS errors; a test request with `Origin: https://evil.example` is rejected by Render.
4. **Auth Enforcement:** `GET https://<render-api>/api/reports/overview` without `Authorization` header returns HTTP `401`.
5. **Supabase Data API Locked:** `GET https://<ref>.supabase.co/rest/v1/users` with the Supabase `anon` key fails / returns no exposed schema or `401/403` permission denied.
6. **Admin Flow & Core Features:** Sign in as cloud admin, rotate password at `/change-password`, test English/Amharic switch, Light/Dark mode persistence, and confirm `/admin/delivery-rates` lists `30` active Qebele zones.

---

## 10. Rollback & Backup Procedure

- **Vercel Rollback:** In Vercel Dashboard → **Deployments**, click **Instant Rollback** on the previous healthy production deployment (takes seconds).
- **Render Rollback:** In Render Dashboard → `beveraflow-api` → **Events / Deploys**, click **Rollback to this deploy** (with `Auto-Deploy: After CI Checks Pass` preventing broken `main` commits from deploying automatically).
- **Supabase Database Backups & Restore:**
  - **Paid Pro (`$25/mo`):** Automated daily physical backups + Point-in-Time Recovery (PITR add-on optional).
  - **Off-Platform `pg_dump` Verification:** Schedule regular logical backups using `pg_dump -Fc` over the Session Pooler (`:5432`) and periodically test restoration into an isolated disposable PostgreSQL instance (verified with `pg_restore --list` and table row counts).
  - **Before Any Schema Change on Live Cloud DB:** Take a fresh pre-migration backup (`pg_dump -Fc`) and verify it before running `scripts/migrate.js`.

---

## 11. Free-Tier Limitations & Paid-Tier Considerations

| Component | Free / Hobby Tier | Critical Limitation for Live Business Use | Recommended Production Tier |
|---|---|---|---|
| **Vercel** | Hobby (`$0/mo`) | **Commercial-use restriction** in Vercel ToS; confirm licensing before commercial retail operation. | Pro (`$20/user/mo`) if required for commercial use / team |
| **Render** | Free (`$0/mo`) | Spins down after **15 min inactivity** (30–60s cold starts) and pauses the in-process `reservationCleanup` job; `750` hrs/mo cap. | **Starter (`$7/mo`)** — always-on Node process & active background timer |
| **Supabase** | Free (`$0/mo`) | **Pauses after 7 days of inactivity**, `500 MB` DB, `5 GB` egress, ~`15` max Session Pooler clients, **no automated daily backups**. | **Pro (`$25/mo`)** — zero auto-pause, `8 GB` DB, automated daily backups, higher connection limit |

- **Staging Verification:** `$0/mo` is acceptable for initial staging/testing checks.
- **Reliable Commercial Production:** Expect **`$32–$52/mo`** (Render Starter `$7` + Supabase Pro `$25` + Vercel Pro `$20` if commercial licensing applies).
