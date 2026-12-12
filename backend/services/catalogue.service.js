'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { getDeliveryRateSchemaFlags } = require('../utils/deliverySchema');

// ── Categories ───────────────────────────────────────────────────────

const CATEGORY_COLS = `category_id, name, description, category_unit, is_active, requires_size, allowed_sizes, default_container, created_at`;

function normalizeSizes(requiresSize, allowedSizes) {
  if (!requiresSize) return [];
  const cleaned = [...new Set((allowedSizes || []).map((s) => String(s || '').trim()).filter(Boolean))];
  if (cleaned.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'Allowed sizes are required when category requires size selection');
  }
  return cleaned;
}

async function listCategories({ activeOnly = false } = {}) {
  const where = activeOnly ? 'WHERE is_active = true' : '';
  const { rows } = await query(
    `SELECT ${CATEGORY_COLS} FROM categories ${where} ORDER BY category_id ASC, name ASC`
  );
  return rows;
}

async function getCategory(id) {
  const { rows } = await query(
    `SELECT ${CATEGORY_COLS} FROM categories WHERE category_id = $1`,
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Category not found');
  return rows[0];
}

async function createCategory({
  name,
  description,
  category_unit = 'Crate',
  requires_size = false,
  allowed_sizes = [],
  default_container = 'pet',
  is_active = true,
}) {
  const cleanName = String(name || '').trim();
  const { rows: dup } = await query(
    'SELECT category_id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1',
    [cleanName]
  );
  if (dup.length > 0) {
    throw new AppError(409, 'DUPLICATE_CATEGORY', `Category "${cleanName}" already exists`);
  }
  const normalizedSizes = normalizeSizes(Boolean(requires_size), allowed_sizes);
  const { rows } = await query(
    `INSERT INTO categories (name, description, category_unit, requires_size, allowed_sizes, default_container, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${CATEGORY_COLS}`,
    [cleanName, description || null, category_unit, Boolean(requires_size), normalizedSizes, default_container, Boolean(is_active)]
  );
  return rows[0];
}

async function updateCategory(id, { name, description, category_unit, requires_size, allowed_sizes, default_container, is_active }) {
  const existing = await getCategory(id);
  const fields = [];
  const values = [];
  let idx = 1;

  if (name !== undefined) {
    const cleanName = String(name).trim();
    const { rows: dup } = await query(
      'SELECT category_id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) AND category_id <> $2 LIMIT 1',
      [cleanName, id]
    );
    if (dup.length > 0) {
      throw new AppError(409, 'DUPLICATE_CATEGORY', `Category "${cleanName}" already exists`);
    }
    fields.push(`name = $${idx++}`); values.push(cleanName);
  }
  if (description !== undefined) { fields.push(`description = $${idx++}`); values.push(description); }
  if (category_unit !== undefined) { fields.push(`category_unit = $${idx++}`); values.push(category_unit); }
  if (default_container !== undefined) { fields.push(`default_container = $${idx++}`); values.push(default_container); }
  if (is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(Boolean(is_active)); }

  const nextRequiresSize = requires_size !== undefined ? Boolean(requires_size) : Boolean(existing.requires_size);
  if (requires_size !== undefined || allowed_sizes !== undefined) {
    const nextSizes = normalizeSizes(
      nextRequiresSize,
      allowed_sizes !== undefined ? allowed_sizes : existing.allowed_sizes
    );
    fields.push(`requires_size = $${idx++}`); values.push(nextRequiresSize);
    fields.push(`allowed_sizes = $${idx++}`); values.push(nextSizes);
  }

  if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

  values.push(id);
  const { rows } = await query(
    `UPDATE categories SET ${fields.join(', ')} WHERE category_id = $${idx}
     RETURNING ${CATEGORY_COLS}`,
    values
  );
  return rows[0];
}

async function deleteCategory(id) {
  const { rowCount } = await query('DELETE FROM categories WHERE category_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Category not found');
}

// ── Brands ───────────────────────────────────────────────────────────

async function listBrands({ category_id, activeOnly = false } = {}) {
  let sql = `
    SELECT b.brand_id, b.name, b.category_id, b.is_active, b.created_at, c.name AS category_name
    FROM brands b
    LEFT JOIN categories c ON c.category_id = b.category_id
    WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (category_id) {
    sql += ` AND b.category_id = $${idx++}`;
    params.push(category_id);
  }
  if (activeOnly) {
    sql += ` AND b.is_active = true`;
  }

  sql += ' ORDER BY b.name ASC';

  const { rows } = await query(sql, params);
  return rows;
}

async function getBrand(id) {
  const { rows } = await query(
    `SELECT b.brand_id, b.name, b.category_id, b.is_active, b.created_at, c.name AS category_name
     FROM brands b
     LEFT JOIN categories c ON c.category_id = b.category_id
     WHERE b.brand_id = $1`,
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Brand not found');
  return rows[0];
}

async function createBrand({ name, category_id, is_active = true }) {
  if (!category_id) throw new AppError(400, 'BAD_INPUT', 'category_id is required');
  const cleanName = String(name || '').trim();
  const cat = await getCategory(category_id);
  if (!cat.is_active) {
    throw new AppError(400, 'INACTIVE_CATEGORY', `Cannot add brand to inactive category "${cat.name}"`);
  }

  const { rows: dup } = await query(
    `SELECT brand_id FROM brands WHERE category_id = $1 AND LOWER(TRIM(name)) = LOWER(TRIM($2)) LIMIT 1`,
    [category_id, cleanName]
  );
  if (dup.length > 0) {
    throw new AppError(409, 'DUPLICATE_BRAND', `Brand "${cleanName}" already exists under "${cat.name}"`);
  }

  const { rows } = await query(
    `INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, $3)
     RETURNING brand_id, name, category_id, is_active, created_at`,
    [cleanName, category_id, Boolean(is_active)]
  );
  return { ...rows[0], category_name: cat.name };
}

async function updateBrand(id, { name, category_id, is_active }) {
  const existing = await getBrand(id);
  const nextName = name !== undefined ? String(name).trim() : existing.name;
  const nextCategoryId = category_id !== undefined ? Number(category_id) : existing.category_id;

  const { rows: dup } = await query(
    `SELECT brand_id FROM brands WHERE COALESCE(category_id, 0) = COALESCE($1, 0) AND LOWER(TRIM(name)) = LOWER(TRIM($2)) AND brand_id <> $3 LIMIT 1`,
    [nextCategoryId, nextName, id]
  );
  if (dup.length > 0) {
    throw new AppError(409, 'DUPLICATE_BRAND', `Brand "${nextName}" already exists in this category`);
  }

  const updates = [];
  const params = [];
  let idx = 1;

  if (name !== undefined) {
    updates.push(`name = $${idx++}`);
    params.push(nextName);
  }
  if (category_id !== undefined) {
    updates.push(`category_id = $${idx++}`);
    params.push(nextCategoryId);
  }
  if (is_active !== undefined) {
    updates.push(`is_active = $${idx++}`);
    params.push(Boolean(is_active));
  }

  if (updates.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'No fields to update');
  }

  params.push(id);
  const { rows } = await query(
    `UPDATE brands SET ${updates.join(', ')} WHERE brand_id = $${idx}
     RETURNING brand_id, name, category_id, is_active, created_at`,
    params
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
  // Look up category and brand names for the varchar columns
  let categoryName = null;
  let brandName = null;
  
  if (category_id) {
    const { rows: catRows } = await query('SELECT name FROM categories WHERE category_id = $1', [category_id]);
    if (catRows.length > 0) categoryName = catRows[0].name;
  }
  if (brand_id) {
    const { rows: brandRows } = await query('SELECT name FROM brands WHERE brand_id = $1', [brand_id]);
    if (brandRows.length > 0) brandName = brandRows[0].name;
  }

  const normalizedSize = size && String(size).trim() ? String(size).trim() : null;
  const sizesArray = normalizedSize ? [normalizedSize] : [];
  const numericUnitPrice = (unit_price !== undefined && unit_price !== null && Number(unit_price) > 0) ? Number(unit_price) : null;
  const numericPrice = numericUnitPrice !== null ? numericUnitPrice : 0;

  const { rows } = await query(
    `INSERT INTO products (category_id, brand_id, name, size, sizes, container, unit_price, price, reorder_level, category, brand, is_active, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, true)
     RETURNING product_id, category_id, brand_id, name, size, container, unit_price, price, reorder_level, is_active, active, created_at, updated_at`,
    [category_id, brand_id, name.trim(), normalizedSize, sizesArray, container || 'pet', numericUnitPrice, numericPrice, reorder_level || 10, categoryName, brandName]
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

    if (updates.category_id !== undefined) {
      fields.push(`category_id = $${idx++}`); values.push(updates.category_id);
      const { rows: catRows } = await client.query('SELECT name FROM categories WHERE category_id = $1', [updates.category_id]);
      if (catRows.length > 0) { fields.push(`category = $${idx++}`); values.push(catRows[0].name); }
    }
    if (updates.brand_id !== undefined) {
      fields.push(`brand_id = $${idx++}`); values.push(updates.brand_id);
      if (updates.brand_id) {
        const { rows: brandRows } = await client.query('SELECT name FROM brands WHERE brand_id = $1', [updates.brand_id]);
        if (brandRows.length > 0) { fields.push(`brand = $${idx++}`); values.push(brandRows[0].name); }
      } else {
        fields.push(`brand = $${idx++}`); values.push(null);
      }
    }
    if (updates.name !== undefined) { fields.push(`name = $${idx++}`); values.push(updates.name); }
    if (updates.size !== undefined) {
      const normalizedSize = updates.size && String(updates.size).trim() ? String(updates.size).trim() : null;
      fields.push(`size = $${idx++}`); values.push(normalizedSize);
      fields.push(`sizes = $${idx++}`); values.push(normalizedSize ? [normalizedSize] : []);
    }
    if (updates.container !== undefined) { fields.push(`container = $${idx++}`); values.push(updates.container); }
    if (updates.unit_price !== undefined) {
      fields.push(`unit_price = $${idx++}`); values.push(updates.unit_price);
      fields.push(`price = $${idx++}`); values.push(updates.unit_price);
    }
    if (updates.reorder_level !== undefined) { fields.push(`reorder_level = $${idx++}`); values.push(updates.reorder_level); }
    if (updates.is_active !== undefined) {
      fields.push(`is_active = $${idx++}`); values.push(updates.is_active);
      fields.push(`active = $${idx++}`); values.push(updates.is_active);
    }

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

async function listDeliveryRates({ category_id, zone, activeOnly = false } = {}) {
  const flags = await getDeliveryRateSchemaFlags(query);
  const feeUnitExpr = flags.hasFeePerUnit
    ? 'COALESCE(r.fee_per_unit, r.fee_per_crate)'
    : 'r.fee_per_crate';
  const isActiveExpr = flags.hasIsActive ? 'COALESCE(r.is_active, true)' : 'true';
  const originExpr = flags.hasOriginQebele
    ? "COALESCE(r.origin_qebele, 'Qebele 02')"
    : "'Qebele 02'::text";

  let sql = `SELECT r.rate_id, r.category_id, r.zone, r.fee_per_order, r.fee_per_crate,
                    ${feeUnitExpr} AS fee_per_unit,
                    ${isActiveExpr} AS is_active,
                    ${originExpr} AS origin_qebele,
                    c.category_unit AS unit,
                    r.created_at, r.updated_at, c.name AS category_name
             FROM delivery_rates r
             LEFT JOIN categories c ON c.category_id = r.category_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (category_id !== undefined) { sql += ` AND r.category_id = $${idx++}`; params.push(category_id); }
  if (zone !== undefined) { sql += ` AND LOWER(TRIM(r.zone)) = LOWER(TRIM($${idx++}))`; params.push(zone); }
  if (activeOnly && flags.hasIsActive) { sql += ` AND COALESCE(r.is_active, true) = true`; }

  sql += ' ORDER BY r.zone, c.name';
  const { rows } = await query(sql, params);
  return rows.sort((a, b) => {
    const zoneCmp = String(a.zone || '').localeCompare(String(b.zone || ''), undefined, { numeric: true });
    if (zoneCmp !== 0) return zoneCmp;
    return String(a.category_name || '').localeCompare(String(b.category_name || ''));
  });
}

async function createDeliveryRate({ category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, is_active = true }) {
  const cleanZone = zone.trim();
  const { rows: dup } = await query(
    `SELECT rate_id FROM delivery_rates WHERE category_id = $1 AND LOWER(TRIM(zone)) = LOWER(TRIM($2)) LIMIT 1`,
    [category_id, cleanZone]
  );
  if (dup.length > 0) {
    throw new AppError(409, 'DUPLICATE_DELIVERY_RATE', `Delivery rate for "${cleanZone}" already exists in this category`);
  }
  const unitFee = fee_per_unit !== undefined ? fee_per_unit : (fee_per_crate !== undefined ? fee_per_crate : 0);
  const { rows } = await query(
    `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, origin_qebele, is_active)
     VALUES ($1, $2, $3, $4, $5, 'Qebele 02', $6)
     RETURNING rate_id, category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, is_active, origin_qebele, created_at, updated_at`,
    [category_id, cleanZone, fee_per_order || 0, unitFee, unitFee, Boolean(is_active)]
  );
  return rows[0];
}

async function updateDeliveryRate(id, { zone, fee_per_order, fee_per_crate, fee_per_unit, is_active }) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (zone !== undefined) { fields.push(`zone = $${idx++}`); values.push(zone.trim()); }
  if (fee_per_order !== undefined) { fields.push(`fee_per_order = $${idx++}`); values.push(fee_per_order); }
  const unitFee = fee_per_unit !== undefined ? fee_per_unit : fee_per_crate;
  if (unitFee !== undefined) {
    fields.push(`fee_per_crate = $${idx++}`); values.push(unitFee);
    fields.push(`fee_per_unit = $${idx++}`); values.push(unitFee);
  }
  if (is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(Boolean(is_active)); }

  if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

  fields.push(`updated_at = NOW()`);
  values.push(id);
  const { rows } = await query(
    `UPDATE delivery_rates SET ${fields.join(', ')} WHERE rate_id = $${idx}
     RETURNING rate_id, category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, is_active, origin_qebele, created_at, updated_at`,
    values
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery rate not found');
  return rows[0];
}

async function createZoneDeliveryRate({ zone, fee_per_unit, is_active = true }) {
  const cleanZone = String(zone || '').trim();
  const { rows: existing } = await query(
    `SELECT rate_id FROM delivery_rates WHERE LOWER(TRIM(zone)) = LOWER(TRIM($1)) LIMIT 1`,
    [cleanZone]
  );
  if (existing.length > 0) {
    throw new AppError(409, 'DUPLICATE_ZONE', `Delivery zone "${cleanZone}" is already configured`);
  }
  const { rows: activeCats } = await query(
    `SELECT category_id FROM categories WHERE COALESCE(is_active, true) = true ORDER BY category_id`
  );
  if (activeCats.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'No active categories available');
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const inserted = [];
    for (const c of activeCats) {
      const { rows } = await client.query(
        `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, origin_qebele, is_active)
         VALUES ($1, $2, 0, $3, $3, 'Qebele 02', $4)
         RETURNING rate_id, category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, is_active, origin_qebele`,
        [c.category_id, cleanZone, fee_per_unit, Boolean(is_active)]
      );
      inserted.push(rows[0]);
    }
    await client.query('COMMIT');
    return inserted;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function updateZoneDeliveryRate(zone, { new_zone, fee_per_unit, is_active }) {
  const cleanZone = String(zone || '').trim();
  const { rows: existing } = await query(
    `SELECT rate_id FROM delivery_rates WHERE LOWER(TRIM(zone)) = LOWER(TRIM($1))`,
    [cleanZone]
  );
  if (existing.length === 0) {
    throw new AppError(404, 'NOT_FOUND', `Delivery zone "${cleanZone}" not found`);
  }
  if (new_zone !== undefined && new_zone.trim().toLowerCase() !== cleanZone.toLowerCase()) {
    const { rows: dup } = await query(
      `SELECT rate_id FROM delivery_rates WHERE LOWER(TRIM(zone)) = LOWER(TRIM($1)) LIMIT 1`,
      [new_zone.trim()]
    );
    if (dup.length > 0) {
      throw new AppError(409, 'DUPLICATE_ZONE', `Delivery zone "${new_zone.trim()}" already exists`);
    }
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows: activeCats } = await client.query(
      `SELECT category_id FROM categories WHERE COALESCE(is_active, true) = true`
    );

    const fields = [];
    const values = [];
    let idx = 1;
    if (new_zone !== undefined) { fields.push(`zone = $${idx++}`); values.push(new_zone.trim()); }
    if (fee_per_unit !== undefined) {
      fields.push(`fee_per_order = 0`);
      fields.push(`fee_per_crate = $${idx++}`); values.push(fee_per_unit);
      fields.push(`fee_per_unit = $${idx++}`); values.push(fee_per_unit);
    }
    if (is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(Boolean(is_active)); }
    if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

    fields.push(`updated_at = NOW()`);
    values.push(cleanZone);
    const { rows } = await client.query(
      `UPDATE delivery_rates SET ${fields.join(', ')} WHERE LOWER(TRIM(zone)) = LOWER(TRIM($${idx}))
       RETURNING rate_id, category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, is_active, origin_qebele`,
      values
    );

    // Ensure any newly added active category also gets this zone's rate when editing
    const targetZone = new_zone !== undefined ? new_zone.trim() : cleanZone;
    const refRow = rows[0];
    for (const c of activeCats) {
      if (!rows.some((r) => Number(r.category_id) === Number(c.category_id))) {
        await client.query(
          `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate, fee_per_unit, origin_qebele, is_active)
           VALUES ($1, $2, 0, $3, $3, 'Qebele 02', $4)
           ON CONFLICT (category_id, zone) DO NOTHING`,
          [c.category_id, targetZone, refRow.fee_per_unit, refRow.is_active]
        );
      }
    }

    await client.query('COMMIT');
    return listDeliveryRates({ zone: targetZone });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function deleteDeliveryRate(id) {
  const { rowCount } = await query('DELETE FROM delivery_rates WHERE rate_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery rate not found');
}

module.exports = {
  listCategories, getCategory, createCategory, updateCategory, deleteCategory,
  listBrands, getBrand, createBrand, updateBrand, deleteBrand,
  listProducts, getProduct, createProduct, updateProduct, getProductPriceHistory,
  listDeliveryRates, createDeliveryRate, updateDeliveryRate, createZoneDeliveryRate, updateZoneDeliveryRate, deleteDeliveryRate,
};
