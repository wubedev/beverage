# Decisions Log

Decisions made during development that were not explicitly specified in the project spec.

## Phase 0 — Setup

| # | Decision | Rationale |
|---|----------|-----------|
| 1 | Use `PORT=5000` as default backend port | Standard Express convention, avoids conflict with Vite dev server on 5173 |
| 2 | Use `dotenv` for environment loading | Simplest `.env` loader for Node.js, no extra config needed |
| 3 | Migration files named `NNN_description.sql` | Numeric ordering ensures migrations run in the right sequence |
| 4 | Request ID via `crypto.randomUUID()` | Built into Node.js, no dependency needed |
| 5 | Log format: JSON lines to stdout | Easy to parse, redirect to file if needed, no log library required |
| 6 | CORS origin defaults to `http://localhost:5173` | Vite's default dev server port |
| 7 | Rate limit: 5 login attempts per 15 minutes per IP | Reasonable for a small business app |
| 8 | Error handler logs stack trace only in development | Avoids leaking internals in production |
