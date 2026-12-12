import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AuthShell, { AUTH_PRIMARY_BTN_CLASS } from '../components/auth/AuthShell';

export default function ForgotPasswordPage() {
  const { t } = useTranslation();

  return (
    <AuthShell
      title={t('authentication.forgotTitle', 'Password Recovery')}
      subtitle={t('authentication.forgotSubtitle', 'Admin-managed password reset keeps your account secure.')}
      badgeText={t('authentication.forgotBadge', 'Admin-Managed Recovery')}
      backTo="/login"
      backLabel={t('authentication.backToSignIn', 'Back to Sign In')}
      footer={
        <>
          {t('authentication.rememberedPassword', 'Remembered your password?')}{' '}
          <Link to="/login" className="font-semibold text-red-500 dark:text-red-400 hover:underline">
            {t('authentication.backToSignIn', 'Back to Sign In')}
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3.5 text-sm text-amber-900 dark:text-amber-100 space-y-2">
          <p className="font-semibold text-amber-800 dark:text-amber-300">
            {t('authentication.contactAdminResetNotice', 'Forgot your password? Please contact your administrator to reset your password.')}
          </p>
          <p className="text-xs text-amber-800/90 dark:text-amber-100/85 leading-relaxed">
            {t('authentication.forgotDetail', 'Self-service password-reset emails are disabled. An authorized BeveraFlow administrator will verify your identity and generate a one-time 6-digit reset code for you.')}
          </p>
        </div>

        <ol className="rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-white/10 px-4 py-3 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
          <li>{t('authentication.forgotStep1', 'Contact a BeveraFlow administrator and share your registered email address.')}</li>
          <li>{t('authentication.forgotStep2', 'Obtain your one-time 6-digit reset code (valid for 20 minutes).')}</li>
          <li>{t('authentication.forgotStep3', 'Enter your email and reset code on the Reset Password page to set a new password.')}</li>
        </ol>

        <Link to="/reset-password" className={AUTH_PRIMARY_BTN_CLASS}>
          {t('authentication.enterCodeBtn', 'Enter 6-Digit Reset Code →')}
        </Link>

        <div className="pt-1 flex flex-col items-center gap-2 text-center">
          <Link
            to="/login"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white underline-offset-4 hover:underline"
          >
            {t('authentication.returnToSignIn', 'Return to Sign In')}
          </Link>
          <Link
            to="/verify-email"
            className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline-offset-4 hover:underline"
          >
            {t('authentication.verifyRegEmail', 'Verify registration email address')}
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
