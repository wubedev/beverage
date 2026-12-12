# Wube Beverage — Backend API

Express API server for the Wube Beverage distribution system.

## Setup Instructions (Under 10 Steps)

1. **Copy configuration:**
   ```bash
   cp .env.example .env
   ```
2. **Set database credentials in `.env`:**
   ```env
   PORT=5670
   DATABASE_URL=postgresql://<db_user>:<db_password>@localhost:5432/wube_db
   DATABASE_URL_TEST=postgresql://<db_user>:<db_password>@localhost:5432/wube_db_test
   JWT_SECRET=your-secure-secret-key
   FRONTEND_ORIGIN=http://localhost:5174
   ```
3. **Install dependencies:**
   ```bash
   npm install
   ```
4. **Run database migrations:**
   ```bash
   node scripts/migrate.js
   ```
5. **Create the initial admin user:**
   ```bash
   node scripts/create-admin.js
   ```
6. **Start the API server (Port 5670):**
   ```bash
   npm start
   ```

## NPM Scripts

| Command | Purpose |
|---|---|
| `npm start` | Start production server on port 5670 |
| `npm run dev` | Start development server with reload |
| `npm run migrate` | Run SQL migrations on PostgreSQL |
| `npm run create-admin` | Interactive CLI to create admin user |
| `node tests/golden-month.test.js` | Run the golden month accounting test |

## Architecture & Conventions

- Raw PostgreSQL via `pg` pool — no ORMs.
- All monetary operations use `decimal.js` with 2-decimal precision.
- PostgreSQL functions/triggers enforce business invariants:
  - FEFO stock allocation (`complete_sale`)
  - Batch stock immutability
  - Approval-locked damage deduction (`approve_damage`)
  - Monthly snapshot closing (`close_month`)
- Role reload on every authenticated request.
- Ports: Server strictly runs on **5670** (CORS target: `http://localhost:5174`).
