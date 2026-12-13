# Wube Beverage (BeveraFlow) — Vercel + Render + Supabase Deployment Readiness Audit

**Audit Date:** 2026-12-12  
**Audit Type:** Read-Only Architecture, Migration & Configuration Audit  
**Target Architecture:**
- **Frontend:** Vercel (`frontend/`, React `18.3.1`, Vite `5.4.8`, React Router DOM `7.18.7`)
- **Backend:** Render Web Service (`backend/`, Node.js / Express `4.21.0`, `pg` `8.13.0`)
- **Database:** Supabase Managed PostgreSQL
- **GitHub Repository:** `https://github.com/wubedev/beverage.git` (branch `main`)

**Overall Verdict:** **BLOCKED** (5 specific configuration, migration, and security blockers require owner approval and remediation before deployment).

---

## 1. Current Deployment Readiness

### Verified Ready Components
- **Frontend (`frontend/`):**
  - Uses `VITE_API_URL` (`import.meta.env.VITE_API_URL || '/api'` in [tokenUtils.js](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/tokenUtils.js#L1)) with **zero hardcoded `localhost`, `127.0.0.1`, `5670`, or `5174` strings** anywhere in `frontend/src/`.
  - Uses `Authorization: Bearer <token>` stored in `localStorage` (`wube_token`), avoiding cross-origin cookie (`SameSite=None; Secure`) issues between Vercel and Render.
  - Code-splits routes cleanly via `React.lazy` and separates heavy chart chunks (`d3-vendor`, `charts`) in [vite.config.js](file:///c:/Users/HP/Downloads/wube/frontend/vite.config.js#L6-L20).
- **Backend (`backend/`):**
  - Binds to `0.0.0.0` on `process.env.PORT || 5000` ([server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L108-L125)).
  - Enables `app.set('trust proxy', 1)` ([server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L23)) for accurate rate-limiter client IP detection behind Render's reverse proxy.
  - Exposes `GET /health` returning `{ success: true, data: { status: 'ok' } }` ([server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L99-L101)) and handles `SIGTERM`/`SIGINT` graceful shutdown including `pool.end()` ([server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L128-L150)).
  - Uses **zero local disk file uploads** (`multer` / filesystem user media storage are not used; product images reside statically in `frontend/public/assets/`).
  - Supports TLS via `DATABASE_SSL === 'true'` ([db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js#L22)).

### Why Deployment Is Currently **BLOCKED**
1. Missing `frontend/vercel.json` SPA rewrite for React Router `BrowserRouter` deep links.
2. [render.yaml](file:///c:/Users/HP/Downloads/wube/render.yaml) still provisions Render PostgreSQL (`beveraflow-db`) and Render Static Site (`beveraflow-web`), and does not enable `DATABASE_SSL=true`.
3. `11` canonical migrations (`033`, `035`, `036`, `038`–`045`) explicitly fail on `current_database() = 'postgres'` (Supabase's database name).
4. `2` canonical migrations (`005`, `012`) execute unguarded `GRANT ... TO wube_user` statements that fail when role `wube_user` does not exist on Supabase.
5. `backend/conf/db.config.js` hardcodes `max: 20` pool connections (exceeding Supabase Free/Nano ~15-client Session Pooler cap), and Supabase's default public PostgREST Data API must be disabled because none of the 37 migrations define Row-Level Security (RLS).

---

## 2. Vercel Configuration Requirements

- **Project Settings in Vercel Dashboard:**
  - **Root Directory:** `frontend`
  - **Framework Preset:** `Vite`
  - **Build Command:** `npm run build`
  - **Output Directory:** `dist`
  - **Install Command:** `npm ci` (matching [frontend/package-lock.json](file:///c:/Users/HP/Downloads/wube/frontend/package-lock.json))
- **Required File (Missing):** Create `frontend/vercel.json` with an SPA catch-all rewrite:
  ```json
  {
    "rewrites": [
      { "source": "/(.*)", "destination": "/index.html" }
    ]
  }
  ```
  [App.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/App.jsx#L75-L120) uses `BrowserRouter` for `/products`, `/cart`, `/checkout`, `/orders`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/change-password`, `/admin/*`, and `/driver/dashboard`. Without this rewrite, refreshing or directly visiting any non-`/` route on Vercel returns HTTP `404`.
- **Environment Variable:** Set `VITE_API_URL` to `https://<your-render-service>.onrender.com/api` (or custom API domain `/api`) in Vercel Project Settings before building.
- **Service Worker Behavior:** [frontend/public/sw.js](file:///c:/Users/HP/Downloads/wube/frontend/public/sw.js#L51-L65) skips cross-origin requests (`url.origin !== self.location.origin`), so cross-origin Render API calls pass straight through without cache interference (note: offline `/api/products` fallback caching only applies if API and frontend share an origin).
- **Fonts & Inline Script Note:** [frontend/index.html](file:///c:/Users/HP/Downloads/wube/frontend/index.html#L13-L46) loads Google Fonts (`Inter`, `Noto Sans Ethiopic`) and executes a small inline theme/language pre-hydration script. If custom CSP headers are later added in `vercel.json`, allow `fonts.googleapis.com`, `fonts.gstatic.com`, `connect-src` for the Render API origin, and the inline bootstrap hash/policy.

---

## 3. Render Configuration Requirements

The Express backend is ready for Render Web Service hosting, but [render.yaml](file:///c:/Users/HP/Downloads/wube/render.yaml) was authored for all-Render hosting and must be updated before Blueprint import:

- **Remove `databases:` block (`beveraflow-db`):** Database hosting moves to Supabase PostgreSQL.
- **Remove `beveraflow-web` static site block:** Frontend hosting moves to Vercel.
- **Update `beveraflow-api` in `render.yaml`:**
  - Change `DATABASE_URL` from `fromDatabase` to `sync: false` (paste Supabase Session Pooler URI manually in Render Dashboard; never commit it).
  - Add `DATABASE_SSL` with value `'true'`.
  - Add `DB_POOL_MAX` (recommended `'10'`) once [db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js#L17-L23) reads it.
  - Update comments on `FRONTEND_ORIGIN` and `APP_BASE_URL` to reference the Vercel URL (`https://<your-project>.vercel.app`).
- **Keep Existing Safe Defaults:** `autoDeploy: false` initially (or enable Render's **Auto-Deploy: After CI Checks Pass** once env vars are populated), `healthCheckPath: /health`, `CHAPA_MODE: test`, `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY: 'false'`.
- **Background Cleanup Job Consideration:** `startReservationCleanupJob()` in [server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L122) runs in-process on a timer. On Render Free tier, services spin down after ~15 minutes of HTTP inactivity, pausing reservation expiry cleanup until the next inbound request and causing 30–60s cold starts. Render Starter (`$7/mo`) keeps the service always-on.

---

## 4. Supabase Database Compatibility Findings

### Appropriate Connection Method: **Supavisor Session Pooler (`:5432`)**
- **Use:** **Session Pooler** (`postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`)
- **Do NOT use Direct connection (`db.<project-ref>.supabase.co:5432`):** Supabase direct endpoints are IPv6-only unless the paid IPv4 add-on is purchased, whereas Render Web Services default to IPv4 outbound networking and will fail with network unreachable/timeout errors on IPv6-only hosts.
- **Do NOT use Transaction Pooler (`:6543`):**
  1. [backend/services/catalogue.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/catalogue.service.js#L294) calls `SELECT set_config('app.current_user_id', $1, true)` inside transactions; while transaction-local (`true`) settings work in transactions, our persistent Node.js `pg.Pool` backend assumes full PostgreSQL session semantics cleanly supported by Session mode (`:5432`).
  2. Migrations use session GUCs (`app.allow_migration`) and multi-statement migration blocks.

### Connection Pool, SSL & Latency Findings
- **Pool Limit ([backend/conf/db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js#L17-L23)):** Currently hardcodes `max: 20`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`.
  - Supabase Free / Nano compute enforces ~15 max Session Pooler clients. Keeping `max: 20` risks `MaxClientsInSessionMode` errors under load or restarts.
  - **Recommended fix:** Change `max` to `parseInt(process.env.DB_POOL_MAX || '10', 10)` and increase `connectionTimeoutMillis` to `10000` (cold wake/network margin).
- **SSL:** `db.config.js` enables `ssl: { rejectUnauthorized: false }` only when `DATABASE_SSL === 'true'`. Setting `DATABASE_SSL=true` in Render is **mandatory** for Supabase.
- **Region Co-location:** Provision both the Render Web Service and the Supabase project in the **same AWS region** (e.g., `eu-central-1` Frankfurt or `us-east-1` Virginia) to avoid cross-continent round-trip latency on multi-query ERP transactions.

---

## 5. Required Environment Variables (Names Only)

### Vercel (`frontend` Project)
- **Required:**
  - `VITE_API_URL` *(set to `https://<render-api-domain>/api`)*

### Render (`beveraflow-api` Web Service)
- **Required Core & Database:**
  - `NODE_ENV` (`production`)
  - `PORT` (`5670` or Render-assigned port)
  - `DATABASE_URL` *(Supabase Session Pooler connection string on `:5432`)*
  - `DATABASE_SSL` (`true`)
  - `DB_POOL_MAX` (`10` recommended for Nano/Free Supabase; `15`–`20` on Micro+/Pro)
  - `JWT_SECRET` *(auto-generated 64+ char secret distinct from local dev)*
- **Required URLs & Auth Policy:**
  - `FRONTEND_ORIGIN` *(exact Vercel production origin, comma-separated if custom domain + `.vercel.app` both active)*
  - `APP_BASE_URL` *(canonical Vercel HTTPS URL)*
  - `BACKEND_URL` *(canonical Render HTTPS URL)*
  - `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY` (`false` recommended default)
- **Required Payment Mode Safety:**
  - `CHAPA_MODE` (`test` unless owner explicitly authorizes live keys)
  - `CHAPA_BASE_URL` (`https://api.chapa.global`)
- **Recommended Business Policy / Timeouts (have code defaults if omitted):**
  - `ONLINE_RESERVATION_TTL_MINUTES`
  - `PASSWORD_RESET_TTL_MINUTES`
  - `EMAIL_VERIFICATION_TTL_MINUTES`
- **Optional Integrations (omit or leave unset unless explicitly configured & enabled):**
  - Chapa live/test credentials: `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `CHAPA_WEBHOOK_BASIC_USER`, `CHAPA_WEBHOOK_BASIC_PASS`, `CHAPA_API_VERSION`, `CHAPA_V1_BASE_URL`, `CHAPA_FALLBACK_EMAIL`
  - Email delivery: `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_TIMEOUT_MS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `MAIL_FROM`
  - AI Assistant: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_TOOL_ITERATIONS`
  - Expiry Alerts: `EXPIRY_ALERT_EMAIL`, `EXPIRY_WARNING_DAYS`

---

## 6. Migration Compatibility Issues (`backend/db/migrations_final/`)

Audited all **37 canonical SQL migration files** (`001` through `045`).

### Compatible Findings
- **Zero superuser-only commands:** None of the 37 files use `CREATE EXTENSION`, `ALTER SYSTEM`, `ALTER DATABASE`, `EVENT TRIGGER`, `COPY`, `TABLESPACE`, `CREATE ROLE`, or `ALTER ROLE`.
- **Zero Supabase reserved-schema collisions:** All tables, views, triggers, and PL/pgSQL functions operate in `public`; none conflict with Supabase's `auth`, `storage`, or `extensions` schemas.
- **Trigger/Function compatibility:** `fn_log_product_price_change()` ([002_core_schema.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/002_core_schema.sql#L62)) and `receive_payment`, `record_purchase`, `create_sale_with_payment`, etc. use standard PL/pgSQL supported by Supabase PostgreSQL 15/16.

### Three Blocking Migration Issues
1. **Blocker A — Database Name Guard Blocks `postgres` in 11 Migrations:**
   - Files: `033`, `035`, `036`, `038`, `039`, `040`, `041`, `042`, `043`, `044`, `045` (for example [033 lines 6–15](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/033_pre_gemini_financial_and_integrity_fixes.sql#L6-L15)).
   - Each starts with `IF current_database() IN ('postgres', 'template0', 'template1', 'beverage_db', 'beverage_test', 'wube_db_test') THEN RAISE EXCEPTION ...`.
   - On Supabase, the default (and standard managed) database name is **`postgres`**. All 11 migrations will immediately abort on Supabase unless updated to allow `postgres` **only** when an explicit session guard is set (for example, keeping `postgres` blocked unless `COALESCE(current_setting('app.allow_supabase_migration', true), '') = 'true'`, preserving strict protection for local `postgres` DBs).
2. **Blocker B — Unguarded `GRANT ... TO wube_user` in 2 Migrations:**
   - [005_quick_transactions.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/005_quick_transactions.sql#L55-L59): Unconditional `GRANT SELECT, INSERT ON quick_purchases TO wube_user;` (and `quick_sales` + sequences).
   - [012_db_functions.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/012_db_functions.sql#L482-L485): Unconditional `GRANT EXECUTE ON FUNCTION ... TO wube_user;`.
   - On Supabase, `wube_user` does not exist, causing `ERROR: role "wube_user" does not exist` and rolling back those migrations. *(Note: [008_products.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/008_products.sql#L93-L98) already solves this cleanly with `DO $$ ... EXCEPTION WHEN undefined_object THEN NULL; END $$;` — applying that same pattern fixes `005` and `012` without affecting local DBs.)*
3. **Blocker C — Legacy `backend/scripts/migrate.js` Runner Cannot Be Used As-Is:**
   - [migrate.js](file:///c:/Users/HP/Downloads/wube/backend/scripts/migrate.js#L29-L80) reads `backend/db/migrations` (not `migrations_final`), wraps each SQL file in an extra `BEGIN`/`COMMIT` even though all 37 canonical files contain their own `BEGIN`/`COMMIT`, lacks `DATABASE_SSL` handling, and does not pass `app.allow_migration=true`.
   - Moreover, migrating a brand-new empty DB through `032` requires baseline category/customer/product prerequisites (as proven by `.github/workflows/ci.yml`). Use a controlled `psql -v ON_ERROR_STOP=1` sequence (`001..031` → baseline `Water`/`Soft Drinks`/`Juice` categories → `032..045`) or an explicit Supabase bootstrap script instead of `npm run migrate`.

---

## 7. Security Risks and Recommended Fixes

1. **CRITICAL — Supabase PostgREST Data API Exposed Without RLS:**
   - **Risk:** By default, Supabase creates a public REST/GraphQL Data API (`https://<ref>.supabase.co/rest/v1/...`) exposing every table in `public` to the `anon` and `authenticated` roles using the public project `anon` key. None of BeveraFlow's 37 migrations enable PostgreSQL Row-Level Security (`RLS`), because access control lives in Express JWT + RBAC middleware ([auth.middleware.js](file:///c:/Users/HP/Downloads/wube/backend/middleware/auth.middleware.js)).
   - **Required Fix:** Before running migrations or inserting any rows in Supabase, **disable the Data API / remove `public` from exposed schemas** in **Supabase Dashboard → Project Settings → Data API** AND execute `REVOKE ALL ON SCHEMA public FROM anon, authenticated;` / default privilege revocations so direct Supabase HTTP endpoints cannot read or mutate ERP tables.
2. **TLS Verification on `pg.Pool`:**
   - `db.config.js` currently uses `{ ssl: { rejectUnauthorized: false } }` when `DATABASE_SSL === 'true'`. For stricter security in production, download Supabase's root CA certificate and verify against it, or explicitly accept `rejectUnauthorized: false` only for initial staging.
3. **Strict CORS Origin Enforcement ([server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js#L42-L59)):**
   - Express rejects browser origins not listed in `FRONTEND_ORIGIN`. Never set `*`. List the exact Vercel production domain (`https://beveraflow.vercel.app` or custom domain). Note that Vercel preview URLs (`https://beveraflow-git-*.vercel.app`) are blocked unless explicitly added; this is safer for production.
4. **Admin Credential Rotation & Email/Chapa Guardrails:**
   - Immediately rotate any initial admin password created during Supabase setup via `/change-password`.
   - Keep `ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY=false` until a verified Resend sending domain (`EMAIL_FROM`) is configured, and keep `CHAPA_MODE=test` until live Chapa authorization.
5. **Local Production Isolation:**
   - Never expose or connect local `wube_db` or `wube_db_test` to Render or Vercel, and never commit `.env` or Supabase connection strings to GitHub.

---

## 8. Step-by-Step Deployment Plan (After Owner Approval)

1. **Repository & Migration Fixes (on approved branch -> `main`):**
   - Add `frontend/vercel.json` with SPA rewrite.
   - Update `render.yaml` to remove `beveraflow-db` and `beveraflow-web`, set `DATABASE_URL` to `sync: false`, and add `DATABASE_SSL: 'true'` and `DB_POOL_MAX: '10'`.
   - Update `backend/conf/db.config.js` to read `DB_POOL_MAX` (default `10`) and `connectionTimeoutMillis: 10000`.
   - Update `005` and `012` grant blocks (`EXCEPTION WHEN undefined_object THEN NULL`) and update the `postgres` guard in `033, 035, 036, 038–045` to require an explicit session opt-in (`app.allow_supabase_migration = 'true'`) while staying locked by default.
   - Run full ESLint, frontend tests/build, and backend CI tests (`wube_status_clone`) to confirm zero regressions.
2. **Supabase Setup & Lockdown:**
   - Create Supabase project in the chosen region (matching Render).
   - Disable PostgREST Data API exposure for `public` in Supabase Dashboard and revoke `anon`/`authenticated` access on `public`.
3. **Supabase Schema Initialization (Clean Baseline First):**
   - Connect via Supavisor Session Pooler (`:5432`) with `sslmode=require`.
   - Apply `001..031` (`ON_ERROR_STOP=1`), seed baseline categories (`Water`, `Soft Drinks`, `Juice`) if needed by `032`, apply `032..045` with `app.allow_migration=true` and `app.allow_supabase_migration=true`, and verify tables, views, functions, and `30` `delivery_rates` rows.
   - *(Any export/import of historical `wube_db` records remains blocked unless separately authorized by `GO PRODUCTION = YES`.)*
4. **Render Backend Provisioning:**
   - Deploy `beveraflow-api` from GitHub `main` (`rootDir: backend`), set all required env vars (including Supabase Session Pooler `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_SECRET`, `FRONTEND_ORIGIN`, `APP_BASE_URL`, `BACKEND_URL`), and enable **Auto-Deploy: After CI Checks Pass**.
5. **Vercel Frontend Provisioning:**
   - Import `https://github.com/wubedev/beverage` in Vercel (`Root Directory: frontend`, Framework `Vite`), set `VITE_API_URL=https://<render-api>/api`, and deploy.
   - Verify `FRONTEND_ORIGIN` and `APP_BASE_URL` on Render match the exact live `https://...` Vercel URL, redeploying Render if updated.
6. **Production Smoke Verification:**
   - Verify `GET https://<render-api>/health` returns HTTP `200`.
   - Verify Vercel SPA deep links (refreshing `/products`, `/admin/sales`, `/login`) return HTTP `200` without `404`.
   - Verify unauthenticated `GET /api/reports/overview` returns `401`, foreign `Origin` is rejected by CORS, admin login + immediate password rotation works, English/Amharic & Light/Dark toggles persist, and `/admin/delivery-rates` displays `30` Qebele zones.

---

## 9. Estimated Costs and Free-Plan Limitations to Verify

| Tier / Scenario | Vercel (Frontend) | Render (Backend API) | Supabase (PostgreSQL) | Total / Month | Critical Free-Tier Limitations to Verify |
|---|---|---|---|---|---|
| **Staging / Demo Verification** | Hobby: `$0` | Free: `$0` | Free: `$0` | **`$0/mo`** | **Vercel Hobby** prohibits commercial/business use per Vercel ToS. **Render Free** spins down after 15 min idle (30–60s cold starts, pauses reservation cleanup job). **Supabase Free** **pauses projects after 7 days of inactivity**, limits DB to 500 MB / 5 GB egress, ~15 Session Pooler connections, and **has no automated daily backups**. |
| **Reliable Commercial Production (Recommended Minimum)** | Hobby (`$0`, verify ToS) or Pro (`$20/mo`) | Starter: **`$7/mo`** *(always-on)* | Pro: **`$25/mo`** *(no pause, daily backups, 8 GB DB)* | **`$32–$52/mo`** | Always-on Express backend (reservation cleanup timer stays active), zero 7-day database auto-pause, automated daily PostgreSQL backups, higher connection pool capacity. |

---

## 10. Exact Blockers Requiring Owner Approval

Please confirm approval on each item below before implementation begins:

1. **Migration Guard & Grant Compatibility Edits:** Approve updating `033, 035, 036, 038–045` (requiring an explicit `app.allow_supabase_migration = 'true'` session flag to allow `postgres` on Supabase while still blocking local `postgres` by default) and wrapping `GRANT ... TO wube_user` in `005` and `012` with `EXCEPTION WHEN undefined_object THEN NULL` (matching `008`).
2. **New Vercel Configuration File:** Approve creating `frontend/vercel.json` with the SPA catch-all rewrite.
3. **Render Blueprint & DB Pool Tuning:** Approve updating `render.yaml` (removing `beveraflow-db` and `beveraflow-web`, setting `DATABASE_URL` `sync: false` and `DATABASE_SSL: 'true'`) and adding configurable `DB_POOL_MAX` (default `10`) + `10000ms` connect timeout in `backend/conf/db.config.js`.
4. **Supabase Security Lockdown:** Confirm disabling Supabase's public PostgREST Data API (`public` schema exposure) before loading any schema or data.
5. **Hosting Tier & Data Scope Decision:** Confirm whether this initial deployment targets **Free-tier Staging** (clean empty schema with admin seed only) or **Paid Commercial Production** (`$32–$52/mo`), and confirm that local `wube_db` historical data stays completely untouched until a separate **`GO PRODUCTION = YES`** cutover decision.

---

## Final Assessment: **BLOCKED**

The React/Vite frontend and Express backend architectures fit **Vercel + Render + Supabase** cleanly with minimal changes, **but deployment is BLOCKED** until the 5 blockers above (`frontend/vercel.json`, `render.yaml` + `DB_POOL_MAX`, Supabase `postgres` migration guard + `wube_user` grant exception handling in `migrations_final`, and Supabase Data API/RLS lockdown) are approved and applied.

---

## Implementation Status Update (2026-12-12)

All **repository-side** preparation items identified in this audit have now been implemented locally (uncommitted, awaiting owner review & push approval):

- **Vercel Config:** Created [frontend/vercel.json](file:///c:/Users/HP/Downloads/wube/frontend/vercel.json) with SPA catch-all rewrite and updated [frontend/.env.example](file:///c:/Users/HP/Downloads/wube/frontend/.env.example).
- **Render Config & DB Pool:** Updated [render.yaml](file:///c:/Users/HP/Downloads/wube/render.yaml) (removed `beveraflow-db` & `beveraflow-web`, added `DATABASE_SSL='true'` and `DB_POOL_MAX='10'`, set `DATABASE_URL` to `sync: false`, kept `autoDeploy: false`); updated [backend/conf/db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js) (`DB_POOL_MAX` default `10`, `connectionTimeoutMillis: 10000`) and [backend/.env.example](file:///c:/Users/HP/Downloads/wube/backend/.env.example).
- **Supabase Migration Compatibility & Runner:**
  - Updated [005_quick_transactions.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/005_quick_transactions.sql) and [012_db_functions.sql](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final/012_db_functions.sql) to safely handle absent `wube_user` role (`EXCEPTION WHEN undefined_object THEN NULL`).
  - Updated the `11` guarded migrations (`033`, `035`, `036`, `038`–`045`) to keep local `postgres` protected by default while permitting Supabase `postgres` when `app.allow_supabase_migration = 'true'` is explicitly set.
  - Updated [docs/migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json) and [backend/scripts/migrate.js](file:///c:/Users/HP/Downloads/wube/backend/scripts/migrate.js) (`migrations_final`, SHA-256 verification, SSL, explicit `ALLOW_MIGRATION` / `ALLOW_SUPABASE_MIGRATION` / `ALLOW_PROD_MIGRATION` opt-ins).
- **Deployment Guide:** Created [docs/VERCEL_RENDER_SUPABASE_DEPLOYMENT_GUIDE.md](file:///c:/Users/HP/Downloads/wube/docs/VERCEL_RENDER_SUPABASE_DEPLOYMENT_GUIDE.md).
- **Local Verification:**
  - Backend ESLint & `node --check`: `0` errors (`86` warnings).
  - Frontend ESLint: `0` errors (`274` warnings); Frontend tests: `35/35` passing; Vite production build: `755` modules built in `19.69s`.
  - Static compatibility & SHA-256 verification across all `37` migrations: `0` errors.
  - Backend 29-suite run against reused local `wube_status_clone`: `27/29` suites passed (`126/128` tests passing; `2` suites failed on pre-existing leftover `Test sec_stf` rows in reused `wube_status_clone.company_drivers`, expected `2` rows `[Seid, Biniyam]`).
- **Remaining Blockers Before Live Cloud Go-Live:**
  1. Owner approval to push local changes to GitHub `main`.
  2. Manual cloud setup on Supabase (including Data API / `public` schema lockdown before migrations), Render (`beveraflow-api` env vars), and Vercel (`Root Directory: frontend`, `VITE_API_URL`), plus Free vs. Paid tier confirmation.
  3. Clean schema initialization on Supabase (`migrations_final` — no historical `wube_db` records imported without explicit `GO PRODUCTION = YES`).
