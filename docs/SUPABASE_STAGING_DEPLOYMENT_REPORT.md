# BeveraFlow (Wube Beverage) — Supabase Staging Database Deployment Report

**Deployment Date:** 2026-12-12  
**Target Project:** `wube-beverage-staging` (`coktogmqtujraqieiwpe`)  
**Region / Engine:** `eu-west-1` / PostgreSQL `17.12`  
**Database / User:** `postgres` / `postgres`  
**Environment:** **STAGING ONLY (Clean Schema + Reference Baseline — Zero Production Business Data)**  
**Execution Method:** Connected `supabase_mcp` (`execute_sql`) running canonical SQL files sequentially from [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) (`001`–`045`).

> **Strict Isolation Confirmed:** Zero queries or writes were executed against local `wube_db`, `wube_db_test`, `beverage_db`, or `beverage_test`. No commits, GitHub pushes, Render deployments, or Vercel deployments were performed.

---

## 1. Security Configuration & Lockdown Results (Phase A + Post-Migration Hardening)

- **Privilege Lockdown Verified:**
  - Executed `REVOKE ALL` on `SCHEMA public`, `ALL TABLES`, `ALL SEQUENCES`, `ALL FUNCTIONS`, and `ALTER DEFAULT PRIVILEGES` from `PUBLIC`, `anon`, and `authenticated`, and re-verified after all `37` migrations created new views/functions.
  - Granted `USAGE, CREATE ON SCHEMA public` and `ALL` on `public` tables/sequences/functions explicitly to `postgres`.
- **Verified Post-Deployment Privilege Query Results:**
  - `has_schema_privilege('anon', 'public', 'USAGE')` = **`false`**
  - `has_schema_privilege('authenticated', 'public', 'USAGE')` = **`false`**
  - `anon` / `authenticated` readable `public` base tables = **`0`** / **`0`**
  - `anon` / `authenticated` readable `public` views = **`0`** / **`0`**
  - `anon` / `authenticated` executable `public` functions = **`0`** / **`0`**
  - `has_schema_privilege('postgres', 'public', 'USAGE')` = **`true`**
  - `has_schema_privilege('postgres', 'public', 'CREATE')` = **`true`**
- **Supabase Event Trigger & RLS Note:**
  - Supabase's `ensure_rls` event trigger automatically enabled RLS on all `46` newly created `public` tables (`rls_enabled_no_policy` `INFO` notice from `get_advisors`). Because Express connects as `postgres` (which bypasses RLS) and `anon`/`authenticated` have zero privileges on `public`, direct REST/GraphQL access via `anon`/`authenticated` is blocked while Express JWT/RBAC remains the active application security layer.
- **Dashboard Data API Status:** Owner confirmed Data API is kept disabled in **Supabase Dashboard → Project Settings → Data API** (this dashboard toggle is outside SQL inspection scope via `supabase_mcp`).

---

## 2. Migration Execution Results (`37/37` Applied, Zero Failures)

All `37` canonical migration scripts from [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) executed sequentially in exact numerical order via `supabase_mcp` `execute_sql`:

- **Phase B (`001`–`031`, `24` files):** `001`, `002`, `003`, `004`, `005`, `006`, `007`, `008`, `009`, `010`, `011`, `012`, `014`, `015`, `016`, `017`, `022`, `025`, `026`, `027`, `028`, `029`, `030`, `031` — **24/24 succeeded**.
  - Checkpoint after `031`: `_migrations` count = `24`, latest = `031_customer_address_coords.sql`, required categories (`Water` / `Dozen`, `Soft Drinks` / `Crate`, `Juice` / `Dozen`) all present.
- **Phase C (`032`–`045`, `13` files):** `032`, `033`, `035`, `036`, `037`, `038`, `039`, `040`, `041`, `042`, `043`, `044`, `045` — **13/13 succeeded**.
  - For the `11` guarded migrations (`033`, `035`, `036`, `038`–`045`), explicit session opt-ins `SET app.allow_migration = 'true';` and `SET app.allow_supabase_migration = 'true';` were passed cleanly without altering migration logic or weakening guards.
  - Guarded optional `wube_user` grants in `005` and `012` executed cleanly as no-ops when `wube_user` was absent.

---

## 3. Staging Baseline & Admin Script Update (Phase D)

- **Walk-in Customer:** Inserted idempotently after verifying `retailers` schema & `phone` uniqueness:
  - `retailer_id = 1`, `business_name = 'Walk-in Customer'`, `phone = '0900000000'`, `is_approved = true`, `is_active = true`.
- **Catalogue Templates Only (Zero Business Data):**
  - `3` categories (`Water` → `Dozen`, `Soft Drinks` → `Crate`, `Juice` → `Dozen`), `7` brands, `23` product templates (`stock_batches = 0`, `sales = 0`, `purchases = 0`, `suppliers = 0`).
  - `30` active Qebele delivery-rate rows (`Qebele 01`–`Qebele 10`, `origin_qebele = 'Qebele 02'`).
  - `2` active company drivers (`Seid` / `seid_driver`, `Biniyam` / `biniyam_driver`).
- **Staging Admin Account Status:** **CREATED & VERIFIED (COMPLETE)**
  - Hardened [backend/scripts/create-admin.js](file:///c:/Users/HP/Downloads/wube/backend/scripts/create-admin.js) with Supavisor Session Pooler (`:5432`) target/host validation, `DATABASE_SSL=true`, `NODE_ENV=test` refusal, live `current_database()`/`current_user`/`inet_server_addr()` verification, duplicate active-admin lock check, hidden terminal password input, `bcrypt` cost factor `12`, transactional creation, and safe post-insert verification (`8/8` tests passing in [create-admin.security.test.js](file:///c:/Users/HP/Downloads/wube/backend/tests/create-admin.security.test.js); `0` ESLint errors).
  - Executed interactively by the owner against `postgres.coktogmqtujraqieiwpe` (`aws-0-eu-west-1.pooler.supabase.com:5432/postgres`), then temporary connection env vars were unset.
  - Read-only verification via `supabase_mcp` confirmed `1` active administrator (`user_id = 1`, `full_name = wube`, `email = wubedev21@gmail.com`, `username = wube_21`, `role = admin`, `is_active = true`, `must_change_password = true`, `password_is_bcrypt12 = true`, `total_users = 1`). No password or hash was printed or stored in logs/reports.

---

## 4. Final Phase E Verification Results (Read-Only on `coktogmqtujraqieiwpe`)

| Check | Expected | Observed on `coktogmqtujraqieiwpe` | Status |
|---|---|---|---|
| `current_database()` / `current_user` | `postgres` / `postgres` | `postgres` / `postgres` | **PASS** |
| `_migrations` count | `37` | `37` (`001` .. `045`) | **PASS** |
| Final recorded migration | `045_order_lifecycle_returns_and_reservation_hardening.sql` | `045_order_lifecycle_returns_and_reservation_hardening.sql` | **PASS** |
| Public objects | Normalized ERP schema | `46` base tables, `20` views, `32` functions (`31` app + `rls_auto_enable`), `38` triggers | **PASS** |
| Required categories & units | Water (`Dozen`), Soft Drinks (`Crate`), Juice (`Dozen`) | All `3` present & active with exact units | **PASS** |
| Active delivery rates | `30` | `30` (`Qebele 01`–`Qebele 10`) | **PASS** |
| Company drivers | `2` (`Seid`, `Biniyam`) | `2` active (`seid_driver`, `biniyam_driver`) | **PASS** |
| Walk-in Customer | `1` (`0900000000`, active & approved) | `1` (`retailer_id = 1`, active & approved) | **PASS** |
| Production business rows | `0` | `0` stock batches, `0` sales, `0` purchases, `0` suppliers | **PASS** |
| Active staging admin | `1` (`is_active = true`, `must_change_password = true`) | `1` (`user_id = 1`, `wube_21`, `role = admin`, `bcrypt` cost `12`, `must_change_password = true`) | **PASS** |
| `anon` / `authenticated` `public` privilege | Blocked (`false` / `0`) | Schema `USAGE`: `false`/`false`; tables/views/functions: `0`/`0` | **PASS** |
| `postgres` backend access | Functional (`true`) | `USAGE = true`, `CREATE = true` | **PASS** |

---

## 5. Supabase Security Advisor Findings & Remaining Notes

- **`supabase_mcp` `get_advisors` (`type: "security"`):**
  - `rls_enabled_no_policy` (`INFO`, `46` tables): Expected and benign because Supabase's `ensure_rls` auto-enabled RLS while Express connects as `postgres` (RLS bypassed) and `anon`/`authenticated` have zero schema/table/view/function privileges.
  - `function_search_path_mutable` (`WARN`, `31` `public` functions): Low practical exposure while `public` privileges are revoked from `PUBLIC`/`anon`/`authenticated` and Data API is disabled; optionally pin `SET search_path = public, pg_temp` on functions in a future hardening pass.
- **Overall Supabase Staging Database Status:** **COMPLETE (PASS)** — ready for Render backend deployment.
- **No Render / Vercel / Git Push Performed:** Changes remain local/uncommitted (`backend/scripts/create-admin.js`, `backend/tests/create-admin.security.test.js`, `docs/SUPABASE_STAGING_DEPLOYMENT_REPORT.md`, plus earlier Vercel/Render/Supabase prep edits).

## Next Steps (Backend Deployment Phase)
1. Approve committing and pushing the local Vercel + Render + Supabase preparation updates to GitHub `main`.
2. Deploy the Express backend to **Render** (`beveraflow-api`, `Root Directory: backend`) using [render.yaml](file:///c:/Users/HP/Downloads/wube/render.yaml), set `DATABASE_URL` (Supabase Session Pooler `:5432`), `DATABASE_SSL=true`, `DB_POOL_MAX=10`, `JWT_SECRET`, `FRONTEND_ORIGIN`, `APP_BASE_URL`, `BACKEND_URL`, and verify `/health`.
3. Deploy the React/Vite frontend to **Vercel** (`Root Directory: frontend`, `VITE_API_URL=https://<render-api>/api`), align `FRONTEND_ORIGIN` / `APP_BASE_URL` on Render, sign in as `wube_21`, and rotate the password via `/change-password` on first login.
