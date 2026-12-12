# BeveraFlow — Deployment Preparation Checklist

**Last Updated:** 2026-12-12  
**Current Gate Status:** **`STOPPED — PRODUCTION AUTHORIZATION NOT GRANTED`** (`GO PRODUCTION = YES` required)  
**Resume Point:** **Phase 7–9** (production cutover on `wube_db` — execute ONLY after owner specifies `GO PRODUCTION = YES`)

---

## Phases 1–2 — Identity & Canonical Migration Source Verification (`PASS`)
- Verified `wube_db`, `wube_db_test`, `wube_restore_final`, `wube_rehearsal`, and `wube_status_zero` identities (`current_user = 'wube_user'`).
- Verified `37/37` files in [backend/db/migrations_final/](file:///c:/Users/HP/Downloads/wube/backend/db/migrations_final) match [migrations_final_manifest.json](file:///c:/Users/HP/Downloads/wube/docs/migrations_final_manifest.json) (`0` SHA-256 mismatches); confirmed explicit `BEGIN;` / `COMMIT;` blocks in all `17` incremental migrations (`028–045`, with `034` consolidated into `032`).

## Phase 3 — Hygiene & Fresh Pre-Cutover Backup (`PASS`)
- Verified [.gitignore](file:///c:/Users/HP/Downloads/wube/.gitignore) ignores `.env`, `.env.*`, and `backups/` *(recommended adding `*.dump`)*.
- Verified owner ZIP `C:\Users\HP\wube_external_backups\wube_project_2026-12-11.zip` (`42,798,272` bytes, `1,117` entries).
- Created & verified fresh custom-format backup `backend/db/backups/wube_db_pre_cutover_20261212_123213.dump` (`241,695` bytes, `517` TOC entries via `pg_restore --list`, SHA-256 `9bef1eed5f3d2701cd3e8de23f66e2c39fa16b82c5f90a8fa9bb7e651ee42b84`).

## Phase 4 — Restore & Verify Fresh Backup (`PASS`)
- Confirmed `wube_restore_final` genuinely empty (`0` tables, `0` views, `0` functions, `0` sequences) before restore.
- Restored `wube_db_pre_cutover_20261212_123213.dump` into `wube_restore_final`: `0/37` row/MD5 diffs vs live `wube_db`, `19` `_migrations` restored, `13/13` financial totals identical.

## Phase 5 — Fresh Rehearsal of All 17 Migrations on `wube_restore_final` (`PASS`)
- Executed `028–045` (`17/17` files sequentially, `ON_ERROR_STOP=1`, `-c app.allow_migration=true -c lock_timeout=5000 -c statement_timeout=60000`, without `--single-transaction` double-wrapping). Evidence in [fresh_rehearsal_evidence_20261212_123213.json](file:///c:/Users/HP/Downloads/wube/backend/db/backups/fresh_rehearsal_evidence_20261212_123213.json).
- Verified `46` tables, `20/20` views executed cleanly, `31` functions, `30` non-internal triggers (`trg_products_updated` & `trg_carts_updated` `tgenabled='O'`), `0` invalid constraints, `133` indexes, `36` `_migrations` entries (`Orig 19 _migrations MD5 match: true`), `0` non-exempt baseline MD5 diffs across `35` tables, `30` active `delivery_rates` (`3` zero-fee in `Qebele 02`), `v_balance_snapshot`: `inventory_value=14900.00`, `supplier_payable=3500.00`, `available_cash=-21560.00`.

## Phase 6 — Production Authorization Gate (`STOPPED — NOT GRANTED`)
- Prepared [FINAL_PRODUCTION_DATABASE_RECONCILIATION.md](file:///c:/Users/HP/Downloads/wube/docs/FINAL_PRODUCTION_DATABASE_RECONCILIATION.md) and [FINAL_PRODUCTION_MIGRATION_PLAN.md](file:///c:/Users/HP/Downloads/wube/docs/FINAL_PRODUCTION_MIGRATION_PLAN.md). `wube_db` remains untouched (`37` tables, `19` migrations).

## Phases 7–9 — Production Migration, Post-Verification & Post-Cutover Backup (`NOT EXECUTED`)
- Strictly blocked until owner sets **`GO PRODUCTION = YES`**.

## Phases 10–12 — Application Readiness, Verification & Documentation (`PASS` / `AWAITING DECISIONS`)
- Audited production backend & frontend configuration ([PRODUCTION_DEPLOYMENT_GUIDE.md](file:///c:/Users/HP/Downloads/wube/docs/PRODUCTION_DEPLOYMENT_GUIDE.md), [OWNER_GO_LIVE_STEPS.md](file:///c:/Users/HP/Downloads/wube/docs/OWNER_GO_LIVE_STEPS.md)).
- Verified static/build checks: Backend ESLint `0` errors (`87` warnings), Frontend ESLint `0` errors (`274` warnings), `178` backend JS syntax checks OK, Frontend unit tests `35/35` PASS, Frontend production `vite build` `749` modules (`121.16 kB` gzip entry), `wube_restore_final` service/view compatibility `0` SQL errors.
- Executed backend suites on reused `wube_status_clone` (`18/29` pass, `11/29` fail = `7` baseline conflicts from clean `22/29` run + `4` stateful re-run collisions) and cataloged all unresolved choices in [DECISIONS_PENDING.md](file:///c:/Users/HP/Downloads/wube/docs/DECISIONS_PENDING.md) and [PRODUCTION_DEPLOYMENT_READINESS_REPORT.md](file:///c:/Users/HP/Downloads/wube/docs/PRODUCTION_DEPLOYMENT_READINESS_REPORT.md).
