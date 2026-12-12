import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_BRAND_NAME,
  APP_BRAND_TAGLINE,
  getCanonicalHomePath,
} from './roleUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '../..');
const frontendSrc = path.resolve(__dirname, '..');

test('Brand constants match BeveraFlow and Smarter Beverage Distribution', () => {
  assert.equal(APP_BRAND_NAME, 'BeveraFlow');
  assert.equal(APP_BRAND_TAGLINE, 'Smarter Beverage Distribution');
});

test('getCanonicalHomePath resolves role-aware canonical home without sending users to unauthorized routes', () => {
  assert.equal(getCanonicalHomePath(null, false), '/');
  assert.equal(getCanonicalHomePath(undefined, false), '/');
  assert.equal(getCanonicalHomePath({ role: 'admin' }, false), '/');
  assert.equal(getCanonicalHomePath({ role: 'admin' }, true), '/admin');
  assert.equal(getCanonicalHomePath({ role: 'manager' }, true), '/admin');
  assert.equal(getCanonicalHomePath({ role: 'staff' }, true), '/admin/pos');
  assert.equal(getCanonicalHomePath({ role: 'retailer' }, true), '/products');
  assert.equal(getCanonicalHomePath({ role: 'driver' }, true), '/driver/dashboard');
  assert.equal(getCanonicalHomePath({ role: 'customer' }, true), '/');
  assert.equal(getCanonicalHomePath({ role: 'admin', must_change_password: true }, true), '/change-password');
});

test('Core HTML, PWA manifest, layouts, and error pages display BeveraFlow branding and clickable React Router home links', () => {
  const indexHtml = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf8');
  const manifest = fs.readFileSync(path.join(frontendRoot, 'public/manifest.webmanifest'), 'utf8');
  const offlineHtml = fs.readFileSync(path.join(frontendRoot, 'public/offline.html'), 'utf8');

  assert.match(indexHtml, /<title>BeveraFlow — Smarter Beverage Distribution<\/title>/);
  assert.match(manifest, /"name": "BeveraFlow"/);
  assert.match(offlineHtml, /<title>Offline — BeveraFlow<\/title>/);

  for (const rel of [
    'components/layout/Header.jsx',
    'components/layout/Footer.jsx',
    'components/layout/AdminLayout.jsx',
    'components/auth/AuthShell.jsx',
    'pages/Err.jsx',
    'pages/Unauthorized.jsx',
  ]) {
    const src = fs.readFileSync(path.join(frontendSrc, rel), 'utf8');
    assert.match(src, /getCanonicalHomePath/, `${rel} must route logos via getCanonicalHomePath`);
    assert.match(src, /<Link[\s\S]*?to=\{/, `${rel} must use React Router <Link>`);
    assert.doesNotMatch(src, /Wube Beverage/i, `${rel} must not contain old brand name`);
  }

  // Ensure AdminLayout has clickable Link on BOTH desktop sidebar and mobile top bar
  const adminLayoutSrc = fs.readFileSync(path.join(frontendSrc, 'components/layout/AdminLayout.jsx'), 'utf8');
  const linkMatches = adminLayoutSrc.match(/to=\{homePath\}/g) || [];
  assert.equal(linkMatches.length, 2, 'AdminLayout must link both sidebar and mobile top bar logos to homePath');
});

test('Zero visible "Wube Beverage" references remain across frontend/src, index.html, and public', () => {
  const rootsToScan = [
    path.join(frontendRoot, 'index.html'),
    path.join(frontendRoot, 'public'),
    frontendSrc,
  ];
  const stack = [...rootsToScan];
  const hits = [];

  while (stack.length > 0) {
    const cur = stack.pop();
    const stat = fs.statSync(cur);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(cur)) {
        stack.push(path.join(cur, entry));
      }
    } else if (/\.(jsx?|mjs|html|webmanifest|css)$/i.test(cur)) {
      if (path.basename(cur) === 'brandingAndNav.test.mjs') continue;
      const content = fs.readFileSync(cur, 'utf8');
      if (/wube beverage/i.test(content)) {
        hits.push(path.relative(frontendRoot, cur));
      }
    }
  }

  assert.deepEqual(hits, []);
});
