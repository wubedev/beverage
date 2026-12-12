# Wube Beverage — Project Final

## Feature List (Admin Panel)

| Page | Route | Roles |
|---|---|---|
| Dashboard | `/admin` | all |
| POS / Sales | `/admin/pos`, `/admin/sales` | all |
| Purchases | `/admin/purchases` | admin, manager |
| Stock | `/admin/stock` | all |
| Products | `/admin/products` | admin, manager |
| Suppliers | `/admin/suppliers`, `/admin/suppliers/:id` | admin, manager |
| Retailers | `/admin/retailers`, `/admin/retailers/:id` | admin, manager |
| Expenses | `/admin/expenses` | admin, manager |
| Withdrawals | `/admin/withdrawals` | admin |
| Reports | `/admin/reports` | admin, manager |
| Delivery Rates | `/admin/delivery-rates` | admin |
| Damages | `/admin/damages` | admin, manager |
| Deliveries | `/admin/deliveries` | admin, manager |
| Users | `/admin/users` | admin |
| Assistant | `/admin/assistant` | admin, manager |

## Page Descriptions

**Dashboard.** KPIs from `/api/reports/dashboard`: today's revenue, open debt, low-stock count, expense total. All numbers come from DB views.

**POS (Sales).** User picks a customer (walk-in or approved retailer), adds line items, sets amount paid. Calls `create_sale_with_payment` once. Walk-in is locked to full payment. Credit retailers see debt, limit, and available credit inline.

**Sales list.** Shows each sale's total, paid, balance from `v_sale_balance`. Admin can void with a reason.

**Purchases.** User picks a supplier, adds purchase lines (product, qty, cost, expiry), sets amount paid. Calls `record_purchase` once. No separate "Pay now" on this page — that belongs on the Supplier detail page.

**Stock.** Stock by product and by batch. Expiring-soon and low-stock alerts. Read-only; stock changes only via purchases/sales/damages.

**Suppliers list.** Table of suppliers with outstanding balance from `v_supplier_debt`. Each name links to Supplier detail.

**Supplier detail (`/admin/suppliers/:id`).** Summary cards (total spent, paid, outstanding). Purchase history table. Payment history. "Pay Supplier" action calls `pay_supplier` — refuses overpayment.

**Retailers list.** Table of retailers with debt and credit limit from `v_retailer_debt`. Approve action sets credit limit (admin only). Each name links to Retailer detail.

**Retailer detail (`/admin/retailers/:id`).** Summary: total sold, paid, debt, credit limit, available credit. Sales table from `v_sale_balance`. Payments table. "Receive Payment" action calls `receive_payment` — allocates to oldest open sales, refuses overpayment.

**Expenses / Withdrawals.** CRUD for operational costs and cash withdrawals. Used in P&L.

**Reports.** Monthly P&L, cash flow, sale profit, top products, debtors — all from API endpoints backed by DB views and aggregations.

**Delivery Rates.** Per-category, per-zone fee table. Used by `create_sale_with_payment` for owner-delivery fee.

**Damages.** Record stock damage against a batch. Approved by admin; reduces `quantity_on_hand`.

**Deliveries.** Track owner-delivery runs linked to sales.

**Users.** Admin manages staff and retailer accounts.

## Data Flow

```
Suppliers
   │
   ▼ record_purchase()
Purchases ──► stock_batches ──► stock_movements
                   │
                   ▼ fn_allocate_fefo() (via complete_sale)
              Sale allocations
                   │
                   ▼ create_sale_with_payment()
Sales ──────────────────────────────► Retailers
   │                                      │
   ▼ v_sale_balance                       ▼ v_retailer_debt
payments ◄─────── receive_payment() ──────┘
```

## Roles and Permissions

| Role | Capabilities |
|---|---|
| `admin` | Full access; approve retailers; void sales/purchases; manage users |
| `manager` | Sales, purchases, suppliers, retailers, reports; cannot manage users or void |
| `staff` | POS (create sales), view stock, view own sales |
| `retailer` | Online store, cart, orders, own account only |

## Testing Conventions

- **Never** run destructive tests against `wube_db` (production DB).
- All automated and manual SQL tests run on `wube_db` only (same server, isolated DB).
- Backend unit/integration tests use the test DB via `DATABASE_URL_TEST` in `backend/.env`.
- DB functions are tested by running SQL blocks wrapped in `BEGIN; ... ROLLBACK;` to avoid side effects.
- Frontend build check: `cd frontend && npm run build` must exit 0 with no TypeScript errors.
- API smoke tests: use `backend/tests/` Jest suite or manual `curl` against the dev server.
