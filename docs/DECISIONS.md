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

## Post-Phase Specs Preserved (Archived from Legacy `.kiro/specs/`)

### Supplier Detail Page & Analytics (`supplier-detail-page`)
- **Text-Based Quick-Purchase Matching:** `quick_purchases.supplier_name` matches `suppliers.name` using exact case-sensitive text comparison alongside `purchases.supplier_id` FK lookups, avoiding risky retroactive schema changes.
- **Single-Endpoint Aggregation & Server-Side Math:** `GET /api/suppliers/:id/analytics` returns supplier profile, combined formal + quick purchase history, payment records, payment method breakdowns (`total_paid_cash`, `total_paid_bank`, `total_paid_mobile`), and `outstanding_debt` calculated in SQL (`(formal completed purchases + quick purchases) - supplier_payments`, excluding `voided` purchases; negative debt represents valid overpayment).
- **Reuse Payment Ledger:** Supplier payments continue writing through `supplier_payments` via the existing payment pipeline (`SupplierDetailPage.jsx`, `SupplierInfoCard.jsx`, `FinancialSummaryCard.jsx`, `PaymentMethodBreakdownCard.jsx`, `PurchaseHistoryTable.jsx`).

### Online Ordering, Chapa v2 & Delivery (`online-ordering-chapa-delivery`)
- Full audited technical decisions, Chapa v2 integration contracts, FEFO stock reservation concurrency rules, and delivery lifecycle architecture are preserved in `ANTIGRAVITY_ONLINE_ORDERING_SPEC_REVIEW.md`, `WUBE_ORDERING_IMPLEMENTATION_REPORT.md`, and `WUBE_CHAPA_SANDBOX_FINAL_ACCEPTANCE_REPORT.md`.

