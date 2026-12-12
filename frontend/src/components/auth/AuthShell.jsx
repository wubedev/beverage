import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getCanonicalHomePath, APP_BRAND_NAME, APP_BRAND_TAGLINE } from '../../utils/roleUtils';
import LanguageThemeControls from '../common/LanguageThemeControls';

/**
 * Shared SaaS layout shell for BeveraFlow authentication pages
 * (Login, Retailer Registration, Forgot Password, Reset Password)
 * aligned with Light (default) and Dark (#0a0e1a / #0f172a) themes.
 */
export default function AuthShell({
  title,
  subtitle,
  backTo = '/',
  backLabel = 'Back to Store',
  children,
  footer,
  badgeText = 'BeveraFlow Portal',
}) {
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const homePath = getCanonicalHomePath(user, isAuthenticated);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0a0e1a] dark:bg-gradient-to-br dark:from-[#0a0e1a] dark:via-[#0f172a] dark:to-[#080d1a] text-slate-900 dark:text-slate-100 flex flex-col justify-center py-6 px-4 sm:px-6 lg:px-8 relative overflow-hidden transition-colors">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(220,38,38,0.08),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(148,163,184,0.08),transparent_55%)]"
      />

      <div className="max-w-5xl w-full mx-auto relative z-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            to={backTo}
            className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white bg-white dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800/90 border border-slate-200 dark:border-white/10 shadow-sm transition-all min-h-[44px]"
          >
            <svg className="w-4 h-4 text-red-500 dark:text-red-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
            </svg>
            <span>{backLabel}</span>
          </Link>

          <div className="flex items-center gap-2.5 flex-wrap">
            <LanguageThemeControls compact />
            <Link to={homePath} className="lg:hidden inline-flex items-center gap-2 text-slate-900 dark:text-white font-bold tracking-tight group">
              <span className="h-9 w-9 rounded-xl bg-red-600 group-hover:bg-red-500 text-white flex items-center justify-center border border-white/15 shadow-sm transition-colors keep-white">
                <BeveraFlowMark className="w-5 h-5" />
              </span>
              <span className="text-base font-bold text-slate-900 dark:text-white group-hover:text-red-600 dark:group-hover:text-red-300 transition-colors">{APP_BRAND_NAME}</span>
            </Link>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900/85 backdrop-blur-xl rounded-2xl shadow-xl dark:shadow-2xl shadow-slate-200/70 dark:shadow-black/50 border border-slate-200 dark:border-white/10 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Desktop Brand Showcase Rail */}
          <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-gradient-to-br from-slate-100 via-white to-slate-50 dark:from-slate-950 dark:via-[#0f172a] dark:to-slate-900 border-r border-slate-200 dark:border-white/10 text-slate-900 dark:text-white p-8 xl:p-10 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-14 -top-14 h-56 w-56 rounded-full bg-red-600/10 dark:bg-red-600/15 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-12 bottom-10 h-44 w-44 rounded-full bg-slate-400/15 dark:bg-slate-500/10 blur-2xl"
            />

            <div className="relative z-10 space-y-6">
              <Link to={homePath} className="inline-flex items-center gap-3 group">
                <span className="h-11 w-11 rounded-xl bg-red-600/15 dark:bg-red-600/20 border border-red-500/30 flex items-center justify-center shadow-inner group-hover:bg-red-600/25 transition-colors">
                  <BeveraFlowMark className="w-6 h-6 text-red-600 dark:text-red-400" />
                </span>
                <div>
                  <p className="text-lg font-bold tracking-tight text-slate-900 dark:text-white group-hover:text-red-600 dark:group-hover:text-red-300 transition-colors">{APP_BRAND_NAME}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t('common.tagline', APP_BRAND_TAGLINE)}</p>
                </div>
              </Link>

              <div className="pt-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 dark:bg-red-500/15 border border-red-500/30 px-3 py-1 text-xs font-medium text-red-700 dark:text-red-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  {badgeText}
                </span>
                <h2 className="mt-4 text-2xl font-bold leading-snug text-slate-900 dark:text-white">
                  {t('authentication.heroHeading', 'Reliable beverage logistics from hub to shelf.')}
                </h2>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {t('authentication.heroDescription', 'Manage wholesale crate orders, FEFO batch inventory, company dispatch routes, and verified settlements in one workspace.')}
                </p>
              </div>
            </div>

            {/* Restrained Beverage Distribution SVG Artwork */}
            <div className="relative z-10 my-6">
              <DistributionArtwork />
            </div>

            <div className="relative z-10 pt-4 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t('navigation.hubLocation', 'Qebele 02 Distribution Hub • Ethiopia')}</span>
              <span>{t('authentication.roleProtectedAccess', 'Role-Protected Access')}</span>
            </div>
          </aside>

          {/* Main Form Panel */}
          <main className="lg:col-span-7 bg-white dark:bg-[#0f172a]/70 p-6 sm:p-8 xl:p-10 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto">
              <div className="mb-6">
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {title}
                </h1>
                {subtitle && (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {subtitle}
                  </p>
                )}
              </div>

              {children}

              {footer && (
                <div className="mt-6 pt-5 border-t border-slate-200 dark:border-white/10 text-center text-sm text-slate-600 dark:text-slate-400">
                  {footer}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

export function PasswordToggleButton({ visible, onToggle, label }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={visible}
      className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/40"
    >
      {visible ? t('authentication.hide', 'Hide') : t('authentication.show', 'Show')}
    </button>
  );
}

export const AUTH_INPUT_CLASS =
  'auth-input w-full rounded-xl bg-slate-50 dark:bg-slate-950/75 border border-slate-300 dark:border-white/15 px-4 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-inner focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/25 transition-all min-h-[44px]';

export const AUTH_PRIMARY_BTN_CLASS =
  'w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-semibold py-2.5 px-4 text-sm shadow-lg shadow-red-600/25 dark:shadow-red-950/40 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-slate-900 transition-all min-h-[44px] disabled:opacity-60 disabled:cursor-not-allowed keep-white';

function BeveraFlowMark({ className = 'w-6 h-6' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M9 3h6v2.2l1.6 2.3A3 3 0 0 1 17 9.2V19a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9.2a3 3 0 0 1 .4-1.7L9 5.2V3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M7.2 13.5c1.8-.9 3.1.8 4.8.3 1.7-.5 3-1.4 4.8-.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DistributionArtwork() {
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 p-4 backdrop-blur-sm">
      <svg
        viewBox="0 0 320 110"
        fill="none"
        className="w-full h-auto"
        role="img"
        aria-label="Beverage crate supply illustration"
      >
        <rect x="8" y="14" width="64" height="82" rx="10" fill="#1e293b" fillOpacity="0.8" stroke="#64748b" strokeOpacity="0.4" />
        <path d="M34 26h12v6l4 6v42H30V38l4-6v-6Z" stroke="#cbd5e1" strokeWidth="2" strokeLinejoin="round" />
        <path d="M31 55h18" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />

        <path d="M84 55h46" stroke="#64748b" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" />
        <circle cx="107" cy="55" r="4" fill="#ef4444" />

        <rect x="142" y="22" width="76" height="66" rx="10" fill="#0f172a" fillOpacity="0.85" stroke="#475569" strokeOpacity="0.5" />
        <rect x="154" y="34" width="22" height="18" rx="4" fill="#dc2626" fillOpacity="0.75" />
        <rect x="182" y="34" width="22" height="18" rx="4" fill="#334155" fillOpacity="0.9" />
        <rect x="154" y="58" width="22" height="18" rx="4" fill="#334155" fillOpacity="0.9" />
        <rect x="182" y="58" width="22" height="18" rx="4" fill="#dc2626" fillOpacity="0.75" />

        <path d="M228 55h28" stroke="#64748b" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" />

        <rect x="264" y="30" width="48" height="50" rx="10" fill="#1e293b" fillOpacity="0.8" stroke="#475569" strokeOpacity="0.5" />
        <path d="M278 55l7 7 14-15" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
