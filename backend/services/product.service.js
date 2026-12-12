'use strict';

const db = require('../conf/db.config');
const AppError = require('../utils/AppError');

const query = (...args) => db.query(...args);
const getClient = (...args) => db.getClient(...args);

/**
 * Product Service — CRUD operations for products table.
 */

/**
 * Validate category, brand, and size using DB category configuration
 * (requires_size, allowed_sizes, is_active) instead of hardcoded IDs.
 */
async function validateCategoryBrandAndSize(category_id, brand_id, size, { isCreate = false } = {}) {
  const { rows: catRows } = await query(
    `SELECT category_id, name, category_unit, is_active, requires_size, allowed_sizes
     FROM categories WHERE category_id = $1`,
    [category_id]
  );
  if (catRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found');
  }
  const cat = catRows[0];
  if (isCreate && cat.is_active === false) {
    throw new AppError(400, 'INACTIVE_CATEGORY', `Category "${cat.name}" is inactive`);
  }

  const { rows: brandRows } = await query(
    'SELECT brand_id, name, category_id, is_active FROM brands WHERE brand_id = $1',
    [brand_id]
  );
  if (brandRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Brand not found');
  }
  const brand = brandRows[0];
  if (isCreate && brand.is_active === false) {
    throw new AppError(400, 'INACTIVE_BRAND', `Brand "${brand.name}" is inactive`);
  }
  if (brand.category_id && Number(brand.category_id) !== Number(category_id)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Brand "${brand.name}" does not belong to category "${cat.name}"`);
  }

  const cleanSize = size !== null && size !== undefined && String(size).trim() !== '' ? String(size).trim() : null;
  if (cat.requires_size) {
    if (!cleanSize) {
      throw new AppError(400, 'VALIDATION_ERROR', `${cat.name} products require a size value`);
    }
    const allowed = Array.isArray(cat.allowed_sizes) ? cat.allowed_sizes : [];
    if (allowed.length > 0 && !allowed.includes(cleanSize)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Invalid size "${cleanSize}" for ${cat.name}. Allowed: ${allowed.join(', ')}`);
    }
  } else if (cleanSize) {
    throw new AppError(400, 'VALIDATION_ERROR', `${cat.name} products must not have a size value`);
  }

  return { categoryName: cat.name, brandName: brand.name, category: cat, brand };
}

async function createProduct(data, userId) {
  const {
    category_id,
    brand_id,
    name,
    size = null,
    container = null,
    price = 0,
    image_url = null,
    description = null,
    active = true,
  } = data;

  if (!category_id) {
    throw new AppError(400, 'VALIDATION_ERROR', 'category_id is required');
  }
  if (!brand_id) {
    throw new AppError(400, 'VALIDATION_ERROR', 'brand_id is required');
  }
  if (!name || !name.trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Product name is required');
  }

  // Validate category, brand & size from DB category rules
  const { categoryName, brandName } = await validateCategoryBrandAndSize(category_id, brand_id, size, { isCreate: true });

  const normalizedSize = size && String(size).trim() ? String(size).trim() : null;

  // Prevent duplicate product for same category, brand, name and size
  const { rows: dupRows } = await query(
    `SELECT product_id, name, size, is_active, active
     FROM products
     WHERE category_id = $1
       AND brand_id = $2
       AND LOWER(TRIM(name)) = LOWER(TRIM($3))
       AND COALESCE(size, '') = COALESCE($4, '')
     LIMIT 1`,
    [category_id, brand_id, name.trim(), normalizedSize]
  );
  if (dupRows.length > 0) {
    throw new AppError(
      409,
      'DUPLICATE_PRODUCT',
      `Product "${name.trim()}" (${brandName}${normalizedSize ? ` ${normalizedSize}` : ''}) already exists in the catalogue.`
    );
  }

  const sizesArray = normalizedSize ? [normalizedSize] : [];
  const numericPrice = Number(price) || 0;
  const unitPrice = numericPrice > 0 ? numericPrice : null;
  const isActive = active ?? true;

  const { rows } = await query(
    `INSERT INTO products
       (category_id, brand_id, category, brand, name, size, sizes, container, price, unit_price, image_url, description, active, is_active, reorder_level, created_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 10, $15, NOW())
     RETURNING *`,
    [
      category_id,
      brand_id,
      categoryName,
      brandName,
      name.trim(),
      normalizedSize,
      sizesArray,
      container || null,
      numericPrice,
      unitPrice,
      image_url || null,
      description || null,
      isActive,
      isActive,
      userId || null,
    ]
  );

  return rows[0];
}

async function updateProduct(id, data, userId = null) {
  const existing = await getProductById(id);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found');
  }

  const category_id = data.category_id !== undefined ? data.category_id : existing.category_id;
  const brand_id = data.brand_id !== undefined ? data.brand_id : existing.brand_id;
  const name = data.name !== undefined ? String(data.name).trim() : existing.name;
  const rawSize = data.size !== undefined ? data.size : existing.size;
  const normalizedSize = rawSize && String(rawSize).trim() ? String(rawSize).trim() : null;
  const container = data.container !== undefined ? data.container : existing.container;
  const numericPrice = data.price !== undefined ? (Number(data.price) || 0) : (Number(existing.unit_price ?? existing.price) || 0);
  const image_url = data.image_url !== undefined ? data.image_url : existing.image_url;
  const description = data.description !== undefined ? data.description : existing.description;
  const isActive = data.active !== undefined
    ? (data.active ?? true)
    : data.is_active !== undefined
      ? (data.is_active ?? true)
      : (existing.is_active ?? existing.active);

  // Validate category, brand & size from DB category rules
  const { categoryName, brandName } = await validateCategoryBrandAndSize(category_id, brand_id, normalizedSize);
  const sizesArray = normalizedSize ? [normalizedSize] : [];

  const client = await getClient();
  try {
    await client.query('BEGIN');
    if (data.price !== undefined && userId) {
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [String(userId)]);
    }
    const { rows } = await client.query(
      `UPDATE products
       SET category_id = $1,
           brand_id = $2,
           category = $3,
           brand = $4,
           name = $5,
           size = $6,
           sizes = $7,
           container = $8,
           price = $9,
           unit_price = $10,
           image_url = $11,
           description = $12,
           active = $13,
           is_active = $14,
           updated_at = NOW()
       WHERE product_id = $15
       RETURNING *`,
      [
        category_id,
        brand_id,
        categoryName,
        brandName,
        name,
        normalizedSize,
        sizesArray,
        container,
        numericPrice,
        numericPrice > 0 ? numericPrice : null,
        image_url,
        description,
        isActive,
        isActive,
        id,
      ]
    );
    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function deleteProduct(id) {
  const { rows } = await query(
    `UPDATE products
     SET active = false, is_active = false, updated_at = NOW()
     WHERE product_id = $1
     RETURNING *`,
    [id]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found');
  }

  return rows[0];
}

function computeAvailabilityStatus(availableQty, reorderLevel) {
  const avail = Number(availableQty || 0);
  if (avail <= 0) return 'Out of Stock';
  const threshold = Number(reorderLevel) > 0 ? Number(reorderLevel) : 5;
  return avail <= threshold ? 'Limited Availability' : 'In Stock';
}

async function getAllProducts({ category_id, category, search, activeOnly = false } = {}) {
  let sql = `
    SELECT 
      p.product_id,
      p.category_id,
      p.brand_id,
      p.category,
      p.brand,
      p.name,
      p.size,
      p.sizes,
      p.container,
      p.price,
      p.unit_price,
      p.image_url,
      p.description,
      p.active,
      p.is_active,
      p.reorder_level,
      p.created_at,
      p.updated_at,
      c.name as category_name,
      c.category_unit as unit,
      c.requires_size,
      c.allowed_sizes,
      b.name as brand_name,
      COALESCE(vc.available, 0)::int as _available_qty
    FROM products p
    LEFT JOIN categories c ON c.category_id = p.category_id
    LEFT JOIN brands b ON b.brand_id = p.brand_id
    LEFT JOIN v_pos_catalog vc ON vc.product_id = p.product_id
    WHERE 1=1
  `;
  const params = [];
  let idx = 1;

  if (activeOnly) {
    sql += ` AND p.active = true AND p.is_active = true AND COALESCE(c.is_active, true) = true AND COALESCE(b.is_active, true) = true`;
  }

  if (category_id) {
    sql += ` AND p.category_id = $${idx++}`;
    params.push(category_id);
  }

  if (category) {
    sql += ` AND (c.name = $${idx} OR p.category = $${idx})`;
    params.push(category);
    idx++;
  }

  if (search && search.trim()) {
    sql += ` AND (p.name ILIKE $${idx} OR COALESCE(b.name, p.brand, '') ILIKE $${idx} OR COALESCE(p.description, '') ILIKE $${idx})`;
    params.push(`%${search.trim()}%`);
    idx++;
  }

  sql += ' ORDER BY c.name ASC, b.name ASC, p.name ASC, p.size ASC';

  const { rows } = await query(sql, params);
  return rows.map(({ _available_qty, ...rest }) => {
    const availability_status = computeAvailabilityStatus(_available_qty, rest.reorder_level);
    return {
      ...rest,
      availability_status,
      in_stock: Number(_available_qty || 0) > 0,
    };
  });
}

async function getProductById(id) {
  const { rows } = await query('SELECT * FROM products WHERE product_id = $1', [id]);
  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found');
  }
  return rows[0];
}

module.exports = {
  createProduct,
  updateProduct,
  deleteProduct,
  getAllProducts,
  getProductById,
};
