import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CATALOGUE_CACHE_TTL_MS,
  clearCatalogueCache,
  fetchPublicCatalogue,
  getCatalogueSnapshot,
  subscribeCatalogue,
  triggerNetworkRefresh,
} from './catalogueCache.js';
import {
  readStoredReduceAnimation,
  writeStoredReduceAnimation,
} from '../hooks/useReducedMotion.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendSrc = path.resolve(__dirname, '..');

test('catalogueCache deduplicates concurrent requests and enforces 60s TTL + SWR updates', async () => {
  clearCatalogueCache();
  let tNow = 10_000;
  let productCalls = 0;
  let catCalls = 0;

  let resolveProd;
  const prodGate = new Promise((r) => { resolveProd = r; });

  const mockFetchProducts = async () => {
    productCalls += 1;
    if (productCalls === 1) return prodGate;
    return { success: true, data: [{ product_id: 5, name: 'Pepsi', unit_price: 550, in_stock: true }] };
  };
  const mockFetchCategories = async () => {
    catCalls += 1;
    return { success: true, data: [{ category_id: 1, name: 'Soft Drinks', is_active: true }] };
  };

  // 1. Concurrent callers share the single in-flight request
  const p1 = fetchPublicCatalogue({ now: () => tNow, fetchProducts: mockFetchProducts, fetchCategories: mockFetchCategories });
  const p2 = fetchPublicCatalogue({ now: () => tNow, fetchProducts: mockFetchProducts, fetchCategories: mockFetchCategories });
  assert.equal(productCalls, 1);
  assert.equal(catCalls, 1);

  resolveProd({ success: true, data: [{ product_id: 5, name: 'Pepsi', unit_price: 500, in_stock: false }] });
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.products[0].unit_price, 500);
  assert.equal(r2.products[0].unit_price, 500);
  assert.equal(getCatalogueSnapshot(tNow).hasData, true);

  // 2. Within 60s window: returns cached data and replaces price/stock after background SWR completes
  tNow += 25_000;
  let notified = 0;
  const unsub = subscribeCatalogue(() => { notified += 1; });
  const cachedRes = await fetchPublicCatalogue({
    now: () => tNow,
    fetchProducts: mockFetchProducts,
    fetchCategories: mockFetchCategories,
  });
  assert.equal(cachedRes.fromCache, true);
  assert.equal(cachedRes.products[0].unit_price, 500);

  // Allow background SWR microtask to complete
  await new Promise((r) => setTimeout(r, 15));
  unsub();
  assert.ok(notified >= 1);
  const refreshed = getCatalogueSnapshot(tNow);
  assert.equal(refreshed.products[0].unit_price, 550);
  assert.equal(refreshed.products[0].in_stock, true);

  // 3. Past 60s TTL limit: snapshot is expired
  assert.equal(getCatalogueSnapshot(tNow + CATALOGUE_CACHE_TTL_MS).hasData, false);
  clearCatalogueCache();
});

test('catalogueCache surfaces errors and allows recovery via triggerNetworkRefresh retry', async () => {
  clearCatalogueCache();
  await assert.rejects(
    () => triggerNetworkRefresh({
      fetchProducts: async () => ({ success: false, message: 'Catalogue down' }),
      fetchCategories: async () => ({ success: true, data: [] }),
    }),
    /Catalogue down/
  );

  const ok = await triggerNetworkRefresh({
    fetchProducts: async () => ({ success: true, data: [{ product_id: 1, name: 'Dega', unit_price: 220 }] }),
    fetchCategories: async () => ({ success: true, data: [{ category_id: 2, name: 'Water', is_active: true }] }),
  });
  assert.equal(ok.products.length, 1);
  clearCatalogueCache();
});

test('Reduce animation preference handles throwing localStorage safely and layout scope guards hold', () => {
  const throwingStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
  };
  assert.equal(readStoredReduceAnimation(throwingStorage), false);
  assert.doesNotThrow(() => writeStoredReduceAnimation(true, throwingStorage));

  const mem = new Map();
  const okStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
  };
  writeStoredReduceAnimation(true, okStorage);
  assert.equal(readStoredReduceAnimation(okStorage), true);

  const mainLayout = fs.readFileSync(path.join(frontendSrc, 'components/layout/MainLayout.jsx'), 'utf8');
  const adminLayout = fs.readFileSync(path.join(frontendSrc, 'components/layout/AdminLayout.jsx'), 'utf8');
  const homePage = fs.readFileSync(path.join(frontendSrc, 'pages/HomePage.jsx'), 'utf8');
  const productsPage = fs.readFileSync(path.join(frontendSrc, 'pages/ProductsPage.jsx'), 'utf8');
  const catalogueCacheSrc = fs.readFileSync(path.join(frontendSrc, 'utils/catalogueCache.js'), 'utf8');

  const useCatalogueSrc = fs.readFileSync(path.join(frontendSrc, 'hooks/useCatalogue.js'), 'utf8');

  assert.match(mainLayout, /CustomCursor/);
  assert.doesNotMatch(mainLayout, /BeverageRain/);
  assert.doesNotMatch(adminLayout, /BeverageRain|CustomCursor/);
  assert.doesNotMatch(homePage, /CustomCursor/);
  assert.doesNotMatch(productsPage, /CustomCursor|orderModal/);
  assert.doesNotMatch(catalogueCacheSrc, /\b(?:getCart|createOnlineOrder|cancelUnpaidOrder|initializePayment|verifyPayment)\b/);
  assert.match(useCatalogueSrc, /getApiProducts/);
  assert.match(useCatalogueSrc, /listCategories/);
  assert.doesNotMatch(useCatalogueSrc, /\b(?:getCart|createOnlineOrder|cancelUnpaidOrder|initializePayment|verifyPayment)\b/);
});
