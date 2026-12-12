import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addToGuestCart,
  clearGuestCart,
  getGuestCart,
  sanitizePostLoginRedirect,
  syncGuestCartToServer,
} from './guestCart.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendSrc = path.resolve(__dirname, '..');

test('Frontend routes, Header, and ProductsPage permit all 5 authenticated roles to buy without retailer-only rejection', () => {
  const appSrc = fs.readFileSync(path.join(frontendSrc, 'App.jsx'), 'utf8');
  const headerSrc = fs.readFileSync(path.join(frontendSrc, 'components/layout/Header.jsx'), 'utf8');
  const productsSrc = fs.readFileSync(path.join(frontendSrc, 'pages/ProductsPage.jsx'), 'utf8');
  const cardSrc = fs.readFileSync(path.join(frontendSrc, 'components/product/ProductCard.jsx'), 'utf8');
  const privateRouteSrc = fs.readFileSync(path.join(frontendSrc, 'components/PrivateRoute.jsx'), 'utf8');
  const loginSrc = fs.readFileSync(path.join(frontendSrc, 'pages/Login.jsx'), 'utf8');

  for (const role of ['admin', 'manager', 'staff', 'retailer', 'driver']) {
    assert.match(appSrc, new RegExp(role));
  }
  assert.doesNotMatch(productsSrc, /user\?\.role !== ['"]retailer['"]/);
  assert.doesNotMatch(headerSrc, /user\.role === ['"]retailer['"]/);
  assert.match(productsSrc, /Add to Cart|onAddToCart/);
  assert.match(cardSrc, /Buy Now/);
  assert.match(cardSrc, /Add to Cart/);
  assert.match(privateRouteSrc, /\/login\?redirect=/);
  assert.match(loginSrc, /syncGuestCartToServer/);
  assert.match(loginSrc, /sanitizePostLoginRedirect/);
});

test('Guest cart preservation & safe post-login redirect work cleanly', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  assert.equal(sanitizePostLoginRedirect('/checkout'), '/checkout');
  assert.equal(sanitizePostLoginRedirect('/cart'), '/cart');
  assert.equal(sanitizePostLoginRedirect('https://evil.example/checkout'), '');
  assert.equal(sanitizePostLoginRedirect('//evil.example'), '');
  assert.equal(sanitizePostLoginRedirect('/login'), '');

  clearGuestCart();
  addToGuestCart({ product_id: 10, name: 'Coca-Cola' }, 2);
  addToGuestCart({ product_id: 10, name: 'Coca-Cola' }, 1);
  addToGuestCart({ product_id: 12, name: 'Dega Water', size: '0.5L' }, 1);

  const saved = getGuestCart();
  assert.equal(saved.length, 2);
  assert.equal(saved[0].quantity, 3);
  assert.equal(saved[1].expected_size, '0.5L');

  const syncedCalls = [];
  const res = await syncGuestCartToServer(async (payload) => {
    syncedCalls.push(payload);
    return { success: true };
  });
  assert.equal(res.syncedIds.length, 2);
  assert.equal(res.failedCount, 0);
  assert.equal(syncedCalls.length, 2);
  assert.equal(getGuestCart().length, 0);

  delete globalThis.localStorage;
});
