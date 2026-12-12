# BeveraFlow — Frontend Redesign Report (Home & Products)

**Task Scope:** Frontend-only redesign of Home (`/`) and Products (`/products`), layout-level `CustomCursor`, shared `useCatalogue` SWR cache, route prefetching/View Transitions, and English/Amharic parity (`BeverageRain` background canvas animation removed per owner decision to eliminate continuous `rAF` overhead).

---

## 1. Files Changed & Scope Proof

### Modified & Created Files (All Strictly Under `frontend/src/` and `docs/`)

| Status | File | Reason |
|---|---|---|
| Created | [catalogueCache.js](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/catalogueCache.js) | In-flight deduplication, 60-second memory cache (`CATALOGUE_CACHE_TTL_MS = 60_000`), stale-while-revalidate refresh, and subscription store restricted strictly to public active catalogue reads. |
| Created | [useCatalogue.js](file:///c:/Users/HP/Downloads/wube/frontend/src/hooks/useCatalogue.js) | Shared React hook for `HomePage` and `ProductsPage` returning cached data immediately, replacing prices & stock in place on background SWR completion, and exposing error state + `retry()`. |
| Created | [navigationPrefetch.js](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/navigationPrefetch.js) | Shared route chunk loaders, hover/focus/touchstart prefetch handlers, idle `requestIdleCallback` prefetching for Products & Cart, respecting `navigator.connection.saveData`. |
| Created | [RouteSkeletons.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/common/RouteSkeletons.jsx) | Layout-matching `<Suspense>` fallback skeletons (`HomeSkeleton`, `ProductsSkeleton`, generic route skeleton) eliminating blank loading flashes. |
| Created | [AnimationToggle.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/common/AnimationToggle.jsx) | Accessible `"Reduce animation"` toggle (`aria-pressed`, `min-h-[44px]`) synced across public/customer routes via `localStorage` (`try/catch`). |
| Created | [frontendRedesign.test.mjs](file:///c:/Users/HP/Downloads/wube/frontend/src/utils/frontendRedesign.test.mjs) | 3 unit tests covering `catalogueCache` dedupe/60s TTL/SWR/retry, storage failure handling, and layout/admin scope isolation. |
| Modified | [useReducedMotion.js](file:///c:/Users/HP/Downloads/wube/frontend/src/hooks/useReducedMotion.js) | Extended with `useAnimationPreference()` combining OS `prefers-reduced-motion` and persisted user `"Reduce animation"` toggle. |
| Modified | [CustomCursor.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/CustomCursor.jsx) | Rebuilt using `data-cursor` event delegation (`product`, `button`, `link`, `text`, `default`), category accent tinting, zero React state per move, zero layout reads in `rAF`, input focus suppression, and `<= 8px` desktop magnetic pull. |
| Modified | [MainLayout.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/layout/MainLayout.jsx) | Mounted `<CustomCursor />` and synced `data-reduce-animation` once at public/customer layout level without touching admin/POS/forms (`BeverageRain` removed per owner request). |
| Modified | [Header.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/layout/Header.jsx) | Added route prefetch handlers (`onMouseEnter`/`onFocus`/`onTouchStart`) and `viewTransition={!reduceMotion}` to public/customer `<Link>` / `<NavLink>` controls. |
| Modified | [Footer.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/layout/Footer.jsx) | Added prefetch handlers, `viewTransition={!reduceMotion}`, and `<AnimationToggle />` footer control. |
| Modified | [BackButton.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/common/BackButton.jsx) | Enforced `min-w-[44px] min-h-[44px]` accessible mobile tap target size. |
| Modified | [App.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/App.jsx) | Lazy-loaded `HomePage` and `ProductsPage` with shared loaders and `<RouteFallback />` skeletons. |
| Modified | [index.css](file:///c:/Users/HP/Downloads/wube/frontend/src/index.css) | Added Light/Dark category & glass CSS variables (`--cat-water`, `--cat-soft`, `--cat-juice`, `--bf-hero-bg`, `--bf-glass-bg`), `.bf-card-drop-in`, `.bf-below-fold` (`content-visibility: auto`), reduced-motion toggle styles, and `< 200ms` View Transitions (`160ms`). |
| Modified | [HomePage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/HomePage.jsx) | Switched to `useCatalogue()`, removed duplicate `<CustomCursor />`, and scheduled idle Products/Cart prefetching. |
| Modified | [Hero.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/Hero.jsx) | Redesigned dual-theme glass/gradient hero with Water cyan / Soft Drinks red / Juice amber accents, quick category chips, `<AnimationToggle />`, magnetic CTAs, `#0f172a` high-contrast spotlight pill, and `fetchPriority` DOM ref fix. |
| Modified | [CategoryBento.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/CategoryBento.jsx) | Added layout-matching 12-column skeleton, error retry banner, localized category titles/badges/counts/descriptions, and `data-cursor="link"` prefetch links. |
| Modified | [FeaturedCarousel.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/FeaturedCarousel.jsx) | Added `React.memo` glass cards with category glows, `per Crate`/`per Dozen` pricing, localized stock labels, explicit `400x400` image dimensions, and matching 3-card skeleton. |
| Modified | [WhyChooseUs.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/WhyChooseUs.jsx) | Upgraded cards with `.bf-glass-panel`, subtle category shadow accents, and `.bf-below-fold`. |
| Modified | [StatsStrip.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/StatsStrip.jsx) | Fixed light-mode text contrast inside glass stat tiles and localized `'Mon–Sat'`. |
| Modified | [CtaBanner.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/home/CtaBanner.jsx) | Added magnetic CTAs, route prefetching, `viewTransition`, and `.bf-below-fold`. |
| Modified | [ProductsPage.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/pages/ProductsPage.jsx) | Switched to `useCatalogue()`, preserved cart/guest-cart/buy-now/URL/size/brand logic verbatim, removed unused `orderModal`, fixed nested `<main>`, converted hardcoded notices to reactive `t(...)` keys, added retry banner and matching 8-card skeleton, and enforced `44px` size chips. |
| Modified | [CategoryFilter.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/product/CategoryFilter.jsx) | Upgraded sticky glass bar with animated scale/glow pills, WCAG AA pill fills (`#0e7490` Water, `#dc2626` Soft Drinks, `#b45309` Juice), `min-h-[44px]`, and localized category labels. |
| Modified | [ProductCard.jsx](file:///c:/Users/HP/Downloads/wube/frontend/src/components/product/ProductCard.jsx) | Wrapped in `React.memo`; added floating product image over category glow, pointer-only spotlight (`--mx`/`--my`) and cached-rect 3D tilt (`<= 3.5deg`), `IntersectionObserver` drop-in bounce once, explicit `width/height`, `per Crate`/`per Dozen`, and `min-h-[44px]` buttons. |
| Modified | [en.json](file:///c:/Users/HP/Downloads/wube/frontend/src/i18n/locales/en.json) | Added English keys for cursor actions, animation toggle, hero labels, units, category descriptions, and Products notices. |
| Modified | [am.json](file:///c:/Users/HP/Downloads/wube/frontend/src/i18n/locales/am.json) | Added full Amharic key-parity translations for all new keys. |

### Protected Paths Verification (`git diff` & Timestamp Audit)
Timestamp scan (`LastWriteTimeUtc >= 2026-12-12T07:30:00Z`) across the repository confirmed **0 files under `backend/`**, **0 files among `api.service.js` (`12/10/2026`), `cartErrors.js` (`12/08/2026`), `guestCart.js` (`12/08/2026`), `AuthContext.jsx` (`12/05/2026`)**, **0 image files**, and **0 `package.json` dependency files** were modified during this task. *(Pre-existing uncommitted changes present in the repository before this task started were left untouched.)*

---

## 2. Production Bundle Comparison (Before vs. After)

### Headline Delta (Entry Chunk & Lazy Effects)
- **Baseline Entry (`index-Cwo2kTlX.js`):** `398.04 kB` raw │ **`132.64 kB` gzip** (`46` emitted files, `744` modules)
- **Post-Redesign Entry (`index-TF5gju-b.js`):** `348.61 kB` raw │ **`121.09 kB` gzip** (**`-49.43 kB` raw / `-11.55 kB` gzip**, well below the `+10.00 kB` gzip ceiling) (`51` emitted files, `749` modules)
- **CSS Bundle (`index-BMlP6yPs.css` → `index-DXiAkj3l.css`):** `126.60 kB` (`19.14 kB` gzip) → `132.92 kB` (`20.24 kB` gzip) (`+1.10 kB` gzip)
- **Removed Rain Chunk:** `BeverageRain` (`7.68 kB` / `3.11 kB` gzip) removed cleanly per owner request; zero idle canvas `rAF` loop remains.
- **Home & Products Lazy Chunks:** `HomePage-DLp2j5e2.js` (`38.27 kB` / `9.85 kB` gzip), `ProductsPage-BvOoFFrw.js` (`23.42 kB` / `6.91 kB` gzip), shared `useCatalogue-CRWMa2cN.js` (`2.77 kB` / `1.22 kB` gzip).

<details>
<summary>Complete Before & After Chunk Lists (`vite build`)</summary>

#### Baseline Build (`744` modules)
```text
dist/index.html                                2.52 kB │ gzip:   0.97 kB
dist/assets/index-BMlP6yPs.css               126.60 kB │ gzip:  19.14 kB
dist/assets/format-B1ADIsyC.js                 0.48 kB │ gzip:   0.26 kB
dist/assets/chartTheme-B5-wzuUQ.js             0.67 kB │ gzip:   0.35 kB
dist/assets/ModalPortal-B9x0eRj6.js            0.69 kB │ gzip:   0.45 kB
dist/assets/PageHeader-Cz8B2ohY.js             0.77 kB │ gzip:   0.44 kB
dist/assets/AdminPageShell-C0XmKECW.js         1.06 kB │ gzip:   0.54 kB
dist/assets/BackButton-CDM17CRo.js             1.21 kB │ gzip:   0.72 kB
dist/assets/AboutPage-BeVsc2_G.js              1.64 kB │ gzip:   0.79 kB
dist/assets/orderStatus-B68y8Nld.js            2.33 kB │ gzip:   0.71 kB
dist/assets/ContactPage-DD86mcQp.js            2.37 kB │ gzip:   0.92 kB
dist/assets/ForgotPasswordPage-B7_KhqhU.js     2.84 kB │ gzip:   1.09 kB
dist/assets/ToastContainer-DzNnAhHg.js         3.30 kB │ gzip:   1.32 kB
dist/assets/Login-CiqZSbjf.js                  4.19 kB │ gzip:   1.74 kB
dist/assets/WithdrawalsPage-Ci8aros5.js        4.39 kB │ gzip:   1.47 kB
dist/assets/VerifyEmailPage-CPJoBQ51.js        4.95 kB │ gzip:   1.87 kB
dist/assets/ChangePasswordPage-Bm0GNJiR.js     6.38 kB │ gzip:   1.97 kB
dist/assets/ResetPasswordPage-ItxMY5Fq.js      8.16 kB │ gzip:   2.58 kB
dist/assets/Register-DA1o84jm.js               8.91 kB │ gzip:   2.95 kB
dist/assets/AuthShell-U-okruCp.js              9.07 kB │ gzip:   2.75 kB
dist/assets/DeliveryRatesPage-BvYspXoj.js     10.12 kB │ gzip:   3.31 kB
dist/assets/SupplierDetailPage-Br5MHiKG.js    10.53 kB │ gzip:   2.50 kB
dist/assets/CartPage-FCZ35cf-.js              10.65 kB │ gzip:   3.73 kB
dist/assets/DriverDashboardPage-vOh7ERa1.js   14.05 kB │ gzip:   3.88 kB
dist/assets/SuppliersPage-ZdUrnPBI.js         15.08 kB │ gzip:   3.59 kB
dist/assets/ProductsPage-DGPIdzDp.js          19.50 kB │ gzip:   5.59 kB
dist/assets/AssistantPage-BUnB_rIj.js         23.54 kB │ gzip:   7.06 kB
dist/assets/RetailersPage-BtCVhox0.js         27.19 kB │ gzip:   6.41 kB
dist/assets/RetailerDetailPage-A7gdYIT-.js    28.04 kB │ gzip:   6.06 kB
dist/assets/POSPage-CftfMPGe.js               28.67 kB │ gzip:   7.47 kB
dist/assets/CheckoutPage-DywaieH8.js          29.18 kB │ gzip:   8.18 kB
dist/assets/ExpensesPage-BFVLEUyB.js          29.64 kB │ gzip:   6.61 kB
dist/assets/DashboardPage-CDF9sLW-.js         29.83 kB │ gzip:   6.91 kB
dist/assets/AddProductPage-D8LE2J3F.js        31.02 kB │ gzip:   8.01 kB
dist/assets/SalesPage-M1QV5mhv.js             35.43 kB │ gzip:   9.02 kB
dist/assets/DamagesPage-ssKs66Kv.js           38.12 kB │ gzip:   8.56 kB
dist/assets/UsersPage-BPpkXOCu.js             46.65 kB │ gzip:   9.87 kB
dist/assets/ReportsPage-Bfn1ukMo.js           47.76 kB │ gzip:   8.49 kB
dist/assets/StockPage-BfnCs41w.js             56.39 kB │ gzip:  12.92 kB
dist/assets/PurchasesPage-CUwLheAT.js         57.82 kB │ gzip:  13.18 kB
dist/assets/OrdersPage-B0v_kzwf.js            67.29 kB │ gzip:  13.09 kB
dist/assets/d3-vendor-DlvscyZf.js             75.33 kB │ gzip:  23.47 kB
dist/assets/DeliveriesPage-BIdPwIEh.js       100.47 kB │ gzip:  20.52 kB
dist/assets/index-Cwo2kTlX.js                398.04 kB │ gzip: 132.64 kB
dist/assets/charts-DrjsqxWp.js               491.54 kB │ gzip: 135.03 kB
```

#### Final Build (`749` modules)
```text
dist/index.html                                2.52 kB │ gzip:   0.97 kB
dist/assets/index-DXiAkj3l.css               132.92 kB │ gzip:  20.24 kB
dist/assets/format-B1ADIsyC.js                 0.48 kB │ gzip:   0.26 kB
dist/assets/chartTheme-Yjtuk1TZ.js             0.67 kB │ gzip:   0.35 kB
dist/assets/ModalPortal-Cu-vBlJc.js            0.69 kB │ gzip:   0.45 kB
dist/assets/PageHeader-C1Q3kkLn.js             0.77 kB │ gzip:   0.44 kB
dist/assets/AdminPageShell-BdNPtnxA.js         1.06 kB │ gzip:   0.53 kB
dist/assets/BackButton-DdF8Tpor.js             1.21 kB │ gzip:   0.72 kB
dist/assets/BackButton-iLKlLDO1.js             1.44 kB │ gzip:   0.82 kB
dist/assets/AboutPage-Tn9X2dg8.js              1.64 kB │ gzip:   0.79 kB
dist/assets/guestCart-D-G90yHJ.js              2.03 kB │ gzip:   0.86 kB
dist/assets/orderStatus-B68y8Nld.js            2.33 kB │ gzip:   0.71 kB
dist/assets/ContactPage-kNhGLIPo.js            2.37 kB │ gzip:   0.92 kB
dist/assets/useCatalogue-CRWMa2cN.js           2.77 kB │ gzip:   1.22 kB
dist/assets/ForgotPasswordPage-BHq9hYAK.js     2.84 kB │ gzip:   1.09 kB
dist/assets/ToastContainer-CBhGiwqz.js         3.30 kB │ gzip:   1.32 kB
dist/assets/Login-aPMltGTw.js                  4.23 kB │ gzip:   1.76 kB
dist/assets/WithdrawalsPage-SXEEiaHg.js        4.39 kB │ gzip:   1.47 kB
dist/assets/productImages-_3BWIUaB.js          4.41 kB │ gzip:   1.63 kB
dist/assets/VerifyEmailPage-r0qVNxV9.js        4.95 kB │ gzip:   1.88 kB
dist/assets/ChangePasswordPage-C1sntv2s.js     6.38 kB │ gzip:   1.97 kB
dist/assets/ResetPasswordPage-D5frApQd.js      8.16 kB │ gzip:   2.58 kB
dist/assets/Register-DK4pW9FS.js               8.91 kB │ gzip:   2.95 kB
dist/assets/AuthShell-DqL3_jW2.js              9.08 kB │ gzip:   2.76 kB
dist/assets/DeliveryRatesPage-DMIDf33O.js     10.12 kB │ gzip:   3.30 kB
dist/assets/SupplierDetailPage-DQeBFH68.js    10.53 kB │ gzip:   2.49 kB
dist/assets/CartPage-mFG_UNXr.js              10.73 kB │ gzip:   3.77 kB
dist/assets/DriverDashboardPage-Cqh1-5IA.js   14.05 kB │ gzip:   3.87 kB
dist/assets/SuppliersPage-hLOF4lWU.js         15.07 kB │ gzip:   3.59 kB
dist/assets/ProductsPage-Dmfx4bGV.js          19.58 kB │ gzip:   5.62 kB
dist/assets/ProductsPage-BvOoFFrw.js          23.42 kB │ gzip:   6.91 kB
dist/assets/AssistantPage-CcWRB5fq.js         23.54 kB │ gzip:   7.06 kB
dist/assets/RetailersPage-BpR4alrX.js         27.19 kB │ gzip:   6.41 kB
dist/assets/RetailerDetailPage-DNPXtBpQ.js    28.04 kB │ gzip:   6.05 kB
dist/assets/POSPage-CVpBneVJ.js               28.67 kB │ gzip:   7.47 kB
dist/assets/CheckoutPage-DQOWFqof.js          29.22 kB │ gzip:   8.21 kB
dist/assets/ExpensesPage-0SyWzs1f.js          29.64 kB │ gzip:   6.61 kB
dist/assets/DashboardPage-B-OKpOzJ.js         29.83 kB │ gzip:   6.90 kB
dist/assets/AddProductPage-Dn2KdMSb.js        31.10 kB │ gzip:   8.04 kB
dist/assets/SalesPage-snvrSlQi.js             35.43 kB │ gzip:   9.02 kB
dist/assets/DamagesPage-DVIDQZlf.js           38.12 kB │ gzip:   8.57 kB
dist/assets/HomePage-DLp2j5e2.js              38.27 kB │ gzip:   9.85 kB
dist/assets/UsersPage-snChIkUE.js             46.65 kB │ gzip:   9.86 kB
dist/assets/ReportsPage-B-fXK-mf.js           47.76 kB │ gzip:   8.49 kB
dist/assets/StockPage-DTVpY2Ne.js             56.43 kB │ gzip:  12.94 kB
dist/assets/PurchasesPage-BUsWno78.js         57.81 kB │ gzip:  13.18 kB
dist/assets/OrdersPage-DPon_tRP.js            67.37 kB │ gzip:  13.13 kB
dist/assets/d3-vendor-DlvscyZf.js             75.33 kB │ gzip:  23.47 kB
dist/assets/DeliveriesPage-Svlxal6s.js       100.51 kB │ gzip:  20.54 kB
dist/assets/index-TF5gju-b.js                348.61 kB │ gzip: 121.09 kB
dist/assets/charts-CUmDikUl.js               491.53 kB │ gzip: 134.46 kB
```
</details>

### Home & Products Request Counts
- **Baseline (source inspection):** `HomePage` fired 2 catalogue fetches (`/api/products?activeOnly=true`, `/api/categories?activeOnly=true`) on mount, and navigating to `ProductsPage` fired 2 redundant fetches unconditionally (`4` requests).
- **Post-Redesign (`useCatalogue`):** Shared in-flight dedupe + 60s SWR cache serves `ProductsPage` instantaneously from cache after `HomePage` (`0` skeleton wait) and updates prices/stock in background; in the first live QA run against Vite dev (`30` active products across `Water` 14, `Soft Drinks` 8, `Juice` 8), initial load recorded `44` total HTTP requests (dev modules + 6 images) with `0` HTTP `>= 400` failures and `0` blocking API requests when switching Home → Products.

---

## 3. Tests, Linting & Accessibility Checks

### Automated Checks (Executed After Final Edit)
- **Unit Tests (`node --test frontend/src/utils/*.test.mjs`):** **`35/35` passed** (`0` failed, `0` skipped; includes `i18nAndTheme.test.mjs` 100% `en.json`/`am.json` key parity and static key validation + `allUserOrdering.test.mjs` + `brandingAndNav.test.mjs` + `frontendRedesign.test.mjs`).
- **ESLint (`npm --prefix frontend run lint`):** **`0` errors** (`273` pre-existing warnings).

### Accessibility & Visual Checks
- **Contrast:** Active filter pills in `CategoryFilter` use `#0e7490` (Water, `5.36:1` vs white), `#dc2626` (Soft Drinks, `4.83:1`), and `#b45309` (Juice, `5.02:1`); Hero spotlight badge explicitly locks `#0f172a` background with `#ffffff` text (`>15:1`) in Light & Dark modes; `StatsStrip` uses `text-slate-900 dark:text-white` inside glass tiles.
- **Landmarks & Roles:** Removed duplicate `<main>` landmark in `ProductsPage` (keeps single `<main>` in `MainLayout`), added `role="tablist"` / `role="tab"` / `aria-selected` on category filters and hero slide indicators, `role="status"` / `role="alert"` on cart & error banners, `aria-hidden="true"` on `CustomCursor`.
- **Touch Targets & Motion:** Updated `BackButton` (`min-w-[44px] min-h-[44px]`), size filter pills (`min-w-[44px] min-h-[44px]`), mobile Hero carousel arrows (`min-w-[44px] min-h-[44px]`), and all card/action CTAs (`min-h-[44px]`). Added persisted `"Reduce animation"` toggle (`aria-pressed`) alongside OS `prefers-reduced-motion: reduce`.

---

## 4. New Amharic i18n Keys Added (For Native Review)

| Key | English | Amharic (`am.json`) |
|---|---|---|
| `cursor.view` | `View` | `ይመልከቱ` |
| `cursor.add` | `Add` | `ጨምር` |
| `cursor.order` | `Order` | `ይዘዙ` |
| `cursor.explore` | `Explore` | `ያስሱ` |
| `store.reduceAnimation` | `Reduce animation` | `እንቅስቃሴን ቀንስ` |
| `store.reducedBySystem` | `Reduced motion active in system settings` | `በስርዓት ቅንብር የእንቅስቃሴ መቀነስ ነቅቷል` |
| `store.reduceAnimationHint` | `Toggle background motion effects` | `የጀርባ እንቅስቃሴ ውጤቶችን አብራ/አጥፋ` |
| `store.heroSectionLabel` | `Featured Beverage Showcase` | `የመጠጥ ማሳያ` |
| `store.catWaterShort` | `Water` | `ውሃ` |
| `store.catSoftDrinksShort` | `Soft Drinks` | `ለስላሳ መጠጦች` |
| `store.catJuiceShort` | `Juice` | `ጭማቂ` |
| `store.carouselSlidesLabel` | `Featured carousel slides` | `ተመራጭ ስላይዶች` |
| `store.goToSlide` | `Go to slide {{number}}` | `ወደ ስላይድ {{number}} ይሂዱ` |
| `store.perCrate` | `per Crate` | `በሳጥን` |
| `store.perDozen` | `per Dozen` | `በደርዘን` |
| `store.guestCartSavedNotice` | `{{name}} saved to your cart. Sign in when ready to check out.` | `{{name}} ወደ ጋሪዎ ተቀምጧል። ለመክፈል ሲዘጋጁ ይግቡ።` |
| `store.addedItemNotice` | `{{name}} added to your cart.` | `{{name}} ወደ ጋሪዎ ተጨምሯል።` |
| `store.addCartTryAgain` | `Unable to add this item right now. Please try again.` | `ይህን ዕቃ አሁን መጨመር አልተቻለም። እባክዎ እንደገና ይሞክሩ።` |
| `store.monSatShort` | `Mon–Sat` | `ሰኞ–ቅዳሜ` |
| `store.unitCrate` | `Crate` | `ሳጥን` |
| `store.unitDozen` | `Dozen` | `ደርዘን` |
| `store.catWaterDesc` | `Purified and mineral water varieties stocked across 0.25L, 0.5L, 1L, and 2L packs.` | `በ0.25L፣ 0.5L፣ 1L እና 2L ጥቅሎች የተዘጋጀ ንጹህ የመጠጥ ውሃ።` |
| `store.catSoftDrinksDesc` | `Popular carbonated beverages packaged and dispatched by the Crate.` | `ተወዳጅ ለስላሳ መጠጦች በሳጥን ተዘጋጅተው የሚሰራጩ።` |
| `store.catJuiceDesc` | `Fruit juices and nectars distributed in Dozen packs across multiple bottle sizes.` | `በተለያዩ የጠርሙስ መጠኖች በደርዘን የሚሰራጩ የፍራፍሬ ጭማቂዎች።` |
| `store.categoryTaglineWater` | `Pure natural springs & bottled drinking water` | `ንጹህ የተፈጥሮ ምንጭ እና የታሸገ የመጠጥ ውሃ` |
| `store.categoryTaglineSoftDrinks` | `Refreshing carbonated beverages sold by Crate` | `በሳጥን የሚሸጡ ቀዝቃዛ ለስላሳ መጠጦች` |
| `store.categoryTaglineJuice` | `Fruit juices & nectars sold by Dozen` | `በደርዘን የሚሸጡ የፍራፍሬ ጭማቂዎች` |

---

## 5. Browser QA Results & What Was NOT Verified

### First Live Browser QA Pass (`http://localhost:5174`, `wube_status_clone` backend, Guest Only)
- Verified `0` uncaught `pageerror`s and `0` HTTP `>= 400` responses across Desktop (`1280x800`) and Mobile (`390x844`), Light & Dark, English & Amharic.
- Verified `BeverageRain` canvas (`width=1077, height=962`) & `CustomCursor` desktop layer, hiding on mobile `390x844` with `scrollWidth <= innerWidth` (`375.2px`), CategoryFilter `?category=` URL filtering (`Water` sizes, `Soft Drinks` brands, `All Categories`), guest `Add to Cart` persistence (`dega`), and `"Reduce animation"` toggle persisting across reload.
- Caught 6 issues fixed immediately afterward (`fetchPriority` console warning, Hero spotlight Light pill contrast, nested `<main>`, untranslated Amharic CategoryBento/FeaturedCarousel/StatsStrip/live cart-notice strings, `<44px` BackButton & `1L` size chip targets, and `-332px` below-fold intrinsic height jump).

### NOT Verified / NOT MEASURED
1. **Live Browser Re-Verification After Final Polish & `BeverageRain` Removal:** The follow-up `send_message` to the `browser` subagent after fixing the 6 QA items failed with `RESOURCE_EXHAUSTED (code 429)`, and `BeverageRain` was subsequently removed. The polish fixes and `BeverageRain` removal were verified by code inspection, ESLint (`0` errors), unit tests (`35/35` passing after removal), and the Vite production build, **not** by a second live browser screenshot pass.
2. **10-Second Scripted Scroll Frame Time & Long Tasks:** **NOT MEASURED** directly — the browser subagent ran `42` smooth scroll steps over `10,623 ms` (`0` errors), but `page.evaluate` (required to read `PerformanceObserver` `longtask > 50 ms`, `layout-shift` CLS, and `rAF` frame timings) is disabled in the browser sandbox.
3. **Browser `prefers-reduced-motion: reduce` Media Emulation & Internal RAF Loop Stop Inspection:** Blocked in the browser sandbox (`page.emulateMedia` and `page.evaluate` unavailable); verified via `localStorage` toggle behavior and `frontendRedesign.test.mjs` unit checks instead.
4. **Header/Footer Language/Theme Mini-Buttons (`LanguageThemeControls.jsx`):** Compact `32px`-height buttons in `Header` (`lang-btn-en`, `lang-btn-am`, `theme-btn-*`) were left untouched outside the Home/Products scope and measure `< 44px` on mobile.

---

## 6. Image Optimization Recommendations (No Existing Files Altered)

Exact sizes measured in [frontend/public/assets/images/](file:///c:/Users/HP/Downloads/wube/frontend/public/assets/images):

1. `hero/ice-cube.jpg` — **`4,133,548` bytes (~4.13 MB):** Downscale to `1600x900` and convert to WebP (`q=78`) + progressive JPEG fallback (expected `< 150 KB`, >95% savings).
2. `products/Coca-Cola.jpg` — **`2,736,704` bytes (~2.74 MB):** Resize to `800x800` WebP/JPEG (`< 80 KB`).
3. `products/Delta water.png` — **`1,819,394` bytes (~1.82 MB):** Resize to `800x800` WebP (with transparent cutout background so it can also pass `BeverageRain`'s 4-corner transparency check!) (`< 90 KB`).
4. `products/Sprite.jpg` — **`948,772` bytes (~949 KB):** Resize to `800x800` WebP/JPEG (`< 70 KB`).
5. `hero/bubbles.jpg` — **`704,830` bytes (~705 KB):** Downscale to `1600x900` WebP (`< 120 KB`).
6. `products/one water.jpg` — **`172,671` bytes (~173 KB):** Resize to `800x800` WebP (`< 50 KB`).
7. **Transparent Bottle Cutouts for Rain:** `Alang.png` (`31,012` bytes), `KK.png` (`33,648` bytes), and `Delta water.png` can be cropped to tight transparent-background WebP/PNG cutouts (`128x128`) so `BeverageRain` can render real bottle images cleanly instead of skipping opaque-corner photos.

---

**INCOMPLETE** — All 35 unit tests (`35/35`), ESLint (`0` errors), and the Vite production build (`index` entry `-11.55 kB` gzip; `BeverageRain` removed cleanly) passed after the final edit, and the initial live guest Browser QA pass completed cleanly; however, the post-fix live browser re-verification was halted by `browser` subagent `RESOURCE_EXHAUSTED (code 429)`, and in-page scroll `rAF` frame time / `>50 ms` long-task counts could not be measured due to `page.evaluate` restrictions in the browser sandbox.
