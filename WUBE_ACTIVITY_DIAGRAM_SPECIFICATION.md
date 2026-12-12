# Wube Beverage – Activity Diagram Specification (Section 3.4.4)

**Inspection Status:** Read-only code & `wube_db_test` inspection completed. Zero source code, configuration, or database modifications were performed.

---

## 1. Project Title & Diagram Section

- **Project Title:** Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis
- **Chapter / Section:** CHAPTER THREE — Section 3.4.4: Activity Diagram
- **Target Business Process:** POS Sales and Payment Process
- **Audience:** University student preparing the UML Activity Diagram for Chapter 3 system design documentation.

---

## 2. Scope & Purpose of the Activity Diagram

### 2.1 Primary Scope (Core POS Sales & Payment Flow)
The diagram models the live **in-person Multi-Item POS Sales & Payment Workflow** accessed at `/admin/pos` (`POSPage.jsx`), submitted to `POST /api/sales/checkout` (`sale.routes.js` -> `sale.controller.js` -> `sale.service.js`), and finalized atomically in PostgreSQL via `complete_sale(p_sale_id)` and `fn_allocate_fefo(...)`.

### 2.2 Secondary / Adjacent Sales Entry & Post-Sale Flows (Reference Scope)
Two secondary POS/Sales paths exist in the application and should **not** clutter the main checkout swimlane path, though they are documented below as alternative/post-sale notes:
1. **Single-Product Quick-Sale Form (`/admin/sales`):** `PurchaseSaleForm.jsx` (`mode="sell"`) submits `POST /api/sales/quick` (`saleService.quickSale`), validating an active product match, locking non-admin selling price against `products.unit_price`, running credit/limit validation, deducting `stock_batches` via FEFO inside Node.js, and inserting into `quick_sales` and `stock_movements`.
2. **Post-Sale Credit Payment & Void (`/admin/sales`):** `SalesPage.jsx` supports recording follow-up installment payments on unpaid/partial credit sales (`POST /api/sales/:id/payments` -> `recordSalePayment`; deprecated alias `POST /api/payments`) and voiding completed, undelivered sales (`POST /api/sales/:id/void` -> `void_sale(...)`, restricted to `admin` and `manager`).

### 2.3 Purpose of the Diagram
- Show the complete end-to-end operational flow from **POS login & catalog loading** through **cart assembly, customer & fulfillment selection, upfront/credit payment entry, backend validation, atomic FEFO stock deduction, dual payment ledger recording, and receipt generation**.
- Clearly illustrate **role-dependent credit overrides**, **price-change concurrency guards (`409 PRICE_CHANGED`)**, **Qebele zone delivery fee calculation**, and **error/rollback end paths**.

---

## 3. Verified Actors & Swimlanes

Only authenticated internal operations users with roles `admin`, `manager`, or `staff` can access the POS workflow (`App.jsx:129-130`, `AdminLayout.jsx:7-8`, `sale.routes.js:9-19`). External `customer`/`retailer` accounts and `driver` accounts are blocked (`403 FORBIDDEN`).

For clean thesis diagramming on A4 portrait pages, a **3-swimlane structure** is recommended:

1. **Swimlane 1 — POS Operator (`Admin` / `Manager` / `Staff`)**
   - Authenticates (with password-change check if first login), opens `/admin/pos`, filters & adds catalog items, chooses/registers customer (`Walk-in`, registered retailer, or `+ Add New`), picks fulfillment (`Pickup` or `Owner Delivery` + Qebele zone), selects payment preset/amount/method, optionally enables one-time credit override (**Admin only**), submits checkout, and views receipt.
2. **Swimlane 2 — POS Web Interface (`POSPage.jsx`)**
   - Fetches live catalog (`v_pos_catalog`), active retailers, and active delivery rates; clamps cart quantities to `available` stock; computes live Subtotal, Qebele Category-Grouped Delivery Fee, Grand Total, and Credit Balance using `Decimal.js`; validates client-side rules; sends `POST /api/sales/checkout` (with `shown_total`); displays inline errors or loads `GET /api/sales/:id` receipt modal and refreshes catalog/retailers.
3. **Swimlane 3 — Backend API & PostgreSQL Database (`sale.service.js` + DB)**
   - Enforces JWT + `must_change_password` + RBAC (`admin`, `manager`, `staff`), parses strict Zod schema (`checkoutSchema`), executes single SQL transaction (`BEGIN` ... `COMMIT`/`ROLLBACK`): locks product rows (`FOR UPDATE OF p`), expires stale `stock_reservations`, validates non-expired unit-matched stock, inserts `sales` & `sale_items` with authoritative DB `products.unit_price`, computes Qebele `delivery_rates`, detects price drift (`409 PRICE_CHANGED`), validates payment & credit limits/admin override, writes both `payments` and `sale_payments` ledgers, executes `complete_sale()` -> `fn_allocate_fefo()` to deduct batches & record `sale_allocations` / `stock_movements` / `audit_log`, commits, and returns full sale receipt.

*(Note: If drawn in landscape format, Swimlane 3 may optionally be split into **3. Backend Sales Service** and **4. PostgreSQL Database**.)*

---

## 4. Start and End Points

- **Initial Node (Start):** Filled black circle inside **POS Operator** (or system entry after authentication) when an authorized user (`admin`, `manager`, or `staff`) opens `/admin/pos`.
- **Normal Activity Final Node (Success End):** Concentric circle inside circle (bull's-eye) after the **POS Operator** reviews and closes the generated Receipt Modal (`Sale #<id>`) and the UI refreshes catalog/retailer balances.
- **Exception / Aborted Flow Terminations:** Validation errors and backend rejections return an inline error banner to the **POS Operator / POS Web Interface** so the operator can correct inputs (loops back to editing cart/customer/payment) or abandon the checkout attempt (Flow Final or explicit validation-error branch returning to operator input). Server/transaction failures trigger database `ROLLBACK` before returning the HTTP error message.

---

## 5. Complete Ordered Activity Steps (Primary POS Checkout Flow)

1. **Authenticate & Authorize Session:** User logs in (`JWT` issued); `PrivateRoute` (`App.jsx:120-130`) and backend `authenticate` + `authorize('admin', 'manager', 'staff')` (`auth.middleware.js`, `sale.routes.js`) verify active account, `must_change_password === false`, and permitted role.
2. **Load POS Workspace (`loadData`):** `POSPage.jsx` fetches `GET /api/sales/pos-catalog` (`v_pos_catalog` subtracting active unexpired `stock_reservations`), `GET /api/retailers?is_active=true`, and `GET /api/delivery-rates?activeOnly=true`.
3. **Browse & Build Cart:** Operator filters catalog by category, brand, or search text and clicks product cards or `+` / `-` buttons. `POSPage.jsx` enforces `qty <= available` (`addToCart`, `updateQty`).
4. **Select or Create Customer / Retailer:**
   - Operator clicks **Walk-in** (`GET /api/retailers/walk-in`), selects an existing active retailer from search/dropdown (displaying `Credit Authorized` + `Available Credit` vs `Cash Purchases Only`), OR clicks **+ Add New** (`POST /api/retailers` creating an active, cash-only unapproved customer with `credit_limit = 0`).
5. **Select Fulfillment Mode & Calculate Totals:**
   - Operator selects `pickup` or `owner_delivery`.
   - If `owner_delivery`, operator selects a Qebele `deliveryZone`; `POSPage.jsx` groups cart quantities by category and adds `fee_per_order + (fee_per_unit * category_qty)` per unique category to `subtotalDec` to compute `grandTotal`.
6. **Enter Payment & Credit Options:**
   - Operator selects preset (`Full Cash`, `50% Cash`, `Full Credit`) or enters custom `Amount Paid` (`paymentAmount`) and selects `Method` (`cash`, `bank`, `mobile`), plus optional `Notes`.
   - If `balance > 0` and customer is not credit-approved, an `admin` operator may check `Known customer — I authorize credit for this customer` (and supply `customer_name` + `customer_phone` if Walk-in or unselected).
7. **Submit Checkout (`Complete Sale & Deduct Stock`):** `POSPage.jsx` runs client-side validation (`D3`–`D7`) and sends `POST /api/sales/checkout` including `shown_total: grandTotal`.
8. **Backend Schema & Auth Check:** `sale.controller.js` parses `checkoutSchema.strict()`; `saleService.checkout` opens a DB transaction (`BEGIN`).
9. **Verify Retailer & Lock Stock (`lockAndCheckAvailability`):**
   - Backend checks retailer exists (`404`) and `is_active === true` (`403`).
   - Backend sorts & locks `products` rows (`FOR UPDATE OF p`), validates `is_active` and `active` (`404`) and positive `unit_price` (`422`), calls `expireStaleReservations`, and sums non-expired unit-matched `stock_batches` minus active unexpired `stock_reservations`. If `available_qty < requested`, throws `422 INSUFFICIENT_STOCK` and rolls back.
10. **Create Draft Sale & Authoritative Line Items:** Backend inserts pending `sales` row, fetches authoritative DB `prod.unit_price` (never trusting frontend item prices), inserts `sale_items`, calculates authoritative Qebele `delivery_rates` for `owner_delivery` (throwing `422 DELIVERY_RATE_NOT_CONFIGURED` if missing), and updates `sales` totals.
11. **Price Drift Guard (`shown_total`):** Backend compares DB `total` against frontend `shown_total`. If mismatched, throws `409 PRICE_CHANGED` and rolls back.
12. **Payment & Credit Authorization Enforcement:**
    - Backend rejects `payAmount < 0` or `payAmount > total` (`400 BAD_INPUT`).
    - If `credit = total - payAmount > 0`:
      - If `authorize_credit === true`: verifies actor role is `admin` (or legacy `'owner'`; otherwise `403 FORBIDDEN`). If Walk-in, `resolveOrCreateCreditRetailer` requires valid `customer_name` + normalized Ethiopian `customer_phone` (rejecting `'WALK-IN'`), finds existing active retailer by phone variants or creates a new unapproved retailer (`is_approved = FALSE`, `credit_limit = 0`), updates `sales.retailer_id`, and marks `creditAuthorizedThisSale = true`.
      - Else (`authorize_credit === false`): rejects Walk-in (`422`), rejects unapproved retailer (`422`), locks retailer row (`FOR UPDATE`), sums existing unpaid debt from `v_sale_balance` + active `quick_sales`, and rejects if `current_debt + new_credit > credit_limit` (`422`).
13. **Record Dual Payment Ledgers & Sale Payment Status:**
    - Computes `payment_status`: `'unpaid'` (`payAmount == 0`), `'partial'` (`0 < payAmount < total`), or `'paid'` (`payAmount >= total`).
    - If `payAmount > 0`, inserts into both legacy `payments` and `sale_payments` tables, then updates `sales.amount_paid` and `sales.payment_status`.
14. **Execute Atomic FEFO Allocation (`complete_sale` -> `fn_allocate_fefo`):**
    - Locks `sales` row (`FOR UPDATE`), checks `status == 'pending'`.
    - For each `sale_items` row, locks eligible non-expired unit-matched `stock_batches` ordered by `expiry_date ASC, batch_id ASC FOR UPDATE`, deducts `quantity_on_hand`, inserts `sale_allocations` (capturing batch `unit_cost` for profit analysis) and negative `stock_movements` (`movement_type = 'sale'`).
    - Updates `sales.status = 'completed'` and inserts `'COMPLETE_SALE'` into `audit_log`.
15. **Conditional Credit Override Audit & Commit:** If `creditAuthorizedThisSale`, inserts `'AUTHORIZE_SALE_CREDIT'` into `audit_log`; executes `COMMIT` and loads full receipt via `getSale(sale_id)`.
16. **Display Receipt & Refresh POS UI:** `POSPage.jsx` clears cart/form, displays `Success` banner, fetches `GET /api/sales/:id` to open the **Receipt Modal** (items, subtotal, delivery fee, total, paid, balance), and calls `loadData()` to refresh live stock and retailer credit availability.

---

## 6. Decision Nodes & Exact Guard Conditions

The POS Sales & Payment Activity Diagram contains **14 verified decision points** (`D1`–`D14`):

| ID | Location | Decision Question | True / Yes Branch Condition | False / No Branch Condition |
|---|---|---|---|---|
| **D1** | Session / Route Guard | Is user authenticated, password changed, and role in `['admin','manager','staff']`? | Proceed to load `/admin/pos` (`POSPage`) | Redirect to `/login`, `/change-password`, or return `401`/`403` |
| **D2** | Frontend `POSPage` (`addToCart` / `updateQty`) | Does product have stock and `requestedQty <= available`? | Add/update cart item and recalculate totals | Show inline stock error; keep previous quantity |
| **D3** | Frontend `POSPage` (`handleCheckout`) | Is customer selected OR (`admin` + `authorizeCredit` checked)? | Continue client validation | Show `"Please select a customer or click Walk-in."` |
| **D4** | Frontend `POSPage` (`handleCheckout`) | Is `cart.length > 0` AND (`deliveryType === 'pickup'` OR `deliveryZone` non-empty)? | Continue client validation | Show `"Cart is empty."` or `"Delivery zone is required for Owner Delivery."` |
| **D5** | Frontend `POSPage` (`handleCheckout`) | Is `paidNum <= grandTotal + 0.001`? | Continue client validation | Show `"Amount paid cannot be greater than total sale."` |
| **D6** | Frontend `POSPage` (`handleCheckout`) | Is `balance > 0` (credit portion requested)? | Evaluate **D7** (client credit eligibility) | Proceed to `POST /api/sales/checkout` |
| **D7** | Frontend `POSPage` (`handleCheckout`) | Either (`admin` + `authorizeCredit` with name/phone if Walk-in) OR (`!isWalkIn && isCreditApproved && balance <= availableCredit`)? | Send `POST /api/sales/checkout` | Show credit/limit/approval error banner |
| **D8** | Backend (`sale.service.js` + `stockAvailability`) | Are retailer active AND all products active with positive price AND `available_qty >= needed`? | Insert pending `sales` & `sale_items` | Rollback transaction; return `404` / `403` / `422 INSUFFICIENT_STOCK` |
| **D9** | Backend (`sale.service.js`) | Is `delivery_type === 'owner_delivery'`? | Query active Qebele `delivery_rates` per category (error `422` if missing) & add fee | Keep `delivery_fee = 0` |
| **D10** | Backend (`sale.service.js`) | Does DB `total` match frontend `shown_total` (if provided)? | Validate payment amount (`0 <= payAmount <= total`) | Rollback transaction; return `409 PRICE_CHANGED` |
| **D11** | Backend (`sale.service.js`) | Is `credit = total - payAmount > 0`? | Evaluate **D12** (backend credit check) | Set `payment_status = 'paid'`; continue to **D13** |
| **D12** | Backend (`sale.service.js`) | Is `authorize_credit` true (and actor `admin`/`owner`) OR (`!Walk-in && is_approved && currentDebt + credit <= credit_limit`)? | If Walk-in + override: `resolveOrCreateCreditRetailer`; else lock & verify limit; set `payStatus` (`unpaid`/`partial`) | Rollback transaction; return `403 FORBIDDEN` or `422 BUSINESS_RULE` |
| **D13** | Backend (`sale.service.js`) | Is `payAmount > 0`? | Insert rows into `payments` and `sale_payments`; update `sales` paid amount/status | Keep `amount_paid = 0`, `payment_status = 'unpaid'` |
| **D14** | PostgreSQL (`complete_sale` / `fn_allocate_fefo`) | Can all `sale_items` be fulfilled across non-expired unit-matched `stock_batches` (`expiry_date >= CURRENT_DATE`)? | Deduct FEFO batches, write `sale_allocations`, `stock_movements`, `audit_log`, mark `completed`, `COMMIT` | Raise exception (`Insufficient stock...`); `ROLLBACK` transaction |

---

## 7. Alternative & Exception Flows

### A. Alternative Operational Flows (6 Paths)
1. **Walk-in Full-Cash Sale (`POSPage.jsx:188-201`):** Operator clicks `Walk-in` (`GET /api/retailers/walk-in`), pays full total upfront (`payment_amount === grand_total`), skips credit checks, and completes cash/bank/mobile checkout.
2. **Quick-Register New Customer During Checkout (`POSPage.jsx:204-222, 832-904`):** Operator opens `+ Add New` modal, submits `POST /api/retailers` (creates active cash-only retailer with `is_approved = false`, `credit_limit = 0`), auto-selects the new customer, and completes a full-cash sale (or Admin credit override).
3. **Owner Delivery with Zone-Based Qebele Fees (`POSPage.jsx:161-177`, `sale.service.js:149-171`):** Operator chooses `owner_delivery` and picks a zone; both UI and backend compute `fee_per_order + (fee_per_unit * qty)` once per distinct category in the cart.
4. **Approved Retailer Credit / Partial Payment (`POSPage.jsx:703-718`, `sale.service.js:215-244`):** For an `is_approved` non-Walk-in retailer, operator selects `50% Cash`, `Full Credit`, or custom amount; backend locks retailer row (`FOR UPDATE`), verifies total unpaid debt across `v_sale_balance` + `quick_sales` against `credit_limit`, and writes `partial` or `unpaid` status.
5. **Admin One-Time Credit Authorization (`POSPage.jsx:763-802`, `sale.service.js:204-214, 280-294`):** An `admin` checks `authorizeCredit` for an unapproved or Walk-in/unselected customer (providing name + Ethiopian phone for Walk-in/unselected so backend finds/creates a real retailer record), records the credit sale, and writes an `AUTHORIZE_SALE_CREDIT` audit entry.
6. **Secondary / Post-Sale Sales Paths (`/admin/sales`, `SalesPage.jsx`):**
   - **Quick Sale (`POST /api/sales/quick`):** Single-product crate/unit sale via `PurchaseSaleForm.jsx` into `quick_sales` with FEFO batch deduction.
   - **Subsequent Credit Payment (`POST /api/sales/:id/payments`):** Records installment payment against an existing partial/unpaid `sales` record, writing `sale_payments` + `payments` + `audit_log`.
   - **Void Undelivered Sale (`POST /api/sales/:id/void`):** `admin`/`manager` voids a sale, restoring FEFO batch allocations (`stock_movements = 'void_sale'`), reversing active payment rows, and cancelling active reservations/non-delivered deliveries.

### B. Exception & Error Flows (8 Paths)
1. **Unauthenticated / Forced Password Change / Unauthorized Role (`401` / `403`):** `auth.middleware.js` rejects invalid/inactive sessions or users with `must_change_password = true` (`403 PASSWORD_CHANGE_REQUIRED`); `authorize` blocks non-`admin/manager/staff` roles (`403`).
2. **Client-Side Validation Error (`POSPage.jsx:225-257`):** Empty cart, missing customer, missing delivery zone, payment exceeding total, or unapproved credit shows an inline red alert before any API call is sent.
3. **Insufficient Available / Non-Expired Stock (`422 INSUFFICIENT_STOCK`):** Concurrent checkout or reservation reduces available non-expired unit-matched stock below requested quantity -> transaction rolls back.
4. **Missing Active Delivery Rate (`422 DELIVERY_RATE_NOT_CONFIGURED`):** Selected Qebele `delivery_zone` has no active `delivery_rates` row for a cart item's category -> transaction rolls back.
5. **Catalog Price Changed Between Render & Checkout (`409 PRICE_CHANGED`):** Authoritative DB `unit_price` + delivery total differs from `shown_total` -> transaction rolls back so the customer is never charged an unexpected price (`POSPage` alerts operator to reload/retry).
6. **Unauthorized Credit / Price Override Attempt (`403 FORBIDDEN`):** Non-admin sends `authorize_credit: true` in checkout (`sale.service.js:205`) or submits custom selling price in `quickSale` (`sale.service.js:502-512`) -> rejected and rolled back.
7. **Credit Rule or Limit Violation (`422 BUSINESS_RULE`):** Walk-in/unapproved customer tries partial/zero payment without override, or `currentDebt + newCredit > credit_limit` -> rejected and rolled back.
8. **FEFO Allocation Failure or Network Error (`500` / Network Catch):** If `fn_allocate_fefo` raises an exception mid-loop or HTTP fails (`POSPage.jsx:304-308`), DB `ROLLBACK` restores all state and UI displays failure feedback without clearing cart (cart only clears when `res.success === true`).

---

## 8. Relevant Role Differences (`admin`, `manager`, `staff`)

| Capability in POS & Sales Workflow | `admin` | `manager` | `staff` | Source Evidence |
|---|---|---|---|---|
| Access `/admin/pos` & `/admin/sales` UI | Yes | Yes | Yes | `App.jsx:129-130`, `AdminLayout.jsx:7-8` |
| Load `pos-catalog`, active retailers, walk-in, delivery rates | Yes | Yes | Yes | `sale.routes.js:12`, `retailer.routes.js:9,13` |
| Quick-add cash-only customer (`+ Add New`) | Yes | Yes | Yes | `POSPage.jsx:208`, `retailer.routes.js:16` |
| Process checkout (`POST /api/sales/checkout`) | Yes | Yes | Yes | `sale.routes.js:9` |
| Use approved retailer credit (`credit_limit` enforced) | Yes | Yes | Yes | `POSPage.jsx:240-257`, `sale.service.js:215-244` |
| **One-time credit override (`authorize_credit` checkbox)** | **Yes** | **No (`403`)** | **No (`403`)** | `POSPage.jsx:41, 763`, `sale.service.js:20-22, 205` |
| Submit custom selling price on Quick Sale (`/api/sales/quick`) | **Yes** | **No (`403`)** | **No (`403`)** | `sale.service.js:502-516` |
| Record post-sale installment payments (`POST /api/sales/:id/payments`) | Yes | Yes | Yes | `sale.routes.js:17-18` |
| View `GET /api/sales/balance` & Void Sale (`POST /api/sales/:id/void`) | **Yes** | **Yes** | **No (`403`)** | `sale.routes.js:11, 16`, `SalesPage.jsx` |

---

## 9. Recommended Swimlane Structure

Draw **3 vertical swimlanes** side-by-side from left to right:
1. **Left Swimlane:** `POS Operator (Admin / Manager / Staff)`
2. **Center Swimlane:** `POS Frontend (POSPage.jsx)`
3. **Right Swimlane:** `Backend API & PostgreSQL DB`

*(Why 3 swimlanes: It cleanly shows human actions, browser validation/UI updates, and atomic server+DB execution without squeezing text into 4+ narrow columns on an A4 page.)*

---

## 10. Recommended Activity Diagram Layout

- **Orientation:** Top-to-Bottom vertical flow (`Portrait` orientation preferred for a Word/LaTeX thesis chapter; or `Landscape` if expanding Backend and PostgreSQL into 2 separate columns).
- **Visual Grouping:** Wrap Steps 9–15 inside a dashed boundary box in the right swimlane labeled **`Database Transaction (BEGIN ... COMMIT / ROLLBACK)`** so examiners immediately see atomicity across stock locking, pricing verification, payment ledger writes, and FEFO deduction.
- **Looping Validation Errors:** Route client-side errors (`D2`–`D5`, `D7`) and recoverable backend errors (`D8`–`D12`) back up to a **Merge Diamond** above `Build Cart / Review Payment & Customer` in the `POS Operator` swimlane (or show an Error Banner step leading back to input correction) rather than leaving dangling arrows.
- **Keep Diagram Clean:** Place Quick-Sale (`/admin/sales`) and Post-Sale Credit Payment / Void as a short footnote or separate callout box rather than adding 10 extra diamonds inside the main checkout flow.

---

## 11. UML Notation Guidance (For the Student)

Follow standard **UML 2.x Activity Diagram** symbols consistently:
- **Initial Node:** Solid black filled circle (`●`) — only one at the top of the process.
- **Activity / Action Nodes:** Rounded rectangles with **verb-noun** labels (e.g., *Add Product to Cart*, *Lock Products & Check Stock*, *Allocate Stock Using FEFO*).
- **Control Flow Arrows:** Solid lines with open arrowheads showing execution order; arrows crossing swimlane borders represent handoffs (e.g., API request / HTTP response).
- **Decision Node:** Diamond (`◇`) with **one incoming arrow** and **two or more outgoing arrows**, every outgoing arrow labeled in square brackets `[condition]` (e.g., `[Owner Delivery]`, `[Pickup]`, `[Yes]`, `[No]`).
- **Merge Node:** Diamond (`◇`) with **multiple incoming arrows** and **one outgoing arrow** (used when error-correction loops or `Owner Delivery` / `Pickup` branches rejoin the main sequence before Checkout).
- **Swimlanes (Partitions):** Vertical columns separated by solid lines with bold role/component headers across the top.
- **Activity Final Node:** Bull's-eye (`◉`) for completed transaction receipt closure; **Flow Final Node** (`⊗`) for aborted error paths if not looped back for retry.

---

## 12. Clear Text-Based Workflow for Drawing

Below is a clean, step-by-step text walkthrough and logical Mermaid representation a student can follow directly in Draw.io, StarUML, Lucidchart, or Visual Paradigm.

```text
[● Initial Node] (Swimlane 1: POS Operator)
  │
  ▼
[1. Open POS Page (/admin/pos)] ──► (Swimlane 2: POS Frontend)
                                       │
                                       ▼
                                    [2. Load Active Catalog (v_pos_catalog),
                                        Active Retailers & Delivery Rates]
                                       │ (Swimlane 3: Backend & DB returns data)
                                       ▼
◄── (Merge Node: Ready for Cart / Retry Input) ◄────────────┐
  │                                                         │
  ▼                                                         │
[3. Select Products & Adjust Quantities]                    │
  ├─► ◇ D2: [qty <= available?]                             │
  │      ├─ [No] ──► [Show Stock Warning] ──────────────────┤
  │      └─ [Yes] ─► [Update Cart & Totals]                 │
  ▼                                                         │
[4. Choose Customer: Walk-in / Search Retailer / + Add New] │
  ├─ (If + Add New: Modal -> POST /api/retailers -> Select) │
  ▼                                                         │
[5. Select Fulfillment Type]                                │
  ├─► ◇ Delivery Type?                                      │
  │      ├─ [Owner Delivery] ─► [Select Qebele Zone ->      │
  │      │                       Compute Category Fees]     │
  │      └─ [Pickup] ─────────► [Delivery Fee = 0]          │
  ▼ (Merge Fulfillment)                                     │
[6. Enter Payment Amount (Full Cash / 50% / Full Credit /   │
    Custom), Method (Cash/Bank/Mobile) & Notes]             │
  ├─ (If Admin & Credit Needed: Optional Check              │
  │   "Authorize Credit" + Name/Phone if Walk-in)           │
  ▼                                                         │
[7. Click "Complete Sale & Deduct Stock"]                   │
  ▼ (Swimlane 2: Frontend Validation)                       │
  ◇ D3-D7: [Valid Customer, Cart, Zone, Paid <= Total,      │
            & Credit Rules Met?]                            │
     ├─ [No] ──► [Display Inline Validation Error] ─────────┤
     └─ [Yes] ─► [Send POST /api/sales/checkout             │
                  (with shown_total)] ──► (Swimlane 3)      │
                                            │               │
  ┌── TRANSACTION: BEGIN ───────────────────▼─────────────┐ │
  │ [8. Verify Auth, Active Retailer & Lock Products      │ │
  │     (FOR UPDATE) + Expire Stale Reservations]         │ │
  │   ◇ D8: [Retailer/Products Active & Stock Available?] │ │
  │     ├─ [No] ─► [ROLLBACK & 403/404/422] ──────────────┼─┤
  │     └─ [Yes]                                          │ │
  │   [9. Insert Pending Sale & Authoritative Price Lines]│ │
  │   ◇ D9: [Owner Delivery?]                             │ │
  │     ├─ [Yes] ─► [Lookup Qebele Delivery Rates & Add]  │ │
  │     └─ [No]  ─► [Fee = 0]                             │ │
  │   ◇ D10: [DB Total == shown_total?]                   │ │
  │     ├─ [No] ─► [ROLLBACK & 409 PRICE_CHANGED] ────────┼─┤
  │     └─ [Yes]                                          │ │
  │   ◇ D11-D12: [Credit > 0 -> Admin Override OR         │ │
  │               Approved Retailer Within Limit?]        │ │
  │     ├─ [No] ─► [ROLLBACK & 403/422 Credit Error] ─────┼─┤
  │     └─ [Yes] (If Admin+WalkIn: Resolve/Create Customer│ │
  │   ◇ D13: [payment_amount > 0?]                        │ │
  │     ├─ [Yes] ─► [Insert payments + sale_payments;     │ │
  │     │            Set paid/partial]                    │ │
  │     └─ [No]  ─► [Set unpaid]                          │ │
  │   [10. Call complete_sale() -> fn_allocate_fefo()]    │ │
  │     (Deduct oldest non-expired stock_batches, insert  │ │
  │      sale_allocations, stock_movements, audit_log,    │ │
  │      update sales.status = 'completed')               │ │
  │   ◇ D14: [FEFO Allocation Succeeded?]                 │ │
  │     ├─ [No] ─► [ROLLBACK & Error] ────────────────────┼─┘
  │     └─ [Yes] ─► [If Credit Override: Audit Log]       │
  │                 [COMMIT & Return Receipt JSON]        │
  └───────────────────────────────────────────────────────┘
                                            │
◄── (Swimlane 2 receives 201 Created) ◄─────┘
  │
  ▼
[11. Clear Cart/Form, Show Success Banner, Fetch Receipt
     (GET /api/sales/:id), Display Receipt Modal, Reload Catalog]
  │
  ▼ (Swimlane 1: POS Operator)
[12. Review & Close Receipt Modal]
  │
  ▼
[◉ Activity Final Node]
```

*(Note: A compact Mermaid `flowchart TD` sketch using the exact steps above can also be auto-rendered in Markdown previews, though the student should re-draw using formal UML swimlane partitions and standard UML diamonds/rounded rectangles in their diagramming tool.)*

---

## 13. Verified Source-Code Evidence

| Layer | Exact File / Object | Verified Evidence & Line References |
|---|---|---|
| Frontend Routes | `frontend/src/App.jsx` | `lines 120-130`: `/admin/pos` (`POSPage`) and `/admin/sales` (`SalesPage`) guarded by `PrivateRoute roles={['admin', 'manager', 'staff']}` |
| Admin Sidebar | `frontend/src/components/layout/AdminLayout.jsx` | `lines 7-8`: `POS` (`/admin/pos`) and `Sales` (`/admin/sales`) visible to `['admin', 'manager', 'staff']` |
| POS Page UI & Logic | `frontend/src/pages/admin/POSPage.jsx` | `lines 31, 40-41`: `paymentReference` state, `canAuthorizeCredit = user?.role === 'admin'`; `lines 59-78`: `loadData()`; `lines 108-152`: stock checks; `lines 155-186`: `Decimal` subtotal, grouped category delivery fees, grand total, balance; `lines 188-222`: `useWalkIn` & `handleCreateCustomer`; `lines 225-312`: `handleCheckout` validation, `shown_total`, receipt fetch, refresh; `lines 691-817`: presets, Cash/Bank/Mobile `<select>`, Admin credit override checkbox; `lines 831-970`: Quick Add Customer & Receipt modals |
| Quick-Sale Form UI | `frontend/src/components/PurchaseSaleForm.jsx` | `lines 540-671`: Single-product Quick Sale customer/retailer picker, presets, `cash`/`bank`/`mobile`/`other` `<select>`, Admin credit override |
| Sales History UI | `frontend/src/pages/admin/SalesPage.jsx` | `lines 1-378`: Quick-Sale host, POS sales history table, `getSale` detail modal, installment payment recording (`recordSalePayment` / `recordQuickSalePayment`), `Void Sale` restricted to `admin`/`manager` |
| Backend Auth Guard | `backend/middleware/auth.middleware.js` | `lines 1-100`: JWT verification, live DB user reload (`is_active`, `token_version`, `password_changed_at`, `must_change_password` -> `403 PASSWORD_CHANGE_REQUIRED`), `authorize(...roles)` |
| Sale Routes | `backend/routes/sale.routes.js` | `lines 9-19`: `checkout`, `quick`, `quick-list`, `pos-catalog`, `listSales`, `getSale`, `payments`, `quick/:id/payments` require `admin`/`manager`/`staff`; `balance` and `void` require `admin`/`manager` |
| Retailer Routes | `backend/routes/retailer.routes.js` | `lines 9, 13, 16`: `listRetailers`, `walk-in`, and `POST /` (quick add) allow `admin`/`manager`/`staff`; `approveRetailer` and `toggleRetailerStatus` require `admin` |
| Legacy Payment Routes | `backend/routes/payment.routes.js`, `backend/controllers/payment.controller.js`, `backend/services/payment.service.js` | `GET /api/payments`, `POST /api/payments` (`X-Deprecated: true`) delegating to `saleService.recordSalePayment` |
| Sale Validation Schemas | `backend/controllers/sale.controller.js` | `lines 20-49`: `checkoutSchema.strict()` (`cash`/`bank`/`mobile`/`chapa`, `shown_total`, `authorize_credit`, `customer_name`, `customer_phone`); `lines 110-171`: `quickSaleSchema`, `salePaymentSchema` |
| Sale Service | `backend/services/sale.service.js` | `lines 20-81`: `isOwnerOrAdmin`, `resolveOrCreateCreditRetailer`, `recordCreditAuthAudit`; `lines 92-304`: `checkout()` atomic transaction; `lines 330-378`: `getSale()`; `lines 380-392`: `voidSale()`; `lines 394-397`: `getPosCatalog()`; `lines 464-690`: `quickSale()`; `lines 713-778`: `recordSalePayment()` |
| Stock Availability Lock | `backend/services/stockAvailability.service.js` | `lines 121-208`: deterministic `FOR UPDATE OF p` locking, `expireStaleReservations`, unit-matched non-expired `stock_batches` minus unexpired `stock_reservations` |
| Live `wube_db_test` Views & Functions | PostgreSQL (`wube_db_test`) | Verified live via read-only `SELECT`: `v_pos_catalog`, `v_sale_balance`, `complete_sale(integer)`, `fn_allocate_fefo(integer, integer, integer)`, and `void_sale(integer, text, integer)` |

---

## 14. Unresolved Implementation Issues & Discrepancies Observed

These verified behaviors/discrepancies were observed during inspection and are documented strictly without modifying code (do not invent fixes inside the diagram):

1. **Unused `paymentReference` Input in POS UI:**
   - `POSPage.jsx` initializes `paymentReference` (`line 31`), includes it in the `checkout` payload (`line 277`), and resets it after checkout (`line 290`), **but no form input renders `paymentReference` in JSX** (`lines 723-755`). Operators selecting `Bank Transfer` or `Mobile Money` cannot type a reference number in the POS screen (nor in `PurchaseSaleForm.jsx` sales mode, `line 630`, which intentionally shows Reference only when `isBuy` is true).
2. **`chapa` Payment Method Schema vs. UI Mismatch:**
   - Backend `checkoutSchema` (`sale.controller.js:31`) permits `'chapa'`, whereas `POSPage.jsx:744-752` only offers `cash`, `bank`, and `mobile` in the UI dropdown (Chapa checkout lives in the online store flow rather than POS).
3. **POS `owner_delivery` Does Not Create a `deliveries` Tracking Record:**
   - `saleService.checkout` (`sale.service.js:149-179`) calculates `delivery_fee`, stores `delivery_type` and `delivery_zone` on `sales`, and calls `complete_sale(sale_id)`, **but neither `saleService.checkout` nor `complete_sale` inserts a row into `deliveries`** (unlike online orders in `online.service.js` and `chapa.service.js`). Therefore, POS `owner_delivery` sales do not enter the driver assignment/delivery tracking queue.
4. **Admin `authorize_credit` Bypasses `credit_limit` Checks Even on Existing Retailers:**
   - In `sale.service.js:204-214`, when `authorize_credit: true` is sent by an `admin`, execution enters the override branch and skips the `retailers FOR UPDATE` debt/limit check (`lines 222-244`), only calling `resolveOrCreateCreditRetailer` if the selected retailer is `WALK-IN`. Any over-limit credit for an existing retailer under `authorize_credit: true` relies solely on the `AUTHORIZE_SALE_CREDIT` audit log.
5. **Legacy `'owner'` Role String Check in `sale.service.js`:**
   - `isOwnerOrAdmin(role)` (`sale.service.js:20-22`) checks `role === 'admin' || role === 'owner'`, whereas route middleware (`sale.routes.js`), frontend guards (`POSPage.jsx:41`, `AdminLayout.jsx`), and active user roles use `'admin'` exclusively.
6. **Dual Payment Ledger Persistence:**
   - Both `checkout` (`sale.service.js:255-268`) and `recordSalePayment` (`lines 739-755`) insert identical active payment records into both the legacy `payments` table (read by `v_sale_balance` and cash flow views) and `sale_payments` (returned by `getSale` for receipt details).
