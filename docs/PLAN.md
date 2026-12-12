# Wube Beverage — System Plan

## Overview

Wube Beverage is an internal ERP for a beverage distribution business. It manages purchasing from suppliers, stock, sales to retailers, credit ledgers, expenses, deliveries, and reports. Admins and managers operate through a React SPA; a PostgreSQL database enforces all money and stock rules.

## Architecture

| Layer | Technology |
|---|---|
| Backend API | Node.js 20, Express 5, `pg` driver |
| Database | PostgreSQL 15 — all money/stock logic lives here |
| Frontend | React 18, Vite 5, Tailwind CSS 3, React Router 6 |
| Auth | JWT (HS256), role in payload: `admin`, `manager`, `staff`, `retailer` |
| Config | `backend/.env` — `DATABASE_URL`, `JWT_SECRET` |

## Authoritative DB Objects

### Views (read-only, never computed in JS)
| View | Purpose |
|---|---|
| `v_sale_balance` | Per-sale total, paid, balance, status |
| `v_retailer_debt` | Per-retailer total outstanding debt + credit limit |
| `v_purchase_balance` | Per-purchase total, paid, balance |
| `v_supplier_debt` | Per-supplier outstanding debt |

### Functions (all money/stock mutations go through these)
| Function | Returns | Purpose |
|---|---|---|
| `create_sale_with_payment(...)` | `sale_id` | Create sale + first payment atomically, run FEFO stock allocation |
| `complete_sale(sale_id)` | `void` | FEFO stock allocation for an existing pending sale |
| `record_purchase(...)` | `purchase_id` | Create purchase + stock batches + optional payment atomically |
| `pay_supplier(...)` | `numeric` | Record supplier payment, refuse overpayment |
| `receive_payment(...)` | `numeric` | Allocate retailer payment to oldest open sales |

## Principles

1. **Money computed in DB only.** Views and functions own all arithmetic. The browser displays values from the API; it never adds or subtracts money.
2. **Atomic transactions.** A sale and its first payment are saved in one `create_sale_with_payment` call. A purchase and its stock entries are saved in one `record_purchase` call. Never two separate requests.
3. **Walk-in pays in full.** `create_sale_with_payment` with `p_retailer_id = NULL` maps to the Walk-in Customer account and enforces `amount_paid = total`.
4. **Credit for approved retailers only.** The function checks `is_approved = true` and `(existing_debt + new_balance) <= credit_limit`.
5. **Immutable audit trail.** `audit_log`, `stock_movements`, and `purchase_items` have no-update/no-delete triggers.

## Schema Files

| File | Content |
|---|---|
| `backend/db/migrations/002_core_schema.sql` | Tables: sales, purchases, payments, suppliers, retailers, stock, etc. |
| `backend/db/migrations/003_views.sql` | v_sale_balance, v_retailer_debt, v_purchase_balance, v_supplier_debt |
| `backend/db/migrations/004_functions.sql` | complete_sale, fn_allocate_fefo, triggers |
| `backend/db/migrations/012_db_functions.sql` | record_purchase, pay_supplier, receive_payment, create_sale_with_payment |

## Admin Ledgers

1. **Sales** — POS create sales with payment; list shows balance per sale.
2. **Purchases** — Create purchases with payment; list shows balance per purchase.
3. **Retailers** — Account ledger: debt, credit limit, receive payments.
4. **Suppliers** — Account ledger: outstanding, pay supplier.
5. **Reports** — Dashboard KPIs, monthly P&L, cash flow, debtors from views.
