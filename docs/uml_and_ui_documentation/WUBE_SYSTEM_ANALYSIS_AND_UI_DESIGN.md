# Wube Beverage Distribution Operations & Profitability Analysis Platform — System Analysis & UI Design

**Final-Year Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*  
**Documentation Scope:** Verified directly against the implemented Wube Beverage system (`frontend/src/`, `backend/`, `db/migrations/`, `backend/db/migrations/`). Editable PlantUML (`.puml`) sources, scalable `.svg` graphics (recommended for Microsoft Word), and `.png` previews are stored under `diagrams/`. Figure placeholders (`[Figure X.Y]`) are editable to match your university's final chapter numbering.

---

## 1.4.2 Use Case Diagram

> **[Figure 1.1]:** Use Case Diagram of the Wube Beverage Distribution Operations & Profitability Platform

![Use Case Diagram](diagrams/use_case_diagram.png)  
*Scalable Vector (Word/Print):* [use_case_diagram.svg](diagrams/use_case_diagram.svg) | *Editable Source:* [use_case_diagram.puml](diagrams/use_case_diagram.puml)

### Explanation, Actors & Relevance
The system boundary encapsulates all implemented storefront, customer ordering, procurement, FEFO inventory control, POS & credit sales, delivery dispatch, financial accounting, and read-only AI analytics workflows, connected to two implemented external systems: **Chapa Payment Gateway** and **Google Gemini API**. Strict role generalization (`Staff <|-- Manager <|-- Administrator`) reflects verified middleware and UI permissions where every operational permission held by `Staff` is inherited by `Manager`, and every permission held by `Manager` is inherited by `Administrator`. Valid UML `<<include>>` relationships represent mandatory steps (`Complete POS Checkout` and `Record Quick Sale` include `Allocate FEFO Stock`; `Place Online Order` includes `Reserve Stock (30-min Hold)` and `Pay Online via Chapa`), whereas `<<extend>>` models conditional flows (`Authorize POS/Quick Credit Override` extends `Complete POS Checkout` for Administrators; `Resubmit Admin-Requested Correction` extends `Track Orders & Confirm Receipt` when requested by an Admin/Manager).

- **Public Visitor:** Browses the wholesale storefront (`/`, `/products`, `/about`, `/contact`), submits pending retailer registration (`/register`), and accesses login (`/login`).
- **Retailer (`retailer`):** Manages wholesale cart (`/cart`), places Chapa-paid online orders (`/checkout`), tracks deliveries, confirms receipt, submits correction/cancellation requests, resubmits admin-requested corrections, submits post-delivery reviews (`/orders`), and updates password (`/change-password`).
- **Staff / Cashier (`staff`):** Executes POS checkout (`/admin/pos`) and quick sales (`/admin/sales`), records customer debt payments, records supplier purchase intake without cost/payment visibility (`/admin/purchases`), monitors stock/batches/expiry/alerts (`/admin/stock`), reports damaged stock (`/admin/damages`), advances pre-dispatch/pickup delivery statuses (`/admin/deliveries`), and queries operational AI insights (`/admin/assistant`).
- **Manager (`manager`):** Inherits all Staff operations and adds supplier debt payment, purchase/sale voiding, product management (excluding price edits), damaged stock approval/rejection, supplier & retailer analytics, customer order request review, operating expense management, profitability/P&L reporting (`/admin/reports`), and CSV export.
- **Administrator (`admin`):** Inherits all Manager operations and adds exclusive governance controls: category/brand creation & selling-price updates, POS/Quick Sale credit overrides, retailer credit-limit approval & account activation/suspension, Qebele delivery rate setup (`/admin/delivery-rates`), company driver provisioning & assignment, online refund tracking, expense void reversals, owner cash withdrawals (`/admin/withdrawals`), Cash Flow Statement & monthly period close (`/admin/reports`), and user/role administration (`/admin/users`).
- **Driver (`driver`):** Authenticates to `/driver/dashboard` and updates assigned company-vehicle delivery statuses (`processing` → `ready_for_dispatch` → `out_for_delivery` / `in_transit` → `delivered` or `failed_delivery`).

**Relevance to Wube Beverage:** Establishes clear separation of duties between frontline cashiers, managers, owner/administrators, drivers, and external retailers while ensuring financial controls remain protected.

---

## 1.4.3 Sequence Diagrams

Every sequence diagram explicitly traces interactions across **User/Actor → Frontend → API Route & Auth Middleware (`auth.middleware.js`) → Controller → Service → PostgreSQL Database → External Services**, using exact implemented endpoints and transactional guards.

### 1. User Authentication, Registration & Forced Password Rotation
> **[Figure 1.2]:** Sequence Diagram — User Authentication, Registration & Forced Password Rotation

![Sequence Diagram 1 - Authentication](diagrams/seq_01_authentication.png)  
*SVG:* [seq_01_authentication.svg](diagrams/seq_01_authentication.svg) | *Source:* [seq_01_authentication.puml](diagrams/seq_01_authentication.puml)  
**Explanation & Relevance:** Traces rate-limited public retailer signup (`/api/auth/register`), `bcrypt`-verified login (`/api/auth/login`) issuing HS256 JWT tokens with `token_version`, `authenticate()` middleware validation (`401 UNAUTHENTICATED`, `403 PASSWORD_CHANGE_REQUIRED`), and forced password rotation (`/api/auth/change-password`) incrementing `token_version` to revoke old sessions. Ensures role integrity and prevents unauthorized access to financial or stock operations.

### 2. Purchasing Products from Suppliers & Stock Intake
> **[Figure 1.3]:** Sequence Diagram — Purchasing Products from Suppliers & Stock Intake

![Sequence Diagram 2 - Purchase & Stock Intake](diagrams/seq_02_purchase_and_stock_intake.png)  
*SVG:* [seq_02_purchase_and_stock_intake.svg](diagrams/seq_02_purchase_and_stock_intake.svg) | *Source:* [seq_02_purchase_and_stock_intake.puml](diagrams/seq_02_purchase_and_stock_intake.puml)  
**Explanation & Relevance:** Shows `PurchasesPage` / `DynamicPurchaseForm` calling `POST /api/purchases`, `authorize('admin','manager','staff')` plus the `403 FORBIDDEN` block if `staff` sends `amount_paid > 0`, and the ACID transaction inserting `purchases`, `purchase_items` (category-unit guarded), `stock_batches`, `stock_movements ('purchase')`, dual `purchase_payments`/`supplier_payments`, and subsequent Admin/Manager debt settlement (`POST /api/purchases/:id/payments`). Guarantees every received batch has exact cost and unit traceability.

### 3. POS Checkout, Retailer Credit Check & FEFO Allocation
> **[Figure 1.4]:** Sequence Diagram — POS Checkout, Credit Validation & FEFO Allocation

![Sequence Diagram 3 - POS Checkout](diagrams/seq_03_pos_sale_credit_and_payment.png)  
*SVG:* [seq_03_pos_sale_credit_and_payment.svg](diagrams/seq_03_pos_sale_credit_and_payment.svg) | *Source:* [seq_03_pos_sale_credit_and_payment.puml](diagrams/seq_03_pos_sale_credit_and_payment.puml)  
**Explanation & Relevance:** Depicts `POSPage` calling `POST /api/sales/checkout`, deterministic `products FOR UPDATE` stock availability locking (`stockAvailability.service`), delivery fee lookup, `409 PRICE_CHANGED` validation, Walk-in vs approved credit limit vs Admin-only `authorize_credit` override (`403 FORBIDDEN` if non-Admin), payment recording, and PostgreSQL `complete_sale()` → `fn_allocate_fefo()` deducting earliest-expiring non-expired batches. Prevents overselling and protects beverage freshness and credit exposure.

### 4. Damaged Stock Reporting & Approval Write-Off
> **[Figure 1.5]:** Sequence Diagram — Damaged Stock Reporting & Approval Write-Off

![Sequence Diagram 4 - Damage Reporting & Approval](diagrams/seq_04_damage_report_and_approval.png)  
*SVG:* [seq_04_damage_report_and_approval.svg](diagrams/seq_04_damage_report_and_approval.svg) | *Source:* [seq_04_damage_report_and_approval.puml](diagrams/seq_04_damage_report_and_approval.puml)  
**Explanation & Relevance:** Separates Staff/Manager/Admin submission (`POST /api/stock/damages`, creating a `pending` `damage_reports` row with packaging-unit conversion) from Admin/Manager authorization (`POST /api/stock/damages/:id/approve` executing `approve_damage()` to deduct packages/loose bottles and log `damage` movements, or `reject` with mandatory reason). Prevents unapproved inventory shrinkage.

### 5. Online Order, Chapa Payment, Driver Assignment & Delivery
> **[Figure 1.6]:** Sequence Diagram — Online Order, Chapa Payment, Driver Assignment & Delivery

![Sequence Diagram 5 - Online Order & Delivery](diagrams/seq_05_online_order_chapa_and_delivery.png)  
*SVG:* [seq_05_online_order_chapa_and_delivery.svg](diagrams/seq_05_online_order_chapa_and_delivery.svg) | *Source:* [seq_05_online_order_chapa_and_delivery.puml](diagrams/seq_05_online_order_chapa_and_delivery.puml)  
**Explanation & Relevance:** Models retailer checkout (`POST /api/online/orders`) placing a 30-minute `stock_reservations` hold, Chapa initialization (`POST /api/chapa/initialize`) outside DB locks, asynchronous HMAC webhook or return verification (`verifyPayment`) committing idempotent FEFO `complete_sale()` and `deliveries` creation, Admin driver assignment (`PATCH /api/online/deliveries/:id/assign`), Driver completion (`PATCH /api/online/deliveries/:id/status`), and Retailer receipt confirmation (`POST /api/online/orders/:id/confirm-delivery`). Coordinates B2B ordering with physical vehicle dispatch without holding DB locks across external API calls.

### 6. Expenses, Owner Withdrawals, Profitability Reports & Month Close
> **[Figure 1.7]:** Sequence Diagram — Operating Expenses, Owner Withdrawals & Profitability Reporting

![Sequence Diagram 6 - Expenses, Withdrawals & Reports](diagrams/seq_06_expenses_withdrawals_and_reports.png)  
*SVG:* [seq_06_expenses_withdrawals_and_reports.svg](diagrams/seq_06_expenses_withdrawals_and_reports.svg) | *Source:* [seq_06_expenses_withdrawals_and_reports.puml](diagrams/seq_06_expenses_withdrawals_and_reports.puml)  
**Explanation & Relevance:** Captures operating expenses & credit settlements (`/api/expenses`), Admin-only expense voiding and owner withdrawals (`/api/withdrawals`), real-time accrual P&L & Cash Flow aggregation (`/api/reports/overview`, `/api/reports/financial-statement`), and Admin monthly period locking (`POST /api/reports/close-month` → `close_month()` → immutable `monthly_snapshots`). Directly fulfills the platform's profitability analysis objective.

### 7. Retailer Credit Authorization & Debt Settlement
> **[Figure 1.8]:** Sequence Diagram — Retailer Credit Authorization & Debt Settlement

![Sequence Diagram 7 - Retailer Credit & Settlement](diagrams/seq_07_retailer_credit_and_settlement.png)  
*SVG:* [seq_07_retailer_credit_and_settlement.svg](diagrams/seq_07_retailer_credit_and_settlement.svg) | *Source:* [seq_07_retailer_credit_and_settlement.puml](diagrams/seq_07_retailer_credit_and_settlement.puml)  
**Explanation & Relevance:** Details Admin-only credit limit approval (`POST /api/retailers/:id/approve`), Admin/Manager retailer financial analytics (`GET /api/retailers/:id/analytics`), and customer debt collection against open full or quick sales (`POST /api/sales/:id/payments` / `quick/:id/payments`, enforced by `trg_payment_reference`). Ensures controlled B2B credit exposure and verifiable receivables collection.

### 8. Read-Only AI Business Intelligence & Forecasting Query
> **[Figure 1.9]:** Sequence Diagram — Read-Only AI Business Intelligence & Forecasting Query

![Sequence Diagram 8 - AI Assistant Query](diagrams/seq_08_ai_assistant_query.png)  
*SVG:* [seq_08_ai_assistant_query.svg](diagrams/seq_08_ai_assistant_query.svg) | *Source:* [seq_08_ai_assistant_query.puml](diagrams/seq_08_ai_assistant_query.puml)  
**Explanation & Relevance:** Shows `AssistantPage` querying `POST /api/assistant/chat`, where `assistantService` enforces `ROLE_TOOL_ALLOWLIST` (20 Admin / 17 Manager / 5 Staff tools), orchestrates Gemini tool calls inside PostgreSQL `BEGIN READ ONLY` transactions (`assistantTools` / `assistantForecast`), and returns grounded KPIs, Recharts series, and tables. Gives decision-makers interactive profitability and demand insights with zero database write risk.

---

## 3.4.3 Activity Diagrams

### 1. Purchasing Products & Inventory Intake
> **[Figure 3.1]:** Activity Diagram — Supplier Purchase & Stock Batch Intake

![Activity Diagram 1 - Purchasing](diagrams/act_01_purchase_and_inventory.png)  
*SVG:* [act_01_purchase_and_inventory.svg](diagrams/act_01_purchase_and_inventory.svg) | *Source:* [act_01_purchase_and_inventory.puml](diagrams/act_01_purchase_and_inventory.puml)  
**Process & Relevance:** Models category packaging selection (`Crate`/`Dozen`), supplier active-status validation, optional inline Water/Juice variant creation, role-gated payment logic (`Staff` intake-only vs `Admin/Manager` settlement), DB trigger checks, and `stock_batches` creation.

### 2. POS Sale, Credit Validation & FEFO Allocation
> **[Figure 3.2]:** Activity Diagram — POS Sale, Credit Check & FEFO Allocation

![Activity Diagram 2 - POS Sale & Credit](diagrams/act_02_pos_sale_and_credit.png)  
*SVG:* [act_02_pos_sale_and_credit.svg](diagrams/act_02_pos_sale_and_credit.svg) | *Source:* [act_02_pos_sale_and_credit.puml](diagrams/act_02_pos_sale_and_credit.puml)  
**Process & Relevance:** Models cart configuration, Qebele delivery rate verification, deterministic availability & price verification, three-way credit branching (Full Payment vs Approved Credit Limit vs Admin Credit Override), and FEFO stock deduction.

### 3. Damaged Stock Reporting & Approval Workflow
> **[Figure 3.3]:** Activity Diagram — Damaged Stock Reporting & Approval

![Activity Diagram 3 - Damage Approval](diagrams/act_03_damage_approval.png)  
*SVG:* [act_03_damage_approval.svg](diagrams/act_03_damage_approval.svg) | *Source:* [act_03_damage_approval.puml](diagrams/act_03_damage_approval.puml)  
**Process & Relevance:** Models 7-step batch selection, package vs bottle conversion (`pieces_per_unit`), `Staff` stop-after-submission boundary, and `Admin/Manager` reject (mandatory reason) vs approve (`approve_damage()` stock write-off and valuation) branches.

### 4. Online Chapa Order & Delivery Lifecycle
> **[Figure 3.4]:** Activity Diagram — Online Order, Chapa Payment & Delivery Lifecycle

![Activity Diagram 4 - Online Order & Delivery](diagrams/act_04_online_order_and_delivery.png)  
*SVG:* [act_04_online_order_and_delivery.svg](diagrams/act_04_online_order_and_delivery.svg) | *Source:* [act_04_online_order_and_delivery.puml](diagrams/act_04_online_order_and_delivery.puml)  
**Process & Relevance:** Models online checkout, 30-min stock reservation, Chapa verification success/failure rollback, company-vehicle driver assignment & mobile queue transitions vs warehouse pickup, and retailer confirmation/review.

### 5. Stock Monitoring, Live Expiry View & Scheduled CLI Notifications
> **[Figure 3.5]:** Activity Diagram — Stock Monitoring, Live Expiry & Scheduled CLI Notifications

![Activity Diagram 5 - Stock & Expiry Management](diagrams/act_05_stock_and_expiry_management.png)  
*SVG:* [act_05_stock_and_expiry_management.svg](diagrams/act_05_stock_and_expiry_management.svg) | *Source:* [act_05_stock_and_expiry_management.puml](diagrams/act_05_stock_and_expiry_management.puml)  
**Process & Relevance:** Uses two explicit swimlanes to separate **automatic/live application behavior** (`StockPage` querying `stock_batches` dynamically over a 60-day horizon, `fn_allocate_fefo()` automatically excluding expired batches during sales, and `alerts` read/mark-read endpoints) from **manual or externally scheduled CLI jobs** (`backend/scripts/expiry-alerts.js` populating `alerts` for expired/`<=7d`/low-stock items, and `backend/jobs/expiryNotifications.js` checking `EXPIRY_WARNING_DAYS` and sending Nodemailer emails only when `SMTP_HOST` is configured).

---

## 3.4.3 Analysis-Level Class Diagram

> **[Figure 3.6]:** Analysis-Level UML Class Diagram — Wube Beverage Domain Model

![Analysis-Level Class Diagram](diagrams/analysis_class_diagram.png)  
*SVG:* [analysis_class_diagram.svg](diagrams/analysis_class_diagram.svg) | *Source:* [analysis_class_diagram.puml](diagrams/analysis_class_diagram.puml)

### Important Domain Relationships & Conceptual-vs-Database Mapping
- **Identity & Business Partners (`User`, `Retailer`, `Supplier`, `CompanyDriver`):** Rather than table inheritance, `Retailer` and `CompanyDriver` maintain optional `0..1` links to `User` so anonymous Walk-in customers (`phone = 'WALK-IN'`, `user = null`), offline wholesale accounts, and pre-registered fleet drivers (`Seid`, `Biniyam`) operate independently of login credentials while supporting role authentication when provisioned.
- **Category-Driven Packaging & Price Governance (`Category`, `Brand`, `Product`, `PriceChangeRecord`):** `Category` dictates packaging units (`Crate` for Soft Drinks, `Dozen` for Water and Juice) and bottle size requirements (`0.25L`–`2L`), enforced across purchases, batches, and sales. Selling price updates on `Product` automatically generate `PriceChangeRecord` (`product_price_history`) audit entries via DB trigger.
- **Procurement-to-Batch Composition (`Purchase`, `PurchaseItem`, `SupplierPayment`, `StockBatch`, `StockMovement`, `DamageReport`):** `Purchase` (`1`) composes `PurchaseItem` (`1..*`), and each purchase item creates one `StockBatch` (`1:1`). Physical inventory inflows (`purchase`), FEFO outflows (`sale`), voids, reservations, and approved `DamageReport` write-offs are permanently recorded as append-only `StockMovement` entries.
- **Sales, Online Reservations & Fulfillment (`Sale`, `SaleItem`, `CustomerPayment`, `Delivery`, `DeliveryRate`, `OrderRequest`, `ProductReview`):** `Sale` (`1`) composes `SaleItem` (`1..*`) allocated FEFO across `StockBatch` rows (`sale_allocations`), settled via `CustomerPayment` (`payments` + `sale_payments`, plus `chapa_transactions` for Chapa online checkout), and fulfilled by `0..1` `Delivery` priced via `DeliveryRate` (`originQebele = 'Qebele 02'`).
- **Conceptual Classes vs. Database Implementation Artifacts:** Read-only reporting projections (`v_pos_catalog`, `v_stock_by_product`, `v_retailer_debt`, `v_supplier_debt`, `v_monthly_pnl`, `v_cash_flow`), join tables (`supplier_categories`), parallel legacy ledgers (`quick_sales`, `purchase_payments`/`supplier_payments`, `payments`/`sale_payments`), and immutable DB triggers are represented cleanly at conceptual domain level rather than duplicating database plumbing.

**Relevance to Wube Beverage:** Unifies inventory traceability, FEFO cost-of-goods valuation, B2B credit control, and accrual/cash profitability into one coherent domain model.

---

## 3.4.3 User Interface Design

### Common Design Principles, Layout Consistency & Responsiveness
- **Unified Visual Language:** Dark navy/slate shell (`#0A0E1A` → `#0F172A`, Tailwind `admin-gradient`) paired with crimson brand highlights (`#EF4444` / `#DC2626`), category-coded accents (`Water` `#0EA5E9`, `Soft Drinks` `#EF4444`, `Juice` `#F59E0B`), `Inter` typography, accessible focus rings, `44px` minimum touch-target inputs/buttons, and `ETB` tabular formatting (`formatETB()`).
- **Layout & Navigation Consistency:** Public & customer routes share `MainLayout` (`Header` + `Footer`); operational & driver routes share `AdminLayout` (`256px` left sidebar filtered strictly by `user.role`, paired with `AdminPageShell` & `PageHeader` with context-aware `BackButton`).
- **Responsive Adaptation:** Mobile viewports collapse `AdminLayout`'s sidebar into a slide-over drawer with top hamburger header; `DeliveriesPage` switches from a desktop multi-column table to mobile cards below `md`; `DriverDashboardPage` and `POSPage` prioritize card-based touch ergonomics.
- **Live Screenshot Status:** Genuine live screenshots were **not** captured in this review because local development servers (`5670` backend and `5174` frontend) had no active listening processes and ERP routes require live authentication. No AI-generated images are substituted as screenshots.

---

### Role 1 — Public Visitor & Shared Authentication (`MainLayout` / Standalone)

| Screen & Route | Purpose & Nav | Main Components, Forms, Tables & Actions | Validations & Connections |
|---|---|---|---|
| **Home Page** (`/`) `HomePage.jsx` | Public landing & live catalog preview (`Header` + `Footer`) | 4-slide `Hero`, `CategoryBento` (Water/Soft Drinks/Juice + unit & counts), `FeaturedCarousel` (8 cards, ETB/unit), `WhyChooseUs` (4 cards), `StatsStrip`, `CtaBanner`. | Links to `/products`, `/products?category=...`, `/register`, `/login`. |
| **Wholesale Catalogue** (`/products`; `/store` redirects) `ProductsPage.jsx` | Filterable public catalogue (`Header` + sticky `CategoryFilter`) | Brand pills (Soft Drinks) or Size pills (`0.25L`–`2L` Water/Juice), search input, grouped `ProductCard` grid with qualitative stock pills (`In Stock` / `Limited Availability` / `Out of Stock`), `Order Now`, `View Cart →` (`retailer`). | Guest `Order Now` opens **Guest Order Modal** (`/login` or `/register`); Retailers add to cart (`/cart`); Staff+ go to `/admin/sales`. |
| **About Us** (`/about`) & **Contact Us** (`/contact`) | Qebele 02 hub overview & hours (`Header` + `BackButton` + `Footer`) | Static cards showing Qebele 02 depot, crate/dozen/FEFO model, Zones `01–10`, `info@wubebeverage.com`, `Mon–Sat 8:00 AM–6:00 PM EAT`. | Back to `/`. |
| **Sign In** (`/login`) `Login.jsx` | Standalone multi-role login card (`BackButton` to `/`) | Form fields: `Email or Username *`, `Password *`, `Sign In` button, `Are you a retailer? Register here` link. | Rate-limited (5/15m). Routes by role (`admin`/`manager` → `/admin`, `staff` → `/admin/pos`, `retailer` → `/products`, `driver` → `/driver/dashboard`) or `/change-password`. *No Forgot Password link exists.* |
| **Retailer Registration** (`/register`) `Register.jsx` | Pending B2B retailer signup (`BackButton` to `/login`) | Fields: `Full Name *`, `Username *`, `Email Address *`, `Phone Number (optional)`, `Password (min 8) *`, `Confirm Password *`, `Create Account`. | Confirms password match & 8+ chars; shows admin-approval notice before redirecting to `/login`. |
| **Change Password** (`/change-password`) `ChangePasswordPage.jsx` | Voluntary or forced first-login password rotation | Displays user & role badge, `Current / Temporary Password *`, `New Password *`, `Confirm New Password *`, `Save New Password`, `← Back to Workspace`, `Sign Out`. | Enforces `new >= 8` chars, `new !== current`, `new === confirm`; rotates JWT. |
| **Error & Security Pages** (`/unauthorized`, `*`) | `403 Access Denied` & `404 Page Not Found` | `Go Back`, `Go Home` (`/`), `Browse Products` (`/products`). | Enforces role/route clarity. |

---

### Role 2 — Administrator (`AdminLayout` — Full Governance & Financial Access)

| Screen & Route | Purpose & Nav | Main Components, KPIs, Charts & Forms | Tables, Exact Columns & Actions |
|---|---|---|---|
| **Executive Dashboard** (`/admin`) `DashboardPage.jsx` | Business KPIs, P&L & Cash Flow (All 17 Admin sidebar links) | Period pills (`Today`..`Last Month`), `Refresh`, Quick Actions, **6 KPIs** (Sales, Purchases, Gross Profit, Net Profit, Retailer Debt, Active Stock Value), Sales Trend `BarChart`, Category Donut `PieChart`, 6-card Financial Overview, **Admin-only Owner Cash Flow** card. | Operational summary lists: Low-Stock Products, Expiring Batches, Damaged Stock, Online & Delivery Queue, Recent Sales/Purchases/Activity (`Full P&L →` `/admin/reports`). |
| **Point of Sale** (`/admin/pos`) `POSPage.jsx` | Counter checkout with FEFO deduction | Catalog filter (`All`, Category pills with `Crate`/`Dozen`, Brand dropdown, Search) + Cart (`-`/`+`, `Clear Cart`), Customer search/select + `Walk-in` + `+ Add New` modal, `Pickup` vs `Owner Delivery` (Zone), Presets (`Full Cash`, `50%`, `Full Credit`), `Amount Paid`, `Method`, **Admin Credit Override** checkbox, `Complete Sale & Deduct Stock`. | Modals: **Quick Register Customer**, **Receipt: Sale #{id}**. Blocks unapproved credit unless Admin overrides. |
| **Sales & Sale Detail** (`/admin/sales`) `SalesPage.jsx` | Quick Sale form, history & debt collection | Embedded `PurchaseSaleForm` (Category, Brand, Flavor/Size, Qty, **Admin-editable Price**, delivery toggle, Customer select, presets, Admin credit override, `Save Sale`). | Table: `#`, `Customer`, `Product`, `Size`, `Subtotal`, `Delivery`, `Grand Total`, `Paid`, `Balance`, `Type`, `Date`, `View`. Detail view: Items & Payments tables, inline `Record Payment` (`Fill Balance`), `Void Sale`. |
| **Purchases & Detail** (`/admin/purchases`) `PurchasesPage.jsx` | Procurement, supplier payments & stock intake | `DynamicPurchaseForm` (`Soft Drinks`/`Water`/`Juice`, Supplier phone search + `+ Add New Supplier`, Brand/Variant, optional inline product add, Qty, Cost, Expiry, `Full Cash`/`Half`/`Credit`, `Amount Paid`, `Method`, `Ref`, `Notes`, `Confirm Purchase` modal). | History Table: `#`, `Supplier`, `Date`, `Items`, `Total`, `Paid`, `Outstanding`, `Payment Status`, `Status`, `Actions` (`View`, `Record Payment`). Detail view: Items & Payment Ledger tables, **Record Payment Modal**, `Void Purchase`. |
| **Stock Management** (`/admin/stock`) `StockPage.jsx` | 7-tab inventory, batch, expiry & alerts workspace | `Overview` (8 KPIs + 3 Recharts charts + `CategoryHierarchyPanel`), `Stock` (search + category), `Batches` (expandable), `Expiry` (4 urgency tiers), `Damage` (`+ Report Damage` modal + `Approve`/`Reject`), `Movements` (type & date filters), `Alerts` (`Mark read`). | Stock (9 cols), Batches (13 cols), Expiry (11 cols), Damage (11 cols), Movements (9 cols). |
| **Damage Management** (`/admin/damages`) `DamagesPage.jsx` | Hierarchical batch damage write-off control | 4 KPIs (`Total`, `Pending`, `Approved`, `Rejected`), status tabs, search, **7-step `Report Damaged Stock` Modal** (Crate/Dozen/Bottle + Loss preview), **Detail Traceability Modal**, **Reject Reason Modal**. | Table (9 cols): Report Date, Product, Category & Size, Batch/PO Ref, Supplier, Damaged Qty (w/ bottle conversion & ETB), Reason, Status, Actions (`Approve`, `Reject`, `Details`). |
| **Products & Add/Edit** (`/admin/products`, `/new`, `/:id/edit`) | Catalogue CRUD, Categories/Brands & Pricing | Filters: Category, Brand, Search, `Active only`, Exact or Min–Max Price (ETB). Create/Edit: Category (+ Admin `+ Add Category`), Brand (+ Admin `+ Add Brand`), Name, Multi-size toggles, **Admin Price input**, Image preview, Description (500 chars). | Table (7 cols): Product, Category, Brand, Size, Price (ETB), Status, Actions (`Edit Price` Admin modal + 5-row history, `Edit`, `Deactivate`/`Activate`). |
| **Suppliers & Detail** (`/admin/suppliers`, `/:id`) | Vendor management & analytics | Search by name/phone, inline `+ Add/Edit Supplier` (`Name *`, `Phone`, `Email`, `Address`, `Categories`). Detail: 3 KPIs, `PaymentMethodBreakdownCard`. | Directory (8 cols + expandable `Details`); Detail: `PurchaseHistoryTable` (8 cols) + `Payment History` table (5 cols). |
| **Retailers & Detail** (`/admin/retailers`, `/:id`) | Customer credit limits & debt ledger | Directory: 7 KPIs, `+ Add Retailer` modal, Search, Status/Credit/Standing/Sort/Date/Per-page filters. Detail: Status banner, 5 KPIs, `Sales History` & `Payment Ledger` tabs, **Authorize Credit**, **Edit Details**, **Record Settlement Payment** modals. | Directory (10 cols, **Admin `Suspend/Activate` & `Credit` modals**); Detail tables (9 & 7 cols). |
| **Deliveries & Rates** (`/admin/deliveries`, `/admin/delivery-rates`) | Online fulfillment, fleet & zone pricing | 6 KPIs, Fleet Bar (**Admin `Provision Driver Account`**), 4 tabs (`All`, `Deliveries`, `Pickup`, `Customer Requests`), **Review Request Modal**, **`OrderDetailModal`** (GPS, Chapa verify, **Admin Driver Assignment**, two-stage corrections, **Admin Refund Tracking**). Delivery Rates: Qebele 02 origin + Add/Edit zone rate form. | Deliveries table (6 cols + mobile cards); Delivery Rates table (6 cols: Destination, Origin, ETB, Coverage, Status, Actions). |
| **Expenses & Withdrawals** (`/admin/expenses`, `/admin/withdrawals`) | Operating costs & owner cash outflows | Expenses: 6 KPIs, inline `+ Record Expense` (11 categories + credit), 5 filter controls, `Pay Credit Expense` & **Admin `Void Reversal`** modals. Withdrawals: inline `+ New Withdrawal` (`Amount *`, `Reason`). | Expenses table (9 cols); Withdrawals table (4 cols: Amount, Reason, Date, By). |
| **Reports & P&L** (`/admin/reports`) `ReportsPage.jsx` | 7-tab financial & operational analytics | `Close Month` (**Admin**), `Export CSV`, 7 period presets, **Overview** (13 KPIs + Summary Bar + Collections Donut), **Sales Analytics** (LineChart + 4 tables), **P&L & Cash Flow**, **Stock Performance** (5 KPIs + 2 tables), **Customer Debt**, **Procurement**, **Month Snapshots**. | Income Statement, Cash Flow Statement (**Admin**), Product/Customer/Supplier/Expiry/Snapshot tables. |
| **Users & AI Assistant** (`/admin/users`, `/admin/assistant`) | RBAC user management & Gemini analyst | Users: Role action buttons (**Owner-only `+ Add Administrator`**), role tabs, temp password banner, Add/Edit/Reset modals (`vehicle_label` for drivers). Assistant: 10 Admin prompt chips, KPIs/Charts/Tables. | Users table (7 cols w/ `Protected Owner` badges). |

---

### Role 3 — Manager (`AdminLayout`)
Shares Admin ERP screens with **exact backend & UI omissions**:
- **Blocked/Hidden Routes:** `/admin/users`, `/admin/withdrawals`, `/admin/delivery-rates`.
- **Restricted Controls:** Dashboard omits `Owner Cash Flow`; Products & Quick Sales disable selling-price editing & Category/Brand creation; Retailers omits credit-limit approval & status suspension; Deliveries omits driver login provisioning, driver assignment, & Manual Refund Tracking; Expenses omits `Void Reversal`; Reports omits `Owner's Available Cash`, `Owner Withdrawals`, `Cash Flow Statement`, `Net Cash Flow` column, and `Close Month`; AI Assistant exposes 17 tools (omits cash/withdrawal tools).

---

### Role 4 — Staff / Cashier (`AdminLayout` — Label: `"Cashier"`)
Accesses **11 operational routes** with **financial & approval redactions**:
- **Blocked/Hidden Routes:** `/admin/products/new`, `/admin/suppliers/:id`, `/admin/retailers/:id`, `/admin/expenses`, `/admin/withdrawals`, `/admin/reports`, `/admin/delivery-rates`, `/admin/users`.
- **Restricted Views:** Dashboard (`/admin`) displays 4 unit-volume KPIs & unit-volume charts (zero ETB figures); POS (`/admin/pos`) & Sales (`/admin/sales`) block credit overrides, price edits, & voiding; Purchases (`/admin/purchases`) operates as cost-free `Save Purchase Intake` (`amount_paid = 0` forced); Stock & Damages hide `Inventory Value`/batch costs and Damage `Approve`/`Reject` actions; Products/Suppliers/Retailers are view-only; Deliveries omits `Customer Requests` & Fleet Bar (`Staff` advances only `Confirm Order`, `Mark Preparing`, `Ready for Dispatch/Pickup`, `Pick Up`); AI Assistant exposes 5 operational prompts only.

---

### Role 5 — Retailer (`MainLayout` — Customer Portal)
- **Shopping Cart (`/cart`, [CartPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/CartPage.jsx)):** `Select All`, item checkboxes, **Water/Juice in-row Size Switcher**, qty stepper (`-`/input/`+`), `Clear Cart`, ETB subtotal, Qebele rate summary, `Proceed to Checkout →`.
- **Checkout & Chapa (`/checkout`, [CheckoutPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/CheckoutPage.jsx)):** `1. Contact Details` (`Full Name *`, Ethiopian `09`/`07` mobile validation, Email), `2. Fulfillment` (`Warehouse Pickup`: Own Transport Free vs Wube Company Car; or `Distributor Delivery` + Qebele Zone + browser GPS pin + OpenStreetMap `<iframe>` + Subcity/Kebele/House/Landmark), `3. Chapa Hosted Checkout (Test Mode)` ONLY (30-min stock hold), `4. Order Summary` + `Pay ETB ... with Chapa`.
- **My Orders (`/orders`, [OrdersPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/customer/OrdersPage.jsx)):** Order cards with 5-step progress tracker, tracking updates, Chapa verify/retry/cancel, inline Stage-1 correction resubmit form, `I received my order, thank you!`, driver contact `tel:`, **Printable Receipt Modal**, **Request Correction / Cancellation Modal**, and **5-Star Product Review Modal**.

---

### Role 6 — Driver (`AdminLayout` — `/driver/dashboard`)
- **Driver Delivery Queue ([DriverDashboardPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/driver/DriverDashboardPage.jsx)):** Strictly scoped to company-vehicle orders assigned to the signed-in driver (`AdminLayout` displays only `Driver Dashboard`, `Change Password`, `Logout`). Displays **4 KPIs** (`My Assigned`, `Ready / Preparing`, `Out for Delivery`, `Delivered`), status filter chips, mobile-friendly delivery cards with customer `tel:` link, Qebele/address + `Open GPS Pin →` (OpenStreetMap), itemized Crate/Dozen list, optional note input, and lifecycle buttons (`Start Preparing` → `Ready for Dispatch` → `Start Delivery` → `Mark Delivered` / `Delivery Issue`).

---

### Missing or Incomplete Implemented Features (Explicitly Flagged)
1. **Profile & Account Settings Page:** **Not implemented** (sidebar & header contain only `/change-password` and `Logout`).
2. **Forgot Password / Reset Password UI:** **Not implemented** on `/login` (`042_account_recovery_and_security.sql` remains `PREPARED` and unapplied).
3. **Unused Legacy Components:** `pages/customer/StorePage.jsx` is unrouted (`/store` redirects to `/products`); `components/SupplierDetailPage/SupplierInfoCard.jsx` is unmounted.
4. **Expiry Email Cron (`jobs/expiryNotifications.js`):** Implemented as a manual CLI script requiring SMTP config (not scheduled in `server.js`; `expiry_notifications` table in Migration `027` was absent from the `pre_041` schema dump).

---

## 3.4.3 User Interface Prototyping

### 1. Purpose of User Interface Prototyping
User interface prototyping bridges formal system analysis (Use Case, Sequence, Activity, and Analysis Class models) and production frontend engineering. For the **Wube Beverage Management System (BeveraFlow)**, prototyping serves three primary academic and engineering objectives:
1. **Workflow Validation Before Code Modification:** Verifying that complex beverage distribution rules—including strict `Crate` versus `Dozen` packaging enforcement, First-Expired First-Out (FEFO) batch expiry urgency tiers, role-based data redaction (`Staff` cost-free intake and `Driver` price isolation), and the accounting separation between operating expenses and owner withdrawals—are clearly communicated to end users before altering React components.
2. **Design System Standardization:** Establishing reusable visual tokens, accessible color contrast, and consistent navigation across 15+ operational modules in both Light and Dark appearance modes.
3. **Multi-Device Ergonomics Verification:** Testing layout adaptation across Desktop (`1440×900`), Laptop (`1366×768`), Tablet (`768×1024`), and Mobile (`390×844` / `360×800`) viewports prior to frontend refinement.

### 2. Prototyping Tooling & Workspace
Prototyping was conducted using **Google Stitch** integrated directly via the **Antigravity Stitch Model Context Protocol (MCP)** inside the existing **`Wube UI`** workspace (`projects/11402945271978127642`). Existing authentication screens (`Wube Beverage - Forgot Password` and `Wube Beverage - Reset Password`) were preserved and updated via `edit_screens` to reflect the system's active admin-managed 6-digit recovery code workflow, while new operational, financial, and responsive screens were generated with `generate_screen_from_text` and adapted across themes and viewports using `generate_variants`.

### 3. Design System Establishment
Two synchronized enterprise design systems were established in Stitch (`ROUND_EIGHT` `8px` control radius, `Inter` typography with `Noto Sans Ethiopic` fallback for Amharic, `tabular-nums` alignment for all Ethiopian Birr `ETB` amounts, `44px` minimum touch targets, and `overflow-x-auto` table wrappers):
- **Light Enterprise Theme (`assets/9695653237506583433`):** Deep navy (`#0f172a` / `#0f2744`) structural navigation paired with clean light neutral workspaces (`#f8fafc` canvas, `#ffffff` elevated cards, `#e2e8f0` borders), positive green (`#16a34a`) financial/operational indicators, warning amber (`#d97706`), and crimson (`#dc2626`) alert and brand accents.
- **Dark Enterprise Theme (`assets/1819179847356781513`):** Deep navy (`#0f172a`) navigation paired with dark obsidian surfaces (`#0a0e1a` backdrop, `#121826` elevated glass cards, `rgba(255,255,255,0.08)` borders), emerald green (`#22c55e`), amber (`#f59e0b`), and red (`#ef4444`) semantic states.

### 4. Major Interfaces Developed & Business Workflow Alignment

> **[Figure 3.7]:** Wube Beverage Login Interface (`BeveraFlow - Sign In`).  
> ![Wube Beverage Login Interface](../figures/ui-prototyping/fig_3_7_login.png)

**Authentication (`Figure 3.7`):** Presents the split deep-navy/light Sign In screen (`44px` inputs, password visibility toggle, retailer onboarding link, and the explicit admin-managed 6-digit recovery code notice matching the application's security model), alongside the updated Dark-mode Forgot Password and Reset Password screens.

> **[Figure 3.8]:** Main Dashboard Prototype — Light Enterprise Theme (`Executive Dashboard`).  
> ![Main Dashboard Prototype Light](../figures/ui-prototyping/fig_3_8_dashboard_light.png)

> **[Figure 3.9]:** Main Dashboard Prototype — Dark Enterprise Theme (`Executive Dashboard`).  
> ![Main Dashboard Prototype Dark](../figures/ui-prototyping/fig_3_9_dashboard_dark.png)

**Executive Dashboard (`Figures 3.8–3.9`):** Consolidates prototype placeholder KPIs for Total Sales, Total Purchases, Current Stock Value, Retailer Outstanding Debt, Supplier Outstanding Balance, Operating Expenses, and Net Profit with period filters, Revenue vs. Profitability charts, Category Revenue breakdown (`Water`, `Soft Drinks`, `Juice`), Low-Stock alerts, Expiring-Stock urgency badges, Recent Sales, and Recent Purchases.

> **[Figure 3.10]:** Purchase Management Interface (`Purchases & Supplier Stock Intake`).  
> ![Purchase Management Interface](../figures/ui-prototyping/fig_3_10_purchases.png)

**Purchase Management (`Figure 3.10`):** Supports supplier phone search (preserving the rule that suppliers are registered seamlessly during purchase intake rather than via a redundant standalone button), category-locked units (`Crate` vs. `Dozen`), bottle sizes (`0.25L`–`2L`), batch and expiry entry, reactive Subtotal/Grand Total/Remaining Balance calculation across Full Cash, Partial Payment, and Full Credit modes, and the Purchase History / Supplier Payment ledger.

> **[Figure 3.11]:** Sales and POS Interface (`POS Counter & Receipt Preview`).  
> ![Sales and POS Interface](../figures/ui-prototyping/fig_3_11_sales_pos.png)

**Sales and POS (`Figure 3.11`):** Provides a split-pane counter with product search, category filters strictly enforcing `Soft Drinks (Crate)` and `Water / Juice (Dozen)` units, retailer phone lookup showing `Walk-in Cash Only` versus `Credit Authorized` limits, Cash/Mixed/Credit settlement controls, and an inline docked printable receipt preview.

> **[Figure 3.12]:** Inventory, Batch Expiry & Damage Control Interface.  
> ![Inventory Management Interface](../figures/ui-prototyping/fig_3_12_inventory_expiry_damages.png)

**Inventory & Damage Control (`Figure 3.12`):** Displays stock levels by category and product, FEFO batch tables with visually distinct urgency badges (`Expired`, `Critical <=14d`, `Expiring 15–30d`, `Healthy`), a compact `Report Damaged Stock` form supporting `Crate`/`Dozen`/`Bottle` units, and an Admin/Manager `Damage Approval Queue`.

> **[Figure 3.13]:** Retailer Management & Credit Control Interface.  
> ![Retailer Management Interface](../figures/ui-prototyping/fig_3_13_retailers_credit.png)

> **[Figure 3.14]:** Supplier Management & Procurement Ledger Interface.  
> ![Supplier Management Interface](../figures/ui-prototyping/fig_3_14_suppliers.png)

**Retailer & Supplier Management (`Figures 3.13–3.14`):** `Figure 3.13` supports phone search, debt standing filters (`Settled`, `Partial`, `Unpaid`), credit limit authorization, purchase history, and settlement ledgers. `Figure 3.14` provides supplier search, category filtering, purchase order history, and payment tracking without unnecessary standalone creation clutter.

> **[Figure 3.15]:** Delivery Dispatch, Fleet & Qebele Rates Interface.  
> ![Delivery Management Interface](../figures/ui-prototyping/fig_3_15_deliveries_rates.png)

> **[Figure 3.16]:** Operating Expenses & Owner Withdrawals Interface.  
> ![Expenses and Withdrawals Interface](../figures/ui-prototyping/fig_3_16_expenses_withdrawals.png)

**Deliveries, Expenses & Withdrawals (`Figures 3.15–3.16`):** `Figure 3.15` integrates delivery status tracking, company driver assignment (`Seid`, `Biniyam`), and Qebele `01–10` delivery rate configuration (origin `Qebele 02`). `Figure 3.16` enforces an explicit accounting boundary between operating expenses (`Expenses Ledger`) and capital outflows (`Owner Withdrawals Ledger`).

> **[Figure 3.17]:** Reports and Profitability Analysis Interface (`P&L, Cash Flow & Balances`).  
> ![Reports and Profitability Interface](../figures/ui-prototyping/fig_3_17_reports_profitability.png)

**Reports & Profitability Analysis (`Figure 3.17`):** Organizes Overview, Sales, Purchase, Inventory, Expense, Profit & Loss, Cash Flow, Supplier Balances, Retailer Balances, and Damaged-Stock Loss reporting with date filters, CSV export, and Admin month-close locking—explicitly separating Revenue, COGS, Gross Profit, Expenses, Damage Loss, Net Profit, and non-expense Owner Withdrawals.

> **[Figure 3.18]:** Product Catalogue, Categories & Pricing Interface.  
> ![Product Catalogue Interface](../figures/ui-prototyping/fig_3_18_products_catalogue.png)

> **[Figure 3.19]:** Users, Permissions & System Settings Interface.  
> ![Users and Settings Interface](../figures/ui-prototyping/fig_3_19_users_settings.png)

**Catalogue & System Settings (`Figures 3.18–3.19`):** `Figure 3.18` demonstrates category unit rules, size filtering, and Admin-only selling-price override with price history audit logs. `Figure 3.19` combines case-insensitive email search, pinned user rows, role-colored RBAC badges, admin-managed 6-digit recovery actions, and English/`አማርኛ` + Light/Dark preference controls.

### 5. Responsive Layout Verification & Mobile Adaptation

> **[Figure 3.20]:** Responsive Tablet Dashboard Layout (`768×1024`).  
> ![Responsive Tablet Dashboard](../figures/ui-prototyping/fig_3_20_dashboard_tablet.png)

> **[Figure 3.21]:** Responsive Mobile Driver Delivery Queue Interface (`390×844`).  
> ![Responsive Mobile Interface](../figures/ui-prototyping/fig_3_21_driver_mobile.png)

Responsive adaptation was explicitly prototyped for Tablet (`Figure 3.20`) and Mobile (`Figure 3.21`): the `256px` deep navy sidebar collapses into a compact top header bar with a slide-over drawer, multi-column KPI rows stack cleanly (`2×2` on mobile/tablet), data tables remain inside `overflow-x-auto` containers or convert to vertical mobile cards, and the Mobile Driver Portal omits all `ETB` monetary figures in compliance with driver RBAC isolation.

### 6. Influence on the React Frontend Implementation
The Stitch prototypes directly guided structural refinements in the production React + Tailwind CSS codebase:
1. **Deep Navy ERP Shell (`frontend/src/components/layout/AdminLayout.jsx`):** Updated both the desktop `256px` sidebar and mobile top bar to use a consistent deep navy structural surface (`#0f172a` with `.keep-white` contrast protection) across Light and Dark modes, while preserving the clean `#f8fafc` / `#ffffff` Light canvas and `#0a0e1a` / `#121826` Dark canvas via CSS variables in `frontend/src/index.css`.
2. **Unified Admin Page Shell (`frontend/src/pages/admin/ProductsPage.jsx`):** Wrapped the Admin Products management page in `AdminPageShell` and `PageHeader` to match the spacing, accent bar, and back-navigation pattern used across Dashboard, POS, Purchases, Stock, Retailers, and Reports.
3. **Preserved Functional Integrity:** All existing REST API integrations (`api.service.js`, `auth.service.js`), Chapa checkout, FEFO stock rules, English/Amharic `i18next` translations (`en.json` / `am.json`), and Light/Dark theme persistence (`PreferencesContext`) remained intact without introducing mock data or breaking backend business rules.

---

## Cross-Section Consistency Traceability Matrix

| Business Capability | Use Case (`1.4.2`) | Sequence Diagram (`1.4.3`) | Activity Diagram (`3.4.3`) | Analysis Class(es) (`3.4.3`) | UI Screen & Role (`3.4.3`) |
|---|---|---|---|---|---|
| Authentication & Password Rotation | `Authenticate`, `Change Password` | `seq_01` | — | `User` | `/login`, `/register`, `/change-password` (All) |
| Supplier Procurement & Intake | `Record Purchase Intake`, `Supplier Payment` | `seq_02` | `act_01` | `Supplier`, `Purchase`, `PurchaseItem`, `SupplierPayment`, `StockBatch` | `/admin/purchases` (`Admin`/`Manager` full; `Staff` intake-only) |
| Stock, Expiry & Alert Monitoring | `Inspect Stock, Batches, Expiry & Alerts` | `seq_02`, `seq_04` | `act_05` | `StockBatch`, `StockMovement`, `StockAlert` | `/admin/stock` (`Admin`/`Manager`/`Staff`) |
| POS Sale, Credit & FEFO Allocation | `Complete POS Checkout`, `Allocate FEFO Stock`, `Credit Override` | `seq_03`, `seq_07` | `act_02` | `Sale`, `SaleItem`, `Retailer`, `CustomerPayment`, `StockBatch` | `/admin/pos`, `/admin/sales`, `/admin/retailers` (`Admin` credit override/approve) |
| Damaged Stock Write-Off | `Report Damaged Stock`, `Approve / Reject Write-Off` | `seq_04` | `act_03` | `DamageReport`, `StockBatch`, `StockMovement` | `/admin/damages`, `/admin/stock` (`Admin`/`Manager` approve; `Staff` report) |
| Online Ordering, Chapa & Delivery | `Place Online Order`, `Assign Driver`, `Update Status` | `seq_05` | `act_04` | `ShoppingCart`, `CartItem`, `Sale`, `StockReservation`, `Delivery`, `DeliveryRate`, `CompanyDriver` | `/products`, `/cart`, `/checkout`, `/orders`, `/admin/deliveries`, `/driver/dashboard` |
| Expenses, Withdrawals & Reports | `Expenses`, `Withdrawals`, `Reports`, `Close Month` | `seq_06` | — | `Expense`, `OwnerWithdrawal`, `MonthlySnapshot` | `/admin/expenses`, `/admin/withdrawals`, `/admin/reports` (`Admin`/`Manager`) |
| AI Business Assistant | `Query Read-Only AI Business Assistant` | `seq_08` | — | Projections over `Sale`, `Purchase`, `StockBatch`, `Expense` | `/admin/assistant` (`Admin` 20 / `Manager` 17 / `Staff` 5 tools) |
