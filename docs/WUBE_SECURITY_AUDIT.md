# BeveraFlow (Wube Beverage) — Security Audit & Remediation Report

**Closure Date:** 2026-12-12 (Post-Upgrade Final Launch Preparation)  
**Runtime Security Status:** **CLEAR (`0` Backend Vulnerabilities; `0` Frontend Runtime Vulnerabilities)** *(Remaining items are `vite`/`esbuild` dev/build tooling only and manual local Stitch credential rotation).*

---

## 1. Completed Dependency Security Upgrades (`npm audit` Closure)

Instead of blind `npm audit fix`, each advisory was audited against actual usage and resolved cleanly:

| Package | Old Version | Upgraded To | Scope & Compatibility Remediation | Post-Upgrade `npm audit` Status |
|---|---|---|---|---|
| `cross-spawn` (backend & frontend) | `7.0.6` | Patched transitive (`eslint`) | Dev/lint subprocess wrapper only; non-breaking update tested cleanly with ESLint. | **Resolved (`0` Critical)** |
| `zod` (backend) | `^3.23.8` (`3.25.76`) | **`^4.6.7`** | Audited all `16` backend files (`15` controllers + `assistantTools.service.js`); updated `err.errors` -> `(err.issues \|\| err.errors \|\| [])` and `z.record(z.any())` -> `z.record(z.string(), z.any())`. Verified with `29/29` backend suites (`128/128` tests). | **Resolved (`0` High Runtime)** |
| `bcrypt` + `tar` + `@mapbox/node-pre-gyp` (backend) | `^5.1.1` | **`^6.0.0`** | Verified all `bcrypt.hash` / `bcrypt.compare` call sites (`auth.service.js`, `online.service.js`); verified password login & recovery (`16/16` security tests + `29/29` backend suites). | **Resolved (`0` Critical / `0` High Install)** |
| `react-router-dom` (frontend) | `^6.26.2` (`6.30.6`) | **`^7.18.7`** | Audited all `35` frontend router imports; verified clean compatibility across `vite build` (`749` modules), ESLint (`0` errors), and `35/35` frontend tests. | **Resolved (`0` High Runtime)** |
| `vite` / `esbuild` (frontend) | `^5.4.8` (`5.4.21`) | **Deferred (`vite@^8.4.2` SemVer Major)** | **Build / Dev-server tooling ONLY** — absent from static `frontend/dist/` runtime assets served in production (`Nginx`/`Caddy`). | **2 Dev/Build Advisories (`vite:high`, `esbuild:moderate`) — Zero Prod Runtime Exposure** |

### Exact Post-Upgrade `npm audit --json` Counts
- **Backend (`backend/`):** `{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}` (**`0` vulnerabilities**)
- **Frontend (`frontend/`):** `{"info":0,"low":0,"moderate":1,"high":1,"critical":0,"total":2}` (`esbuild:moderate`, `vite:high` — both build/dev-only, never shipped to production browser runtime)

---

## 2. Credential, Git & Archive Hygiene

- **Git & Templates (`PASS`):** `0` `.env`, `*.dump`, `backups/`, or `.vscode/mcp.json` tracked or in Git commit history. `test_data.sql:46`, `README.md:27-28`, and `backend/README.md:14-15` sanitized (`TEMPLATE_SECRET_HITS=0` across `backend/.env.example`, `backend/.env.production.example`, and `frontend/.env.example`).
- **External Archive (`C:\Users\HP\wube_external_backups\wube_project_2026-12-12.zip`, `PASS`):** Preserved untouched (`37,208,854` bytes, `567` entries, SHA-256 `b6415e474df3a7dda22cfe103d5b99b54e4e545c7cb6f6b946688cc3b5d0ef1b`; `0` `.env`, `.dump`, `node_modules`, `dist`, `.vscode`, secrets). Generate a fresh release archive after cutover when shipping the upgraded `package.json`/`package-lock.json` lockfiles.
- **Manual Owner Stitch Credential Rotation (`.vscode/mcp.json:7`, Required Before Launch):**
  1. Sign in to Google Cloud / Stitch console, revoke the existing Stitch MCP key, and generate a replacement key (or disable Stitch MCP if prototyping is finished).
  2. Replace only the credential locally inside ignored `.vscode/mcp.json` (never print, commit, or package onto production servers).
  3. Restart VS Code / Antigravity to clear cached credentials.

---

## 3. Verified Production Runtime Security Controls (`wube_rehearsal`, `NODE_ENV=production`)

- `X-Powered-By` disabled (`null`); Helmet `Content-Security-Policy` enabled (`has_csp: true`).
- Protected API routes return `401` unauthenticated (`GET /api/reports/overview`); HS256 JWT (`8h`) + `token_version` revocation + 5-failure/15-min lockout (`bcrypt@6` cost `12`).
- Foreign `Origin: https://evil.example` refused by strict production CORS (`access-control-allow-origin: null`); `https://app.beveraflow.example` allowed (`200`).
