import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { getCanonicalHomePath, APP_BRAND_NAME, APP_BRAND_TAGLINE } from '../utils/roleUtils';
import LanguageThemeControls from '../components/common/LanguageThemeControls';

function Err() {
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const homePath = getCanonicalHomePath(user, isAuthenticated);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0a0e1a] text-slate-900 dark:text-slate-100 px-4 py-8 gap-4">
      <LanguageThemeControls compact />
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0f172a]/90 p-8 text-center shadow-2xl">
        <Link
          to={homePath}
          className="inline-block text-xs font-semibold uppercase tracking-[0.2em] text-red-500 dark:text-red-400 hover:text-red-400 dark:hover:text-red-300 transition-colors mb-1"
        >
          {APP_BRAND_NAME}
        </Link>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">{t('common.tagline', APP_BRAND_TAGLINE)}</p>
        <h1 className="text-6xl font-extrabold text-slate-300 dark:text-white/20 mb-2">{t('errors.notFoundCode', '404')}</h1>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">{t('errors.notFoundTitle', 'Page Not Found')}</h2>
        <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">
          {t('errors.notFoundDesc', 'The page you are looking for does not exist or may have moved.')}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to={homePath}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-gradient-to-r from-red-600 to-amber-500 text-white text-sm font-semibold hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-amber-400 keep-white"
          >
            {t('common.backToHome', 'Go Home')}
          </Link>
          <Link
            to="/products"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/30"
          >
            {t('errors.browseProducts', 'Browse Products')}
          </Link>
        </div>
      </div>
    </main>
  );
}

export default Err;
