import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractAvailableZones,
  buildZoneRateSummary,
  filterActiveDeliveryRates,
  calculateCheckoutDelivery,
} from './deliveryCheckout.js';
import { formatCartActionError, CART_UPDATED_EVENT } from './cartErrors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendSrc = path.resolve(__dirname, '..');

function makeStandardQebeleRates() {
  const zones = [
    ['Qebele 01', 10],
    ['Qebele 02', 0],
    ['Qebele 03', 10],
    ['Qebele 04', 20],
    ['Qebele 05', 30],
    ['Qebele 06', 40],
    ['Qebele 07', 50],
    ['Qebele 08', 60],
    ['Qebele 09', 70],
    ['Qebele 10', 80],
  ];
  const cats = [
    { category_id: 1, category_name: 'Water', unit: 'Dozen' },
    { category_id: 12, category_name: 'Soft Drinks', unit: 'Crate' },
    { category_id: 13, category_name: 'Juice', unit: 'Dozen' },
  ];
  const rows = [];
  let rateId = 1;
  for (const [zone, fee] of zones) {
    for (const c of cats) {
      rows.push({
        rate_id: rateId++,
        category_id: c.category_id,
        category_name: c.category_name,
        unit: c.unit,
        zone,
        fee_per_order: '0.00',
        fee_per_crate: fee.toFixed(2),
        fee_per_unit: fee.toFixed(2),
        is_active: true,
        origin_qebele: 'Qebele 02',
      });
    }
  }
  return rows;
}

test('extractAvailableZones returns all 10 Qebeles naturally sorted and excludes inactive zones', () => {
  const rates = makeStandardQebeleRates().map((r) =>
    r.zone === 'Qebele 07' ? { ...r, is_active: false } : r
  );
  const zones = extractAvailableZones(rates);
  assert.deepEqual(zones, [
    'Qebele 01',
    'Qebele 02',
    'Qebele 03',
    'Qebele 04',
    'Qebele 05',
    'Qebele 06',
    'Qebele 08',
    'Qebele 09',
    'Qebele 10',
  ]);
  assert.equal(filterActiveDeliveryRates(rates).length, 27);
});

test('calculateCheckoutDelivery matches backend mixed-category math (270 ETB at Qebele 05) & Pickup = 0.00', () => {
  const rates = makeStandardQebeleRates();
  const summary = buildZoneRateSummary(rates);
  assert.equal(summary.get('Qebele 01'), 10);
  assert.equal(summary.get('Qebele 02'), 0);
  assert.equal(summary.get('Qebele 05'), 30);
  assert.equal(summary.get('Qebele 10'), 80);

  const mixedCart = [
    { category_id: 12, category_name: 'Soft Drinks', unit: 'Crate', quantity: 3 },
    { category_id: 1, category_name: 'Water', unit: 'Dozen', quantity: 2 },
    { category_id: 13, category_name: 'Juice', unit: 'Dozen', quantity: 4 },
  ];

  const q05 = calculateCheckoutDelivery({
    deliveryType: 'owner_delivery',
    deliveryZone: 'Qebele 05',
    cartItems: mixedCart,
    deliveryRates: rates,
  });
  assert.equal(q05.feeDec.toFixed(2), '270.00');
  assert.deepEqual(q05.missingCategories, []);
  assert.equal(q05.categoryBreakdown.length, 3);

  const q02 = calculateCheckoutDelivery({
    deliveryType: 'owner_delivery',
    deliveryZone: 'Qebele 02',
    cartItems: mixedCart,
    deliveryRates: rates,
  });
  assert.equal(q02.feeDec.toFixed(2), '0.00');

  const pickup = calculateCheckoutDelivery({
    deliveryType: 'pickup',
    deliveryZone: 'Qebele 10',
    cartItems: mixedCart,
    deliveryRates: rates,
  });
  assert.equal(pickup.feeDec.toFixed(2), '0.00');
  assert.deepEqual(pickup.missingCategories, []);
});

test('Missing rate for one category in one zone warns only for that zone without hiding valid Qebeles', () => {
  const rates = makeStandardQebeleRates().filter(
    (r) => !(r.zone === 'Qebele 04' && r.category_name === 'Juice')
  );
  const zones = extractAvailableZones(rates);
  assert.equal(zones.length, 10);

  const cart = [
    { category_id: 1, category_name: 'Water', unit: 'Dozen', quantity: 2 },
    { category_id: 13, category_name: 'Juice', unit: 'Dozen', quantity: 1 },
  ];

  const q04 = calculateCheckoutDelivery({
    deliveryType: 'owner_delivery',
    deliveryZone: 'Qebele 04',
    cartItems: cart,
    deliveryRates: rates,
  });
  assert.deepEqual(q04.missingCategories, ['Juice']);

  const q05 = calculateCheckoutDelivery({
    deliveryType: 'owner_delivery',
    deliveryZone: 'Qebele 05',
    cartItems: cart,
    deliveryRates: rates,
  });
  assert.deepEqual(q05.missingCategories, []);
  assert.equal(q05.feeDec.toFixed(2), '90.00');
});

test('CheckoutPage, DeliveryRatesPage, and api.service surface rate errors and handle route fallback safely', () => {
  const checkoutSrc = fs.readFileSync(path.join(frontendSrc, 'pages/customer/CheckoutPage.jsx'), 'utf8');
  const adminRatesSrc = fs.readFileSync(path.join(frontendSrc, 'pages/admin/DeliveryRatesPage.jsx'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(frontendSrc, 'services/api.service.js'), 'utf8');

  assert.match(checkoutSrc, /ratesError/);
  assert.match(checkoutSrc, /ratesLoaded/);
  assert.match(checkoutSrc, /Unable to load delivery zones right now/);
  assert.match(checkoutSrc, /calculateCheckoutDelivery/);

  assert.match(adminRatesSrc, /Failed to load delivery rates/);
  assert.match(adminRatesSrc, /Delivery zones could not be loaded/);

  assert.match(apiSrc, /code === ['"]NOT_FOUND['"]/);
  assert.match(apiSrc, /\/catalogue\/delivery-rates\?activeOnly=true/);
});

test('formatCartActionError masks SQL/internal errors cleanly and Header/ProductsPage sync cart count', () => {
  assert.equal(
    formatCartActionError({ code: 'INTERNAL_ERROR', message: 'An unexpected database error occurred' }),
    'Unable to add this item right now. Please try again.'
  );
  assert.equal(
    formatCartActionError({ code: 'INTERNAL_ERROR', message: 'column "user_id" does not exist in wube_db' }),
    'Unable to add this item right now. Please try again.'
  );
  assert.equal(
    formatCartActionError({ code: 'UNAUTHENTICATED', message: 'No token' }),
    'Please sign in to add products.'
  );
  assert.match(
    formatCartActionError({ code: 'CART_SCHEMA_MIGRATION_REQUIRED', message: '...' }),
    /pending database update/i
  );
  assert.equal(
    formatCartActionError({ code: 'INSUFFICIENT_STOCK', message: 'Requested quantity (5 Crate) exceeds available stock (2 Crate)' }),
    'Requested quantity (5 Crate) exceeds available stock (2 Crate)'
  );

  const headerSrc = fs.readFileSync(path.join(frontendSrc, 'components/layout/Header.jsx'), 'utf8');
  const productsSrc = fs.readFileSync(path.join(frontendSrc, 'pages/ProductsPage.jsx'), 'utf8');
  assert.match(headerSrc, /CART_UPDATED_EVENT/);
  assert.match(headerSrc, /header-cart-count/);
  assert.match(productsSrc, /formatCartActionError/);
  assert.match(productsSrc, /dispatchCartUpdated/);
});
