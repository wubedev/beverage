'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function listExpenses({ from, to, category } = {}) {
  let sql = `SELECT e.expense_id, e.description, e.amount, e.category,
                    e.recorded_by, u.full_name AS recorded_by_name,
                    e.expense_date, e.created_at
             FROM expenses e
             JOIN users u ON u.user_id = e.recorded_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (from) { sql += ` AND e.expense_date >= $${idx++}`; params.push(from); }
  if (to) { sql += ` AND e.expense_date < $${idx++}`; params.push(to); }
  if (category) { sql += ` AND e.category = $${idx++}`; params.push(category); }

  sql += ' ORDER BY e.expense_date DESC, e.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createExpense({ description, amount, category, expense_date }, userId) {
  const { rows } = await query(
    `INSERT INTO expenses (description, amount, category, recorded_by, expense_date)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [description, amount, category, userId, expense_date || new Date().toISOString().split('T')[0]]
  );

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'CREATE_EXPENSE', 'expenses', $2, $3)`,
    [userId, rows[0].expense_id, JSON.stringify({ description, amount, category })]
  );

  return rows[0];
}

async function deleteExpense(id, userId) {
  const { rowCount } = await query('DELETE FROM expenses WHERE expense_id = $1', [id]);
  if (rowCount === 0) throw new AppError(404, 'NOT_FOUND', 'Expense not found');

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'DELETE_EXPENSE', 'expenses', $2, '{}')`,
    [userId, id]
  );
}

module.exports = { listExpenses, createExpense, deleteExpense };
