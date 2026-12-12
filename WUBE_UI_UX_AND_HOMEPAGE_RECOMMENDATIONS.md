# Wube Beverage — Frontend UI/UX, Homepage & Animation Audit & Recommendations (Read-Only)

**Audit Date:** 2026-12-03  
**Scope:** Strict read-only audit of `frontend/package.json`, `frontend/index.html`, `frontend/tailwind.config.js`, `frontend/src/index.css`, `frontend/public/*`, `frontend/dist/*`, layouts (`MainLayout`, `Header`, `Footer`, `AdminLayout`), homepage components (`Hero`, `FeaturedCarousel`, `CategoryBento`, `StatsStrip`, `WhyChooseUs`, `CtaBanner`), `CustomCursor`, hooks (`useInView`, `useReducedMotion`), all public/customer pages, and all admin pages/shared components.  
**Note:** Live dev servers were not running during this read-only audit; findings are grounded in direct source-code and build-output (`frontend/dist/`) inspection.

---

## 1. Executive UI/UX Summary

The dark slate/red palette (`#020617` / `#121826` with crimson `#dc2626` / `#ef4444` and beverage category accents `#0ea5e9`, `#f59e0b`) gives Wube Beverage a cohesive visual direction, and recent feature modules (Cart variant switching, Checkout Qebele fees/map coordinates, Orders step timeline, Admin `DeliveriesPage` mobile card layout, and Gemini `AssistantPage`) show strong functional capability.

However, user-facing polish, conversion ergonomics, and accessibility are held back by:
1. **Hardcoded / mismatched homepage showcase data** (`FeaturedCarousel` & `CategoryBento` cite products/brands not in the live catalogue and wrong units), plus conflicting brand names (`Adem Muhye Beverages` vs `Wube` vs `Wube Beverage`) and placeholder phone `+251-XX-XXX-XXXX`.
2. **Conversion-blocking Customer Cart & Catalogue UX**: `ProductsPage` bounces users to `/cart` on every `"Order Now"` click (while a superior multi-size `StorePage.jsx` sits orphaned behind a redirect), and `CartPage` deletes items if the quantity input is cleared while typing (plus `index.css` stretches `w-4 h-4` checkboxes to `44px` height).
3. **Oversized unoptimized assets & monolithic JS bundle**: `frontend/dist/assets/index-B2Biu9fi.js` is `1,129,994` bytes (~1.13 MB) with zero route code-splitting, and hero/product images reach `4.13 MB` (`ice-cube.jpg`) and `2.74 MB` (`Coca-Cola.jpg`).
4. **WCAG accessibility & resilience gaps**: sub-AA `text-slate-500` contrast on dark slate, missing modal `role="dialog"` / Escape handlers, light-themed `403`/`404` error pages, `Hero`/`FeaturedCarousel` timers ignoring `prefers-reduced-motion`, and silent fetch failures / missing pagination across several Admin pages.

---

## 2. Branding, Copy & Asset Integrity Issues

### Branding & Copy Contradictions
- **Split Brand Identity:** `frontend/index.html:13`, `frontend/src/components/layout/Footer.jsx:7`, `frontend/src/pages/Login.jsx:44`, `frontend/src/pages/Register.jsx:77`, and `frontend/public/manifest.webmanifest` use **Adem Muhye Beverages**, whereas `frontend/src/components/layout/Header.jsx:19` displays **Wube**, and `frontend/src/components/layout/AdminLayout.jsx:72,146` + `frontend/src/components/home/WhyChooseUs.jsx:42,74` use **Wube Beverage**.
- **Operating Hours Contradiction:** `frontend/src/components/home/StatsStrip.jsx:9` claims `24/7 Fast Service`, contradicting `frontend/src/pages/ContactPage.jsx:34-35` (`Monday – Saturday: 8:00 AM – 6:00 PM`, `Sunday: Closed`).
- **Placeholder Contact Phone:** `frontend/src/pages/ContactPage.jsx:24` displays `+251-XX-XXX-XXXX`.
- **Unconditional Sandbox Copy:** `frontend/src/pages/customer/CheckoutPage.jsx:602-613` displays `"Online Payment (Chapa Test Mode)"` and `"Chapa Hosted Checkout (Sandbox)"` unconditionally.

### Build Bundle & Public Asset Bloat (`frontend/dist/`)
Direct file-size measurement of `frontend/dist/` shows zero route-level lazy loading and multiple unoptimized images:
- **Monolithic JS Bundle:** `frontend/dist/assets/index-B2Biu9fi.js` = **`1,129,994` bytes (~1.13 MB)** (`index-TGN5eYbB.css` = `86,234` bytes). No `React.lazy` / `Suspense` route splitting in `App.jsx`.
- **Oversized Public Images (`frontend/dist/assets/images/`):**
  - `hero/ice-cube.jpg`: `4,133,548` bytes (~4.13 MB)
  - `products/Coca-Cola.jpg`: `2,736,704` bytes (~2.74 MB)
  - `products/Delta water.png`: `1,819,394` bytes (~1.82 MB)
  - `products/Sprite.jpg`: `948,772` bytes (~949 KB)
  - `hero/bubbles.jpg`: `704,830` bytes (~705 KB)
  - `products/one water.jpg`: `172,671` bytes (~173 KB)
- **Fragile Filenames & Dead Video Constants:**
  - `frontend/src/utils/productImages.js:8-9` exports `HERO_VIDEO = '/assets/videos/hero-bg.mp4'` and `HERO_POSTER = '/assets/images/hero/hero-drinks.jpg'`, neither of which exists in `frontend/public/assets/`.
  - `frontend/src/utils/productImages.js:49-82` maps filenames with spaces and a leading hyphen (`- Mirinda Orange.jpg`, `Dega water.jpg`, `Apple mirinda.jpg`, `one water.jpg`).

---

## 3. Homepage, Navigation, CSS & Animation Audit

### Hero (`frontend/src/components/home/Hero.jsx`)
- **Redundant Dead Ternary CTA (`Hero.jsx:82-83,142-157`):** `orderNowTarget` evaluates `isAuthenticated && user?.role === 'retailer' ? '/products' : '/products'`, making both **"Explore Products"** and **"Order Now"** navigate to `/products`. Secondary CTA should route guests to `/register` (wholesale signup) or retailers to `/cart`.
- **Mobile Viewport Missing Bottle Spotlight (`Hero.jsx:162`):** Spotlight card uses `hidden sm:flex`, leaving `<640px` screens with plain text over a dark image.
- **Undersized Mobile Controls (`Hero.jsx:197-230`):** Mobile carousel prev/next arrows (`px-2 text-sm`) and `h-2.5` pagination dots are below the 44×44px accessible touch target.
- **`prefers-reduced-motion` Bypass (`Hero.jsx:75-79`):** Auto-slide `setInterval` does not check `useReducedMotion()`.

### Featured Carousel & Category Bento (`FeaturedCarousel.jsx`, `CategoryBento.jsx`)
- **Hardcoded Mock Inventory (`FeaturedCarousel.jsx:5-54`):** Renders static `FEATURED_ITEMS` instead of live `/api/products` inventory:
  - Includes non-existent products (`Ambo Mineral Water`, `Negus Mango Juice`, `Aqua Addis Spring Water`) missing from `productHierarchy.js:10-36` and `productImages.js:48-83`, causing fallback to `NEUTRAL_BEVERAGE_PLACEHOLDER`.
  - Labels Water and Juice prices as `/ crate` instead of **Dozen**.
  - `FeaturedCarousel.jsx:153-157` omits `onError={handleProductImageError}` and `lines 86-90` ignore `useReducedMotion()`.
- **Dead Property & Outdated Brand Names (`CategoryBento.jsx:10-16,23,36,49`):**
  - Line 10 checks `HIERARCHY.Water?.products?.length || 5`, but `productHierarchy.js:11-19` only defines `brands` (not `products`), so it always falls back to `5`.
  - Card copy cites `Highland, Ambo, Bure` and `Negus, Ambo Juice & Jus Royal`, which do not exist in active `wube_db_test` categories/brands.

### Header, Footer & Layout (`Header.jsx`, `Footer.jsx`, `MainLayout.jsx`)
- **Orphaned Public Pages:** `/about` (`AboutPage.jsx`) and `/contact` (`ContactPage.jsx`) have no navigation links in `Header.jsx` or `Footer.jsx`.
- **Missing Driver Portal Link (`Header.jsx:38-42`):** Only shows `"Admin Portal"` for `['admin', 'manager', 'staff']`, omitting `'driver'` even though `App.jsx:90` grants `driver` access to `/admin/deliveries`.
- **No Cart Badge (`Header.jsx:30-32`):** `"Cart"` link shows no live item count.
- **Bare Footer (`Footer.jsx:1-18`):** Single copyright line only—lacks sitemap links (`/products`, `/about`, `/contact`, `/register`), contact info, or operating hours.

### `CustomCursor.jsx`, Fonts & Keyframes
- **`CustomCursor.jsx:31-59,111-112`:**
  - Fires `setVisible`, `setHovered`, `setLabel`, `setAccent` on every `mousemove` event (excessive React re-renders).
  - Animates `transition-all` over layout properties (`width`, `height`, `-ml-*`, `-mt-*`) with colliding hover margin classes (`-ml-4 -mt-4` alongside `-ml-7 -mt-7`).
  - `index.css:31` keeps `cursor: default` instead of hiding it inside a scoped cursor wrapper, creating a dual cursor, and `CustomCursor.jsx:48` expands over `input, select, textarea`, obscuring text inputs.
- **Unloaded Webfont (`index.css:22`):** Declares `font-family: 'Inter', ...` with no `<link>` in `index.html` or `@font-face`, silently falling back to OS system fonts.
- **Duplicate/Missing Keyframes:** `fadeIn`/`fadein` and `slideUp` are duplicated with different offsets (`16px` in `tailwind.config.js:33-56` vs `20px` in `index.css:148-158`). `AddProductPage.jsx:142` uses `animate-shake`, which is undefined.
- **Service Worker API Cache Gap (`frontend/public/sw.js:58-72`):** Excludes `/api/auth`, `/api/sales`, etc., but forgets `/api/online`, `/api/chapa`, `/api/assistant`.

---

## 4. Page-by-Page Audit: Customer & Public Pages

| Page / Component | Key Findings (`File:Line`) |
|---|---|
| **`ProductsPage.jsx`** (`src/pages/ProductsPage.jsx`) | **1.** Clicking `"Order Now"` adds qty `1` and immediately calls `navigate('/cart')` (`161-174`), forcing round-trips for multi-SKU wholesale orders. **2.** Renders a duplicate `<main>` (`line 213`) inside `MainLayout.jsx:10`. **3.** Guest login prompt modal (`380-409`) lacks `role="dialog"`, `aria-modal="true"`, Escape close, and focus trap. **4.** No pagination. |
| **`StorePage.jsx`** (`src/pages/customer/StorePage.jsx`) | Orphaned by `<Navigate to="/products" replace />` (`App.jsx:55`), yet already implements size grouping (`0.25L`–`2L`), inline quantity selectors, and non-blocking toast feedback. Meanwhile `OrdersPage.jsx:207` still links to `/store`. |
| **`CartPage.jsx`** (`src/pages/customer/CartPage.jsx`) | **CRITICAL UX BUG (`296-305` + `60`):** Quantity input triggers `PUT /online/cart/:id` **on every keystroke**; clearing the box to type `"10"` parses `""` -> `0` and **deletes the item immediately**. **Global Checkbox Bug (`index.css:55-60`):** `input { min-height: 44px }` stretches checkboxes (`184, 223`) to 44px tall. **StrictMode anti-pattern (`30-37`):** `setSelectionInitialized(true)` called inside `setSelectedIds` updater. Native `window.confirm` (`96`) and unlabelled `✕` button (`322-330`). |
| **`CheckoutPage.jsx`** (`src/pages/customer/CheckoutPage.jsx`) | Unconditional `"Chapa Test Mode"` / `"Sandbox"` copy (`602-613`); `<label>` elements missing `htmlFor`/`id` (`356-393, 435-596`); `crypto.randomUUID()` (`68, 281`) throws in non-HTTPS LAN browsers; OpenStreetMap iframe (`521-526`) has no offline fallback. |
| **`OrdersPage.jsx`** (`src/pages/customer/OrdersPage.jsx`) | Silent `loadOrders` failure (`42-51`, `console.error` only — no error UI); stale `/store` link (`207`); `window.print()` (`487`) prints dark-mode chrome + background list due to missing `@media print` CSS (`index.css`); native `alert`/`confirm` (`151, 184, 187`); Receipt & Review modals (`450-558`) lack dialog ARIA/Escape; star buttons (`515-524`) lack `aria-label`; no pagination. |
| **`Login.jsx` & `Register.jsx`** | No `"Forgot Password?"` flow, no password show/hide toggle; `Login.jsx:65` leaks `admin@ademmuhye.com` in placeholder; both import `components/admin/BackButton` (whose default fallback is `/admin`) instead of `components/common/BackButton`. |
| **`Err.jsx` & `Unauthorized.jsx`** | Bright light theme (`bg-gray-50`, `text-gray-900`, `bg-blue-600`) clashes completely with the dark slate/red app theme (`Unauthorized.jsx:5-18`, `Err.jsx:5-18`). |
| **`AboutPage.jsx` & `ContactPage.jsx`** | Orphaned from header/footer navigation; import `admin/BackButton`; `ContactPage.jsx:24` shows `+251-XX-XXX-XXXX`. |

---

## 5. Page-by-Page Audit: Admin Pages & Shared Components

### Shell, Layout & Legacy Debt
- **`AdminLayout.jsx:35-40`:** `roleColors` omits `'driver'`; sidebar uses `h-screen` (`100vh`) rather than `100dvh`; mobile close `✕` (`75-80`) lacks `aria-label` and 44px touch target; 11 of 17 nav items lack `roles` filters (exposed to `driver` and `staff`).
- **`AdminPageShell.jsx:22`:** Calls `window.matchMedia(...)` inline during render instead of using `useReducedMotion()`.
- **Shell & BackButton Inconsistency:** `components/admin/BackButton.jsx` duplicates `components/common/BackButton.jsx`; `WithdrawalsPage.jsx:6` & `UsersPage.jsx:5` import `common/BackButton` without rendering it; `admin/ProductsPage.jsx` & `AddProductPage.jsx` skip `AdminPageShell`; `DamagesPage.jsx:410-442` skips `PageHeader` (no `BackButton`).
- **Full-Page `<a href>` Reloads:** `SalesPage.jsx:124` and `ProperPurchaseForm.jsx:459` break SPA state.
- **Dead / Legacy Components:** `ProperPurchaseForm.jsx` (`fetch('/purchases')` at line 360 without `API_URL`), `ProperPurchaseForm.jsx.backup`, `ProperPurchaseForm.jsx.before-dynamic`, `PurchaseSaleForm.jsx`, `SupplierInfoCard.jsx` (light-mode `bg-white`).

### Operational & Reliability Gaps Across Admin Pages
- **Missing Loading / Error States:**
  - `DashboardPage.jsx:38-47`: missing `.catch()` leaves `loading = true` infinitely if KPIs fail.
  - `SuppliersPage.jsx:161-166`, `DeliveryRatesPage.jsx:23-30`, `WithdrawalsPage.jsx:14-18`, `UsersPage.jsx:14-18`: no loading states or error banners.
  - `SalesPage.jsx:19-50`, `PurchasesPage.jsx:22-31`: swallow fetch errors into `[]`.
- **Excessive Native Browser Dialogs (`prompt`/`alert`/`confirm`):** Used in `SalesPage.jsx:97,101`, `PurchasesPage.jsx:87,94`, `ReportsPage.jsx:119,126`, `UsersPage.jsx:43`, and `CartPage`/`OrdersPage`.
- **Redundant Fetching:**
  - `ReportsPage.jsx:72-104` calls **6 analytics endpoints in parallel** on mount and on every period change, even for hidden tabs and period-independent endpoints (`getStockAnalytics`, `getMonthlySnapshots`).
  - `admin/ProductsPage.jsx:50-54` re-fetches `listCategories` and `listBrands` on every filter toggle; search requires form submit instead of debounced typing.
  - `DynamicPurchaseForm.jsx:665-666` refreshes `suppliers` without re-applying the filter used in `loadData()` (`129-131`).
- **Pagination Gaps:** Only `RetailersPage.jsx`, `ExpensesPage.jsx`, and `DeliveriesPage.jsx` paginate; all other 9 admin list views (`SalesPage`, `PurchasesPage`, `admin/ProductsPage`, `SuppliersPage`, `StockPage`, `DamagesPage`, `WithdrawalsPage`, `UsersPage`, `DeliveryRatesPage`) load unbounded records.
- **Mobile & Responsive Breakages:**
  - Only `DeliveriesPage.jsx:383-413` uses responsive mobile cards (`md:hidden`). Multi-column tables (`StockPage` 13 cols, `SalesPage` 12 cols, `DamagesPage` 9 cols) require wide horizontal scrolling on phones.
  - `DashboardPage.jsx:69` uses `lg:grid-cols-7`, squeezing 7 KPI cards to ~120px at 1024px and wrapping/clipping `ETB` amounts.
  - `AssistantPage.jsx:257` uses `h-[calc(100vh-8rem)] min-h-[540px]`, overflowing compact mobile screens.
  - `SalesPage.jsx:120`, `PurchasesPage.jsx:118`, `DynamicPurchaseForm.jsx:1485` use `grid-cols-2`/`grid-cols-3` without mobile `grid-cols-1` fallback.
- **WCAG Contrast, ARIA & Misc Bugs:**
  - `text-slate-500` on dark slate (~3.9:1) falls below WCAG AA (4.5:1) across badges/subtitles.
  - Custom modals across 9 admin pages lack `role="dialog"`, `aria-modal="true"`, Escape handling, and focus management.
  - `DamagesPage.jsx:768` uses invalid Tailwind class `hover:bg-slate-750`.
  - `StockPage.jsx:882,1509` hides `<img>` on error instead of using `handleProductImageError`.

---

## 6. Missing Pages & Product Capabilities

1. **Product Detail Page (`/products/:id`):** Referenced in `common/BackButton.jsx:10` and backed by `GET /api/online/reviews/:id` (`api.service.js:190`), yet unimplemented—customers submit reviews on `OrdersPage`, but no public/customer page displays reviews, descriptions, or packaging ratios.
2. **Retailer / User Profile Page (`/profile`):** No UI to inspect credit standing/limit, manage saved delivery Qebele/GPS addresses, or change password.
3. **Password Reset Flow (`/forgot-password`, `/reset-password`):** Absent from auth pages.
4. **Admin Category, Brand & Packaging Conversions Management UI:** `api.service.js:19-25, 97-98` already exposes CRUD endpoints for categories, brands, and `packaging_conversions` (needed when bottle-damage reports warn about missing ratios in `DamagesPage.jsx:927`), but no UI exists beyond inline `+ Add` inside `ProductForm.jsx`.

---

## 7. Prioritized Recommendations & Motion Guidelines

### P0 — Fix Before Public Showcase / Production Launch
1. **Fix `CartPage.jsx` Quantity Input & Global Checkbox Rule:** Commit quantity changes on `onBlur` / `Enter` / `+`/`-` stepper instead of `onChange` (`CartPage.jsx:60, 296-305`), and restrict `index.css:55-60` `min-height: 44px` to `input:not([type="checkbox"]):not([type="radio"])`.
2. **Merge `StorePage.jsx` Ergonomics into `ProductsPage.jsx`:** Add inline size chips (`0.25L`–`2L`) + quantity input + non-blocking `"Added to cart"` toast + live Header cart badge instead of redirecting on every click; update `OrdersPage.jsx:207` from `/store` to `/products`.
3. **Replace Hardcoded Homepage & Contact Mocks:** Bind `FeaturedCarousel` to live `GET /api/products`, align `CategoryBento` counts with live DB categories & real brand names, fix `Hero` secondary CTA (`-> /register`), unify the business name & hours across the site, and replace `+251-XX-XXX-XXXX` + unconditional `"Chapa Sandbox"` copy.
4. **Add Resilient Error/Loading States & Dark Theme Consistency:** Fix `DashboardPage.jsx` infinite spinner on fetch failure, add error/retry UI to `OrdersPage`, `SuppliersPage`, `SalesPage`, `PurchasesPage`, `UsersPage`, `WithdrawalsPage`, `DeliveryRatesPage`, and restyle `Err.jsx` & `Unauthorized.jsx` in dark slate/red.

### P1 — Bundle, Mobile, Accessibility & Admin Hygiene
5. **Compress Assets & Code-Split Routes (`frontend/dist/`):** Compress `ice-cube.jpg` (4.13 MB -> <200 KB WebP/AVIF), `Coca-Cola.jpg` (2.74 MB -> <150 KB), `Delta water.png` (1.82 MB -> <150 KB), `Sprite.jpg` (949 KB -> <150 KB), rename space/hyphen filenames, add `React.lazy()` route splitting in `App.jsx` to break up the `1.13 MB` monolithic JS bundle, and fix `sw.js` API exclusion list.
6. **Accessible Dialogs, Contrast & Print Receipts:** Introduce one reusable accessible `Modal` (`role="dialog"`, `aria-modal="true"`, Escape close, focus restore) replacing `alert()`/`prompt()`/`confirm()`, raise `text-slate-500` labels to `text-slate-400`, link `<label htmlFor>` + `id`, add `@media print` CSS for `OrdersPage` & `POSPage` receipts, and use safe UUID fallback (`crypto?.randomUUID?.() ?? ...`) on non-HTTPS LANs.
7. **Admin Mobile & Table Scaling:** Change `DashboardPage.jsx:69` to `grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7`, roll out `DeliveriesPage`-style mobile cards on `SalesPage`, `PurchasesPage`, `OrdersPage`, and `StockPage`, paginate unbounded tables, and make `ReportsPage` fetch each tab lazily.

### P2 — Performance-Safe Beverage Brand Animations & Missing Screens
8. **Respect `prefers-reduced-motion` Everywhere:** Read `useReducedMotion()` inside `Hero.jsx` and `FeaturedCarousel.jsx` to stop JS `setInterval` auto-advance; normalize `Hero`, `FeaturedCarousel`, and `AdminPageShell`; unify duplicate keyframes between `index.css` and `tailwind.config.js`.
9. **Upgrade Motion Architecture (GPU-Only `transform` & `opacity`):**
   - **Fix or Retire `CustomCursor.jsx`:** Remove React state updates on `mousemove` (update refs directly inside `requestAnimationFrame`), animate `transform: scale()` instead of `width`/`height`/`margin`, disable over form inputs, and scope `cursor: none`.
   - **Subtle Brand-Appropriate Motion:** Keep entrance animations `<= 280ms` (`translateY(8px)` + `opacity` once on scroll via `useInView`), replace large `Hero` `duration-[6000ms]` image scales with smooth `opacity` crossfades and crisp glassmorphism header/card accents, and add shimmer skeletons (`CartPage`, `CheckoutPage`, `OrdersPage`, `Admin` tables) instead of plain text `"Loading..."`.
10. **Clean Up Legacy Files & Complete Missing Views:** Archive/remove `ProperPurchaseForm.jsx*`, `PurchaseSaleForm.jsx`, `SupplierInfoCard.jsx`, `StorePage.jsx`, and `HERO_VIDEO`/`HERO_POSTER` dead constants; build `/products/:id` (reviews + specs), `/forgot-password`, `/profile`, and Admin Category/Brand + Packaging Conversions settings.
