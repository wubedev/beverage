import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendSrc = path.resolve(__dirname, '..');

test('Login page renders Welcome back UI, show/hide toggle, admin-managed forgot password notice, and reset-code link', () => {
  const loginSrc = fs.readFileSync(path.join(frontendSrc, 'pages/Login.jsx'), 'utf8');
  assert.match(loginSrc, /Welcome back/);
  assert.match(loginSrc, /Show password/);
  assert.match(
    loginSrc,
    /Forgot your password\? Please contact your administrator to reset your password\./
  );
  assert.doesNotMatch(loginSrc, /to="\/forgot-password"/);
  assert.match(loginSrc, /to="\/reset-password"/);
  assert.match(loginSrc, /to="\/register"/);
  assert.match(loginSrc, /AuthShell/);
});

test('Register page enforces retailer-only onboarding, password guidance, and visibility toggles', () => {
  const regSrc = fs.readFileSync(path.join(frontendSrc, 'pages/Register.jsx'), 'utf8');
  assert.match(regSrc, /Create a retailer account/);
  assert.match(regSrc, /Retailer<\/strong> account only/);
  assert.match(regSrc, /Show password/);
  assert.match(regSrc, /Show confirm password/);
  assert.match(regSrc, /Password guidance/);
  assert.doesNotMatch(regSrc, /role:\s*['"](admin|manager|staff|driver)['"]/);
  assert.match(regSrc, /to="\/login"/);
});

test('App router wires public /forgot-password and /reset-password pages cleanly', () => {
  const appSrc = fs.readFileSync(path.join(frontendSrc, 'App.jsx'), 'utf8');
  assert.match(appSrc, /path="\/forgot-password"/);
  assert.match(appSrc, /path="\/reset-password"/);
  assert.match(appSrc, /ForgotPasswordPage/);
  assert.match(appSrc, /ResetPasswordPage/);
});

test('Forgot, Reset, and Admin Users pages enforce admin-managed 6-digit reset codes without self-service Resend emails', () => {
  const forgotSrc = fs.readFileSync(path.join(frontendSrc, 'pages/ForgotPasswordPage.jsx'), 'utf8');
  const resetSrc = fs.readFileSync(path.join(frontendSrc, 'pages/ResetPasswordPage.jsx'), 'utf8');
  const usersSrc = fs.readFileSync(path.join(frontendSrc, 'pages/admin/UsersPage.jsx'), 'utf8');
  const shellSrc = fs.readFileSync(path.join(frontendSrc, 'components/auth/AuthShell.jsx'), 'utf8');

  assert.match(forgotSrc, /Forgot your password\?/);
  assert.match(
    forgotSrc,
    /Forgot your password\? Please contact your administrator to reset your password\./
  );
  assert.match(forgotSrc, /to="\/reset-password"/);
  assert.match(forgotSrc, /to="\/login"/);
  assert.doesNotMatch(forgotSrc, /forgotPasswordApi/);

  assert.match(resetSrc, /verifyResetTokenApi/);
  assert.match(resetSrc, /resetPasswordApi/);
  assert.match(resetSrc, /obtained from an authorized administrator/);
  assert.match(resetSrc, /6-Digit Admin Reset Code/);
  assert.match(resetSrc, /Show new password/);
  assert.match(resetSrc, /Show confirm password/);
  assert.match(resetSrc, /Password requirements:/);

  assert.match(usersSrc, /id="admin-user-search"/);
  assert.match(usersSrc, /Pinned Users/);
  assert.match(usersSrc, /togglePinUser/);
  assert.match(usersSrc, /User Details/);
  assert.match(usersSrc, /resetUserEmailApi/);
  assert.match(usersSrc, /Reset Email/);
  assert.match(usersSrc, /initiateUserRecoveryApi/);
  assert.match(usersSrc, /Generate 6-Digit Reset Code/);
  assert.match(usersSrc, /ONLY ONCE/);
  assert.doesNotMatch(usersSrc, /Send Recovery Link/);

  assert.match(shellSrc, /#0a0e1a/);
  assert.match(shellSrc, /#0f172a/);
  assert.match(shellSrc, /bg-slate-900\/85/);
});

test('Email verification route, VerifyEmailPage resend controls, Register verification guidance, and Admin non-auto-verify UI work cleanly', () => {
  const appSrc = fs.readFileSync(path.join(frontendSrc, 'App.jsx'), 'utf8');
  const verifySrc = fs.readFileSync(path.join(frontendSrc, 'pages/VerifyEmailPage.jsx'), 'utf8');
  const regSrc = fs.readFileSync(path.join(frontendSrc, 'pages/Register.jsx'), 'utf8');
  const usersSrc = fs.readFileSync(path.join(frontendSrc, 'pages/admin/UsersPage.jsx'), 'utf8');

  assert.match(appSrc, /path="\/verify-email"/);
  assert.match(appSrc, /VerifyEmailPage/);

  assert.match(verifySrc, /verifyEmailApi/);
  assert.match(verifySrc, /resendVerificationApi/);
  assert.match(verifySrc, /Resend Verification Email/);
  assert.match(verifySrc, /AuthShell/);

  assert.match(regSrc, /verification_email_sent/);
  assert.match(regSrc, /to="\/verify-email"/);

  assert.match(usersSrc, /sendUserVerificationApi/);
  assert.match(usersSrc, /Send Verification/);
  assert.doesNotMatch(usersSrc, /mark_verified/);
});
