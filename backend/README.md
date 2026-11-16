# Wube Beverage — Backend

Express API server for the Wube Beverage distribution system.

## Setup

```bash
cp .env.example .env
# Edit .env with your PostgreSQL credentials and JWT secret
npm install
node scripts/migrate.js
node scripts/create-admin.js
npm start
```

## Scripts

| Command | Purpose |
|---------|---------|
| `npm start` | Start the server |
| `npm run dev` | Start with file watching |
| `npm run migrate` | Run database migrations |
| `npm run create-admin` | Create the first admin user |
| `npm run seed` | Seed demo data (test DB only) |
| `npm test` | Run integration tests |
| `npm run test:db` | Run database rule tests |

## Environment Variables

See `.env.example` for all required variables.
