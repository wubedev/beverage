/**
 * User preference persistence (Language & Appearance Theme).
 *
 * Rules:
 * - Defaults: language = 'en' (English), theme = 'light' (Light mode).
 * - Per-user localStorage keys:
 *   - Authenticated user: beveraflow_lang_user_<id>, beveraflow_theme_user_<id>
 *   - Guest (unauthenticated): beveraflow_lang_guest, beveraflow_theme_guest
 * - Never overwrites an existing saved user preference with the default on login.
 */

export const SUPPORTED_LANGUAGES = ['en', 'am'];
export const SUPPORTED_THEMES = ['light', 'dark'];
export const DEFAULT_LANGUAGE = 'en';
export const DEFAULT_THEME = 'light';

export function normalizeLanguage(value) {
  return value === 'am' ? 'am' : 'en';
}

export function normalizeTheme(value) {
  return value === 'dark' ? 'dark' : 'light';
}

export function getPreferenceScope(user) {
  const uid = user?.user_id ?? user?.userId ?? null;
  return uid !== null && uid !== undefined && String(uid).trim() !== ''
    ? `user_${String(uid).trim()}`
    : 'guest';
}

export function getLanguageStorageKey(user = null) {
  return `beveraflow_lang_${getPreferenceScope(user)}`;
}

export function getThemeStorageKey(user = null) {
  return `beveraflow_theme_${getPreferenceScope(user)}`;
}

function safeGetItem(storage, key) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSetItem(storage, key, val) {
  try {
    storage?.setItem(key, val);
  } catch {
    // Ignore storage quota / restricted context errors
  }
}

export function loadLanguagePreference(user = null, storage = globalThis?.localStorage) {
  const raw = safeGetItem(storage, getLanguageStorageKey(user));
  if (raw && SUPPORTED_LANGUAGES.includes(raw)) return raw;
  return DEFAULT_LANGUAGE;
}

export function saveLanguagePreference(language, user = null, storage = globalThis?.localStorage) {
  const normalized = normalizeLanguage(language);
  safeSetItem(storage, getLanguageStorageKey(user), normalized);
  return normalized;
}

export function loadThemePreference(user = null, storage = globalThis?.localStorage) {
  const raw = safeGetItem(storage, getThemeStorageKey(user));
  if (raw && SUPPORTED_THEMES.includes(raw)) return raw;
  return DEFAULT_THEME;
}

export function saveThemePreference(theme, user = null, storage = globalThis?.localStorage) {
  const normalized = normalizeTheme(theme);
  safeSetItem(storage, getThemeStorageKey(user), normalized);
  return normalized;
}

export function applyThemeToDocument(theme, doc = globalThis?.document) {
  if (!doc?.documentElement) return;
  const normalized = normalizeTheme(theme);
  const root = doc.documentElement;
  root.classList.toggle('dark', normalized === 'dark');
  root.dataset.theme = normalized;
  root.style.colorScheme = normalized;
  const metaTheme = doc.querySelector?.('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', normalized === 'dark' ? '#0a0e1a' : '#f8fafc');
  }
}

export function applyLanguageToDocument(language, doc = globalThis?.document) {
  if (!doc?.documentElement) return;
  const normalized = normalizeLanguage(language);
  doc.documentElement.lang = normalized;
}
