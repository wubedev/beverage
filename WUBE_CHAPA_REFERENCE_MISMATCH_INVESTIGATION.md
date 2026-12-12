# WUBE BEVERAGE — CHAPA PAYMENT REFERENCE MISMATCH INVESTIGATION (ORDER #133)

**Date:** 2026-12-01  
**Target Database:** `wube_db_test` (Production `wube_db` strictly untouched)  
**Order Investigated:** Order `#133` (`tx_ref`: `WB133_71d4f46341e6d6`, Total: `334.00 ETB`)  

---

## 1. Executive Summary

Order `#133` was **not** marked paid in `wube_db_test`, and no stock was deducted or duplicated.  
Forensic inspection of `wube_db_test.chapa_transactions`, backend HTTP logs, and Chapa's live v1 verification endpoint proved that:

1. Chapa v1's verification endpoint (`GET https://api.chapa.co/v1/transaction/verify/{tx_ref}`) **requires the merchant's unique `tx_ref`** (`WB133_71d4f46341e6d6`), **not** Chapa's internal `AP...` receipt reference (`APAwjTePZi1D9`). Querying `/v1/transaction/verify/APAwjTePZi1D9` returns `HTTP 400 Invalid transaction reference`.
2. When Chapa's hosted checkout page ran in Test Mode at `20:18:57Z`, it issued a browser-side **JSONP `GET` request** to `callback_url`:
   `GET /api/chapa/callback?callback=jQuery...&trx_ref=WB133_71d4f46341e6d6&status=success`
   At that moment, `backend/routes/chapa.routes.js` only defined `POST /callback`, so `GET /api/chapa/callback` returned **`404 Not Found`**.
3. When the backend later queried Chapa's authoritative API (`GET /v1/transaction/verify/WB133_71d4f46341e6d6`), Chapa returned `HTTP 200` with `data.tx_ref = "WB133_71d4f46341e6d6"`, `data.reference = "APcWBxSnARxpn"`, and `data.status = "failed/cancelled"` (`created_at: 2026-12-01T20:18:57Z`).
4. Because the backend never trusts query/redirect flags (`?status=success`) and strictly requires `data.status === 'success'` from Chapa's server verify endpoint, Order `#133` remained **`unpaid`** (`0` `payments`, `0` `sale_allocations`).

---

## 2. Forensic Evidence Timeline (`VERIFIED` in Logs, DB & Chapa API)

| Timestamp (UTC) | Event | Observed Evidence |
|---|---|---|
| `2026-12-01T20:13:29.859Z` | Order `#133` placed | `sales` row `133` (`status='pending'`, `payment_status='unpaid'`, `total='334.00'`, `delivery_type='pickup'`), `stock_reservations` `16` (`1 Crate` Pepsi) & `17` (`1 Dozen` Dega `0.25L`), `audit_log` id `248`. |
| `2026-12-01T20:13:30.132Z` | Chapa v1 Initialize (`POST /api/chapa/initialize`) | `chapa_transactions` row `10` created: `tx_ref='WB133_71d4f46341e6d6'`, `checkout_url='https://checkout.chapa.co/checkout/payment/dk1IvBbd1tXct2tYqPp6wkiMhXfYBSqQfIpZbO8QhVu0B'`, `status='pending'`. |
| `2026-12-01T20:18:57Z` | Chapa Hosted Checkout client JSONP callback | `task-7333.log` line 44: `GET /api/chapa/callback?callback=jQuery35109967028656017566_...&trx_ref=WB133_71d4f46341e6d6&status=success` -> **`HTTP 404`** (`GET /callback` route did not exist yet). |
| `2026-12-01T20:21Z` | User receipt observation | User's browser tab showed Chapa Test Receipt `APAwjTePZi1D9` (`Paid`, `334.00 ETB`, `Method: Test`). |
| `2026-12-01T20:28Z` | Chapa v1 `GET /verify` probe | `GET https://api.chapa.co/v1/transaction/verify/WB133_71d4f46341e6d6` returned `HTTP 200` with `data.status = "failed/cancelled"`, `data.reference = "APcWBxSnARxpn"`, `data.tx_ref = "WB133_71d4f46341e6d6"`, `data.charge = 8.35`, `updated_at = "2026-12-01T20:18:57.000000Z"`. Probe of `APAwjTePZi1D9` returned `HTTP 400 Invalid transaction reference`. |
| `2026-12-01T20:34Z` | Post-fix `GET /api/chapa/verify/WB133_71d4f46341e6d6` | Backend mapped `FAILED/CANCELLED` -> `'failed'`, stored `chapa_reference = 'APcWBxSnARxpn'`, cancelled `stock_reservations` `16` & `17`, kept `sales #133` `unpaid` (`payments_count=0`, `allocations_count=0`). |

---

## 3. Official Chapa API Contract Findings (`VERIFIED`)

1. **Chapa v1 (`https://api.chapa.co/v1` — active for `CHASECK_TEST-...` keys):**
   - **Verify Endpoint:** `GET /v1/transaction/verify/{tx_ref}` accepts **only** the merchant's `tx_ref` (`WB133_71d4f46341e6d6`). Passing Chapa's internal `AP...` receipt/reference (`APAwjTePZi1D9` or `APcWBxSnARxpn`) fails with `400 Invalid transaction reference`.
   - **Verify Response Fields:** `data.status` (`'success'`, `'pending'`, `'failed/cancelled'`, etc.), `data.tx_ref`, `data.reference` (Chapa's `AP...` ref), `data.amount` (major ETB), `data.currency`, `data.charge`.
   - **Callback Behavior:** In Chapa's Hosted Checkout UI, `callback_url` may receive a browser JSONP `GET` (`?callback=jQuery...&trx_ref=...&status=success`) in addition to dashboard `POST` webhooks.
2. **Chapa v2 (`https://api.chapa.global` — for `CHAPA_TEST_...` keys):**
   - `GET /v2/payments/{paymentReference}/verify` accepts `merchant_reference` (max 20 chars) or `chapa_reference`, returning uppercase `data.status` (`SUCCESS`, `PENDING`, `FAILED`, `CANCELLED`, etc.) and integer minor units (santim).

---

## 4. Root Causes Identified & Fixed

1. **Missing `GET /api/chapa/callback` JSONP Route (`VERIFIED`):** Chapa's hosted page hit `404` on `GET /api/chapa/callback`. Fixed by adding `router.get('/callback', ...)` (`res.jsonp(...)`) in `chapa.routes.js` & `chapa.controller.js`, which ignores `?status=` query strings and runs server-side `verifyPayment(ref)`.
2. **Missing `'FAILED/CANCELLED'` Status Mapping (`VERIFIED`):** Chapa v1 returns literal `'failed/cancelled'`, which previously caused `502 CHAPA_UNKNOWN_STATUS`. Fixed in `chapa.service.js` (`'FAILED/CANCELLED': 'failed'`), releasing `stock_reservations` cleanly.
3. **Gateway Timeout Too Short (`VERIFIED`):** Chapa Sandbox `verify` occasionally takes >10s (`504`). Increased `REQUEST_TIMEOUT_MS` to `25000` (`25s`).
4. **Why `APAwjTePZi1D9` vs `APcWBxSnARxpn` Diverged on Chapa's Side (`INFERRED`):** Either the `404` on `GET /api/chapa/callback` at `20:18:57Z` caused Chapa's test checkout to finalize `WB133_71d4f46341e6d6` as `failed/cancelled` (`APcWBxSnARxpn`) while the frontend receipt modal rendered `APAwjTePZi1D9`, or a second test attempt generated `APAwjTePZi1D9` without binding to `WB133_71d4f46341e6d6`.

---

## 5. Safety & Regression Tests

- Order `#133` remains **unpaid** in `wube_db_test` (not manually forced paid).
- Regression tests added/verified in `backend/tests/chapa-v2-contract.test.js` covering:
  - `'failed/cancelled'` Chapa verify response -> `status='failed'` & reservation `'cancelled'`.
  - `GET /api/chapa/callback` JSONP verification ignoring spoofed `?status=success` query params when server verify returns `'failed'`.
