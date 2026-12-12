# Student Assignment — Chapter 3, Section 3.4.5: Analysis-Level Class Diagram

- **Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*
- **Student Name:** **Wubshet**
- **Exact Chapter 3 Section:** Section **3.4.5 — Analysis-Level Class Diagram**
- **Reference Document:** `WUBE_ANALYSIS_CLASS_DIAGRAM_SPECIFICATION_WUBSHET.md`

---

## 1. Objective

Create Wube Beverage's **Analysis-Level UML Class Diagram** for Chapter 3 (Section 3.4.5), representing the verified real-world business concepts, domain attributes, responsibilities/operations, relationships, and exact multiplicities of the beverage distribution and profitability platform.

---

## 2. Background & Crucial Distinction (Chapter 3 vs. Chapter 4)

An **Analysis-Level Class Diagram** is **NOT** a Database Entity-Relationship Diagram (ERD):
- **Chapter 3 (Your Task — Analysis Class Diagram):** Models **business-domain concepts** (`Product`, `StockBatch`, `Sale`, `SaleAllocation`, `Retailer`, `Delivery`, `DamageReport`, `MonthlySnapshot`) with **conceptual attributes**, **business operations** (e.g., `deductFEFO()`, `approveForCredit()`, `closeMonth()`), and **multiplicities**.
- **Chapter 4 (Later Chapter — Physical Database ERD):** Models PostgreSQL tables, primary/foreign keys (`sale_id INTEGER FK`), junction tables (`supplier_categories`), JSONB columns, indexes, and duplicated ledger tables (`payments` vs `sale_payments`).

Do **NOT** put React pages (`POSPage`), Express controllers (`sale.controller.js`), JWT middleware, or internal database tables (`_migrations`, `app_settings`, `quick_purchases`) in this diagram.

---

## 3. Exact Tasks to Complete

### Task 1: Draw the Analysis-Level Class Diagram (~20 Core Domain Classes)
Include these **verified business classes**, grouped cleanly into 5 logical areas on your canvas (use `Landscape` or 2 clean sub-views if needed for readability):

1. **Identity, Trading Partners & Drivers:**
   - `User` (`username`, `email`, `fullName`, `phone`, `role : UserRole`, `isActive`, `mustChangePassword` | `authenticate()`, `changePassword()`)
   - `«enumeration» UserRole` (`admin`, `manager`, `staff`, `retailer`, `driver`)
   - `Retailer` (`businessName`, `phone`, `address`, `zone`, `isActive`, `isApproved`, `creditLimit` | `approveForCredit()`, `calculateDebt()`) — linked **`0..1` to `0..1`** with `User` (because Walk-in and POS-added retailers have no login account).
   - `Supplier` (`name`, `phone`, `email`, `address`, `isActive` | `calculatePayableDebt()`)
   - `CompanyDriver` (`fullName`, `phone`, `vehicleLabel`, `isActive` | `provisionLogin()`) — linked **`0..1` to `0..1`** with `User` (unprovisioned driver profile vs provisioned login).

2. **Beverage Catalogue & Delivery Pricing:**
   - `Category` (`name`, `categoryUnit`, `requiresSize`, `allowedSizes`, `defaultContainer`, `isActive` | `validateSizeRule()`)
   - `Brand` (`name`, `isActive`)
   - `Product` (`name`, `size`, `container`, `unitPrice`, `reorderLevel`, `piecesPerUnit`, `isActive` | `updatePrice()`, `softDeactivate()`)
   - `DeliveryRate` (`zone`, `originQebele`, `feePerOrder`, `feePerUnit`, `isActive` | `calculateCategoryFee()`)

3. **Procurement & Inventory Control (FEFO):**
   - `Purchase` (`totalCost`, `amountPaid`, `paymentStatus`, `status`, `notes` | `recordStockIntake()`, `voidPurchase()`)
   - `PurchaseItem` (`quantity`, `unitCost`, `expiryDate`, `purchaseUnit`) — **`1` `*--` `1..*`** composition from `Purchase`
   - `StockBatch` (`quantityReceived`, `quantityOnHand`, `looseUnits`, `unitCost`, `expiryDate`, `stockUnit` | `deductFEFO()`, `writeOffDamaged()`) — **`1` — `1`** from `PurchaseItem`
   - `StockMovement` (`movementType`, `quantity`, `unit`, `referenceType`, `createdAt`) — immutable inventory ledger
   - `StockReservation` (`quantity`, `unit`, `status`, `expiresAt` | `consume()`, `expireIfStale()`)
   - `DamageReport` *(Note: NOT `stock_damages`)* (`quantity`, `damageUnit`, `packageEquivalent`, `damageValue`, `reason`, `status` | `submitReport()`, `approveWriteOff()`, `rejectReport()`)

4. **Sales, Cart & Payment Settlement:**
   - `Cart` (`updatedAt`) **`1 *-- 0..*`** `CartItem` (`quantity`, `unit`)
   - `Sale` (`subtotal`, `deliveryFee`, `total`, `amountPaid`, `paymentStatus`, `status`, `deliveryType`, `transportOption`, `deliveryZone`, `isOnline`, `orderReviewStatus`, `refundStatus` | `completeFEFO()`, `voidSale()`, `updateRefundStatus()`)
   - `SaleItem` (`quantity`, `saleUnit`, `unitPrice`, `lineTotal`) — **`1 *-- 1..*`** composition from `Sale`
   - `SaleAllocation` (`quantity`, `unitCost`) — **`1 *-- 0..*`** from `SaleItem` and **`0..* — 1`** to `StockBatch` (bridges FEFO cost to profitability)
   - `Payment` *(or abstract `Payment` specialized into `SalePayment`, `SupplierPayment`, `ExpensePayment` — include `Chapa` verification note for online payments)*

5. **Delivery Fulfillment, Requests & Financial Outflows:**
   - `Delivery` (`status`, `driverAssignedAt`, `deliveredAt`, `customerConfirmedAt`, `assignmentHistory` | `assignOfficialDriver()`, `transitionStatus()`, `confirmReceipt()`) — **`0..1 — 1`** with `Sale`
   - `OrderRequest` (`requestType`, `status`, `reason`, `requestedChanges`, `customerMessage`, `internalNote` | `approveRequest()`, `rejectRequest()`) — **`0..* --* 1`** with `Sale`
   - `Expense` (`description`, `amount`, `category`, `paymentMethod`, `amountPaid`, `paymentStatus`, `status`, `expenseDate` | `settleCredit()`, `voidExpense()`)
   - `OwnerWithdrawal` (`amount`, `reason`, `withdrawalDate`)
   - `MonthlySnapshot` (`month`, `revenue`, `costOfGoods`, `grossProfit`, `expenses`, `damageLoss`, `netProfit`, `cashFlow`, `inventoryValue` | `closeMonth()`)

*(Briefly explain in prose beneath the diagram that `QuickSale` exists as a parallel single-line POS entity, `OrderCustomerUpdate` & `AuditLog` store timeline/audit trails, and live P&L / forecast reports are dynamically computed rather than stored in a `Report` class.)*

### Task 2: Write Section 3.4.5 Documentation
Include:
1. A brief **introduction** explaining what an Analysis-Level Class Diagram is and how it differs from Chapter 4's Database ERD.
2. **The full UML Class Diagram** (or 1 overview diagram + clean zoomed readability if split logically, though 1 clear Landscape diagram of ~20–22 classes is strongly preferred).
3. A **Class Dictionary Table** summarizing class name, responsibility, key attributes, and operations.
4. A **note explaining key business rules shown in multiplicities** (e.g., why `User`–`Retailer` is `0..1 : 0..1`, why `SaleItem`–`SaleAllocation` is `1 : 0..*`, why `Sale`–`Delivery` is `1 : 0..1`).

---

## 4. Recommended Tools

- **Draw.io (app.diagrams.net)** *(Recommended — standard UML Class boxes with 3 compartments)*
- **StarUML** or **Visual Paradigm**
- **PlantUML** *(Class Diagram syntax with `package`, `enum`, `*--`, `-->`)*

---

## 5. Formatting & Quality Requirements

- Every UML class rectangle must use the standard **3-compartment notation**:
  1. Top: **Class Name** (centered, bold; `«enumeration»` or `«abstract»` stereotype if used).
  2. Middle: **Attributes** (`name : Type` in camelCase domain style, NO `INT`, `VARCHAR(255)`, `PK`, `FK`, or `NOT NULL` SQL syntax!).
  3. Bottom: **Operations** (`operationName()` representing business behaviors).
- Use **filled diamond (`*--`)** for Composition (`Purchase *-- PurchaseItem`, `Sale *-- SaleItem`, `Cart *-- CartItem`, `SaleItem *-- SaleAllocation`), plain solid line with multiplicity numbers (`1`, `0..1`, `0..*`, `1..*`) for Associations, and hollow triangle (`<|--`) only where true `is-a` generalization applies (e.g., `Payment` specializations).
- Export at **300 DPI PNG** or **SVG** in **Landscape** orientation so every label and multiplicity is crisp.

---

## 6. Expected Deliverables to Submit

1. **High-resolution diagram file:** `Figure_3_4_5_Analysis_Class_Diagram.png` (or `.svg`).
2. **Editable source file:** `.drawio`, `.vpp`, `.mdj`, or `.puml`.
3. **Section 3.4.5 Write-up** (intro comparing Analysis Class vs ERD + figure + class dictionary table + multiplicity notes).

---

## 7. What NOT to Include

- Do **NOT** copy all 40 PostgreSQL tables as boxes.
- Do **NOT** label attributes with `PK`, `FK`, `BIGINT`, `TIMESTAMPTZ`, or `JSONB` (keep SQL schema details for Chapter 4).
- Do **NOT** include `POSPage`, `PurchaseController`, `auth.middleware`, `pool.query`, `localStorage`, or unused tables (`quick_purchases`, `app_settings`).
- Do **NOT** invent a `Customer` role, a `stock_damages` class, or a persisted `Report` / `Forecast` entity.
- Do **NOT** connect `Retailer` or `CompanyDriver` to `User` using inheritance (`is-a`) — use `0..1` association.

---

## 8. Final Submission Checklist

- [ ] Every class has Name + Domain Attributes + Business Operations (3 compartments).
- [ ] Zero React components, Express controllers, SQL data types, or `PK`/`FK` labels appear on the diagram.
- [ ] Multiplicities (`1`, `0..1`, `0..*`, `1..*`) and Composition diamonds match `WUBE_ANALYSIS_CLASS_DIAGRAM_SPECIFICATION_WUBSHET.md`.
- [ ] Exact terminology matches Sections 3.4.2–3.4.4 (`Retailer`, `CompanyDriver`, `DamageReport`, `MonthlySnapshot`, `SaleAllocation`, `OrderRequest`).
- [ ] Chapter 3 vs Chapter 4 ERD distinction is clearly written in the accompanying text.
