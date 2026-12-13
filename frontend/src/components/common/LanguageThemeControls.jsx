import { useTranslation } from 'react-i18next';
import { usePreferences } from '../../context/PreferencesContext';

/**
 * Compact, accessible Language (English / አማርኛ) and Theme (Light / Dark) controls.
 * Designed to fit cleanly in Header, AdminLayout sidebar/mobile bar, and AuthShell.
 */
export default function LanguageThemeControls({ compact = false, variant = 'pill', className = '' }) {
  const { t } = useTranslation();
  const { language, setLanguage, theme, setTheme } = usePreferences();

  if (variant === 'sidebar' || variant === 'sheet') {
    const isAmharic = language === 'am';
    const isDark = theme === 'dark';
    const isSheet = variant === 'sheet';
    const buttonClasses = isSheet
      ? 'group w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/40'
      : 'group w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[40px] rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/40';
    const iconClasses = isSheet
      ? 'w-4 h-4 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white shrink-0'
      : 'w-4 h-4 text-slate-400 group-hover:text-white shrink-0';
    const badgeClasses = isSheet
      ? 'text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 shrink-0'
      : 'text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white/10 text-slate-200 shrink-0';

    return (
      <div className={`space-y-1 ${className}`} data-testid="language-theme-controls">
        <button
          type="button"
          onClick={() => setLanguage(isAmharic ? 'en' : 'am')}
          aria-label={t('settings.languageLabel')}
          title={t('settings.languageLabel')}
          data-testid="sidebar-lang-toggle"
          className={buttonClasses}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <svg
              className={iconClasses}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.8"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.5 21l5.25-11.25L21 21m-9-3h7.5M3 5.621a48.474 48.474 0 016-.371m0 0c1.12 0 2.233.038 3.334.114M9 5.25V3m3.334 2.364C11.176 10.658 7.69 15.08 3 17.502m9.334-12.138c.896.061 1.785.147 2.666.257m-4.589 8.495a18.023 18.023 0 01-3.827-5.802"
              />
            </svg>
            <span className="truncate">English / አማርኛ</span>
          </span>
          <span className={badgeClasses}>
            {isAmharic ? 'አማ' : 'EN'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label={isDark ? t('settings.lightMode') : t('settings.darkMode')}
          title={isDark ? t('settings.lightMode') : t('settings.darkMode')}
          data-testid="sidebar-theme-toggle"
          className={buttonClasses}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {isDark ? (
              <svg
                className={iconClasses}
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.8"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z"
                />
              </svg>
            ) : (
              <svg
                className={iconClasses}
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.8"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z"
                />
              </svg>
            )}
            <span className="truncate">{t('settings.themeSwitch')}</span>
          </span>
          <span className={badgeClasses}>
            {isDark ? t('settings.dark') : t('settings.light')}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-1.5 sm:gap-2 flex-wrap ${className}`}
      data-testid="language-theme-controls"
    >
      {/* Language Selector: English / አማርኛ */}
      <label className="sr-only" htmlFor={compact ? 'lang-select-compact' : 'lang-select-main'}>
        {t('settings.languageLabel')}
      </label>
      <div
        role="group"
        aria-label={t('settings.languageLabel')}
        className="inline-flex items-center rounded-xl border border-slate-300 dark:border-white/15 bg-slate-100/90 dark:bg-slate-800/80 p-0.5 shadow-sm"
      >
        <button
          type="button"
          onClick={() => setLanguage('en')}
          aria-pressed={language === 'en'}
          data-testid="lang-btn-en"
          className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-all min-h-[32px] whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-red-500/50 ${
            language === 'en'
              ? 'bg-red-600 text-white shadow-sm keep-white'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          English
        </button>
        <button
          type="button"
          onClick={() => setLanguage('am')}
          aria-pressed={language === 'am'}
          data-testid="lang-btn-am"
          className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-all min-h-[32px] whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-red-500/50 ${
            language === 'am'
              ? 'bg-red-600 text-white shadow-sm keep-white'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          አማርኛ
        </button>
      </div>

      {/* Theme Selector: Light / Dark */}
      <div
        role="group"
        aria-label={t('settings.themeLabel')}
        className="inline-flex items-center rounded-xl border border-slate-300 dark:border-white/15 bg-slate-100/90 dark:bg-slate-800/80 p-0.5 shadow-sm"
      >
        <button
          type="button"
          onClick={() => setTheme('light')}
          aria-pressed={theme === 'light'}
          data-testid="theme-btn-light"
          title={t('settings.lightMode')}
          className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-all min-h-[32px] whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-red-500/50 ${
            theme === 'light'
              ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <span aria-hidden="true">☀️</span>
          {!compact && <span>{t('settings.light')}</span>}
        </button>
        <button
          type="button"
          onClick={() => setTheme('dark')}
          aria-pressed={theme === 'dark'}
          data-testid="theme-btn-dark"
          title={t('settings.darkMode')}
          className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-all min-h-[32px] whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-red-500/50 ${
            theme === 'dark'
              ? 'bg-slate-900 text-white shadow-sm border border-white/15 keep-white'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          <span aria-hidden="true">🌙</span>
          {!compact && <span>{t('settings.dark')}</span>}
        </button>
      </div>
    </div>
  );
}
