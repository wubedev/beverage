import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFeaturedProducts, buildCategoryShowcase } from './homeCatalogue.js';

test('buildFeaturedProducts groups sizes, prioritizes in-stock items, and keeps accurate units/prices', () => {
  const rows = [
    { product_id: 1, name: 'Dega', brand_name: 'Dega', category_name: 'Water', size: '0.25L', unit_price: 200, available_stock: 0, in_stock: false, is_active: true },
    { product_id: 2, name: 'Dega', brand_name: 'Dega', category_name: 'Water', size: '1L', unit_price: 300, available_stock: 15, in_stock: true, is_active: true, image_url: 'https://drive.google.com/file/d/abc123/view' },
    { product_id: 3, name: 'Coca-Cola', brand_name: 'Coca-Cola', category_name: 'Soft Drinks', size: null, unit_price: 520, available_stock: 8, in_stock: true, is_active: true },
    { product_id: 4, name: 'InactiveDrink', brand_name: 'X', category_name: 'Soft Drinks', unit_price: 100, available_stock: 10, in_stock: true, is_active: false },
  ];

  const featured = buildFeaturedProducts(rows, 8);
  assert.equal(featured.length, 2);
  assert.equal(featured[0].name, 'Coca-Cola');
  assert.equal(featured[0].unit, 'Crate');
  assert.equal(featured[0].price, 520);
  assert.equal(featured[1].name, 'Dega');
  assert.equal(featured[1].size, '1L');
  assert.equal(featured[1].unit, 'Dozen');
  assert.equal(featured[1].price, 300);
});

test('buildCategoryShowcase handles empty categories cleanly and computes real DB counts', () => {
  assert.deepEqual(buildCategoryShowcase([], []), []);

  const cats = [
    { category_id: 1, name: 'Water', category_unit: 'Dozen', is_active: true },
    { category_id: 2, name: 'Soft Drinks', category_unit: 'Crate', is_active: true },
    { category_id: 3, name: 'OldTestCat', category_unit: 'Crate', is_active: false },
  ];
  const prods = [
    { product_id: 10, category_name: 'Water', is_active: true },
    { product_id: 11, category_name: 'Water', is_active: true },
    { product_id: 12, category_name: 'Soft Drinks', is_active: false },
  ];

  const cards = buildCategoryShowcase(cats, prods);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].category, 'Water');
  assert.equal(cards[0].count, 2);
  assert.equal(cards[0].badge, 'Sold by Dozen');
  assert.equal(cards[1].category, 'Soft Drinks');
  assert.equal(cards[1].count, 0);
  assert.equal(cards[1].badge, 'Sold by Crate');
});
