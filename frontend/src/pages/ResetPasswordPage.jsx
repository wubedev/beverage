import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { verifyResetTokenApi, resetPasswordApi } from '../services/auth.service';
import AuthShell, {
  AUTH_INPUT_CLASS,
  AUTH_PRIMARY_BTN_CLASS,
  PasswordToggleButton,
} from '../components/auth/AuthShell';

const INVALID_CODE_MSG = 'This reset code is invalid or has expired. Please contact your administrator for a new code.';

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const hasLegacyLinkToken = useMemo(() => Boolean((searchParams.get('token') || '').trim()), [searchParams]);
  const initialEmail = useMemo(() => (searchParams.get('email') || '').trim().toLowerCase(), [searchParams]);

  const [codeEmail, setCodeEmail] = useState(initialEmail);
  const [codeValue, setCodeValue] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeVerified, setCodeVerified] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (initialEmail) setCodeEmail(initialEmail);
  }, [initialEmail]);

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    setError('');
    const cleanEmail = codeEmail.trim().toLowerCase();
    const cleanCode = codeValue.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter your registered email address.');
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Please enter the 6-digit reset code provided by your administrator.');
      return;
    }

    setVerifyingCode(true);
    try {
      const res = await verifyResetTokenApi({ email: cleanEmail, code: cleanCode });
      if (res?.success && res?.data?.valid) {
        setCodeVerified(true);
        setError('');
      } else {
        setCodeVerified(false);
        setError(res?.message || INVALID_CODE_MSG);
      }
    } catch {
      setCodeVerified(false);
      setError(INVALID_CODE_MSG);
    } finally {
      setVerifyingCode(false);
    }
  };

  const hasMinLen = newPassword.length >= 8;
  const hasLetter = /[A-Za-z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  const matchesConfirm = confirmPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!hasMinLen || !hasLetter || !hasDigit) {
      setError('Password must be at least 8 characters and include letters and numbers.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordApi({
        email: codeEmail.trim().toLowerCase(),
        code: codeValue.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      if (res?.success) {
        setSuccessMsg(
          res.message || 'Your password has been reset successfully. You can now sign in.'
        );
      } else {
        if (res?.code === 'INVALID_OR_EXPIRED_TOKEN') {
          setCodeVerified(false);
        }
        setError(res?.message || INVALID_CODE_MSG);
      }
    } catch {
      setError('Could not reset password right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title={t('authentication.resetTitle', 'Reset Password')}
      subtitle={t('authentication.resetSubtitle', 'Enter your registered email address and the one-time 6-digit reset code obtained from an authorized administrator.')}
      badgeText={t('authentication.resetBadge', 'Admin-Assisted Password Reset')}
      backTo="/login"
      backLabel={t('authentication.backToSignIn', 'Back to Sign In')}
      footer={
        <Link to="/login" className="font-semibold text-red-500 dark:text-red-400 hover:underline">
          {t('authentication.returnToSignIn', 'Return to Sign In')}
        </Link>
      }
    >
      <div className="space-y-4">
        {hasLegacyLinkToken && !successMsg && (
          <div
            role="alert"
            className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 leading-relaxed"
          >
            {t('authentication.legacyLinkNotice', 'Email reset links are discontinued. A 6-digit reset code must be obtained from an authorized administrator and entered below.')}
          </div>
        )}

        {!successMsg && !codeVerified && (
          <div className="rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {t('authentication.needCodeBanner', 'Need a reset code? Please contact an authorized BeveraFlow administrator to generate a single-use 6-digit reset code for your account.')}
          </div>
        )}

        {successMsg && (
          <div className="space-y-4">
            <div
              role="status"
              className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3.5 text-sm text-emerald-300 font-medium"
            >
              {successMsg}
            </div>
            <Link to="/login" className={AUTH_PRIMARY_BTN_CLASS}>
              Sign In Now
            </Link>
          </div>
        )}

        {!successMsg && !codeVerified && (
          <form onSubmit={handleVerifyCode} className="space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="code-reset-email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {t('authentication.registeredEmail', 'Registered Email Address')}
              </label>
              <input
                id="code-reset-email"
                type="email"
                value={codeEmail}
                onChange={(e) => setCodeEmail(e.target.value)}
                placeholder="you@beveraflow.com"
                required
                autoComplete="email"
                className={AUTH_INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="reset-code-input" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {t('authentication.resetCodeLabel', '6-Digit Admin Reset Code')}
              </label>
              <input
                id="reset-code-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={codeValue}
                onChange={(e) => setCodeValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                required
                className={`${AUTH_INPUT_CLASS} font-mono tracking-[0.35em] text-center text-lg`}
              />
            </div>

            <button type="submit" disabled={verifyingCode} className={AUTH_PRIMARY_BTN_CLASS}>
              {verifyingCode && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              <span>{verifyingCode ? t('authentication.verifyingCode', 'Verifying Code...') : t('authentication.verifyCodeBtn', 'Verify Reset Code')}</span>
            </button>
          </form>
        )}

        {!successMsg && codeVerified && (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200">
              <span>Reset code verified for <strong>{codeEmail}</strong></span>
              <button
                type="button"
                onClick={() => {
                  setCodeVerified(false);
                  setError('');
                }}
                className="text-emerald-300 hover:underline font-semibold"
              >
                Change
              </button>
            </div>

            <div>
              <label htmlFor="new-password" className="block text-sm font-semibold text-slate-200 mb-1.5">
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className={`${AUTH_INPUT_CLASS} pr-16`}
                />
                <PasswordToggleButton
                  visible={showNew}
                  onToggle={() => setShowNew((v) => !v)}
                  label={showNew ? t('authentication.hidePassword', 'Hide new password') : t('authentication.showPassword', 'Show new password')}
                />
              </div>
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {t('authentication.confirmNewPassword', 'Confirm New Password')}
              </label>
              <div className="relative">
                <input
                  id="confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={t('authentication.confirmNewPassword', 'Re-enter your new password')}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className={`${AUTH_INPUT_CLASS} pr-16`}
                />
                <PasswordToggleButton
                  visible={showConfirm}
                  onToggle={() => setShowConfirm((v) => !v)}
                  label={showConfirm ? t('authentication.hideConfirmPassword', 'Hide confirm password') : t('authentication.showConfirmPassword', 'Show confirm password')}
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-white/10 px-3.5 py-3 text-xs space-y-1">
              <p className="font-semibold text-slate-700 dark:text-slate-300 mb-1">{t('authentication.passwordRequirements', 'Password requirements:')}</p>
              <p className={hasMinLen ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                {hasMinLen ? '✓' : '•'} {t('authentication.reqMinLength', 'At least 8 characters')}
              </p>
              <p className={hasLetter ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                {hasLetter ? '✓' : '•'} {t('authentication.reqLetter', 'At least 1 letter')}
              </p>
              <p className={hasDigit ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                {hasDigit ? '✓' : '•'} {t('authentication.reqDigit', 'At least 1 number')}
              </p>
              <p className={matchesConfirm ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                {matchesConfirm ? '✓' : '•'} {t('authentication.reqMatch', 'Passwords match')}
              </p>
            </div>

            <button type="submit" disabled={submitting} className={AUTH_PRIMARY_BTN_CLASS}>
              {submitting && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              <span>{submitting ? t('authentication.resettingPassword', 'Resetting Password...') : t('authentication.setNewPasswordBtn', 'Reset Password')}</span>
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
