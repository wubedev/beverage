# Wube Beverage — Stock Reservation, Ordering & Returns Test Report

**Report Date:** 2026-12-10  
**Environment Condition:** Isolated Node test suites ran against in-memory transactional DB/client mocks (zero mutations to `wube_db` or `wube_db_test`). PostgreSQL at `127.0.0.1:5432` / `::1:5432` timed out (`ETIMEDOUT`), and disposable databases (`wube_status_tmp`, `wube_status_clone`) were unavailable.

---

## 1. Executed Checks & Classification

| Check | Verification Tier | Executed Result | Scope & Notes |
|---|---|---|---|
| `order-lifecycle-stock-returns.test.js` | **Verified with mocks** | **9/9 PASS** | Full lifecycle, deferred address, reservation availability, concurrency, TTL protection, Chapa verify without physical stock deduction, idempotent callback, single Dispatch deduction, paid cancellation preserving reversed payments + releasing holds, RBAC & return inspection/caps |
| `all-user-ordering.security.test.js` | **Verified with mocks** | **3/3 PASS** | 5-role ordering, inactive/suspended blocks, unit/stock/price tampering, Chapa verify leaving `status = 'pending'` pre-dispatch |
| `password-reset.security.test.js` | **Verified with mocks** | **8/8 PASS** | Auth/password reset security regression suite |
| `delivery-rates-checkout.test.js` | **Verified with mocks** | **4/4 PASS** | Qebele delivery rate zone parsing & calculations |
| `frontend/src/utils/*.test.mjs` | **Verified (unit)** | **22/22 PASS** (2 suites) | Roles, delivery fees, paid pre-dispatch driver assignment, catalogue, auth UI, lifecycle UI contracts |
| `backend` ESLint (`npm run lint`) | **Verified (static)** | **0 errors** (`88` warnings) | Executed after final code edit |
| `frontend` ESLint (`npm run lint`) | **Verified (static)** | **0 errors** (`259` warnings) | Executed after final code edit |
| `frontend` Vite production build (`npm run build`) | **Verified (build)** | **PASS** (`711 modules`, `16.53s`) | Executed after final code edit |
| `chapa-v2-contract.test.js`, `qebele-delivery-cart.test.js` | **Blocked** | **Cancelled (`AggregateError [ETIMEDOUT]`)** | Failed at `pg-pool` `before` hook connecting to PostgreSQL on port `5432` |
| Other DB-backed suites (`task2-cart-address.test.js`, `online-concurrency-financial.test.js`) & migrations `042`–`045` DDL | **Not tested / Blocked** | — | Not run while PostgreSQL `5432` is unreachable; requires live disposable DB |

---

## 2. Lifecycle Scenarios Executed in `order-lifecycle-stock-returns.test.js` (9/9 Pass)

1. **Cart & Available Stock (`Available = Physical - Reserved`):** Enforces `POST`/`PUT` quantity limits against physical stock (`100`), allows deferred initial order creation (`20` crates -> available `80`, physical `100`), and blocks Customer B ordering `81` (`422 INSUFFICIENT_STOCK`).
2. **Customer Privacy & Warehouse Pickup:** Cross-customer order read returns `404`; Pickup sets `delivery_fee = 0`, `delivery_details_confirmed = true`.
3. **Concurrent Order Protection:** Serialized row lock (`lockAndCheckAvailability`) grants Customer A (`7` of `10`) and blocks Customer B (`7`) with `422 INSUFFICIENT_STOCK`.
4. **Confirmed Reservation TTL Protection & Unpaid Cancellation:** Admin `confirmed` marks `is_confirmed = true`; backdated `expires_at` is ignored by `expireStaleReservations()` (`expiredReservationsCount = 0`); pre-dispatch customer cancel restores available stock (`90 -> 100`).
5. **Dispatch Guards & Late Cancel Cutoff:** Rejects `pending -> delivered` jump (`422`); rejects dispatch without Qebele/address (`422 DELIVERY_DETAILS_REQUIRED`); updates Qebele fee (`Qebele 05` = `300 ETB`), saves opt-in address, deducts `10` physical crates once at `dispatched` (`100 -> 90`), blocks mid-dispatch cancel (`422 CANCEL_AFTER_DISPATCH_BLOCKED`), leaves stock `90` on `delivered`, and blocks post-delivery cancel (`409`).
6. **Admin Reject & Return Inspection:** Pending order reject restores reservation (`45 -> 50`); delivered return approves `2` Sellable / `1` Damaged / `1` Unsuitable -> restores only `2` crates (`90 -> 92`), and blocks duplicate inspection (`409`, stock stays `92`).
7. **Chapa Payment Verify Without Physical Deduction & Dispatch Deduction:** `verifyPayment` sets `payment_status = 'paid'`, protects `stock_reservations` (`is_confirmed = true`, `status = 'active'`), leaves `physicalStock = 100` and `sales.status = 'pending'`; replay verify returns `already_fulfilled = true` with `payments.length === 1`; `owner_delivery` jump `ready_for_dispatch -> delivered` is blocked (`422`); `dispatched` deducts physical stock once (`100 -> 80`); repeat `dispatched` and `delivered` keep physical stock at `80`.
8. **Paid Pre-Dispatch Cancellation Safety:** Other customer cannot cancel (`404`); admin `/final-cancel` on paid pre-dispatch order voids `sales` (`status = 'voided'`), leaves `refund_status = 'not_started'` (never `'refunded'`), preserves reversed `payments` row (`status = 'reversed'`), and releases active reservation (`availableStock` `90 -> 100`, `physicalStock` `100`).
9. **Role Security & Return Quantity Caps:** Customer (`retailer`), `staff`, and `driver` blocked (`403`) from admin/manager actions (`reject`, `assign`, `dispatched`, `inspect`); return exceeding purchased qty (`6 > 5`) rejected (`422`).
