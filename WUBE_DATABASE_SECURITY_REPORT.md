# WUBE BEVERAGE — DATABASE SECURITY REPORT

**Phase:** Phase 3 — Database Role & Privilege Audit (Read-Only Inspection of `wube_db` & `wube_db_test`)  

---

## 1. CURRENT DATABASE ROLES & PRIVILEGES

Queried live `pg_roles`, `pg_auth_members`, `pg_namespace`, `information_schema.role_table_grants`, and `has_function_privilege()` inside `BEGIN READ ONLY` transactions on both databases:

| Role | `rolsuper` | `rolcreatedb` | `rolcreaterole` | `rolcanlogin` | Database Ownership |
|---|---|---|---|---|---|
| `postgres` | `true` | `true` | `true` | `true` | Cluster superuser |
| `wube_user` | `false` | `false` | `false` | `true` | Owner of `wube_db` & `wube_db_test` (and `public` schema in both; `test` schema in `wube_db`) |
| `wube_assistant` | `false` | `false` | `false` | **`false`** | Non-login role (`SELECT` on `57` tables/views in `wube_db`; `0` table grants in `wube_db_test`) |
| `beverage_user` / `beverage_assistant` | `false` | `false` | `true` / `false` | `true` / `false` | Legacy sibling-DB roles (unrelated to `wube_db`) |

### Detailed Privilege Matrix (`wube_db` & `wube_db_test`)
- **`wube_user`:** Has `USAGE` + `CREATE` on schema `public`, AND holds **`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER`** on **all tables & views** (`57` objects in `wube_db`, `60` in `wube_db_test`) + `EXECUTE` on **all functions** (`32` / `31`).
- **`wube_assistant`:**
  - `rolcanlogin = false` (cannot authenticate directly over TCP!).
  - In `wube_db`: Has schema `USAGE` (`CREATE = false`) on `public` and **`SELECT` only** on `57` public objects (`0` `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`).
  - In `wube_db_test`: Has `asst_usage = false` on `public` and **`0` table/view grants**.
- **CRITICAL SECURITY FINDING — `PUBLIC` Function `EXECUTE` Grants:**
  - In **both `wube_db` (`32/32`) and `wube_db_test` (`31/31`)**, PostgreSQL default `PUBLIC EXECUTE` privilege remains enabled on **every mutating PL/pgSQL function** (`complete_sale`, `void_sale`, `void_purchase`, `approve_damage`, `close_month`, `create_sale_with_payment`, `record_purchase`, `pay_supplier`, `receive_payment`, `reserve_stock`, `release_expired_reservations`).
  - Consequently, even with `SELECT`-only table grants, a connection authenticated as `wube_assistant` **could call mutating `PL/pgSQL` functions unless either `REVOKE EXECUTE` is applied OR the connection forces read-only transactions at the PostgreSQL role/transaction level**.

---

## 2. CURRENT AI ASSISTANT CONNECTION ARCHITECTURE ([assistantForecast.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/assistantForecast.service.js#L4-L23) & [assistantTools.service.js](file:///c:/Users/HP/Downloads/wube/backend/services/assistantTools.service.js#L1-L12))

1. **Actual Connection Used:** The AI assistant currently queries PostgreSQL via the shared `getClient()` / `query()` pool in `backend/conf/db.config.js`, which connects as **`wube_user`** (the full read/write/DDL application role!).
2. **Current Isolation:**
   - `assistantForecast.service.js:10-23` (`readOnlyQuery()`) explicitly wraps SQL in `BEGIN READ ONLY ... COMMIT/ROLLBACK`.
   - `assistantTools.service.js:6-9` delegates some tools to `reportService`, `stockService`, `expenseService`, `withdrawalService` using standard `query()` calls (which rely solely on JS code discipline not running write SQL).
3. **Residual Risk:** If a future bug or code change inside any assistant helper issued an `INSERT`, `UPDATE`, `DELETE`, or called a mutating function outside `BEGIN READ ONLY`, `wube_user` has full privileges to execute it.

---

## 3. DESIGN FOR GENUINELY READ-ONLY AI ASSISTANT DATABASE CONNECTION

*(Design proposal for Phase 8 implementation — do NOT alter roles or DB grants until reviewed & approved.)*

1. **Enable Login with Dedicated Strong Secret & Role-Level Read-Only Lock:**
   ```sql
   ALTER ROLE wube_assistant WITH LOGIN PASSWORD '<STRONG_GENERATED_SECRET>';
   ALTER ROLE wube_assistant SET default_transaction_read_only = on;
   ALTER ROLE wube_assistant SET statement_timeout = '10000';
   ```
   *(Setting `default_transaction_read_only = on` at the PostgreSQL role level causes PostgreSQL itself to reject `INSERT`, `UPDATE`, `DELETE`, `DDL`, and mutating PL/pgSQL functions cleanly with SQLSTATE `25006 read_only_sql_transaction` BEFORE any write happens!)*
2. **Principle of Least Privilege Table & Column Grants (`wube_db` & `wube_db_test`):**
   - `REVOKE ALL ON SCHEMA public FROM wube_assistant;`
   - `GRANT USAGE ON SCHEMA public TO wube_assistant;`
   - Grant **`SELECT` ONLY** on operational analytics views & safe read tables — **excluding `users.password` (column-level `SELECT (user_id, username, email, full_name, role, is_active, created_at)` on `users` or exclude `password`!)**, and excluding `_migrations` / `audit_log` if not needed by assistant tools.
   - `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;` (re-granting `EXECUTE` explicitly only to `wube_user`, never to `wube_assistant`).
3. **Separate Pool in `backend/conf/db.config.js` (`assistantPool`):**
   - Connect via `DATABASE_URL_ASSISTANT` (or `DATABASE_URL_TEST_ASSISTANT`) when set, still wrapped in `BEGIN READ ONLY` for defense-in-depth, leaving `wube_user` untouched for transactional ERP routes.
