# Wube Beverage ERP — Manual Testing Guide (Password Recovery & Email Verification)

**Audience:** Project Owner / QA Reviewer  
**Safety Note:** Perform these steps only in a test environment (`wube_db_test` or `wube_status_tmp`) with test accounts after migrations `041` + `042` and test email credentials are active.

---

## Prerequisites
1. PostgreSQL is running and migrations `041` + `042` have been applied to the test database.
2. `backend/.env` is configured with Resend or SMTP test credentials and `APP_BASE_URL=http://localhost:5174`.
3. Backend (`npm run dev` on port `5000` / configured `PORT`) and Frontend (`npm run dev` on port `5174`) are running.

---

## Step-by-Step Test Scenarios

### 1. Register a Test Customer / Retailer
1. Open `http://localhost:5174/register`.
2. Fill in a test Full Name, unique Username, Phone (`09...`), a real test Email you can open, and Password (8+ chars with letters and numbers).
3. Click **Create Account**.
4. Confirm you see the confirmation card stating that a single-use verification link was sent to your email.

### 2. Verify Their Email
1. Open the inbox for your test email and open **"Wube Beverage — Verify Your Email Address"**.
2. Click **Verify Email Address** (opens `/verify-email?token=...`).
3. Confirm **"Your email address has been verified"** appears.
4. *(Optional check)* Refresh the same verification URL to verify it shows **invalid or expired** (proving single-use consumption).

### 3. Request Password Reset
1. Open `http://localhost:5174/login` and click **Forgot password?**.
2. Enter the verified test retailer email and click **Send Reset Link & Code**.
3. Confirm the neutral green message appears: *"If an account exists with this email address, password reset instructions will be sent."*

### 4. Receive the Email
1. Check your test inbox for **"Wube Beverage — Reset Your Password"**.
2. Confirm it contains both a **Reset Password** button link (`/reset-password?token=...`) and a **6-digit verification code**, plus a 20-minute expiration notice.

### 5. Open the Reset Link
1. Click the **Reset Password** button in the email.
2. Confirm the Reset Password page validates the token on load and shows the **New Password** and **Confirm Password** fields (with visibility toggles and requirements checklist).

### 6. Change the Password
1. Enter a new valid password (8+ chars, letters + numbers) in both fields and click **Reset Password**.
2. Confirm the success banner appears: *"Your password has been reset successfully. You can now sign in."*
3. Re-open the same email reset link and confirm it is rejected as **invalid or expired**.

### 7. Log In with the New Password
1. Click **Sign In Now** (`http://localhost:5174/login`).
2. Try logging in with the **old** password -> confirm rejection (`401`).
3. Log in with the **new** password -> confirm successful login.
4. *(Session check)* If you had an older session token open in another browser tab before resetting, refresh an authenticated endpoint and confirm it signs out (`401`).

### 8. Verify Public Self-Service Blocks Privileged Accounts
1. Open `http://localhost:5174/forgot-password`.
2. Enter the email address of an existing **Staff**, **Driver**, **Manager**, or **Admin** account and submit.
3. Confirm the UI shows the same neutral confirmation message (preventing role/account enumeration), **NO reset email arrives** in that inbox, and `audit_log` records `PASSWORD_RESET_BLOCKED`.

### 9. Sign In as Admin
1. Log in on `http://localhost:5174/login` using an Administrator account.
2. Navigate to **Admin -> Users & Team Access** (`/admin/users`).

### 10. Initiate Staff Recovery
1. Locate a test **Staff** account with a `Verified` badge. *(If `Unverified`, click **Send Verification** first and have the test inbox open the verification link.)*
2. Click **Send Recovery Link**, optionally enter an audit reason, and click **Send One-Time Recovery Link**.
3. Open the Staff test inbox, click the reset link, set a new password, and verify the Staff user can sign in with it while old sessions are invalidated.

### 11. Test Manager and Driver Recovery
1. Repeat Step 10 for a verified test **Manager** account and a verified test **Driver** account.
2. Confirm each receives a one-time 20-minute link and can reset their password.
3. Also verify a non-Owner Administrator **cannot** click **Send Recovery Link** on another Administrator or Owner account (Owner recovery uses the host script `node scripts/initiate-owner-recovery.js admin@wube.com` when authorized).

### 12. Verify the Security Audit Log
In PostgreSQL (`psql`), inspect recent entries (passwords and raw tokens are never logged):
```sql
SELECT id, user_id, action, entity_id, details, created_at
FROM audit_log
WHERE action IN (
  'EMAIL_VERIFICATION_SENT',
  'EMAIL_VERIFIED',
  'EMAIL_VERIFICATION_RESENT',
  'USER_EMAIL_RESET',
  'PASSWORD_RESET_BLOCKED',
  'PASSWORD_RESET_REQUESTED',
  'PRIVILEGED_RECOVERY_INITIATED',
  'PRIVILEGED_RECOVERY_DENIED',
  'PASSWORD_RESET_COMPLETED'
)
ORDER BY id DESC
LIMIT 25;
```
