# Wube Beverage — Shopping & Checkout Test Report

**Date:** 2026-12-09  
**Active Runtime DB Verified (Read-Only):** `wube_db_test` (`NODE_ENV=test`, user `wube_user`)  
**Qebele Availability:** All **10 Qebele zones** (`Qebele 01`–`Qebele 10`, **30 active rows** across `Water`, `Soft Drinks`, `Juice`) are present in `wube_db_test`. `wube_db` has **0** delivery-rate rows and awaits owner-approved migration.  
**Database Safety:** Zero DDL/DML writes executed against `wube_db` or `wube_db_test`.

---

## 1. Automated Tests, Lint, and Build Results (Post-Final Edit)

| Check | Scope & Conditions | Outcome |
|---|---|---|
| Backend Isolated Suites (`node --test tests/delivery-rates-checkout.test.js tests/all-user-ordering.security.test.js`, `BypassSandbox: true`) | 2 suites, 7 tests using in-memory PostgreSQL mocks (`pre043Schema`, `legacySchema`, and post-`043` 5-role schemas) | **7 passed, 0 failed, 0 skipped** |
| Backend ESLint (`npm run lint` in `backend/`) | Full backend lint | **0 errors** (88 pre-existing warnings; 0 in edited files) |
| Frontend Unit Tests (`node --test src/utils/*.test.mjs`) | 6 files (`deliveryCheckout.test.mjs`, `allUserOrdering.test.mjs`, `driverAssignment.test.mjs`, `homeCatalogue.test.mjs`, `passwordReset.test.mjs`, `productFilters.test.mjs`), 19 tests | **19 passed, 0 failed, 0 skipped** |
| Frontend ESLint + Vite Build (`npm run lint; if ($?) { npm run build }`) | Full frontend lint + production bundle (`711 modules`) | **0 ESLint errors**, build succeeded in **11.64s** |

*Note:* Mutating live-DB integration test `backend/tests/qebele-delivery-cart.test.js` was intentionally not executed so `wube_db_test` stayed unmodified.

---

## 2. Scenario Verification Coverage

- **Authenticated 5-Role Ordering (with Migration `043` schema):** Guest browse (`200`), Guest Add to Cart rejection (`401`), Admin / Manager / Staff / Retailer / Driver Add to Cart (`200`), order placement (`201`), cross-user isolation (`404`/`403`), inactive (`401`) & suspended (`403`) blocks, Chapa initialization.
- **Unmigrated Pre-`043` Schema (current `wube_db_test` / `wube_db` state):** Linked retailer Add to Cart (`Crate`/`Dozen` units preserved, repeat adds accumulate quantity), `GET /api/online/cart` persistence, invalid quantity (`400`/`422`), invalid product (`404`), `POST /api/online/orders`, `GET /api/online/orders` history, and safe `503 CART_SCHEMA_MIGRATION_REQUIRED` for non-retailer users without `500` `42703` SQL crashes.
- **Delivery Checkout & Admin Rates:** All 10 Qebele zones sorted naturally (`Qebele 01`–`Qebele 10`), mixed-category fee calculation (`(3+2+4)*30 = 270.00` ETB at `Qebele 05`), Warehouse Pickup (`0.00` ETB), invalid/inactive zone rejection (`422`), tampered `shown_total` rejection (`409`), Chapa total match, and frontend `formatCartActionError` masking of `INTERNAL_ERROR` / SQL details.

---

## 3. Live Server & Browser Verification

- **Backend Server Restart:** Old backend listener was stopped and updated `node server.js` (`task-14709`) started on port `5670` against `wube_db_test`.
- **Live Read-Only Endpoint Probes:**
  - `GET http://127.0.0.1:5670/health` -> `200 {"success":true,"data":{"status":"ok"}}`
  - `GET http://localhost:5174/products` -> `200 OK`
  - `GET /api/online/delivery-rates` and `GET /api/catalogue/delivery-rates?activeOnly=true` -> `200 OK`, `Cache-Control: no-store`, 30 rows (`Qebele 01`–`Qebele 10`).
  - `GET /api/online/orders` (linked retailer `user_id=1608`) -> `200 OK` (`0` orders, zero SQL `42703` errors).
  - `POST /api/online/cart` (`admin` on pre-`043` `wube_db_test`) -> `503 CART_SCHEMA_MIGRATION_REQUIRED` (safe non-SQL message, zero `500` `"An unexpected database error occurred"`).
- **Live Browser Verification (`b250e018`, origin `http://localhost:5174`):**
  - `/products` loaded all 28 active beverages cleanly with `Add to Cart` and `Buy Now` buttons and 0 failed network requests.
  - Clicking **Add to Cart** on an in-stock item (`dega` `0.25L`, Per Dozen `284.00 ETB`) updated the cart counter `(1) -> (2)` and displayed `"dega saved to your cart. Sign in when ready to check out."`, with clean navigation to `/login?redirect=%2Fcheckout` and 0 console/network errors (`BROWSER_HOST_FACTS` screenshot: `C:/Users/HP/.gemini/antigravity/brain/4609a8ef-e455-4398-bdf7-80b19465b2b4/browser_evidence/b250e018-fccb-442c-b09f-10de06802ac8/final_step_10.png`).
  - *Honest Scope Note:* Authenticated live `POST /api/online/cart` DB mutation was withheld during manual UI testing to strictly honor `"Never modify wube_db or wube_db_test during this task"`, and full 5-role DB cart persistence on `wube_db_test` awaits owner-approved execution of `043_all_authenticated_user_ordering.sql`.
