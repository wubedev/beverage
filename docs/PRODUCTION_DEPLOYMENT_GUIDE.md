# BeveraFlow (Wube Beverage) — Production Deployment Architecture & Guide

**Verified Against Source Files:** [backend/server.js](file:///c:/Users/HP/Downloads/wube/backend/server.js), [backend/conf/db.config.js](file:///c:/Users/HP/Downloads/wube/backend/conf/db.config.js), [backend/middleware/auth.middleware.js](file:///c:/Users/HP/Downloads/wube/backend/middleware/auth.middleware.js), [backend/utils/uploadSecurity.js](file:///c:/Users/HP/Downloads/wube/backend/utils/uploadSecurity.js), [frontend/vite.config.js](file:///c:/Users/HP/Downloads/wube/frontend/vite.config.js), [frontend/src/utils/tokenUtils.js](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/tokenUtils.js).

---

## 1. Runtime Architecture (Important Code Facts)

1. **API-Only Backend (`backend/server.js`):**
   - Express mounts API routes at **`/api`** and health check at **`GET /health`** (returning HTTP `200` JSON `{ success: true, data: { status: 'ok' } }`). Note: `/api/health` is **not** mounted and returns `404`.
   - `server.js` does **not** serve `frontend/dist/` via `express.static`. Production requires a web server or reverse proxy (Nginx, Caddy, Apache, or CDN/static host) serving the static `frontend/dist/` build and proxying `/api/*` + `/health` to the Node.js backend (or building the frontend with `VITE_API_URL=https://api.your-domain.example/api`).
   - Default listen port in `server.js` fallback is `5000`, while [backend/.env.example](file:///c:/Users/HP/Downloads/wube/backend/.env.example) and [frontend/vite.config.js](file:///c:/Users/HP/Downloads/wube/frontend/vite.config.js) proxy target **`PORT=5670`**. Ensure `PORT` matches your reverse-proxy upstream.

2. **Database Connection Pool (`backend/conf/db.config.js`):**
   - When `NODE_ENV !== 'test'`, connects strictly via **`DATABASE_URL`** (`DATABASE_URL_TEST` is read ONLY when `NODE_ENV === 'test'`).
   - `Pool({ max: 20, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 })`. Process exits cleanly with status `1` if `DATABASE_URL` or `JWT_SECRET` is missing on startup (`server.js:6-11`).
   - Logs connected DB name on boot (`[DB] Connected to database: ...`) without logging credentials.

3. **Security, Proxy & CORS Controls (`backend/server.js` & `auth.middleware.js`):**
   - **Proxy / HTTPS:** `app.set('trust proxy', 1)` is configured so client IP rate limits (`express-rate-limit`) resolve properly behind TLS reverse proxies. Terminate TLS (HTTPS) at Nginx/Caddy/load balancer before forwarding HTTP traffic to `127.0.0.1:5670`.
   - **Helmet Security Headers:** `x-powered-by` disabled; CSP `defaultSrc: ['none']`, `baseUri: ['none']`, `formAction: ['none']`, `frameAncestors: ['none']`; `referrerPolicy: 'strict-origin-when-cross-origin'`; `crossOriginResourcePolicy: 'same-origin'`.
   - **CORS:** In `NODE_ENV === 'production'`, rejects browser origins not listed in comma-separated `FRONTEND_ORIGIN` (`credentials: true`). Requests with no `Origin` header (Chapa webhooks, CLI/server-to-server) pass CORS and rely on HMAC/Basic-Auth or Bearer JWT checks.
   - **Authentication & RBAC (`auth.middleware.js`):** Verifies HS256 JWT against `JWT_SECRET`, reloads fresh user row (`role`, `is_active`, `must_change_password`, `token_version`), revokes prior tokens when password changes, and blocks `must_change_password = true` users from non-password-change endpoints (`403 PASSWORD_CHANGE_REQUIRED`).
   - **Rate Limiting (`express-rate-limit`):** Per-route limiters protect auth (`/login`, `/register`, `/verify-email`, `/resend-verification`, `/forgot-password`, `/reset-password*`, `/change-password`, `/users/:id/initiate-recovery`), AI assistant (`/api/assistant/*`), Chapa (`/api/chapa/*`), and online mutations (`/api/online/*`).
   - **Body Limits & Uploads (`uploadSecurity.js`):** `express.json({ limit: '1mb' })` captures `req.rawBody` for Chapa webhooks; product/stock image URLs pass `validateSafeExternalUrl()` (blocking private/loopback hosts in production while permitting `/assets/...`). No multipart `multer` file upload endpoint exists in `backend/`.
   - **Receipts:** Generated client-side in HTML/CSS via browser print (`@media print` `.printable-receipt` with Ethiopic Amharic + Latin font stack in [frontend/src/index.css](file:///c:/Users/HP/Downloads/wube/frontend/src/index.css)).

4. **Background Jobs & Known Operational Caveats:**
   - **Reservation Cleanup (`backend/jobs/reservationCleanup.js`):** Started automatically inside `server.js` (`startReservationCleanupJob()` every 5 minutes), voiding abandoned unpaid online orders older than 1 minute after reservation expiry while protecting confirmed/assigned/paid orders.
   - **Expiry Email Notifications (`backend/jobs/expiryNotifications.js`):** Not scheduled inside `server.js`. Must be invoked externally (e.g., daily cron / Task Scheduler) if automated email expiry warnings are desired (`SMTP_HOST` required).
   - **Graceful Shutdown Gap (`backend/server.js`):** `server.js` currently lacks `SIGTERM` / `SIGINT` listeners calling `server.close()`, `stopReservationCleanupJob()`, and `pool.end()`. Plan clean drain windows before process restarts.
   - **Startup Verification Status:** **Not started / Not deployed publicly** in this task.
