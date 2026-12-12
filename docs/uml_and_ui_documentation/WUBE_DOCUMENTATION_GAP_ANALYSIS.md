# Wube Beverage — Documentation Gap Analysis & Verified System Scope

**Reviewed Package:** `docs/uml_and_ui_documentation/` (`WUBE_SYSTEM_ANALYSIS_AND_UI_DESIGN.md`, `VERIFICATION_REPORT.md`, and `diagrams/*.puml`)  
**Source of Truth:** Implemented `frontend/src/`, `backend/`, and `db/migrations/` + `backend/db/migrations/`.

---

## Part I — Five-Section Documentation Gap Analysis (Phase 1)

### 1. Section 1.4.2 — Use Case Diagram (`diagrams/use_case_diagram.puml`)
- **What already exists:** System boundary rectangle, all 6 human actors (`Public Visitor`, `Retailer`, `Staff (Cashier)`, `Manager`, `Administrator`, `Driver`), external systems (`Chapa Gateway`, `Google Gemini API`), and 27 grouped use cases.
- **Complete & technically verified:** Correct external actors (`Chapa Gateway`, `Google Gemini API`); valid `<<include>>` semantics for `Complete POS Checkout ..> Allocate FEFO Stock`, `Record Quick Sale ..> Allocate FEFO Stock`, `Place Online Order ..> Reserve Stock (30-min Hold)`, and `Place Online Order ..> Pay Online via Chapa`; valid `<<extend>>` for `Authorize Credit Limit Override ..> Complete POS Checkout`.
- **Partially complete:** Product management vs Admin category/brand/price controls were partially collapsed; Delivery management lacked customer order request review and online refund tracking.
- **Missing:**
  1. `Approve Retailer Credit & Account Status` (`Admin` — `POST /api/retailers/:id/approve`, `PATCH /api/retailers/:id/toggle-status`).
  2. `Review Customer Order Correction / Cancel Requests` (`Admin`, `Manager` — `POST /api/online/requests/:id/approve|reject`).
  3. `Manage Online Order Corrections & Refunds` (`Admin`/`Manager` correction & final-cancel; `Admin` `PATCH /api/online/orders/:id/refund-status`).
  4. `Provision Driver Login Account` (`Admin` — `POST /api/online/drivers/:id/provision`).
  5. `Create Categories & Brands` (`Admin` only — `POST /api/catalogue/categories|brands`) separated from Product CRUD (`Admin`/`Manager`).
  6. `Export Financial CSV Reports` (`Admin`, `Manager` — `/api/reports/export/:report`) and `Admin` role generalization (`Manager <|-- Administrator`).
- **Inaccurate / inconsistent:**
  1. **UML Semantic Error:** `Approve / Reject Damage Write-Off ..> Report Damaged Stock : <<extend>>` is invalid UML because damage approval is a separate asynchronous Admin/Manager review workflow (`DamagesPage`), not an optional inline extension during damage reporting.
  2. Redundant crossing arrows from `Administrator` to every `Staff`/`Manager` use case create visual clutter instead of clean `Staff <|-- Manager <|-- Administrator` role generalization (which holds across 100% of implemented routes and UI controls).
- **Required corrections:** Remove invalid `<<extend>>` on damage approval, add the 5 missing use cases, apply clean `Staff <|-- Manager <|-- Administrator` generalization, add Figure placeholder, and re-export PNG/SVG.

---

### 2. Section 1.4.3 — Sequence Diagrams (`diagrams/seq_01`–`seq_06`)
- **What already exists:** 6 `.puml` sequence diagrams + `.png`/`.svg` exports covering Authentication, Purchases, POS Sales, Damaged Stock, Online Chapa Order & Delivery, and Expenses/Withdrawals/Reports.
- **Complete & technically verified:** Database transaction boundaries (`BEGIN..COMMIT`), `Decimal.js` usage, `complete_sale()`/`fn_allocate_fefo()`, `approve_damage()`, `close_month()`, and dual payment tables (`purchase_payments` + `supplier_payments`, `payments` + `sale_payments`).
- **Partially complete:**
  - `seq_01_authentication.puml` only traced `Login` and `Change Password`, omitting public `POST /api/auth/register` and authenticated `GET /api/auth/me` token/password-change middleware verification.
  - `seq_03_pos_sale_credit_and_payment.puml` omitted explicit `409 PRICE_CHANGED` and non-Admin `403 FORBIDDEN` credit override failure paths.
  - `seq_05_online_order_chapa_and_delivery.puml` merged order correction / driver status / customer confirmation concisely and omitted `confirmDelivery`.
- **Missing:**
  1. **Distinct `authMiddleware` (`authenticate` + `authorize`) participant** across all protected sequence diagrams (`seq_01`–`seq_08`), showing real `401 UNAUTHENTICATED`, `403 PASSWORD_CHANGE_REQUIRED`, and `403 FORBIDDEN` returns before reaching Controllers (required by Phase 4).
  2. **Dedicated Sequence Diagram for Managing Retailer Credit & Debt Settlement (`seq_07_retailer_credit_and_settlement.puml`):** Explicitly requested in Section 1.4.3 (`Managing retailer credit`), covering Admin credit approval (`POST /api/retailers/:id/approve`), retailer analytics (`GET /api/retailers/:id/analytics`), and customer payment collection against sales/quick sales (`POST /api/sales/:id/payments`, `POST /api/sales/quick/:id/payments`).
  3. **Dedicated Sequence Diagram for Read-Only AI Business Assistant (`seq_08_ai_assistant_query.puml`):** Important implemented workflow integrating `assistantController` → `assistantService` → `ROLE_TOOL_ALLOWLIST` + `READ ONLY` PostgreSQL queries ↔ **Google Gemini API**.
- **Inaccurate / inconsistent:** Self-calls `Ctrl -> Ctrl : authenticate() + authorize(...)` misattributed Express route middleware execution to Controllers instead of `auth.middleware.js`.
- **Required corrections:** Update `seq_01`–`seq_06` to include explicit `API Route & Auth Middleware` lifelines, real HTTP error codes (`401`/`403`/`409`/`422`), and exact frontend endpoints (`api.service.js`), and add `seq_07` & `seq_08`.

---

### 3. Section 3.4.3 — Activity Diagrams (`diagrams/act_01`–`act_04`)
- **What already exists:** 4 `.puml` activity diagrams + exports covering Purchasing (`act_01`), POS Sales & Credit (`act_02`), Damage Reporting & Approval (`act_03`), and Online Chapa Order & Delivery (`act_04`).
- **Complete & technically verified:** Start/stop nodes, FEFO allocation branch, bottle-to-package conversion branch in damage approval, and Chapa verification success/failure paths.
- **Partially complete:**
  - `act_01` omitted inline variant lookup/auto-creation (`resolvePurchaseProduct`) and `403` check when Staff submits `amount_paid > 0`.
  - `act_02` omitted explicit `retailer.is_active` and `is_approved` checks prior to credit-limit verification.
  - `act_03` omitted explicit check distinguishing `Staff` (stops after pending creation) from `Admin/Manager` (proceeds to review).
- **Missing:**
  1. **Stock & Expiry Management Activity Diagram (`act_05_stock_and_expiry_management.puml`):** Explicitly prioritized by Phase 5 (`stock management`), modeling live inventory KPI/batch/movement inspection, expiry-tier filtering (Expired, `<=14d`, `15–30d`, `31–60d`), low-stock & expiry alert resolution (`PUT /api/stock/alerts/:id/read`), and branch to Purchase Intake or Damage Reporting.
- **Inaccurate / inconsistent:** Minor label alignment needed (`Stock Movement`, explicit decision labels).
- **Required corrections:** Refine `act_01`–`act_03`, add `act_05_stock_and_expiry_management.puml`, and add editable figure captions & workflow explanations.

---

### 4. Section 3.4.3 — Analysis-Level Class Diagram (`diagrams/analysis_class_diagram.puml`)
- **What already exists:** `analysis_class_diagram.puml` with 24+ classes grouped in 5 packages.
- **Complete & technically verified:** Accurate foreign-key multiplicities matching PostgreSQL migrations `001`–`041`.
- **Partially complete / Inaccurate / Inconsistent (CRITICAL PHASE 6 GAP):**
  1. **Database Schema Mirroring Instead of Analysis Level:** Uses raw SQL column names and DB types (`user_id : int`, `movement_id : bigint`, `token_version : int`, `must_change_password : boolean`, `chapa_id : int`, `order_review_status : string`) and exposes parallel/join ledger tables (`PurchasePayment` without `SupplierPayment`, `SaleAllocation`, `ChapaTransaction`, `StockReservation`) at relational-implementation granularity rather than clean domain analysis abstractions.
  2. **Missing Business Operations on Domain Classes:** Classes such as `Category`, `Brand`, `StockBatch`, `Expense`, `OwnerWithdrawal`, `MonthlySnapshot`, and `Delivery` listed raw columns without domain responsibilities.
  3. **Academic Narrative Gap:** Needed clearer distinction between **conceptual domain classes** (`User`, `Partner` roles `Supplier`/`Retailer`/`CompanyDriver`, `Catalogue`, `Procurement`, `Inventory`, `Sale`, `Payment`, `Delivery`, `Expense`/`Withdrawal`, `FinancialPeriodSnapshot`/`ProfitabilityReport`) and **PostgreSQL implementation artifacts** (dual ledger tables, read views `v_pos_catalog`/`v_monthly_pnl`, triggers).
- **Required corrections:** Refactor `analysis_class_diagram.puml` into a clean **Analysis-Level Domain Class Diagram** with domain-appropriate attribute types (`String`, `Money`, `Integer`, `Date`, `Boolean`, domain `Enum`s), justified business operations, clear associations/compositions/multiplicities, and an explicit conceptual-vs-relational mapping table in `WUBE_SYSTEM_ANALYSIS_AND_UI_DESIGN.md`.

---

### 5. Section 3.4.3 — User Interface Design (`WUBE_SYSTEM_ANALYSIS_AND_UI_DESIGN.md`)
- **What already exists:** High-level summaries of implemented routes grouped into 6 roles, plus honest disclosure of missing screenshots and missing `Profile/Settings` and `Forgot Password` screens.
- **Partially complete / Missing:**
  1. **Insufficient Per-Screen Detail:** Summarized pages in 1–3 bullets rather than detailing **every implemented screen's exact title, route, role guard, navigation structure, KPIs/charts, form fields & validation rules, table columns, buttons/actions, modals, and interactions** (required by Phase 7).
  2. **Missing Academic Structure (Phase 9):** Lacked consistent editable Figure placeholders (`[Figure X.Y]`), structured per-role tables, and clear "Relevance to the Wube Beverage system" annotations for every diagram.
  3. **Live Application Screenshots:** Not yet captured because local ports (`5670` / `5174`) are not running (`Get-NetTCPConnection` verified no listeners) and authenticated screens require live sign-in. Must remain strictly flagged as not captured until servers are started and authenticated.
- **Required corrections:** Expand **Section 3.4.3 User Interface Design** in `WUBE_SYSTEM_ANALYSIS_AND_UI_DESIGN.md` with complete, code-verified per-screen documentation across all 6 roles (`Public Visitor`, `Administrator`, `Manager`, `Staff`, `Retailer`, `Driver`), editable figure placeholders, responsive behavior analysis, and explicit unimplemented/partial feature flags.

---

## Part II — Verified Actual Project Scope (Phase 2)

| # | Business Area | Implementation Status | Verified Evidence & Role Permissions |
|---|---|---|---|
| 1 | **Authentication & User Management** | **A. Fully implemented** *(Forgot Password: **C. Not implemented**)* | `/login`, `/register`, `/change-password`, `/admin/users` (`admin` only; Owner-exclusive admin creation/promotion, Ethiopian phone validation, one-time temp passwords, `token_version` revocation, `must_change_password` guard, `trg_protect_last_admin`). Password recovery migration `042` is `PREPARED` only (unapplied; no `/forgot-password` UI/API). |
| 2 | **Role-Based Access Control (RBAC)** | **A. Fully implemented** | Backend `authenticate` + `authorize(...roles)` + service redaction (`staff` costs redacted, `driver` scoped to own deliveries); Frontend `PrivateRoute` + role-filtered `AdminLayout` sidebar & UI button guards across `admin`, `manager`, `staff`, `retailer`, `driver`. |
| 3 | **Public Storefront & Product Browsing** | **A. Fully implemented** | `/` (`HomePage` 4-slide Hero, `CategoryBento`, `FeaturedCarousel`), `/products` (`CategoryFilter`, Brand/Size filters, qualitative stock status, Guest Order Modal; `/store` redirects), `/about`, `/contact`. |
| 4 | **Retailer Registration & Management** | **A. Fully implemented** | Self-registration `/register` creates inactive-credit `retailers` (`is_approved = false`); `/admin/retailers` (`staff` basic list only; `manager` edit/analytics; `admin` approve/credit/suspend) & `/admin/retailers/:id` (`admin`/`manager`), plus Walk-in auto-creation. |
| 5 | **Supplier Management** | **A. Fully implemented** | `/admin/suppliers` & `/admin/suppliers/:id` (`staff` name/phone/categories only; `admin`/`manager` add/edit/financial analytics/expandable POs, Ethiopian phone normalization & deduplication). *(Unused `SupplierInfoCard.jsx` component exists but is unmounted.)* |
| 6 | **Product Categories, Brands, Sizes & Catalogue Management** | **A. Fully implemented** | `/admin/products` & `/admin/products/new|edit`: strictly enforced `Water` (`Dozen`, `0.25L–2L`), `Soft Drinks` (`Crate`, no size), `Juice` (`Dozen`, `0.25L–2L`) via DB triggers. `admin`/`manager` add/edit/toggle active; `admin` only sets/edits selling prices (`product_price_history`) & creates categories/brands. |
| 7 | **Purchasing & Supplier Payments** | **A. Fully implemented** | `/admin/purchases`: `DynamicPurchaseForm`, `Full Cash`/`Half`/`Full Credit` presets, dual `purchase_payments` + `supplier_payments`, Purchase Detail view, `Record Payment`, `void_purchase()`. `staff` restricted to financial-free intake (`amount_paid = 0`). |
| 8 | **Inventory & Stock Batches** | **A. Fully implemented** | `/admin/stock` (7 tabs: Overview + `CategoryHierarchyPanel`, Stock, Batches, Expiry, Damage, Movements, Alerts), `stock_batches`, append-only `stock_movements`, `alerts` (`PUT /alerts/:id/read`), `stock_consistency` (`admin`/`manager`). *(Notice: batch unit costs & Inventory Value hidden for `staff`.)* |
| 9 | **Expiry Tracking & FEFO Stock Allocation** | **A. Fully implemented** *(Email SMTP cron: **B. Partially implemented**)* | `fn_allocate_fefo()` deducts non-expired batches ordered by `expiry_date ASC, batch_id ASC`; `/admin/stock` Expiry tab shows Expired / `<=14d` / `15–30d` / `31–60d`. External SMTP mailer `jobs/expiryNotifications.js` runs only as a manual CLI/cron script (not auto-scheduled in `server.js`, and `expiry_notifications` table in Migration `027` was not in `pre_041` dump). |
| 10 | **Point-of-Sale (POS) Operations** | **A. Fully implemented** | `/admin/pos` (`admin`, `manager`, `staff`): live catalog (`v_pos_catalog`) with `Crate`/`Dozen` units, Walk-in & registered customer search, quick customer modal, Pickup / Owner Delivery fee calculation, FEFO checkout, Receipt modal. |
| 11 | **Sales & Payment Collection** | **A. Fully implemented** | `/admin/sales` (`POS` full checkout + `Quick Sale` form + merged Sales History + Sale Detail + `Record Payment` against full/quick sales + `void_sale()` for `admin`/`manager`). Quick Sale price override & POS credit override are `admin`-only. |
| 12 | **Retailer Credit & Outstanding Balances** | **A. Fully implemented** | `retailers.credit_limit` (`admin` sets via `/approve` or `/put`), real-time debt calculation across `sales` & `quick_sales`, Walk-in cash-only gate, POS/Quick Sale `Admin` credit override, Retailer Detail credit standing & settlement ledger. |
| 13 | **Damaged Stock Reporting & Approval** | **A. Fully implemented** | `/admin/damages` & `/admin/stock` Damage tab: 7-step batch-traceable submission (`Crate`/`Dozen` or `Bottle` using `pieces_per_unit`), `admin`/`manager` approval calling `approve_damage()` or rejection with mandatory reason (`staff` can report/view only). |
| 14 | **Delivery Management & Delivery Rates** | **A. Fully implemented** | `/admin/deliveries` (Fleet Bar, `All`/`Deliveries`/`Pickup`/`Customer Requests`, `OrderDetailModal`, two-stage corrections & refunds) & `/admin/delivery-rates` (`admin`-only Qebele 02 zone rates across categories). |
| 15 | **Retailer Online Orders & Chapa Payment** | **A. Fully implemented** | `/cart`, `/checkout` (Own Transport vs Wube Company Car / Distributor Delivery, OpenStreetMap GPS pin, **Chapa Sandbox Test Mode ONLY**), `/orders` (5-step progress, 30-min `stock_reservations`, HMAC webhook & verify, corrections, receipt, reviews). *(Retailer cash/credit online checkout is **C. Not implemented** — Chapa only.)* |
| 16 | **Driver Assignment & Delivery Completion** | **A. Fully implemented** | `admin` provisions driver logins & assigns `company_drivers` (`Seid`/`Biniyam` or active drivers); `driver` accesses `/driver/dashboard` strictly scoped to assigned `owner_delivery` orders and progresses delivery status (`delivered` / `failed_delivery`). |
| 17 | **Expenses & Owner Withdrawals** | **A. Fully implemented** | `/admin/expenses` (`admin`/`manager` create & pay credit expenses; `admin` only `Void Reversal`); `/admin/withdrawals` (`admin` only). |
| 18 | **Financial Reporting & Profitability Analysis** | **A. Fully implemented** | `/admin` KPIs & `/admin/reports` (7 tabs: Overview, Sales Analytics, P&L Statement, Stock Performance, Customer Debt, Procurement, Month Snapshots, CSV exports with formula-injection protection). Cash Flow Statement, Owner Available Cash, and `Close Month` (`monthly_snapshots`) are `admin`-only; blocked from `staff`. |
| 19 | **AI Business Intelligence Assistant** | **A. Fully implemented** | `/admin/assistant` (`admin` 20 tools, `manager` 17 tools, `staff` 5 operational tools): strictly `BEGIN READ ONLY` SQL + Google Gemini tool-calling loop + `assistantForecast` + chart/table synthesis. |
| 20 | **Profile / System Settings & Account Recovery UI** | **C. Planned or not implemented** | No `/profile`, `/settings`, `/admin/settings`, or `/forgot-password` routes/pages exist; `042_account_recovery_and_security.sql` is `PREPARED` only. |
