# Changelog

All notable changes and build outputs are documented here.

## Phase 0 — Setup

- Created folder structure per spec section 3
- Initialized backend with Express skeleton (port 5670)
- Created `.env.example` with all required variables
- Implemented error handling pattern (AppError, errorResponse, errorHandler, notFound)
- Created `migrate.js` script
- Server starts and returns 404 JSON for unknown routes

**Gate output:**
```
Status: 404
Body: {"success":false,"code":"NOT_FOUND","message":"Route not found: GET /api/nonexistent"}
Health Status: 200
Health Body: {"success":true,"data":{"status":"ok"}}
```

## Phase 1 — Auth

- Created migration 001_users_and_audit.sql (users, audit_log, app_settings)
- Auth service: login, register, getProfile, listUsers, updateUser
- Auth controller with Zod validation (email-based login)
- Auth routes with rate limiting (5/15min on login)
- JWT middleware — every request reloads user role from DB
- create-admin.js script (CLI args or interactive)
- Frontend: AuthContext, PrivateRoute, Login, Register, Unauthorized, 404 pages
- Layout: Header, Footer, MainLayout
- Public pages: Home, About, Contact

**Gate output:**
```
=== Gate Check A: Login ===
Status: 200
Success: true
Has token: true
User role: admin
GATE A PASSED ✓

=== Gate Check B: Profile without token ===
Status: 401
Code: UNAUTHENTICATED
GATE B PASSED ✓

=== Gate Check C: Role reload from DB ===
Temp admin created
Admin deactivated in DB
Status: 401
Code: UNAUTHENTICATED
GATE C PASSED ✓ - Deactivated user gets 401 (DB role reload works)
Admin restored, temp removed

=== ALL PHASE 1 GATES PASSED ===
```
