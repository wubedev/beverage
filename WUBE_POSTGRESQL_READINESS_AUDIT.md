# Wube Beverage — PostgreSQL Readiness Audit

**Audit Mode:** Strictly Read-Only (`BEGIN READ ONLY` + `ROLLBACK`, Windows service & port check, `pg_restore --list`)  
**Safety Compliance:** Zero source code modifications, zero migrations executed, zero databases created/dropped/altered, zero `.env` edits, zero secrets printed, zero test emails sent.

---

## Final Verdict

**READY FOR DISPOSABLE DATABASE SETUP**

PostgreSQL 18.7 is installed, running, and accepting connections on `127.0.0.1:5432`. No existing database needs to be altered to begin safe integration testing: the next step requires your approval for `postgres` (which holds `CREATEDB`) to create a separate disposable database owned by `wube_user` and restore a schema/backup copy into it, running those commands outside the agent's no-network sandbox.

---

## 1. PostgreSQL Service Status

- **Windows Service (`postgresql-x64-18`):**
  - **Display Name:** `postgresql-x64-18 - PostgreSQL Server 18`
  - **Status:** `Running`
  - **StartType:** `Automatic`
- **Installation & Version:**
  - **Version:** `PostgreSQL 18.7 on x86_64-windows, compiled by msvc-19.44.35229, 64-bit`
  - **Binaries Path:** `C:\Program Files\PostgreSQL\18\bin\` (`psql.exe`, `pg_dump.exe`, `pg_restore.exe`, `pg_ctl.exe`)

---

## 2. Port `5432` Status

- **Listening Sockets (`netstat -ano`):**
  - `TCP 0.0.0.0:5432 LISTENING` (PID `8884`)
  - `TCP [::]:5432 LISTENING` (PID `8884`)
- **Health Probe (`pg_isready.exe -h 127.0.0.1 -p 5432`):**
  - `127.0.0.1:5432 - accepting connections` (exit code `0`).

---

## 3. Connection Failure (`ETIMEDOUT 127.0.0.1:5432`) Diagnosis

- **Root Cause:** Local Windows PostgreSQL is **not** down and **not** firewall-blocked on the host. Previous `ETIMEDOUT` errors and Windows `Get-Service` SCM denials occurred exclusively when commands executed inside the agent's **Standard Sandbox Mode**, which blocks local loopback TCP connections, SCM queries, and reads outside the workspace (`C:\Users\HP\wube_external_backups\...` returned `Permission denied` inside the sandbox).
- When executed outside the sandbox with user authorization, PostgreSQL connects cleanly as `wube_user` to both `wube_db` and `wube_db_test`.

---

## 4. Database & Role Inventory (Observed Read-Only)

### Existing Non-Template Databases (`5`)
| Database | Owner | Size | Purpose |
|---|---|---|---|
| `wube_db` | `wube_user` | `13 MB` | Production database (Protected — do NOT test/modify) |
| `wube_db_test` | `wube_user` | `14 MB` | Existing test database (Protected — do NOT reset/truncate) |
| `beverage_db` | `beverage_user` | `10 MB` | Separate database |
| `beverage_test` | `beverage_user` | `11 MB` | Separate test database |
| `postgres` | `postgres` | `7937 kB` | PostgreSQL maintenance database |

- **Disposable Databases (`wube_status_tmp`, `wube_status_clone`):** **None exist yet.**

### PostgreSQL Role Privileges
| Role | Superuser | `CREATEDB` | `CREATEROLE` | Notes |
|---|---|---|---|---|
| `postgres` | Yes | Yes | Yes | Required to execute `CREATE DATABASE` |
| `wube_user` | No | **No** | No | Application/migration role in `backend/.env` |
| `wube_assistant` | No | No | No | Read-only AI assistant role |

---

## 5. Migration Status (`wube_db` vs `wube_db_test`)

| Check Item | `wube_db` (Production) | `wube_db_test` (Existing Test) |
|---|---|---|
| Verified Connection (`current_database()`, `current_user`) | `wube_db`, `wube_user` | `wube_db_test`, `wube_user` |
| Recorded `_migrations` Count | `19` (`id=1..19`) | `27` (`id=1..28`, skipping `21`) |
| Latest Recorded Migration | `027_expiry_notifications.sql` | `041_user_password_lifecycle.sql` |
| Duplicate Prefix Evidence in `_migrations` | `005_quick_fix.sql` & `005_quick_transactions.sql`; `009_partial_payments.sql` & `009_normalize_catalogue.sql` | `005_quick_fix.sql` & `005_quick_transactions.sql` |
| **`039` (`company_drivers` table)** | **Missing** | **Present** |
| **`041` (`must_change_password`, `password_changed_at`, `token_version`)** | **Missing** (not applied, not registered) | **Applied & Registered** (`id=28`) |
| **`042` (`email_verified*`, `account_security_tokens`, `uq_users_lower_email`)** | **Missing** (not applied, not registered) | **Missing** (not applied, not registered) |
| **`043`–`045` (`carts.user_id`, `sales.customer_user_id`, `sales.stock_deducted_at`, `customer_addresses`, `return_requests`)** | **Missing** | **Missing** |
| Duplicate Case-Insensitive Emails (`LOWER(TRIM(email))`) | `0` duplicate groups (`2` users, `2` active) | `0` duplicate groups (`114` users, `7` active) |

### Dependency Analysis (`041`–`045`)
1. **`041` -> `042` Prerequisite:** `auth.middleware.js` and `auth.service.js` (`login`, `register`, `changePassword`, `resetPasswordWithToken`) query `must_change_password`, `password_changed_at`, and `token_version` (`041`). `041` currently blocks execution outside `wube_db_test` (`IF current_database() <> 'wube_db_test' THEN RAISE EXCEPTION`), so `041` columns must exist (via reconciled migration or `wube_db_test` schema clone) before running `042` (`account_security_tokens` & `email_verified*`).
2. **`039` Prerequisite for `/admin/users`:** `authService.listUsers()` joins `LEFT JOIN company_drivers`. This already exists in `wube_db_test` (`039`), while `wube_db` lacks `029–041`.
3. **`043`–`045` Impact on Auth/Recovery Testing:** `043` (`carts.user_id`, `sales.customer_user_id`), `044` (Qebele delivery rate reconciliation), and `045` (order dispatch stock deduction & returns) do **not** block standalone `041`/`042` auth/recovery SQL tests, because `users` (`001`), `retailers` (`002`/`026`), `audit_log` (`001`), and `company_drivers` (`039`) already satisfy all auth & password recovery queries.

---

## 6. Backup Status

Verified files in `C:\Users\HP\wube_external_backups\2026-12-08\`:
- `wube_db_full_pre_remediation.dump` (`241,695` bytes): Verified readable via `pg_restore.exe --list` (`exit 0`, **`532` TOC entries**).
- `wube_db_full_pre_remediation.sql` (`194,551` bytes): Plain SQL backup present.
- `wube_db_test_schema_only.sql` (`180,806` bytes): Schema-only dump of `wube_db_test` present (includes `001`–`041` tables/views/functions).
- `wube_backup_2026-12-08.bundle` (`17,801,429` bytes): Git backup bundle present.

*Note:* Readable TOC listing is **not** proof of restore completion; restoring into the disposable database in the next phase will serve as live restore verification, and a fresh `pg_dump` right before any future `wube_db` cutover remains mandatory.

---

## 7. Safe Integration-Testing Recommendation

### Recommended Disposable Database Setup
- **Recommended Names:**
  - `wube_status_tmp` — primary disposable integration-testing database (seeded cleanly from `wube_db_test` schema backup + `042`, owned by `wube_user`), keeping `wube_db` and `wube_db_test` completely untouched.
  - `wube_status_clone` *(optional)* — secondary disposable database for full-chain `pg_restore` / SQL rule (`test_rules.sql`, `test_fefo_expired.sql`) verification.

### Migration Order & Concerns
1. Restore `wube_db_test_schema_only.sql` into `wube_status_tmp` (which already contains `001`–`041` schema + `company_drivers` + `token_version`/`must_change_password` without needing `wube_db_test`-locked `041` SQL to rerun).
2. Also seed/create the `_migrations` tracking table and rows if schema-only restore does not populate `_migrations` data rows (`pg_dump --schema-only` creates the `_migrations` table without row data), or copy `_migrations` metadata cleanly as part of setup.
3. Apply `backend/db/migrations/042_account_recovery_and_security.sql` to `wube_status_tmp` (safe: guard only blocks unapproved `wube_db`) and record `042_account_recovery_and_security.sql` in `_migrations`.
4. Leave `wube_db` and `wube_db_test` untouched; guard `testDbGuard.js` / integration test scripts so `current_database()` **must equal** `'wube_status_tmp'` (rejecting `wube_db` and `wube_db_test`).

### Exact Commands for the Next Phase (DO NOT EXECUTE YET)

1. **Create disposable database as `postgres` (requires owner execution or approval):**
   ```sql
   -- Connect as postgres:
   SELECT current_database(), current_user;
   CREATE DATABASE wube_status_tmp OWNER wube_user;
   CREATE DATABASE wube_status_clone OWNER wube_user;
   ```

2. **Take a fresh schema-only backup of `wube_db_test` (read-only) and restore into `wube_status_tmp`:**
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" --schema-only --no-owner --no-privileges -h 127.0.0.1 -p 5432 -U wube_user -d wube_db_test -f "C:\Users\HP\wube_external_backups\wube_db_test_schema_latest.sql"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -c "SELECT current_database(), current_user;"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -v ON_ERROR_STOP=1 -f "C:\Users\HP\wube_external_backups\wube_db_test_schema_latest.sql"
   ```

3. **Apply `042` only to `wube_status_tmp` and verify tables/columns/index:**
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -v ON_ERROR_STOP=1 -f "c:\Users\HP\Downloads\wube\backend\db\migrations\042_account_recovery_and_security.sql"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -c "INSERT INTO _migrations (name) VALUES ('042_account_recovery_and_security.sql') ON CONFLICT (name) DO NOTHING;"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_tmp -c "\d account_security_tokens"
   ```

4. **Test restore verification of production backup dump into `wube_status_clone` (read-only verification on disposable DB):**
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h 127.0.0.1 -p 5432 -U wube_user -d wube_status_clone --no-owner --no-privileges "C:\Users\HP\wube_external_backups\2026-12-08\wube_db_full_pre_remediation.dump"
   ```

---

## 8. Blockers & Next Steps

1. **`wube_user` Lacks `CREATEDB`:** `postgres` privileges are required to execute `CREATE DATABASE wube_status_tmp OWNER wube_user;` (and `wube_status_clone` if desired).
2. **Agent Sandbox Isolation:** Database integration commands must run outside the no-network sandbox (`BypassSandbox: true` with user approval) or directly in your local terminal so `127.0.0.1:5432` and `C:\Users\HP\wube_external_backups` are reachable.
3. **Awaiting Your Approval:** Approve creating `wube_status_tmp` (and `wube_status_clone`), restoring the test schema into `wube_status_tmp`, applying `042` there, and running real PostgreSQL password-recovery integration tests against `wube_status_tmp`.
