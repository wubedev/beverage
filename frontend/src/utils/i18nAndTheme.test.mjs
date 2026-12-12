import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LANGUAGE,
  DEFAULT_THEME,
  getLanguageStorageKey,
  getThemeStorageKey,
  loadLanguagePreference,
  saveLanguagePreference,
  loadThemePreference,
  saveThemePreference,
  applyThemeToDocument,
  applyLanguageToDocument,
} from './preferences.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const srcRoot = path.resolve(__dirname, '..');
const enPath = path.join(srcRoot, 'i18n', 'locales', 'en.json');
const amPath = path.join(srcRoot, 'i18n', 'locales', 'am.json');

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
  };
}

function walkSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(js|jsx)$/.test(entry.name) && !/ProperPurchaseForm/.test(entry.name) && !entry.name.endsWith('.test.mjs')) {
      out.push(full);
    }
  }
  return out;
}

test('en.json and am.json have 100% recursive key parity, non-empty strings, and matching interpolations', () => {
  const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  const am = JSON.parse(fs.readFileSync(amPath, 'utf8'));
  const flatEn = flatten(en);
  const flatAm = flatten(am);

  const enKeys = Object.keys(flatEn).sort();
  const amKeys = Object.keys(flatAm).sort();

  assert.deepEqual(enKeys, amKeys, 'en.json and am.json must contain identical keys');
  assert.ok(enKeys.length >= 2000, `Expected full translation coverage (>=2000 keys), got ${enKeys.length}`);

  const placeholderRe = /\{\{([^}]+)\}\}/g;
  const ethiopicRe = /[\u1200-\u137F]/;
  let ethiopicCount = 0;

  for (const k of enKeys) {
    assert.equal(typeof flatEn[k], 'string', `en key ${k} must be a string`);
    assert.equal(typeof flatAm[k], 'string', `am key ${k} must be a string`);
    assert.ok(flatEn[k].trim().length > 0, `en key ${k} must not be empty`);
    assert.ok(flatAm[k].trim().length > 0, `am key ${k} must not be empty`);

    const enVars = [...flatEn[k].matchAll(placeholderRe)].map((m) => m[1]).sort();
    const amVars = [...flatAm[k].matchAll(placeholderRe)].map((m) => m[1]).sort();
    assert.deepEqual(amVars, enVars, `Interpolation mismatch on key "${k}"`);

    if (ethiopicRe.test(flatAm[k])) ethiopicCount++;
  }

  assert.ok(ethiopicCount > 1800, `Expected Ethiopic translations in am.json, got ${ethiopicCount}`);
});

test('All static t(...) translation keys used across frontend source exist in en.json and am.json', () => {
  const en = flatten(JSON.parse(fs.readFileSync(enPath, 'utf8')));
  const am = flatten(JSON.parse(fs.readFileSync(amPath, 'utf8')));

  const files = walkSourceFiles(srcRoot);
  const staticKeyRe = /(?:^|[^A-Za-z0-9_$.])t\(\s*['"]([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)['"]/g;
  const missingInEn = [];
  const missingInAm = [];

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = staticKeyRe.exec(src)) !== null) {
      const key = m[1];
      if (!(key in en)) missingInEn.push(`${path.relative(srcRoot, file)} -> ${key}`);
      if (!(key in am)) missingInAm.push(`${path.relative(srcRoot, file)} -> ${key}`);
    }
  }

  assert.deepEqual(missingInEn, [], `Missing keys in en.json: ${missingInEn.slice(0, 10).join(', ')}`);
  assert.deepEqual(missingInAm, [], `Missing keys in am.json: ${missingInAm.slice(0, 10).join(', ')}`);
});

test('preferences.js enforces en & light defaults, isolates per-user vs guest storage, and never overwrites saved preferences on login', () => {
  assert.equal(DEFAULT_LANGUAGE, 'en');
  assert.equal(DEFAULT_THEME, 'light');

  const storage = createMemoryStorage();
  assert.equal(loadLanguagePreference(null, storage), 'en');
  assert.equal(loadThemePreference(null, storage), 'light');

  saveLanguagePreference('am', null, storage);
  saveThemePreference('dark', null, storage);
  assert.equal(getLanguageStorageKey(null), 'beveraflow_lang_guest');
  assert.equal(getThemeStorageKey(null), 'beveraflow_theme_guest');
  assert.equal(loadLanguagePreference(null, storage), 'am');
  assert.equal(loadThemePreference(null, storage), 'dark');

  const adminUser = { user_id: 42, role: 'admin' };
  const staffUser = { user_id: 99, role: 'staff' };
  assert.equal(getLanguageStorageKey(adminUser), 'beveraflow_lang_user_42');
  assert.equal(getThemeStorageKey(adminUser), 'beveraflow_theme_user_42');

  // New authenticated user starts at defaults until saved
  assert.equal(loadLanguagePreference(adminUser, storage), 'en');
  assert.equal(loadThemePreference(adminUser, storage), 'light');

  // Admin saves Amharic + Light; Staff saves English + Dark
  saveLanguagePreference('am', adminUser, storage);
  saveThemePreference('light', adminUser, storage);
  saveLanguagePreference('en', staffUser, storage);
  saveThemePreference('dark', staffUser, storage);

  // Loading on subsequent logins restores saved choices intact
  assert.equal(loadLanguagePreference(adminUser, storage), 'am');
  assert.equal(loadThemePreference(adminUser, storage), 'light');
  assert.equal(loadLanguagePreference(staffUser, storage), 'en');
  assert.equal(loadThemePreference(staffUser, storage), 'dark');
});

test('Document helpers toggle dark class, data-theme, colorScheme, theme-color meta, and html lang', () => {
  const classes = new Set();
  let metaThemeColor = '#f8fafc';
  const mockDoc = {
    documentElement: {
      lang: 'en',
      dataset: {},
      style: {},
      classList: {
        toggle(cls, force) {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
      },
    },
    querySelector(sel) {
      if (sel === 'meta[name="theme-color"]') {
        return { setAttribute: (_attr, v) => { metaThemeColor = v; } };
      }
      return null;
    },
  };

  applyThemeToDocument('dark', mockDoc);
  assert.ok(classes.has('dark'));
  assert.equal(mockDoc.documentElement.dataset.theme, 'dark');
  assert.equal(mockDoc.documentElement.style.colorScheme, 'dark');
  assert.equal(metaThemeColor, '#0a0e1a');

  applyThemeToDocument('light', mockDoc);
  assert.ok(!classes.has('dark'));
  assert.equal(mockDoc.documentElement.dataset.theme, 'light');
  assert.equal(mockDoc.documentElement.style.colorScheme, 'light');
  assert.equal(metaThemeColor, '#f8fafc');

  applyLanguageToDocument('am', mockDoc);
  assert.equal(mockDoc.documentElement.lang, 'am');
});

test('Active frontend source files retain BeveraFlow branding with zero old-brand regressions', () => {
  const legacyBrandRe = new RegExp(`wube${'\\s+'}beverage`, 'i');
  const files = walkSourceFiles(srcRoot);
  const indexHtml = fs.readFileSync(path.resolve(srcRoot, '..', 'index.html'), 'utf8');
  assert.ok(!legacyBrandRe.test(indexHtml), 'index.html must not contain legacy brand');
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!legacyBrandRe.test(src), `Unexpected legacy brand reference in ${path.relative(srcRoot, file)}`);
  }
});
