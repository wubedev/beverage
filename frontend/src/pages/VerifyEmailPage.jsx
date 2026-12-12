import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { verifyEmailApi, resendVerificationApi } from '../services/auth.service';
import AuthShell, { AUTH_INPUT_CLASS, AUTH_PRIMARY_BTN_CLASS } from '../components/auth/AuthShell';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_VERIFY_MSG = 'This verification link is invalid or has expired. Please request a new one.';

// Share one in-flight/resolved verification call per token so React StrictMode double-effects
// do not submit the single-use verification token twice.
const verificationPromiseCache = new Map();

function verifyEmailTokenOnce(token) {
  if (verificationPromiseCache.has(token)) {
    return verificationPromiseCache.get(token);
  }
  const promise = verifyEmailApi(token).catch((err) => {
    verificationPromiseCache.delete(token);
    throw err;
  });
  if (verificationPromiseCache.size >= 25) {
    const oldestKey = verificationPromiseCache.keys().next().value;
    verificationPromiseCache.delete(oldestKey);
  }
  verificationPromiseCache.set(token, promise);
  return promise;
}

export default function VerifyEmailPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = useMemo(() => (searchParams.get('token') || '').trim(), [searchParams]);

  const [checking, setChecking] = useState(Boolean(token));
  const [verifiedMsg, setVerifiedMsg] = useState('');
  const [verifyError, setVerifyError] = useState('');

  const [email, setEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState('');
  const [resendNotice, setResendNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function verify() {
      if (!token) {
        if (!cancelled) setChecking(false);
        return;
      }
      setChecking(true);
      setVerifyError('');
      setVerifiedMsg('');
      try {
        const res = await verifyEmailTokenOnce(token);
        if (!cancelled) {
          if (res?.success) {
            setVerifiedMsg(
              res.message || 'Your email address has been verified.'
            );
          } else {
            setVerifyError(res?.message || INVALID_VERIFY_MSG);
          }
        }
      } catch {
        if (!cancelled) {
          setVerifyError(INVALID_VERIFY_MSG);
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    verify();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleResend = async (e) => {
    e.preventDefault();
    setResendError('');
    setResendNotice('');

    const clean = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(clean)) {
      setResendError('Please enter a valid email address.');
      return;
    }

    setResending(true);
    try {
      const res = await resendVerificationApi(clean);
      if (res?.success) {
        setResendNotice(
          res.message || 'If an eligible unverified account exists with this email address, a verification link will be sent.'
        );
      } else {
        setResendError(res?.message || 'Unable to send the verification email right now. Please try again later.');
      }
    } catch {
      setResendError('Unable to send the verification email right now. Please try again later.');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      title={verifiedMsg ? t('authentication.verifyEmailTitle', 'Email verified') : t('authentication.verifyEmailPageTitle', 'Verify your email address')}
      subtitle={
        verifiedMsg
          ? t('authentication.verifyEmailConfirmedSubtitle', 'Your email ownership is confirmed.')
          : t('authentication.verifyEmailSubtitle', 'Confirm email ownership for your BeveraFlow account.')
      }
      badgeText={t('authentication.verifyEmailPageTitle', 'Email Ownership Verification')}
      backTo="/login"
      backLabel={t('authentication.backToSignIn', 'Back to Sign In')}
      footer={
        <>
          {t('authentication.alreadyHaveAccount', 'Already verified?')}{' '}
          <Link to="/login" className="font-semibold text-red-500 dark:text-red-400 hover:underline">
            {t('authentication.returnToSignIn', 'Return to Sign In')}
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {checking && (
          <div className="flex items-center justify-center py-8 text-slate-600 dark:text-slate-300 text-sm">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-red-500 border-t-transparent mr-3" />
            <span>{t('authentication.verifyEmailChecking', 'Verifying your email link...')}</span>
          </div>
        )}

        {!checking && verifiedMsg && (
          <div className="space-y-4">
            <div
              role="status"
              className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3.5 text-sm text-emerald-800 dark:text-emerald-200 space-y-1.5"
            >
              <p className="font-semibold text-emerald-700 dark:text-emerald-300">{verifiedMsg}</p>
              <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">
                {t('authentication.verifyEmailSingleUse', 'Verification links are single-use and cannot be replayed once confirmed.')}
              </p>
            </div>
            <Link to="/login" className={AUTH_PRIMARY_BTN_CLASS}>
              {t('authentication.signInNow', 'Sign In Now')}
            </Link>
          </div>
        )}

        {!checking && verifyError && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3.5 text-sm text-red-700 dark:text-red-300"
          >
            {verifyError}
          </div>
        )}

        {!checking && !verifiedMsg && (
          <form onSubmit={handleResend} className="space-y-4" noValidate>
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {t('authentication.verifyEmailResendHint', 'Enter your registered email address below to receive a fresh single-use verification link.')}
            </div>

            {resendError && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {resendError}
              </div>
            )}

            {resendNotice && (
              <div
                role="status"
                className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
              >
                {resendNotice}
              </div>
            )}

            <div>
              <label htmlFor="verify-resend-email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {t('authentication.registeredEmail', 'Registered Email Address')}
              </label>
              <input
                id="verify-resend-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@beveraflow.com"
                required
                autoComplete="email"
                className={AUTH_INPUT_CLASS}
              />
            </div>

            <button type="submit" disabled={resending} className={AUTH_PRIMARY_BTN_CLASS}>
              {resending && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              <span>{resending ? t('authentication.resendingVerification', 'Sending Verification Link...') : t('authentication.resendVerification', 'Resend Verification Email')}</span>
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
