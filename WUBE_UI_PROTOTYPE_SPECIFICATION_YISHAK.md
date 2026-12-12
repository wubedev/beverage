# Wube Beverage — Interactive UI Prototype Specification (Section 3.6)

**Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*  
**Chapter / Section:** CHAPTER THREE — Section 3.6: User Interface Prototyping  
**Prepared For:** Yishak (Interactive UI Prototype Designer)  
**Inspection Mode:** Strict Read-Only Audit Aligned with Section 3.5 (`WUBE_UI_DESIGN_SPECIFICATION_DANI.md`)

---

## 1. Prototyping Objectives & Tooling

- **Primary Tool:** **Penpot** (recommended — free, browser-based, team shareable via interactive Preview URL + `.penpot` export; **Figma** is an acceptable alternative if using identical styling & prototyping links).
- **Goal:** Build a clickable, visually faithful interactive prototype demonstrating **real Wube Beverage navigation, modal overlays, validation/toast feedback states, and role-based workflows**—without writing backend code or building an APK.
- **Visual Fidelity Baseline (from Section 3.5):**
  - Artboard sizes: **Desktop `1440×900`** (for Web/Admin screens) and **Mobile `390×844`** (for Driver Portal & Mobile Drawer responsiveness check).
  - Exact dark glassmorphism palette: backdrop `#0a0e1a` / `#020617`, cards `#121826` (`rgba(15,23,42,0.7)`) with `1px solid rgba(255,255,255,0.06)`, primary red `#ef4444` / `#dc2626`, module accents (`#22c55e` POS, `#3b82f6` Purchases, `#a855f7` Retailers, `#6366f1` Reports, `#06b6d4` Deliveries/Driver), font `'Inter'` (sans-serif) + tabular numerals on `ETB` metrics.
  - Persistent `AdminLayout` sidebar (`256px` / `w-64`) copied via reusable **Penpot Component / Board** across Admin frames so clicking any nav link switches screens seamlessly.

---

## 2. Recommended Prototype Screen Inventory (**11 Interactive Screens + 5 Modal Overlays**)

| Frame ID | Screen Name & Route | Viewport | Role State Shown | Interactive Overlays / Sub-States |
|---|---|---|---|---|
| **P1** | **Login** (`/login`) | `1440×900` | Unauthenticated | Normal login -> Dashboard (`P3`), or Forced Rotation demo link -> `P2` |
| **P2** | **Forced Password Change** (`/change-password`) | `1440×900` | Temp Password User | Banner notice + Save -> Redirects to `P3` (Admin) or `P11` (Driver) |
| **P3** | **Admin Dashboard** (`/admin`) | `1440×900` | `Admin / Owner` | 8 KPIs (`Available Cash` visible) + Recharts charts + full `256px` sidebar linking `P4`–`P9` |
| **P4** | **POS Checkout** (`/admin/pos`) | `1440×900` | `Admin / Staff` | **Modal O1:** Quick Add Customer; **Modal O2:** Sale Receipt (`#1042`); Zone delivery toggle |
| **P5** | **Purchase Intake** (`/admin/purchases`) | `1440×900` | `Admin / Manager` | **Modal O3:** Confirm Purchase Summary -> Toast & History update |
| **P6** | **Stock & Expiry Management** (`/admin/stock`) | `1440×900` | `Admin / Manager` | Tab switching (`Overview` <-> `Expiry Alerts` <-> `Damage Reports`) |
| **P7** | **Retailers & Credit Limit** (`/admin/retailers`) | `1440×900` | `Admin / Owner` | **Modal O4:** Centered `Edit Credit Limit` (`z-[150]`) -> `Toast` saved banner |
| **P8** | **Reports & Profitability** (`/admin/reports`) | `1440×900` | `Admin / Owner` | Period filter switch (`This Month` / `P&L` tab) + `Close Month` confirmation state |
| **P9** | **Deliveries & Customer Requests** (`/admin/deliveries`) | `1440×900` | `Admin / Owner` | Official Fleet (`Seid` / `Biniyam`) selector, Tab switch to `Customer Requests`, **Modal O5:** `Review & Decide` |
| **P10** | **Retailer Checkout & My Orders** (`/checkout` + `/orders`) | `1440×900` | `Retailer` | Transport toggle (`Pickup` vs `Company Car` Qebele Zone + OSM map) -> Chapa Payment state -> `/orders` 5-step tracker + Request Correction modal |
| **P11** | **Mobile Driver Portal & Nav Drawer** (`/driver/dashboard`) | `390×844` | `Driver` (`Seid`) | Zero financial numbers shown; Status filter chips + stage action button (`Start Delivery` -> `Mark Delivered`) + slide-out mobile nav overlay |

---

## 3. Detailed Screen-by-Screen Prototype Specifications

### P1. Login (`/login`)
- **Purpose:** Entry point demonstrating authentication and role/password-rotation branching.
- **Layout:** Centered `448px` (`max-w-md`) dark glass card on `#0a0e1a` gradient; top-left `<- Back`.
- **Main Components:** Logo/Heading (`Wube Beverage / Sign in to your account`), `Email or Username` field, `Password` field, full-width `#ef4444` `Sign In` button, `Register here` link.
- **Navigation & Connections:**
  - Click `Sign In` (Standard Admin) -> Navigate to **P3 (Admin Dashboard)**.
  - Click `Sign In (First-Time Driver / User)` demo hotspot or banner link -> Navigate to **P2 (Change Password)**.
  - Click `<- Back` -> Link to **P10** / Catalog preview (optional) or self-stay.

### P2. Forced Password Change (`/change-password`)
- **Purpose:** Demonstrates enforced first-login password rotation before portal access (`must_change_password = true`).
- **Layout:** Centered `max-w-md` card matching `Login`.
- **Main Components:** Title `Password Update Required`, user summary (`Biniyam · DRIVER`), amber warning banner (`"You must update your temporary password before continuing"`), `Current / Temporary Password`, `New Password (min 8 chars)`, `Confirm New Password`, `#ef4444` `Save New Password` button, `Sign Out` button (`<- Back` intentionally omitted in forced state).
- **Connections:** `Save New Password` -> Navigate to **P11 (Driver Portal)** (or **P3**); `Sign Out` -> Back to **P1**.

### P3. Admin Dashboard (`/admin`)
- **Purpose:** Central ERP landing hub and persistent sidebar navigation showcase.
- **Layout:** `256px` left `AdminLayout` sidebar + main scroll canvas with `#ef4444` ambient glow & `PageHeader`.
- **Main Components:** 8 KPI cards (`2×4` grid: Sales This Month, Revenue, Collections, Available Cash, Outstanding, Low Stock, Expiring Soon, Inventory Value) + 2 Recharts card visuals (`Daily Sales (Last 30 Days)` bar chart + `Sales by Category` donut/pie chart).
- **Navigation Behavior:** Persistent sidebar links connect directly to **P4 (`POS`)**, **P5 (`Purchases`)**, **P6 (`Stock`)**, **P7 (`Retailers`)**, **P8 (`Reports`)**, **P9 (`Deliveries`)**, plus `Logout` -> **P1**.

### P4. POS Checkout (`/admin/pos`) + Modals O1 & O2
- **Purpose:** Demonstrates Wube Beverage's core sales and payment process (consistent with Sections 3.4.3 & 3.4.4).
- **Layout:** Left flexible beverage catalog + Right `384px` (`w-96`) Cart & Payment sidebar (`#22c55e` green page accent).
- **Main Components:**
  - Left: Category filter tabs (`All`, `Water (Dozen)`, `Soft Drinks (Crate)`, `Juice (Dozen)`), Search box, Brand dropdown, Product grid cards (`ETB` unit price, available count, green `"2 in cart"` badge).
  - Right: Cart line rows (`-` / `2` / `+`), Subtotal / Delivery Fee / Grand Total, Customer search + dropdown + `Walk-in` + `+ Add New` link, `Credit Authorized / Available Credit` status box, Fulfillment dropdown (`Pickup` / `Owner Delivery` + Qebele Zone), Payment Presets (`Full Cash`, `50% Cash`, `Full Credit`), Amount Paid & Method (`Cash`/`Bank Transfer`/`Mobile Money`), Admin checkbox `"Known customer — I authorize credit"`, green `#22c55e` `Complete Sale & Deduct Stock` button.
- **Interactive Overlays & Result:**
  - Click `+ Add New` -> Opens **Modal O1 (`Quick Register Customer`)** -> Click `Save & Select` -> Closes O1 & selects customer.
  - Click `Complete Sale & Deduct Stock` -> Opens **Modal O2 (`Receipt: Sale #1042`)** displaying item lines, Subtotal, Delivery, Total, Paid, Balance -> Click `Close Receipt` -> Returns to cleared **P4**.

### P5. Purchase Intake (`/admin/purchases`) + Modal O3
- **Purpose:** Shows wholesale beverage procurement and batch expiry intake.
- **Layout:** Top `DynamicPurchaseForm` card (`#3b82f6` blue accent) + bottom Purchase History table.
- **Main Components:** Category cards, Phone-first Supplier search/selector, Brand/Product/Size/Qty/Unit Cost/Expiry Date fields, Payment Presets (`Full Cash`, `50%`, `Credit`), blue `Review & Save Purchase` button, History table (`ID`, `Supplier`, `Total`, `Paid`, `Balance`, `Payment Status`).
- **Interactive Overlays & Result:** Clicking save opens **Modal O3 (`Confirm Purchase`)** summarizing batch intake -> Confirm closes O3 and displays emerald success toast on **P5**.

### P6. Stock & Expiry Management (`/admin/stock`)
- **Purpose:** Shows operational inventory monitoring, FEFO expiry warnings, and damage write-off access.
- **Layout:** Horizontal 7-tab bar (`Overview`, `Stock`, `Batches`, `Expiry`, `Damage`, `Movements`, `Alerts`) under `#ef4444` accent.
- **Main Components & Interaction:**
  - Default **Overview** state (`P6a`): 8 KPI cards (clickable `Water` / `Soft Drinks` / `Juice` cards) + 3 chart placeholders (`Stock by Category`, `Stock Status Distribution`, `Quantity by Product`).
  - Click `Expiry` tab -> Switches to **P6b (Expiry Alerts view)** showing red `Expired` & amber `Critical <=14 Days` batch tables.
  - Click `Damage` tab -> Switches to **P6c (Damages Summary view)** with `+ Report Damage` button and Admin/Manager `Approve` / `Reject` badges.

### P7. Retailers & Centered Credit Limit Modal (`/admin/retailers`) + Modal O4
- **Purpose:** Demonstrates retailer debt tracking and centered viewport modal overlay (`z-[150]`).
- **Layout:** `#a855f7` purple accent; 7 KPI cards across top; filter/sort toolbar; 10-col table; pagination bar.
- **Main Components:** Active/Credit/Standing filter dropdowns, retailer rows (`Credit Authorized ★` / `Cash Only`, `Settled` / `Partial` / `Unpaid`), `Credit` action button, `Details` link.
- **Interactive Overlays & Result:** Clicking `Credit` opens **Modal O4 (`Edit Credit Limit`)** centered over `rgba(0,0,0,0.75)` blurred backdrop (fields: `Credit Approved` toggle, `Credit Limit (ETB)`, `Save`). Clicking `Save` closes O4 and shows top-right `ToastContainer` success notification (`z-[250]`).

### P8. Profitability Reports (`/admin/reports`)
- **Purpose:** Demonstrates financial & profitability analysis across periods (`P&L`, Cash Flow, Debt, Snapshots).
- **Layout:** `#6366f1` indigo accent; top `Close Month` / `Export CSV` / `Refresh` buttons; Period preset pills (`This Month`, `Last Month`, `Custom`); 7-tab strip.
- **Main Components & Interaction:** Up to 13 KPI cards (Net Revenue, COGS, Gross Profit, Expenses, Damage Loss, Net Profit, Admin-only Available Cash & Owner Withdrawals), Recharts BarChart + Collection Donut chart. Clicking `P&L & Cash Flow` tab switches to Income Statement & Cash Flow table view (`P8b`).

### P9. Deliveries & Order Requests (`/admin/deliveries`) + Modal O5
- **Purpose:** Shows official company driver assignment (`Seid` / `Biniyam`) and admin review of post-checkout customer requests.
- **Layout:** `#06b6d4` cyan accent; 6 KPI cards; **Official Company Fleet Bar** showing `Seid (0911223322 · Company Car 1)` and `Biniyam (0988776655 · Company Car 2)`; 4 tabs (`All Orders`, `Deliveries`, `Warehouse Pickup`, `Customer Requests`).
- **Interactive Flows:**
  - In `Deliveries` tab: Selecting `Seid — 0911223322 (Company Car 1)` -> clicking `Assign Driver` swaps status pill from `Pending` to `Assigned` + shows top-right toast.
  - Clicking `Customer Requests` tab -> Switches to **P9b** showing request diff card (`Current Address` vs `Requested Changes`). Clicking `Review & Decide` opens **Modal O5** (`Mandatory Decision Note`, `Message to Customer`, `Private Internal Note`, `Approve` / `Reject`).

### P10. Retailer Checkout & Order Tracking (`/checkout` -> `/orders`)
- **Purpose:** Demonstrates the online B2B buyer experience from delivery selection & Chapa payment to live order tracking.
- **Layout:** `MainLayout` sticky top bar (`Products`, `Cart`, `My Orders`, `Sign Out`).
- **Interactive Two-Screen Flow:**
  - **P10a (`/checkout`):** Contact Phone (`09...`), Fulfillment toggle (`Warehouse Pickup` vs `Distributor Delivery`), Option A `Own Transport FREE` vs Option B `Wube Company Car` + Qebele Zone `<select>` + `Use My Current Location` + OSM map preview, Order Summary + Chapa Sandbox card -> Click `Pay ETB 4,850.00 with Chapa` -> transitions to **P10b (`/orders`)**.
  - **P10b (`/orders`):** Green `"Chapa Payment Verified"` banner, **5-step progress tracker**, assigned driver card (`Seid · Call`), `"I received my order, thank you!"` button, and `Request Address / Order Correction` / `Request Cancellation` buttons.

### P11. Mobile Driver Portal & Responsive Drawer (`/driver/dashboard`, `390×844`)
- **Purpose:** Verifies mobile usability and strict financial data isolation for drivers.
- **Layout:** Mobile `390×844` frame with top mobile header (`☰ Wube Beverage`), 2×2 KPI summary cards, 4 horizontal filter chips (`All`, `Assigned`, `Out for Delivery`, `Delivered`), vertical Delivery Cards showing Order #, `Company Car 1`, `Dispatch Ready` green pill, Customer `Call` button, Qebele zone + address + `Open in Maps` link, Item quantities (**NO prices or totals anywhere**), optional Note box, and full-width `#06b6d4` `Start Delivery` / `Mark Delivered` button.
- **Interactive Drawer:** Clicking `☰` opens the slide-out `AdminLayout` mobile drawer (`Driver Dashboard`, `Change Password`, `Logout` + `driver` cyan badge).
