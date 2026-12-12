# BeveraFlow (Wube Beverage ERP)

Full-stack beverage distribution operations, inventory (FEFO batch tracking), POS, online ordering, delivery dispatch, and profitability analysis platform.

## Architecture & Tech Stack

- **Frontend:** React 18, Vite 5, Tailwind CSS, React Router 7, Recharts, i18next (English & Amharic + Light/Dark themes)
- **Backend:** Node.js, Express 4, PostgreSQL (`pg`), JWT (`HS256`), bcrypt 6, Zod 4, Decimal.js, Helmet
- **CI / Hosting Blueprint:** GitHub Actions (`.github/workflows/ci.yml`) + Render (`render.yaml`: Static Site + Node Web Service + Managed PostgreSQL)

---

## Local Development Setup

1. **Clone repository:**
   ```bash
   git clone https://github.com/wubedev/beverage.git
   cd beverage
   ```

2. **Configure backend environment (`backend/.env`):**
   Copy [backend/.env.example](file:///c:/Users/HP/Downloads/wube/backend/.env.example) to `backend/.env` and provide local PostgreSQL credentials (`wube_db` / disposable test DB) and a random `JWT_SECRET`. Never commit `.env` files.

3. **Install dependencies:**
   ```bash
   npm --prefix backend ci
   npm --prefix frontend ci
   ```

4. **Start backend (`0.0.0.0:5670`) and frontend (`localhost:5174`):**
   ```bash
   npm --prefix backend start
   npm --prefix frontend run dev
   ```

---

## Automated Verification & CI

- **Backend tests (against isolated disposable PostgreSQL enforced by `testDbGuard.js`):**
  ```bash
  node --test --test-concurrency=1 backend/tests/*.test.js backend/tests/integration/*.test.js
  ```
- **Frontend unit & i18n parity tests:**
  ```bash
  node --test frontend/src/utils/*.test.mjs
  ```
- **Lint & production build:**
  ```bash
  npm --prefix backend run lint
  npm --prefix frontend run lint
  npm --prefix frontend run build
  ```

---

## Documentation Index

- Cloud Deployment Guide: [docs/RENDER_CLOUD_DEPLOYMENT_GUIDE.md](file:///c:/Users/HP/Downloads/wube/docs/RENDER_CLOUD_DEPLOYMENT_GUIDE.md)
- Render Blueprint: [render.yaml](file:///c:/Users/HP/Downloads/wube/render.yaml)
- Production Env Template: [backend/.env.production.example](file:///c:/Users/HP/Downloads/wube/backend/.env.production.example)
- Hosting & Operations Runbook: [docs/WUBE_DEPLOYMENT_RUNBOOK.md](file:///c:/Users/HP/Downloads/wube/docs/WUBE_DEPLOYMENT_RUNBOOK.md)
- Production DB Migration Plan: [docs/WUBE_PRODUCTION_MIGRATION_PLAN.md](file:///c:/Users/HP/Downloads/wube/docs/WUBE_PRODUCTION_MIGRATION_PLAN.md)
- Rollback & Recovery Plan: [docs/WUBE_ROLLBACK_AND_RECOVERY_PLAN.md](file:///c:/Users/HP/Downloads/wube/docs/WUBE_ROLLBACK_AND_RECOVERY_PLAN.md)
- Security Audit: [docs/WUBE_SECURITY_AUDIT.md](file:///c:/Users/HP/Downloads/wube/docs/WUBE_SECURITY_AUDIT.md)
