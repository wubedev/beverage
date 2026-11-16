# Wube Beverage

Complete beverage distribution management system for Ethiopian crate-based beverage distributors.

## Features

- **Catalogue & Pricing**: Category, brand, product management with price history tracking; strict DB-enforced prices (cashiers cannot override).
- **Purchases & Suppliers**: Supplier debt tracking, purchase orders with item expiry dates, immutable purchase batches.
- **Stock Management & FEFO**: Stock tracking by product and batch, First-Expired First-Out (FEFO) allocation on sales, damage reporting with approval workflow.
- **Point of Sale (POS)**: POS checkout flow with real-time stock allocation, delivery fee calculations as revenue, credit limits for approved retailers.
- **Financial Tracking**: Separate business expenses from owner withdrawals (withdrawals do not affect net profit), monthly P&L, cash flow, and balance sheet reports.
- **Online Store**: Ordering portal for approved retailers, cart management, delivery dispatch, and post-delivery review system.
- **Chapa Payment**: Integration for digital payments (test mode placeholders with idempotent callbacks).
- **AI Assistant**: Fixed 8-tool read-only querying interface (P&L, stock, expiring, debt, top products, cash flow, balance, KPIs) with rule-based fallback.

## Quick Setup (Under 10 Steps)

1. **Clone & enter project directory:**
   ```bash
   git clone <repo-url> wube
   cd wube
   ```

2. **Configure backend environment (`backend/.env`):**
   ```env
   PORT=5670
   DATABASE_URL=postgresql://wube_user:wube123@localhost:5432/wube_db
   DATABASE_URL_TEST=postgresql://wube_user:wube123@localhost:5432/wube_db_test
   JWT_SECRET=your-secure-jwt-secret
   FRONTEND_ORIGIN=http://localhost:5174
   ```

3. **Install backend dependencies:**
   ```bash
   cd backend
   npm install
   ```

4. **Run database migrations:**
   ```bash
   node scripts/migrate.js
   ```

5. **Create initial admin user:**
   ```bash
   node scripts/create-admin.js
   ```

6. **Start backend API server (port 5670):**
   ```bash
   npm start
   ```

7. **Configure frontend environment (`frontend/.env`):**
   ```env
   VITE_API_URL=http://localhost:5670/api
   ```

8. **Install frontend dependencies & start dev server (port 5174):**
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```

9. **Open the application:**
   Navigate to `http://localhost:5174` in your browser. Log in with your admin credentials.

## Running Tests

- **All Phase Gates (Phases 3–10):**
  ```bash
  cd backend
  node ../scratch/test-phases.js
  node ../scratch/test-phases-8-10.js
  ```
- **Golden Month Test (Section 10 Verification):**
  ```bash
  cd backend
  node tests/golden-month.test.js
  ```
- **Database Rules Test (68 checks):**
  ```bash
  cd backend
  psql -U wube_user -d wube_db_test -f db/tests/test_rules.sql
  ```

## Tech Stack & Architecture

- **Backend:** Node.js, Express, PostgreSQL (`pg`), JWT, bcrypt, Zod, Decimal.js.
- **Frontend:** React 18, Vite, Tailwind CSS, React Router v6, Recharts.
- **Ports:** Backend on `5670`, Frontend on `5174`.
- **Currency:** Ethiopian Birr (ETB), `NUMERIC(14,2)` precision.
