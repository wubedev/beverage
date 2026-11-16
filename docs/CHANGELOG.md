# Changelog

All notable changes and build outputs are documented here.

## Phase 0 — Setup

- Created folder structure per spec section 3
- Initialized backend with Express skeleton (port 5670)
- Created `.env.example` with all required variables
- Implemented error handling pattern (AppError, errorResponse, errorHandler, notFound)
- Created `migrate.js` script
- Server starts and returns 404 JSON for unknown routes

## Phase 1 — Auth

- Created migration 001_users_and_audit.sql (users, audit_log, app_settings)
- Auth service: login, register, getProfile, listUsers, updateUser
- Auth controller with Zod validation (email-based login)
- Auth routes with rate limiting (5/15min on login)
- JWT middleware — every request reloads user role from DB
- create-admin.js script (CLI args or interactive)
- Frontend: AuthContext, PrivateRoute, Login, Register, Unauthorized, 404 pages
- Layout: Header, Footer, MainLayout; Public pages: Home, About, Contact

**Gate: All 3 checks passed** (login→200+JWT, no-token→401, deactivated→401 proves DB reload)

## Phase 2 — Database

- Migration 002_core_schema.sql: 20 tables (categories, brands, products, product_price_history,
  delivery_rates, suppliers, supplier_categories, purchases, purchase_items, supplier_payments,
  stock_batches, stock_movements, damage_reports, alerts, retailers, sales, sale_items,
  sale_allocations, payments, carts, cart_items, stock_reservations, deliveries, reviews,
  chapa_transactions, expenses, owner_withdrawals, monthly_snapshots)
- Migration 003_views.sql: 19 views (v_sale_balance, v_retailer_debt, v_purchase_balance,
  v_supplier_debt, v_stock_by_batch, v_stock_by_product, v_expiring_batches, v_low_stock,
  v_stock_consistency, v_pos_catalog, v_sale_price_drift, v_sale_profit, v_product_profit,
  v_monthly_pnl, v_cash_flow, v_balance_snapshot, v_dashboard_kpis, v_daily_sales,
  v_sales_by_category, v_sales_heatmap)
- Migration 004_functions.sql: fn_allocate_fefo, complete_sale, void_sale, void_purchase,
  approve_damage, reserve_stock, release_expired_reservations, close_month
- All immutability triggers (audit_log, stock_movements, sale_allocations, monthly_snapshots)
- All business-rule constraints and triggers

**Gate: 68 of 68 checks passed**
```
PASS: T01–T68 (all constraints, triggers, functions, views verified)
══════════════════════════════════════
  68 of 68 checks passed
══════════════════════════════════════
```
