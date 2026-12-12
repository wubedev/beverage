# Wube Beverage — Analysis-Level Class Diagram Specification (Section 3.4.5)

**Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*  
**Chapter / Section:** CHAPTER THREE — Section 3.4.5: Analysis-Level Class Diagram  
**Prepared For:** Wubshet (Analysis-Level Class Diagram Author)  
**Inspection Mode:** Strict Read-Only Codebase & `wube_db_test` Domain Audit (zero code, configuration, or database modifications)

---

## 1. Chapter 3 Analysis Class Diagram vs. Chapter 4 Database ERD

Before drawing, clearly distinguish these two deliverables in your documentation:

| Dimension | Chapter 3 (Sec. 3.4.5): Analysis-Level Class Diagram | Chapter 4: Physical Database ERD |
|---|---|---|
| **Purpose** | Models **real-world business concepts**, responsibilities, domain attributes, operations/behaviors, and conceptual multiplicities during system analysis. | Models **relational PostgreSQL storage**: exact table names, PK/FK constraints, surrogate IDs, data types (`NUMERIC(14,2)`), junction tables, triggers, and views. |
| **Granularity** | Combines conceptual duplicates where the business sees one concept (e.g., mirrored `payments` + `sale_payments` form one domain **`Payment`** concept) and omits internal technical plumbing. | Shows every physical table (`_migrations`, `supplier_categories`, `payments` vs `sale_payments`, `purchase_payments` vs `supplier_payments`, `v_*` views). |
| **Operations** | **Includes domain operations** (e.g., `allocateFEFO()`, `approveCredit()`, `closeMonth()`). | **No operations** — shows columns, types, PK/FK, and constraints only. |
| **Excluded Infrastructure** | Excludes Express routes, Zod controllers, React pages/hooks, JWT middleware, DB pools, cron runners, and unused legacy tables (`quick_purchases`, `app_settings`). | Includes physical implementation artifacts, indexes, JSONB columns, and system config tables. |

---

## 2. Domain Boundary & Naming Truths (Verified Against Code & `wube_db_test`)

1. **No `Customer` Role Class:** Online buyers authenticate as **`User`** with `role = retailer`, linked `0..1` to **`Retailer`**.
2. **`Retailer` & `CompanyDriver` Use `0..1` Association to `User` (Not Inheritance):** POS Walk-in (`WALK-IN`) and POS-created cash retailers can exist **without** a `User` login (`user_id = NULL`). Official company drivers (`Seid`, `Biniyam`) also exist in `CompanyDriver` even before Admin provisions a `User` account (`user_id = NULL`). Therefore, **`0..1` optional association** (not UML generalization/inheritance) accurately models the business rule.
3. **Real Entity Names:** Damage control uses **`DamageReport`** (`damage_reports`, NOT `stock_damages`). Monthly closing persists **`MonthlySnapshot`** (`monthly_snapshots`); all other P&L/profitability/forecast analytics are computed on demand from sales, allocations, expenses, and damages rather than stored in a `Report` table.
4. **Dual / Legacy Structures Handled Cleanly:**
   - Normalized multi-line sales (`Sale` + `SaleItem` + `SaleAllocation`) co-exist with legacy single-line **`QuickSale`** (`quick_sales`), which still participates in stock deduction, retailer credit exposure, and profitability reports.
   - Regular sale payments mirror across `payments` and `sale_payments`; supplier payments mirror across `purchase_payments` and `supplier_payments`. In an Analysis-Level Class Diagram, model **`SalePayment`**, **`SupplierPayment`**, and **`ExpensePayment`** cleanly as domain payment classes (or note the physical mirroring in Chapter 4).

---

## 3. Core Conceptual Classes (Recommended **20 Core Classes + 2 Enumerations**)

Group classes visually into 5 clean domain packages/regions so the diagram stays readable on a thesis page.

### Group A — Identity, Trading Partners & Fleet
| # | Conceptual Class | Main Responsibilities | Key Domain Attributes | Key Domain Operations |
|---|---|---|---|---|
| 1 | **`User`** | Authenticates into platform, holds RBAC role, tracks forced password rotation & active status. | `username`, `email`, `fullName`, `phone`, `role : UserRole`, `isActive`, `mustChangePassword` | `authenticate()`, `changePassword()`, `resetTemporaryPassword()`, `toggleActive()` |
| 2 | `«enumeration»` **`UserRole`** | Constrains valid platform actors. | `admin`, `manager`, `staff`, `retailer`, `driver` | *(Enumeration — no legacy `'owner'` or `'customer'` literals)* |
| 3 | **`Retailer`** | Represents B2B/Walk-in buyer, active trading status, credit approval standing, and credit limit. | `businessName`, `phone`, `address`, `zone`, `isActive`, `isApproved`, `creditLimit` | `approveForCredit(limit)`, `updateCreditLimit()`, `toggleTradingStatus()`, `calculateOutstandingDebt()` |
| 4 | **`Supplier`** | Represents beverage manufacturer/wholesaler supplying stock across categories. | `name`, `phone`, `email`, `address`, `isActive` | `assignSuppliedCategories()`, `deactivate()`, `calculatePayableDebt()` |
| 5 | **`CompanyDriver`** | Represents official fleet driver (`Seid` / `Biniyam`) eligible for company car dispatch. | `fullName`, `phone`, `vehicleLabel`, `isActive` | `provisionLoginAccount()`, `viewAssignedQueue()` |

### Group B — Beverage Catalogue & Zone Delivery Rates
| # | Conceptual Class | Main Responsibilities | Key Domain Attributes | Key Domain Operations |
|---|---|---|---|---|
| 6 | **`Category`** | Defines top-level beverage classification (`Water`, `Soft Drinks`, `Juice`), base unit (`Crate`/`Dozen`), and size rules. | `name`, `description`, `categoryUnit`, `requiresSize`, `allowedSizes`, `defaultContainer`, `isActive` | `validateSizeRule(size)`, `updateUnitSettings()` |
| 7 | **`Brand`** | Groups beverages within a single category (e.g., `Aqua Addis`, `Coca-Cola`). | `name`, `isActive` | `rename()`, `deactivate()` |
| 8 | **`Product`** | Represents sellable beverage SKU with authoritative selling price, packaging unit factor, and reorder threshold. | `name`, `size`, `container`, `unitPrice`, `reorderLevel`, `piecesPerUnit`, `imageUrl`, `isActive` | `updateSellingPrice(newPrice)`, `updatePackagingConversion()`, `softDeactivate()` |
| 9 | **`DeliveryRate`** | Defines Qebele zone-based transport pricing (`Qebele 01`–`10` from `Qebele 02` hub) per category. | `zone`, `originQebele`, `feePerOrder`, `feePerUnit`, `isActive` | `calculateCategoryFee(qty)` |

### Group C — Procurement & Inventory Management (FEFO)
| # | Conceptual Class | Main Responsibilities | Key Domain Attributes | Key Domain Operations |
|---|---|---|---|---|
| 10 | **`Purchase`** | Records wholesale stock replenishment order from a supplier, total cost, payment status, and void state. | `totalCost`, `amountPaid`, `paymentStatus`, `status`, `notes`, `voidReason` | `recordStockIntake()`, `recordSupplierPayment()`, `voidPurchase(reason)` |
| 11 | **`PurchaseItem`** | Immutable line item linking purchased quantity, batch cost, unit, and expiry date to a `StockBatch`. | `quantity`, `unitCost`, `expiryDate`, `purchaseUnit` | `createStockBatch()` |
| 12 | **`StockBatch`** | Tracks physical lot inventory received from a purchase, remaining on-hand packages/loose units, unit cost, and expiry date for FEFO. | `quantityReceived`, `quantityOnHand`, `looseUnits`, `unitCost`, `expiryDate`, `stockUnit` | `deductFEFO(qty)`, `restoreFromVoid(qty)`, `writeOffDamaged(qty, unit)` |
| 13 | **`StockMovement`** | Immutable append-only audit ledger of every inventory inflow/outflow (`purchase`, `sale`, `void_sale`, `void_purchase`, `damage`, etc.). | `movementType`, `quantity`, `unit`, `referenceType`, `createdAt` | `recordImmutableEntry()` |
| 14 | **`StockReservation`** | Temporarily holds unpurchased online checkout stock (`30-min TTL`) until Chapa confirms or expires. | `quantity`, `unit`, `status`, `expiresAt` | `consume()`, `cancel()`, `expireIfStale()` |
| 15 | **`DamageReport`** | Captures damaged stock incidents (package or bottle level with financial loss) requiring Manager/Admin approval. | `quantity`, `damageUnit`, `packageEquivalent`, `damageValue`, `reason`, `evidenceUrl`, `status`, `rejectionReason` | `submitReport()`, `approveWriteOff()`, `rejectReport(reason)` |

### Group D — Sales, Payment Settlement & Online Ordering
| # | Conceptual Class | Main Responsibilities | Key Domain Attributes | Key Domain Operations |
|---|---|---|---|---|
| 16 | **`Cart` / `CartItem`** | Holds a logged-in retailer's selected beverage quantities and size variants prior to online checkout. | `Cart: updatedAt` / `CartItem: quantity, unit` | `addItem()`, `switchVariantSize()`, `clearSelected()` |
| 17 | **`Sale`** | Core commercial transaction (POS or Online), storing prices, Qebele delivery fees, payment totals, credit/void state, correction review state, and manual refund status. | `subtotal`, `deliveryFee`, `total`, `amountPaid`, `paymentStatus`, `status`, `deliveryType`, `transportOption`, `deliveryZone`, `deliveryAddress`, `isOnline`, `orderReviewStatus`, `refundStatus` | `completeFEFO()`, `voidSale(reason)`, `requestCorrection()`, `submitCorrection()`, `finalCancel()`, `updateRefundStatus()` |
| 18 | **`SaleItem`** | Immutable product line inside a `Sale`, preserving authoritative unit price at sale time (`unit_price` * `quantity`). | `quantity`, `saleUnit`, `unitPrice`, `lineTotal` | `allocateFromBatches()` |
| 19 | **`SaleAllocation`** | Immutable FEFO bridge tying each `SaleItem` to the exact `StockBatch` lots consumed and their `unitCost` (enabling COGS & net profit analysis). | `quantity`, `unitCost`, `createdAt` | `computeAllocatedCOGS()` |
| 20 | **`Payment`** | Domain payment settlement across sales (`payments`/`sale_payments` + `ChapaTransaction` gateway reference) and payables (`purchase_payments`/`supplier_payments`/`expense_payments`), supporting reversal on void. | `amount`, `method`, `reference`, `status`, `paidAt` | `recordInstallment()`, `verifyChapaGateway()`, `reverseOnVoid()` |
| *(Note)* | **`QuickSale`** *(Legacy Parallel Entity)* | Single-line quick-sale transaction (`quick_sales`) bypassing `SaleItem`/`SaleAllocation` while still deducting FEFO `StockBatch` and tracking credit debt. | `quantityCrate`, `price`, `unitCost`, `deliveryCost`, `grandTotal`, `amountPaid`, `paymentStatus`, `status` | `processQuickSale()`, `recordInstallment()` |

### Group E — Fulfillment, Customer Requests, Outflows & Financial Closing
| # | Conceptual Class | Main Responsibilities | Key Domain Attributes | Key Domain Operations |
|---|---|---|---|---|
| 21 | **`Delivery`** | Tracks dispatch lifecycle, official driver assignment history, role-checked transitions, and customer delivery confirmation for a `Sale`. | `status`, `driverAssignedAt`, `deliveredAt`, `customerConfirmedAt`, `assignmentHistory`, `notes` | `assignOfficialDriver()`, `transitionStatus(next)`, `confirmCustomerReceipt()` |
| 22 | **`OrderRequest`** *(+ `OrderCustomerUpdate` timeline note)* | Captures post-checkout customer requests (`address_correction`, `order_correction`, `cancellation`) requiring review, plus audit/customer timeline updates. | `requestType`, `status`, `reason`, `requestedChanges`, `customerMessage`, `internalNote` | `submitRequest()`, `approveRequest()`, `rejectRequest()` |
| 23 | **`Expense`** *(+ `ExpensePayment`)* | Records operating costs (with immediate or credit settlement tracking and Admin-only void reversal). | `description`, `amount`, `category`, `paymentMethod`, `amountPaid`, `paymentStatus`, `status`, `expenseDate` | `recordExpense()`, `settleCreditPayment()`, `voidExpense(reason)` |
| 24 | **`OwnerWithdrawal`** | Tracks owner equity/cash drawings excluded from P&L expenses but deducted from cash flow (Admin-only). | `amount`, `reason`, `withdrawalDate` | `recordWithdrawal()` |
| 25 | **`MonthlySnapshot`** *(+ `AuditLog`)* | Immutable closed-month financial archive storing revenue, COGS, gross/net profit, expenses, damage loss, cash flow, and inventory valuation. | `month`, `revenue`, `costOfGoods`, `grossProfit`, `expenses`, `damageLoss`, `netProfit`, `cashIn`, `cashOut`, `cashFlow`, `inventoryValue` | `closeMonth()` |

*(To keep Wubshet's visual diagram crisp around **18–22 classes**, fold `UserRole` as an `«enumeration»`, combine `Cart`+`CartItem` if compact or keep `Cart` `1 *-- 0..* CartItem`, and represent `AuditLog`, `ProductPriceHistory`, `Review`, `Alert`, `ExpiryNotification`, and `ChapaTransaction` either as concise supporting classes or grouped notes as specified below.)*

---

## 4. Verified Relationships, Semantics & Multiplicities

| Class A | Relationship Type | Multiplicity (A : B) | Class B | Code / DB Justification |
|---|---|---|---|---|
| `User` | Association (manages/acts as) | `0..1` : `0..1` | `Retailer` | `retailers.user_id` is `UNIQUE` and nullable (POS Walk-in & POS-added customers have no `User`). |
| `User` | Association (provisions) | `0..1` : `0..1` | `CompanyDriver` | `company_drivers.user_id` is `UNIQUE` and nullable until Admin provisions login. |
| `Category` | Association (groups) | `1` : `0..*` | `Brand` | `brands.category_id` FK; service requires every brand belong to a category. |
| `Category` | Association (classifies) | `1` : `0..*` | `Product` | `products.category_id` FK NOT NULL. |
| `Brand` | Association (owns) | `1` : `0..*` | `Product` | `products.brand_id` FK. |
| `Category` | Association (prices delivery for) | `1` : `0..*` | `DeliveryRate` | `delivery_rates.category_id` FK (`UNIQUE (category_id, zone)`). |
| `Supplier` | Association (supplies) | `0..*` : `0..*` | `Category` | `supplier_categories` M:N association. |
| `Supplier` | Association (fulfills) | `1` : `0..*` | `Purchase` | `purchases.supplier_id` FK NOT NULL. |
| `User` | Association (records) | `1` : `0..*` | `Purchase` | `purchases.purchased_by` FK NOT NULL. |
| `Purchase` | **Composition** (`*--`) | `1` : `1..*` | `PurchaseItem` | `purchase_items.purchase_id` FK NOT NULL; purchase cannot exist without items. |
| `PurchaseItem` | Association (generates) | `1` : `1` | `StockBatch` | `stock_batches.purchase_item_id` FK NOT NULL (`createPurchase` creates 1 batch per item). |
| `Product` | Association (stocked as) | `1` : `0..*` | `StockBatch` | `stock_batches.product_id` FK NOT NULL. |
| `StockBatch` | Association (logs) | `1` : `0..*` | `StockMovement` | `stock_movements.batch_id` FK NOT NULL. |
| `StockBatch` | Association (loses to) | `1` : `0..*` | `DamageReport` | `damage_reports.batch_id` FK NOT NULL. |
| `Retailer` | Association (holds) | `1` : `0..1` | `Cart` | `carts.retailer_id` (`getOrCreateCart` enforces 1 cart per retailer). |
| `Cart` | **Composition** (`*--`) | `1` : `0..*` | `CartItem` | `cart_items.cart_id` `ON DELETE CASCADE`. |
| `Retailer` | Association (places) | `1` : `0..*` | `Sale` | `sales.retailer_id` FK NOT NULL. |
| `User` | Association (processes) | `1` : `0..*` | `Sale` | `sales.sold_by` FK NOT NULL. |
| `Sale` | **Composition** (`*--`) | `1` : `1..*` | `SaleItem` | `sale_items.sale_id` FK NOT NULL; checkout/order requires `>= 1` item. |
| `Product` | Association (ordered in) | `1` : `0..*` | `SaleItem` | `sale_items.product_id` FK NOT NULL. |
| `SaleItem` | **Composition** (`*--`) | `1` : `0..*` | `SaleAllocation` | `0` while online sale is `pending`; `1..*` once `complete_sale()` allocates FEFO. |
| `StockBatch` | Association (consumed by) | `1` : `0..*` | `SaleAllocation` | `sale_allocations.batch_id` FK NOT NULL. |
| `Sale` | Association (settled by) | `1` : `0..*` | `Payment` | Installment or upfront payments (`payments` / `sale_payments`); `0` for unpaid/credit sales. |
| `Sale` | Association (reserves) | `1` : `0..*` | `StockReservation` | Online orders hold 30-min reservations prior to payment completion. |
| `Sale` | Association (dispatched via) | `1` : `0..1` | `Delivery` | `deliveries.sale_id` `UNIQUE` FK (`0` for unpaid or POS sales; `1` once paid online order enters queue). |
| `CompanyDriver` / `User` | Association (delivers) | `0..1` : `0..*` | `Delivery` | `deliveries.driver_id` nullable until assigned; one driver has `0..*` deliveries. |
| `Sale` | **Composition** (`*--`) | `1` : `0..*` | `OrderRequest` | `order_requests.sale_id` `ON DELETE CASCADE`. |
| `Retailer` | Association (rates) | `1` : `0..*` | `Review` | Product review per delivered/completed `(sale_id, product_id, retailer_id)`. |
| `User` | Association (records) | `1` : `0..*` | `Expense` | `expenses.recorded_by` FK NOT NULL. |
| `User` | Association (withdraws) | `1` : `0..*` | `OwnerWithdrawal` | `owner_withdrawals.withdrawn_by` FK NOT NULL (Admin only). |
| `User` | Association (closes) | `1` : `0..*` | `MonthlySnapshot` | `monthly_snapshots.closed_by` FK NOT NULL (`month` UNIQUE). |

---

## 5. Generalization / Inheritance Decision

- **Use `UserRole` Enumeration (`«enumeration»`)**, NOT empty subclass boxes unless explicitly illustrating role specialization—and **never** turn `Retailer` or `CompanyDriver` into subclasses of `User` because in Wube Beverage:
  - `Retailer` can exist independently of `User` (POS Walk-in & staff-registered cash retailers have `user_id = NULL`).
  - `CompanyDriver` can exist independently of `User` before Admin provisions driver credentials (`user_id = NULL`).
  - Therefore, UML **Association (`0..1` to `0..1`)** is both theoretically cleaner and 100% faithful to the actual domain rules.
- If showing **Payment** cleanly without splitting into 4 tables, either show **`SalePayment`**, **`SupplierPayment`**, and **`ExpensePayment`** as distinct domain settlement classes, OR show one abstract generalization `«abstract» Payment` specialized into `SalePayment`, `SupplierPayment`, and `ExpensePayment` (justified because all three share `amount`, `method`, `reference`, `paidAt`, and settlement validation against a parent receivable/payable!). That is a clean, textbook-grade UML generalization grounded directly in the real business logic.
