import { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { loginApi } from '../services/auth.service';
import { addToCart } from '../services/api.service';
import { getDashboardPath } from '../utils/roleUtils';
import {
  consumePendingAuthRedirect,
  sanitizePostLoginRedirect,
  syncGuestCartToServer,
} from '../utils/guestCart';
import AuthShell, {
  AUTH_INPUT_CLASS,
  AUTH_PRIMARY_BTN_CLASS,
  PasswordToggleButton,
} from '../components/auth/AuthShell';

function Login() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    clearSessionMessage?.();

    const identifier = email.trim();
    if (!identifier) {
      setError('Please enter your email address or username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const result = await loginApi(identifier, password);
      if (result.success) {
        login(result.data.token, result.data.user);
        const queryRedirect = sanitizePostLoginRedirect(searchParams.get('redirect') || '');
        const storedRedirect = consumePendingAuthRedirect();
        const postLoginTarget = queryRedirect || storedRedirect;

        await syncGuestCartToServer(addToCart);

        navigate(
          result.data.user?.must_change_password
            ? '/change-password'
            : (postLoginTarget || getDashboardPath(result.data.user.role))
        );
      } else {
        setError(result.message || 'Invalid email/username or password.');
      }
    } catch {
      setError('Unable to reach the server. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t('authentication.welcomeBack', 'Welcome back')}
      subtitle={t('authentication.loginSubtitle', 'Sign in to access your BeveraFlow workspace or retail ordering portal.')}
      badgeText={t('authentication.loginBadge', 'Distribution & Retailer Portal')}
      backTo="/"
      backLabel={t('authentication.backToStore', 'Back to Store')}
      footer={
        <>
          {t('authentication.newRetailerPrompt', 'New wholesale retailer?')}{' '}
          <Link to="/register" className="font-semibold text-red-500 dark:text-red-400 hover:text-red-400 dark:hover:text-red-300 hover:underline">
            {t('authentication.createRetailerLink', 'Create a retailer account')}
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {!error && sessionMessage && (
          <div
            role="status"
            className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
          >
            {sessionMessage}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('authentication.emailOrUsername', 'Email or Username')}
            </label>
            <input
              id="email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('authentication.emailOrUsernamePlaceholder', 'you@beveraflow.com or username')}
              required
              autoComplete="username"
              className={AUTH_INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {t('authentication.password', 'Password')}
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('authentication.passwordPlaceholder', 'Enter your password')}
                required
                autoComplete="current-password"
                className={`${AUTH_INPUT_CLASS} pr-16`}
              />
              <PasswordToggleButton
                visible={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                label={showPassword ? t('authentication.hidePassword', 'Hide password') : t('authentication.showPassword', 'Show password')}
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className={AUTH_PRIMARY_BTN_CLASS}>
            {loading && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            )}
            <span>{loading ? t('authentication.signingIn', 'Signing in...') : t('authentication.signInButton', 'Sign In')}</span>
          </button>
        </form>

        <div className="rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-white/10 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 space-y-2">
          <p className="leading-relaxed">
            {t('authentication.contactAdminResetNotice', 'Forgot your password? Please contact your administrator to reset your password.')}
          </p>
          <Link
            to="/reset-password"
            className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400 hover:text-red-500 dark:hover:text-red-300 hover:underline"
          >
            {t('authentication.haveResetCodePrompt', 'Already have a 6-digit admin reset code?')} {t('authentication.resetPasswordLink', 'Reset Password')} &rarr;
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}

export default Login;
