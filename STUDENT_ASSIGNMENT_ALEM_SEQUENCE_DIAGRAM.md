# Student Assignment — Chapter 3, Section 3.4.3: Sequence Diagram

- **Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*
- **Student Name:** **Alem**
- **Exact Chapter 3 Section:** Section **3.4.3 — Sequence Diagram**
- **Reference Document:** `WUBE_SEQUENCE_DIAGRAM_SPECIFICATION_ALEM.md`

---

## 1. Objective

Produce clean, technically accurate UML Sequence Diagrams for Chapter 3 (Section 3.4.3) showing how Wube Beverage's real actors, React pages, service layer, backend API routes/controllers/services, PostgreSQL database, and Chapa payment gateway communicate over time during the platform's main business workflows.

---

## 2. Background & Scope

All diagrams must strictly reflect the **actually implemented system** and remain consistent with the **Use Case Diagram (3.4.2)** and **Activity Diagram (3.4.4)**:
- Actors: `Admin / Owner`, `Manager`, `Staff`, `Retailer`, `Driver`, and external `Chapa Payment Gateway`.
- Frontend calls go through **`auth.service.js`** and **`api.service.js`** (there is no `src/api/` directory).
- Backend delivery dispatch and online ordering share **`online.routes.js` / `online.controller.js` / `online.service.js`** (there are no separate `delivery.*` or `driver.*` backend files).

You will draw **5 focused Sequence Diagrams** (no more than 5–7 lifelines per diagram so every page remains clear and readable in MS Word / LaTeX).

---

## 3. Exact Tasks to Complete

Draw and write short explanatory paragraphs (3–5 sentences under each figure) for these **5 Sequence Diagrams**:

1. **Figure 3.X1 — Authentication & Forced Password Rotation (SD-1)**
   - **Lifelines:** `User` (`:User`), `Login.jsx / ChangePasswordPage.jsx`, `auth.service.js`, `auth.controller / auth.service`, `PostgreSQL DB (users, audit_log)`
   - **Must show:** `POST /api/auth/login` -> rate-limit & bcrypt verification -> JWT (`8h`) + `LOGIN` audit -> `alt` fragment `[must_change_password == true]` redirecting to `ChangePasswordPage.jsx` -> `POST /api/auth/change-password` -> increment `token_version` + new JWT vs `[else]` direct dashboard redirect.
   - **Must include failure path:** `alt` / return message for invalid password or deactivated account (`401 UNAUTHENTICATED`).

2. **Figure 3.X2 — POS Multi-Item Checkout, Credit Check & FEFO Allocation (SD-2)**
   - **Lifelines:** `POS Operator (Admin / Manager / Staff)`, `POSPage.jsx`, `api.service.js`, `sale.controller / sale.service`, `stockAvailability.service`, `PostgreSQL DB (sales, payments, complete_sale)`
   - **Must show:** Catalog load (`GET /api/sales/pos-catalog`) -> client validation -> `POST /api/sales/checkout` (with `shown_total`) -> `BEGIN` transaction -> `lockAndCheckAvailability()` (`FOR UPDATE OF p`, `expireStaleReservations`) -> insert `sales` & `sale_items` (DB `unit_price`) -> `opt [owner_delivery]` Qebele `delivery_rates` lookup -> `alt` `shown_total` drift guard (`409 PRICE_CHANGED`) -> `opt [credit > 0]` Admin `authorize_credit` override (`resolveOrCreateCreditRetailer` + audit) vs approved retailer limit check (`v_sale_balance + quick_sales`) -> `opt [payAmount > 0]` dual insert into `payments` + `sale_payments` -> `complete_sale()` / `fn_allocate_fefo()` -> `COMMIT` -> `201 Created` -> `GET /api/sales/:id` Receipt Modal.
   - *(Align every step and condition with Section 3.4.4's POS Activity Diagram.)*

3. **Figure 3.X3 — Purchase Intake & Stock Batch Creation (SD-3)**
   - **Lifelines:** `Operations User (Admin / Manager / Staff)`, `PurchasesPage / DynamicPurchaseForm`, `api.service.js`, `purchase.controller / purchase.service`, `PostgreSQL DB (purchases, stock_batches, movements)`
   - **Must show:** `POST /api/purchases` -> `alt [Staff && amount_paid > 0]` `403 FORBIDDEN` -> `BEGIN` -> active supplier verification -> `loop [each item]` `resolvePurchaseProduct` + `purchase_items` + `stock_batches` + `stock_movements ('purchase')` -> `opt [amount_paid > 0]` dual insert (`purchase_payments` + `supplier_payments`) -> `COMMIT` -> `opt [Staff]` `stripPurchaseFinancials()` -> `201 Created`.

4. **Figure 3.X4 — Online Order Checkout & Chapa Payment Verification (SD-4)**
   - **Lifelines:** `Retailer`, `CheckoutPage.jsx / OrdersPage.jsx`, `online.service`, `chapa.service`, `Chapa Payment Gateway`, `PostgreSQL DB`
   - **Must show three clear phases (activation bars):**
     - **A. Order Placement (`POST /api/online/orders`):** stock lock + 30-min `stock_reservations` + pending unpaid `sales` + `order_customer_updates`.
     - **B. Chapa Initialization (`POST /api/chapa/initialize`):** create pending `chapa_transactions` -> `COMMIT` before HTTP -> call Chapa API -> return `checkout_url` -> browser redirect to Chapa.
     - **C. Verification & Fulfillment (`GET /api/chapa/verify/:txRef` or `POST /api/chapa/webhook`):** verify with Chapa outside DB locks -> `BEGIN` -> validate currency/ref/amount -> consume `stock_reservations` -> `complete_sale()` FEFO -> dual `payments` + `sale_payments` -> insert `deliveries ('pending')` -> `COMMIT` -> `200 OK`.

5. **Figure 3.X5 — Official Company Driver Assignment & Delivery Fulfillment (SD-5)**
   - **Lifelines:** `Admin / Owner`, `Driver`, `DeliveriesPage / DriverDashboardPage`, `online.controller / online.service`, `PostgreSQL DB (deliveries, company_drivers)`, `Retailer (OrdersPage)`
   - **Must show:** Admin selects `Seid` or `Biniyam` -> `PATCH /api/online/deliveries/:id/assign` -> guards (paid, completed, `owner_delivery`, active `company_drivers`, no duplicate `409`) -> update `deliveries ('assigned')` -> Driver loads queue (`GET /api/online/deliveries`, `scrubDeliveryRecordForDriver()` hides prices/totals) -> Driver calls `PATCH /api/online/deliveries/:id/status` (`out_for_delivery` -> `delivered`) -> `opt [Customer Confirmation]` Retailer calls `POST /api/online/orders/:id/confirm-delivery`.

---

## 4. Recommended Tools

- **Draw.io (app.diagrams.net)** *(Recommended — free, clean UML Sequence shapes, SVG/PNG 300 DPI export)*
- **Lucidchart**, **Visual Paradigm**, or **StarUML**
- **PlantUML** *(optional if generating vector PNG/SVG cleanly from text)*

---

## 5. Formatting & Quality Requirements

- Use standard **UML 2.x Sequence Diagram notation**:
  - Actor stick figure or `:Actor` header box + rectangular object lifelines (`name : Type`).
  - Vertical dashed lifelines with narrow vertical **activation rectangles** showing execution time.
  - **Synchronous call arrows:** solid line + filled arrowhead (`────▶`), labeled with real HTTP paths or method names (e.g., `POST /api/sales/checkout`).
  - **Return / response arrows:** dashed line + open arrowhead (`- - - - ▷`), showing HTTP status or returned data (e.g., `201 Created { sale }`, `409 PRICE_CHANGED`).
  - **Combined Fragments (`alt`, `opt`, `loop`):** labeled frame box in top-left corner with guard conditions in `[square brackets]` and dashed horizontal separator between `alt` branches.
- Keep lifelines to **5–6 columns per diagram** and place diagrams in **Landscape** if needed so text is never tiny or overlapping.
- Use consistent **exact terminology**: `Retailer` (not external customer/guest for orders), `Qebele`, `ETB`, `FEFO`, `Chapa`.

---

## 6. Expected Deliverables to Submit

1. **Five high-resolution exported diagrams** (`.png` at 300 DPI or `.svg`), named `Figure_3_4_3_SD1_Auth.png` through `Figure_3_4_3_SD5_Delivery.png`.
2. **Source editable diagram file(s)** (`.drawio`, `.vpp`, or `.puml`).
3. **Word/Markdown section text (Section 3.4.3)** containing a brief introduction, the 5 embedded figures with captions, and a short 3–5 sentence walkthrough beneath each diagram.

---

## 7. What NOT to Include

- Do **NOT** invent lifelines that do not exist in Wube Beverage (e.g., no `frontend/src/api/`, no `DeliveryService`, no Redis cache, no email/SMS OTP gateway).
- Do **NOT** mix database schema table design (column data types, PK/FK constraints) into Sequence Diagrams — that belongs in Chapter 4.
- Do **NOT** show unimplemented features (e.g., live GPS truck tracking socket server, automated Chapa API refunds, or Manager credit-limit overrides).
- Do **NOT** put passwords, JWT secrets, or Chapa secret keys in any diagram labels.

---

## 8. Final Submission Checklist

- [ ] All 5 Sequence Diagrams (SD-1 to SD-5) follow UML 2.x lifeline, activation bar, return arrow, and `alt`/`opt`/`loop` notation.
- [ ] Every endpoint URL and service name matches `WUBE_SEQUENCE_DIAGRAM_SPECIFICATION_ALEM.md` (`POST /api/auth/login`, `POST /api/sales/checkout`, `POST /api/purchases`, `POST /api/online/orders`, `POST /api/chapa/initialize`, `GET /api/chapa/verify/:txRef`, `PATCH /api/online/deliveries/:id/assign`).
- [ ] SD-2 matches the exact flow and error guards in Section 3.4.4 (Activity Diagram).
- [ ] Staff payment restrictions (`403` on purchase `amount_paid > 0`, `stripPurchaseFinancials`) and Driver financial scrubbing (`scrubDeliveryRecordForDriver`) are accurately shown.
- [ ] Both high-res images + editable source files + Section 3.4.3 explanatory write-up are ready to merge into Chapter 3.
