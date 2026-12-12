# Wube Beverage Documentation & UML Verification Report

## 1. Inspected Artifacts (Source of Truth — Read-Only)
- **Existing Documentation Reviewed:** `docs/uml_and_ui_documentation/WUBE_SYSTEM_ANALYSIS_AND_UI_DESIGN.md`, `WUBE_DOCUMENTATION_GAP_ANALYSIS.md`, `VERIFICATION_REPORT.md`, and all `.puml` files under `docs/uml_and_ui_documentation/diagrams/`.
- **Frontend Verified:** `frontend/src/App.jsx`, `main.jsx`, `tailwind.config.js`, `index.css`, `services/api.service.js`, `services/auth.service.js`, `components/layout/*`, `components/admin/*`, `components/DynamicPurchaseForm.jsx`, `components/PurchaseSaleForm.jsx`, and all pages under `pages/`, `pages/admin/`, `pages/customer/`, and `pages/driver/`.
- **Backend Verified:** `backend/server.js`, `backend/middleware/auth.middleware.js`, all 15 route modules (`backend/routes/*.js`), controllers & services (`auth`, `catalogue`, `product`, `supplier`, `purchase`, `stock`, `stockAvailability`, `retailer`, `sale`, `payment`, `expense`, `withdrawal`, `report`, `online`, `chapa`, `assistant`, `assistantTools`, `assistantForecast`), and jobs/scripts (`jobs/reservationCleanup.js`, `jobs/expiryNotifications.js`, `scripts/expiry-alerts.js`).
- **PostgreSQL Schema Verified:** `db/migrations/` (`016`–`017`), `backend/db/migrations/` (`001`–`042`), and `backend/db/backups/wube_db_test_pre_041_2026-12-05.sql`.
- **Safety:** Zero application source files (`frontend/src`, `backend/`, `db/`) and zero PostgreSQL databases (`wube_db`, `wube_db_test`) were modified.

---

## 2. Targeted Six-Point Consistency Audit Evidence

### Point 1 — Role Generalization (`Staff <|-- Manager <|-- Admin`)
- **Verified Status:** **CONFIRMED TRUE** across backend authorization middleware, service checks, AI tool allowlists, and frontend route guards:
  - Every `authorize(...)` route permitting `'staff'` also includes `'manager'` and `'admin'`; every route permitting `'manager'` also includes `'admin'`.
  - `online.service.js` (`transitionDeliveryStatus`, lines 1547–1557): `staff` is restricted to `confirmed`, `processing`, `ready_for_dispatch` (plus `delivered` for pickup), whereas `manager` and `admin` are permitted all non-cancel transitions.
  - `assistantTools.service.js` (`ROLE_TOOL_ALLOWLIST`, lines 28–77): `staff` has 5 tools ⊂ `manager` 17 tools ⊂ `admin` 20 tools.
  - `App.jsx` & `AdminLayout.jsx`: every route/nav item accessible to `staff` is accessible to `manager`, and every route/nav item accessible to `manager` is accessible to `admin`. `Retailer` and `Driver` are disjoint non-inheriting actors.
  - *(Note: On `PurchasesPage`/`DashboardPage`, `staff` receives cost-redacted/intake-only behavior; `Manager`/`Admin` retain full intake capability plus financial settlement.)*

### Point 2 — Five Newly Added Use Cases Verified End-to-End
1. **Approve retailer credit and account status:**
   - Routes: `POST /api/retailers/:id/approve` & `PATCH /api/retailers/:id/toggle-status` (`retailer.routes.js:18-19`, `authorize('admin')`).
   - Service: `retailer.service.js` (`approveRetailer`, `updateRetailer`).
   - Frontend: `RetailersPage.jsx:179` & `RetailerDetailPage.jsx:92` (`approveRetailer`), plus `toggleRetailerStatus` (`api.service.js:129-130`).
2. **Manage online order refunds:**
   - Route: `PATCH /api/online/orders/:id/refund-status` (`online.routes.js:38`, `authorize('admin')`).
   - Service: `online.service.js` (`updateOrderRefundStatus`, lines 2700–2772).
   - Frontend: `OrderDetailModal.jsx` calling `updateOrderRefundStatus` (`api.service.js:219`).
3. **Provision and assign company drivers:**
   - Routes: `POST /api/online/drivers/:id/provision` & `POST/PATCH /api/online/deliveries/:id/assign` (`online.routes.js:47, 52-53`, `authorize('admin')`).
   - Service: `online.service.js` (`provisionCompanyDriverAccount` lines 2801–2908, `assignDriver` lines 1400–1513).
   - Frontend: `DeliveriesPage.jsx:246` (`provisionCompanyDriver`, `assignDeliveryDriver`) & `OrderDriverAssignment.jsx`.
4. **Export financial CSV reports:**
   - Route: `GET /api/reports/export/:report` (`report.routes.js:31`, `authorize('admin', 'manager')`; `cash-flow` restricted to `admin` in controller).
   - Controller: `report.controller.js` (`exportCsv`, with `escapeCsvCell` formula-injection escaping).
   - Frontend: `ReportsPage.jsx` calling `exportCsv` (`api.service.js:179`).
5. **Review customer requests and corrections:**
   - Routes: `GET /api/online/requests`, `POST /api/online/requests/:requestId/approve|reject`, `POST /api/online/orders/:id/request-correction|approve-correction|final-cancel` (`online.routes.js:35-37, 41-43`, `authorize('admin', 'manager')`).
   - Service & Frontend: `online.service.js` + `DeliveriesPage.jsx` (`Customer Requests` tab & Review Modal) + `OrderDetailModal.jsx`.

### Point 3 — Chapa Payment, Delivery Confirmation & AI Assistant Sequence Accuracy
- **Chapa Payment (`seq_05`):** Verified against `chapa.routes.js` (`POST /initialize` & `GET /verify/:txRef` use `authenticate`; `POST /webhook` & `POST /callback` use `chapaWebhookLimiter` + `verifyWebhookAuthentication` HMAC-SHA256 / Basic Auth; `GET /callback` uses `chapaUserLimiter`) and `chapa.service.js` (`initializePayment` commits pending `chapa_transactions` before external Chapa HTTP call; `verifyPayment` checks ownership, verifies outside DB locks, then atomically consumes `stock_reservations` & runs `complete_sale()`).
- **Delivery Confirmation (`seq_05`):** Verified against `online.routes.js:32` (`POST /orders/:id/confirm-delivery`, `authorize('retailer')`) and `online.service.js:2910-2950` (`confirmOrderDelivery` validates paid/completed and eligible delivery status, sets `customer_confirmed_at`, idempotent if already confirmed).
- **AI Assistant (`seq_08`):** Verified against `assistant.controller.js:1-67`, `assistant.service.js:15-467`, and `assistantTools.service.js:28-77`. Updated `seq_08_ai_assistant_query.puml` during this audit to add the `503 AI_NOT_CONFIGURED` / `504 AI_TIMEOUT` error guards and distinguish `BEGIN READ ONLY` forecast queries from read-only `reportService` / `stockService` tool calls.

### Point 4 — Expiry Activity Diagram (`act_05_stock_and_expiry_management.puml`)
- **Inaccuracy Caught & Fixed:** The prior `act_05` did not distinguish automatic/live application behavior from manual/cron CLI scripts.
- **Verified Correction:** Updated `act_05_stock_and_expiry_management.puml` into **two explicit swimlanes**:
  1. **Live Application (`StockPage` / API / FEFO):** `GET /api/stock/expiring?days=60` dynamically queries `stock_batches` across 4 expiry tiers; `fn_allocate_fefo()` automatically excludes expired batches (`expiry_date >= CURRENT_DATE`) during sales; `GET /api/stock/alerts` & `PUT /api/stock/alerts/:id/read` read/acknowledge `alerts` rows.
  2. **Manual / Scheduled CLI Jobs (Outside `server.js`):** `backend/scripts/expiry-alerts.js` populates `alerts` (`expired`, `expiring <= 7d`, `low_stock`) and calls `release_expired_reservations()`; `backend/jobs/expiryNotifications.js` checks `EXPIRY_WARNING_DAYS` (default `30`), upserts `expiry_notifications`, and sends Nodemailer email **only if `SMTP_HOST` is configured** (otherwise records `delivery_status = 'failed'` with `'SMTP not configured'`).

### Point 5 — Analysis Class Diagram Multiplicity & FK Audit (`analysis_class_diagram.puml`)
- **Inaccuracies Caught & Fixed:**
  1. `SaleItem`–`StockBatch` (`sale_allocations` M:N join) corrected from `"1" -- "0..*"` to **`"0..*" -- "0..*"`** (`allocated FEFO`).
  2. `Purchase`–`SupplierPayment` corrected from `"1" -- "0..*"` to **`"0..1" -- "0..*"`** (matching nullable `supplier_payments.purchase_id`).
  3. `User`–`DamageReport` split from single `"1"` line into **`User "1" -- "0..*" DamageReport : reports >`** and **`User "0..1" -- "0..*" DamageReport : approves >`** (`reported_by` NOT NULL, `approved_by` nullable).
  4. Added verified FK links previously omitted visually: `User "1" -- "0..*" PriceChangeRecord`, `Product "1" -- "0..*" DamageReport`, `Retailer "1" -- "0..*" StockReservation`, `Retailer "1" -- "0..*" OrderRequest`, `Retailer "1" -- "0..*" ProductReview`, and `StockBatch "0..1" -- "0..*" StockAlert`.

### Point 6 — Cross-Section Consistency Check
- Verified that all actors, route guards, workflow names, role capabilities (`Public Visitor`, `Retailer`, `Driver`, `Staff`, `Manager`, `Administrator`), external actors (`Chapa Payment Gateway`, `Google Gemini API`), and domain terminology (`Crate`/`Dozen`, `ETB`, `FEFO`, `Qebele 02`) align cleanly across Use Case, Sequence (`seq_01`–`seq_08`), Activity (`act_01`–`act_05`), Analysis Class, and UI Design sections in `WUBE_SYSTEM_ANALYSIS_AND_UI_DESIGN.md`.

---

## 3. Verified UML Diagram Inventory (`15` Sources + `30` Exported Images)

| Figure Placeholder | Diagram | `.puml` Source | `.png` (Bytes) | `.svg` (Bytes) |
|---|---|---|---|---|
| `[Figure 1.1]` | Use Case Diagram | `use_case_diagram.puml` | `209,516` | `59,307` |
| `[Figure 1.2]` | Sequence 1: Auth & Password Rotation | `seq_01_authentication.puml` | `76,390` | `32,901` |
| `[Figure 1.3]` | Sequence 2: Purchase & Stock Intake | `seq_02_purchase_and_stock_intake.puml` | `75,181` | `32,376` |
| `[Figure 1.4]` | Sequence 3: POS Checkout, Credit & FEFO | `seq_03_pos_sale_credit_and_payment.puml` | `70,684` | `31,185` |
| `[Figure 1.5]` | Sequence 4: Damaged Stock & Approval | `seq_04_damage_report_and_approval.puml` | `64,488` | `29,332` |
| `[Figure 1.6]` | Sequence 5: Online Order, Chapa & Delivery | `seq_05_online_order_chapa_and_delivery.puml` | `82,371` | `36,968` |
| `[Figure 1.7]` | Sequence 6: Expenses, Withdrawals & Reports | `seq_06_expenses_withdrawals_and_reports.puml` | `72,120` | `32,583` |
| `[Figure 1.8]` | Sequence 7: Retailer Credit & Settlement | `seq_07_retailer_credit_and_settlement.puml` | `69,360` | `30,848` |
| `[Figure 1.9]` | Sequence 8: Read-Only AI Assistant Query | `seq_08_ai_assistant_query.puml` | `61,553` | `28,047` |
| `[Figure 3.1]` | Activity 1: Purchase & Inventory Intake | `act_01_purchase_and_inventory.puml` | `45,947` | `28,068` |
| `[Figure 3.2]` | Activity 2: POS Sale, Credit & FEFO | `act_02_pos_sale_and_credit.puml` | `49,635` | `24,997` |
| `[Figure 3.3]` | Activity 3: Damage Reporting & Approval | `act_03_damage_approval.puml` | `43,039` | `19,722` |
| `[Figure 3.4]` | Activity 4: Online Order & Delivery | `act_04_online_order_and_delivery.puml` | `36,728` | `16,646` |
| `[Figure 3.5]` | Activity 5: Stock, Expiry & CLI Notifications | `act_05_stock_and_expiry_management.puml` | `56,150` | `27,441` |
| `[Figure 3.6]` | Analysis-Level Class Diagram | `analysis_class_diagram.puml` | `236,735` | `97,028` |

---

## 4. Remaining Limitations & User Action Needed
1. **Genuine Live Screenshots Pending:** Ports `5670` and `5174` are not currently running and ERP portals require live login, so no UI screenshots were captured or fabricated. Start the backend (`NODE_ENV=test` on `wube_db_test`) and frontend (`5174`) and sign in if you want genuine screenshots captured into `docs/uml_and_ui_documentation/screenshots/`.
2. **Prepared / Manual Components Flagged Honestly:** `027_expiry_notifications.sql` was not present in the `pre_041` dump `_migrations` table (`stock.service.js` checks existence before querying); `jobs/expiryNotifications.js` and `scripts/expiry-alerts.js` require manual or external cron invocation; `042_account_recovery_and_security.sql` (`account_security_tokens`) remains `PREPARED` and unapplied; and no dedicated Profile/Settings or Forgot Password screens exist in the frontend.
