import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { registerApi } from '../services/auth.service';
import AuthShell, {
  AUTH_INPUT_CLASS,
  AUTH_PRIMARY_BTN_CLASS,
  PasswordToggleButton,
} from '../components/auth/AuthShell';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ETH_PHONE_PATTERN = /^(\+251|00251|251|0)?[79]\d{8}$/;

function Register() {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const hasMinLen = form.password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(form.password);
  const hasDigit = /\d/.test(form.password);
  const hasSymbolOrLong = form.password.length >= 12 || /[^A-Za-z0-9]/.test(form.password);
  const strengthScore = [hasMinLen, hasLetter, hasDigit, hasSymbolOrLong].filter(Boolean).length;
  const strengthLabel =
    !form.password ? '' : strengthScore <= 1 ? 'Weak' : strengthScore <= 3 ? 'Good' : 'Strong';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const fullName = form.full_name.trim();
    const username = form.username.trim();
    const email = form.email.trim().toLowerCase();
    const phone = form.phone.trim();

    if (!fullName) return setError('Full name or business name is required.');
    if (username.length < 2) return setError('Please choose a valid username.');
    if (!EMAIL_PATTERN.test(email)) return setError('Please enter a valid email address.');
    if (phone && !ETH_PHONE_PATTERN.test(phone.replace(/[\s\-().]/g, ''))) {
      return setError('Enter a valid Ethiopian phone number (e.g. 0912345678 or +251912345678).');
    }
    if (!hasMinLen || !hasLetter || !hasDigit) {
      return setError('Password must be at least 8 characters and include letters and numbers.');
    }
    if (form.password !== form.confirm_password) {
      return setError('Passwords do not match.');
    }

    setLoading(true);
    try {
      const result = await registerApi({
        full_name: fullName,
        username,
        email,
        phone: phone || undefined,
        password: form.password,
      });
      if (result.success) {
        setVerificationSent(Boolean(result.data?.verification_email_sent));
        setSuccess(true);
      } else {
        setError(result.message || 'Registration failed. Please verify your details.');
      }
    } catch {
      setError('Unable to reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={success ? t('authentication.registerSuccessTitle', 'Registration successful') : t('authentication.registerTitle', 'Create a retailer account')}
      subtitle={
        success
          ? t('authentication.registerSuccessSubtitle', 'Your business profile has been registered in BeveraFlow.')
          : t('authentication.registerSubtitle', 'Sign up as a retail partner to browse wholesale availability and submit orders.')
      }
      badgeText={t('authentication.registerBadge', 'Retailer Account Onboarding')}
      backTo="/login"
      backLabel={t('authentication.backToSignIn', 'Back to Sign In')}
      footer={
        <>
          {t('authentication.alreadyHaveAccount', 'Already have an account?')}{' '}
          <Link to="/login" className="font-semibold text-red-500 dark:text-red-400 hover:underline">
            {t('authentication.signInButton', 'Sign in')}
          </Link>
        </>
      }
    >
      {success ? (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-5 text-emerald-800 dark:text-emerald-200 space-y-2.5"
          >
            <p className="font-semibold text-emerald-700 dark:text-emerald-300">{t('authentication.pendingApprovalTitle', 'Account created and pending approval')}</p>
            <p className="text-sm text-emerald-800/90 dark:text-emerald-200/90 leading-relaxed">
              {verificationSent
                ? t('authentication.verificationSentMsg', 'We sent a single-use verification link to your registered email address. Open that link to verify your email.')
                : t('authentication.verificationSavedMsg', 'Your account is saved. Verify your email address once email delivery is active.')}
            </p>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-200/80 leading-relaxed">
              {t('authentication.adminReviewMsg', 'An administrator will also review and approve your retailer account for wholesale ordering.')}
            </p>
          </div>
          <Link to="/login" className={AUTH_PRIMARY_BTN_CLASS}>
            {t('authentication.proceedToLogin', 'Proceed to Sign In')}
          </Link>
          <div className="text-center">
            <Link to="/verify-email" className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline">
              {t('authentication.resendVerificationLink', "Didn't receive the verification link? Resend verification email")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {/* Retailer</strong> account only */}
            {t('authentication.retailerOnlyNote', 'Public registration creates a Retailer account only. Staff, Driver, Manager, and Admin accounts are created internally by administrators.')}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            <div>
              <label htmlFor="full_name" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {t('authentication.fullOrBusinessName', 'Full Name or Business Name')}
              </label>
              <input
                id="full_name"
                type="text"
                value={form.full_name}
                onChange={set('full_name')}
                placeholder="Abebe Kebede / Nile Mini Market"
                required
                className={AUTH_INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="username" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {t('common.username', 'Username')}
                </label>
                <input
                  id="username"
                  type="text"
                  value={form.username}
                  onChange={set('username')}
                  placeholder="abebe.kebede"
                  required
                  autoComplete="username"
                  className={AUTH_INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {t('common.phoneNumber', 'Phone Number')} <span className="text-slate-500 dark:text-slate-400 font-normal">({t('common.optional', 'optional')})</span>
                </label>
                <input
                  id="phone"
                  type="tel"
                  value={form.phone}
                  onChange={set('phone')}
                  placeholder="+251912345678"
                  autoComplete="tel"
                  className={AUTH_INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {t('authentication.emailAddress', 'Email Address')}
              </label>
              <input
                id="email"
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="abebe@example.com"
                required
                autoComplete="email"
                className={AUTH_INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {t('authentication.password', 'Password')}
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={set('password')}
                  placeholder={t('authentication.atLeast8Chars', 'At least 8 characters')}
                  minLength={8}
                  required
                  autoComplete="new-password"
                  className={`${AUTH_INPUT_CLASS} pr-16`}
                />
                <PasswordToggleButton
                  visible={showPassword}
                  onToggle={() => setShowPassword((v) => !v)}
                  label={showPassword ? t('authentication.hidePassword', 'Hide password') : t('authentication.showPassword', 'Show password')}
                />
              </div>
            </div>

            <div>
              <label htmlFor="confirm_password" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {t('authentication.confirmPassword', 'Confirm Password')}
              </label>
              <div className="relative">
                <input
                  id="confirm_password"
                  type={showConfirm ? 'text' : 'password'}
                  value={form.confirm_password}
                  onChange={set('confirm_password')}
                  placeholder={t('authentication.reenterPassword', 'Re-enter your password')}
                  minLength={8}
                  required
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

            <div className="rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300">{t('authentication.passwordGuidance', 'Password guidance')}</span>
                {strengthLabel && (
                  <span
                    className={`font-semibold ${
                      strengthScore <= 1
                        ? 'text-red-500 dark:text-red-400'
                        : strengthScore <= 3
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {strengthLabel}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1.5 rounded-full transition-colors ${
                      strengthScore >= step
                        ? strengthScore <= 1
                          ? 'bg-red-500'
                          : strengthScore <= 3
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                        : 'bg-slate-300 dark:bg-slate-800'
                    }`}
                  />
                ))}
              </div>
              <p className={hasMinLen && hasLetter && hasDigit ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                {t('authentication.passwordRule', 'Use at least 8 characters with both letters and numbers.')}
              </p>
            </div>

            <button type="submit" disabled={loading} className={AUTH_PRIMARY_BTN_CLASS}>
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              )}
              <span>{loading ? t('authentication.creatingAccount', 'Creating Account...') : t('authentication.createAccountBtn', 'Create Account')}</span>
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  );
}

export default Register;
