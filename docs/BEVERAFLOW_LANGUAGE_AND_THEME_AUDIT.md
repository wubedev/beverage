# BeveraFlow — Phase 1 Read-Only Audit: English/Amharic i18n & Light/Dark Theme

## 1. Architecture & Dependency Findings
- **Stack (`frontend/package.json`):** React `^18.3.1`, Vite `^5.4.8`, Tailwind CSS `^3.4.13`, React Router DOM `^6.26.2`, Recharts `^2.12.7`, `decimal.js-light` `^2.5.1`, ESLint `^9.11.0`.
- **Internationalization Packages:** Neither `i18next` nor `react-i18next` is currently installed in `frontend/package.json` or `frontend/node_modules/`. Installing `i18next` and `react-i18next` in `frontend/` is genuinely required for Phase 2 and requires user approval before running `npm install`.
- **Existing Theme & Language Settings:** None. No `darkMode` setting exists in `frontend/tailwind.config.js`, and no i18n files or theme context exist yet. `frontend/src/index.css` currently hardcodes a dark-navy palette (`bg-slate-950`, `text-slate-100`, `bg-slate-900/70`, `border-white/5`, white text inputs except `.auth-input`), and pages/components contain inline dark Tailwind classes (`bg-slate-900`, `text-white`, `border-white/10`, etc.).
- **Default Policy Gap:** Both Language (`English`) and Theme (`Light mode`) must load by default for new users, while preserving dark theme compatibility.

---

## 2. User Preference Persistence & Backend/Database Finding
- **Authentication & State (`frontend/src/context/AuthContext.jsx`, `frontend/src/utils/tokenUtils.js`):**
  - JWT token and user profile JSON are stored in `localStorage` (`wube_token`, `wube_user`) and refreshed via `GET /api/auth/profile` / `GET /api/auth/me`.
- **Backend / Database Check (`backend/routes/auth.routes.js`, `backend/db/migrations/`):**
  - `users` table and `/api/auth/profile` have **no** `preferred_language` or `preferred_theme` columns or update endpoint.
- **Safe Strategy (No DB Migration / Backend Edits):**
  - Report this requirement transparently: cross-device preference persistence would require adding user preference columns and an authenticated `PATCH /api/auth/preferences` endpoint in a future approved backend phase.
  - Meanwhile, the frontend will implement a **safe per-user `localStorage` fallback** (`beveraflow_lang_guest` / `beveraflow_lang_user_<id>`, `beveraflow_theme_guest` / `beveraflow_theme_user_<id>`) integrated with `AuthContext` so preferences persist across refresh, navigation, login, and logout without touching `wube_db` or `wube_db_test` or modifying backend code.

---

## 3. Affected Frontend Modules, Pages & Components
- **Shells, Layouts & Shared UI (`33` components):**
  - `frontend/index.html` (pre-render anti-flash theme inline script + `Noto Sans Ethiopic` + `Inter` font links)
  - `src/index.css` (CSS variable tokens for Light default & Dark `.dark` mode, typography/Ethiopic line-height rules, `@media print` receipt rules)
  - `tailwind.config.js` (`darkMode: 'class'`)
  - Layouts: `Header.jsx`, `Footer.jsx`, `AdminLayout.jsx`, `MainLayout.jsx`, `AuthShell.jsx`, `AdminPageShell.jsx`, `PageHeader.jsx`, `BackButton.jsx`, `common/BackButton.jsx`, `ModalPortal.jsx`, `ToastContainer.jsx`, `InstallPrompt.jsx`, `PrivateRoute.jsx`
  - Home sections: `Hero.jsx`, `CategoryBento.jsx`, `FeaturedCarousel.jsx`, `WhyChooseUs.jsx`, `StatsStrip.jsx`, `CtaBanner.jsx`
  - Domain shared forms/modals: `DynamicPurchaseForm.jsx`, `ProperPurchaseForm.jsx`, `PurchaseSaleForm.jsx`, `ProductCard.jsx`, `ProductForm.jsx`, `CategoryFilter.jsx`, `OrderDetailModal.jsx`, `OrderDriverAssignment.jsx`, `SupplierDetailPage/*` (4 cards/tables)
- **Pages (`35` active page files):**
  - Public & Auth (11): `HomePage.jsx`, `ProductsPage.jsx`, `AboutPage.jsx`, `ContactPage.jsx`, `Login.jsx`, `Register.jsx`, `ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx`, `VerifyEmailPage.jsx`, `ChangePasswordPage.jsx`, `Err.jsx`, `Unauthorized.jsx`
  - Customer Store & Orders (4): `CartPage.jsx`, `CheckoutPage.jsx`, `OrdersPage.jsx`, `StorePage.jsx`
  - Driver Portal (1): `DriverDashboardPage.jsx`
  - Admin & Operations ERP (18): `DashboardPage.jsx`, `POSPage.jsx`, `SalesPage.jsx`, `PurchasesPage.jsx`, `StockPage.jsx`, `ProductsPage.jsx` (admin), `AddProductPage.jsx`, `DamagesPage.jsx`, `RetailersPage.jsx`, `RetailerDetailPage.jsx`, `SuppliersPage.jsx`, `SupplierDetailPage.jsx`, `ExpensesPage.jsx`, `WithdrawalsPage.jsx`, `DeliveriesPage.jsx`, `DeliveryRatesPage.jsx`, `ReportsPage.jsx`, `UsersPage.jsx`, `AssistantPage.jsx`
- **Utilities & Helpers:**
  - `src/utils/format.js`, `roleUtils.js`, `orderStatus.js`, `cartErrors.js`, `deliveryCheckout.js`, `driverAssignment.js`, `homeCatalogue.js`, `productFilters.js`

---

## 4. Receipts, Printing & Exports Audit
- **Printable Receipt (`frontend/src/pages/customer/OrdersPage.jsx`):** Uses the browser `window.print()` dialog on the Receipt Modal (`BeveraFlow Receipt`). Switching modal UI labels to `i18next` + ensuring `Noto Sans Ethiopic` and explicit `@media print` light styling renders Amharic cleanly in printed receipts and browser Save-as-PDF without extra PDF libraries.
- **CSV / Excel Exports (`frontend/src/pages/admin/ReportsPage.jsx`, `backend/controllers/report.controller.js`):** Uses backend `GET /api/reports/export/:report` returning `text/csv; charset=utf-8` (not client `xlsx` or `jspdf`). CSV files remain untouched so accounting formulas and DB records are preserved, while frontend export buttons, prompts, and report charts/tables are localized and themed cleanly.

---

## 5. Planned Implementation Order (Pending Approval for `i18next` / `react-i18next`)
1. Install `i18next` and `react-i18next` in `frontend/` once approved.
2. Add pre-paint theme bootstrap & `Noto Sans Ethiopic` font configuration in `frontend/index.html`, `tailwind.config.js` (`darkMode: 'class'`), and `src/index.css` CSS tokens + Light/Dark overrides + print styles.
3. Create `src/i18n/` (`en.json`, `am.json`, `index.js`) organized by module (`common`, `navigation`, `authentication`, `dashboard`, `products`, `purchases`, `sales`, `pos`, `stock`, `retailers`, `suppliers`, `expenses`, `deliveries`, `reports`, `settings`, `notifications`, `validation`, `errors`, `receipts`) and `src/context/PreferencesContext.jsx` synced with `AuthContext`.
4. Add compact accessible **Language (`English` / `አማርኛ`)** and **Theme (`Light` / `Dark`)** selectors to `Header.jsx`, `AdminLayout.jsx` (sidebar & mobile top bar), and `AuthShell.jsx`.
5. Systematically convert all 35 pages, 33 active components, modals, Recharts theme props, status badges, and helpers cleanly without changing business calculations or API contracts.
6. Run automated tests (`node --test`), missing-key parity checks, ESLint, Vite build, and desktop/tablet/mobile browser verification across Light/Dark & English/Amharic.
