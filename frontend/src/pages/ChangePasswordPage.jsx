import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { changePasswordApi } from '../services/auth.service';
import { getDashboardPath, getRoleLabel } from '../utils/roleUtils';
import LanguageThemeControls from '../components/common/LanguageThemeControls';

export default function ChangePasswordPage() {
  const { t } = useTranslation();
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const forced = Boolean(user?.must_change_password);
  const destination = getDashboardPath(user?.role);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSaving(true);
    try {
      const result = await changePasswordApi({
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (!result?.success || !result?.data?.token || !result?.data?.user) {
        setError(result?.message || 'Could not update password.');
        return;
      }

      login(result.data.token, result.data.user);
      setSuccess('Password updated. Redirecting to your workspace...');
      setTimeout(() => {
        navigate(getDashboardPath(result.data.user.role), { replace: true });
      }, 400);
    } catch {
      setError('Network error while updating password. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0a0e1a] px-4 py-8 transition-colors">
      <div className="max-w-md w-full space-y-4">
        <div className="flex justify-end">
          <LanguageThemeControls compact />
        </div>
        <div className="text-center mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {forced ? t('authentication.changePwTitle', 'Password Update Required') : t('navigation.changePassword', 'Change Password')}
          </h1>
          <p className="text-slate-600 dark:text-slate-400 mt-2 text-sm">
            {user?.full_name || user?.username || user?.email} ({t(`roles.${user?.role}`, getRoleLabel(user?.role))})
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl dark:shadow-2xl backdrop-blur-sm p-6 sm:p-8 space-y-5">
          {forced ? (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs sm:text-sm leading-relaxed">
              {t('authentication.changePwSubtitle', 'Your account currently uses a temporary or reset password. Set a personal password (at least 8 characters) before accessing the system.')}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 text-xs sm:text-sm">
              {t('authentication.changePwSubtitle', 'Updating your password rotates your session token and invalidates older active sessions.')}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-sm">
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="current-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t('authentication.currentPassword', 'Current / Temporary Password')}
              </label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder={t('authentication.currentPassword', 'Enter current password')}
                className="auth-input w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-white/10 rounded-lg px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-red-500 min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t('authentication.newPassword', 'New Password')}
              </label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder={t('authentication.reqMinLength', 'At least 8 characters')}
                className="auth-input w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-white/10 rounded-lg px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-red-500 min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t('authentication.confirmNewPassword', 'Confirm New Password')}
              </label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder={t('authentication.confirmNewPassword', 'Re-enter new password')}
                className="auth-input w-full bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-white/10 rounded-lg px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-red-500 min-h-[44px]"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 bg-red-600 hover:bg-red-500 text-white rounded-lg font-medium transition min-h-[44px] disabled:opacity-50 keep-white"
            >
              {saving ? t('authentication.updatingPassword', 'Updating Password...') : t('authentication.updatePasswordBtn', 'Save New Password')}
            </button>
          </form>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-sm">
            {!forced ? (
              <button
                type="button"
                onClick={() => navigate(destination)}
                className="text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition min-h-[44px] px-2"
              >
                ← {t('common.backToHome', 'Back to Workspace')}
              </button>
            ) : (
              <span className="text-xs text-slate-500">{t('authentication.changePwTitle', 'Required on first login')}</span>
            )}
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
              className="text-red-600 dark:text-red-400 hover:text-red-500 dark:hover:text-red-300 font-medium transition min-h-[44px] px-2"
            >
              {t('navigation.signOut', 'Sign Out')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
