# BeveraFlow (Wube Beverage) — Rollback & Recovery Plan

**Critical Rule:** Never execute automatic rollbacks or restore over `wube_db` without preserving the exact failure state and obtaining explicit owner authorization.

---

## 1. Verified Recovery Baselines

1. **Pre-Cutover Production Dump (`wube_db` at `027`):**
   - **Path:** `backend/db/backups/wube_db_pre_cutover_20261212_123213.dump` (`241,695` bytes, `517` TOC entries via `pg_restore --list`, SHA-256 `9bef1eed5f3d2701cd3e8de23f66e2c39fa16b82c5f90a8fa9bb7e651ee42b84`).
   - **Restore Proofs:** Verified restorable with `0` errors on both `wube_restore_final` (`0/37` table diffs, `13/13` financial matches) and `wube_status_clone` (`028–045` applied, `29/29` backend suites / `128/128` tests PASS).
   - **Cutover Gate Refresh:** Create one fresh pre-cutover `pg_dump -Fc` immediately before running `028–045` upon `GO PRODUCTION = YES`, plus one fresh post-cutover `pg_dump -Fc` right after verification.
2. **Clean External Source Archive:**
   - **Path:** `C:\Users\HP\wube_external_backups\wube_project_2026-12-12.zip` (`37,208,854` bytes, `567` entries, SHA-256 `b6415e474df3a7dda22cfe103d5b99b54e4e545c7cb6f6b946688cc3b5d0ef1b`, `0` `.env`, `.dump`, `node_modules`, `dist`, `.vscode`, secrets).

---

## 2. Failure Handling & Recovery Paths

1. **Per-Transaction Halt (`ON_ERROR_STOP=1`):** Each canonical migration `028–045` uses `BEGIN; ... COMMIT;`. Any failure rolls back the failing file and stops immediately. Preserve the exact SQLSTATE and error message.
2. **Forensic / Staging Restore:** Check `SELECT current_database(), current_user;` first and restore into disposable `wube_restore_final` or `wube_status_clone` before deciding remediation.
3. **Targeted Script Rollbacks (`030–041`):** Located in `backend/db/rollbacks/`; `042–045` require clean dump restore rather than partial DDL drops.
4. **Application Rollback:** Issue `SIGTERM` to Node (`backend/server.js` drains cleanup timer, HTTP listener, and PG pool cleanly) and restore the prior `frontend/dist/` bundle and matching backend commit.
