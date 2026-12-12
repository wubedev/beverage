'use strict';

const { describe, test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { mock } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'isolated-test-jwt-secret';
process.env.DATABASE_URL_TEST = process.env.DATABASE_URL_TEST || 'postgresql://localhost:5432/wube_status_tmp';

const dbConfig = require('../conf/db.config');
const saleService = require('../services/sale.service');
const stockAvailability = require('../services/stockAvailability.service');

describe('Quick Sale active catalogue matching (Water & Juice sized brands vs Soft Drinks flavors)', () => {
  let getClientMock;
  let lockMock;

  afterEach(() => {
    getClientMock?.mock.restore();
    lockMock?.mock.restore();
  });

  function setupMockDb(productsCatalog, batchesByProductId) {
    const queries = [];
    const inserts = [];

    lockMock = mock.method(stockAvailability, 'lockAndCheckAvailability', async () => {});

    getClientMock = mock.method(dbConfig.pool, 'connect', async () => ({
      query: async (sql, params = []) => {
        const q = String(sql).replace(/\s+/g, ' ').trim();
        queries.push({ sql: q, params });

        if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(q)) {
          return { rows: [], rowCount: 0 };
        }

        if (q.startsWith('SELECT p.product_id, p.name, p.unit_price')) {
          const [cat, brand, prod, size] = params;
          const clean = (v) => String(v || '').trim().toLowerCase();
          const matched = productsCatalog
            .filter((p) => p.is_active)
            .filter((p) => clean(p.category_name) === clean(cat))
            .filter((p) => !clean(brand) || clean(p.brand_name) === clean(brand))
            .filter((p) => !clean(size) || clean(p.size) === clean(size))
            .filter((p) => (
              clean(p.name) === clean(prod)
              || (clean(brand) !== '' && clean(size) !== '' && clean(prod) === clean(brand))
            ))
            .sort((a, b) => {
              const aExact = clean(a.name) === clean(prod) ? 1 : 0;
              const bExact = clean(b.name) === clean(prod) ? 1 : 0;
              if (aExact !== bExact) return bExact - aExact;
              return a.product_id - b.product_id;
            });
          return { rows: matched.slice(0, 1), rowCount: matched.length ? 1 : 0 };
        }

        if (q.startsWith('SELECT batch_id, quantity_on_hand, unit_cost FROM stock_batches')) {
          const [productId, unit] = params;
          const rows = (batchesByProductId[productId] || []).filter((b) => b.stock_unit === unit);
          return { rows, rowCount: rows.length };
        }

        if (q.startsWith('UPDATE stock_batches SET quantity_on_hand')) {
          return { rows: [], rowCount: 1 };
        }

        if (q.startsWith('INSERT INTO quick_sales')) {
          inserts.push({ type: 'quick_sale', params });
          return {
            rows: [{
              quick_sale_id: 901,
              category: params[0],
              brand: params[1],
              product: params[2],
              size: params[3],
              product_id: params[4],
              quantity_crate: params[5],
              price: params[6],
              unit_cost: params[7],
              amount_paid: params[13],
              payment_status: params[14],
              payment_method: params[15],
            }],
            rowCount: 1,
          };
        }

        if (q.startsWith('INSERT INTO stock_movements')) {
          inserts.push({ type: 'stock_movement', params });
          return { rows: [], rowCount: 1 };
        }

        throw new Error(`Unexpected SQL: ${q}`);
      },
      release: () => {},
    }));

    return { queries, inserts };
  }

  const catalog = [
    { product_id: 145, category_name: 'Water', brand_name: 'Dega', name: 'Dega Water', size: '1L', unit_price: '420.00', category_unit: 'Dozen', is_active: true },
    { product_id: 10, category_name: 'Soft Drinks', brand_name: 'Coca', name: 'Coca-Cola', size: null, unit_price: '50.00', category_unit: 'Crate', is_active: true },
    { product_id: 9, category_name: 'Soft Drinks', brand_name: 'Coca', name: 'Sprite', size: null, unit_price: '50.00', category_unit: 'Crate', is_active: true },
  ];

  const batches = {
    145: [{ batch_id: 11, quantity_on_hand: 98, unit_cost: '500.00', stock_unit: 'Dozen' }],
    10: [{ batch_id: 2, quantity_on_hand: 50, unit_cost: '40.00', stock_unit: 'Crate' }],
  };

  test('resolves Water > Dega > Dega > 1L (brand sent as product) to active Dega Water (Dozen)', async () => {
    const { inserts } = setupMockDb(catalog, batches);
    const res = await saleService.quickSale({
      category: 'Water',
      brand: 'Dega',
      product: 'Dega',
      size: '1L',
      quantity_crate: 20,
      price: 420,
      customer_name: 'Walk-in Cash',
      customer_phone: '0900001111',
      amount_paid: 8400,
      payment_method: 'cash',
    }, { userId: 1, role: 'admin', fullName: 'Admin' });

    assert.equal(res.product_id, 145);
    assert.equal(res.product, 'Dega Water');
    assert.equal(Number(res.unit_cost), 500);
    const movement = inserts.find((i) => i.type === 'stock_movement');
    assert.equal(movement.params[3], 'Dozen');
    assert.equal(movement.params[2], -20);
  });

  test('rejects ambiguous Soft Drinks brand-as-product without specific flavor', async () => {
    setupMockDb(catalog, batches);
    await assert.rejects(
      () => saleService.quickSale({
        category: 'Soft Drinks',
        brand: 'Coca',
        product: 'Coca',
        size: null,
        quantity_crate: 2,
        price: 50,
        customer_name: 'Cash Customer',
        customer_phone: '0911112222',
        amount_paid: 100,
        payment_method: 'cash',
      }, { userId: 1, role: 'admin', fullName: 'Admin' }),
      (err) => err.status === 422 && err.code === 'INVALID_PRODUCT'
    );
  });

  test('rejects unknown product name even when Water brand & size exist', async () => {
    setupMockDb(catalog, batches);
    await assert.rejects(
      () => saleService.quickSale({
        category: 'Water',
        brand: 'Dega',
        product: 'Unknown Water Brand',
        size: '1L',
        quantity_crate: 2,
        price: 420,
        customer_name: 'Cash Customer',
        customer_phone: '0911112222',
        amount_paid: 840,
        payment_method: 'cash',
      }, { userId: 1, role: 'admin', fullName: 'Admin' }),
      (err) => err.status === 422 && err.code === 'INVALID_PRODUCT'
    );
  });
});
