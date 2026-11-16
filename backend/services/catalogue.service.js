'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');

// ── Categories ───────────────────────────────────────────────────────

async function listCategories() {
  const { rows } = await query(
    'SELECT category_id, name, description, created_at FROM categories ORDER BY name'
  );
  return rows;
}

async function getCategory(id) {
  const { rows } = await query(
    'SELECT category_id, name, description, created_at FROM categories WHERE category_id = $1',
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Category not found');
  return rows[0];
}

async function createCategory({ name, description }) {
  const { rows } = await query(
    `INSERT INTO categories (name, description)
     VALUES ($1, $2)
     RETURNING category_id, name, description, created_at`,
    [name, description || null]
  );
  return rows[0];
}

async function updateCategory(id, { name, description }) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (name !== undefined) { fields.push(`name = $${idx++}`); values.push(name); }
  if (description !== undefined) { fields.push(`description = $${idx++}`); values.push(description); }

  if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

  values.push(id);
  const { rows } = await query(
    `UPDATE categories SET ${fields.join(', ')} WHERE category_id = $${idx}
     RETURNING category_id, name, description, created_at`,
    values
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Category not found');
  return rows[0];
}

async function deleteCategory(id) {
  const { rowCount } = await query('DELETE FROM categories WHERE category_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Category not found');
}

// ── Brands ───────────────────────────────────────────────────────────

async function listBrands() {
  const { rows } = await query(
    'SELECT brand_id, name, created_at FROM brands ORDER BY name'
  );
  return rows;
}

async function getBrand(id) {
  const { rows } = await query(
    'SELECT brand_id, name, created_at FROM brands WHERE brand_id = $1',
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Brand not found');
  return rows[0];
}

async function createBrand({ name }) {
  const { rows } = await query(
    `INSERT INTO brands (name) VALUES ($1)
     RETURNING brand_id, name, created_at`,
    [name]
  );
  return rows[0];
}

async function updateBrand(id, { name }) {
  if (!name) throw new AppError(400, 'BAD_INPUT', 'Name is required');
  const { rows } = await query(
    `UPDATE brands SET name = $1 WHERE brand_id = $2
     RETURNING brand_id, name, created_at`,
    [name, id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Brand not found');
  return rows[0];
}

async function deleteBrand(id) {
  const { rowCount } = await query('DELETE FROM brands WHERE brand_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Brand not found');
}

// ── Products ─────────────────────────────────────────────────────────

async function listProducts({ category_id, brand_id, is_active } = {}) {
  let sql = `SELECT p.product_id, p.category_id, p.brand_id, p.name, p.size, p.container,
                    p.unit_price, p.reorder_level, p.is_active, p.created_at, p.updated_at,
                    c.name AS category_name, b.name AS brand_name
             FROM products p
             LEFT JOIN categories c ON c.category_id = p.category_id
             LEFT JOIN brands b ON b.brand_id = p.brand_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (category_id !== undefined) { sql += ` AND p.category_id = $${idx++}`; params.push(category_id); }
  if (brand_id !== undefined) { sql += ` AND p.brand_id = $${idx++}`; params.push(brand_id); }
  if (is_active !== undefined) { sql += ` AND p.is_active = $${idx++}`; params.push(is_active); }

  sql += ' ORDER BY p.name';
  const { rows } = await query(sql, params);
  return rows;
}

async function getProduct(id) {
  const { rows } = await query(
    `SELECT p.product_id, p.category_id, p.brand_id, p.name, p.size, p.container,
            p.unit_price, p.reorder_level, p.is_active, p.created_at, p.updated_at,
            c.name AS category_name, b.name AS brand_name
     FROM products p
     LEFT JOIN categories c ON c.category_id = p.category_id
     LEFT JOIN brands b ON b.brand_id = p.brand_id
     WHERE p.product_id = $1`,
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  return rows[0];
}

async function createProduct({ category_id, brand_id, name, size, container, unit_price, reorder_level }) {
  const { rows } = await query(
    `INSERT INTO products (category_id, brand_id, name, size, container, unit_price, reorder_level)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING product_id, category_id, brand_id, name, size, container, unit_price, reorder_level, is_active, created_at, updated_at`,
    [category_id, brand_id, name, size, container, unit_price, reorder_level || 0]
  );
  return rows[0];
}

async function updateProduct(id, updates, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // If price is being changed, set app.current_user_id so the trigger can record who changed it
    if (updates.unit_price !== undefined) {
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [String(userId)]);
    }

    const fields = [];
    const values = [];
    let idx = 1;

    if (updates.category_id !== undefined) { fields.push(`category_id = $${idx++}`); values.push(updates.category_id); }
    if (updates.brand_id !== undefined) { fields.push(`brand_id = $${idx++}`); values.push(updates.brand_id); }
    if (updates.name !== undefined) { fields.push(`name = $${idx++}`); values.push(updates.name); }
    if (updates.size !== undefined) { fields.push(`size = $${idx++}`); values.push(updates.size); }
    if (updates.container !== undefined) { fields.push(`container = $${idx++}`); values.push(updates.container); }
    if (updates.unit_price !== undefined) { fields.push(`unit_price = $${idx++}`); values.push(updates.unit_price); }
    if (updates.reorder_level !== undefined) { fields.push(`reorder_level = $${idx++}`); values.push(updates.reorder_level); }
    if (updates.is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(updates.is_active); }

    if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

    values.push(id);
    const { rows } = await client.query(
      `UPDATE products SET ${fields.join(', ')}, updated_at = NOW() WHERE product_id = $${idx}
       RETURNING product_id, category_id, brand_id, name, size, container, unit_price, reorder_level, is_active, created_at, updated_at`,
      values
    );
    if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Product not found');

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getProductPriceHistory(productId) {
  const { rows } = await query(
    `SELECT h.history_id, h.product_id, h.old_price, h.new_price, h.changed_by,
            u.full_name AS changed_by_name, h.changed_at
     FROM product_price_history h
     LEFT JOIN users u ON u.user_id = h.changed_by
     WHERE h.product_id = $1
     ORDER BY h.changed_at DESC`,
    [productId]
  );
  return rows;
}

// ── Delivery Rates ───────────────────────────────────────────────────

async function listDeliveryRates({ category_id, zone } = {}) {
  let sql = `SELECT r.rate_id, r.category_id, r.zone, r.fee_per_order, r.fee_per_crate,
                    r.created_at, r.updated_at, c.name AS category_name
             FROM delivery_rates r
             LEFT JOIN categories c ON c.category_id = r.category_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (category_id !== undefined) { sql += ` AND r.category_id = $${idx++}`; params.push(category_id); }
  if (zone !== undefined) { sql += ` AND r.zone = $${idx++}`; params.push(zone); }

  sql += ' ORDER BY c.name, r.zone';
  const { rows } = await query(sql, params);
  return rows;
}

async function createDeliveryRate({ category_id, zone, fee_per_order, fee_per_crate }) {
  const { rows } = await query(
    `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate)
     VALUES ($1, $2, $3, $4)
     RETURNING rate_id, category_id, zone, fee_per_order, fee_per_crate, created_at, updated_at`,
    [category_id, zone, fee_per_order || 0, fee_per_crate || 0]
  );
  return rows[0];
}

async function updateDeliveryRate(id, { zone, fee_per_order, fee_per_crate }) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (zone !== undefined) { fields.push(`zone = $${idx++}`); values.push(zone); }
  if (fee_per_order !== undefined) { fields.push(`fee_per_order = $${idx++}`); values.push(fee_per_order); }
  if (fee_per_crate !== undefined) { fields.push(`fee_per_crate = $${idx++}`); values.push(fee_per_crate); }

  if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

  fields.push(`updated_at = NOW()`);
  values.push(id);
  const { rows } = await query(
    `UPDATE delivery_rates SET ${fields.join(', ')} WHERE rate_id = $${idx}
     RETURNING rate_id, category_id, zone, fee_per_order, fee_per_crate, created_at, updated_at`,
    values
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery rate not found');
  return rows[0];
}

async function deleteDeliveryRate(id) {
  const { rowCount } = await query('DELETE FROM delivery_rates WHERE rate_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery rate not found');
}

module.exports = {
  listCategories, getCategory, createCategory, updateCategory, deleteCategory,
  listBrands, getBrand, createBrand, updateBrand, deleteBrand,
  listProducts, getProduct, createProduct, updateProduct, getProductPriceHistory,
  listDeliveryRates, createDeliveryRate, updateDeliveryRate, deleteDeliveryRate,
};
