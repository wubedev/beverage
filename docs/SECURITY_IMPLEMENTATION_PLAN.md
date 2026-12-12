# Wube Beverage — Security Implementation Plan (`Stage 1`)

**Audit Date:** 2026-12-07  
**Baseline Verified:** `wube_db_test` + `backend/` + `frontend/` (Backup verified at `backend/backups/phase2a_20261207_2135/wube_db_test_20261207_2135.dump`)

---

## 1. Security Findings Summary by Domain (`Stage 4 A–I`)

| Area | Current Posture | Gaps / Actions Planned | Requires DB / Pkg Approval? |
|---|---|---|---|
| **A. SQL Injection** | Parameterized PostgreSQL (`$1, $2...`) across services; `retailer.service.js` maps `sort_by` via allow-list. | Audit all query builders & `assistantTools.service.js`; verify strict allow-lists on `order`/`sort` and explicit `parseInt`/Zod checks on query params; add SQLi attack tests. | No (code + tests) |
| **B. XSS, CSP & CSV Injection** | Zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `frontend/src`. `AssistantPage.jsx` renders Markdown via React elements. `report.controller.js:exportCsv` escapes `= + \t \r @`. | Strengthen `exportCsv` for leading whitespace before formula triggers (`^\s*[=+\-@\t\r]`) while keeping plain signed numbers intact; configure explicit `helmet` CSP (`defaultSrc: ["'none'"]`, `frameAncestors: ["'none'"]`), `referrerPolicy`, `hsts` on backend API. | No (code + tests) |
| **C. API Auth & RBAC / IDOR** | Strong `authenticate` + `authorize(...)` + `retailer` / `driver` scoping; `auth.middleware` reloads DB role & `must_change_password`. | Audit any cross-role gaps (verify `product.controller` & `catalogue.controller`, disable dev-only helper exposure if any, enforce Staff ops-only `/api/reports/dashboard-summary`, preserve `GET /api/sales/:id` / `GET /api/online/orders/:id` isolation). | No (code + tests) |
| **D. Input Validation (Zod)** | Most POST/PUT bodies use `.strict()` Zod schemas. | Add `.strict()` to `productSchema`, `updateProductSchema`, `purchasePaymentSchema`, `salePaymentSchema`; add `.max()` collection caps (mitigating `zod` advisory `GHSA-mrhx-c7xc-m3w5`); add Zod query validation on `report`, `stock`, `expense`, `retailer`, `purchase`; strengthen URL validation (`safeImageUrlSchema`, `safeEvidenceUrlSchema`). | No (code + tests) |
| **E. Sessions, Lockout & Recovery** | `bcrypt` cost 12, HS256 `8h` JWT, `token_version`, `loginLimiter` (5/15m IP). | **Immediate safe code hardening:** increment `token_version` on user deactivation + audit `DEACTIVATE_USER`/`ACTIVATE_USER`; normalize `EMAIL_CONFLICT` (`409`); add Admin email field in `UsersPage.jsx`. **Pending DB/Pkg approval:** migration `042` (`failed_login_attempts`, `locked_until`, `email_verified`, `deactivated_*`, `account_security_tokens`) + `nodemailer` install + Forgot/Reset/Verify routes & UI. | **Partial** (`042` SQL & `nodemailer` need approval) |
| **F. Business & Financial Integrity** | DB transactions (`BEGIN/COMMIT/ROLLBACK`), `FOR UPDATE` locking, FEFO cost allocations, Chapa idempotency + HMAC webhook verification, dual payment ledgers. | Re-verify via automated security tests (tampered item prices/totals/costs, duplicate payments, cross-role profit/cash leaks, `CHAPA_MODE=test` enforcement). | No (tests) |
| **G. File & Upload Security** | No `multer` multipart upload endpoint exists; images/evidence use `http(s)` / `/assets/` URLs. | Add `backend/utils/uploadSecurity.js` (magic-byte file signature check for JPEG/PNG/WEBP/PDF, byte-size limit, safe sanitized UUID filenames, path traversal guard, outside-code storage path) + stricter URL validation on `image_url`/`evidence_url` + full unit tests. | No (code + tests) |
| **H. Configuration & Lint** | `.env` git-ignored; `errorResponse.js` hides stack traces & raw SQL internals on `500`. | Fix `backend/eslint.config.js` (`eslint` ESM syntax + Node 24 globals) so `npm run lint` passes cleanly (`0` errors) without disabling rules; add production-safe `SMTP_*` & `APP_BASE_URL` placeholders to `backend/.env.example`. | No (config + lint) |
| **I. Dependency Audit (`npm audit`)** | `backend`: `5` advisories (`2` moderate `glob`, `2` high `rimraf`/`zod`, `1` critical `tar` via `@mapbox/node-pre-gyp` build dep). `frontend`: `2` advisories (`1` moderate, `1` high on `react-router` 6.x). | Document exact packages & risk; mitigate via strict Zod `.max()` bounds & hardcoded internal `<Link>`/`navigate()` routes without blindly running breaking `npm audit fix --force` upgrades (`zod@4` / `react-router@7`) right before release. | No |

---

## 2. Execution Phasing

### Phase 1A — Proceed Immediately (Zero DB DDL / Zero New `npm` Packages)
1. **Backend & Frontend ESLint Hygiene:** Fix `backend/eslint.config.js` without suppressing security rules.
2. **Stage 2 Dashboard:** Implement `reportService.getDashboardSummary` + `GET /api/reports/dashboard-summary` (`admin`/`manager`/`staff` strict role filtering) + upgraded responsive `DashboardPage.jsx` + allow `staff` operational dashboard access.
3. **Stage 4 Safe Hardening:** Helmet explicit CSP/security headers (`server.js`), strict Zod schemas & query validation, URL/SSRF scheme checks, CSV formula injection hardening (`report.controller.js`), `uploadSecurity.js` validator module, `auth.service.js` deactivation `token_version` bump & `409` duplicate-email handling, `UsersPage.jsx` Admin email edit field.
4. **Stage 5 Security & Dashboard Tests:** Add `backend/tests/security-hardening-and-dashboard.test.js` covering SQLi, unexpected fields, `401`/`403`/IDOR, Dashboard role isolation (`admin`/`manager`/`staff`/`retailer`/`driver`), inactive user rejection, CSV formula escaping, upload signature/size/traversal validation, financial input tampering, and duplicate payment guards.

### Phase 1B — Prepared & Waiting for Approval (DB Schema + Package Prerequisite)
1. **Prepared Migration File (Not Executed Yet):** `backend/db/migrations/042_account_recovery_and_security.sql`
2. **Dependency Install Needed (Not Installed Yet):** `nodemailer` in `backend/`
3. Once approved, apply migration `042` **only** to `wube_db_test`, install `nodemailer`, wire `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/verify-email` (+ per-account lockout checks & frontend `/forgot-password` / `/reset-password` pages), and run full Stage 5/6 password recovery + security test verification using a mock/test transport.
