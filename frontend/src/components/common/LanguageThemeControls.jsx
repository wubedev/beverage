import { useTranslation } from 'react-i18next';
import { usePreferences } from '../../context/PreferencesContext';

/**
 * Compact, accessible Language (English / አማርኛ) and Theme (Light / Dark) controls.
 * Designed to fit cleanly in Header, AdminLayout sidebar/mobile bar, and AuthShell.
 */
export default function LanguageThemeControls({ compact = false, className = '' }) {
  const { t } = useTranslation();
  const { language, setLanguage, theme, setTheme } = usePreferences();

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
