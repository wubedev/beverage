'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

function signToken(user) {
  return jwt.sign(
    { userId: user.user_id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Complete Admin Catalogue Management & Cross-System Integration', () => {
  let server;
  let baseUrl;
  let adminToken;
  let managerToken;
  let retailerToken;
  let supplierId;
  const cleanup = { userIds: [], retailerIds: [], supplierIds: [], productIds: [], brandIds: [], categoryIds: [], purchaseIds: [], saleIds: [] };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'catalogue-extensibility.test.js' });

    const uniq = Date.now();
    const admRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Cat Admin', 'admin', true) RETURNING user_id, role`,
      [`cat_adm_${uniq}`, `cat_adm_${uniq}@test.local`]
    );
    cleanup.userIds.push(admRes.rows[0].user_id);
    adminToken = signToken(admRes.rows[0]);

    const mgrRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Cat Manager', 'manager', true) RETURNING user_id, role`,
      [`cat_mgr_${uniq}`, `cat_mgr_${uniq}@test.local`]
    );
    cleanup.userIds.push(mgrRes.rows[0].user_id);
    managerToken = signToken(mgrRes.rows[0]);

    const retU = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Cat Retailer', 'retailer', true) RETURNING user_id, role`,
      [`cat_ret_${uniq}`, `cat_ret_${uniq}@test.local`]
    );
    cleanup.userIds.push(retU.rows[0].user_id);
    retailerToken = signToken(retU.rows[0]);

    const rRes = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved)
       VALUES ($1, 'Cat Shop', $2, true, true) RETURNING retailer_id`,
      [retU.rows[0].user_id, `093${String(uniq).slice(-7)}`]
    );
    cleanup.retailerIds.push(rRes.rows[0].retailer_id);

    const supRes = await query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      [`Cat Sup ${uniq}`, `094${String(uniq).slice(-7)}`]
    );
    supplierId = supRes.rows[0].supplier_id;
    cleanup.supplierIds.push(supplierId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    for (const sid of cleanup.saleIds) {
      await query('UPDATE stock_reservations SET status = $1 WHERE sale_id = $2', ['cancelled', sid]);
      await query('UPDATE sales SET status = $1 WHERE sale_id = $2', ['voided', sid]);
    }
    for (const pid of cleanup.purchaseIds) {
      await fetch(`${baseUrl}/api/purchases/${pid}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ reason: 'Catalogue test cleanup' }),
      }).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const prodId of cleanup.productIds) {
      await query('UPDATE stock_batches SET quantity_on_hand = 0 WHERE product_id = $1', [prodId]);
      await query('UPDATE products SET active = false, is_active = false WHERE product_id = $1', [prodId]);
    }
    for (const bid of cleanup.brandIds) {
      await query('UPDATE brands SET is_active = false WHERE brand_id = $1', [bid]);
    }
    for (const cid of cleanup.categoryIds) {
      await query('UPDATE categories SET is_active = false WHERE category_id = $1', [cid]);
    }
    for (const rid of cleanup.retailerIds) {
      await query('DELETE FROM carts WHERE retailer_id = $1', [rid]);
      await query('UPDATE retailers SET is_active = false WHERE retailer_id = $1', [rid]);
    }
    for (const supId of cleanup.supplierIds) {
      await query('UPDATE suppliers SET is_active = false WHERE supplier_id = $1', [supId]);
    }
    for (const uid of cleanup.userIds) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]);
    }
    await pool.end();
  });

  test('Admin creates Gold brand + Gold Water (1L, 300 ETB) and verifies across Purchases, POS, /products, and Cart/Order', async () => {
    const uniq = Date.now();
    const brandName = `GoldTest_${uniq}`;

    // Non-admin cannot create brand
    const mgrBrand = await fetch(`${baseUrl}/api/catalogue/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ name: brandName, category_id: 1 }),
    });
    assert.equal(mgrBrand.status, 403);

    // Admin creates Gold brand under Water (category_id = 1)
    const brandRes = await fetch(`${baseUrl}/api/catalogue/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: brandName, category_id: 1 }),
    });
    assert.equal(brandRes.status, 201);
    const brandJson = await brandRes.json();
    const brandId = brandJson.data.brand_id;
    cleanup.brandIds.push(brandId);

    // Duplicate brand under same category -> 409
    const dupBrand = await fetch(`${baseUrl}/api/catalogue/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: brandName.toLowerCase(), category_id: 1 }),
    });
    assert.equal(dupBrand.status, 409);

    // Admin creates Gold Water (1L, PET, 300 ETB)
    const prodRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 1,
        brand_id: brandId,
        name: `Gold Water ${uniq}`,
        size: '1L',
        container: 'pet',
        price: 300,
        active: true,
      }),
    });
    assert.equal(prodRes.status, 201);
    const prodJson = await prodRes.json();
    const prodId = prodJson.data.product_id;
    cleanup.productIds.push(prodId);

    // Purchase 10 Dozen through Purchases API
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: prodId, quantity: 10, purchase_unit: 'Dozen', unit_cost: 210, expiry_date: '2027-12-31' }],
        amount_paid: 0,
      }),
    });
    assert.equal(purRes.status, 201);
    const purJson = await purRes.json();
    cleanup.purchaseIds.push(purJson.data.purchase_id);

    // Available in POS catalog
    const posRes = await fetch(`${baseUrl}/api/sales/pos-catalog`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    const posItem = posRes.data.find((p) => p.product_id === prodId);
    assert.ok(posItem, 'New product must appear in POS catalog');
    assert.equal(posItem.brand_name, brandName);
    assert.equal(posItem.size, '1L');
    assert.equal(posItem.unit, 'Dozen');
    assert.equal(posItem.available, 10);

    // Available in Customer /products
    const pubRes = await fetch(`${baseUrl}/api/products?activeOnly=true`).then((r) => r.json());
    const pubItem = pubRes.data.find((p) => p.product_id === prodId);
    assert.ok(pubItem, 'New product must appear on customer /products');
    assert.equal(pubItem.availability_status, 'Limited Availability'); // 10 <= default reorder_level 10
    assert.equal(Number(pubItem.unit_price), 300);

    // Available for Cart & Online Order
    const cartRes = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ product_id: prodId, quantity: 2 }),
    });
    assert.equal(cartRes.status, 200);

    const ordRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: prodId, quantity: 2 }],
        delivery_type: 'pickup',
        customer_name: 'Gold Tester',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(ordRes.status, 201);
    const ordJson = await ordRes.json();
    cleanup.saleIds.push(ordJson.data.sale_id);
    assert.equal(Number(ordJson.data.total), 600);
  });

  test('Extensible Category creation enforces configured sizes & unit dynamically across Purchases, POS, and /products', async () => {
    const uniq = Date.now();
    const catRes = await fetch(`${baseUrl}/api/catalogue/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `TestSparkling_${uniq}`,
        description: 'Isolated extensible category test',
        category_unit: 'Crate',
        requires_size: true,
        allowed_sizes: ['0.33L', '0.75L'],
        default_container: 'glass',
      }),
    });
    assert.equal(catRes.status, 201);
    const catJson = await catRes.json();
    const catId = catJson.data.category_id;
    cleanup.categoryIds.push(catId);

    const bRes = await fetch(`${baseUrl}/api/catalogue/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: `SparkBrand_${uniq}`, category_id: catId }),
    });
    assert.equal(bRes.status, 201);
    const bId = (await bRes.json()).data.brand_id;
    cleanup.brandIds.push(bId);

    // Disallowed size '1L' must fail 400
    const badSize = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ category_id: catId, brand_id: bId, name: `Spark ${uniq}`, size: '1L', price: 450 }),
    });
    assert.equal(badSize.status, 400);

    // Allowed size '0.33L' succeeds
    const goodProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ category_id: catId, brand_id: bId, name: `Spark ${uniq}`, size: '0.33L', container: 'glass', price: 450 }),
    });
    assert.equal(goodProd.status, 201);
    const prodId = (await goodProd.json()).data.product_id;
    cleanup.productIds.push(prodId);

    // Purchase in configured unit 'Crate'
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: prodId, quantity: 6, purchase_unit: 'Crate', unit_cost: 300, expiry_date: '2027-12-31' }],
        amount_paid: 0,
      }),
    });
    assert.equal(purRes.status, 201);
    cleanup.purchaseIds.push((await purRes.json()).data.purchase_id);

    const pubRes = await fetch(`${baseUrl}/api/products?activeOnly=true`).then((r) => r.json());
    const found = pubRes.data.find((p) => p.product_id === prodId);
    assert.ok(found);
    assert.equal(found.unit, 'Crate');
    assert.equal(found.size, '0.33L');
  });

  test('Soft Drinks inline brand + flavor (no size, Crate), price edit preserves history, deactivate/reactivate & core brands', async () => {
    const uniq = Date.now();
    // 1. Verify existing core brands Dega, One, Delta, Alang, KK, Mirinda, Coca
    const brandsJson = await fetch(`${baseUrl}/api/catalogue/brands?activeOnly=true`).then((r) => r.json());
    const activeBrandNames = new Set(brandsJson.data.map((b) => b.name));
    for (const expectedBrand of ['Dega', 'One', 'Delta', 'Alang', 'KK', 'Mirinda', 'Coca']) {
      assert.ok(activeBrandNames.has(expectedBrand), `Expected core brand ${expectedBrand} to be active`);
    }

    // 2. Soft Drinks inline brand + product without size
    const sdBrandRes = await fetch(`${baseUrl}/api/catalogue/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: `SodaTest_${uniq}`, category_id: 12 }),
    });
    assert.equal(sdBrandRes.status, 201);
    const sdBrandId = (await sdBrandRes.json()).data.brand_id;
    cleanup.brandIds.push(sdBrandId);

    const sdProdRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 12,
        brand_id: sdBrandId,
        name: `CitrusFizz ${uniq}`,
        size: null,
        price: 520,
      }),
    });
    assert.equal(sdProdRes.status, 201);
    const sdProdId = (await sdProdRes.json()).data.product_id;
    cleanup.productIds.push(sdProdId);

    // Purchase in Crate
    const sdPurRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: sdProdId, quantity: 4, purchase_unit: 'Crate', unit_cost: 400, expiry_date: '2027-12-31' }],
        amount_paid: 1600,
      }),
    });
    assert.equal(sdPurRes.status, 201);
    cleanup.purchaseIds.push((await sdPurRes.json()).data.purchase_id);

    // Make a POS sale at 520 ETB so we can verify historical price preservation after price edit
    const posSaleRes = await fetch(`${baseUrl}/api/sales/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        retailer_id: cleanup.retailerIds[0],
        items: [{ product_id: sdProdId, quantity: 1 }],
        delivery_type: 'pickup',
        payment_amount: 520,
        payment_method: 'cash',
      }),
    });
    assert.equal(posSaleRes.status, 201);
    const saleId = (await posSaleRes.json()).data.sale_id;
    cleanup.saleIds.push(saleId);

    // 3. Edit selling price to 560 ETB -> historical sale_items.unit_price must stay 520
    const editPriceRes = await fetch(`${baseUrl}/api/catalogue/products/${sdProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ unit_price: 560 }),
    });
    assert.equal(editPriceRes.status, 200);

    const histRow = await query('SELECT unit_price FROM sale_items WHERE sale_id = $1 AND product_id = $2', [saleId, sdProdId]);
    assert.equal(Number(histRow.rows[0].unit_price), 520);

    const currRow = await query('SELECT unit_price, price FROM products WHERE product_id = $1', [sdProdId]);
    assert.equal(Number(currRow.rows[0].unit_price), 560);

    // 4. Deactivate -> hidden from active /products and POS catalog; Reactivate -> visible again
    const deactRes = await fetch(`${baseUrl}/api/products/${sdProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ is_active: false, active: false }),
    });
    assert.equal(deactRes.status, 200);

    const hiddenPub = await fetch(`${baseUrl}/api/products?activeOnly=true`).then((r) => r.json());
    assert.equal(hiddenPub.data.some((p) => p.product_id === sdProdId), false);
    const hiddenPos = await fetch(`${baseUrl}/api/sales/pos-catalog`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(hiddenPos.data.some((p) => p.product_id === sdProdId), false);

    const reactRes = await fetch(`${baseUrl}/api/products/${sdProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ is_active: true, active: true }),
    });
    assert.equal(reactRes.status, 200);

    const visiblePub = await fetch(`${baseUrl}/api/products?activeOnly=true`).then((r) => r.json());
    const foundActive = visiblePub.data.find((p) => p.product_id === sdProdId);
    assert.ok(foundActive);
    assert.equal(foundActive.unit, 'Crate');
    assert.equal(foundActive.size, null);
  });
});
