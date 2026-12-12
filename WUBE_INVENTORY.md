# Wube Beverage — Full Project Inventory (Read-Only)

**Generated:** 2026-12-03  
**Mode:** Strictly Read-Only Audit (no project files edited; `wube_db` and `wube_db_test` connected read-only; no readiness judgment).  
**Companion Outputs:**
- [wube_schema_only.sql](file:///c:/Users/HP/Downloads/wube/wube_schema_only.sql)
- [wube_routes_matrix.md](file:///c:/Users/HP/Downloads/wube/wube_routes_matrix.md)

---

## A. Environment

- **Project folder path:** `c:\Users\HP\Downloads\wube`
- **Git branches (`git branch -a`):** `* master`, `swarm-dash-pos-a4d79170`, `swarm-retailers-users-stock-a179650d`, `swarm-sales-purchases-1af7d88d`
- **Git commits (`git log -n 20` — only 5 commits exist in repository):**
  1. `e0e985f48bac41c4a985c2ad42dd90570df97803` | `2026-11-17 00:08:45 +0300` | Customer Portal: StorePage, CartPage, CheckoutPage, OrdersPage with Chapa integration
  2. `27612a03193045adff33bbab87d2c978a4130aa4` | `2026-11-16 23:53:01 +0300` | Phase 11: Finish — Golden month verified (12/12), demo-seed guard, READMEs, tagged v11-finish
  3. `f8a62a3c12ae369b244397fea9ddcca89da1a1ff` | `2026-11-16 23:46:23 +0300` | Phases 3-10: Full backend API + frontend — all 70 gate tests pass
  4. `a08c58d258d538fb3e51b7ddae22a4a847d6459a` | `2026-11-16 18:55:00 +0300` | Phase 2: Database — all tables, views, functions, triggers — 68/68 tests pass
  5. `47779f6257a986edb12e7c840c70b8200081bc53` | `2026-11-16 13:42:25 +0300` | Phase 0+1: Setup and Auth - all gates passed
- **Uncommitted files (`git status --porcelain`):** **337** total entries (`95` modified/deleted tracked files, `242` untracked files/directories including `backend/tests/`, `backend/db/migrations/028..037`, `backend/scripts/`, `docs/`, `scratch/`, `db/`, and ~38 root report files).
- **`.env` tracking (`git ls-files -- "*.env*"`):** `backend/.env.example`, `frontend/.env.example` (actual `.env` files are **not** tracked by git).
- **Runtime versions:**
  - `node -v`: `v24.11.0`
  - `npm -v`: `11.6.1`
  - PostgreSQL (`SELECT version()`): `PostgreSQL 18.7 on x86_64-windows, compiled by msvc-19.44.35229, 64-bit`
- **Backend dependencies (`backend/package.json`):**
  - `dependencies`: `@google/genai`: `^3.6.1`, `bcrypt`: `^5.1.1`, `cors`: `^2.8.5`, `decimal.js`: `^10.4.3`, `dotenv`: `^16.4.5`, `express`: `^4.21.0`, `express-rate-limit`: `^7.4.0`, `helmet`: `^7.1.0`, `jsonwebtoken`: `^9.0.2`, `pg`: `^8.13.0`, `zod`: `^3.23.8`
  - `devDependencies`: `eslint`: `^9.11.0`
  - `npm --prefix backend audit`: `4` vulnerabilities (`0` info, `0` low, `0` moderate, `2` high, `2` critical)
- **Frontend dependencies (`frontend/package.json`):**
  - `dependencies`: `decimal.js-light`: `^2.5.1`, `react`: `^18.3.1`, `react-dom`: `^18.3.1`, `react-router-dom`: `^6.26.2`, `recharts`: `^2.12.7`
  - `devDependencies`: `@vitejs/plugin-react`: `^4.3.1`, `autoprefixer`: `^10.4.20`, `eslint`: `^9.11.0`, `eslint-plugin-react-hooks`: `^5.0.0`, `postcss`: `^8.4.47`, `tailwindcss`: `^3.4.13`, `vite`: `^5.4.8`
  - `npm --prefix frontend audit`: `5` vulnerabilities (`0` info, `0` low, `2` moderate, `2` high, `1` critical)
- **Ports:**
  - Backend API: `process.env.PORT || 5000` (`backend/server.js:94`); `backend/.env` sets `PORT` (`5670` proxied by `frontend/vite.config.js:26`, `BACKEND_URL` in `.env`).
  - Frontend Vite dev server: `5174` (`frontend/vite.config.js:23`); `/api` proxied to `http://localhost:5670` (`frontend/vite.config.js:25-28`).
- **Package scripts:**
  - `backend/package.json:6-15`:
- `start`: `node server.js`
- `dev`: `node --watch server.js`
- `migrate`: `node scripts/migrate.js`
- `create-admin`: `node scripts/create-admin.js`
- `seed`: `node scripts/seed-demo.js`
- `test`: `node --test --test-concurrency=1 tests/*.test.js`
- `test:db`: `node --test db/tests/**/*.test.js`
- `lint`: `eslint .`
  - `frontend/package.json:6-11`:
- `dev`: `vite`
- `build`: `vite build`
- `preview`: `vite preview`
- `lint`: `eslint .`

---

## B. Folder Structure (Depth 4, Excluding `node_modules`, `dist`, `.git`)

<details><summary>Full depth-4 tree (435 entries)</summary>

```text
├── .gitignore
├── .kiro/
│   ├── settings/
│   └── specs/
│       ├── online-ordering-chapa-delivery/
│       │   ├── design.md
│       │   ├── requirements.md
│       │   └── tasks.md
│       └── supplier-detail-page/
│           ├── .config.kiro
│           ├── design.md
│           ├── requirements.md
│           ├── tasks.md
│           └── tasks.meta.json
├── ANTIGRAVITY_ONLINE_ORDERING_SPEC_REVIEW.md
├── backend/
│   ├── .env
│   ├── .env.example
│   ├── ADMIN_DATABASE_SETUP.sql
│   ├── audit_eden_references.js
│   ├── backend_error.txt
│   ├── backend_log.txt
│   ├── backups/
│   │   ├── wube_db_backup_20261123_190052.sql
│   │   ├── wube_db_prod_backup_20261128103939.dump
│   │   ├── wube_db_prod_pre_deploy_test.dump
│   │   ├── wube_db_prod_restore_verify.sql
│   │   ├── wube_db_prod_restore.sql
│   │   ├── wube_db_test_backup_20261124_224434_pre_phase2c.backup
│   │   ├── wube_db_test_backup_baseline_task_eden_payment.backup
│   │   ├── wube_db_test_pre_025_026_20261128_091026.dump
│   │   └── wube_db_test_pre_reconciliation.backup
│   ├── conf/
│   │   ├── db.config.js
│   │   └── pgErrors.js
│   ├── controllers/
│   │   ├── assistant.controller.js
│   │   ├── auth.controller.js
│   │   ├── catalogue.controller.js
│   │   ├── chapa.controller.js
│   │   ├── expense.controller.js
│   │   ├── online.controller.js
│   │   ├── payment.controller.js
│   │   ├── product.controller.js
│   │   ├── purchase.controller.js
│   │   ├── report.controller.js
│   │   ├── retailer.controller.js
│   │   ├── sale.controller.js
│   │   ├── stock.controller.js
│   │   ├── supplier.controller.js
│   │   └── withdrawal.controller.js
│   ├── create_sale_with_payment.txt
│   ├── db/
│   │   ├── backups/
│   │   │   ├── wube_db_test_pre_036_2026-12-03T07-00-01.sql
│   │   │   ├── wube_db_test_pre_037_2026-12-03T07-58-19.sql
│   │   │   ├── wube_db_test_pre_cleanup_2026-12-03T07-10-17.sql
│   │   │   └── wube_db_test_pre_selam_deact_2026-12-03T08-12-26.sql
│   │   ├── migrations/
│   │   │   ├── 001_users_and_audit.sql
│   │   │   ├── 002_core_schema.sql
│   │   │   ├── 003_views.sql
│   │   │   ├── 004_functions.sql
│   │   │   ├── 005_quick_fix.sql
│   │   │   ├── 005_quick_transactions_fixed.sql.bak
│   │   │   ├── 005_quick_transactions.sql
│   │   │   ├── 006_delivery_cost.sql
│   │   │   ├── 007_size_optional.sql
│   │   │   ├── 008_products.sql
│   │   │   ├── 009_normalize_catalogue.sql
│   │   │   ├── 009_partial_payments.sql
│   │   │   ├── 010_normalize_catalogue.sql
│   │   │   ├── 011_supplier_phone_unique.sql
│   │   │   ├── 012_db_functions.sql
│   │   │   ├── 012_smoke_test.sql.disabled
│   │   │   ├── 013_register_manual_migrations.sql.completed
│   │   │   ├── 014_fix_fefo_expired_stock_clean.sql
│   │   │   ├── 014_fix_fefo_expired_stock.sql
│   │   │   ├── 015_fix_inactive_product_protection.sql
│   │   │   ├── 018_payment_reconciliation.sql
│   │   │   ├── 019_fix_supplier_debt_view.sql
│   │   │   ├── 020_reconcile_test_payments.sql
│   │   │   ├── 021_sync_initial_sale_payments.sql
│   │   │   ├── 022_purchase_unit_and_cleanup.sql
│   │   │   ├── 023_fix_catalogue_and_views.sql
│   │   │   ├── 024_protect_inactive_in_create_sale.sql
│   │   │   ├── 025_026_production_deploy_final.sql
│   │   │   ├── 025_category_unit_architecture.sql
│   │   │   ├── 026_retailer_activation_status.sql
│   │   │   ├── 027_expiry_notifications.sql
│   │   │   ├── 028_expense_void_and_methods.sql
│   │   │   ├── 029_damage_management.sql
│   │   │   ├── 030_online_ordering_enhancements.sql
│   │   │   ├── 031_customer_address_coords.sql
│   │   │   ├── 032_extensible_catalogue_management.sql
│   │   │   ├── 033_pre_gemini_financial_and_integrity_fixes.sql
│   │   │   ├── 035_qebele_delivery_rates.sql
│   │   │   ├── 036_pre_deployment_financial_and_integrity_fixes.sql
│   │   │   ├── 037_fix_create_sale_with_payment_unit.sql
│   │   │   └── rollbacks/
│   │   ├── rollbacks/
│   │   │   ├── 036_rollback.sql
│   │   │   └── 037_rollback.sql
│   │   ├── test_migration_021.sql
│   │   └── tests/
│   │       ├── test_fefo_expired.sql
│   │       └── test_rules.sql
│   ├── eslint.config.js
│   ├── fn_allocate_fefo_current.txt
│   ├── jobs/
│   │   ├── expiryNotifications.js
│   │   └── reservationCleanup.js
│   ├── middleware/
│   │   ├── auth.middleware.js
│   │   ├── errorHandler.js
│   │   └── notFound.js
│   ├── package-lock.json
│   ├── package.json
│   ├── PHASE_2B_BEFORE_AFTER.md
│   ├── PHASE_2B_CATALOGUE_REPORT.md
│   ├── PHASE_2B_DEPLOYMENT_CHECKLIST.md
│   ├── PHASE_2B_FINALIZATION_REPORT.md
│   ├── PHASE_2B_INDEPENDENT_AUDIT_REPORT.md
│   ├── PHASE_2B_INDEX.md
│   ├── PHASE_2B_STEP4_FINAL_REPORT.md
│   ├── PHASE_2B_SUMMARY.md
│   ├── phase2b_comprehensive_audit.js
│   ├── README.md
│   ├── routes/
│   │   ├── assistant.routes.js
│   │   ├── auth.routes.js
│   │   ├── catalogue.routes.js
│   │   ├── chapa.routes.js
│   │   ├── expense.routes.js
│   │   ├── index.js
│   │   ├── online.routes.js
│   │   ├── payment.routes.js
│   │   ├── product.routes.js
│   │   ├── purchase.routes.js
│   │   ├── report.routes.js
│   │   ├── retailer.routes.js
│   │   ├── sale.routes.js
│   │   ├── stock.routes.js
│   │   ├── supplier.routes.js
│   │   └── withdrawal.routes.js
│   ├── schema_wube_db.sql
│   ├── scratch_verify_purchases.js
│   ├── scripts/
│   │   ├── apply_damage_reason_update.js
│   │   ├── apply_migrations_025_026.js
│   │   ├── audit_catalogue.js
│   │   ├── audit_category_units.js
│   │   ├── audit_historical_units.js
│   │   ├── audit_purchase_unit_test.js
│   │   ├── audit_reports_financials.js
│   │   ├── audit_sales_retailers.js
│   │   ├── audit_views.js
│   │   ├── check_dbs.js
│   │   ├── check_prod_users.js
│   │   ├── check_roles.js
│   │   ├── check_sales_batches.js
│   │   ├── check_schema_summary.js
│   │   ├── compare_databases_audit.js
│   │   ├── compare_migrations.js
│   │   ├── create-admin.js
│   │   ├── e2e_comprehensive_validation.js
│   │   ├── ensure-test-db.js
│   │   ├── execute_prod_migration.js
│   │   ├── expiry-alerts.js
│   │   ├── gather_prod_summary.js
│   │   ├── generate-hash.js
│   │   ├── inspect_beverage_schema.js
│   │   ├── inspect_beverage_test.js
│   │   ├── inspect_catalogue.js
│   │   ├── inspect_credit_validation.js
│   │   ├── inspect_damage_architecture.js
│   │   ├── inspect_phase3_functions_views.js
│   │   ├── inspect_phase3_schema.js
│   │   ├── inspect_prod_deep.js
│   │   ├── inspect_prod_delivery_rates.js
│   │   ├── inspect_prod_dr_cols.js
│   │   ├── inspect_prod_full.js
│   │   ├── inspect_prod_products_cols.js
│   │   ├── inspect_prod_retailers.js
│   │   ├── inspect_prod_sales_cols.js
│   │   ├── inspect_prod_tables.js
│   │   ├── inspect_product_schema.js
│   │   ├── inspect_products_both.js
│   │   ├── inspect_purchase_2.js
│   │   ├── inspect_relations.js
│   │   ├── inspect_schema.js
│   │   ├── inspect_test_deep.js
│   │   ├── inspect_test_dr.js
│   │   ├── inspect_test_retailers.js
│   │   ├── inspect_test_suppliers.js
│   │   ├── inspect_triggers.js
│   │   ├── inspect_views_def.js
│   │   ├── migrate.js
│   │   ├── pre_migration_check.js
│   │   ├── quick-admin.js
│   │   ├── reconcile_and_test.js
│   │   ├── reverse_purchase_2_payment.js
│   │   ├── run_migration_027.js
│   │   ├── run_prod_backup.js
│   │   ├── run-db-tests.js
│   │   ├── seed-demo.js
│   │   ├── test_beverage_db.js
│   │   ├── test_beverage_passwords.js
│   │   ├── test_catalogue_purchase_correction.js
│   │   ├── test_checkout_and_triggers.js
│   │   ├── test_close_month_immutability.js
│   │   ├── test_complete_lifecycle.js
│   │   ├── test_credit_authorization.js
│   │   ├── test_damage_management.js
│   │   ├── test_damage_simplified_workflow.js
│   │   ├── test_postgres_login.js
│   │   ├── test_postgres_passwords.js
│   │   ├── test_prod_api_smoke.js
│   │   ├── test_reports_analytics.js
│   │   ├── test_retailer_and_expense_modules.js
│   │   ├── test_retailer_endpoints.js
│   │   ├── test_schema_perm.js
│   │   ├── test_scratch_perm.js
│   │   ├── verify_migrations_025_026.js
│   │   ├── verify_prod_post_migration.js
│   │   ├── verify_purchase_unit.js
│   │   ├── verify_reconciliation.js
│   │   └── verify_target_db.js
│   ├── server.js
│   ├── services/
│   │   ├── assistant.service.js
│   │   ├── assistantForecast.service.js
│   │   ├── assistantTools.service.js
│   │   ├── auth.service.js
│   │   ├── catalogue.service.js
│   │   ├── chapa.service.js
│   │   ├── expense.service.js
│   │   ├── online.service.js
│   │   ├── payment.service.js
│   │   ├── product.service.js
│   │   ├── purchase.service.js
│   │   ├── report.service.js
│   │   ├── retailer.service.js
│   │   ├── sale.service.js
│   │   ├── stock.service.js
│   │   ├── stockAvailability.service.js
│   │   ├── supplier.service.js
│   │   └── withdrawal.service.js
│   ├── test_catalogue_validation.js
│   ├── test_database_enforcement.sql
│   ├── test_output.log
│   ├── test_purchase.js
│   ├── test_quick_purchase.ps1
│   ├── test_supplier_api.js
│   ├── tests/
│   │   ├── catalogue-extensibility.test.js
│   │   ├── chapa-v2-contract.test.js
│   │   ├── gemini-assistant.test.js
│   │   ├── golden-month.manual.js
│   │   ├── online-concurrency-financial.test.js
│   │   ├── online-security-rbac.test.js
│   │   ├── payment-integrity.test.js
│   │   ├── phase1-gate.test.js
│   │   ├── phase1-purchase-supplier.test.js
│   │   ├── phase4-financial-hardening.test.js
│   │   ├── pos-payment-sync.test.js
│   │   ├── pre-gemini-readiness.test.js
│   │   ├── products-availability.test.js
│   │   ├── qebele-delivery-cart.test.js
│   │   └── task2-cart-address.test.js
│   └── utils/
│       ├── AppError.js
│       ├── errorResponse.js
│       ├── money.js
│       └── phone.js
├── BROWSER_FIX_REPORT.md
├── BUG_FIX_REPORT.md
├── COMPREHENSIVE_PROJECT_AUDIT.md
├── DATABASE_DIVERGENCE_INVESTIGATION_REPORT.md
├── DATABASE_FIX_REPORT.md
├── db/
│   └── migrations/
│       ├── 016_enforce_catalogue_constraints.sql
│       ├── 017_add_image_to_pos_catalog.sql
│       └── PROPOSED_016_enforce_catalogue_constraints.sql
├── docs/
│   ├── CHANGELOG.md
│   ├── DECISIONS.md
│   ├── PLAN.md
│   ├── PROJECT_FINAL.md
│   └── PROJECT_SPEC.md
├── DYNAMIC_PURCHASE_FORM_IMPLEMENTATION.md
├── EDEN_REMOVAL_PLAN.md
├── FINAL_AUDIT_RECONCILIATION.md
├── FINAL_VERIFICATION_REPORT.md
├── frontend/
│   ├── .env
│   ├── .env.example
│   ├── assets/
│   │   └── images/
│   │       ├── 3d/
│   │       ├── ice-cube.jpg
│   │       ├── icons/
│   │       ├── location/
│   │       ├── products/
│   │       └── styles/
│   ├── eslint.config.js
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json
│   ├── postcss.config.js
│   ├── public/
│   │   ├── assets/
│   │   │   └── images/
│   │   ├── icons/
│   │   │   ├── icon-192.png
│   │   │   └── icon-512.png
│   │   ├── manifest.webmanifest
│   │   ├── offline.html
│   │   └── sw.js
│   ├── README.md
│   ├── src/
│   │   ├── App.jsx
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── admin/
│   │   │   ├── background/
│   │   │   ├── common/
│   │   │   ├── CustomCursor.jsx
│   │   │   ├── DynamicPurchaseForm.jsx
│   │   │   ├── home/
│   │   │   ├── InstallPrompt.jsx
│   │   │   ├── layout/
│   │   │   ├── PrivateRoute.jsx
│   │   │   ├── product/
│   │   │   ├── ProperPurchaseForm.jsx
│   │   │   ├── ProperPurchaseForm.jsx.backup
│   │   │   ├── ProperPurchaseForm.jsx.before-dynamic
│   │   │   ├── PurchaseSaleForm.jsx
│   │   │   └── SupplierDetailPage/
│   │   ├── constants/
│   │   │   └── productHierarchy.js
│   │   ├── context/
│   │   │   └── AuthContext.jsx
│   │   ├── hooks/
│   │   │   ├── useInView.js
│   │   │   └── useReducedMotion.js
│   │   ├── index.css
│   │   ├── main.jsx
│   │   ├── pages/
│   │   │   ├── AboutPage.jsx
│   │   │   ├── admin/
│   │   │   ├── ContactPage.jsx
│   │   │   ├── customer/
│   │   │   ├── Err.jsx
│   │   │   ├── HomePage.jsx
│   │   │   ├── Login.jsx
│   │   │   ├── manager/
│   │   │   ├── ProductsPage.jsx
│   │   │   ├── Register.jsx
│   │   │   └── Unauthorized.jsx
│   │   ├── services/
│   │   │   ├── api.service.js
│   │   │   └── auth.service.js
│   │   └── utils/
│   │       ├── driveImage.js
│   │       ├── format.js
│   │       ├── homeCatalogue.js
│   │       ├── homeCatalogue.test.mjs
│   │       ├── productImages.js
│   │       ├── roleUtils.js
│   │       └── tokenUtils.js
│   ├── tailwind.config.js
│   └── vite.config.js
├── IMPLEMENTATION_COMPLETE.md
├── MIGRATION_010_COMPLETE.md
├── MIGRATION_PLAN_009.md
├── PHASE_1_READ_ONLY_AUDIT_REPORT.md
├── PHASE_1B_ADDENDUM.md
├── PHASE_1B_COMPARISON.md
├── PHASE_1B_DISCREPANCY_RESOLUTION.md
├── PHASE_1B_EVIDENCE_VERIFICATION.md
├── PHASE_1B_EXECUTIVE_SUMMARY.md
├── PHASE_1B_KIRO_VERIFICATION.md
├── PHASE_1C_FINAL_RECONCILIATION.md
├── PHASE_1C_PAYMENT_RECONCILIATION_AND_DATABASE_PLAN.md
├── PHASE_1D_FORENSIC_VERIFICATION_REPORT.md
├── PHASE_1D_TECHNICAL_VERIFICATION.md
├── PHASE_1E_FINAL_SAFETY_GATE.md
├── PHASE_2_IMPLEMENTATION_PLAN.md
├── PHASE_2B_INDEPENDENT_VERIFICATION.md
├── PHASE_2C_FINAL_ASSESSMENT.md
├── PHASE3_VERIFICATION_REPORT.md
├── pre_migration_state.txt
├── PURCHASE_MODULE_IMPLEMENTATION_GUIDE.md
├── PURCHASE_MODULE_INVESTIGATION.md
├── PURCHASE_MODULE_PHASE_1B_CONTRADICTION_RESOLUTION.md
├── PURCHASE_MODULE_TECHNICAL_AUDIT.md
├── PURCHASES_PAGE_DONE.txt
├── README.md
├── scratch/
│   ├── check_api_products.js
│   ├── check_baseline.js
│   ├── check_catalogue.js
│   ├── check_db.js
│   ├── check_migrations.js
│   ├── check_new_records.js
│   ├── check_production_db.js
│   ├── check_suppliers.js
│   ├── inspect_purchase_db.js
│   ├── restore_clean.js
│   ├── test_deactivate_eden.js
│   └── verify_all_acceptance_db.js
├── TASK_COMPLETION_REPORT.md
├── test_data.sql
├── test_purchase_api.ps1
├── TEST_RESULTS.md
├── test_schema.sql
├── test_supplier_analytics.ps1
├── verify_before_migration.sql
├── WUBE_CHAPA_REFERENCE_MISMATCH_INVESTIGATION.md
├── WUBE_CHAPA_SANDBOX_FINAL_ACCEPTANCE_REPORT.md
├── WUBE_COMPLETE_SYSTEM_READINESS_AUDIT.md
├── WUBE_FINAL_PRE_BROWSER_VERIFICATION.md
├── WUBE_FINAL_PROJECT_STATUS.md
├── WUBE_GEMINI_AI_IMPLEMENTATION_REPORT.md
├── WUBE_HOMEPAGE_CAROUSEL_REPORT.md
├── WUBE_PRE_DEPLOYMENT_FINAL_READINESS_REPORT.md
├── WUBE_PRE_DEPLOYMENT_IMPLEMENTATION_PLAN.md
├── WUBE_PRODUCT_IMAGE_MAPPING_REPORT.md
├── WUBE_PURCHASE_WORKFLOW_FINAL_REPORT.md
├── WUBE_QEBELE_DELIVERY_IMPLEMENTATION_REPORT.md
├── WUBE_SECURITY_AND_RBAC_AUDIT.md
├── WUBE_UI_UX_AND_HOMEPAGE_RECOMMENDATIONS.md
└── WUBE_WORKSPACE_CLEANUP_PLAN.md
```

</details>

### Unclear, Redundant, or Stray Folders & Files Flagged
- **`db/migrations/` at repo root** (`016_enforce_catalogue_constraints.sql`, `017_add_image_to_pos_catalog.sql`, `PROPOSED_016_enforce_catalogue_constraints.sql`): Separate from `backend/db/migrations/` used by `backend/scripts/migrate.js:29`.
- **`scratch/` at repo root** (12 ad-hoc scripts) & **`backend/scratch_verify_purchases.js`**, **`backend/phase2b_comprehensive_audit.js`**, **`backend/audit_eden_references.js`**: One-off audit/debug scripts left in workspace.
- **`backend/create_sale_with_payment.txt`**, **`backend/fn_allocate_fefo_current.txt`**, **`backend/schema_wube_db.sql`**, **`pre_migration_state.txt`**: Manual SQL/schema text snapshots.
- **`backend/db/migrations/005_quick_transactions_fixed.sql.bak`**, **`012_smoke_test.sql.disabled`**, **`013_register_manual_migrations.sql.completed`**, **`014_fix_fefo_expired_stock_clean.sql`**, **`025_026_production_deploy_final.sql`**: Backup/disabled/duplicate-prefix migration files alongside active numbered files.
- **`backend/scripts/` (~75 files)**: Mixes production CLI utilities (`migrate.js`, `create-admin.js`) with ~70 ad-hoc inspection/test/hardcoded-password scripts (`test_postgres_passwords.js`, `test_beverage_passwords.js`, `execute_prod_migration.js`).
- **`frontend/src/components/ProperPurchaseForm.jsx`** (+ `.backup`, `.before-dynamic`): Unused dead component (0 imports in `frontend/src`).
- **`frontend/src/components/PurchaseSaleForm.jsx`**: Partially disabled duplicate form (buy mode returns early at lines `20-30`, triggering 24 `react-hooks/rules-of-hooks` ESLint errors; sell mode still active in `SalesPage.jsx:270`).
- **`frontend/src/pages/customer/StorePage.jsx`**: Unused component (0 imports; `/store` redirects to `/products` at `App.jsx:78`).
- **~38 root markdown/text/SQL/PS1 report & test artifacts** (`PHASE_1*`, `WUBE_*`, `PURCHASE_MODULE_*`, `test_*.ps1`, `test_data.sql`, `test_schema.sql`).

---

## C. Database

Connected read-only (`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY; BEGIN READ ONLY`) to all Wube databases on PostgreSQL 18.7 (`wube_db` and `wube_db_test`; `wube_test` does not exist; `beverage_db` and `beverage_test` are separate non-Wube databases on the same server).

### PostgreSQL Roles (Instance-Wide)
| Role | Superuser | Can Login | CreateDB | CreateRole | BypassRLS | Project Affiliation |
|---|---|---|---|---|---|---|
| `beverage_assistant` | false | false | false | false | false | **Other project (`beverage_*`)** |
| `beverage_user` | false | true | false | true | false | **Other project (`beverage_*`)** |
| `postgres` | true | true | true | true | true | PostgreSQL superuser |
| `wube_assistant` | false | false | false | false | false | Wube |
| `wube_user` | false | true | false | false | false | Wube |

**Flagged cross-project grants:** Role `beverage_user` holds `DELETE, INSERT, SELECT, UPDATE` privileges on `5` public tables (`products`, `purchase_payments`, `quick_purchases`, `quick_sales`, `sale_payments`) in **both** `wube_db` and `wube_db_test`. Role `wube_assistant` has `rolcanlogin = false` (`NOLOGIN`) with `SELECT` on `57` public relations in `wube_db` and `56` in `wube_db_test`, and is not used by `backend/conf/db.config.js`.

### Database: `wube_db` (connected read-only as `wube_user`)

#### Tables & Row Counts (37 tables)
| Table | Row Count |
|---|---:|
| `_migrations` | 19 |
| `alerts` | 0 |
| `app_settings` | 0 |
| `audit_log` | 37 |
| `brands` | 8 |
| `cart_items` | 1 |
| `carts` | 1 |
| `categories` | 3 |
| `chapa_transactions` | 0 |
| `damage_reports` | 1 |
| `deliveries` | 0 |
| `delivery_rates` | 0 |
| `expenses` | 1 |
| `expiry_notifications` | 0 |
| `monthly_snapshots` | 0 |
| `owner_withdrawals` | 1 |
| `payments` | 1 |
| `product_price_history` | 0 |
| `products` | 9 |
| `purchase_items` | 4 |
| `purchase_payments` | 4 |
| `purchases` | 4 |
| `quick_purchases` | 5 |
| `quick_sales` | 0 |
| `retailers` | 3 |
| `reviews` | 0 |
| `sale_allocations` | 1 |
| `sale_items` | 1 |
| `sale_payments` | 1 |
| `sales` | 1 |
| `stock_batches` | 4 |
| `stock_movements` | 5 |
| `stock_reservations` | 0 |
| `supplier_categories` | 0 |
| `supplier_payments` | 4 |
| `suppliers` | 3 |
| `users` | 2 |

#### Columns & Constraints per Table
<details><summary><code>_migrations</code> (19 rows, 3 columns, 4 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `id` | `integer` | NO | `nextval('_migrations_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `applied_at` | `timestamp with time zone` | YES | `now()` |

Constraints:
- **n** `_migrations_id_not_null`: `NOT NULL id`
- **n** `_migrations_name_not_null`: `NOT NULL name`
- **PK** `_migrations_pkey`: `PRIMARY KEY (id)`
- **UNIQUE** `_migrations_name_key`: `UNIQUE (name)`

</details>

<details><summary><code>alerts</code> (0 rows, 7 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `alert_id` | `integer` | NO | `nextval('alerts_alert_id_seq'::regclass)` |
| `alert_type` | `text` | NO | `NULL` |
| `entity` | `text` | NO | `NULL` |
| `entity_id` | `integer` | YES | `NULL` |
| `message` | `text` | NO | `NULL` |
| `is_read` | `boolean` | NO | `false` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `alerts_alert_type_check`: `CHECK (alert_type = ANY (ARRAY['low_stock'::text, 'expiring'::text, 'expired'::text, 'payment_due'::text]))`
- **n** `alerts_alert_id_not_null`: `NOT NULL alert_id`
- **n** `alerts_alert_type_not_null`: `NOT NULL alert_type`
- **n** `alerts_created_at_not_null`: `NOT NULL created_at`
- **n** `alerts_entity_not_null`: `NOT NULL entity`
- **n** `alerts_is_read_not_null`: `NOT NULL is_read`
- **n** `alerts_message_not_null`: `NOT NULL message`
- **PK** `alerts_pkey`: `PRIMARY KEY (alert_id)`

</details>

<details><summary><code>app_settings</code> (0 rows, 3 columns, 4 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `key` | `text` | NO | `NULL` |
| `value` | `jsonb` | NO | `NULL` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **n** `app_settings_key_not_null`: `NOT NULL key`
- **n** `app_settings_updated_at_not_null`: `NOT NULL updated_at`
- **n** `app_settings_value_not_null`: `NOT NULL value`
- **PK** `app_settings_pkey`: `PRIMARY KEY (key)`

</details>

<details><summary><code>audit_log</code> (37 rows, 8 columns, 6 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `id` | `bigint` | NO | `nextval('audit_log_id_seq'::regclass)` |
| `user_id` | `integer` | YES | `NULL` |
| `action` | `text` | NO | `NULL` |
| `entity` | `text` | NO | `NULL` |
| `entity_id` | `integer` | YES | `NULL` |
| `details` | `jsonb` | YES | `NULL` |
| `ip_address` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `audit_log_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(user_id)`
- **n** `audit_log_action_not_null`: `NOT NULL action`
- **n** `audit_log_created_at_not_null`: `NOT NULL created_at`
- **n** `audit_log_entity_not_null`: `NOT NULL entity`
- **n** `audit_log_id_not_null`: `NOT NULL id`
- **PK** `audit_log_pkey`: `PRIMARY KEY (id)`

</details>

<details><summary><code>brands</code> (8 rows, 4 columns, 7 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `brand_id` | `integer` | NO | `nextval('brands_brand_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `category_id` | `integer` | YES | `NULL` |

Constraints:
- **FK** `brands_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **n** `brands_brand_id_not_null`: `NOT NULL brand_id`
- **n** `brands_created_at_not_null`: `NOT NULL created_at`
- **n** `brands_name_not_null`: `NOT NULL name`
- **PK** `brands_pkey`: `PRIMARY KEY (brand_id)`
- **UNIQUE** `brands_name_key`: `UNIQUE (name)`
- **UNIQUE** `uq_brands_name_category`: `UNIQUE (name, category_id)`

</details>

<details><summary><code>cart_items</code> (1 rows, 5 columns, 11 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `cart_item_id` | `integer` | NO | `nextval('cart_items_cart_item_id_seq'::regclass)` |
| `cart_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `cart_items_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `chk_cart_items_unit`: `CHECK (unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **FK** `cart_items_cart_id_fkey`: `FOREIGN KEY (cart_id) REFERENCES carts(cart_id) ON DELETE CASCADE`
- **FK** `cart_items_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `cart_items_cart_id_not_null`: `NOT NULL cart_id`
- **n** `cart_items_cart_item_id_not_null`: `NOT NULL cart_item_id`
- **n** `cart_items_product_id_not_null`: `NOT NULL product_id`
- **n** `cart_items_quantity_not_null`: `NOT NULL quantity`
- **n** `cart_items_unit_not_null`: `NOT NULL unit`
- **PK** `cart_items_pkey`: `PRIMARY KEY (cart_item_id)`
- **UNIQUE** `cart_items_cart_id_product_id_key`: `UNIQUE (cart_id, product_id)`

</details>

<details><summary><code>carts</code> (1 rows, 4 columns, 6 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `cart_id` | `integer` | NO | `nextval('carts_cart_id_seq'::regclass)` |
| `retailer_id` | `integer` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `carts_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **n** `carts_cart_id_not_null`: `NOT NULL cart_id`
- **n** `carts_created_at_not_null`: `NOT NULL created_at`
- **n** `carts_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `carts_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `carts_pkey`: `PRIMARY KEY (cart_id)`

</details>

<details><summary><code>categories</code> (3 rows, 5 columns, 7 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `category_id` | `integer` | NO | `nextval('categories_category_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `description` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `category_unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_categories_unit`: `CHECK (category_unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **n** `categories_category_id_not_null`: `NOT NULL category_id`
- **n** `categories_category_unit_not_null`: `NOT NULL category_unit`
- **n** `categories_created_at_not_null`: `NOT NULL created_at`
- **n** `categories_name_not_null`: `NOT NULL name`
- **PK** `categories_pkey`: `PRIMARY KEY (category_id)`
- **UNIQUE** `categories_name_key`: `UNIQUE (name)`

</details>

<details><summary><code>chapa_transactions</code> (0 rows, 10 columns, 11 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `chapa_id` | `integer` | NO | `nextval('chapa_transactions_chapa_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `tx_ref` | `text` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `currency` | `text` | NO | `'ETB'::text` |
| `status` | `text` | NO | `'pending'::text` |
| `checkout_url` | `text` | YES | `NULL` |
| `verified_at` | `timestamp with time zone` | YES | `NULL` |
| `raw_response` | `jsonb` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `chapa_transactions_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'success'::text, 'failed'::text]))`
- **FK** `chapa_transactions_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `chapa_transactions_amount_not_null`: `NOT NULL amount`
- **n** `chapa_transactions_chapa_id_not_null`: `NOT NULL chapa_id`
- **n** `chapa_transactions_created_at_not_null`: `NOT NULL created_at`
- **n** `chapa_transactions_currency_not_null`: `NOT NULL currency`
- **n** `chapa_transactions_sale_id_not_null`: `NOT NULL sale_id`
- **n** `chapa_transactions_status_not_null`: `NOT NULL status`
- **n** `chapa_transactions_tx_ref_not_null`: `NOT NULL tx_ref`
- **PK** `chapa_transactions_pkey`: `PRIMARY KEY (chapa_id)`
- **UNIQUE** `chapa_transactions_tx_ref_key`: `UNIQUE (tx_ref)`

</details>

<details><summary><code>damage_reports</code> (1 rows, 10 columns, 15 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `damage_id` | `integer` | NO | `nextval('damage_reports_damage_id_seq'::regclass)` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `reason` | `text` | NO | `NULL` |
| `status` | `text` | NO | `'pending'::text` |
| `reported_by` | `integer` | NO | `NULL` |
| `approved_by` | `integer` | YES | `NULL` |
| `approved_at` | `timestamp with time zone` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `damage_reports_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `damage_reports_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]))`
- **FK** `damage_reports_approved_by_fkey`: `FOREIGN KEY (approved_by) REFERENCES users(user_id)`
- **FK** `damage_reports_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id)`
- **FK** `damage_reports_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `damage_reports_reported_by_fkey`: `FOREIGN KEY (reported_by) REFERENCES users(user_id)`
- **n** `damage_reports_batch_id_not_null`: `NOT NULL batch_id`
- **n** `damage_reports_created_at_not_null`: `NOT NULL created_at`
- **n** `damage_reports_damage_id_not_null`: `NOT NULL damage_id`
- **n** `damage_reports_product_id_not_null`: `NOT NULL product_id`
- **n** `damage_reports_quantity_not_null`: `NOT NULL quantity`
- **n** `damage_reports_reason_not_null`: `NOT NULL reason`
- **n** `damage_reports_reported_by_not_null`: `NOT NULL reported_by`
- **n** `damage_reports_status_not_null`: `NOT NULL status`
- **PK** `damage_reports_pkey`: `PRIMARY KEY (damage_id)`

</details>

<details><summary><code>deliveries</code> (0 rows, 8 columns, 9 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `delivery_id` | `integer` | NO | `nextval('deliveries_delivery_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `driver_id` | `integer` | YES | `NULL` |
| `status` | `text` | NO | `'pending'::text` |
| `delivered_at` | `timestamp with time zone` | YES | `NULL` |
| `notes` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `deliveries_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'assigned'::text, 'in_transit'::text, 'delivered'::text]))`
- **FK** `deliveries_driver_id_fkey`: `FOREIGN KEY (driver_id) REFERENCES users(user_id)`
- **FK** `deliveries_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `deliveries_created_at_not_null`: `NOT NULL created_at`
- **n** `deliveries_delivery_id_not_null`: `NOT NULL delivery_id`
- **n** `deliveries_sale_id_not_null`: `NOT NULL sale_id`
- **n** `deliveries_status_not_null`: `NOT NULL status`
- **n** `deliveries_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `deliveries_pkey`: `PRIMARY KEY (delivery_id)`

</details>

<details><summary><code>delivery_rates</code> (0 rows, 8 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `rate_id` | `integer` | NO | `nextval('delivery_rates_rate_id_seq'::regclass)` |
| `category_id` | `integer` | NO | `NULL` |
| `zone` | `text` | NO | `NULL` |
| `fee_per_order` | `numeric` | NO | `NULL` |
| `fee_per_crate` | `numeric` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `fee_per_unit` | `numeric` | YES | `NULL` |

Constraints:
- **CHECK** `delivery_rates_fee_per_crate_check`: `CHECK (fee_per_crate >= 0::numeric)`
- **CHECK** `delivery_rates_fee_per_order_check`: `CHECK (fee_per_order >= 0::numeric)`
- **FK** `delivery_rates_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **n** `delivery_rates_category_id_not_null`: `NOT NULL category_id`
- **n** `delivery_rates_created_at_not_null`: `NOT NULL created_at`
- **n** `delivery_rates_fee_per_crate_not_null`: `NOT NULL fee_per_crate`
- **n** `delivery_rates_fee_per_order_not_null`: `NOT NULL fee_per_order`
- **n** `delivery_rates_rate_id_not_null`: `NOT NULL rate_id`
- **n** `delivery_rates_updated_at_not_null`: `NOT NULL updated_at`
- **n** `delivery_rates_zone_not_null`: `NOT NULL zone`
- **PK** `delivery_rates_pkey`: `PRIMARY KEY (rate_id)`
- **UNIQUE** `delivery_rates_category_id_zone_key`: `UNIQUE (category_id, zone)`

</details>

<details><summary><code>expenses</code> (1 rows, 14 columns, 15 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `expense_id` | `integer` | NO | `nextval('expenses_expense_id_seq'::regclass)` |
| `description` | `text` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `category` | `text` | NO | `NULL` |
| `recorded_by` | `integer` | NO | `NULL` |
| `expense_date` | `date` | NO | `CURRENT_DATE` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `status` | `text` | NO | `'active'::text` |
| `payment_method` | `text` | NO | `'cash'::text` |
| `reference` | `text` | YES | `NULL` |
| `reason` | `text` | YES | `NULL` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |
| `void_reason` | `text` | YES | `NULL` |

Constraints:
- **CHECK** `expenses_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `expenses_payment_method_check`: `CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text, 'other'::text]))`
- **CHECK** `expenses_status_check`: `CHECK (status = ANY (ARRAY['active'::text, 'voided'::text]))`
- **FK** `expenses_recorded_by_fkey`: `FOREIGN KEY (recorded_by) REFERENCES users(user_id)`
- **FK** `expenses_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id) ON DELETE SET NULL`
- **n** `expenses_amount_not_null`: `NOT NULL amount`
- **n** `expenses_category_not_null`: `NOT NULL category`
- **n** `expenses_created_at_not_null`: `NOT NULL created_at`
- **n** `expenses_description_not_null`: `NOT NULL description`
- **n** `expenses_expense_date_not_null`: `NOT NULL expense_date`
- **n** `expenses_expense_id_not_null`: `NOT NULL expense_id`
- **n** `expenses_payment_method_not_null`: `NOT NULL payment_method`
- **n** `expenses_recorded_by_not_null`: `NOT NULL recorded_by`
- **n** `expenses_status_not_null`: `NOT NULL status`
- **PK** `expenses_pkey`: `PRIMARY KEY (expense_id)`

</details>

<details><summary><code>expiry_notifications</code> (0 rows, 8 columns, 10 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `notification_id` | `integer` | NO | `nextval('expiry_notifications_notification_id_seq'::regclass)` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `threshold_days` | `integer` | NO | `30` |
| `sent_at` | `timestamp with time zone` | YES | `NULL` |
| `delivery_status` | `text` | NO | `'pending'::text` |
| `error_message` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `expiry_notifications_delivery_status_check`: `CHECK (delivery_status = ANY (ARRAY['pending'::text, 'sent'::text, 'failed'::text]))`
- **FK** `expiry_notifications_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id) ON DELETE CASCADE`
- **FK** `expiry_notifications_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `expiry_notifications_batch_id_not_null`: `NOT NULL batch_id`
- **n** `expiry_notifications_created_at_not_null`: `NOT NULL created_at`
- **n** `expiry_notifications_delivery_status_not_null`: `NOT NULL delivery_status`
- **n** `expiry_notifications_notification_id_not_null`: `NOT NULL notification_id`
- **n** `expiry_notifications_product_id_not_null`: `NOT NULL product_id`
- **n** `expiry_notifications_threshold_days_not_null`: `NOT NULL threshold_days`
- **PK** `expiry_notifications_pkey`: `PRIMARY KEY (notification_id)`

</details>

<details><summary><code>monthly_snapshots</code> (0 rows, 14 columns, 17 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `snapshot_id` | `integer` | NO | `nextval('monthly_snapshots_snapshot_id_seq'::regclass)` |
| `month` | `date` | NO | `NULL` |
| `revenue` | `numeric` | NO | `NULL` |
| `cost_of_goods` | `numeric` | NO | `NULL` |
| `gross_profit` | `numeric` | NO | `NULL` |
| `expenses` | `numeric` | NO | `NULL` |
| `damage_loss` | `numeric` | NO | `0` |
| `net_profit` | `numeric` | NO | `NULL` |
| `cash_in` | `numeric` | NO | `NULL` |
| `cash_out` | `numeric` | NO | `NULL` |
| `cash_flow` | `numeric` | NO | `NULL` |
| `inventory_value` | `numeric` | NO | `NULL` |
| `closed_by` | `integer` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `monthly_snapshots_closed_by_fkey`: `FOREIGN KEY (closed_by) REFERENCES users(user_id)`
- **n** `monthly_snapshots_cash_flow_not_null`: `NOT NULL cash_flow`
- **n** `monthly_snapshots_cash_in_not_null`: `NOT NULL cash_in`
- **n** `monthly_snapshots_cash_out_not_null`: `NOT NULL cash_out`
- **n** `monthly_snapshots_closed_by_not_null`: `NOT NULL closed_by`
- **n** `monthly_snapshots_cost_of_goods_not_null`: `NOT NULL cost_of_goods`
- **n** `monthly_snapshots_created_at_not_null`: `NOT NULL created_at`
- **n** `monthly_snapshots_damage_loss_not_null`: `NOT NULL damage_loss`
- **n** `monthly_snapshots_expenses_not_null`: `NOT NULL expenses`
- **n** `monthly_snapshots_gross_profit_not_null`: `NOT NULL gross_profit`
- **n** `monthly_snapshots_inventory_value_not_null`: `NOT NULL inventory_value`
- **n** `monthly_snapshots_month_not_null`: `NOT NULL month`
- **n** `monthly_snapshots_net_profit_not_null`: `NOT NULL net_profit`
- **n** `monthly_snapshots_revenue_not_null`: `NOT NULL revenue`
- **n** `monthly_snapshots_snapshot_id_not_null`: `NOT NULL snapshot_id`
- **PK** `monthly_snapshots_pkey`: `PRIMARY KEY (snapshot_id)`
- **UNIQUE** `monthly_snapshots_month_key`: `UNIQUE (month)`

</details>

<details><summary><code>owner_withdrawals</code> (1 rows, 6 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `withdrawal_id` | `integer` | NO | `nextval('owner_withdrawals_withdrawal_id_seq'::regclass)` |
| `amount` | `numeric` | NO | `NULL` |
| `reason` | `text` | YES | `NULL` |
| `withdrawn_by` | `integer` | NO | `NULL` |
| `withdrawal_date` | `date` | NO | `CURRENT_DATE` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `owner_withdrawals_amount_check`: `CHECK (amount > 0::numeric)`
- **FK** `owner_withdrawals_withdrawn_by_fkey`: `FOREIGN KEY (withdrawn_by) REFERENCES users(user_id)`
- **n** `owner_withdrawals_amount_not_null`: `NOT NULL amount`
- **n** `owner_withdrawals_created_at_not_null`: `NOT NULL created_at`
- **n** `owner_withdrawals_withdrawal_date_not_null`: `NOT NULL withdrawal_date`
- **n** `owner_withdrawals_withdrawal_id_not_null`: `NOT NULL withdrawal_id`
- **n** `owner_withdrawals_withdrawn_by_not_null`: `NOT NULL withdrawn_by`
- **PK** `owner_withdrawals_pkey`: `PRIMARY KEY (withdrawal_id)`

</details>

<details><summary><code>payments</code> (1 rows, 8 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('payments_payment_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `retailer_id` | `integer` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `text` | NO | `NULL` |
| `reference` | `text` | YES | `NULL` |
| `received_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `payments_method_check`: `CHECK (method = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text, 'chapa'::text]))`
- **FK** `payments_received_by_fkey`: `FOREIGN KEY (received_by) REFERENCES users(user_id)`
- **FK** `payments_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `payments_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `payments_amount_not_null`: `NOT NULL amount`
- **n** `payments_created_at_not_null`: `NOT NULL created_at`
- **n** `payments_method_not_null`: `NOT NULL method`
- **n** `payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `payments_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `payments_sale_id_not_null`: `NOT NULL sale_id`
- **PK** `payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>product_price_history</code> (0 rows, 6 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `history_id` | `integer` | NO | `nextval('product_price_history_history_id_seq'::regclass)` |
| `product_id` | `integer` | NO | `NULL` |
| `old_price` | `numeric` | YES | `NULL` |
| `new_price` | `numeric` | NO | `NULL` |
| `changed_by` | `integer` | NO | `NULL` |
| `changed_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `product_price_history_changed_by_fkey`: `FOREIGN KEY (changed_by) REFERENCES users(user_id)`
- **FK** `product_price_history_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `product_price_history_changed_at_not_null`: `NOT NULL changed_at`
- **n** `product_price_history_changed_by_not_null`: `NOT NULL changed_by`
- **n** `product_price_history_history_id_not_null`: `NOT NULL history_id`
- **n** `product_price_history_new_price_not_null`: `NOT NULL new_price`
- **n** `product_price_history_product_id_not_null`: `NOT NULL product_id`
- **PK** `product_price_history_pkey`: `PRIMARY KEY (history_id)`

</details>

<details><summary><code>products</code> (9 rows, 19 columns, 16 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `product_id` | `integer` | NO | `nextval('products_product_id_seq'::regclass)` |
| `category_id` | `integer` | YES | `NULL` |
| `brand_id` | `integer` | YES | `NULL` |
| `name` | `text` | NO | `NULL` |
| `size` | `text` | YES | `NULL` |
| `container` | `text` | YES | `NULL` |
| `unit_price` | `numeric` | YES | `NULL` |
| `reorder_level` | `integer` | NO | `10` |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `category` | `character varying(50)` | YES | `NULL` |
| `brand` | `character varying(50)` | YES | `NULL` |
| `sizes` | `ARRAY` | YES | `'{}'::character varying[]` |
| `price` | `numeric` | YES | `0` |
| `image_url` | `text` | YES | `NULL` |
| `description` | `text` | YES | `NULL` |
| `active` | `boolean` | NO | `true` |
| `created_by` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `products_category_check`: `CHECK (category::text = ANY (ARRAY['Water'::character varying, 'Juice'::character varying, 'Soft Drinks'::character varying]::text[]))`
- **CHECK** `products_container_check`: `CHECK (container = ANY (ARRAY['glass'::text, 'pet'::text]))`
- **CHECK** `products_softdrink_needs_brand`: `CHECK (category::text = 'Soft Drinks'::text AND brand IS NOT NULL AND brand::text <> ''::text OR (category::text = ANY (ARRAY['Water'::character varying, 'Juice'::character varying]::text[])) AND (brand IS NULL OR brand::text = ''::text))`
- **CHECK** `products_softdrink_no_size`: `CHECK (category::text = 'Soft Drinks'::text AND (sizes IS NULL OR array_length(sizes, 1) IS NULL) OR (category::text = ANY (ARRAY['Water'::character varying, 'Juice'::character varying]::text[])))`
- **FK** `products_brand_id_fkey`: `FOREIGN KEY (brand_id) REFERENCES brands(brand_id)`
- **FK** `products_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **FK** `products_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id)`
- **n** `products_active_not_null`: `NOT NULL active`
- **n** `products_created_at_not_null`: `NOT NULL created_at`
- **n** `products_is_active_not_null`: `NOT NULL is_active`
- **n** `products_name_not_null`: `NOT NULL name`
- **n** `products_product_id_not_null`: `NOT NULL product_id`
- **n** `products_reorder_level_not_null`: `NOT NULL reorder_level`
- **n** `products_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `products_pkey`: `PRIMARY KEY (product_id)`
- **UNIQUE** `products_brand_id_name_size_container_key`: `UNIQUE (brand_id, name, size, container)`

</details>

<details><summary><code>purchase_items</code> (4 rows, 8 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `item_id` | `integer` | NO | `nextval('purchase_items_item_id_seq'::regclass)` |
| `purchase_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit_cost` | `numeric` | NO | `NULL` |
| `expiry_date` | `date` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `purchase_unit` | `character varying(20)` | YES | `'Crate'::character varying` |

Constraints:
- **CHECK** `purchase_items_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `purchase_items_unit_cost_check`: `CHECK (unit_cost >= 0::numeric)`
- **FK** `purchase_items_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `purchase_items_purchase_id_fkey`: `FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id)`
- **n** `purchase_items_created_at_not_null`: `NOT NULL created_at`
- **n** `purchase_items_expiry_date_not_null`: `NOT NULL expiry_date`
- **n** `purchase_items_item_id_not_null`: `NOT NULL item_id`
- **n** `purchase_items_product_id_not_null`: `NOT NULL product_id`
- **n** `purchase_items_purchase_id_not_null`: `NOT NULL purchase_id`
- **n** `purchase_items_quantity_not_null`: `NOT NULL quantity`
- **n** `purchase_items_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `purchase_items_pkey`: `PRIMARY KEY (item_id)`

</details>

<details><summary><code>purchase_payments</code> (4 rows, 7 columns, 10 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('purchase_payments_payment_id_seq'::regclass)` |
| `purchase_id` | `integer` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `character varying(20)` | NO | `'cash'::character varying` |
| `reference` | `character varying(100)` | YES | `NULL` |
| `paid_at` | `timestamp without time zone` | NO | `CURRENT_TIMESTAMP` |
| `recorded_by` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `purchase_payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `purchase_payments_method_check`: `CHECK (method::text = ANY (ARRAY['cash'::character varying, 'bank'::character varying, 'mobile'::character varying, 'other'::character varying]::text[]))`
- **FK** `purchase_payments_purchase_id_fkey`: `FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id) ON DELETE CASCADE`
- **FK** `purchase_payments_recorded_by_fkey`: `FOREIGN KEY (recorded_by) REFERENCES users(user_id)`
- **n** `purchase_payments_amount_not_null`: `NOT NULL amount`
- **n** `purchase_payments_method_not_null`: `NOT NULL method`
- **n** `purchase_payments_paid_at_not_null`: `NOT NULL paid_at`
- **n** `purchase_payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `purchase_payments_purchase_id_not_null`: `NOT NULL purchase_id`
- **PK** `purchase_payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>purchases</code> (4 rows, 13 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `purchase_id` | `integer` | NO | `nextval('purchases_purchase_id_seq'::regclass)` |
| `supplier_id` | `integer` | NO | `NULL` |
| `purchased_by` | `integer` | NO | `NULL` |
| `total_cost` | `numeric` | NO | `0` |
| `status` | `text` | NO | `'completed'::text` |
| `void_reason` | `text` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `notes` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |
| `supplier_phone` | `character varying(30)` | YES | `NULL` |

Constraints:
- **CHECK** `chk_purchases_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying, 'partial'::character varying, 'paid'::character varying]::text[]))`
- **CHECK** `purchases_status_check`: `CHECK (status = ANY (ARRAY['completed'::text, 'voided'::text]))`
- **FK** `purchases_purchased_by_fkey`: `FOREIGN KEY (purchased_by) REFERENCES users(user_id)`
- **FK** `purchases_supplier_id_fkey`: `FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)`
- **FK** `purchases_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id)`
- **n** `purchases_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `purchases_created_at_not_null`: `NOT NULL created_at`
- **n** `purchases_payment_status_not_null`: `NOT NULL payment_status`
- **n** `purchases_purchase_id_not_null`: `NOT NULL purchase_id`
- **n** `purchases_purchased_by_not_null`: `NOT NULL purchased_by`
- **n** `purchases_status_not_null`: `NOT NULL status`
- **n** `purchases_supplier_id_not_null`: `NOT NULL supplier_id`
- **n** `purchases_total_cost_not_null`: `NOT NULL total_cost`
- **PK** `purchases_pkey`: `PRIMARY KEY (purchase_id)`

</details>

<details><summary><code>quick_purchases</code> (5 rows, 15 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `quick_purchase_id` | `integer` | NO | `nextval('quick_purchases_quick_purchase_id_seq'::regclass)` |
| `category` | `character varying(100)` | NO | `NULL` |
| `brand` | `character varying(100)` | YES | `NULL` |
| `product` | `character varying(150)` | NO | `NULL` |
| `size` | `character varying(20)` | YES | `NULL` |
| `quantity_crate` | `integer` | NO | `NULL` |
| `price` | `numeric` | NO | `NULL` |
| `total` | `numeric` | YES | `NULL` |
| `supplier_name` | `character varying(150)` | NO | `NULL` |
| `supplier_invoice_no` | `character varying(80)` | YES | `NULL` |
| `created_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |
| `supplier_phone` | `character varying(30)` | YES | `NULL` |

Constraints:
- **CHECK** `chk_quick_purchases_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying, 'partial'::character varying, 'paid'::character varying]::text[]))`
- **CHECK** `quick_purchases_price_check`: `CHECK (price > 0::numeric)`
- **CHECK** `quick_purchases_quantity_crate_check`: `CHECK (quantity_crate > 0)`
- **FK** `quick_purchases_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL`
- **n** `quick_purchases_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `quick_purchases_category_not_null`: `NOT NULL category`
- **n** `quick_purchases_created_at_not_null`: `NOT NULL created_at`
- **n** `quick_purchases_payment_status_not_null`: `NOT NULL payment_status`
- **n** `quick_purchases_price_not_null`: `NOT NULL price`
- **n** `quick_purchases_product_not_null`: `NOT NULL product`
- **n** `quick_purchases_quantity_crate_not_null`: `NOT NULL quantity_crate`
- **n** `quick_purchases_quick_purchase_id_not_null`: `NOT NULL quick_purchase_id`
- **n** `quick_purchases_supplier_name_not_null`: `NOT NULL supplier_name`
- **PK** `quick_purchases_pkey`: `PRIMARY KEY (quick_purchase_id)`

</details>

<details><summary><code>quick_sales</code> (0 rows, 18 columns, 18 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `quick_sale_id` | `integer` | NO | `nextval('quick_sales_quick_sale_id_seq'::regclass)` |
| `category` | `character varying(100)` | NO | `NULL` |
| `brand` | `character varying(100)` | YES | `NULL` |
| `product` | `character varying(150)` | NO | `NULL` |
| `size` | `character varying(20)` | YES | `NULL` |
| `quantity_crate` | `integer` | NO | `NULL` |
| `price` | `numeric` | NO | `NULL` |
| `total` | `numeric` | YES | `NULL` |
| `delivery_cost` | `numeric` | NO | `0` |
| `shop_paid_delivery` | `boolean` | NO | `false` |
| `grand_total` | `numeric` | YES | `NULL` |
| `customer_name` | `character varying(150)` | NO | `NULL` |
| `customer_phone` | `character varying(30)` | NO | `NULL` |
| `retailer_id` | `integer` | YES | `NULL` |
| `created_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |

Constraints:
- **CHECK** `chk_quick_sales_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying, 'partial'::character varying, 'paid'::character varying]::text[]))`
- **CHECK** `quick_sales_price_check`: `CHECK (price > 0::numeric)`
- **CHECK** `quick_sales_quantity_crate_check`: `CHECK (quantity_crate > 0)`
- **FK** `quick_sales_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL`
- **FK** `quick_sales_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id) ON DELETE SET NULL`
- **n** `quick_sales_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `quick_sales_category_not_null`: `NOT NULL category`
- **n** `quick_sales_created_at_not_null`: `NOT NULL created_at`
- **n** `quick_sales_customer_name_not_null`: `NOT NULL customer_name`
- **n** `quick_sales_customer_phone_not_null`: `NOT NULL customer_phone`
- **n** `quick_sales_delivery_cost_not_null`: `NOT NULL delivery_cost`
- **n** `quick_sales_payment_status_not_null`: `NOT NULL payment_status`
- **n** `quick_sales_price_not_null`: `NOT NULL price`
- **n** `quick_sales_product_not_null`: `NOT NULL product`
- **n** `quick_sales_quantity_crate_not_null`: `NOT NULL quantity_crate`
- **n** `quick_sales_quick_sale_id_not_null`: `NOT NULL quick_sale_id`
- **n** `quick_sales_shop_paid_delivery_not_null`: `NOT NULL shop_paid_delivery`
- **PK** `quick_sales_pkey`: `PRIMARY KEY (quick_sale_id)`

</details>

<details><summary><code>retailers</code> (3 rows, 13 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `retailer_id` | `integer` | NO | `nextval('retailers_retailer_id_seq'::regclass)` |
| `user_id` | `integer` | YES | `NULL` |
| `business_name` | `text` | NO | `NULL` |
| `phone` | `text` | NO | `NULL` |
| `address` | `text` | YES | `NULL` |
| `zone` | `text` | YES | `NULL` |
| `is_approved` | `boolean` | NO | `false` |
| `credit_limit` | `numeric` | NO | `0` |
| `approved_by` | `integer` | YES | `NULL` |
| `approved_at` | `timestamp with time zone` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `is_active` | `boolean` | NO | `true` |

Constraints:
- **CHECK** `retailers_credit_limit_check`: `CHECK (credit_limit >= 0::numeric)`
- **FK** `retailers_approved_by_fkey`: `FOREIGN KEY (approved_by) REFERENCES users(user_id)`
- **FK** `retailers_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(user_id)`
- **n** `retailers_business_name_not_null`: `NOT NULL business_name`
- **n** `retailers_created_at_not_null`: `NOT NULL created_at`
- **n** `retailers_credit_limit_not_null`: `NOT NULL credit_limit`
- **n** `retailers_is_active_not_null`: `NOT NULL is_active`
- **n** `retailers_is_approved_not_null`: `NOT NULL is_approved`
- **n** `retailers_phone_not_null`: `NOT NULL phone`
- **n** `retailers_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `retailers_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `retailers_pkey`: `PRIMARY KEY (retailer_id)`
- **UNIQUE** `retailers_phone_key`: `UNIQUE (phone)`
- **UNIQUE** `retailers_user_id_key`: `UNIQUE (user_id)`

</details>

<details><summary><code>reviews</code> (0 rows, 7 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `review_id` | `integer` | NO | `nextval('reviews_review_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `retailer_id` | `integer` | NO | `NULL` |
| `rating` | `integer` | NO | `NULL` |
| `comment` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `reviews_rating_check`: `CHECK (rating >= 1 AND rating <= 5)`
- **FK** `reviews_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `reviews_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `reviews_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `reviews_created_at_not_null`: `NOT NULL created_at`
- **n** `reviews_product_id_not_null`: `NOT NULL product_id`
- **n** `reviews_rating_not_null`: `NOT NULL rating`
- **n** `reviews_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `reviews_review_id_not_null`: `NOT NULL review_id`
- **n** `reviews_sale_id_not_null`: `NOT NULL sale_id`
- **PK** `reviews_pkey`: `PRIMARY KEY (review_id)`
- **UNIQUE** `reviews_sale_id_product_id_retailer_id_key`: `UNIQUE (sale_id, product_id, retailer_id)`

</details>

<details><summary><code>sale_allocations</code> (1 rows, 7 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `allocation_id` | `bigint` | NO | `nextval('sale_allocations_allocation_id_seq'::regclass)` |
| `sale_item_id` | `integer` | NO | `NULL` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit_cost` | `numeric` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `sale_allocations_quantity_check`: `CHECK (quantity > 0)`
- **FK** `sale_allocations_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id)`
- **FK** `sale_allocations_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `sale_allocations_sale_item_id_fkey`: `FOREIGN KEY (sale_item_id) REFERENCES sale_items(item_id)`
- **n** `sale_allocations_allocation_id_not_null`: `NOT NULL allocation_id`
- **n** `sale_allocations_batch_id_not_null`: `NOT NULL batch_id`
- **n** `sale_allocations_created_at_not_null`: `NOT NULL created_at`
- **n** `sale_allocations_product_id_not_null`: `NOT NULL product_id`
- **n** `sale_allocations_quantity_not_null`: `NOT NULL quantity`
- **n** `sale_allocations_sale_item_id_not_null`: `NOT NULL sale_item_id`
- **n** `sale_allocations_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `sale_allocations_pkey`: `PRIMARY KEY (allocation_id)`

</details>

<details><summary><code>sale_items</code> (1 rows, 8 columns, 13 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `item_id` | `integer` | NO | `nextval('sale_items_item_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit_price` | `numeric` | NO | `NULL` |
| `line_total` | `numeric` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `sale_unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_sale_items_unit`: `CHECK (sale_unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `sale_items_quantity_check`: `CHECK (quantity > 0)`
- **FK** `sale_items_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `sale_items_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `sale_items_created_at_not_null`: `NOT NULL created_at`
- **n** `sale_items_item_id_not_null`: `NOT NULL item_id`
- **n** `sale_items_line_total_not_null`: `NOT NULL line_total`
- **n** `sale_items_product_id_not_null`: `NOT NULL product_id`
- **n** `sale_items_quantity_not_null`: `NOT NULL quantity`
- **n** `sale_items_sale_id_not_null`: `NOT NULL sale_id`
- **n** `sale_items_sale_unit_not_null`: `NOT NULL sale_unit`
- **n** `sale_items_unit_price_not_null`: `NOT NULL unit_price`
- **PK** `sale_items_pkey`: `PRIMARY KEY (item_id)`

</details>

<details><summary><code>sale_payments</code> (1 rows, 7 columns, 10 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('sale_payments_payment_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `character varying(20)` | NO | `'cash'::character varying` |
| `reference` | `character varying(100)` | YES | `NULL` |
| `paid_at` | `timestamp without time zone` | NO | `CURRENT_TIMESTAMP` |
| `recorded_by` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `sale_payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `sale_payments_method_check`: `CHECK (method::text = ANY (ARRAY['cash'::character varying, 'bank'::character varying, 'mobile'::character varying, 'other'::character varying]::text[]))`
- **FK** `sale_payments_recorded_by_fkey`: `FOREIGN KEY (recorded_by) REFERENCES users(user_id)`
- **FK** `sale_payments_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id) ON DELETE CASCADE`
- **n** `sale_payments_amount_not_null`: `NOT NULL amount`
- **n** `sale_payments_method_not_null`: `NOT NULL method`
- **n** `sale_payments_paid_at_not_null`: `NOT NULL paid_at`
- **n** `sale_payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `sale_payments_sale_id_not_null`: `NOT NULL sale_id`
- **PK** `sale_payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>sales</code> (1 rows, 16 columns, 19 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `sale_id` | `integer` | NO | `nextval('sales_sale_id_seq'::regclass)` |
| `retailer_id` | `integer` | NO | `NULL` |
| `sold_by` | `integer` | NO | `NULL` |
| `subtotal` | `numeric` | NO | `0` |
| `delivery_fee` | `numeric` | NO | `0` |
| `total` | `numeric` | NO | `0` |
| `delivery_type` | `text` | NO | `'pickup'::text` |
| `delivery_zone` | `text` | YES | `NULL` |
| `status` | `text` | NO | `'pending'::text` |
| `void_reason` | `text` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `notes` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |

Constraints:
- **CHECK** `chk_sales_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying, 'partial'::character varying, 'paid'::character varying]::text[]))`
- **CHECK** `sales_delivery_fee_check`: `CHECK (delivery_fee >= 0::numeric)`
- **CHECK** `sales_delivery_type_check`: `CHECK (delivery_type = ANY (ARRAY['pickup'::text, 'owner_delivery'::text]))`
- **CHECK** `sales_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'completed'::text, 'voided'::text]))`
- **FK** `sales_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `sales_sold_by_fkey`: `FOREIGN KEY (sold_by) REFERENCES users(user_id)`
- **FK** `sales_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id)`
- **n** `sales_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `sales_created_at_not_null`: `NOT NULL created_at`
- **n** `sales_delivery_fee_not_null`: `NOT NULL delivery_fee`
- **n** `sales_delivery_type_not_null`: `NOT NULL delivery_type`
- **n** `sales_payment_status_not_null`: `NOT NULL payment_status`
- **n** `sales_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `sales_sale_id_not_null`: `NOT NULL sale_id`
- **n** `sales_sold_by_not_null`: `NOT NULL sold_by`
- **n** `sales_status_not_null`: `NOT NULL status`
- **n** `sales_subtotal_not_null`: `NOT NULL subtotal`
- **n** `sales_total_not_null`: `NOT NULL total`
- **PK** `sales_pkey`: `PRIMARY KEY (sale_id)`

</details>

<details><summary><code>stock_batches</code> (4 rows, 9 columns, 16 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `batch_id` | `integer` | NO | `nextval('stock_batches_batch_id_seq'::regclass)` |
| `purchase_item_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity_received` | `integer` | NO | `NULL` |
| `quantity_on_hand` | `integer` | NO | `0` |
| `unit_cost` | `numeric` | NO | `NULL` |
| `expiry_date` | `date` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `stock_unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_on_hand_not_exceed_received`: `CHECK (quantity_on_hand <= quantity_received)`
- **CHECK** `chk_stock_batches_unit`: `CHECK (stock_unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `stock_batches_quantity_on_hand_check`: `CHECK (quantity_on_hand >= 0)`
- **CHECK** `stock_batches_quantity_received_check`: `CHECK (quantity_received > 0)`
- **FK** `stock_batches_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `stock_batches_purchase_item_id_fkey`: `FOREIGN KEY (purchase_item_id) REFERENCES purchase_items(item_id)`
- **n** `stock_batches_batch_id_not_null`: `NOT NULL batch_id`
- **n** `stock_batches_created_at_not_null`: `NOT NULL created_at`
- **n** `stock_batches_expiry_date_not_null`: `NOT NULL expiry_date`
- **n** `stock_batches_product_id_not_null`: `NOT NULL product_id`
- **n** `stock_batches_purchase_item_id_not_null`: `NOT NULL purchase_item_id`
- **n** `stock_batches_quantity_on_hand_not_null`: `NOT NULL quantity_on_hand`
- **n** `stock_batches_quantity_received_not_null`: `NOT NULL quantity_received`
- **n** `stock_batches_stock_unit_not_null`: `NOT NULL stock_unit`
- **n** `stock_batches_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `stock_batches_pkey`: `PRIMARY KEY (batch_id)`

</details>

<details><summary><code>stock_movements</code> (5 rows, 10 columns, 13 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `movement_id` | `bigint` | NO | `nextval('stock_movements_movement_id_seq'::regclass)` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `movement_type` | `text` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `reference_id` | `integer` | YES | `NULL` |
| `reference_type` | `text` | YES | `NULL` |
| `created_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_stock_movements_unit`: `CHECK (unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `stock_movements_movement_type_check`: `CHECK (movement_type = ANY (ARRAY['purchase'::text, 'sale'::text, 'void_sale'::text, 'void_purchase'::text, 'damage'::text, 'adjustment'::text, 'reservation'::text, 'release_reservation'::text]))`
- **FK** `stock_movements_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id)`
- **FK** `stock_movements_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id)`
- **FK** `stock_movements_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `stock_movements_batch_id_not_null`: `NOT NULL batch_id`
- **n** `stock_movements_created_at_not_null`: `NOT NULL created_at`
- **n** `stock_movements_movement_id_not_null`: `NOT NULL movement_id`
- **n** `stock_movements_movement_type_not_null`: `NOT NULL movement_type`
- **n** `stock_movements_product_id_not_null`: `NOT NULL product_id`
- **n** `stock_movements_quantity_not_null`: `NOT NULL quantity`
- **n** `stock_movements_unit_not_null`: `NOT NULL unit`
- **PK** `stock_movements_pkey`: `PRIMARY KEY (movement_id)`

</details>

<details><summary><code>stock_reservations</code> (0 rows, 9 columns, 15 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `reservation_id` | `integer` | NO | `nextval('stock_reservations_reservation_id_seq'::regclass)` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `retailer_id` | `integer` | NO | `NULL` |
| `sale_id` | `integer` | YES | `NULL` |
| `expires_at` | `timestamp with time zone` | NO | `NULL` |
| `status` | `text` | NO | `'active'::text` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_stock_reservations_unit`: `CHECK (unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `stock_reservations_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `stock_reservations_status_check`: `CHECK (status = ANY (ARRAY['active'::text, 'used'::text, 'expired'::text]))`
- **FK** `stock_reservations_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `stock_reservations_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `stock_reservations_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `stock_reservations_created_at_not_null`: `NOT NULL created_at`
- **n** `stock_reservations_expires_at_not_null`: `NOT NULL expires_at`
- **n** `stock_reservations_product_id_not_null`: `NOT NULL product_id`
- **n** `stock_reservations_quantity_not_null`: `NOT NULL quantity`
- **n** `stock_reservations_reservation_id_not_null`: `NOT NULL reservation_id`
- **n** `stock_reservations_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `stock_reservations_status_not_null`: `NOT NULL status`
- **n** `stock_reservations_unit_not_null`: `NOT NULL unit`
- **PK** `stock_reservations_pkey`: `PRIMARY KEY (reservation_id)`

</details>

<details><summary><code>supplier_categories</code> (0 rows, 2 columns, 5 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `supplier_id` | `integer` | NO | `NULL` |
| `category_id` | `integer` | NO | `NULL` |

Constraints:
- **FK** `supplier_categories_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **FK** `supplier_categories_supplier_id_fkey`: `FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)`
- **n** `supplier_categories_category_id_not_null`: `NOT NULL category_id`
- **n** `supplier_categories_supplier_id_not_null`: `NOT NULL supplier_id`
- **PK** `supplier_categories_pkey`: `PRIMARY KEY (supplier_id, category_id)`

</details>

<details><summary><code>supplier_payments</code> (4 rows, 8 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('supplier_payments_payment_id_seq'::regclass)` |
| `supplier_id` | `integer` | NO | `NULL` |
| `purchase_id` | `integer` | YES | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `text` | NO | `NULL` |
| `reference` | `text` | YES | `NULL` |
| `paid_by` | `integer` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `supplier_payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `supplier_payments_method_check`: `CHECK (method = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text]))`
- **FK** `supplier_payments_paid_by_fkey`: `FOREIGN KEY (paid_by) REFERENCES users(user_id)`
- **FK** `supplier_payments_purchase_id_fkey`: `FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id)`
- **FK** `supplier_payments_supplier_id_fkey`: `FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)`
- **n** `supplier_payments_amount_not_null`: `NOT NULL amount`
- **n** `supplier_payments_created_at_not_null`: `NOT NULL created_at`
- **n** `supplier_payments_method_not_null`: `NOT NULL method`
- **n** `supplier_payments_paid_by_not_null`: `NOT NULL paid_by`
- **n** `supplier_payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `supplier_payments_supplier_id_not_null`: `NOT NULL supplier_id`
- **PK** `supplier_payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>suppliers</code> (3 rows, 8 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `supplier_id` | `integer` | NO | `nextval('suppliers_supplier_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `phone` | `text` | NO | `NULL` |
| `email` | `text` | YES | `NULL` |
| `address` | `text` | YES | `NULL` |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **n** `suppliers_created_at_not_null`: `NOT NULL created_at`
- **n** `suppliers_is_active_not_null`: `NOT NULL is_active`
- **n** `suppliers_name_not_null`: `NOT NULL name`
- **n** `suppliers_phone_not_null`: `NOT NULL phone`
- **n** `suppliers_supplier_id_not_null`: `NOT NULL supplier_id`
- **n** `suppliers_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `suppliers_pkey`: `PRIMARY KEY (supplier_id)`
- **UNIQUE** `suppliers_name_key`: `UNIQUE (name)`

</details>

<details><summary><code>users</code> (2 rows, 9 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `user_id` | `integer` | NO | `nextval('users_user_id_seq'::regclass)` |
| `username` | `text` | NO | `NULL` |
| `email` | `text` | NO | `NULL` |
| `password` | `text` | NO | `NULL` |
| `full_name` | `text` | NO | `NULL` |
| `role` | `text` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `phone` | `text` | YES | `NULL` |
| `is_active` | `boolean` | NO | `true` |

Constraints:
- **CHECK** `users_role_check`: `CHECK (role = ANY (ARRAY['admin'::text, 'manager'::text, 'staff'::text, 'retailer'::text, 'driver'::text]))`
- **n** `users_created_at_not_null`: `NOT NULL created_at`
- **n** `users_email_not_null`: `NOT NULL email`
- **n** `users_full_name_not_null`: `NOT NULL full_name`
- **n** `users_is_active_not_null`: `NOT NULL is_active`
- **n** `users_password_not_null`: `NOT NULL password`
- **n** `users_role_not_null`: `NOT NULL role`
- **n** `users_user_id_not_null`: `NOT NULL user_id`
- **n** `users_username_not_null`: `NOT NULL username`
- **PK** `users_pkey`: `PRIMARY KEY (user_id)`
- **UNIQUE** `users_email_key`: `UNIQUE (email)`
- **UNIQUE** `users_username_key`: `UNIQUE (username)`

</details>

#### Views (20)
- `v_balance_snapshot`
- `v_cash_flow`
- `v_daily_sales`
- `v_dashboard_kpis`
- `v_expiring_batches`
- `v_low_stock`
- `v_monthly_pnl`
- `v_pos_catalog`
- `v_product_profit`
- `v_purchase_balance`
- `v_retailer_debt`
- `v_sale_balance`
- `v_sale_price_drift`
- `v_sale_profit`
- `v_sales_by_category`
- `v_sales_heatmap`
- `v_stock_by_batch`
- `v_stock_by_product`
- `v_stock_consistency`
- `v_supplier_debt`

#### Functions (32)
| Function | Arguments | Return Type | Language | Security Definer |
|---|---|---|---|---|
| `approve_damage` | `p_damage_id integer, p_approved_by integer` | `void` | plpgsql | false |
| `close_month` | `p_month date, p_closed_by integer` | `void` | plpgsql | false |
| `complete_sale` | `p_sale_id integer` | `void` | plpgsql | false |
| `create_sale_with_payment` | `p_retailer_id integer, p_items jsonb, p_delivery_type text, p_delivery_zone text, p_amount_paid numeric, p_method text, p_reference text, p_user_id integer` | `integer` | plpgsql | false |
| `fn_allocate_fefo` | `p_sale_item_id integer, p_product_id integer, p_quantity integer` | `void` | plpgsql | false |
| `fn_allocate_fefo` | `p_sale_item_id uuid, p_product_id uuid, p_quantity integer` | `void` | plpgsql | false |
| `fn_audit_log_immutable` | `` | `trigger` | plpgsql | false |
| `fn_enforce_purchase_item_unit` | `` | `trigger` | plpgsql | false |
| `fn_enforce_sale_item_unit` | `` | `trigger` | plpgsql | false |
| `fn_enforce_stock_batch_unit` | `` | `trigger` | plpgsql | false |
| `fn_guard_active_product` | `` | `trigger` | plpgsql | false |
| `fn_monthly_snapshots_immutable` | `` | `trigger` | plpgsql | false |
| `fn_payment_reference` | `` | `trigger` | plpgsql | false |
| `fn_prevent_category_unit_conflict` | `` | `trigger` | plpgsql | false |
| `fn_protect_last_admin` | `` | `trigger` | plpgsql | false |
| `fn_purchase_items_immutable` | `` | `trigger` | plpgsql | false |
| `fn_record_price_change` | `` | `trigger` | plpgsql | false |
| `fn_review_after_delivery` | `` | `trigger` | plpgsql | false |
| `fn_sale_allocations_immutable` | `` | `trigger` | plpgsql | false |
| `fn_stock_movements_immutable` | `` | `trigger` | plpgsql | false |
| `fn_supplier_payment_reference` | `` | `trigger` | plpgsql | false |
| `fn_update_timestamp` | `` | `trigger` | plpgsql | false |
| `fn_validate_product_brand_category` | `` | `trigger` | plpgsql | false |
| `fn_validate_product_size` | `` | `trigger` | plpgsql | false |
| `fn_verify_sale_allocation_unit` | `` | `trigger` | plpgsql | false |
| `pay_supplier` | `p_supplier_id integer, p_amount numeric, p_method text, p_reference text, p_user_id integer` | `numeric` | plpgsql | false |
| `receive_payment` | `p_retailer_id integer, p_amount numeric, p_method text, p_reference text, p_user_id integer` | `numeric` | plpgsql | false |
| `record_purchase` | `p_supplier_id integer, p_items jsonb, p_amount_paid numeric, p_method text, p_reference text, p_user_id integer` | `integer` | plpgsql | false |
| `release_expired_reservations` | `` | `integer` | plpgsql | false |
| `reserve_stock` | `p_product_id integer, p_quantity integer, p_retailer_id integer` | `integer` | plpgsql | false |
| `void_purchase` | `p_purchase_id integer, p_reason text, p_voided_by integer` | `void` | plpgsql | false |
| `void_sale` | `p_sale_id integer, p_reason text, p_voided_by integer` | `void` | plpgsql | false |

#### Triggers (30)
| Table | Trigger | Timing | Event | Function |
|---|---|---|---|---|
| `app_settings` | `trg_app_settings_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `audit_log` | `trg_audit_log_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_audit_log_immutable()` |
| `audit_log` | `trg_audit_log_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_audit_log_immutable()` |
| `carts` | `trg_carts_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `deliveries` | `trg_deliveries_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `delivery_rates` | `trg_delivery_rates_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `monthly_snapshots` | `trg_monthly_snapshots_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_monthly_snapshots_immutable()` |
| `monthly_snapshots` | `trg_monthly_snapshots_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_monthly_snapshots_immutable()` |
| `payments` | `trg_payment_reference` | BEFORE | INSERT | `EXECUTE FUNCTION fn_payment_reference()` |
| `products` | `trg_product_price_change` | AFTER | UPDATE | `EXECUTE FUNCTION fn_record_price_change()` |
| `products` | `trg_products_category_unit_protection` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_prevent_category_unit_conflict()` |
| `products` | `trg_products_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `products` | `trg_validate_product_brand_category` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_validate_product_brand_category()` |
| `products` | `trg_validate_product_size` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_validate_product_size()` |
| `purchase_items` | `trg_enforce_purchase_item_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_enforce_purchase_item_unit()` |
| `purchase_items` | `trg_purchase_items_active_guard` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_guard_active_product()` |
| `purchase_items` | `trg_purchase_items_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_purchase_items_immutable()` |
| `retailers` | `trg_retailers_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `reviews` | `trg_review_after_delivery` | BEFORE | INSERT | `EXECUTE FUNCTION fn_review_after_delivery()` |
| `sale_allocations` | `trg_sale_allocations_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_sale_allocations_immutable()` |
| `sale_allocations` | `trg_sale_allocations_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_sale_allocations_immutable()` |
| `sale_allocations` | `trg_verify_sale_allocation_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_verify_sale_allocation_unit()` |
| `sale_items` | `trg_enforce_sale_item_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_enforce_sale_item_unit()` |
| `sale_items` | `trg_sale_items_active_guard` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_guard_active_product()` |
| `stock_batches` | `trg_enforce_stock_batch_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_enforce_stock_batch_unit()` |
| `stock_movements` | `trg_stock_movements_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_stock_movements_immutable()` |
| `stock_movements` | `trg_stock_movements_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_stock_movements_immutable()` |
| `supplier_payments` | `trg_supplier_payment_reference` | BEFORE | INSERT | `EXECUTE FUNCTION fn_supplier_payment_reference()` |
| `suppliers` | `trg_suppliers_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `users` | `trg_protect_last_admin` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_protect_last_admin()` |

#### Indexes (86)
| Table | Index | Definition |
|---|---|---|
| `_migrations` | `_migrations_name_key` | `CREATE UNIQUE INDEX _migrations_name_key ON public._migrations USING btree (name)` |
| `_migrations` | `_migrations_pkey` | `CREATE UNIQUE INDEX _migrations_pkey ON public._migrations USING btree (id)` |
| `alerts` | `alerts_pkey` | `CREATE UNIQUE INDEX alerts_pkey ON public.alerts USING btree (alert_id)` |
| `app_settings` | `app_settings_pkey` | `CREATE UNIQUE INDEX app_settings_pkey ON public.app_settings USING btree (key)` |
| `audit_log` | `audit_log_pkey` | `CREATE UNIQUE INDEX audit_log_pkey ON public.audit_log USING btree (id)` |
| `audit_log` | `idx_audit_log_created` | `CREATE INDEX idx_audit_log_created ON public.audit_log USING btree (created_at)` |
| `audit_log` | `idx_audit_log_entity` | `CREATE INDEX idx_audit_log_entity ON public.audit_log USING btree (entity, entity_id)` |
| `audit_log` | `idx_audit_log_user` | `CREATE INDEX idx_audit_log_user ON public.audit_log USING btree (user_id)` |
| `brands` | `brands_name_key` | `CREATE UNIQUE INDEX brands_name_key ON public.brands USING btree (name)` |
| `brands` | `brands_pkey` | `CREATE UNIQUE INDEX brands_pkey ON public.brands USING btree (brand_id)` |
| `brands` | `uq_brands_name_category` | `CREATE UNIQUE INDEX uq_brands_name_category ON public.brands USING btree (name, category_id)` |
| `cart_items` | `cart_items_cart_id_product_id_key` | `CREATE UNIQUE INDEX cart_items_cart_id_product_id_key ON public.cart_items USING btree (cart_id, product_id)` |
| `cart_items` | `cart_items_pkey` | `CREATE UNIQUE INDEX cart_items_pkey ON public.cart_items USING btree (cart_item_id)` |
| `carts` | `carts_pkey` | `CREATE UNIQUE INDEX carts_pkey ON public.carts USING btree (cart_id)` |
| `categories` | `categories_name_key` | `CREATE UNIQUE INDEX categories_name_key ON public.categories USING btree (name)` |
| `categories` | `categories_pkey` | `CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (category_id)` |
| `chapa_transactions` | `chapa_transactions_pkey` | `CREATE UNIQUE INDEX chapa_transactions_pkey ON public.chapa_transactions USING btree (chapa_id)` |
| `chapa_transactions` | `chapa_transactions_tx_ref_key` | `CREATE UNIQUE INDEX chapa_transactions_tx_ref_key ON public.chapa_transactions USING btree (tx_ref)` |
| `chapa_transactions` | `idx_chapa_tx_ref` | `CREATE INDEX idx_chapa_tx_ref ON public.chapa_transactions USING btree (tx_ref)` |
| `damage_reports` | `damage_reports_pkey` | `CREATE UNIQUE INDEX damage_reports_pkey ON public.damage_reports USING btree (damage_id)` |
| `deliveries` | `deliveries_pkey` | `CREATE UNIQUE INDEX deliveries_pkey ON public.deliveries USING btree (delivery_id)` |
| `delivery_rates` | `delivery_rates_category_id_zone_key` | `CREATE UNIQUE INDEX delivery_rates_category_id_zone_key ON public.delivery_rates USING btree (category_id, zone)` |
| `delivery_rates` | `delivery_rates_pkey` | `CREATE UNIQUE INDEX delivery_rates_pkey ON public.delivery_rates USING btree (rate_id)` |
| `expenses` | `expenses_pkey` | `CREATE UNIQUE INDEX expenses_pkey ON public.expenses USING btree (expense_id)` |
| `expenses` | `idx_expenses_status_date` | `CREATE INDEX idx_expenses_status_date ON public.expenses USING btree (status, expense_date DESC)` |
| `expiry_notifications` | `expiry_notifications_pkey` | `CREATE UNIQUE INDEX expiry_notifications_pkey ON public.expiry_notifications USING btree (notification_id)` |
| `expiry_notifications` | `idx_expiry_notifications_batch_threshold` | `CREATE UNIQUE INDEX idx_expiry_notifications_batch_threshold ON public.expiry_notifications USING btree (batch_id, threshold_days)` |
| `monthly_snapshots` | `monthly_snapshots_month_key` | `CREATE UNIQUE INDEX monthly_snapshots_month_key ON public.monthly_snapshots USING btree (month)` |
| `monthly_snapshots` | `monthly_snapshots_pkey` | `CREATE UNIQUE INDEX monthly_snapshots_pkey ON public.monthly_snapshots USING btree (snapshot_id)` |
| `owner_withdrawals` | `owner_withdrawals_pkey` | `CREATE UNIQUE INDEX owner_withdrawals_pkey ON public.owner_withdrawals USING btree (withdrawal_id)` |
| `payments` | `idx_payments_retailer` | `CREATE INDEX idx_payments_retailer ON public.payments USING btree (retailer_id)` |
| `payments` | `idx_payments_sale` | `CREATE INDEX idx_payments_sale ON public.payments USING btree (sale_id)` |
| `payments` | `payments_pkey` | `CREATE UNIQUE INDEX payments_pkey ON public.payments USING btree (payment_id)` |
| `product_price_history` | `idx_price_history_product` | `CREATE INDEX idx_price_history_product ON public.product_price_history USING btree (product_id)` |
| `product_price_history` | `product_price_history_pkey` | `CREATE UNIQUE INDEX product_price_history_pkey ON public.product_price_history USING btree (history_id)` |
| `products` | `idx_products_brand` | `CREATE INDEX idx_products_brand ON public.products USING btree (brand_id)` |
| `products` | `idx_products_category` | `CREATE INDEX idx_products_category ON public.products USING btree (category_id)` |
| `products` | `products_brand_id_name_size_container_key` | `CREATE UNIQUE INDEX products_brand_id_name_size_container_key ON public.products USING btree (brand_id, name, size, container)` |
| `products` | `products_pkey` | `CREATE UNIQUE INDEX products_pkey ON public.products USING btree (product_id)` |
| `products` | `uq_products_category_brand_name` | `CREATE UNIQUE INDEX uq_products_category_brand_name ON public.products USING btree (category, COALESCE(brand, ''::character varying), name)` |
| `purchase_items` | `idx_purchase_items_product` | `CREATE INDEX idx_purchase_items_product ON public.purchase_items USING btree (product_id)` |
| `purchase_items` | `idx_purchase_items_purchase` | `CREATE INDEX idx_purchase_items_purchase ON public.purchase_items USING btree (purchase_id)` |
| `purchase_items` | `purchase_items_pkey` | `CREATE UNIQUE INDEX purchase_items_pkey ON public.purchase_items USING btree (item_id)` |
| `purchase_payments` | `idx_purchase_payments_purchase` | `CREATE INDEX idx_purchase_payments_purchase ON public.purchase_payments USING btree (purchase_id)` |
| `purchase_payments` | `purchase_payments_pkey` | `CREATE UNIQUE INDEX purchase_payments_pkey ON public.purchase_payments USING btree (payment_id)` |
| `purchases` | `idx_purchases_supplier` | `CREATE INDEX idx_purchases_supplier ON public.purchases USING btree (supplier_id)` |
| `purchases` | `purchases_pkey` | `CREATE UNIQUE INDEX purchases_pkey ON public.purchases USING btree (purchase_id)` |
| `quick_purchases` | `quick_purchases_pkey` | `CREATE UNIQUE INDEX quick_purchases_pkey ON public.quick_purchases USING btree (quick_purchase_id)` |
| `quick_sales` | `quick_sales_pkey` | `CREATE UNIQUE INDEX quick_sales_pkey ON public.quick_sales USING btree (quick_sale_id)` |
| `retailers` | `idx_retailers_is_active` | `CREATE INDEX idx_retailers_is_active ON public.retailers USING btree (is_active)` |
| `retailers` | `idx_retailers_phone_search` | `CREATE INDEX idx_retailers_phone_search ON public.retailers USING btree (phone)` |
| `retailers` | `retailers_phone_key` | `CREATE UNIQUE INDEX retailers_phone_key ON public.retailers USING btree (phone)` |
| `retailers` | `retailers_pkey` | `CREATE UNIQUE INDEX retailers_pkey ON public.retailers USING btree (retailer_id)` |
| `retailers` | `retailers_user_id_key` | `CREATE UNIQUE INDEX retailers_user_id_key ON public.retailers USING btree (user_id)` |
| `reviews` | `reviews_pkey` | `CREATE UNIQUE INDEX reviews_pkey ON public.reviews USING btree (review_id)` |
| `reviews` | `reviews_sale_id_product_id_retailer_id_key` | `CREATE UNIQUE INDEX reviews_sale_id_product_id_retailer_id_key ON public.reviews USING btree (sale_id, product_id, retailer_id)` |
| `sale_allocations` | `idx_sale_allocations_batch` | `CREATE INDEX idx_sale_allocations_batch ON public.sale_allocations USING btree (batch_id)` |
| `sale_allocations` | `idx_sale_allocations_sale_item` | `CREATE INDEX idx_sale_allocations_sale_item ON public.sale_allocations USING btree (sale_item_id)` |
| `sale_allocations` | `sale_allocations_pkey` | `CREATE UNIQUE INDEX sale_allocations_pkey ON public.sale_allocations USING btree (allocation_id)` |
| `sale_items` | `idx_sale_items_product` | `CREATE INDEX idx_sale_items_product ON public.sale_items USING btree (product_id)` |
| `sale_items` | `idx_sale_items_sale` | `CREATE INDEX idx_sale_items_sale ON public.sale_items USING btree (sale_id)` |
| `sale_items` | `sale_items_pkey` | `CREATE UNIQUE INDEX sale_items_pkey ON public.sale_items USING btree (item_id)` |
| `sale_payments` | `idx_sale_payments_sale` | `CREATE INDEX idx_sale_payments_sale ON public.sale_payments USING btree (sale_id)` |
| `sale_payments` | `sale_payments_pkey` | `CREATE UNIQUE INDEX sale_payments_pkey ON public.sale_payments USING btree (payment_id)` |
| `sales` | `idx_sales_retailer` | `CREATE INDEX idx_sales_retailer ON public.sales USING btree (retailer_id)` |
| `sales` | `idx_sales_status` | `CREATE INDEX idx_sales_status ON public.sales USING btree (status)` |
| `sales` | `sales_pkey` | `CREATE UNIQUE INDEX sales_pkey ON public.sales USING btree (sale_id)` |
| `stock_batches` | `idx_stock_batches_expiry` | `CREATE INDEX idx_stock_batches_expiry ON public.stock_batches USING btree (expiry_date)` |
| `stock_batches` | `idx_stock_batches_product` | `CREATE INDEX idx_stock_batches_product ON public.stock_batches USING btree (product_id)` |
| `stock_batches` | `stock_batches_pkey` | `CREATE UNIQUE INDEX stock_batches_pkey ON public.stock_batches USING btree (batch_id)` |
| `stock_movements` | `idx_stock_movements_batch` | `CREATE INDEX idx_stock_movements_batch ON public.stock_movements USING btree (batch_id)` |
| `stock_movements` | `idx_stock_movements_product` | `CREATE INDEX idx_stock_movements_product ON public.stock_movements USING btree (product_id)` |
| `stock_movements` | `stock_movements_pkey` | `CREATE UNIQUE INDEX stock_movements_pkey ON public.stock_movements USING btree (movement_id)` |
| `stock_reservations` | `idx_stock_reservations_expires` | `CREATE INDEX idx_stock_reservations_expires ON public.stock_reservations USING btree (expires_at) WHERE (status = 'active'::text)` |
| `stock_reservations` | `stock_reservations_pkey` | `CREATE UNIQUE INDEX stock_reservations_pkey ON public.stock_reservations USING btree (reservation_id)` |
| `supplier_categories` | `supplier_categories_pkey` | `CREATE UNIQUE INDEX supplier_categories_pkey ON public.supplier_categories USING btree (supplier_id, category_id)` |
| `supplier_payments` | `idx_supplier_payments_supplier` | `CREATE INDEX idx_supplier_payments_supplier ON public.supplier_payments USING btree (supplier_id)` |
| `supplier_payments` | `supplier_payments_pkey` | `CREATE UNIQUE INDEX supplier_payments_pkey ON public.supplier_payments USING btree (payment_id)` |
| `suppliers` | `suppliers_name_key` | `CREATE UNIQUE INDEX suppliers_name_key ON public.suppliers USING btree (name)` |
| `suppliers` | `suppliers_phone_unique` | `CREATE UNIQUE INDEX suppliers_phone_unique ON public.suppliers USING btree (phone)` |
| `suppliers` | `suppliers_pkey` | `CREATE UNIQUE INDEX suppliers_pkey ON public.suppliers USING btree (supplier_id)` |
| `users` | `idx_users_email` | `CREATE INDEX idx_users_email ON public.users USING btree (email)` |
| `users` | `idx_users_role` | `CREATE INDEX idx_users_role ON public.users USING btree (role)` |
| `users` | `users_email_key` | `CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email)` |
| `users` | `users_pkey` | `CREATE UNIQUE INDEX users_pkey ON public.users USING btree (user_id)` |
| `users` | `users_username_key` | `CREATE UNIQUE INDEX users_username_key ON public.users USING btree (username)` |

#### Migration Registry (`_migrations`: 19 rows)
| ID | Migration Name | Applied At |
|---:|---|---|
| 1 | `001_users_and_audit.sql` | 2026-11-16T20:31:25.463Z |
| 2 | `002_core_schema.sql` | 2026-11-16T20:31:25.548Z |
| 3 | `003_views.sql` | 2026-11-16T20:31:25.964Z |
| 4 | `004_functions.sql` | 2026-11-16T20:31:26.045Z |
| 5 | `005_quick_fix.sql` | 2026-11-21T19:43:25.096Z |
| 6 | `005_quick_transactions.sql` | 2026-11-21T19:43:25.347Z |
| 7 | `006_delivery_cost.sql` | 2026-11-21T19:44:48.457Z |
| 8 | `007_size_optional.sql` | 2026-11-21T19:44:48.483Z |
| 9 | `008_products.sql` | 2026-11-21T19:44:48.588Z |
| 10 | `009_partial_payments.sql` | 2026-11-21T19:44:48.735Z |
| 11 | `010_normalize_catalogue.sql` | 2026-11-23T16:04:00.789Z |
| 12 | `011_supplier_phone_unique.sql` | 2026-11-23T16:04:00.789Z |
| 13 | `012_db_functions.sql` | 2026-11-23T16:04:00.789Z |
| 14 | `009_normalize_catalogue.sql` | 2026-11-23T16:04:43.881Z |
| 15 | `014_fix_fefo_expired_stock.sql` | 2026-11-23T16:14:50.451Z |
| 16 | `015_fix_inactive_product_protection.sql` | 2026-11-23T16:16:01.734Z |
| 17 | `025_category_unit_architecture.sql` | 2026-11-28T10:42:50.444Z |
| 18 | `026_retailer_activation_status.sql` | 2026-11-28T10:42:50.444Z |
| 19 | `027_expiry_notifications.sql` | 2026-11-28T11:29:19.342Z |

#### Table Privileges (`information_schema.role_table_grants` on `public`)
| Role | Table Count | Privileges |
|---|---:|---|
| `beverage_user` | 5 | DELETE, INSERT, SELECT, UPDATE |
| `wube_assistant` | 57 | SELECT |
| `wube_user` | 57 | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### Database: `wube_db_test` (connected read-only as `wube_user`)

#### Tables & Row Counts (36 tables)
| Table | Row Count |
|---|---:|
| `_migrations` | 23 |
| `alerts` | 0 |
| `app_settings` | 0 |
| `audit_log` | 1216 |
| `brands` | 55 |
| `cart_items` | 8 |
| `carts` | 12 |
| `categories` | 19 |
| `chapa_transactions` | 45 |
| `damage_reports` | 1 |
| `deliveries` | 50 |
| `delivery_rates` | 30 |
| `expenses` | 7 |
| `monthly_snapshots` | 3 |
| `owner_withdrawals` | 2 |
| `payments` | 81 |
| `product_price_history` | 32 |
| `products` | 254 |
| `purchase_items` | 434 |
| `purchase_payments` | 108 |
| `purchases` | 276 |
| `quick_purchases` | 5 |
| `quick_sales` | 20 |
| `retailers` | 157 |
| `reviews` | 1 |
| `sale_allocations` | 145 |
| `sale_items` | 224 |
| `sale_payments` | 81 |
| `sales` | 195 |
| `stock_batches` | 432 |
| `stock_movements` | 817 |
| `stock_reservations` | 144 |
| `supplier_categories` | 0 |
| `supplier_payments` | 108 |
| `suppliers` | 149 |
| `users` | 454 |

#### Columns & Constraints per Table
<details><summary><code>_migrations</code> (23 rows, 3 columns, 4 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `id` | `integer` | NO | `nextval('_migrations_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `applied_at` | `timestamp with time zone` | YES | `now()` |

Constraints:
- **n** `_migrations_id_not_null`: `NOT NULL id`
- **n** `_migrations_name_not_null`: `NOT NULL name`
- **PK** `_migrations_pkey`: `PRIMARY KEY (id)`
- **UNIQUE** `_migrations_name_key`: `UNIQUE (name)`

</details>

<details><summary><code>alerts</code> (0 rows, 7 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `alert_id` | `integer` | NO | `nextval('alerts_alert_id_seq'::regclass)` |
| `alert_type` | `text` | NO | `NULL` |
| `entity` | `text` | NO | `NULL` |
| `entity_id` | `integer` | YES | `NULL` |
| `message` | `text` | NO | `NULL` |
| `is_read` | `boolean` | NO | `false` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `alerts_alert_type_check`: `CHECK (alert_type = ANY (ARRAY['low_stock'::text, 'expiring'::text, 'expired'::text, 'payment_due'::text]))`
- **n** `alerts_alert_id_not_null`: `NOT NULL alert_id`
- **n** `alerts_alert_type_not_null`: `NOT NULL alert_type`
- **n** `alerts_created_at_not_null`: `NOT NULL created_at`
- **n** `alerts_entity_not_null`: `NOT NULL entity`
- **n** `alerts_is_read_not_null`: `NOT NULL is_read`
- **n** `alerts_message_not_null`: `NOT NULL message`
- **PK** `alerts_pkey`: `PRIMARY KEY (alert_id)`

</details>

<details><summary><code>app_settings</code> (0 rows, 3 columns, 4 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `key` | `text` | NO | `NULL` |
| `value` | `jsonb` | NO | `NULL` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **n** `app_settings_key_not_null`: `NOT NULL key`
- **n** `app_settings_updated_at_not_null`: `NOT NULL updated_at`
- **n** `app_settings_value_not_null`: `NOT NULL value`
- **PK** `app_settings_pkey`: `PRIMARY KEY (key)`

</details>

<details><summary><code>audit_log</code> (1216 rows, 8 columns, 6 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `id` | `bigint` | NO | `nextval('audit_log_id_seq'::regclass)` |
| `user_id` | `integer` | YES | `NULL` |
| `action` | `text` | NO | `NULL` |
| `entity` | `text` | NO | `NULL` |
| `entity_id` | `integer` | YES | `NULL` |
| `details` | `jsonb` | YES | `NULL` |
| `ip_address` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `audit_log_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(user_id)`
- **n** `audit_log_action_not_null`: `NOT NULL action`
- **n** `audit_log_created_at_not_null`: `NOT NULL created_at`
- **n** `audit_log_entity_not_null`: `NOT NULL entity`
- **n** `audit_log_id_not_null`: `NOT NULL id`
- **PK** `audit_log_pkey`: `PRIMARY KEY (id)`

</details>

<details><summary><code>brands</code> (55 rows, 5 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `brand_id` | `integer` | NO | `nextval('brands_brand_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `category_id` | `integer` | YES | `NULL` |
| `is_active` | `boolean` | NO | `true` |

Constraints:
- **FK** `brands_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **n** `brands_brand_id_not_null`: `NOT NULL brand_id`
- **n** `brands_created_at_not_null`: `NOT NULL created_at`
- **n** `brands_is_active_not_null`: `NOT NULL is_active`
- **n** `brands_name_not_null`: `NOT NULL name`
- **PK** `brands_pkey`: `PRIMARY KEY (brand_id)`
- **UNIQUE** `brands_name_key`: `UNIQUE (name)`
- **UNIQUE** `uq_brands_name_category`: `UNIQUE (name, category_id)`

</details>

<details><summary><code>cart_items</code> (8 rows, 5 columns, 11 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `cart_item_id` | `integer` | NO | `nextval('cart_items_cart_item_id_seq'::regclass)` |
| `cart_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `cart_items_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `chk_cart_items_unit`: `CHECK (unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **FK** `cart_items_cart_id_fkey`: `FOREIGN KEY (cart_id) REFERENCES carts(cart_id) ON DELETE CASCADE`
- **FK** `cart_items_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `cart_items_cart_id_not_null`: `NOT NULL cart_id`
- **n** `cart_items_cart_item_id_not_null`: `NOT NULL cart_item_id`
- **n** `cart_items_product_id_not_null`: `NOT NULL product_id`
- **n** `cart_items_quantity_not_null`: `NOT NULL quantity`
- **n** `cart_items_unit_not_null`: `NOT NULL unit`
- **PK** `cart_items_pkey`: `PRIMARY KEY (cart_item_id)`
- **UNIQUE** `cart_items_cart_id_product_id_key`: `UNIQUE (cart_id, product_id)`

</details>

<details><summary><code>carts</code> (12 rows, 4 columns, 6 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `cart_id` | `integer` | NO | `nextval('carts_cart_id_seq'::regclass)` |
| `retailer_id` | `integer` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `carts_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **n** `carts_cart_id_not_null`: `NOT NULL cart_id`
- **n** `carts_created_at_not_null`: `NOT NULL created_at`
- **n** `carts_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `carts_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `carts_pkey`: `PRIMARY KEY (cart_id)`

</details>

<details><summary><code>categories</code> (19 rows, 9 columns, 11 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `category_id` | `integer` | NO | `nextval('categories_category_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `description` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `category_unit` | `character varying(20)` | NO | `'Crate'::character varying` |
| `is_active` | `boolean` | NO | `true` |
| `requires_size` | `boolean` | NO | `false` |
| `allowed_sizes` | `ARRAY` | NO | `ARRAY[]::text[]` |
| `default_container` | `character varying(20)` | NO | `'pet'::character varying` |

Constraints:
- **CHECK** `chk_categories_unit`: `CHECK (category_unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **n** `categories_allowed_sizes_not_null`: `NOT NULL allowed_sizes`
- **n** `categories_category_id_not_null`: `NOT NULL category_id`
- **n** `categories_category_unit_not_null`: `NOT NULL category_unit`
- **n** `categories_created_at_not_null`: `NOT NULL created_at`
- **n** `categories_default_container_not_null`: `NOT NULL default_container`
- **n** `categories_is_active_not_null`: `NOT NULL is_active`
- **n** `categories_name_not_null`: `NOT NULL name`
- **n** `categories_requires_size_not_null`: `NOT NULL requires_size`
- **PK** `categories_pkey`: `PRIMARY KEY (category_id)`
- **UNIQUE** `categories_name_key`: `UNIQUE (name)`

</details>

<details><summary><code>chapa_transactions</code> (45 rows, 16 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `chapa_id` | `integer` | NO | `nextval('chapa_transactions_chapa_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `tx_ref` | `text` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `currency` | `text` | NO | `'ETB'::text` |
| `status` | `text` | NO | `'pending'::text` |
| `checkout_url` | `text` | YES | `NULL` |
| `verified_at` | `timestamp with time zone` | YES | `NULL` |
| `raw_response` | `jsonb` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `chapa_reference` | `text` | YES | `NULL` |
| `idempotency_key` | `character varying(100)` | YES | `NULL` |
| `fulfillment_attempted_at` | `timestamp with time zone` | YES | `NULL` |
| `fulfillment_completed_at` | `timestamp with time zone` | YES | `NULL` |
| `verification_count` | `integer` | NO | `0` |
| `last_error` | `text` | YES | `NULL` |

Constraints:
- **CHECK** `chapa_transactions_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'success'::text, 'failed'::text, 'cancelled'::text, 'incomplete'::text, 'blocked'::text, 'expired'::text]))`
- **FK** `chapa_transactions_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `chapa_transactions_amount_not_null`: `NOT NULL amount`
- **n** `chapa_transactions_chapa_id_not_null`: `NOT NULL chapa_id`
- **n** `chapa_transactions_created_at_not_null`: `NOT NULL created_at`
- **n** `chapa_transactions_currency_not_null`: `NOT NULL currency`
- **n** `chapa_transactions_sale_id_not_null`: `NOT NULL sale_id`
- **n** `chapa_transactions_status_not_null`: `NOT NULL status`
- **n** `chapa_transactions_tx_ref_not_null`: `NOT NULL tx_ref`
- **n** `chapa_transactions_verification_count_not_null`: `NOT NULL verification_count`
- **PK** `chapa_transactions_pkey`: `PRIMARY KEY (chapa_id)`
- **UNIQUE** `chapa_transactions_tx_ref_key`: `UNIQUE (tx_ref)`

</details>

<details><summary><code>damage_reports</code> (1 rows, 16 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `damage_id` | `integer` | NO | `nextval('damage_reports_damage_id_seq'::regclass)` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `reason` | `text` | YES | `'Unspecified'::text` |
| `status` | `text` | NO | `'pending'::text` |
| `reported_by` | `integer` | NO | `NULL` |
| `approved_by` | `integer` | YES | `NULL` |
| `approved_at` | `timestamp with time zone` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `damage_unit` | `character varying(20)` | YES | `'package'::character varying` |
| `package_equivalent` | `numeric` | YES | `NULL` |
| `damage_value` | `numeric` | YES | `0` |
| `description` | `text` | YES | `NULL` |
| `rejection_reason` | `text` | YES | `NULL` |
| `evidence_url` | `text` | YES | `NULL` |

Constraints:
- **CHECK** `damage_reports_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `damage_reports_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]))`
- **FK** `damage_reports_approved_by_fkey`: `FOREIGN KEY (approved_by) REFERENCES users(user_id)`
- **FK** `damage_reports_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id)`
- **FK** `damage_reports_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `damage_reports_reported_by_fkey`: `FOREIGN KEY (reported_by) REFERENCES users(user_id)`
- **n** `damage_reports_batch_id_not_null`: `NOT NULL batch_id`
- **n** `damage_reports_created_at_not_null`: `NOT NULL created_at`
- **n** `damage_reports_damage_id_not_null`: `NOT NULL damage_id`
- **n** `damage_reports_product_id_not_null`: `NOT NULL product_id`
- **n** `damage_reports_quantity_not_null`: `NOT NULL quantity`
- **n** `damage_reports_reported_by_not_null`: `NOT NULL reported_by`
- **n** `damage_reports_status_not_null`: `NOT NULL status`
- **PK** `damage_reports_pkey`: `PRIMARY KEY (damage_id)`

</details>

<details><summary><code>deliveries</code> (50 rows, 11 columns, 11 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `delivery_id` | `integer` | NO | `nextval('deliveries_delivery_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `driver_id` | `integer` | YES | `NULL` |
| `status` | `text` | NO | `'pending'::text` |
| `delivered_at` | `timestamp with time zone` | YES | `NULL` |
| `notes` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `previous_status` | `character varying(30)` | YES | `NULL` |
| `status_changed_by` | `integer` | YES | `NULL` |
| `status_changed_at` | `timestamp with time zone` | YES | `NULL` |

Constraints:
- **CHECK** `deliveries_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'processing'::text, 'ready_for_dispatch'::text, 'assigned'::text, 'in_transit'::text, 'out_for_delivery'::text, 'delivered'::text, 'failed_delivery'::text, 'cancelled'::text]))`
- **FK** `deliveries_driver_id_fkey`: `FOREIGN KEY (driver_id) REFERENCES users(user_id)`
- **FK** `deliveries_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **FK** `deliveries_status_changed_by_fkey`: `FOREIGN KEY (status_changed_by) REFERENCES users(user_id)`
- **n** `deliveries_created_at_not_null`: `NOT NULL created_at`
- **n** `deliveries_delivery_id_not_null`: `NOT NULL delivery_id`
- **n** `deliveries_sale_id_not_null`: `NOT NULL sale_id`
- **n** `deliveries_status_not_null`: `NOT NULL status`
- **n** `deliveries_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `deliveries_pkey`: `PRIMARY KEY (delivery_id)`
- **UNIQUE** `deliveries_sale_id_key`: `UNIQUE (sale_id)`

</details>

<details><summary><code>delivery_rates</code> (30 rows, 10 columns, 16 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `rate_id` | `integer` | NO | `nextval('delivery_rates_rate_id_seq'::regclass)` |
| `category_id` | `integer` | NO | `NULL` |
| `zone` | `text` | NO | `NULL` |
| `fee_per_order` | `numeric` | NO | `NULL` |
| `fee_per_crate` | `numeric` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `fee_per_unit` | `numeric` | NO | `NULL` |
| `is_active` | `boolean` | NO | `true` |
| `origin_qebele` | `text` | NO | `'Qebele 02'::text` |

Constraints:
- **CHECK** `chk_delivery_rates_unit_fee`: `CHECK (fee_per_unit >= 0::numeric)`
- **CHECK** `delivery_rates_fee_per_crate_check`: `CHECK (fee_per_crate >= 0::numeric)`
- **CHECK** `delivery_rates_fee_per_order_check`: `CHECK (fee_per_order >= 0::numeric)`
- **FK** `delivery_rates_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **n** `delivery_rates_category_id_not_null`: `NOT NULL category_id`
- **n** `delivery_rates_created_at_not_null`: `NOT NULL created_at`
- **n** `delivery_rates_fee_per_crate_not_null`: `NOT NULL fee_per_crate`
- **n** `delivery_rates_fee_per_order_not_null`: `NOT NULL fee_per_order`
- **n** `delivery_rates_fee_per_unit_not_null`: `NOT NULL fee_per_unit`
- **n** `delivery_rates_is_active_not_null`: `NOT NULL is_active`
- **n** `delivery_rates_origin_qebele_not_null`: `NOT NULL origin_qebele`
- **n** `delivery_rates_rate_id_not_null`: `NOT NULL rate_id`
- **n** `delivery_rates_updated_at_not_null`: `NOT NULL updated_at`
- **n** `delivery_rates_zone_not_null`: `NOT NULL zone`
- **PK** `delivery_rates_pkey`: `PRIMARY KEY (rate_id)`
- **UNIQUE** `delivery_rates_category_id_zone_key`: `UNIQUE (category_id, zone)`

</details>

<details><summary><code>expenses</code> (7 rows, 14 columns, 15 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `expense_id` | `integer` | NO | `nextval('expenses_expense_id_seq'::regclass)` |
| `description` | `text` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `category` | `text` | NO | `NULL` |
| `recorded_by` | `integer` | NO | `NULL` |
| `expense_date` | `date` | NO | `CURRENT_DATE` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `status` | `text` | NO | `'active'::text` |
| `payment_method` | `text` | NO | `'cash'::text` |
| `reference` | `text` | YES | `NULL` |
| `reason` | `text` | YES | `NULL` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |
| `void_reason` | `text` | YES | `NULL` |

Constraints:
- **CHECK** `expenses_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `expenses_payment_method_check`: `CHECK (payment_method = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text, 'other'::text]))`
- **CHECK** `expenses_status_check`: `CHECK (status = ANY (ARRAY['active'::text, 'voided'::text]))`
- **FK** `expenses_recorded_by_fkey`: `FOREIGN KEY (recorded_by) REFERENCES users(user_id)`
- **FK** `expenses_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id) ON DELETE SET NULL`
- **n** `expenses_amount_not_null`: `NOT NULL amount`
- **n** `expenses_category_not_null`: `NOT NULL category`
- **n** `expenses_created_at_not_null`: `NOT NULL created_at`
- **n** `expenses_description_not_null`: `NOT NULL description`
- **n** `expenses_expense_date_not_null`: `NOT NULL expense_date`
- **n** `expenses_expense_id_not_null`: `NOT NULL expense_id`
- **n** `expenses_payment_method_not_null`: `NOT NULL payment_method`
- **n** `expenses_recorded_by_not_null`: `NOT NULL recorded_by`
- **n** `expenses_status_not_null`: `NOT NULL status`
- **PK** `expenses_pkey`: `PRIMARY KEY (expense_id)`

</details>

<details><summary><code>monthly_snapshots</code> (3 rows, 14 columns, 17 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `snapshot_id` | `integer` | NO | `nextval('monthly_snapshots_snapshot_id_seq'::regclass)` |
| `month` | `date` | NO | `NULL` |
| `revenue` | `numeric` | NO | `NULL` |
| `cost_of_goods` | `numeric` | NO | `NULL` |
| `gross_profit` | `numeric` | NO | `NULL` |
| `expenses` | `numeric` | NO | `NULL` |
| `damage_loss` | `numeric` | NO | `0` |
| `net_profit` | `numeric` | NO | `NULL` |
| `cash_in` | `numeric` | NO | `NULL` |
| `cash_out` | `numeric` | NO | `NULL` |
| `cash_flow` | `numeric` | NO | `NULL` |
| `inventory_value` | `numeric` | NO | `NULL` |
| `closed_by` | `integer` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `monthly_snapshots_closed_by_fkey`: `FOREIGN KEY (closed_by) REFERENCES users(user_id)`
- **n** `monthly_snapshots_cash_flow_not_null`: `NOT NULL cash_flow`
- **n** `monthly_snapshots_cash_in_not_null`: `NOT NULL cash_in`
- **n** `monthly_snapshots_cash_out_not_null`: `NOT NULL cash_out`
- **n** `monthly_snapshots_closed_by_not_null`: `NOT NULL closed_by`
- **n** `monthly_snapshots_cost_of_goods_not_null`: `NOT NULL cost_of_goods`
- **n** `monthly_snapshots_created_at_not_null`: `NOT NULL created_at`
- **n** `monthly_snapshots_damage_loss_not_null`: `NOT NULL damage_loss`
- **n** `monthly_snapshots_expenses_not_null`: `NOT NULL expenses`
- **n** `monthly_snapshots_gross_profit_not_null`: `NOT NULL gross_profit`
- **n** `monthly_snapshots_inventory_value_not_null`: `NOT NULL inventory_value`
- **n** `monthly_snapshots_month_not_null`: `NOT NULL month`
- **n** `monthly_snapshots_net_profit_not_null`: `NOT NULL net_profit`
- **n** `monthly_snapshots_revenue_not_null`: `NOT NULL revenue`
- **n** `monthly_snapshots_snapshot_id_not_null`: `NOT NULL snapshot_id`
- **PK** `monthly_snapshots_pkey`: `PRIMARY KEY (snapshot_id)`
- **UNIQUE** `monthly_snapshots_month_key`: `UNIQUE (month)`

</details>

<details><summary><code>owner_withdrawals</code> (2 rows, 6 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `withdrawal_id` | `integer` | NO | `nextval('owner_withdrawals_withdrawal_id_seq'::regclass)` |
| `amount` | `numeric` | NO | `NULL` |
| `reason` | `text` | YES | `NULL` |
| `withdrawn_by` | `integer` | NO | `NULL` |
| `withdrawal_date` | `date` | NO | `CURRENT_DATE` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `owner_withdrawals_amount_check`: `CHECK (amount > 0::numeric)`
- **FK** `owner_withdrawals_withdrawn_by_fkey`: `FOREIGN KEY (withdrawn_by) REFERENCES users(user_id)`
- **n** `owner_withdrawals_amount_not_null`: `NOT NULL amount`
- **n** `owner_withdrawals_created_at_not_null`: `NOT NULL created_at`
- **n** `owner_withdrawals_withdrawal_date_not_null`: `NOT NULL withdrawal_date`
- **n** `owner_withdrawals_withdrawal_id_not_null`: `NOT NULL withdrawal_id`
- **n** `owner_withdrawals_withdrawn_by_not_null`: `NOT NULL withdrawn_by`
- **PK** `owner_withdrawals_pkey`: `PRIMARY KEY (withdrawal_id)`

</details>

<details><summary><code>payments</code> (81 rows, 11 columns, 15 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('payments_payment_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `retailer_id` | `integer` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `text` | NO | `NULL` |
| `reference` | `text` | YES | `NULL` |
| `received_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `status` | `text` | NO | `'active'::text` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `payments_method_check`: `CHECK (method = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text, 'chapa'::text]))`
- **CHECK** `payments_status_check`: `CHECK (status = ANY (ARRAY['active'::text, 'reversed'::text]))`
- **FK** `payments_received_by_fkey`: `FOREIGN KEY (received_by) REFERENCES users(user_id)`
- **FK** `payments_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `payments_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **FK** `payments_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id)`
- **n** `payments_amount_not_null`: `NOT NULL amount`
- **n** `payments_created_at_not_null`: `NOT NULL created_at`
- **n** `payments_method_not_null`: `NOT NULL method`
- **n** `payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `payments_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `payments_sale_id_not_null`: `NOT NULL sale_id`
- **n** `payments_status_not_null`: `NOT NULL status`
- **PK** `payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>product_price_history</code> (32 rows, 6 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `history_id` | `integer` | NO | `nextval('product_price_history_history_id_seq'::regclass)` |
| `product_id` | `integer` | NO | `NULL` |
| `old_price` | `numeric` | YES | `NULL` |
| `new_price` | `numeric` | NO | `NULL` |
| `changed_by` | `integer` | NO | `NULL` |
| `changed_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **FK** `product_price_history_changed_by_fkey`: `FOREIGN KEY (changed_by) REFERENCES users(user_id)`
- **FK** `product_price_history_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `product_price_history_changed_at_not_null`: `NOT NULL changed_at`
- **n** `product_price_history_changed_by_not_null`: `NOT NULL changed_by`
- **n** `product_price_history_history_id_not_null`: `NOT NULL history_id`
- **n** `product_price_history_new_price_not_null`: `NOT NULL new_price`
- **n** `product_price_history_product_id_not_null`: `NOT NULL product_id`
- **PK** `product_price_history_pkey`: `PRIMARY KEY (history_id)`

</details>

<details><summary><code>products</code> (254 rows, 20 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `product_id` | `integer` | NO | `nextval('products_product_id_seq'::regclass)` |
| `category_id` | `integer` | YES | `NULL` |
| `brand_id` | `integer` | YES | `NULL` |
| `name` | `text` | NO | `NULL` |
| `size` | `text` | YES | `NULL` |
| `container` | `text` | YES | `NULL` |
| `unit_price` | `numeric` | YES | `NULL` |
| `reorder_level` | `integer` | NO | `10` |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `category` | `character varying(50)` | YES | `NULL` |
| `brand` | `character varying(50)` | YES | `NULL` |
| `sizes` | `ARRAY` | YES | `'{}'::character varying[]` |
| `price` | `numeric` | YES | `0` |
| `image_url` | `text` | YES | `NULL` |
| `description` | `text` | YES | `NULL` |
| `active` | `boolean` | NO | `true` |
| `created_by` | `integer` | YES | `NULL` |
| `pieces_per_unit` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `products_container_check`: `CHECK (container = ANY (ARRAY['glass'::text, 'pet'::text]))`
- **CHECK** `products_pieces_per_unit_check`: `CHECK (pieces_per_unit > 0)`
- **FK** `products_brand_id_fkey`: `FOREIGN KEY (brand_id) REFERENCES brands(brand_id)`
- **FK** `products_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **FK** `products_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id)`
- **n** `products_active_not_null`: `NOT NULL active`
- **n** `products_created_at_not_null`: `NOT NULL created_at`
- **n** `products_is_active_not_null`: `NOT NULL is_active`
- **n** `products_name_not_null`: `NOT NULL name`
- **n** `products_product_id_not_null`: `NOT NULL product_id`
- **n** `products_reorder_level_not_null`: `NOT NULL reorder_level`
- **n** `products_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `products_pkey`: `PRIMARY KEY (product_id)`
- **UNIQUE** `products_brand_id_name_size_container_key`: `UNIQUE (brand_id, name, size, container)`

</details>

<details><summary><code>purchase_items</code> (434 rows, 8 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `item_id` | `integer` | NO | `nextval('purchase_items_item_id_seq'::regclass)` |
| `purchase_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit_cost` | `numeric` | NO | `NULL` |
| `expiry_date` | `date` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `purchase_unit` | `character varying(20)` | YES | `'Crate'::character varying` |

Constraints:
- **CHECK** `purchase_items_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `purchase_items_unit_cost_check`: `CHECK (unit_cost >= 0::numeric)`
- **FK** `purchase_items_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `purchase_items_purchase_id_fkey`: `FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id)`
- **n** `purchase_items_created_at_not_null`: `NOT NULL created_at`
- **n** `purchase_items_expiry_date_not_null`: `NOT NULL expiry_date`
- **n** `purchase_items_item_id_not_null`: `NOT NULL item_id`
- **n** `purchase_items_product_id_not_null`: `NOT NULL product_id`
- **n** `purchase_items_purchase_id_not_null`: `NOT NULL purchase_id`
- **n** `purchase_items_quantity_not_null`: `NOT NULL quantity`
- **n** `purchase_items_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `purchase_items_pkey`: `PRIMARY KEY (item_id)`

</details>

<details><summary><code>purchase_payments</code> (108 rows, 7 columns, 10 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('purchase_payments_payment_id_seq'::regclass)` |
| `purchase_id` | `integer` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `character varying(20)` | NO | `'cash'::character varying` |
| `reference` | `character varying(100)` | YES | `NULL` |
| `paid_at` | `timestamp without time zone` | NO | `CURRENT_TIMESTAMP` |
| `recorded_by` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `purchase_payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `purchase_payments_method_check`: `CHECK (method::text = ANY (ARRAY['cash'::character varying::text, 'bank'::character varying::text, 'mobile'::character varying::text, 'other'::character varying::text]))`
- **FK** `purchase_payments_purchase_id_fkey`: `FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id) ON DELETE CASCADE`
- **FK** `purchase_payments_recorded_by_fkey`: `FOREIGN KEY (recorded_by) REFERENCES users(user_id)`
- **n** `purchase_payments_amount_not_null`: `NOT NULL amount`
- **n** `purchase_payments_method_not_null`: `NOT NULL method`
- **n** `purchase_payments_paid_at_not_null`: `NOT NULL paid_at`
- **n** `purchase_payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `purchase_payments_purchase_id_not_null`: `NOT NULL purchase_id`
- **PK** `purchase_payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>purchases</code> (276 rows, 13 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `purchase_id` | `integer` | NO | `nextval('purchases_purchase_id_seq'::regclass)` |
| `supplier_id` | `integer` | NO | `NULL` |
| `purchased_by` | `integer` | NO | `NULL` |
| `total_cost` | `numeric` | NO | `0` |
| `status` | `text` | NO | `'completed'::text` |
| `void_reason` | `text` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `notes` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |
| `supplier_phone` | `character varying(30)` | YES | `NULL` |

Constraints:
- **CHECK** `chk_purchases_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying::text, 'partial'::character varying::text, 'paid'::character varying::text]))`
- **CHECK** `purchases_status_check`: `CHECK (status = ANY (ARRAY['completed'::text, 'voided'::text]))`
- **FK** `purchases_purchased_by_fkey`: `FOREIGN KEY (purchased_by) REFERENCES users(user_id)`
- **FK** `purchases_supplier_id_fkey`: `FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)`
- **FK** `purchases_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id)`
- **n** `purchases_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `purchases_created_at_not_null`: `NOT NULL created_at`
- **n** `purchases_payment_status_not_null`: `NOT NULL payment_status`
- **n** `purchases_purchase_id_not_null`: `NOT NULL purchase_id`
- **n** `purchases_purchased_by_not_null`: `NOT NULL purchased_by`
- **n** `purchases_status_not_null`: `NOT NULL status`
- **n** `purchases_supplier_id_not_null`: `NOT NULL supplier_id`
- **n** `purchases_total_cost_not_null`: `NOT NULL total_cost`
- **PK** `purchases_pkey`: `PRIMARY KEY (purchase_id)`

</details>

<details><summary><code>quick_purchases</code> (5 rows, 15 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `quick_purchase_id` | `integer` | NO | `nextval('quick_purchases_quick_purchase_id_seq'::regclass)` |
| `category` | `character varying(100)` | NO | `NULL` |
| `brand` | `character varying(100)` | YES | `NULL` |
| `product` | `character varying(150)` | NO | `NULL` |
| `size` | `character varying(20)` | YES | `NULL` |
| `quantity_crate` | `integer` | NO | `NULL` |
| `price` | `numeric` | NO | `NULL` |
| `total` | `numeric` | YES | `NULL` |
| `supplier_name` | `character varying(150)` | NO | `NULL` |
| `supplier_invoice_no` | `character varying(80)` | YES | `NULL` |
| `created_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |
| `supplier_phone` | `character varying(30)` | YES | `NULL` |

Constraints:
- **CHECK** `chk_quick_purchases_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying::text, 'partial'::character varying::text, 'paid'::character varying::text]))`
- **CHECK** `quick_purchases_price_check`: `CHECK (price > 0::numeric)`
- **CHECK** `quick_purchases_quantity_crate_check`: `CHECK (quantity_crate > 0)`
- **FK** `quick_purchases_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL`
- **n** `quick_purchases_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `quick_purchases_category_not_null`: `NOT NULL category`
- **n** `quick_purchases_created_at_not_null`: `NOT NULL created_at`
- **n** `quick_purchases_payment_status_not_null`: `NOT NULL payment_status`
- **n** `quick_purchases_price_not_null`: `NOT NULL price`
- **n** `quick_purchases_product_not_null`: `NOT NULL product`
- **n** `quick_purchases_quantity_crate_not_null`: `NOT NULL quantity_crate`
- **n** `quick_purchases_quick_purchase_id_not_null`: `NOT NULL quick_purchase_id`
- **n** `quick_purchases_supplier_name_not_null`: `NOT NULL supplier_name`
- **PK** `quick_purchases_pkey`: `PRIMARY KEY (quick_purchase_id)`

</details>

<details><summary><code>quick_sales</code> (20 rows, 23 columns, 24 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `quick_sale_id` | `integer` | NO | `nextval('quick_sales_quick_sale_id_seq'::regclass)` |
| `category` | `character varying(100)` | NO | `NULL` |
| `brand` | `character varying(100)` | YES | `NULL` |
| `product` | `character varying(150)` | NO | `NULL` |
| `size` | `character varying(20)` | YES | `NULL` |
| `quantity_crate` | `integer` | NO | `NULL` |
| `price` | `numeric` | NO | `NULL` |
| `total` | `numeric` | YES | `NULL` |
| `delivery_cost` | `numeric` | NO | `0` |
| `shop_paid_delivery` | `boolean` | NO | `false` |
| `grand_total` | `numeric` | YES | `NULL` |
| `customer_name` | `character varying(150)` | NO | `NULL` |
| `customer_phone` | `character varying(30)` | NO | `NULL` |
| `retailer_id` | `integer` | YES | `NULL` |
| `created_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |
| `unit_cost` | `numeric` | NO | `0` |
| `payment_method` | `character varying(20)` | NO | `'cash'::character varying` |
| `payment_reference` | `character varying(120)` | YES | `NULL` |
| `status` | `character varying(20)` | NO | `'active'::character varying` |
| `product_id` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `chk_quick_sales_payment_method`: `CHECK (payment_method::text = ANY (ARRAY['cash'::character varying, 'bank'::character varying, 'mobile'::character varying, 'chapa'::character varying, 'other'::character varying]::text[]))`
- **CHECK** `chk_quick_sales_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying::text, 'partial'::character varying::text, 'paid'::character varying::text]))`
- **CHECK** `chk_quick_sales_status`: `CHECK (status::text = ANY (ARRAY['active'::character varying, 'voided'::character varying]::text[]))`
- **CHECK** `quick_sales_price_check`: `CHECK (price > 0::numeric)`
- **CHECK** `quick_sales_quantity_crate_check`: `CHECK (quantity_crate > 0)`
- **FK** `quick_sales_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE SET NULL`
- **FK** `quick_sales_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `quick_sales_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id) ON DELETE SET NULL`
- **n** `quick_sales_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `quick_sales_category_not_null`: `NOT NULL category`
- **n** `quick_sales_created_at_not_null`: `NOT NULL created_at`
- **n** `quick_sales_customer_name_not_null`: `NOT NULL customer_name`
- **n** `quick_sales_customer_phone_not_null`: `NOT NULL customer_phone`
- **n** `quick_sales_delivery_cost_not_null`: `NOT NULL delivery_cost`
- **n** `quick_sales_payment_method_not_null`: `NOT NULL payment_method`
- **n** `quick_sales_payment_status_not_null`: `NOT NULL payment_status`
- **n** `quick_sales_price_not_null`: `NOT NULL price`
- **n** `quick_sales_product_not_null`: `NOT NULL product`
- **n** `quick_sales_quantity_crate_not_null`: `NOT NULL quantity_crate`
- **n** `quick_sales_quick_sale_id_not_null`: `NOT NULL quick_sale_id`
- **n** `quick_sales_shop_paid_delivery_not_null`: `NOT NULL shop_paid_delivery`
- **n** `quick_sales_status_not_null`: `NOT NULL status`
- **n** `quick_sales_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `quick_sales_pkey`: `PRIMARY KEY (quick_sale_id)`

</details>

<details><summary><code>retailers</code> (157 rows, 13 columns, 14 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `retailer_id` | `integer` | NO | `nextval('retailers_retailer_id_seq'::regclass)` |
| `user_id` | `integer` | YES | `NULL` |
| `business_name` | `text` | NO | `NULL` |
| `phone` | `text` | NO | `NULL` |
| `address` | `text` | YES | `NULL` |
| `zone` | `text` | YES | `NULL` |
| `is_approved` | `boolean` | NO | `false` |
| `credit_limit` | `numeric` | NO | `0` |
| `approved_by` | `integer` | YES | `NULL` |
| `approved_at` | `timestamp with time zone` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `is_active` | `boolean` | NO | `true` |

Constraints:
- **CHECK** `retailers_credit_limit_check`: `CHECK (credit_limit >= 0::numeric)`
- **FK** `retailers_approved_by_fkey`: `FOREIGN KEY (approved_by) REFERENCES users(user_id)`
- **FK** `retailers_user_id_fkey`: `FOREIGN KEY (user_id) REFERENCES users(user_id)`
- **n** `retailers_business_name_not_null`: `NOT NULL business_name`
- **n** `retailers_created_at_not_null`: `NOT NULL created_at`
- **n** `retailers_credit_limit_not_null`: `NOT NULL credit_limit`
- **n** `retailers_is_active_not_null`: `NOT NULL is_active`
- **n** `retailers_is_approved_not_null`: `NOT NULL is_approved`
- **n** `retailers_phone_not_null`: `NOT NULL phone`
- **n** `retailers_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `retailers_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `retailers_pkey`: `PRIMARY KEY (retailer_id)`
- **UNIQUE** `retailers_phone_key`: `UNIQUE (phone)`
- **UNIQUE** `retailers_user_id_key`: `UNIQUE (user_id)`

</details>

<details><summary><code>reviews</code> (1 rows, 7 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `review_id` | `integer` | NO | `nextval('reviews_review_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `retailer_id` | `integer` | NO | `NULL` |
| `rating` | `integer` | NO | `NULL` |
| `comment` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `reviews_rating_check`: `CHECK (rating >= 1 AND rating <= 5)`
- **FK** `reviews_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `reviews_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `reviews_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `reviews_created_at_not_null`: `NOT NULL created_at`
- **n** `reviews_product_id_not_null`: `NOT NULL product_id`
- **n** `reviews_rating_not_null`: `NOT NULL rating`
- **n** `reviews_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `reviews_review_id_not_null`: `NOT NULL review_id`
- **n** `reviews_sale_id_not_null`: `NOT NULL sale_id`
- **PK** `reviews_pkey`: `PRIMARY KEY (review_id)`
- **UNIQUE** `reviews_sale_id_product_id_retailer_id_key`: `UNIQUE (sale_id, product_id, retailer_id)`

</details>

<details><summary><code>sale_allocations</code> (145 rows, 7 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `allocation_id` | `bigint` | NO | `nextval('sale_allocations_allocation_id_seq'::regclass)` |
| `sale_item_id` | `integer` | NO | `NULL` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit_cost` | `numeric` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `sale_allocations_quantity_check`: `CHECK (quantity > 0)`
- **FK** `sale_allocations_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id)`
- **FK** `sale_allocations_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `sale_allocations_sale_item_id_fkey`: `FOREIGN KEY (sale_item_id) REFERENCES sale_items(item_id)`
- **n** `sale_allocations_allocation_id_not_null`: `NOT NULL allocation_id`
- **n** `sale_allocations_batch_id_not_null`: `NOT NULL batch_id`
- **n** `sale_allocations_created_at_not_null`: `NOT NULL created_at`
- **n** `sale_allocations_product_id_not_null`: `NOT NULL product_id`
- **n** `sale_allocations_quantity_not_null`: `NOT NULL quantity`
- **n** `sale_allocations_sale_item_id_not_null`: `NOT NULL sale_item_id`
- **n** `sale_allocations_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `sale_allocations_pkey`: `PRIMARY KEY (allocation_id)`

</details>

<details><summary><code>sale_items</code> (224 rows, 8 columns, 13 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `item_id` | `integer` | NO | `nextval('sale_items_item_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `unit_price` | `numeric` | NO | `NULL` |
| `line_total` | `numeric` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `sale_unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_sale_items_unit`: `CHECK (sale_unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `sale_items_quantity_check`: `CHECK (quantity > 0)`
- **FK** `sale_items_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `sale_items_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `sale_items_created_at_not_null`: `NOT NULL created_at`
- **n** `sale_items_item_id_not_null`: `NOT NULL item_id`
- **n** `sale_items_line_total_not_null`: `NOT NULL line_total`
- **n** `sale_items_product_id_not_null`: `NOT NULL product_id`
- **n** `sale_items_quantity_not_null`: `NOT NULL quantity`
- **n** `sale_items_sale_id_not_null`: `NOT NULL sale_id`
- **n** `sale_items_sale_unit_not_null`: `NOT NULL sale_unit`
- **n** `sale_items_unit_price_not_null`: `NOT NULL unit_price`
- **PK** `sale_items_pkey`: `PRIMARY KEY (item_id)`

</details>

<details><summary><code>sale_payments</code> (81 rows, 10 columns, 13 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('sale_payments_payment_id_seq'::regclass)` |
| `sale_id` | `integer` | NO | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `character varying(20)` | NO | `'cash'::character varying` |
| `reference` | `character varying(100)` | YES | `NULL` |
| `paid_at` | `timestamp without time zone` | NO | `CURRENT_TIMESTAMP` |
| `recorded_by` | `integer` | YES | `NULL` |
| `status` | `text` | NO | `'active'::text` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |

Constraints:
- **CHECK** `sale_payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `sale_payments_method_check`: `CHECK (method::text = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text, 'chapa'::text, 'other'::text]))`
- **CHECK** `sale_payments_status_check`: `CHECK (status = ANY (ARRAY['active'::text, 'reversed'::text]))`
- **FK** `sale_payments_recorded_by_fkey`: `FOREIGN KEY (recorded_by) REFERENCES users(user_id)`
- **FK** `sale_payments_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id) ON DELETE CASCADE`
- **FK** `sale_payments_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id)`
- **n** `sale_payments_amount_not_null`: `NOT NULL amount`
- **n** `sale_payments_method_not_null`: `NOT NULL method`
- **n** `sale_payments_paid_at_not_null`: `NOT NULL paid_at`
- **n** `sale_payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `sale_payments_sale_id_not_null`: `NOT NULL sale_id`
- **n** `sale_payments_status_not_null`: `NOT NULL status`
- **PK** `sale_payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>sales</code> (195 rows, 28 columns, 20 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `sale_id` | `integer` | NO | `nextval('sales_sale_id_seq'::regclass)` |
| `retailer_id` | `integer` | NO | `NULL` |
| `sold_by` | `integer` | NO | `NULL` |
| `subtotal` | `numeric` | NO | `0` |
| `delivery_fee` | `numeric` | NO | `0` |
| `total` | `numeric` | NO | `0` |
| `delivery_type` | `text` | NO | `'pickup'::text` |
| `delivery_zone` | `text` | YES | `NULL` |
| `status` | `text` | NO | `'pending'::text` |
| `void_reason` | `text` | YES | `NULL` |
| `voided_by` | `integer` | YES | `NULL` |
| `voided_at` | `timestamp with time zone` | YES | `NULL` |
| `notes` | `text` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `amount_paid` | `numeric` | NO | `0` |
| `payment_status` | `character varying(20)` | NO | `'unpaid'::character varying` |
| `customer_name` | `character varying(150)` | YES | `NULL` |
| `customer_phone` | `character varying(30)` | YES | `NULL` |
| `delivery_address` | `text` | YES | `NULL` |
| `is_online` | `boolean` | NO | `false` |
| `client_order_key` | `character varying(100)` | YES | `NULL` |
| `delivery_subcity` | `character varying(120)` | YES | `NULL` |
| `delivery_kebele` | `character varying(60)` | YES | `NULL` |
| `delivery_house_no` | `character varying(80)` | YES | `NULL` |
| `delivery_landmark` | `character varying(200)` | YES | `NULL` |
| `delivery_lat` | `numeric` | YES | `NULL` |
| `delivery_lng` | `numeric` | YES | `NULL` |
| `delivery_rate_applied` | `numeric` | YES | `NULL` |

Constraints:
- **CHECK** `chk_sales_payment_status`: `CHECK (payment_status::text = ANY (ARRAY['unpaid'::character varying::text, 'partial'::character varying::text, 'paid'::character varying::text]))`
- **CHECK** `sales_delivery_fee_check`: `CHECK (delivery_fee >= 0::numeric)`
- **CHECK** `sales_delivery_type_check`: `CHECK (delivery_type = ANY (ARRAY['pickup'::text, 'owner_delivery'::text]))`
- **CHECK** `sales_status_check`: `CHECK (status = ANY (ARRAY['pending'::text, 'completed'::text, 'voided'::text]))`
- **FK** `sales_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `sales_sold_by_fkey`: `FOREIGN KEY (sold_by) REFERENCES users(user_id)`
- **FK** `sales_voided_by_fkey`: `FOREIGN KEY (voided_by) REFERENCES users(user_id)`
- **n** `sales_amount_paid_not_null`: `NOT NULL amount_paid`
- **n** `sales_created_at_not_null`: `NOT NULL created_at`
- **n** `sales_delivery_fee_not_null`: `NOT NULL delivery_fee`
- **n** `sales_delivery_type_not_null`: `NOT NULL delivery_type`
- **n** `sales_is_online_not_null`: `NOT NULL is_online`
- **n** `sales_payment_status_not_null`: `NOT NULL payment_status`
- **n** `sales_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `sales_sale_id_not_null`: `NOT NULL sale_id`
- **n** `sales_sold_by_not_null`: `NOT NULL sold_by`
- **n** `sales_status_not_null`: `NOT NULL status`
- **n** `sales_subtotal_not_null`: `NOT NULL subtotal`
- **n** `sales_total_not_null`: `NOT NULL total`
- **PK** `sales_pkey`: `PRIMARY KEY (sale_id)`

</details>

<details><summary><code>stock_batches</code> (432 rows, 10 columns, 17 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `batch_id` | `integer` | NO | `nextval('stock_batches_batch_id_seq'::regclass)` |
| `purchase_item_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity_received` | `integer` | NO | `NULL` |
| `quantity_on_hand` | `integer` | NO | `0` |
| `unit_cost` | `numeric` | NO | `NULL` |
| `expiry_date` | `date` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `stock_unit` | `character varying(20)` | NO | `'Crate'::character varying` |
| `loose_units` | `integer` | YES | `0` |

Constraints:
- **CHECK** `chk_on_hand_not_exceed_received`: `CHECK (quantity_on_hand <= quantity_received)`
- **CHECK** `chk_stock_batches_unit`: `CHECK (stock_unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `stock_batches_loose_units_check`: `CHECK (loose_units >= 0)`
- **CHECK** `stock_batches_quantity_on_hand_check`: `CHECK (quantity_on_hand >= 0)`
- **CHECK** `stock_batches_quantity_received_check`: `CHECK (quantity_received > 0)`
- **FK** `stock_batches_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `stock_batches_purchase_item_id_fkey`: `FOREIGN KEY (purchase_item_id) REFERENCES purchase_items(item_id)`
- **n** `stock_batches_batch_id_not_null`: `NOT NULL batch_id`
- **n** `stock_batches_created_at_not_null`: `NOT NULL created_at`
- **n** `stock_batches_expiry_date_not_null`: `NOT NULL expiry_date`
- **n** `stock_batches_product_id_not_null`: `NOT NULL product_id`
- **n** `stock_batches_purchase_item_id_not_null`: `NOT NULL purchase_item_id`
- **n** `stock_batches_quantity_on_hand_not_null`: `NOT NULL quantity_on_hand`
- **n** `stock_batches_quantity_received_not_null`: `NOT NULL quantity_received`
- **n** `stock_batches_stock_unit_not_null`: `NOT NULL stock_unit`
- **n** `stock_batches_unit_cost_not_null`: `NOT NULL unit_cost`
- **PK** `stock_batches_pkey`: `PRIMARY KEY (batch_id)`

</details>

<details><summary><code>stock_movements</code> (817 rows, 10 columns, 13 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `movement_id` | `bigint` | NO | `nextval('stock_movements_movement_id_seq'::regclass)` |
| `batch_id` | `integer` | NO | `NULL` |
| `product_id` | `integer` | NO | `NULL` |
| `movement_type` | `text` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `reference_id` | `integer` | YES | `NULL` |
| `reference_type` | `text` | YES | `NULL` |
| `created_by` | `integer` | YES | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_stock_movements_unit`: `CHECK (unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying, 'Bottle'::character varying]::text[]))`
- **CHECK** `stock_movements_movement_type_check`: `CHECK (movement_type = ANY (ARRAY['purchase'::text, 'sale'::text, 'void_sale'::text, 'void_purchase'::text, 'damage'::text, 'adjustment'::text, 'reservation'::text, 'release_reservation'::text]))`
- **FK** `stock_movements_batch_id_fkey`: `FOREIGN KEY (batch_id) REFERENCES stock_batches(batch_id)`
- **FK** `stock_movements_created_by_fkey`: `FOREIGN KEY (created_by) REFERENCES users(user_id)`
- **FK** `stock_movements_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **n** `stock_movements_batch_id_not_null`: `NOT NULL batch_id`
- **n** `stock_movements_created_at_not_null`: `NOT NULL created_at`
- **n** `stock_movements_movement_id_not_null`: `NOT NULL movement_id`
- **n** `stock_movements_movement_type_not_null`: `NOT NULL movement_type`
- **n** `stock_movements_product_id_not_null`: `NOT NULL product_id`
- **n** `stock_movements_quantity_not_null`: `NOT NULL quantity`
- **n** `stock_movements_unit_not_null`: `NOT NULL unit`
- **PK** `stock_movements_pkey`: `PRIMARY KEY (movement_id)`

</details>

<details><summary><code>stock_reservations</code> (144 rows, 9 columns, 15 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `reservation_id` | `integer` | NO | `nextval('stock_reservations_reservation_id_seq'::regclass)` |
| `product_id` | `integer` | NO | `NULL` |
| `quantity` | `integer` | NO | `NULL` |
| `retailer_id` | `integer` | NO | `NULL` |
| `sale_id` | `integer` | YES | `NULL` |
| `expires_at` | `timestamp with time zone` | NO | `NULL` |
| `status` | `text` | NO | `'active'::text` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `unit` | `character varying(20)` | NO | `'Crate'::character varying` |

Constraints:
- **CHECK** `chk_stock_reservations_unit`: `CHECK (unit::text = ANY (ARRAY['Crate'::character varying, 'Dozen'::character varying]::text[]))`
- **CHECK** `stock_reservations_quantity_check`: `CHECK (quantity > 0)`
- **CHECK** `stock_reservations_status_check`: `CHECK (status = ANY (ARRAY['active'::text, 'used'::text, 'expired'::text, 'cancelled'::text]))`
- **FK** `stock_reservations_product_id_fkey`: `FOREIGN KEY (product_id) REFERENCES products(product_id)`
- **FK** `stock_reservations_retailer_id_fkey`: `FOREIGN KEY (retailer_id) REFERENCES retailers(retailer_id)`
- **FK** `stock_reservations_sale_id_fkey`: `FOREIGN KEY (sale_id) REFERENCES sales(sale_id)`
- **n** `stock_reservations_created_at_not_null`: `NOT NULL created_at`
- **n** `stock_reservations_expires_at_not_null`: `NOT NULL expires_at`
- **n** `stock_reservations_product_id_not_null`: `NOT NULL product_id`
- **n** `stock_reservations_quantity_not_null`: `NOT NULL quantity`
- **n** `stock_reservations_reservation_id_not_null`: `NOT NULL reservation_id`
- **n** `stock_reservations_retailer_id_not_null`: `NOT NULL retailer_id`
- **n** `stock_reservations_status_not_null`: `NOT NULL status`
- **n** `stock_reservations_unit_not_null`: `NOT NULL unit`
- **PK** `stock_reservations_pkey`: `PRIMARY KEY (reservation_id)`

</details>

<details><summary><code>supplier_categories</code> (0 rows, 2 columns, 5 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `supplier_id` | `integer` | NO | `NULL` |
| `category_id` | `integer` | NO | `NULL` |

Constraints:
- **FK** `supplier_categories_category_id_fkey`: `FOREIGN KEY (category_id) REFERENCES categories(category_id)`
- **FK** `supplier_categories_supplier_id_fkey`: `FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)`
- **n** `supplier_categories_category_id_not_null`: `NOT NULL category_id`
- **n** `supplier_categories_supplier_id_not_null`: `NOT NULL supplier_id`
- **PK** `supplier_categories_pkey`: `PRIMARY KEY (supplier_id, category_id)`

</details>

<details><summary><code>supplier_payments</code> (108 rows, 8 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `payment_id` | `integer` | NO | `nextval('supplier_payments_payment_id_seq'::regclass)` |
| `supplier_id` | `integer` | NO | `NULL` |
| `purchase_id` | `integer` | YES | `NULL` |
| `amount` | `numeric` | NO | `NULL` |
| `method` | `text` | NO | `NULL` |
| `reference` | `text` | YES | `NULL` |
| `paid_by` | `integer` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **CHECK** `supplier_payments_amount_check`: `CHECK (amount > 0::numeric)`
- **CHECK** `supplier_payments_method_check`: `CHECK (method = ANY (ARRAY['cash'::text, 'bank'::text, 'mobile'::text]))`
- **FK** `supplier_payments_paid_by_fkey`: `FOREIGN KEY (paid_by) REFERENCES users(user_id)`
- **FK** `supplier_payments_purchase_id_fkey`: `FOREIGN KEY (purchase_id) REFERENCES purchases(purchase_id)`
- **FK** `supplier_payments_supplier_id_fkey`: `FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id)`
- **n** `supplier_payments_amount_not_null`: `NOT NULL amount`
- **n** `supplier_payments_created_at_not_null`: `NOT NULL created_at`
- **n** `supplier_payments_method_not_null`: `NOT NULL method`
- **n** `supplier_payments_paid_by_not_null`: `NOT NULL paid_by`
- **n** `supplier_payments_payment_id_not_null`: `NOT NULL payment_id`
- **n** `supplier_payments_supplier_id_not_null`: `NOT NULL supplier_id`
- **PK** `supplier_payments_pkey`: `PRIMARY KEY (payment_id)`

</details>

<details><summary><code>suppliers</code> (149 rows, 8 columns, 8 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `supplier_id` | `integer` | NO | `nextval('suppliers_supplier_id_seq'::regclass)` |
| `name` | `text` | NO | `NULL` |
| `phone` | `text` | NO | `NULL` |
| `email` | `text` | YES | `NULL` |
| `address` | `text` | YES | `NULL` |
| `is_active` | `boolean` | NO | `true` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

Constraints:
- **n** `suppliers_created_at_not_null`: `NOT NULL created_at`
- **n** `suppliers_is_active_not_null`: `NOT NULL is_active`
- **n** `suppliers_name_not_null`: `NOT NULL name`
- **n** `suppliers_phone_not_null`: `NOT NULL phone`
- **n** `suppliers_supplier_id_not_null`: `NOT NULL supplier_id`
- **n** `suppliers_updated_at_not_null`: `NOT NULL updated_at`
- **PK** `suppliers_pkey`: `PRIMARY KEY (supplier_id)`
- **UNIQUE** `suppliers_name_key`: `UNIQUE (name)`

</details>

<details><summary><code>users</code> (454 rows, 9 columns, 12 constraints)</summary>

| Column | Type | Nullable | Default |
|---|---|---|---|
| `user_id` | `integer` | NO | `nextval('users_user_id_seq'::regclass)` |
| `username` | `text` | NO | `NULL` |
| `email` | `text` | NO | `NULL` |
| `password` | `text` | NO | `NULL` |
| `full_name` | `text` | NO | `NULL` |
| `role` | `text` | NO | `NULL` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `phone` | `text` | YES | `NULL` |
| `is_active` | `boolean` | NO | `true` |

Constraints:
- **CHECK** `users_role_check`: `CHECK (role = ANY (ARRAY['admin'::text, 'manager'::text, 'staff'::text, 'retailer'::text, 'driver'::text]))`
- **n** `users_created_at_not_null`: `NOT NULL created_at`
- **n** `users_email_not_null`: `NOT NULL email`
- **n** `users_full_name_not_null`: `NOT NULL full_name`
- **n** `users_is_active_not_null`: `NOT NULL is_active`
- **n** `users_password_not_null`: `NOT NULL password`
- **n** `users_role_not_null`: `NOT NULL role`
- **n** `users_user_id_not_null`: `NOT NULL user_id`
- **n** `users_username_not_null`: `NOT NULL username`
- **PK** `users_pkey`: `PRIMARY KEY (user_id)`
- **UNIQUE** `users_email_key`: `UNIQUE (email)`
- **UNIQUE** `users_username_key`: `UNIQUE (username)`

</details>

#### Views (20)
- `v_balance_snapshot`
- `v_cash_flow`
- `v_daily_sales`
- `v_dashboard_kpis`
- `v_expiring_batches`
- `v_low_stock`
- `v_monthly_pnl`
- `v_pos_catalog`
- `v_product_profit`
- `v_purchase_balance`
- `v_retailer_debt`
- `v_sale_balance`
- `v_sale_price_drift`
- `v_sale_profit`
- `v_sales_by_category`
- `v_sales_heatmap`
- `v_stock_by_batch`
- `v_stock_by_product`
- `v_stock_consistency`
- `v_supplier_debt`

#### Functions (31)
| Function | Arguments | Return Type | Language | Security Definer |
|---|---|---|---|---|
| `approve_damage` | `p_damage_id integer, p_approved_by integer` | `void` | plpgsql | false |
| `close_month` | `p_month date, p_closed_by integer` | `void` | plpgsql | false |
| `complete_sale` | `p_sale_id integer` | `void` | plpgsql | false |
| `create_sale_with_payment` | `p_retailer_id integer, p_items jsonb, p_delivery_type text, p_delivery_zone text, p_amount_paid numeric, p_method text, p_reference text, p_user_id integer` | `integer` | plpgsql | false |
| `fn_allocate_fefo` | `p_sale_item_id integer, p_product_id integer, p_quantity integer` | `void` | plpgsql | false |
| `fn_audit_log_immutable` | `` | `trigger` | plpgsql | false |
| `fn_enforce_purchase_item_unit` | `` | `trigger` | plpgsql | false |
| `fn_enforce_sale_item_unit` | `` | `trigger` | plpgsql | false |
| `fn_enforce_stock_batch_unit` | `` | `trigger` | plpgsql | false |
| `fn_guard_active_product` | `` | `trigger` | plpgsql | false |
| `fn_monthly_snapshots_immutable` | `` | `trigger` | plpgsql | false |
| `fn_payment_reference` | `` | `trigger` | plpgsql | false |
| `fn_prevent_category_unit_conflict` | `` | `trigger` | plpgsql | false |
| `fn_protect_last_admin` | `` | `trigger` | plpgsql | false |
| `fn_purchase_items_immutable` | `` | `trigger` | plpgsql | false |
| `fn_record_price_change` | `` | `trigger` | plpgsql | false |
| `fn_review_after_delivery` | `` | `trigger` | plpgsql | false |
| `fn_sale_allocations_immutable` | `` | `trigger` | plpgsql | false |
| `fn_stock_movements_immutable` | `` | `trigger` | plpgsql | false |
| `fn_supplier_payment_reference` | `` | `trigger` | plpgsql | false |
| `fn_update_timestamp` | `` | `trigger` | plpgsql | false |
| `fn_validate_product_brand_category` | `` | `trigger` | plpgsql | false |
| `fn_validate_product_size` | `` | `trigger` | plpgsql | false |
| `fn_verify_sale_allocation_unit` | `` | `trigger` | plpgsql | false |
| `pay_supplier` | `p_supplier_id integer, p_amount numeric, p_method text, p_reference text, p_user_id integer` | `numeric` | plpgsql | false |
| `receive_payment` | `p_retailer_id integer, p_amount numeric, p_method text, p_reference text, p_user_id integer` | `numeric` | plpgsql | false |
| `record_purchase` | `p_supplier_id integer, p_items jsonb, p_amount_paid numeric, p_method text, p_reference text, p_user_id integer` | `integer` | plpgsql | false |
| `release_expired_reservations` | `` | `integer` | plpgsql | false |
| `reserve_stock` | `p_product_id integer, p_quantity integer, p_retailer_id integer` | `integer` | plpgsql | false |
| `void_purchase` | `p_purchase_id integer, p_reason text, p_voided_by integer` | `void` | plpgsql | false |
| `void_sale` | `p_sale_id integer, p_reason text, p_voided_by integer` | `void` | plpgsql | false |

#### Triggers (30)
| Table | Trigger | Timing | Event | Function |
|---|---|---|---|---|
| `app_settings` | `trg_app_settings_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `audit_log` | `trg_audit_log_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_audit_log_immutable()` |
| `audit_log` | `trg_audit_log_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_audit_log_immutable()` |
| `carts` | `trg_carts_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `deliveries` | `trg_deliveries_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `delivery_rates` | `trg_delivery_rates_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `monthly_snapshots` | `trg_monthly_snapshots_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_monthly_snapshots_immutable()` |
| `monthly_snapshots` | `trg_monthly_snapshots_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_monthly_snapshots_immutable()` |
| `payments` | `trg_payment_reference` | BEFORE | INSERT | `EXECUTE FUNCTION fn_payment_reference()` |
| `products` | `trg_product_price_change` | AFTER | UPDATE | `EXECUTE FUNCTION fn_record_price_change()` |
| `products` | `trg_products_category_unit_protection` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_prevent_category_unit_conflict()` |
| `products` | `trg_products_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `products` | `trg_validate_product_brand_category` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_validate_product_brand_category()` |
| `products` | `trg_validate_product_size` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_validate_product_size()` |
| `purchase_items` | `trg_enforce_purchase_item_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_enforce_purchase_item_unit()` |
| `purchase_items` | `trg_purchase_items_active_guard` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_guard_active_product()` |
| `purchase_items` | `trg_purchase_items_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_purchase_items_immutable()` |
| `retailers` | `trg_retailers_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `reviews` | `trg_review_after_delivery` | BEFORE | INSERT | `EXECUTE FUNCTION fn_review_after_delivery()` |
| `sale_allocations` | `trg_sale_allocations_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_sale_allocations_immutable()` |
| `sale_allocations` | `trg_sale_allocations_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_sale_allocations_immutable()` |
| `sale_allocations` | `trg_verify_sale_allocation_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_verify_sale_allocation_unit()` |
| `sale_items` | `trg_enforce_sale_item_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_enforce_sale_item_unit()` |
| `sale_items` | `trg_sale_items_active_guard` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_guard_active_product()` |
| `stock_batches` | `trg_enforce_stock_batch_unit` | BEFORE | INSERT, UPDATE | `EXECUTE FUNCTION fn_enforce_stock_batch_unit()` |
| `stock_movements` | `trg_stock_movements_no_delete` | BEFORE | DELETE | `EXECUTE FUNCTION fn_stock_movements_immutable()` |
| `stock_movements` | `trg_stock_movements_no_update` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_stock_movements_immutable()` |
| `supplier_payments` | `trg_supplier_payment_reference` | BEFORE | INSERT | `EXECUTE FUNCTION fn_supplier_payment_reference()` |
| `suppliers` | `trg_suppliers_updated` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_update_timestamp()` |
| `users` | `trg_protect_last_admin` | BEFORE | UPDATE | `EXECUTE FUNCTION fn_protect_last_admin()` |

#### Indexes (94)
| Table | Index | Definition |
|---|---|---|
| `_migrations` | `_migrations_name_key` | `CREATE UNIQUE INDEX _migrations_name_key ON public._migrations USING btree (name)` |
| `_migrations` | `_migrations_pkey` | `CREATE UNIQUE INDEX _migrations_pkey ON public._migrations USING btree (id)` |
| `alerts` | `alerts_pkey` | `CREATE UNIQUE INDEX alerts_pkey ON public.alerts USING btree (alert_id)` |
| `app_settings` | `app_settings_pkey` | `CREATE UNIQUE INDEX app_settings_pkey ON public.app_settings USING btree (key)` |
| `audit_log` | `audit_log_pkey` | `CREATE UNIQUE INDEX audit_log_pkey ON public.audit_log USING btree (id)` |
| `audit_log` | `idx_audit_log_created` | `CREATE INDEX idx_audit_log_created ON public.audit_log USING btree (created_at)` |
| `audit_log` | `idx_audit_log_entity` | `CREATE INDEX idx_audit_log_entity ON public.audit_log USING btree (entity, entity_id)` |
| `audit_log` | `idx_audit_log_user` | `CREATE INDEX idx_audit_log_user ON public.audit_log USING btree (user_id)` |
| `brands` | `brands_name_key` | `CREATE UNIQUE INDEX brands_name_key ON public.brands USING btree (name)` |
| `brands` | `brands_pkey` | `CREATE UNIQUE INDEX brands_pkey ON public.brands USING btree (brand_id)` |
| `brands` | `uq_brands_category_lower_name` | `CREATE UNIQUE INDEX uq_brands_category_lower_name ON public.brands USING btree (COALESCE(category_id, 0), lower(TRIM(BOTH FROM name)))` |
| `brands` | `uq_brands_name_category` | `CREATE UNIQUE INDEX uq_brands_name_category ON public.brands USING btree (name, category_id)` |
| `cart_items` | `cart_items_cart_id_product_id_key` | `CREATE UNIQUE INDEX cart_items_cart_id_product_id_key ON public.cart_items USING btree (cart_id, product_id)` |
| `cart_items` | `cart_items_pkey` | `CREATE UNIQUE INDEX cart_items_pkey ON public.cart_items USING btree (cart_item_id)` |
| `carts` | `carts_pkey` | `CREATE UNIQUE INDEX carts_pkey ON public.carts USING btree (cart_id)` |
| `categories` | `categories_name_key` | `CREATE UNIQUE INDEX categories_name_key ON public.categories USING btree (name)` |
| `categories` | `categories_pkey` | `CREATE UNIQUE INDEX categories_pkey ON public.categories USING btree (category_id)` |
| `categories` | `uq_categories_lower_name` | `CREATE UNIQUE INDEX uq_categories_lower_name ON public.categories USING btree (lower(TRIM(BOTH FROM name)))` |
| `chapa_transactions` | `chapa_transactions_pkey` | `CREATE UNIQUE INDEX chapa_transactions_pkey ON public.chapa_transactions USING btree (chapa_id)` |
| `chapa_transactions` | `chapa_transactions_tx_ref_key` | `CREATE UNIQUE INDEX chapa_transactions_tx_ref_key ON public.chapa_transactions USING btree (tx_ref)` |
| `chapa_transactions` | `idx_chapa_transactions_sale_status` | `CREATE INDEX idx_chapa_transactions_sale_status ON public.chapa_transactions USING btree (sale_id, status)` |
| `chapa_transactions` | `idx_chapa_tx_ref` | `CREATE INDEX idx_chapa_tx_ref ON public.chapa_transactions USING btree (tx_ref)` |
| `chapa_transactions` | `uq_chapa_transactions_idempotency_key` | `CREATE UNIQUE INDEX uq_chapa_transactions_idempotency_key ON public.chapa_transactions USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL)` |
| `damage_reports` | `damage_reports_pkey` | `CREATE UNIQUE INDEX damage_reports_pkey ON public.damage_reports USING btree (damage_id)` |
| `deliveries` | `deliveries_pkey` | `CREATE UNIQUE INDEX deliveries_pkey ON public.deliveries USING btree (delivery_id)` |
| `deliveries` | `deliveries_sale_id_key` | `CREATE UNIQUE INDEX deliveries_sale_id_key ON public.deliveries USING btree (sale_id)` |
| `deliveries` | `idx_deliveries_driver_status` | `CREATE INDEX idx_deliveries_driver_status ON public.deliveries USING btree (driver_id, status)` |
| `deliveries` | `idx_deliveries_status_created` | `CREATE INDEX idx_deliveries_status_created ON public.deliveries USING btree (status, created_at DESC)` |
| `delivery_rates` | `delivery_rates_category_id_zone_key` | `CREATE UNIQUE INDEX delivery_rates_category_id_zone_key ON public.delivery_rates USING btree (category_id, zone)` |
| `delivery_rates` | `delivery_rates_pkey` | `CREATE UNIQUE INDEX delivery_rates_pkey ON public.delivery_rates USING btree (rate_id)` |
| `expenses` | `expenses_pkey` | `CREATE UNIQUE INDEX expenses_pkey ON public.expenses USING btree (expense_id)` |
| `expenses` | `idx_expenses_status_date` | `CREATE INDEX idx_expenses_status_date ON public.expenses USING btree (status, expense_date DESC)` |
| `monthly_snapshots` | `monthly_snapshots_month_key` | `CREATE UNIQUE INDEX monthly_snapshots_month_key ON public.monthly_snapshots USING btree (month)` |
| `monthly_snapshots` | `monthly_snapshots_pkey` | `CREATE UNIQUE INDEX monthly_snapshots_pkey ON public.monthly_snapshots USING btree (snapshot_id)` |
| `owner_withdrawals` | `owner_withdrawals_pkey` | `CREATE UNIQUE INDEX owner_withdrawals_pkey ON public.owner_withdrawals USING btree (withdrawal_id)` |
| `payments` | `idx_payments_retailer` | `CREATE INDEX idx_payments_retailer ON public.payments USING btree (retailer_id)` |
| `payments` | `idx_payments_sale` | `CREATE INDEX idx_payments_sale ON public.payments USING btree (sale_id)` |
| `payments` | `payments_pkey` | `CREATE UNIQUE INDEX payments_pkey ON public.payments USING btree (payment_id)` |
| `product_price_history` | `idx_price_history_product` | `CREATE INDEX idx_price_history_product ON public.product_price_history USING btree (product_id)` |
| `product_price_history` | `product_price_history_pkey` | `CREATE UNIQUE INDEX product_price_history_pkey ON public.product_price_history USING btree (history_id)` |
| `products` | `idx_products_brand` | `CREATE INDEX idx_products_brand ON public.products USING btree (brand_id)` |
| `products` | `idx_products_category` | `CREATE INDEX idx_products_category ON public.products USING btree (category_id)` |
| `products` | `products_brand_id_name_size_container_key` | `CREATE UNIQUE INDEX products_brand_id_name_size_container_key ON public.products USING btree (brand_id, name, size, container)` |
| `products` | `products_pkey` | `CREATE UNIQUE INDEX products_pkey ON public.products USING btree (product_id)` |
| `purchase_items` | `idx_purchase_items_product` | `CREATE INDEX idx_purchase_items_product ON public.purchase_items USING btree (product_id)` |
| `purchase_items` | `idx_purchase_items_purchase` | `CREATE INDEX idx_purchase_items_purchase ON public.purchase_items USING btree (purchase_id)` |
| `purchase_items` | `purchase_items_pkey` | `CREATE UNIQUE INDEX purchase_items_pkey ON public.purchase_items USING btree (item_id)` |
| `purchase_payments` | `idx_purchase_payments_purchase` | `CREATE INDEX idx_purchase_payments_purchase ON public.purchase_payments USING btree (purchase_id)` |
| `purchase_payments` | `purchase_payments_pkey` | `CREATE UNIQUE INDEX purchase_payments_pkey ON public.purchase_payments USING btree (payment_id)` |
| `purchases` | `idx_purchases_supplier` | `CREATE INDEX idx_purchases_supplier ON public.purchases USING btree (supplier_id)` |
| `purchases` | `purchases_pkey` | `CREATE UNIQUE INDEX purchases_pkey ON public.purchases USING btree (purchase_id)` |
| `quick_purchases` | `quick_purchases_pkey` | `CREATE UNIQUE INDEX quick_purchases_pkey ON public.quick_purchases USING btree (quick_purchase_id)` |
| `quick_sales` | `quick_sales_pkey` | `CREATE UNIQUE INDEX quick_sales_pkey ON public.quick_sales USING btree (quick_sale_id)` |
| `retailers` | `idx_retailers_is_active` | `CREATE INDEX idx_retailers_is_active ON public.retailers USING btree (is_active)` |
| `retailers` | `idx_retailers_phone_search` | `CREATE INDEX idx_retailers_phone_search ON public.retailers USING btree (phone)` |
| `retailers` | `retailers_phone_key` | `CREATE UNIQUE INDEX retailers_phone_key ON public.retailers USING btree (phone)` |
| `retailers` | `retailers_pkey` | `CREATE UNIQUE INDEX retailers_pkey ON public.retailers USING btree (retailer_id)` |
| `retailers` | `retailers_user_id_key` | `CREATE UNIQUE INDEX retailers_user_id_key ON public.retailers USING btree (user_id)` |
| `reviews` | `reviews_pkey` | `CREATE UNIQUE INDEX reviews_pkey ON public.reviews USING btree (review_id)` |
| `reviews` | `reviews_sale_id_product_id_retailer_id_key` | `CREATE UNIQUE INDEX reviews_sale_id_product_id_retailer_id_key ON public.reviews USING btree (sale_id, product_id, retailer_id)` |
| `sale_allocations` | `idx_sale_allocations_batch` | `CREATE INDEX idx_sale_allocations_batch ON public.sale_allocations USING btree (batch_id)` |
| `sale_allocations` | `idx_sale_allocations_sale_item` | `CREATE INDEX idx_sale_allocations_sale_item ON public.sale_allocations USING btree (sale_item_id)` |
| `sale_allocations` | `sale_allocations_pkey` | `CREATE UNIQUE INDEX sale_allocations_pkey ON public.sale_allocations USING btree (allocation_id)` |
| `sale_items` | `idx_sale_items_product` | `CREATE INDEX idx_sale_items_product ON public.sale_items USING btree (product_id)` |
| `sale_items` | `idx_sale_items_sale` | `CREATE INDEX idx_sale_items_sale ON public.sale_items USING btree (sale_id)` |
| `sale_items` | `sale_items_pkey` | `CREATE UNIQUE INDEX sale_items_pkey ON public.sale_items USING btree (item_id)` |
| `sale_payments` | `idx_sale_payments_sale` | `CREATE INDEX idx_sale_payments_sale ON public.sale_payments USING btree (sale_id)` |
| `sale_payments` | `sale_payments_pkey` | `CREATE UNIQUE INDEX sale_payments_pkey ON public.sale_payments USING btree (payment_id)` |
| `sales` | `idx_sales_online_payment_created` | `CREATE INDEX idx_sales_online_payment_created ON public.sales USING btree (is_online, payment_status, created_at DESC)` |
| `sales` | `idx_sales_retailer` | `CREATE INDEX idx_sales_retailer ON public.sales USING btree (retailer_id)` |
| `sales` | `idx_sales_status` | `CREATE INDEX idx_sales_status ON public.sales USING btree (status)` |
| `sales` | `sales_pkey` | `CREATE UNIQUE INDEX sales_pkey ON public.sales USING btree (sale_id)` |
| `sales` | `uq_sales_retailer_client_key` | `CREATE UNIQUE INDEX uq_sales_retailer_client_key ON public.sales USING btree (retailer_id, client_order_key) WHERE (client_order_key IS NOT NULL)` |
| `stock_batches` | `idx_stock_batches_expiry` | `CREATE INDEX idx_stock_batches_expiry ON public.stock_batches USING btree (expiry_date)` |
| `stock_batches` | `idx_stock_batches_product` | `CREATE INDEX idx_stock_batches_product ON public.stock_batches USING btree (product_id)` |
| `stock_batches` | `stock_batches_pkey` | `CREATE UNIQUE INDEX stock_batches_pkey ON public.stock_batches USING btree (batch_id)` |
| `stock_movements` | `idx_stock_movements_batch` | `CREATE INDEX idx_stock_movements_batch ON public.stock_movements USING btree (batch_id)` |
| `stock_movements` | `idx_stock_movements_product` | `CREATE INDEX idx_stock_movements_product ON public.stock_movements USING btree (product_id)` |
| `stock_movements` | `stock_movements_pkey` | `CREATE UNIQUE INDEX stock_movements_pkey ON public.stock_movements USING btree (movement_id)` |
| `stock_reservations` | `idx_stock_reservations_expires` | `CREATE INDEX idx_stock_reservations_expires ON public.stock_reservations USING btree (expires_at) WHERE (status = 'active'::text)` |
| `stock_reservations` | `idx_stock_reservations_product_active_expires` | `CREATE INDEX idx_stock_reservations_product_active_expires ON public.stock_reservations USING btree (product_id, status, expires_at)` |
| `stock_reservations` | `idx_stock_reservations_sale_id` | `CREATE INDEX idx_stock_reservations_sale_id ON public.stock_reservations USING btree (sale_id)` |
| `stock_reservations` | `stock_reservations_pkey` | `CREATE UNIQUE INDEX stock_reservations_pkey ON public.stock_reservations USING btree (reservation_id)` |
| `supplier_categories` | `supplier_categories_pkey` | `CREATE UNIQUE INDEX supplier_categories_pkey ON public.supplier_categories USING btree (supplier_id, category_id)` |
| `supplier_payments` | `idx_supplier_payments_supplier` | `CREATE INDEX idx_supplier_payments_supplier ON public.supplier_payments USING btree (supplier_id)` |
| `supplier_payments` | `supplier_payments_pkey` | `CREATE UNIQUE INDEX supplier_payments_pkey ON public.supplier_payments USING btree (payment_id)` |
| `suppliers` | `suppliers_name_key` | `CREATE UNIQUE INDEX suppliers_name_key ON public.suppliers USING btree (name)` |
| `suppliers` | `suppliers_phone_unique` | `CREATE UNIQUE INDEX suppliers_phone_unique ON public.suppliers USING btree (phone)` |
| `suppliers` | `suppliers_pkey` | `CREATE UNIQUE INDEX suppliers_pkey ON public.suppliers USING btree (supplier_id)` |
| `users` | `idx_users_email` | `CREATE INDEX idx_users_email ON public.users USING btree (email)` |
| `users` | `idx_users_role` | `CREATE INDEX idx_users_role ON public.users USING btree (role)` |
| `users` | `users_email_key` | `CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email)` |
| `users` | `users_pkey` | `CREATE UNIQUE INDEX users_pkey ON public.users USING btree (user_id)` |
| `users` | `users_username_key` | `CREATE UNIQUE INDEX users_username_key ON public.users USING btree (username)` |

#### Migration Registry (`_migrations`: 23 rows)
| ID | Migration Name | Applied At |
|---:|---|---|
| 1 | `001_users_and_audit.sql` | 2026-11-16T20:31:25.463Z |
| 2 | `002_core_schema.sql` | 2026-11-16T20:31:25.548Z |
| 3 | `003_views.sql` | 2026-11-16T20:31:25.964Z |
| 4 | `004_functions.sql` | 2026-11-16T20:31:26.045Z |
| 5 | `005_quick_fix.sql` | 2026-11-21T19:43:25.096Z |
| 6 | `005_quick_transactions.sql` | 2026-11-21T19:43:25.347Z |
| 7 | `006_delivery_cost.sql` | 2026-11-21T19:44:48.457Z |
| 8 | `007_size_optional.sql` | 2026-11-21T19:44:48.483Z |
| 9 | `008_products.sql` | 2026-11-21T19:44:48.588Z |
| 10 | `009_partial_payments.sql` | 2026-11-21T19:44:48.735Z |
| 11 | `016_enforce_catalogue_constraints.sql` | 2026-11-23T19:53:30.241Z |
| 12 | `017_add_image_to_pos_catalog.sql` | 2026-11-23T20:21:05.762Z |
| 13 | `022_purchase_unit_and_cleanup.sql` | 2026-11-26T19:37:44.141Z |
| 14 | `023_fix_catalogue_and_views.sql` | 2026-11-26T19:37:44.161Z |
| 15 | `024_protect_inactive_in_create_sale.sql` | 2026-11-26T19:37:44.284Z |
| 16 | `025_category_unit_architecture.sql` | 2026-11-28T06:20:31.741Z |
| 17 | `026_retailer_activation_status.sql` | 2026-11-28T06:20:31.828Z |
| 18 | `029_damage_management.sql` | 2026-11-28T19:22:58.957Z |
| 19 | `030_online_ordering_enhancements.sql` | 2026-12-01T18:10:36.866Z |
| 20 | `033_pre_gemini_financial_and_integrity_fixes.sql` | 2026-12-02T14:14:00.021Z |
| 22 | `035_qebele_delivery_rates.sql` | 2026-12-02T18:44:52.193Z |
| 23 | `036_pre_deployment_financial_and_integrity_fixes.sql` | 2026-12-03T07:03:28.477Z |
| 24 | `037_fix_create_sale_with_payment_unit.sql` | 2026-12-03T07:59:10.978Z |

#### Table Privileges (`information_schema.role_table_grants` on `public`)
| Role | Table Count | Privileges |
|---|---:|---|
| `beverage_user` | 5 | DELETE, INSERT, SELECT, UPDATE |
| `wube_assistant` | 56 | SELECT |
| `wube_user` | 56 | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

### Migration Files on Disk vs Applied Status
- **Active migration runner directory (`backend/db/migrations/`):** 41 entries (`rollbacks/` folder + `.sql`, `.bak`, `.disabled`, `.completed` files).
- **Stray root migration directory (`db/migrations/`):** `016_enforce_catalogue_constraints.sql`, `017_add_image_to_pos_catalog.sql`, `PROPOSED_016_enforce_catalogue_constraints.sql` (not read by `backend/scripts/migrate.js`).

| File in `backend/db/migrations/` | Applied to `wube_db` | Applied to `wube_db_test` | Notes |
|---|---|---|---|
| `001_users_and_audit.sql` | YES | YES |  |
| `002_core_schema.sql` | YES | YES |  |
| `003_views.sql` | YES | YES |  |
| `004_functions.sql` | YES | YES |  |
| `005_quick_fix.sql` | YES | YES |  |
| `005_quick_transactions.sql` | YES | YES |  |
| `005_quick_transactions_fixed.sql.bak` | NO | NO | Non-`.sql` file (ignored by `migrate.js`) |
| `006_delivery_cost.sql` | YES | YES |  |
| `007_size_optional.sql` | YES | YES |  |
| `008_products.sql` | YES | YES |  |
| `009_normalize_catalogue.sql` | YES | NO |  |
| `009_partial_payments.sql` | YES | YES |  |
| `010_normalize_catalogue.sql` | YES | NO |  |
| `011_supplier_phone_unique.sql` | YES | NO |  |
| `012_db_functions.sql` | YES | NO |  |
| `012_smoke_test.sql.disabled` | NO | NO | Non-`.sql` file (ignored by `migrate.js`) |
| `013_register_manual_migrations.sql.completed` | NO | NO | Non-`.sql` file (ignored by `migrate.js`) |
| `014_fix_fefo_expired_stock.sql` | YES | NO |  |
| `014_fix_fefo_expired_stock_clean.sql` | NO | NO |  |
| `015_fix_inactive_product_protection.sql` | YES | NO |  |
| `018_payment_reconciliation.sql` | NO | NO |  |
| `019_fix_supplier_debt_view.sql` | NO | NO |  |
| `020_reconcile_test_payments.sql` | NO | NO |  |
| `021_sync_initial_sale_payments.sql` | NO | NO |  |
| `022_purchase_unit_and_cleanup.sql` | NO | YES |  |
| `023_fix_catalogue_and_views.sql` | NO | YES |  |
| `024_protect_inactive_in_create_sale.sql` | NO | YES |  |
| `025_026_production_deploy_final.sql` | NO | NO |  |
| `025_category_unit_architecture.sql` | YES | YES |  |
| `026_retailer_activation_status.sql` | YES | YES |  |
| `027_expiry_notifications.sql` | YES | NO |  |
| `028_expense_void_and_methods.sql` | NO | NO | Columns already present in `wube_db.expenses` without `_migrations` row |
| `029_damage_management.sql` | NO | YES |  |
| `030_online_ordering_enhancements.sql` | NO | YES |  |
| `031_customer_address_coords.sql` | NO | NO |  |
| `032_extensible_catalogue_management.sql` | NO | NO |  |
| `033_pre_gemini_financial_and_integrity_fixes.sql` | NO | YES | Contains `IF current_database() <> 'wube_db_test'` guard |
| `035_qebele_delivery_rates.sql` | NO | YES | Contains `IF current_database() <> 'wube_db_test'` guard |
| `036_pre_deployment_financial_and_integrity_fixes.sql` | NO | YES | Contains `IF current_database() <> 'wube_db_test'` guard |
| `037_fix_create_sale_with_payment_unit.sql` | NO | YES |  |

### DIFF: `wube_db` vs `wube_db_test`
- **Tables only in `wube_db`:** `expiry_notifications`
- **Tables only in `wube_db_test`:** None
- **Columns only in `wube_db` (8):** `expiry_notifications.batch_id`, `expiry_notifications.created_at`, `expiry_notifications.delivery_status`, `expiry_notifications.error_message`, `expiry_notifications.notification_id`, `expiry_notifications.product_id`, `expiry_notifications.sent_at`, `expiry_notifications.threshold_days`
- **Columns only in `wube_db_test` (47):** `brands.is_active`, `categories.allowed_sizes`, `categories.default_container`, `categories.is_active`, `categories.requires_size`, `chapa_transactions.chapa_reference`, `chapa_transactions.fulfillment_attempted_at`, `chapa_transactions.fulfillment_completed_at`, `chapa_transactions.idempotency_key`, `chapa_transactions.last_error`, `chapa_transactions.verification_count`, `damage_reports.damage_unit`, `damage_reports.damage_value`, `damage_reports.description`, `damage_reports.evidence_url`, `damage_reports.package_equivalent`, `damage_reports.rejection_reason`, `deliveries.previous_status`, `deliveries.status_changed_at`, `deliveries.status_changed_by`, `delivery_rates.is_active`, `delivery_rates.origin_qebele`, `payments.status`, `payments.voided_at`, `payments.voided_by`, `products.pieces_per_unit`, `quick_sales.payment_method`, `quick_sales.payment_reference`, `quick_sales.product_id`, `quick_sales.status`, `quick_sales.unit_cost`, `sale_payments.status`, `sale_payments.voided_at`, `sale_payments.voided_by`, `sales.client_order_key`, `sales.customer_name`, `sales.customer_phone`, `sales.delivery_address`, `sales.delivery_house_no`, `sales.delivery_kebele`, `sales.delivery_landmark`, `sales.delivery_lat`, `sales.delivery_lng`, `sales.delivery_rate_applied`, `sales.delivery_subcity`, `sales.is_online`, `stock_batches.loose_units`
- **Columns with differing type/nullability/default:**
  - `damage_reports.reason`: `wube_db` (nullable=NO, default=null) vs `wube_db_test` (nullable=YES, default='Unspecified'::text)
  - `delivery_rates.fee_per_unit`: `wube_db` (nullable=YES, default=null) vs `wube_db_test` (nullable=NO, default=null)
- **Functions only in `wube_db`:** `fn_allocate_fefo(p_sale_item_id uuid, p_product_id uuid, p_quantity integer)`
- **Functions only in `wube_db_test`:** None
- **Functions with differing SQL bodies (6):** `approve_damage(p_damage_id integer, p_approved_by integer)`, `close_month(p_month date, p_closed_by integer)`, `create_sale_with_payment(p_retailer_id integer, p_items jsonb, p_delivery_type text, p_delivery_zone text, p_amount_paid numeric, p_method text, p_reference text, p_user_id integer)`, `fn_allocate_fefo(p_sale_item_id integer, p_product_id integer, p_quantity integer)`, `void_purchase(p_purchase_id integer, p_reason text, p_voided_by integer)`, `void_sale(p_sale_id integer, p_reason text, p_voided_by integer)`
- **Views with differing SQL definitions (9):** `v_balance_snapshot`, `v_cash_flow`, `v_dashboard_kpis`, `v_low_stock`, `v_monthly_pnl`, `v_pos_catalog`, `v_sale_balance`, `v_sales_by_category`, `v_supplier_debt`

### DIFF Against Reference Migrations `002` to `006` (`backend/db/migrations/002_core_schema.sql` .. `006_delivery_cost.sql`)
*(No separate schema files were attached to the prompt; compared against the repository's `002_core_schema.sql`, `003_views.sql`, `004_functions.sql`, `005_quick_fix.sql`, `005_quick_transactions.sql`, and `006_delivery_cost.sql`.)*
- **Extra tables in `wube_db` (not in `002..006`):** `_migrations`, `app_settings`, `audit_log`, `expiry_notifications`, `purchase_payments`, `sale_payments`, `users`
- **Extra tables in `wube_db_test` (not in `002..006`):** `_migrations`, `app_settings`, `audit_log`, `purchase_payments`, `sale_payments`, `users`
- **Missing tables from `002..006`:** None
- **Extra functions in `wube_db` vs `002..006`:** `create_sale_with_payment`, `fn_audit_log_immutable`, `fn_enforce_purchase_item_unit`, `fn_enforce_sale_item_unit`, `fn_enforce_stock_batch_unit`, `fn_guard_active_product`, `fn_prevent_category_unit_conflict`, `fn_protect_last_admin`, `fn_update_timestamp`, `fn_validate_product_brand_category`, `fn_validate_product_size`, `fn_verify_sale_allocation_unit`, `pay_supplier`, `receive_payment`, `record_purchase`
- **Extra functions in `wube_db_test` vs `002..006`:** `create_sale_with_payment`, `fn_audit_log_immutable`, `fn_enforce_purchase_item_unit`, `fn_enforce_sale_item_unit`, `fn_enforce_stock_batch_unit`, `fn_guard_active_product`, `fn_prevent_category_unit_conflict`, `fn_protect_last_admin`, `fn_update_timestamp`, `fn_validate_product_brand_category`, `fn_validate_product_size`, `fn_verify_sale_allocation_unit`, `pay_supplier`, `receive_payment`, `record_purchase`
- **Missing functions from `002..006`:** None
- **Extra columns on `002..006` tables (`wube_db`):**
  - `brands`: `category_id`
  - `cart_items`: `unit`
  - `categories`: `category_unit`
  - `chapa_transactions`: `checkout_url`
  - `delivery_rates`: `fee_per_unit`
  - `expenses`: `status`, `payment_method`, `reference`, `reason`, `voided_at`, `voided_by`, `void_reason`
  - `products`: `category`, `brand`, `sizes`, `price`, `image_url`, `description`, `active`, `created_by`
  - `purchase_items`: `purchase_unit`
  - `purchases`: `amount_paid`, `payment_status`, `supplier_phone`
  - `quick_purchases`: `amount_paid`, `payment_status`, `supplier_phone`
  - `quick_sales`: `amount_paid`, `payment_status`
  - `retailers`: `is_active`
  - `sale_items`: `sale_unit`
  - `sales`: `amount_paid`, `payment_status`
  - `stock_batches`: `stock_unit`
  - `stock_movements`: `unit`
  - `stock_reservations`: `unit`
- **Extra columns on `002..006` tables (`wube_db_test`):**
  - `brands`: `category_id`, `is_active`
  - `cart_items`: `unit`
  - `categories`: `category_unit`, `is_active`, `requires_size`, `allowed_sizes`, `default_container`
  - `chapa_transactions`: `checkout_url`, `chapa_reference`, `idempotency_key`, `fulfillment_attempted_at`, `fulfillment_completed_at`, `verification_count`, `last_error`
  - `damage_reports`: `damage_unit`, `package_equivalent`, `damage_value`, `description`, `rejection_reason`, `evidence_url`
  - `deliveries`: `previous_status`, `status_changed_by`, `status_changed_at`
  - `delivery_rates`: `fee_per_unit`, `is_active`, `origin_qebele`
  - `expenses`: `status`, `payment_method`, `reference`, `reason`, `voided_at`, `voided_by`, `void_reason`
  - `payments`: `status`, `voided_at`, `voided_by`
  - `products`: `category`, `brand`, `sizes`, `price`, `image_url`, `description`, `active`, `created_by`, `pieces_per_unit`
  - `purchase_items`: `purchase_unit`
  - `purchases`: `amount_paid`, `payment_status`, `supplier_phone`
  - `quick_purchases`: `amount_paid`, `payment_status`, `supplier_phone`
  - `quick_sales`: `amount_paid`, `payment_status`, `unit_cost`, `payment_method`, `payment_reference`, `status`, `product_id`
  - `retailers`: `is_active`
  - `sale_items`: `sale_unit`
  - `sales`: `amount_paid`, `payment_status`, `customer_name`, `customer_phone`, `delivery_address`, `is_online`, `client_order_key`, `delivery_subcity`, `delivery_kebele`, `delivery_house_no`, `delivery_landmark`, `delivery_lat`, `delivery_lng`, `delivery_rate_applied`
  - `stock_batches`: `stock_unit`, `loose_units`
  - `stock_movements`: `unit`
  - `stock_reservations`: `unit`


---

## D. Status of the Development Phases

| # | Phase | Status | Evidence (Files, Endpoints, Pages, Tests) |
|---|---|---|---|
| 1 | Database design and reconciliation | **PARTIAL** | `backend/db/migrations/001..037`; views/functions exist, but `wube_db` is at migration `027` (`19` rows, missing `028..037` while holding unregistered `028` expense columns + stray `expiry_notifications` table + stale `fn_allocate_fefo(uuid,uuid,int)`), `wube_db_test` is at `037` (`23` rows, missing `027`), `beverage_user` has grants on 5 tables in both DBs, and `wube_db.sales` `sale_id=1` has `100.00` total vs `1,040.00` paid. |
| 2 | Product catalogue and suppliers | **BUILT** | `catalogue.routes.js`, `product.routes.js`, `supplier.routes.js`, `catalogue.service.js`, `product.service.js`, `supplier.service.js`; pages `ProductsPage.jsx`, `AddProductPage.jsx`, `SuppliersPage.jsx`, `SupplierDetailPage.jsx`; tests `catalogue-extensibility.test.js`, `products-availability.test.js`, `phase1-purchase-supplier.test.js`. (Dual product endpoints exist: `/api/catalogue/products` vs `/api/products`; `updateSupplier` skips phone normalization.) |
| 3 | Purchases and inventory (batches, expiry, FEFO, damage, alerts) | **PARTIAL** | `purchase.routes.js`, `stock.routes.js`, `purchase.service.js`, `stock.service.js`, `stockAvailability.service.js`, `fn_allocate_fefo`, `approve_damage`; pages `PurchasesPage.jsx`, `DynamicPurchaseForm.jsx`, `StockPage.jsx`, `DamagesPage.jsx`. Gaps: expiry alert uses `30d`/`7d`/`60d` instead of `20d` (`jobs/expiryNotifications.js` not scheduled in `server.js`); `v_purchase_balance` & `listPurchases` diverge from `purchase_payments`. |
| 4 | Sales and payments (POS, retailers, partial payments, credit, balances, delivery fees) | **PARTIAL** | `sale.routes.js`, `retailer.routes.js`, `payment.routes.js`, `sale.service.js`, `retailer.service.js`, `payment.service.js`, `create_sale_with_payment`, `void_sale`, `Qebele 01..10` rates; pages `POSPage.jsx`, `SalesPage.jsx`, `RetailersPage.jsx`, `RetailerDetailPage.jsx`, `DeliveryRatesPage.jsx`. Gaps: `SalesPage.jsx:270` (`PurchaseSaleForm.jsx`) still allows user-typed price via `/api/sales/quick` and bypasses `payments`/`sale_payments`; `POSPage.jsx`/`SalesPage.jsx` omit payment reference input in JSX; `wube_db_test` has `6` active `payments` rows on voided sales. |
| 5 | Expenses and financial management (expenses, withdrawals, profit, cash flow) | **PARTIAL** | `expense.routes.js`, `withdrawal.routes.js`, `expense.service.js`, `withdrawal.service.js`, `report.service.js`, `028_expense_void_and_methods.sql`; pages `ExpensesPage.jsx`, `WithdrawalsPage.jsx`. Gaps: crashes on `wube_db` due to missing `quick_sales.unit_cost` (`033`); `v_product_profit` counts voided sales; `v_sale_profit` omits `delivery_fee`; `expenses` lacks `BEFORE DELETE` trigger. |
| 6 | Reports and dashboard (including monthly close) | **PARTIAL** | `report.routes.js` (19 endpoints), `report.controller.js`, `report.service.js`, `close_month()`, `monthly_snapshots`; pages `DashboardPage.jsx`, `ReportsPage.jsx`. Works on `wube_db_test`, but `getOverviewAnalytics`, `getSalesAnalytics`, `getFinancialStatement`, and `getStockAnalytics` fail on `wube_db` (`027`). Also `ReportsPage.jsx:110` builds `??period=...` on CSV export. |
| 7 | Online store (accounts, cart, orders, stock reservation) | **BUILT** | `online.routes.js`, `online.service.js`, `stockAvailability.service.js`, `jobs/reservationCleanup.js` (5-min interval in `server.js:108`); pages `ProductsPage.jsx`, `CartPage.jsx`, `CheckoutPage.jsx`, `OrdersPage.jsx`, `DeliveriesPage.jsx`; tests `online-concurrency-financial.test.js`, `online-security-rbac.test.js`, `qebele-delivery-cart.test.js`, `task2-cart-address.test.js`. |
| 8 | Chapa integration (initialize, server-side verification, webhook, reconciliation) | **BUILT** | `chapa.routes.js`, `chapa.service.js`, `chapa.controller.js`, `chapa_transactions`; `CheckoutPage.jsx`, `OrdersPage.jsx`; tests `chapa-v2-contract.test.js`. Note: `CHAPA_MODE=test` is hardcoded (`chapa.service.js:13-16`) and `CHAPA_WEBHOOK_SECRET` / Basic Auth are unset in `backend/.env`. |
| 9 | AI assistant (data tools, conversation history, forecasting) | **PARTIAL** | `assistant.routes.js`, `assistant.service.js`, `assistantTools.service.js` (20 tools), `assistantForecast.service.js`, `AssistantPage.jsx`, `gemini-assistant.test.js`. Gaps: **no separate Postgres read-only role** used by Node (`conf/db.config.js` uses `DATABASE_URL`), 9 tools call services outside `BEGIN READ ONLY`, and core tools fail on `wube_db` due to missing `033`. |

---

## E. Business-Rule Verification

*(Note: Rules 1–19 evaluated against observed database schemas/functions/triggers, backend code, and frontend code. Dynamic backend/SQL suite execution on `wube_inventory_tmp` is `NOT VERIFIED` due to `wube_user` lacking `CREATEDB` privilege — see Section H.)*

| # | Rule | Where Enforced | Evidence | Result |
|---:|---|---|---|---|
| 1 | Supplier has a name and a unique phone | Database, Backend, Frontend | `002:91-92`, `011:26-27` (`suppliers.name UNIQUE NOT NULL`, `suppliers_phone_unique`); `supplier.controller.js:7-13`, `supplier.service.js:116-160` (note: blank `name` defaults to phone; `updateSupplier` at `:190-217` skips phone normalization) | **PASS** |
| 2 | Purchase line total = crates x cost, shown as a preview before saving | Database, Backend, Frontend | `005_quick_transactions:17`, `012:54`; `purchase.service.js:137-140,248,289`; `DynamicPurchaseForm.jsx:358-367,1287-1297` (frontend Decimal live preview; Water/Juice use `Dozen`) | **PASS** |
| 3 | Purchase payment is cash / half / credit; balance is computed from payment rows | Database, Backend, Frontend | `033:63-121` (`v_supplier_debt`) computes supplier balance from `purchase_payments` + `supplier_payments`, **but** `v_purchase_balance` (`003:38-52`) still joins `supplier_payments`, `listPurchases`/`getPurchase` (`purchase.service.js:236,275`) read denormalized `purchases.amount_paid`, and `012:107,178` omits `purchase_payments` | **FAIL** |
| 4 | Expiry date is required on every purchase line | Database, Backend, Frontend | `002:131,189` (`NOT NULL`), `012:51-53`; `purchase.controller.js:15`; `DynamicPurchaseForm.jsx:388,1102-1111` | **PASS** |
| 5 | FEFO: earliest unexpired batch is sold first; expired batches are never sold | Database, Backend | `030:98-163` (`fn_allocate_fefo` `expiry_date >= CURRENT_DATE`), `030:266-269` (`v_pos_catalog`); `stockAvailability.service.js:156-160`, `sale.service.js:277,574-607`, `chapa.service.js:669` | **PASS** |
| 6 | Stock never goes negative; stock movements are append-only | Database, Backend, Frontend | `002:187,191` (`quantity_on_hand >= 0`), `002:216-229` (`trg_stock_movements_no_update`/`no_delete`); `stockAvailability.service.js:114-205`; `POSPage.jsx:109-121`, `CartPage.jsx:405` | **PASS** |
| 7 | Damage or expiry write-off needs approval before stock changes | Database, Backend, Frontend | `002:231-242`, `029:59-194` (`approve_damage`); `stock.routes.js:20-22`, `stock.service.js:427-567`; `DamagesPage.jsx:39` (note: `StockPage.jsx:1134-1145` renders Approve/Reject to `staff`, blocked by backend) | **PASS** |
| 8 | Expiry alert at 20 days; low-stock alert at the reorder level | Database, Backend, Frontend | `v_low_stock` (`033:42-60`) uses `< reorder_level`, **but NO `20 days` expiry threshold exists anywhere**: `v_expiring_batches`/`027:11`/`jobs/expiryNotifications.js:21`/`report.service.js:695`/`assistantTools.service.js:416` use `30 days`; `v_dashboard_kpis`/`scripts/expiry-alerts.js:41` use `7 days`; `stock.service.js:78,211` uses `60 days`; `expiryNotifications.js` is not scheduled in `server.js` | **FAIL** |
| 9 | Sale price is copied from the product at checkout; the cashier cannot type a price; old sales keep their price | Database, Backend, Frontend | POS `checkout` & online orders copy `products.unit_price` (`sale.service.js:128-137,181-189`, `002:304`, `037:82-102`), **but** `POST /api/sales/quick` (`sale.controller.js:116`, `sale.service.js:466,625`) and `SalesPage.jsx:270` (`PurchaseSaleForm.jsx:329`) accept and save client-typed `price` | **FAIL** |
| 10 | Retailer has a name and a unique phone; walk-ins are retailer rows | Database, Backend, Frontend | `002:258-271` (`business_name NOT NULL`, `phone UNIQUE NOT NULL`), `025_026:504-507`; `retailer.service.js:203-241,293-306` (note: `auth.service.js:86-93` skips phone normalization on self-register) | **PASS** |
| 11 | Sale payment is cash / half / credit; credit needs approval and respects the limit; overpayment is blocked; duplicate payment reference is blocked | Database, Backend, Frontend | `checkout` enforces credit limit/approval and blocks overpayment, **but** `quickSale` & `recordQuickSalePayment` (`sale.service.js:409-455,614-632`) skip `payments`/`sale_payments` (bypassing `trg_payment_reference`), `fn_payment_reference` (`002:356-373`) ignores `sale_payments` and `UPDATE`, `POSPage.jsx`/`SalesPage.jsx` omit payment reference JSX inputs, and `wube_db` `sale_id=1` has `1,040.00` paid on a `100.00` sale | **FAIL** |
| 12 | Delivery: retailer arranges by default; owner delivery adds a fee to the bill as REVENUE, never an expense | Database, Backend, Frontend | `002:284-286`, `035:13-51`, `036:260,440`; `sale.controller.js:28`, `online.controller.js:155`, `sale.service.js:149-179`, `report.service.js:153,172,278-279`; `POSPage.jsx:27`, `CheckoutPage.jsx:55` (note: legacy `v_sale_profit` omits `delivery_fee`) | **PASS** |
| 13 | Expenses and owner withdrawals are separate; withdrawals do not reduce profit | Database, Backend, Frontend | `002:490-507`, `036:247-363,410-512`; `expense.routes.js`, `withdrawal.routes.js`, `report.service.js:285,633,648,678`; `ExpensesPage.jsx`, `WithdrawalsPage.jsx` | **PASS** |
| 14 | Profit = revenue (including delivery fee) - batch cost of goods sold - expenses - approved damage | Database, Backend | `v_monthly_pnl`/`close_month` (`036:247-312,410-512`) & `report.service.js:148-297,537-645` match on `wube_db_test`, **but** fail on `wube_db` (`column "unit_cost" does not exist`), `v_product_profit` (`025:417-436`) includes voided sales, and `v_sale_profit` (`003:216`) omits `delivery_fee` | **FAIL** |
| 15 | Completed records are voided with a reason, never deleted | Database, Backend | `void_purchase` (`033:343-394`), `void_sale` (`036:96-204`), `voidExpense` (`expense.service.js:202-256`), **but** `quick_sales` (`036:74-92`) has no void endpoint/function, `purchases`/`sales`/`expenses` lack `BEFORE DELETE` triggers, `void_purchase`/`void_sale` accept empty `p_reason` in SQL, and `catalogue.service.js:107,217,543` hard-deletes | **FAIL** |
| 16 | Monthly close stores a permanent snapshot | Database, Backend, Frontend | `002:513-544` (`monthly_snapshots` + `fn_monthly_snapshots_immutable`), `036:410-512` (`close_month`); `report.routes.js:29`, `report.service.js:902-923`; `ReportsPage.jsx:125-130` | **PASS** |
| 17 | Online stock is reserved for 30 minutes, deducted at payment, released if unpaid | Database, Backend | `002:398-409`, `030:33-42`; `stockAvailability.service.js:5-8,14-86`, `online.service.js:510-525,662-665`, `chapa.service.js:503-508,660-669`, `jobs/reservationCleanup.js:6-79`, `server.js:108` | **PASS** |
| 18 | Chapa: amount comes from the database; server-side verification; duplicate callbacks change nothing; webhook is authenticated | Database, Backend | `002:471-485`, `030:45-64`; `chapa.controller.js:18-81`, `chapa.service.js:81-117,168-311,415-695,782-783`, `chapa.routes.js:26-30` (note: webhook secrets currently unset in `backend/.env`, failing closed with `503`) | **PASS** |
| 19 | The AI assistant is read-only (separate database role, fixed tools, no free SQL) | Backend | Fixed Zod tools + no free SQL (`assistantTools.service.js:85-753`, `assistant.service.js:33-48`), **but NO separate read-only DB role is configured/used** (`conf/db.config.js:1-42` uses `DATABASE_URL`/`wube_user`; `wube_assistant` is `NOLOGIN`), and 9 tools call services outside `BEGIN READ ONLY` | **FAIL** |

**Section E Counts:** **PASS: 12** | **FAIL: 7** | **NOT VERIFIED: 0**

---

## F. Roles and Security

### Role Inventory & Permission Matrix Comparison
- **Database roles (`users_role_check`, `wube_schema_only.sql`):** `'admin'`, `'manager'`, `'staff'`, `'retailer'`, `'driver'`.
- **`'owner'` and `'cashier'`:** Neither exists in `users_role_check`. `'admin'` acts as business owner (e.g., `withdrawal.routes.js:9-10`). `sale.service.js:20-22`, `PurchaseSaleForm.jsx:50`, `POSPage.jsx:41`, and `DamagesPage.jsx:39` reference nonexistent `'owner'`. `roleUtils.js:9` labels `staff` as `'Cashier'`.

| Capability / Intended Policy | `admin` (Owner) | `manager` | `staff` | `retailer` | `driver` | Alignment vs Policy |
|---|---|---|---|---|---|---|
| Product selling prices (intended: owner-only) | Allowed (`catalogue.routes.js:27`, `product.controller.js:97-103,118-124`) | Blocked from setting/editing price (can create 0-price via `POST /api/products`; `ProductForm.jsx:714-740` shows price field) | Denied (`403`) | Denied (`403`) | Denied (`403`) | Matches backend; UI gap in `ProductForm.jsx` |
| Owner withdrawals (intended: owner-only) | Allowed (`withdrawal.routes.js:9-10`, `App.jsx:131`) | Denied (`403`) | Denied (`403`) | Denied (`403`) | Denied (`403`) | **Matches** |
| Damage approvals (intended: owner/manager) | Allowed (`stock.routes.js:21-22`) | Allowed (`stock.routes.js:21-22`) | Denied (`403`; `StockPage.jsx:1134` shows button) | Denied (`403`) | Denied (`403`) | Matches backend; UI gap in `StockPage.jsx` |
| Retailer credit approval (intended: owner/manager) | Allowed (`retailer.routes.js:19`, `:17`) | **Denied (`403`)** — `admin` only | Denied (`403`) | Denied (`403`) | Denied (`403`) | **Diverges** (`manager` excluded; UI visible in `RetailersPage.jsx:425`) |
| Sale credit authorization (`authorize_credit`) | Allowed (`sale.service.js:205,510`) | **Denied (`403`)** | Denied (`403`) | Denied (`403`) | Denied (`403`) | **Diverges** (`manager` excluded) |
| Purchases / Stock / Sales / POS / Suppliers read | Allowed | Allowed | Allowed (`GET/POST`; no void/analytics/consistency) | Denied (`403`) | Denied (`403`) | Matches |
| Online Cart / Orders / Reviews | Denied (`retailer_id` check) | Denied | Denied | Allowed (own) | Denied | Matches |
| Deliveries | All | All | View / status rules | Denied (`403`) | Own assigned only (`online.service.js:736-739`) | Matches |
| AI Assistant | 20 tools | 17 tools (no withdrawals/balance) | 5 tools (no financials) | Denied (`403`) | Denied (`403`) | Matches |

### Security Controls
- **Password hashing:** `bcrypt` cost `12` in `auth.service.js:3,72,181`, `create-admin.js:64`, `seed-demo.js:26`, `generate-hash.js:16`; cost `10` in `quick-admin.js:7`. Min length 8 chars (`auth.controller.js:15,27,112`).
- **JWT:** `jsonwebtoken ^9.0.2`, `TOKEN_EXPIRY = '8h'` (`auth.service.js:9,39`), payload `{ userId, role }` (`:37`), default `HS256` without explicit `algorithms` whitelist in `jwt.verify` (`auth.middleware.js:23`). Frontend stores JWT in `localStorage` (`tokenUtils.js:6-46`).
- **Per-request DB role re-check:** `authenticate` (`auth.middleware.js:32-58`) queries `users` on every request, rejects missing or `is_active = false` accounts (`401`), and attaches fresh `role` (plus `retailer_id`).
- **Rate limits:** `loginLimiter` 5/15min on `/api/login` & `/api/auth/login` (`auth.routes.js:11-23,41`, `routes/index.js:24`); `registerLimiter` 10/1h (`auth.routes.js:26-38,42`); `onlineMutationLimiter` 60/1m (`online.routes.js:10-16`); `chapaUserLimiter` 30/1m & `chapaWebhookLimiter` 60/1m (`chapa.routes.js:10-24`); `assistantLimiter` 30/1m (`assistant.routes.js:10-23`). No global rate limiter; `app.set('trust proxy', 1)` (`server.js:23`).
- **CORS & Helmet:** `helmet()` default config (`server.js:26`). CORS allows no-origin requests, any `localhost:<port>` when `NODE_ENV !== 'production'`, and `FRONTEND_ORIGIN` comma-separated list with `credentials: true` (`server.js:27-46`).
- **Input validation:** Zod schemas on most JSON bodies (mostly `.strict()`; non-strict on `product.controller.js:36-58`, `purchase.controller.js:43-47`, `sale.controller.js:20-23,110-151`). `req.query` has no Zod schemas across GET endpoints (several `parseInt` calls lack `isNaN` checks). Parameterized `$1, $2` SQL used throughout.
- **Upload handling:** No `multer`/file-upload middleware. URL-only strings: `products.image_url` (`product.controller.js:24-34`) allows `http(s)://` or `/assets/`; `damage_reports.evidence_url` (`stock.controller.js:117-125`) requires `http(s)://`.
- **XSS & CSV injection:** Backend returns JSON except `text/csv` (`report.controller.js:208`) and optional `res.jsonp(payload)` on `GET /api/chapa/callback` (`chapa.controller.js:77-79`). No `dangerouslySetInnerHTML`/`innerHTML`/`eval` in `frontend/src`. `escapeCsvCell` (`report.controller.js:188-200`) prefixes `'` before `[=+\t\r@]` and non-numeric `-`.
- **Leftover install / promote-admin HTTP routes:** **None** in `server.js` or `routes/*.js`.
- **Hard-coded secrets / default credentials (file:line only, values omitted):**
  - Core runtime: None for JWT/Chapa/Gemini/SMTP (`server.js:6-11`, `chapa.service.js:17-20,86-88`, `assistant.service.js:196-199` fail closed). Non-secret fallback email in `jobs/expiryNotifications.js:22,149` and `chapa.service.js:267`.
  - Scripts & tests containing hardcoded DB/user/mock credentials: `backend/scripts/run-db-tests.js:35`, `quick-admin.js:7`, `seed-demo.js:26`, `test_prod_api_smoke.js:66`, `test_postgres_login.js:18`, `test_postgres_passwords.js:18`, `test_beverage_passwords.js:17`, `test_purchase.js:44`, `test_catalogue_validation.js:17-18`, `phase2b_comprehensive_audit.js:20`, `scratch_verify_purchases.js:306`, `tests/phase1-gate.test.js:68,82,92`, `tests/online-concurrency-financial.test.js:29-30`, `tests/chapa-v2-contract.test.js:28-29`.

---

## G. Financial Figures (Read-Only Queries)

### 1. Database: `wube_db` (Production — Read-Only)

| Metric | Raw SQL / Views | `report.service.js` | `assistantTools.service.js` | Mismatch / Notes |
|---|---:|---:|---:|---|
| Stock Qty | `38` (`28` Soft Drinks Crate, `10` Water Dozen; `4` batches) | `stockAnalytics`: **ERROR** (`column c.is_active does not exist`) | `get_inventory_summary`: `38` (`14,900.00`) | `stockAnalytics` fails on `wube_db` |
| Stock Valuation at Cost (ETB) | `14,900.00` (`v_balance_snapshot`: `14,900.00`) | `balanceSnapshot`: `14,900.00`; `dashboardKpis`: `14,900.00` | `get_business_balance`: `14,900.00` | Match |
| Retailer Balances (ETB) | `0.00` (`3` rows in `v_retailer_debt`) | `balanceSnapshot`: `0` | `get_retailer_debts`: `0` accounts | Match |
| Supplier Balances (ETB) | `3,500.00` (`v_supplier_debt`; **excludes `8,500.00` unpaid in `quick_purchases`**) | `balanceSnapshot`: `3,500.00` | `get_business_balance`: `3,500.00` | `quick_purchases` unpaid `8,500.00` not in `v_supplier_debt` |
| Sales Total (ETB) | `100.00` (`1` completed sale; `amount_paid = 1,040.00`) | `financialStatement` / `overview`: **ERROR** (`column "unit_cost" does not exist`) | `get_business_overview`: **ERROR** (`column "unit_cost" does not exist`) | Report/AI period tools crash on `wube_db` (`033` missing) |
| Payments Total (ETB) | `1,040.00` (`payments` & `sale_payments`) | `v_cash_flow.cash_in`: `1,040.00` | `get_payment_summary`: **ERROR** (`column "status" does not exist`) | **`1,040.00` paid vs `100.00` sale total (`+940.00` overpayment on `sale_id=1`)** |
| Delivery Revenue (ETB) | `0.00` | **ERROR** (`unit_cost`) | **ERROR** (`unit_cost`) | — |
| Expenses (ETB) | `10,000.00` (`v_monthly_pnl`: `10,000.00`) | `monthlyPnl`: `10,000.00` | `get_expense_breakdown`: `10,000.00` | Match |
| Owner Withdrawals (ETB) | `300.00` (`v_cash_flow`: `300.00`) | `cashFlow`: `300.00` | `get_owner_withdrawals`: `300.00` | Match |
| COGS (ETB) | `900.00` (`v_monthly_pnl`: `900.00`) | `monthlyPnl`: `900.00` | `get_monthly_profitability`: `900.00` | Match |
| Gross Profit (ETB) | `-800.00` (`v_monthly_pnl`: `-800.00`) | `monthlyPnl`: `-800.00` | `get_monthly_profitability`: `-800.00` | Match |
| Net Profit (ETB) | `-10,800.00` (`v_monthly_pnl`: `-10,800.00`) | `monthlyPnl`: `-10,800.00` | `get_monthly_profitability`: `-10,800.00` | Match |

### 2. Database: `wube_db_test` (Development/Test — Read-Only)

| Metric | Raw SQL / Views | `report.service.js` (`2020-01-01..2030-12-31`) | `assistantTools.service.js` | Mismatch / Notes |
|---|---:|---:|---:|---|
| Stock Qty | `1097` (`93` active batches) | `stockAnalytics`: `undefined` | `get_inventory_summary`: `1097` | Match |
| Stock Valuation at Cost (ETB) | `162797.50` (`v_balance_snapshot`: `162797.50`) | `balanceSnapshot`: `162797.50` | `get_business_balance`: `162797.50` | Match |
| Retailer Balances (ETB) | `0.00` (`v_balance_snapshot`: `0`) | `balanceSnapshot`: `0` | `get_retailer_debts`: `0` debtors | Match |
| Supplier Balances (ETB) | `253,060.00` (`v_balance_snapshot`: `253060.00`) | `balanceSnapshot`: `253060.00` | `get_business_balance`: `253060.00` | Match |
| Sales Total (ETB) | `15640.00` (`14` active; product `14950.00`) | `financialStatement`: `15640` | `get_business_overview`: `15640` | Match |
| Delivery Revenue (ETB) | `690.00` | `financialStatement`: `690` | `get_business_overview`: `690` | Match |
| Payments Total (ETB) | Raw active `payments`: `18760.00` (`sale_payments`: `18760.00`); `v_cash_flow` sum: `15,640.00` | `financialStatement` inflows: `15640` | `get_payment_summary`: `15640.00` | **Mismatch `3,120.00` ETB:** raw active `payments` (`18,760.00`) vs service/view (`15,640.00`) because `6` rows (`payment_id` `62,68,81,91,97,108` @ `520.00`) remain `status='active'` on voided sales |
| Expenses (ETB) | `100.00` active (`2803.00` all rows) | `financialStatement`: `100` | `get_business_overview`: `100` | Match |
| Owner Withdrawals (ETB) | `2050.00` (`2` rows) | `cash_flow_statement`: `2050` | `get_owner_withdrawals`: `2050.00` | Match |
| COGS (ETB) | `8960.00` | `financialStatement`: `8960` | `get_business_overview`: `8960` | Match |
| Gross Profit (ETB) | `6,680.00` (`v_monthly_pnl`: `120 + 6,560`) | `financialStatement`: `6680` | `get_business_overview`: `6680` | Match |
| Net Profit (ETB) | `6,400.00` (`v_monthly_pnl`: `-160 + 6,560`) | `financialStatement`: `6400` | `get_business_overview`: `6400` | Match |

---

## H. Tests

### Temporary Database Execution Attempt (`wube_inventory_tmp`)
- Verified `wube_inventory_tmp` does not exist in `pg_database`.
- Attempted `CREATE DATABASE wube_inventory_tmp OWNER wube_user` using configured credentials (`wube_user`); **failed with PostgreSQL `42501: permission denied to create database`** (`wube_user` has `rolcreatedb = false`).
- Additionally: migrations `033`, `035`, `036` raise exceptions unless `current_database() = 'wube_db_test'`; `12` of `14` `backend/tests/*.test.js` suites assert `db === 'wube_db_test'` in `before()`; `backend/scripts/run-db-tests.js:33` hardcodes `-d wube_db`; `qebele-delivery-cart.test.js:223-233` calls live Chapa when `CHAPA_SECRET_KEY` is set; and `gemini-assistant.test.js:400-448` calls live Gemini when `GEMINI_API_KEY` is set.
- Per strict rules (no edits to project files, never run tests on `wube_db` or `wube_db_test`), **backend and SQL rule test runs are `NOT VERIFIED`**.

### Test Files Inventory

| Test File | Coverage | Ran in This Audit? | Pass / Fail / Reason Not Run |
|---|---|---|---|
| `frontend/src/utils/homeCatalogue.test.mjs` | `buildFeaturedProducts`, `buildCategoryShowcase` | **YES** | **2 pass, 0 fail** (`node --test`) |
| `backend/db/tests/test_rules.sql` | SQL rules `T01–T68`: **68 logical checks** across **52** headers (**71 `PERFORM _p(...)` calls**) | **NO** | `NOT VERIFIED` — `wube_inventory_tmp` creation denied (`42501`) |
| `backend/db/tests/test_fefo_expired.sql` | FEFO expired-batch exclusion (`product_id=1`): **6 test blocks** (**9 `INSERT INTO test_results`**) | **NO** | `NOT VERIFIED` — `wube_inventory_tmp` creation denied (`42501`) |
| `backend/tests/catalogue-extensibility.test.js` | Categories/brands/sizes RBAC, price history, deactivation propagation | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/chapa-v2-contract.test.js` | Chapa v2/v1 init, HMAC webhook, idempotency (mocked fetch) | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/gemini-assistant.test.js` | AI tool RBAC, `BEGIN READ ONLY`, mocked + live Gemini (`:400-448`) | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; live Gemini calls |
| `backend/tests/golden-month.manual.js` | Full month lifecycle + `close_month()` (truncates 31 tables; **uses `DATABASE_URL` if `NODE_ENV` unset**) | **NO** | `NOT VERIFIED` — destructive script; excluded from `npm test` |
| `backend/tests/online-concurrency-financial.test.js` | Online stock locking, reservation expiry, Chapa race, P&L reconciliation (mocked fetch) | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/online-security-rbac.test.js` | Forged amount, cross-retailer/driver isolation, dispatch lock | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/payment-integrity.test.js` | Dual payment ledger & `v_supplier_debt` SQL checks | **NO** | `NOT VERIFIED` — no writable tmp DB |
| `backend/tests/phase1-gate.test.js` | `/api/login`, JWT auth, deactivated user rejection | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/phase1-purchase-supplier.test.js` | Supplier phone normalization/reuse, purchase units & payments | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/phase4-financial-hardening.test.js` | `void_sale`, POS zones, `quick_sales`, withdrawals | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/pos-payment-sync.test.js` | `create_sale_with_payment`, `v_sale_balance`, `v_cash_flow` | **NO** | `NOT VERIFIED` — no writable tmp DB |
| `backend/tests/pre-gemini-readiness.test.js` | 12-route RBAC matrix, rate limits, report/view parity, XSS URLs | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/products-availability.test.js` | Public availability labels, stock hiding, price history | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/tests/qebele-delivery-cart.test.js` | Qebele 01–10 fees, selected-item checkout, conditional live Chapa (`:223-233`) | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; live Chapa call |
| `backend/tests/task2-cart-address.test.js` | Cart size switching, stock validation, structured address | **NO** | `NOT VERIFIED` — asserts `wube_db_test`; no writable tmp DB |
| `backend/test_database_enforcement.sql` | 12 SQL checks on `products.size` | **NO** | `NOT VERIFIED` — no writable tmp DB |
| `backend/test_catalogue_validation.js` | 9 `createProduct` size cases (hardcoded `wube_db_test` URI) | **NO** | `NOT VERIFIED` — hardcoded `wube_db_test` |

---

## I. Deployment Facts

- **Environment variables (`backend/.env` vs `backend/.env.example` — names & status only):**
  - `backend/.env` set (`yes`): `PORT`, `NODE_ENV`, `DATABASE_URL`, `DATABASE_URL_TEST`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `FRONTEND_ORIGIN`, `EXPIRY_ALERT_EMAIL`, `EXPIRY_WARNING_DAYS`, `CHAPA_MODE`, `CHAPA_BASE_URL`, `BACKEND_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_TOOL_ITERATIONS`.
  - **Duplicate key in `backend/.env`:** `CHAPA_SECRET_KEY` appears twice (earlier entry `placeholder`, later entry `yes`).
  - `backend/.env` unset (`no`): `CHAPA_WEBHOOK_SECRET`, and `CHAPA_WEBHOOK_BASIC_USER` / `CHAPA_WEBHOOK_BASIC_PASS` / `ONLINE_RESERVATION_TTL_MINUTES` (from `.env.example`) are absent.
  - `frontend/.env`: `VITE_API_URL` (`yes`).
- **`NODE_ENV`:** Set in `backend/.env` (controls `DATABASE_URL` vs `DATABASE_URL_TEST` in `db.config.js:5-8`, localhost CORS wildcard in `server.js:33`, and stack-trace leakage in `errorResponse.js`).
- **HTTPS / proxy settings:** `app.set('trust proxy', 1)` (`server.js:23`); no TLS termination or HTTP->HTTPS redirect in Node; `vite.config.js:24-28` proxies `/api` -> `http://localhost:5670` in dev.
- **Process manager:** **None** configured in repository (no PM2 `ecosystem`, `Dockerfile`, `Procfile`, `systemd`, `nginx`, or PaaS manifest).
- **Backup procedure & files:** Manual scripts/CLI dumps in `backend/backups/` (9 files, `170 KB–221 KB`, latest `wube_db_prod_backup_20261128103939.dump` `218,479` bytes on `2026-11-28 13:39:40`) and `backend/db/backups/` (4 files, latest `wube_db_test_pre_selam_deact_2026-12-03T08-12-26.sql` `768,069` bytes on `2026-12-03 11:12:27`).
- **Build status:** `frontend/dist/index.html` exists on disk (`1,055` bytes, mtime `2026-12-03T08:21:45.676Z`; not rebuilt in this read-only audit to avoid modifying `dist/`).
- **Lint status (run read-only):**
  - `npm --prefix backend run lint`: **Exit 1** — `177 problems (146 errors, 31 warnings)` (`eslint.config.js` ESM parse error, `AbortSignal` undefined in `chapa.service.js:124`, `no-empty` in `stock.service.js:299`, `fetch` undefined in tests).
  - `npm --prefix frontend run lint`: **Exit 1** — `238 problems (24 errors, 214 warnings)` (24 `react-hooks/rules-of-hooks` errors in `PurchaseSaleForm.jsx:33-128`).
- **Logs secret check:** `backend/backend_log.txt` (0 bytes), `backend/backend_error.txt` (1,071 bytes, `EADDRINUSE :::5670` stack trace), and `backend/test_output.log` (2,708 bytes, `Cannot find module 'axios'`) contain **no secrets, tokens, or passwords**.

---

## J. Differences from Original Plan

### Missing Features Asked For in Original Plan
- **20-day expiry alert:** No 20-day alert exists anywhere; code uses `30d`/`7d`/`60d` and `expiryNotifications.js` is not scheduled in `server.js`.
- **Read-only Postgres role for AI assistant:** `conf/db.config.js` uses the read-write `wube_user` connection; `wube_assistant` is `NOLOGIN` and unused.
- **Uneditable cashier sale price on quick sales:** `SalesPage.jsx:270` (`PurchaseSaleForm.jsx:329`) + `POST /api/sales/quick` still allow typing a custom `price`.

### Extra Features Present Beyond Original Plan
- **Tables:** `quick_purchases`, `quick_sales`, `owner_withdrawals`, `monthly_snapshots`, `deliveries`, `delivery_rates`, `reviews`, `expiry_notifications`, `app_settings`, `alerts`, `stock_reservations`, `product_price_history`, `_migrations`.
- **Endpoints & Pages:** `/api/withdrawals` (`WithdrawalsPage.jsx`), `/api/expenses/*/void` (`ExpensesPage.jsx`), `/api/reports/close-month` & `/export/:report` (`ReportsPage.jsx`), `/api/catalogue/delivery-rates*` (`DeliveryRatesPage.jsx`), `/api/online/deliveries*` (`DeliveriesPage.jsx`), `/api/online/reviews*`, `/api/sales/quick*`, `/api/auth/users` (`UsersPage.jsx`), PWA service worker (`public/sw.js`).

### Items Contradicting Rules in Section E
- `POST /api/sales/quick` + `PurchaseSaleForm.jsx:329` (contradicts Rule 9 & Rule 11).
- `v_purchase_balance` (`003:38-52`) & `purchase.service.js:236,275` (contradict Rule 3).
- `v_product_profit` (`025:417-436`) & `v_sale_profit` (`003:216`) (contradict Rule 14 & Rule 15).
- `033`/`035`/`036` `wube_db_test`-only migration guards & missing `028–037` on `wube_db` (contradict Rule 14 on `wube_db`).
- `conf/db.config.js` single RW pool & 9 AI tools bypassing `readOnlyQuery()` (contradicts Rule 19).

---

## K. Open Problems

1. **[BLOCKER]** **Production database `wube_db` is out of sync with backend code (`027` vs `037`)**: Missing `029–037` columns/functions/views causes `getOverviewAnalytics`, `getSalesAnalytics`, `getFinancialStatement`, `getStockAnalytics`, `get_business_overview`, `get_sales_summary`, `get_cash_flow`, and `get_payment_summary` to throw SQL errors (`column "unit_cost" does not exist`, `column "status" does not exist`, `column c.is_active does not exist`). Additionally, `033`, `035`, and `036` contain `IF current_database() <> 'wube_db_test' THEN RAISE EXCEPTION`, and `wube_db` has an extra stale `fn_allocate_fefo(uuid, uuid, integer)` overload plus `expiry_notifications` missing from `wube_db_test`. *(Files/DB: `wube_db`, `backend/db/migrations/028..037`, `report.service.js`, `assistantTools.service.js`)*
2. **[BLOCKER]** **`wube_db` has corrupted `sale_id = 1` payment/COGS data**: `sales` row has `subtotal = 100.00`, `total = 100.00`, `amount_paid = 1,040.00`, `payments = 1,040.00` (`+940.00` overpayment), and `sale_allocations` COGS = `900.00`. *(DB: `wube_db.sales`, `wube_db.payments`, `wube_db.sale_payments`)*
3. **[BLOCKER]** **`PurchaseSaleForm.jsx` blocks clean frontend lint and allows custom pricing via `/api/sales/quick`**: `24` `react-hooks/rules-of-hooks` ESLint errors (`lines 33–128`), plus `SalesPage.jsx:270` lets users type arbitrary prices into `/api/sales/quick` (`sale.controller.js:116`, `sale.service.js:466,625`), bypassing `payments`/`sale_payments` reference checks and lacking any void workflow. *(Files: `frontend/src/components/PurchaseSaleForm.jsx`, `frontend/src/pages/admin/SalesPage.jsx`, `backend/controllers/sale.controller.js`, `backend/services/sale.service.js`)*
4. **[HIGH]** **Cross-project role `beverage_user` has DML grants on `wube_db` and `wube_db_test`**: `beverage_user` holds `DELETE, INSERT, SELECT, UPDATE` on `products`, `purchase_payments`, `quick_purchases`, `quick_sales`, and `sale_payments` in both databases. *(DB: `wube_db`, `wube_db_test`)*
5. **[HIGH]** **AI assistant has no separate read-only PostgreSQL role**: `backend/conf/db.config.js:1-42` uses `DATABASE_URL` (`wube_user`) for all queries, `wube_assistant` is `NOLOGIN` and unused, and 9 tools in `assistantTools.service.js` bypass `readOnlyQuery()`. *(Files: `backend/conf/db.config.js`, `backend/services/assistantTools.service.js`)*
6. **[HIGH]** **`wube_db_test` has `6` active `payments` rows on voided sales (`3,120.00` ETB mismatch)**: `payment_id`s `62, 68, 81, 91, 97, 108` (`520.00` each) remain `status = 'active'` on voided sales, causing raw active `payments` (`18,760.00`) to differ from `v_cash_flow`/`report.service.js` (`15,640.00`). *(DB: `wube_db_test.payments`, `wube_db_test.sale_payments`)*
7. **[HIGH]** **Chapa webhook secrets unset & duplicate `CHAPA_SECRET_KEY` in `backend/.env`**: `CHAPA_WEBHOOK_SECRET` and `CHAPA_WEBHOOK_BASIC_USER`/`PASS` are unset (webhooks fail closed `503`), and `CHAPA_SECRET_KEY` is defined twice in `backend/.env`. *(File: `backend/.env`, `backend/services/chapa.service.js:81-88`)*
8. **[HIGH]** **Legacy financial views & `quick_purchases` debt divergence**: `v_purchase_balance` (`003:38-52`) ignores `purchase_payments`; `v_product_profit` (`025:417-436`) includes voided sales; `v_sale_profit` (`003:216`) omits `delivery_fee`; `quick_purchases` unpaid `8,500.00` in `wube_db` is excluded from `v_supplier_debt`; `listPurchases`/`getPurchase` read `purchases.amount_paid`. *(DB views; `backend/services/purchase.service.js:236,275`)*
9. **[HIGH]** **Missing `20-day` expiry alert threshold & unscheduled notification job**: Codebase splits between `30d`, `7d`, and `60d`, `jobs/expiryNotifications.js` is not started by `server.js`, and `scripts/expiry-alerts.js` uses `ON CONFLICT DO NOTHING` without a unique constraint on `alerts`. *(Files: `backend/jobs/expiryNotifications.js`, `backend/scripts/expiry-alerts.js`, `backend/services/stock.service.js`, `backend/services/report.service.js`)*
10. **[MEDIUM]** **`POSPage.jsx` and `SalesPage.jsx` omit payment reference input in JSX**: State variables `paymentReference` (`POSPage.jsx:31`) and `payRef` (`SalesPage.jsx:15`) have no UI input, preventing bank/mobile/Chapa reference entry in POS/Sales modals. *(Files: `frontend/src/pages/admin/POSPage.jsx`, `frontend/src/pages/admin/SalesPage.jsx`)*
11. **[MEDIUM]** **UI/Backend RBAC & validation mismatches**: `ReportsPage.jsx:110` passes `??` query prefix to `exportCsv`; `StockPage.jsx:1134` shows Approve/Reject to `staff`; `RetailersPage.jsx:425` shows credit controls to `manager`/`staff`; `ProductForm.jsx:714` shows price field to `manager`; `retailer.routes.js:19` & `sale.service.js:205` block `manager` from credit approval; `updateSupplier` & `auth.service.js:87` skip Ethiopian phone normalization. *(Files listed)*
12. **[MEDIUM]** **Backend ESLint fails (`146` errors) & `golden-month.manual.js` defaults to `wube_db`**: `backend/eslint.config.js` throws ESM parse error without `"type": "module"`; `golden-month.manual.js:11` deletes 31 tables on `DATABASE_URL` if `NODE_ENV=test` is omitted. *(Files: `backend/eslint.config.js`, `backend/tests/golden-month.manual.js`)*
13. **[MEDIUM]** **`run-db-tests.js` hardcodes `-d wube_db` and credentials; hardcoded test passwords in scripts**: `backend/scripts/run-db-tests.js:33,35` targets `wube_db` directly; `14` scripts/tests contain hardcoded passwords/keys. *(Files: `backend/scripts/run-db-tests.js`, Section F list)*
14. **[LOW]** **No process manager config, stray root/migration files, and dead frontend components**: Stray `db/migrations/`, `ProperPurchaseForm.jsx`, `StorePage.jsx`, duplicate migration prefixes, and ~38 root report/scratch files. *(Files: Section B list)*
