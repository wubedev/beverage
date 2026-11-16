# Wube Beverage

A complete beverage distribution management system for an Ethiopian crate-based distributor.

## Features

- Purchase tracking with expiry dates
- FEFO (First Expired, First Out) stock management
- Admin-set pricing (cashier cannot override)
- Retailer credit and supplier debt tracking
- Business expenses separate from owner withdrawals
- Profit, cash flow, and stock reports
- Online store for approved retailers
- Chapa payment integration (test mode)
- Read-only AI assistant

## Tech Stack

- **Backend:** Node.js, Express, PostgreSQL, JWT, bcrypt, Zod
- **Frontend:** React, Vite, Tailwind CSS, Recharts
- **Currency:** Ethiopian Birr (ETB), NUMERIC(14,2)

## Quick Start

See [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for detailed setup instructions.

### Prerequisites

- Node.js 18+
- PostgreSQL 14+

### Setup

1. Clone the repository
2. Create databases:
   ```sql
   CREATE DATABASE wube_db;
   CREATE DATABASE wube_db_test;
   ```
3. Set up backend:
   ```bash
   cd backend
   cp .env.example .env
   # Edit .env with your database credentials
   npm install
   node scripts/migrate.js
   node scripts/create-admin.js
   npm start
   ```
4. Set up frontend:
   ```bash
   cd frontend
   cp .env.example .env
   npm install
   npm run dev
   ```
5. Open http://localhost:5173

## License

Private — All rights reserved.
