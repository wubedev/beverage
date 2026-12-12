import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function BackButton({ fallbackTo, className = '' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const getFallback = () => {
    if (fallbackTo) return fallbackTo;
    if (pathname.match(/^\/admin\/products\/(new|\d+\/edit)$/)) return '/admin/products';
    if (pathname.match(/^\/admin\/(sales|purchases|retailers|products|users|pos|stock|expenses|withdrawals|reports|deliveries|damages|brands|categories|suppliers|assistant)$/)) return '/admin';
    return '/admin';
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(getFallback());
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label={t('common.goBack', 'Go back')}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-all group ${className}`}
    >
      <svg className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
      </svg>
      <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
    </button>
  );
}
