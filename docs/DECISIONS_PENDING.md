# BeveraFlow (Wube Beverage) — Owner Decisions & Pending Approvals

**Last Updated:** 2026-12-12  
**Owner Business Approvals (`D1`–`D6`):** **`OWNER APPROVED` (`D1=YES`, `D2=YES`, `D3=YES`, `D4=YES`, `D5=YES`, `D6=YES`)**  
**Production Cutover Gate (`GO PRODUCTION`):** **`NOT GRANTED` (`GO PRODUCTION = YES` still required before any write to `wube_db` or live deployment)**

---

## 1. Approved Decisions (`D1`–`D6` — `OWNER APPROVED`)

| ID | Owner-Approved Decision | Implementation & Verification Status |
|---|---|---|
| **D1** | **Stock is reserved at payment/confirmation and physically leaves (`stock_movements` / FEFO `sale_allocations`) only at dispatch.** | **PASS** — Enforced in `045`, `chapa.service.js`, `stockAvailability.service.js`, and `online.service.js` (`ensureStockAllocatedOnce()` at `isDispatchOrDeliverTarget`). Legacy test `online-concurrency-financial.test.js` aligned to verify reservation at payment and movement at dispatch. |
| **D2** | **Unpaid orders may be confirmed, but dispatch and driver assignment remain blocked (`409 UNPAID_ORDER_DISPATCH_BLOCKED`) until payment requirements are satisfied.** | **PASS** — Enforced in `online.service.js` (`updateDeliveryStatus()` & `assignDriver()`). Legacy test `online-security-rbac.test.js:217-223` aligned to assert `200` on unpaid confirm and `409` on unpaid dispatch. |
| **D3** | **Collect delivery address before dispatch without unnecessarily blocking initial cart creation or order submission.** | **PASS** — Enforced in `POST /api/online/orders` and `updateDeliveryStatus()` (`422 DELIVERY_DETAILS_REQUIRED` before dispatch). Legacy test `task2-cart-address.test.js` aligned to assert deferred order creation `201` (`delivery_details_confirmed: false`) + pre-dispatch block. |
| **D4** | **Lock driver assignment (`409 DRIVER_ASSIGNMENT_LOCKED`) after stock leaves the warehouse, preserving an explicit administrative correction/return workflow.** | **PASS** — Enforced in `online.service.js` (`assignDriver()`). Legacy tests `order-requests-and-messages.test.js` & `phase2-login-role-security.test.js` aligned to verify assign-before-dispatch `200` and lock-after-stock-deduction `409`. |
| **D5** | **Preserve inactive historical `Eden Water 0.5L` (`1,800.00 ETB`) in history; clearly distinguish Active Inventory (`13,100.00 ETB`) and Total Inventory incl. inactive historical stock (`14,900.00 ETB`).** | **FIXED** — `reportService.getStockAnalytics()` now returns both active (`13,100.00`, `28` units) and inactive (`1,800.00`, `10` units) + total (`14,900.00`) metrics; `ReportsPage.jsx` displays both labelled figures cleanly (`en.json` & `am.json` updated). |
| **D6** | **Authorize ONLY the documented migration `028–045` data effects (`30` `delivery_rates` rows in `035`/`044`, `2` `company_drivers` `Seid` & `Biniyam` in `039`, `sales.stock_deducted_at` backfill on completed `sale_id = 1` in `045`, and documented new-column backfills); zero changes to pre-existing columns.** | **PASS (Rehearsed on `wube_restore_final`; awaiting `GO PRODUCTION = YES`)** — Rehearsal proved `0` non-exempt baseline MD5 diffs across `35` original tables and identical `products.updated_at` & `carts.updated_at`. |

---

## 2. Items Still Requiring Explicit Owner Action / Approval

1. **Production Migration Gate (`NEEDS OWNER APPROVAL`):** Explicit **`GO PRODUCTION = YES`** authorization before running `028–045` on `wube_db` (with fresh pre- and post-cutover backups).
2. **Local Stitch Credential Rotation (`BLOCKED — Manual Action`):** Revoke and rotate the local key in ignored `.vscode/mcp.json:7` inside Google Cloud / Stitch console.
3. **Production Secret Provisioning (`BLOCKED — Live Config`):** Inject fresh `JWT_SECRET`, production `DATABASE_URL`, `FRONTEND_ORIGIN`, `APP_BASE_URL`, and `BACKEND_URL` from `backend/.env.production.example` (plus `CHAPA_*` and verified `EMAIL_FROM` domain if online payment/email are enabled).
4. **Delivery Fee Customization (`Review Post-Cutover`):** Seeded Qebele rates (`Qebele 02 = 0.00 ETB`, `Qebele 01/03–10 = 10.00–80.00 ETB` per Crate/Dozen across `3` categories) should be reviewed in `/admin/delivery-rates` prior to public launch.
5. **Residual `beverage_user` Table Grants on `wube_db` (`Optional Post-Cutover Approval`):** Role `beverage_user` holds legacy grants on `5` tables in `wube_db`. Exact non-destructive revocation SQL to approve (not yet run):
   ```sql
   -- Run on wube_db ONLY with explicit owner approval:
   REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM beverage_user;
   REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM beverage_user;
   ```
6. **Major Dependency Upgrades (`Deferred Post-Cutover`):** `npm audit` critical/high runtime packages (`zod@^3.23.8 -> 4.6.7`, `react-router-dom@^6.26.2 -> 7.18.7`) and build tooling (`vite@^5.4.8 -> 8.4.2`) require SemVer-major regression sprints post-cutover.
7. **Dual Payment Shadow Tables & Extra Drivers in `wube_db_test`:**
   - Customer payments (`payments` vs `sale_payments`) and supplier payments (`supplier_payments` vs `purchase_payments`) are segregated cleanly by all financial views (`0` double counting); schedule shadow-table consolidation only as a separate future cleanup.
   - `wube_db_test` contains `2` legacy extra test drivers beyond `Seid` & `Biniyam` (`delivery-and-gemini-ui.test.js` / `company-driver-assignment.test.js`).
