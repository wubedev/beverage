import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from './AuthContext';
import {
  DEFAULT_LANGUAGE,
  DEFAULT_THEME,
  loadLanguagePreference,
  saveLanguagePreference,
  loadThemePreference,
  saveThemePreference,
  applyLanguageToDocument,
  applyThemeToDocument,
  normalizeLanguage,
  normalizeTheme,
} from '../utils/preferences';

const PreferencesContext = createContext(null);

export function PreferencesProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const { i18n } = useTranslation();
  const activeUser = isAuthenticated ? user : null;
  const activeScopeId = activeUser?.user_id ?? activeUser?.userId ?? 'guest';

  const [language, setLanguageState] = useState(() => loadLanguagePreference(activeUser));
  const [theme, setThemeState] = useState(() => loadThemePreference(activeUser));
  const prevScopeRef = useRef(activeScopeId);

  // Sync saved preferences whenever user logs in, logs out, or switches accounts.
  // Never overwrites an existing saved preference with the default value.
  useEffect(() => {
    const savedLang = loadLanguagePreference(activeUser);
    const savedTheme = loadThemePreference(activeUser);
    setLanguageState(savedLang);
    setThemeState(savedTheme);
    prevScopeRef.current = activeScopeId;
  }, [activeScopeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply language immediately without full-page reload
  useEffect(() => {
    const normLang = normalizeLanguage(language || DEFAULT_LANGUAGE);
    if (i18n.language !== normLang) {
      i18n.changeLanguage(normLang);
    }
    applyLanguageToDocument(normLang);
  }, [language, i18n]);

  // Apply theme immediately without full-page reload
  useEffect(() => {
    const normTheme = normalizeTheme(theme || DEFAULT_THEME);
    applyThemeToDocument(normTheme);
  }, [theme]);

  const setLanguage = useCallback(
    (nextLang) => {
      const saved = saveLanguagePreference(nextLang, activeUser);
      setLanguageState(saved);
    },
    [activeUser]
  );

  const setTheme = useCallback(
    (nextTheme) => {
      const saved = saveThemePreference(nextTheme, activeUser);
      setThemeState(saved);
    },
    [activeUser]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  return (
    <PreferencesContext.Provider
      value={{
        language,
        setLanguage,
        theme,
        setTheme,
        toggleTheme,
        isDark: theme === 'dark',
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
