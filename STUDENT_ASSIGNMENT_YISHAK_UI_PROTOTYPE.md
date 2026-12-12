# Student Assignment — Chapter 3, Section 3.6: User Interface Prototyping

- **Project Title:** *Design and Implementation of a Platform for Beverage Distribution Operations and Profitability Analysis*
- **Student Name:** **Yishak**
- **Exact Chapter 3 Section:** Section **3.6 — User Interface Prototyping**
- **Reference Documents:** `WUBE_UI_PROTOTYPE_SPECIFICATION_YISHAK.md` and `WUBE_UI_DESIGN_SPECIFICATION_DANI.md`

---

## 1. Objective

Build an **interactive, clickable UI prototype** for Chapter 3 (Section 3.6) that accurately reflects Wube Beverage's dark glassmorphism design system, role-based navigation, and real user workflows (Authentication, Admin Analytics, POS Checkout, Purchases, Stock/Expiry, Retailers Credit Modal, Reports, Deliveries & Driver Assignment, Retailer Chapa Checkout/Orders, and Mobile Driver Portal).

---

## 2. Background & Scope

Unlike **Section 3.5 (Dani's static UI Design documentation and screenshots)**, your **Section 3.6** must let a reviewer **click through realistic user journeys** (navigating via the sidebar, opening/closing modal overlays, switching tabs, seeing toast confirmation feedback, and testing a mobile `390×844` viewport).

You do **NOT** need to write React/backend code or build an Android APK. Use **Penpot** (recommended) or **Figma**.

---

## 3. Exact Tasks to Complete

### Task 1: Set Up Wube Beverage Visual Style Library in Penpot
Create shared color styles and reusable components matching Section 3.5:
- **Colors:** Background `#0a0e1a`, Glass Card `#121826` (`70%` opacity + `rgba(255,255,255,0.06)` border), Primary Red `#ef4444`, POS Green `#22c55e`, Purchases Blue `#3b82f6`, Retailers Purple `#a855f7`, Reports Indigo `#6366f1`, Deliveries Cyan `#06b6d4`.
- **Typography:** `Inter` font; `tabular-nums` alignment on all `ETB` figures.
- **Shared Components:**
  - `AdminSidebar` (`256px` left panel linking Dashboard, POS, Purchases, Stock, Retailers, Reports, Deliveries, Logout).
  - `InputField` & `SelectField` (`44px` height, rounded `8px`, dark slate `#0f172a` fill).
  - `PrimaryButton` (`44px` height, rounded `8px`).

### Task 2: Build **11 Connected Screens + 5 Modal Overlays**
Build and wire these exact screens (`1440×900` desktop for `P1`–`P10`; `390×844` mobile for `P11`):

1. **P1 — Login (`/login`):** Standard `Sign In` -> **P3**; First-time/forced reset path -> **P2**.
2. **P2 — Forced Password Rotation (`/change-password`):** Amber forced-update banner (`<- Back` hidden), `Save New Password` -> **P11** (or **P3**).
3. **P3 — Admin Dashboard (`/admin`):** 8 KPI cards (`Available Cash` included) + Sales BarChart & Category Donut + interactive sidebar linking **P4–P9**.
4. **P4 — POS Checkout (`/admin/pos`) + Overlays:**
   - Click `+ Add New` -> **Modal O1 (`Quick Register Customer`)**.
   - Click `Complete Sale & Deduct Stock` -> **Modal O2 (`Receipt: Sale #1042`)** -> `Close Receipt` returns to **P4**.
5. **P5 — Purchase Intake (`/admin/purchases`) + Overlay:**
   - Supplier phone search, Category/Product/Qty/Cost/Expiry, Presets -> Click `Save` -> **Modal O3 (`Confirm Purchase`)** -> Toast feedback.
6. **P6 — Stock & Expiry Management (`/admin/stock`):**
   - Clickable tabs switching between **Overview (Charts/KPIs)**, **Expiry Alerts**, and **Damages (`+ Report Damage`)**.
7. **P7 — Retailers & Credit Limit (`/admin/retailers`) + Overlay:**
   - 7 KPIs, filters, table -> Click `Credit` -> **Modal O4 (`Edit Credit Limit`)** centered over dark blur backdrop -> `Save` shows top-right green Toast.
8. **P8 — Reports & Profitability (`/admin/reports`):**
   - Switch between **Overview** and **P&L & Cash Flow** tabs + Period presets (`This Month` / `Last Month`).
9. **P9 — Deliveries & Official Driver Assignment (`/admin/deliveries`) + Overlay:**
   - Official Fleet Bar (`Seid`, `Biniyam`), per-order driver assignment, Tab switch to **Customer Requests** -> `Review & Decide` opens **Modal O5**.
10. **P10 — Retailer Chapa Checkout & Order Tracking (`/checkout` -> `/orders`):**
    - Transport option (`Pickup` vs `Wube Company Car` + Qebele Zone + map preview) -> Click `Pay ETB ... with Chapa` -> Transitions to **My Orders (`P10b`)** showing green `"Chapa Payment Verified"` banner, 5-step tracker, driver details, and Request Correction button.
11. **P11 — Mobile Driver Portal (`390×844`, `/driver/dashboard`):**
    - Shows Seid's assigned delivery cards **with zero prices or order totals**, `Call Customer`, `Open in Maps`, `Start Delivery` -> `Mark Delivered` state transition, plus interactive `☰` mobile sidebar drawer overlay.

### Task 3: Write Section 3.6 Documentation
Prepare the Chapter 3.6 write-up containing:
- **3.6.1 Prototyping Objective & Tooling** (why Penpot was chosen + artboard resolutions).
- **3.6.2 Prototype Interaction Flow Map** (table or clean flow showing how `P1`–`P11` and Modals `O1`–`O5` connect).
- **3.6.3 Prototype Screen Previews & Walkthroughs** (exported PNGs of key interactive states + how modal overlays, validation/toast feedback, and mobile responsiveness work).
- **Interactive Prototype Access Link** (public read-only Penpot Preview URL).

---

## 4. Recommended Tools

- **Penpot (`design.penpot.app`)** *(Primary Recommended — free, browser-based, native interactive Flows & Overlays, `.penpot` local backup export)*
- **Figma** *(Acceptable alternative if needed — export `.fig` + share link)*

---

## 5. Formatting & Quality Requirements

- Match Wube Beverage's **exact dark theme colors, fonts, card borders, and Unicode emoji/SVG style** (keep styling identical to Section 3.5 so Sections 3.5 and 3.6 look like one unified platform).
- Every clickable button, tab, sidebar item, and modal close (`✕` / `Cancel` / backdrop) must have an active Penpot prototype wire—no dead links on core demo paths.
- Name all Penpot frames cleanly (`P01_Login`, `P02_ChangePassword`, ..., `O04_EditCreditLimit`).
- Ensure zero `ETB` amounts appear inside **P11 (Driver Portal)** (strictly matches Wube Beverage security policy).

---

## 6. Expected Deliverables to Submit

1. **Live Interactive Prototype Link** (Penpot Preview URL with `Share prototype` enabled).
2. **Exported Source Backup File** (`.penpot` or `.fig`).
3. **Exported Key Flow Screenshots / PDF** (`figures/sec_3_6/`) showing desktop & mobile prototype frames and modal overlays.
4. **Section 3.6 Write-up** (objective, tool rationale, interactive navigation table, screen descriptions, and prototype link).

---

## 7. What NOT to Include

- Do **NOT** invent features absent from the application (no light-mode toggle, no live GPS moving map marker animation, no automated Chapa refund API button, no SMS OTP screen, no Staff access to Reports/Withdrawals).
- Do **NOT** copy-paste backend code, SQL tables, or UML Sequence/Class Diagrams into Section 3.6.
- Do **NOT** replace real Wube Beverage names (`Qebele 02`, `Chapa`, `Seid`, `Biniyam`, `Company Car 1`, `ETB`) with generic placeholder text like *"Lorem ipsum"* or *"$99.00"*.

---

## 8. Final Submission Checklist

- [ ] All 11 frames (`P1`–`P11`) and 5 modal overlays (`O1`–`O5`) match the Section 3.5 dark glassmorphism palette.
- [ ] All sidebar links, tabs, modals, and back/close actions work cleanly in Penpot Presentation/Preview mode.
- [ ] Retailer Chapa checkout (`P10a` -> `P10b`) and Admin `Edit Credit Limit` (`O4`) + `Receipt` (`O2`) modals are fully interactive.
- [ ] Mobile `390×844` Driver Portal (`P11`) includes the mobile hamburger drawer and displays **zero** financial numbers.
- [ ] Penpot share link, `.penpot` backup file, exported flow screenshots, and Section 3.6 text are ready for submission.
