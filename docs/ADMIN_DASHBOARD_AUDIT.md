# Wube Beverage — Admin Dashboard Audit (`Stage 1`)

**Target Page:** `/admin` (`frontend/src/pages/admin/DashboardPage.jsx`)  
**Audit Date:** 2026-12-07  
**Mode:** Read-Only Verification (`wube_db_test`)

---

## 1. Current Implementation Inventory

### 1.1 Frontend
- **Routing (`frontend/src/App.jsx:54-63`):** `AdminIndexRoute` redirects `driver` to `/driver/dashboard`, redirects `staff` to `/admin/pos`, and renders `<DashboardPage />` inside `<PrivateRoute roles={['admin', 'manager']}>`.
- **Sidebar (`frontend/src/components/layout/AdminLayout.jsx:6`):** `📊 Dashboard` is visible only to `['admin', 'manager']`.
- **Page Component (`frontend/src/pages/admin/DashboardPage.jsx`, `155` lines):**
  - Calls only 3 legacy endpoints in parallel: `GET /api/reports/dashboard`, `GET /api/reports/daily-sales?limit=30`, `GET /api/reports/sales-by-category`.
  - Renders 8 monthly KPI cards (`Sales This Month`, `Revenue`, `Collections`, Admin-only `Available Cash`, `Outstanding`, `Low Stock`, `Expiring Soon`, `Inventory Value`) and 2 Recharts panels (`Daily Sales (Last 30 Days)` BarChart and `Sales by Category` PieChart).
  - Has a spinner and error retry card, plus `tabular-nums` currency formatting.

### 1.2 Backend API & Service Reuse
- `backend/routes/report.routes.js`:
  - Existing endpoints restricted to `authorize('admin', 'manager')`: `/overview`, `/sales-analytics`, `/financial-statement`, `/stock-analytics`, `/supplier-analytics`, `/dashboard`, `/daily-sales`, `/sales-by-category`, `/cash-flow` (`admin`), `/balance` (`admin`).
  - `report.service.js` already computes canonical `Africa/Addis_Ababa` period analytics (`today`, `yesterday`, `this_week`, `this_month`, `last_month`, `this_year`, `custom`), dual-ledger `sales` + `quick_sales` revenue/COGS, `expenses`, `damage_reports`, `owner_withdrawals`, `v_balance_snapshot`, `v_retailer_debt`, `v_stock_by_product`, `v_low_stock`, and period comparisons (`prev_gross_sales`).
- Existing operational services ready to reuse without duplicating business math:
  - `stock.service.js` (`getLowStock`, `getExpiringBatches`, `listDamageReports`, `getDamageSummary`, `getStockKpis`)
  - `purchase.service.js` / `sale.service.js` / `online.service.js` (`deliveries`, `sales`, `purchases`, `audit_log` recent operational feeds).

---

## 2. Identified Gaps vs. Stage 2 Business Requirements

| Area | Missing on Current `/admin` Dashboard | Reused Source Available |
|---|---|---|
| **Business Overview** | Missing **Today's Sales**, **Today's Purchases**, **Gross Profit**, **Net Profit**, and period filter (`Today`, `This Week`, `This Month`, `Last Month`) + period comparison (`% vs previous`). | `report.service.getOverviewAnalytics()` & `purchases` queries |
| **Inventory Overview** | Only shows two raw counts (`Low Stock`, `Expiring Soon`). Missing **low-stock item list**, **expiring batches list**, **recently reported damaged stock**, and **pending damage approvals**. | `stock.service` (`getLowStock`, `getExpiringBatches`, `getDamageSummary`, `listDamageReports`) |
| **Financial Overview** | Missing COGS, Expenses, Gross/Net Profit summary, and Admin-only Cash Flow breakdown (`cash_in`, `cash_out`, `net_cash_flow`). | `report.service.getFinancialStatement()` (with `includeOwnerCash` strictly `role === 'admin'`) |
| **Operations Feed** | Completely absent: no **recent purchases**, **recent sales**, **pending online orders**, **delivery status breakdown**, or **recent business activity (`audit_log`)**. | `sales`, `purchases`, `deliveries`, `audit_log` |
| **Quick Actions** | No quick navigation shortcuts (`New Purchase`, `Open POS`, `View Stock`, `View Reports`, `Manage Retailers`). | Existing routes `/admin/purchases`, `/admin/pos`, `/admin/stock`, `/admin/reports`, `/admin/retailers` |
| **Role-Based Dashboard (`Staff`)** | `staff` has no operational dashboard route (`/admin` redirects to `/admin/pos`) and no dedicated operations-only backend summary endpoint that strictly excludes all financial/cost/profit/debt figures. | New `GET /api/reports/dashboard-summary` (`authorize('admin', 'manager', 'staff')` with strict role projection) |
| **Visual Polish** | PieChart has no custom legend/label clarity on dark theme; lacks loading skeleton cards, clean iconography, comparison badges, and actionable drill-down links. | Existing Tailwind + Recharts stack |

---

## 3. Recommended Stage 2 Implementation (Zero Schema Changes Required)

1. Add **`reportService.getDashboardSummary({ role, period, from, to })`** + **`GET /api/reports/dashboard-summary`** (`authorize('admin', 'manager', 'staff')`):
   - **Strict Backend Role Enforcement (never frontend-only):**
     - `admin`: full business overview, profitability, expenses, debt, stock valuation, inventory risks, operations feeds, AND owner-only `available_cash`, `owner_withdrawals`, `cash_flow` summary.
     - `manager`: sales, purchases, P&L (`gross_profit`, `net_profit`, `cogs`, `expenses`), retailer debt, inventory valuation & risks, operations feeds; **omits/nulls** `available_cash`, `owner_withdrawals`, and `cash_flow`.
     - `staff`: **operations-only** counts & non-financial lists (today's sales count/units, today's purchases count, active SKUs, low stock list, expiring batches list, pending/recent damage quantities without financial loss, pending online orders, delivery status breakdown, recent non-financial activity, sales volume trends); **zero revenue, COGS, profit, expenses, debt, purchase cost, inventory valuation, or cash balance** returned over HTTP.
   - `retailer` and `driver` receive `403 FORBIDDEN`.
2. Upgrade **`DashboardPage.jsx`** + allow `staff` to open `/admin` (keeping `driver` → `/driver/dashboard` and `retailer` → `403`/storefront).
3. Keep all financial calculations 100% aligned with `report.service.js` (`Decimal` arithmetic, `Africa/Addis_Ababa` timezone, `sales + quick_sales`, excluding `voided` & reversed payments).
