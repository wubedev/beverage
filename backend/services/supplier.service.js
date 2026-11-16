'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function listSuppliers({ is_active } = {}) {
  let sql = `SELECT s.supplier_id, s.name, s.phone, s.email, s.address, s.is_active,
                    s.created_at, s.updated_at,
                    COALESCE(
                      json_agg(json_build_object('category_id', c.category_id, 'name', c.name))
                      FILTER (WHERE c.category_id IS NOT NULL), '[]'
                    ) AS categories
             FROM suppliers s
             LEFT JOIN supplier_categories sc ON sc.supplier_id = s.supplier_id
             LEFT JOIN categories c ON c.category_id = sc.category_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (is_active !== undefined) { sql += ` AND s.is_active = $${idx++}`; params.push(is_active); }

  sql += ' GROUP BY s.supplier_id ORDER BY s.name';
  const { rows } = await query(sql, params);
  return rows;
}

async function getSupplier(id) {
  const { rows } = await query(
    `SELECT s.supplier_id, s.name, s.phone, s.email, s.address, s.is_active,
            s.created_at, s.updated_at,
            COALESCE(
              json_agg(json_build_object('category_id', c.category_id, 'name', c.name))
              FILTER (WHERE c.category_id IS NOT NULL), '[]'
            ) AS categories
     FROM suppliers s
     LEFT JOIN supplier_categories sc ON sc.supplier_id = s.supplier_id
     LEFT JOIN categories c ON c.category_id = sc.category_id
     WHERE s.supplier_id = $1
     GROUP BY s.supplier_id`,
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Supplier not found');
  return rows[0];
}

async function createSupplier({ name, phone, email, address, category_ids }) {
  const { rows } = await query(
    `INSERT INTO suppliers (name, phone, email, address)
     VALUES ($1, $2, $3, $4)
     RETURNING supplier_id, name, phone, email, address, is_active, created_at, updated_at`,
    [name, phone || null, email || null, address || null]
  );
  const supplier = rows[0];

  if (category_ids && category_ids.length > 0) {
    const valuesClause = category_ids.map((_, i) => `($1, $${i + 2})`).join(', ');
    await query(
      `INSERT INTO supplier_categories (supplier_id, category_id) VALUES ${valuesClause}`,
      [supplier.supplier_id, ...category_ids]
    );
  }

  return getSupplier(supplier.supplier_id);
}

async function updateSupplier(id, updates) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (updates.name !== undefined) { fields.push(`name = $${idx++}`); values.push(updates.name); }
  if (updates.phone !== undefined) { fields.push(`phone = $${idx++}`); values.push(updates.phone); }
  if (updates.email !== undefined) { fields.push(`email = $${idx++}`); values.push(updates.email); }
  if (updates.address !== undefined) { fields.push(`address = $${idx++}`); values.push(updates.address); }
  if (updates.is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(updates.is_active); }

  if (fields.length === 0 && !updates.category_ids) {
    throw new AppError(400, 'BAD_INPUT', 'No fields to update');
  }

  if (fields.length > 0) {
    fields.push('updated_at = NOW()');
    values.push(id);
    const { rowCount } = await query(
      `UPDATE suppliers SET ${fields.join(', ')} WHERE supplier_id = $${idx}`,
      values
    );
    if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Supplier not found');
  }

  if (updates.category_ids !== undefined) {
    await query('DELETE FROM supplier_categories WHERE supplier_id = $1', [id]);
    if (updates.category_ids.length > 0) {
      const valuesClause = updates.category_ids.map((_, i) => `($1, $${i + 2})`).join(', ');
      await query(
        `INSERT INTO supplier_categories (supplier_id, category_id) VALUES ${valuesClause}`,
        [id, ...updates.category_ids]
      );
    }
  }

  return getSupplier(id);
}

async function deleteSupplier(id) {
  const { rowCount } = await query('DELETE FROM suppliers WHERE supplier_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Supplier not found');
}

module.exports = { listSuppliers, getSupplier, createSupplier, updateSupplier, deleteSupplier };
