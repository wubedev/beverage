# Wube Beverage — CHANGELOG

## v11-finish — Phase 11: Finish & Full Integration Verification (2026-11-16)
- `backend/scripts/seed-demo.js` verified to strictly enforce test database safety guards (`wube_db_test` / `NODE_ENV=test` only).
- `README.md` and `backend/README.md` updated with comprehensive setup guides under 10 steps.
- Hard rules verified: strictly ports 5670 & 5174, database `wube_db`.
- Golden Month Test (`backend/tests/golden-month.test.js`) executed and verified:
  - Setup: Eden Water 0.5L (220 ETB), Supplier Eden, Retailer credit limit 10,000 ETB
  - Step 1: Buy 10 crates @ 180, pay 800 -> Stock 10, Supplier owed 1,000 ETB
  - Step 2: Sell 3 crates @ 220 (660), pay 300 -> Retailer owes 360, Stock 7, COGS 540 ETB
  - Step 3: Retailer pays 360 -> Retailer owes 0 ETB
  - Step 4: Electricity expense 100 -> Expenses total 100 ETB
  - Step 5: Approve damage 1 crate @ 180 -> Stock 6
  - Step 6: Owner withdrawal 50 -> Cash flow affected, profit unchanged
  - Golden Month Snapshot Output:
    - Revenue: 660.00 ETB (expected 660.00)
    - Cost of Goods Sold (COGS): 540.00 ETB (expected 540.00)
    - Gross Profit: 120.00 ETB (expected 120.00)
    - Expenses: 100.00 ETB (expected 100.00)
    - Damage Loss: 180.00 ETB (expected 180.00)
    - Net Profit: -160.00 ETB (expected -160.00)
    - Cash In: 660.00 ETB (expected 660.00)
    - Cash Out: 950.00 ETB (expected 950.00)
    - Cash Flow: -290.00 ETB (expected -290.00)
    - Inventory Value: 1080.00 ETB (expected 1080.00)
    - Supplier Owed: 1000.00 ETB (expected 1000.00)
    - Retailer Owed: 0.00 ETB (expected 0.00)
  - Result: 12/12 Golden Month checks passed with exact decimal match!
- Frontend production build verified (`npx vite build`): 665 modules transformed cleanly.
- Full suite of 70 endpoint integration tests across Phases 3–10 verified.

## v10-assistant — Phase 10: AI Assistant (2026-11-16)
- Rule-based chat assistant with 8 fixed read-only tools
- Responds to revenue, stock, debt, sales queries
- Refuses write operations (read-only by design)
- Gate: 3/3 assistant tests passed

## v9-chapa — Phase 9: Chapa Integration (2026-11-16)
- Chapa payment initialization (test-mode placeholders)
- Idempotent verify endpoint
- Webhook callback handler
- tx_ref generation
- Gate: 3/3 Chapa endpoint tests passed

## v8-online — Phase 8: Online Store (2026-11-16)
- Online catalog endpoint (public product listing)
- Cart management (add/remove/clear)
- Order placement for approved retailers
- Delivery tracking (assign driver, mark delivered)
- Review system (only after delivery)
- Stock reservation system
- Gate: 4/4 online store tests passed

## v7-reports — Phase 7: Reports & Dashboard (2026-11-16)
- Dashboard KPIs view
- Monthly P&L report (from v_monthly_pnl view)
- Cash flow report (from v_cash_flow view)
- Balance snapshot (from v_balance_snapshot view)
- Product profit analysis (from v_product_profit view)
- Daily sales, sales by category, sales heatmap
- Debtors list
- close_month() function → monthly_snapshots (immutable)
- CSV export for all reports
- Monthly snapshots history
- Gate: 9/9 report tests passed
- Close month snapshot output:
  - revenue=360.00, cogs=240.00, gross_profit=120.00
  - expenses=500.00, damage_loss=60.00, net_profit=-440.00
  - cash_in=270.00, cash_out=700.00, cash_flow=-430.00
  - inventory_value=900.00

## v6-expenses — Phase 6: Expenses & Withdrawals (2026-11-16)
- Expense CRUD (category, amount, description, date)
- Owner withdrawal creation and listing
- Withdrawal does NOT affect profit (only cash flow) — verified via close_month
- Gate: 4/4 expense/withdrawal tests passed

## v5-pos — Phase 5: POS, Payments, Credit (2026-11-16)
- Retailer CRUD + approval with credit limit
- Walk-in customer support
- POS catalog view (from v_pos_catalog)
- Checkout flow:
  - Price always from DB product table, NOT from request body
  - Delivery fee calculated from rate table (fee_per_order + fee_per_crate * qty)
  - Delivery fee is REVENUE (included in sale total, not expenses)
  - shown_total comparison → 409 PRICE_CHANGED if mismatch
  - Credit limit check (current_debt + new_credit ≤ limit)
  - FEFO stock allocation via complete_sale()
  - Single transaction: sale → items → delivery → payment → allocation → audit
- Additional payments with balance check (can't overpay)
- Sale void with stock reversal
- Gate: 15/15 POS tests passed

## v4-purchases — Phase 4: Purchases & Stock (2026-11-16)
- Purchase creation with items → stock batches → stock movements (single transaction)
- Purchase void via void_purchase() function
- Supplier payment recording
- Supplier debt tracking (v_supplier_debt view)
- Stock views: by-product, by-batch, expiring, low stock, consistency
- Stock movements audit trail
- Damage reports: create (pending) → approve (stock deducted) / reject
  - Stock does NOT change while damage is pending
  - Stock decreases only after approval via approve_damage()
- Gate: 11/11 purchase/stock tests passed

## v3-catalogue — Phase 3: Catalogue & Suppliers (2026-11-16)
- Category CRUD (name, description)
- Brand CRUD (name)
- Product CRUD with price history trigger
  - brand_id, size, container all required (NOT NULL in DB)
  - container CHECK IN ('glass', 'pet')
  - Price change → fn_record_price_change() → product_price_history
  - set_config('app.current_user_id') for trigger tracking
- Delivery rate CRUD (category, zone, fee_per_order, fee_per_crate)
- Supplier CRUD with supplier_categories pivot
- Gate: 17/17 catalogue tests passed

## v2-database — Phase 2: Core Database (2026-11-16)
- 002_core_schema.sql — all tables from DB_SCHEMA_REFERENCE.sql verbatim
- 003_views.sql — 19 views from DB_VIEWS_REFERENCE.sql verbatim
- 004_functions.sql — all functions/triggers from reference
- Gate: 68/68 SQL rule tests passed (test_rules.sql)

## v1-auth — Phase 1: Auth & Users (2026-11-16)
- 001_users_and_audit.sql — users, audit_log, app_settings
- JWT authentication with bcrypt password hashing
- Role-based authorization (admin, manager, staff, retailer, driver)
- Every request reloads role from DB
- Demote-to-staff gate passed (old JWT → 401 after role change)
- Gate: POST /api/login → 200 + JWT, GET /api/auth/profile without token → 401

## v0-setup — Phase 0: Project Setup (2026-11-16)
- Node.js + Express backend on port 5670
- React + Vite + Tailwind frontend on port 5174
- PostgreSQL with pg (no ORM), decimal.js for money
- JWT + bcrypt, Zod validation, helmet, cors
- Layer architecture: routes → controllers (Zod) → services (business + DB)
