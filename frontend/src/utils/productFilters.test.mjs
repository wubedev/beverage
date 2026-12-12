import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterAdminProducts, parsePriceInput, getProductSellingPrice } from './productFilters.js';

const SAMPLE = [
  { product_id: 1, name: 'Ambo Water', brand_name: 'Ambo', category_name: 'Water', size: '0.5L', unit_price: '240.00' },
  { product_id: 2, name: 'Coca Cola', brand_name: 'Coca-Cola', category_name: 'Soft Drinks', unit_price: '450.00' },
  { product_id: 3, name: 'Fanta Orange', brand_name: 'Coca-Cola', category_name: 'Soft Drinks', unit_price: '450.00' },
  { product_id: 4, name: 'Aqua Safe', brand_name: 'Aqua Safe', category_name: 'Water', size: '1L', unit_price: '310.50' },
  { product_id: 5, name: 'Unpriced Juice', brand_name: 'Rani', category_name: 'Juice', size: '0.25L', price: 0, unit_price: null },
];

describe('Admin product catalogue price & search filters', () => {
  it('matches exact selling price cleanly (including decimals)', () => {
    const res450 = filterAdminProducts(SAMPLE, { exactPrice: '450' });
    assert.deepEqual(res450.map((p) => p.product_id), [2, 3]);

    const resDec = filterAdminProducts(SAMPLE, { exactPrice: '310.5' });
    assert.deepEqual(resDec.map((p) => p.product_id), [4]);

    const resZero = filterAdminProducts(SAMPLE, { exactPrice: '0' });
    assert.deepEqual(resZero.map((p) => p.product_id), [5]);
  });

  it('filters by min only, max only, and inclusive min-max range', () => {
    const minOnly = filterAdminProducts(SAMPLE, { minPrice: '300' });
    assert.deepEqual(minOnly.map((p) => p.product_id), [2, 3, 4]);

    const maxOnly = filterAdminProducts(SAMPLE, { maxPrice: '250' });
    assert.deepEqual(maxOnly.map((p) => p.product_id), [1, 5]);

    const range = filterAdminProducts(SAMPLE, { minPrice: '240', maxPrice: '320' });
    assert.deepEqual(range.map((p) => p.product_id), [1, 4]);
  });

  it('returns empty array when minPrice exceeds maxPrice', () => {
    const res = filterAdminProducts(SAMPLE, { minPrice: '500', maxPrice: '200' });
    assert.equal(res.length, 0);
  });

  it('combines brand, text search, and price filters cleanly', () => {
    const res = filterAdminProducts(SAMPLE, {
      brandFilter: 'Coca-Cola',
      search: 'fanta',
      exactPrice: '450',
    });
    assert.deepEqual(res.map((p) => p.product_id), [3]);
    assert.equal(parsePriceInput('-10'), null);
    assert.equal(getProductSellingPrice({ price: '125.50' }), 125.5);
  });
});
