# Wube Beverage — Gemini AI Business Assistant Implementation Report

**Date:** 2026-12-02  
**Environment:** Development (`wube_db_test`, `NODE_ENV=test`, Backend port `5670`, Frontend port `5174`)  
**Production Database (`wube_db`):** Untouched (read-only verification: `{ db: 'wube_db', sales: 1, products: 9 }`, `PROD_033_COL: 0`)

---

## 1. Architecture Implemented

```text
React Frontend (/admin/assistant)
  └─▶ Express API (/api/assistant/tools, /run, /chat)
        ├─▶ JWT Authentication + Role Authorization (admin | manager | staff)
        ├─▶ Rate Limiter (30 req/min per user) + Zod Input Validation
        └─▶ Gemini Orchestrator (@google/genai v3.6.1, gemini-3.5-flash-lite)
              ├─▶ Function Calling Loop (max 5 iterations, 25s timeout)
              └─▶ 20 Approved Read-Only Tools (ROLE_TOOL_ALLOWLIST + Zod args)
                    ├─▶ Canonical ERP Services (report, stock, expense, withdrawal)
                    └─▶ PostgreSQL READ ONLY Transactions (BEGIN READ ONLY) on wube_db_test
```

- **Strict Read-Only Guarantee:** Gemini never receives DB credentials, never generates SQL, and can only invoke validated read-only tools. Every direct AI SQL query executes inside `BEGIN READ ONLY` (PostgreSQL rejects any write with SQLSTATE `25006`).
- **Prompt-Injection Hardening:** System instructions forbid executing writes, revealing secrets/keys, or extrapolating unreturned figures, and all returned rows are capped (`<= 25` rows) and stripped of sensitive PII.

---

## 2. Files Created & Modified

### Backend
- [backend/package.json](backend/package.json) — Installed `@google/genai` (`^3.6.1`) compatible with Node.js `v24.11.0`.
- [backend/.env](backend/.env) — Configured `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_TIMEOUT_MS=25000`, `GEMINI_MAX_TOOL_ITERATIONS=5` (using existing `GEMINI_API_KEY`; key is never logged or exposed).
- [backend/services/assistantForecast.service.js](backend/services/assistantForecast.service.js) — Read-only `BEGIN READ ONLY` query runner (`readOnlyQuery`) and `decimal.js`-backed statistical forecasting (`forecastDemand`, `forecastExpiryRisk`, `forecastFinancials`, `analyzeRetailerPaymentRisk`).
- [backend/services/assistantTools.service.js](backend/services/assistantTools.service.js) — 20 Zod-validated read-only tools, `ROLE_TOOL_ALLOWLIST`, and Gemini `functionDeclarations`.
- [backend/services/assistant.service.js](backend/services/assistant.service.js) — Real `@google/genai` multi-turn function-calling orchestrator, timeout handling, token usage tracking, and structured chart/table artifact builder.
- [backend/controllers/assistant.controller.js](backend/controllers/assistant.controller.js) — Zod request validation (`message` max 2000 chars, `history` max 20 turns).
- [backend/routes/assistant.routes.js](backend/routes/assistant.routes.js) — `authenticate`, `authorize('admin', 'manager', 'staff')`, and per-user `rateLimit` (`30` requests/min).
- [backend/tests/gemini-assistant.test.js](backend/tests/gemini-assistant.test.js) — Automated integration tests covering live Gemini connection, multi-tool calls, follow-ups, RBAC, prompt injection, error/timeout handling, forecasts, and `25006` read-only DB enforcement.

### Frontend
- [frontend/src/pages/admin/AssistantPage.jsx](frontend/src/pages/admin/AssistantPage.jsx) — Upgraded in-place with Gemini status badge, role-aware quick prompts, `localStorage` conversation history, New/Clear Conversation, Error & Retry, and authorized backend-driven charts (`bar`, `grouped_bar`) & tables.
- [frontend/src/services/api.service.js](frontend/src/services/api.service.js) — Updated `assistantChat(message, history)` to pass conversation history.
- [frontend/src/components/layout/AdminLayout.jsx](frontend/src/components/layout/AdminLayout.jsx) & [frontend/src/App.jsx](frontend/src/App.jsx) — Added `/admin/assistant` sidebar link and route guard (`admin`, `manager`, `staff`).

---

## 3. Gemini Model & SDK Version
- **SDK:** `@google/genai` `3.6.1` (Node.js `v24.11.0`)
- **Model:** `gemini-3.5-flash-lite` (verified live against `process.env.GEMINI_API_KEY`; `gemini-2.5-flash` returned `404 NOT_FOUND` for this API key and was replaced with `gemini-3.5-flash-lite`)

---

## 4. Available AI Tools (20 Read-Only Tools)
1. `get_business_overview`
2. `get_sales_summary`
3. `compare_sales_periods`
4. `get_monthly_profitability`
5. `get_top_products`
6. `get_slow_moving_products`
7. `get_purchase_summary`
8. `get_supplier_balances`
9. `get_inventory_summary`
10. `get_low_stock_products`
11. `get_expiring_stock`
12. `get_damage_summary`
13. `get_retailer_debts`
14. `get_expense_breakdown`
15. `get_owner_withdrawals` *(Admin only)*
16. `get_cash_flow` *(Admin only)*
17. `get_online_order_summary`
18. `get_payment_summary`
19. `get_business_balance` *(Admin only)*
20. `get_financial_forecast`

---

## 5. Database Permissions & Role Access Matrix

### Database Layer
- Pre-change backup created: `wube_db_test_backup_pre034.sql`.
- The configured PostgreSQL application user does not have `CREATEROLE` (`42501: Only roles with the CREATEROLE attribute may create roles`), so a separate DB-level role (`wube_ai_readonly`) was not created by the app user. Instead, every AI tool query runs inside a PostgreSQL **`BEGIN READ ONLY`** transaction, which enforces read-only execution at the database engine level (`25006`).

### Role Access Matrix
| Role | `/api/assistant/*` | Permitted Tools | Restricted Data |
|---|---|---|---|
| **Admin** | Allowed | All **20** tools | None (read-only) |
| **Manager** | Allowed | **17** tools | Blocked from `get_owner_withdrawals`, `get_cash_flow`, `get_business_balance`, and cash-flow forecast |
| **Staff** | Allowed | **5** operational tools (`get_inventory_summary`, `get_low_stock_products`, `get_expiring_stock`, `get_damage_summary`, `get_online_order_summary`) | Blocked from all financial, profit, P&L, cost/valuation, expense, withdrawal, debt, and forecast tools |
| **Retailer** | `403 FORBIDDEN` | None | All internal AI endpoints blocked |
| **Driver** | `403 FORBIDDEN` | None | All internal AI endpoints blocked |

---

## 6. Forecasting Methods & Limitations
- **Demand & Stockout Forecast (`forecastDemand`):** Uses trailing completed sales velocity (`units_sold / lookback_days`) against non-expired unreserved `v_pos_catalog` stock using `decimal.js`. Returns `insufficient_data` if fewer than 2 completed sales or 2 active selling days exist.
- **Expiry Risk (`forecastExpiryRisk`):** Compares `stock_batches.quantity_on_hand` and `days_to_expiry` against trailing 30-day velocity to estimate `at_risk_quantity` and `at_risk_value_etb`.
- **Financial & Cash-Flow Forecast (`forecastFinancials`):** Uses historical monthly averages from canonical `v_monthly_pnl` and `v_cash_flow` (migration `033`). Explicitly labels outputs as **estimates** with `confidence`, `assumptions`, and `limitations` (e.g., partial-month skew and lack of seasonality modeling).
- **Retailer Payment Risk (`analyzeRetailerPaymentRisk`):** Flags high credit-limit utilization (`>= 90%`) or `>= 30` days since last payment; strictly read-only.

---

## 7. Verification & Test Results
- **Backend Test Suites (`node --test --test-concurrency=1` on `wube_db_test`):** **25 / 25 PASS, 0 FAIL, 0 SKIPPED** across all **9** suites:
  - `gemini-assistant.test.js` (**4 / 4 PASS** — RBAC matrix, Zod arg validation, `reportService` financial match, forecasting + `insufficient_data`, `BEGIN READ ONLY` `25006` write block, missing/invalid key & timeout `503`/`504`, live Gemini single/multi-tool & follow-up conversation, prompt-injection defense)
  - `pre-gemini-readiness.test.js` (**3 / 3 PASS**)
  - `catalogue-extensibility.test.js` (**3 / 3 PASS**)
  - `phase1-purchase-supplier.test.js` (**3 / 3 PASS**)
  - `products-availability.test.js` (**2 / 2 PASS**)
  - `chapa-v2-contract.test.js` (**3 / 3 PASS**)
  - `online-concurrency-financial.test.js` (**3 / 3 PASS**)
  - `online-security-rbac.test.js` (**2 / 2 PASS**)
  - `task2-cart-address.test.js` (**2 / 2 PASS**)
- **Frontend Production Build (`npm --prefix frontend run build`):** **PASS** (`✓ 696 modules transformed`, `✓ built in 15.97s`, exit code `0`).
- **Production Database Safety (`wube_db`):** Verified untouched (`{ db: 'wube_db', sales: 1, products: 9 }`, `PROD_033_COL: 0`).

---

## 8. Remaining Limitations
1. **Separate DB Role (`wube_ai_readonly`):** Requires a PostgreSQL superuser or `CREATEROLE` DBA account to create `wube_ai_readonly` if DB-level role isolation is desired in production; currently enforced via `BEGIN READ ONLY` transactions and parameterized queries.
2. **Non-Streaming Responses:** `AssistantPage` uses standard request/response `POST /api/assistant/chat` (with loading indicator, multi-turn history, retry, charts, and tables) rather than SSE token streaming, ensuring reliable multi-step tool-calling and structured chart/table extraction.
3. **Browser UI Walkthrough:** Verified via `vite build` and backend API integration tests; interactive browser walkthrough on `http://localhost:5174/admin/assistant` as Admin was not executed in this turn.
