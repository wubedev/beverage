'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');

// ── Cart ──────────────────────────────────────────────────────────

async function getOrCreateCart(retailerId) {
  const { rows } = await query('SELECT * FROM carts WHERE retailer_id = $1', [retailerId]);
  if (rows.length > 0) return rows[0];
  const { rows: created } = await query(
    'INSERT INTO carts (retailer_id) VALUES ($1) RETURNING *', [retailerId]
  );
  return created[0];
}

async function getCartItems(retailerId) {
  const cart = await getOrCreateCart(retailerId);
  const { rows } = await query(
    `SELECT ci.cart_item_id, ci.product_id, ci.quantity,
            p.name AS product_name, p.size, p.container, p.unit_price,
            b.name AS brand_name, c.name AS category_name
     FROM cart_items ci
     JOIN products p ON p.product_id = ci.product_id
     JOIN brands b ON b.brand_id = p.brand_id
     JOIN categories c ON c.category_id = p.category_id
     WHERE ci.cart_id = $1
     ORDER BY ci.cart_item_id`,
    [cart.cart_id]
  );
  return rows;
}

async function addToCart(retailerId, productId, quantity) {
  const cart = await getOrCreateCart(retailerId);
  const { rows } = await query(
    `INSERT INTO cart_items (cart_id, product_id, quantity)
     VALUES ($1, $2, $3)
     ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = cart_items.quantity + $3
     RETURNING *`,
    [cart.cart_id, productId, quantity]
  );
  return rows[0];
}

async function updateCartItem(retailerId, productId, quantity) {
  const cart = await getOrCreateCart(retailerId);
  if (quantity <= 0) {
    await query('DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2', [cart.cart_id, productId]);
    return null;
  }
  const { rows } = await query(
    `UPDATE cart_items SET quantity = $3 WHERE cart_id = $1 AND product_id = $2 RETURNING *`,
    [cart.cart_id, productId, quantity]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Item not in cart');
  return rows[0];
}

async function clearCart(retailerId) {
  const cart = await getOrCreateCart(retailerId);
  await query('DELETE FROM cart_items WHERE cart_id = $1', [cart.cart_id]);
}

// ── Online Catalog ──────────────────────────────────────────────

async function getOnlineCatalog() {
  const { rows } = await query('SELECT * FROM v_pos_catalog WHERE available > 0 ORDER BY category_name, product_name');
  return rows;
}

// ── Orders (uses sale.service checkout internally, but from retailer perspective) ──

async function getRetailerOrders(retailerId) {
  const { rows } = await query(
    `SELECT s.sale_id, s.subtotal, s.delivery_fee, s.total, s.delivery_type,
            s.delivery_zone, s.status, s.created_at,
            COALESCE(p.total_paid, 0) AS total_paid,
            s.total - COALESCE(p.total_paid, 0) AS balance
     FROM sales s
     LEFT JOIN (SELECT sale_id, SUM(amount) AS total_paid FROM payments GROUP BY sale_id) p ON p.sale_id = s.sale_id
     WHERE s.retailer_id = $1
     ORDER BY s.created_at DESC`,
    [retailerId]
  );
  return rows;
}

// ── Delivery ──────────────────────────────────────────────────────

async function getDeliveries({ status: s, driver_id } = {}) {
  let sql = `SELECT d.delivery_id, d.sale_id, d.driver_id, u.full_name AS driver_name,
                    d.status, d.delivered_at, d.notes, d.created_at,
                    r.business_name AS retailer_name, r.address, r.zone
             FROM deliveries d
             JOIN sales s ON s.sale_id = d.sale_id
             JOIN retailers r ON r.retailer_id = s.retailer_id
             LEFT JOIN users u ON u.user_id = d.driver_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (s) { sql += ` AND d.status = $${idx++}`; params.push(s); }
  if (driver_id) { sql += ` AND d.driver_id = $${idx++}`; params.push(driver_id); }

  sql += ' ORDER BY d.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createDelivery(saleId) {
  const { rows } = await query(
    `INSERT INTO deliveries (sale_id) VALUES ($1) RETURNING *`,
    [saleId]
  );
  return rows[0];
}

async function assignDriver(deliveryId, driverId) {
  const { rows } = await query(
    `UPDATE deliveries SET driver_id = $2, status = 'assigned' WHERE delivery_id = $1 RETURNING *`,
    [deliveryId, driverId]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery not found');
  return rows[0];
}

async function markDelivered(deliveryId, userId) {
  const { rows } = await query(
    `UPDATE deliveries SET status = 'delivered', delivered_at = NOW()
     WHERE delivery_id = $1 AND (driver_id = $2 OR EXISTS (SELECT 1 FROM users WHERE user_id = $2 AND role IN ('admin','manager')))
     RETURNING *`,
    [deliveryId, userId]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery not found or not authorized');
  return rows[0];
}

async function updateDeliveryStatus(deliveryId, status) {
  const { rows } = await query(
    `UPDATE deliveries SET status = $2 WHERE delivery_id = $1 RETURNING *`,
    [deliveryId, status]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery not found');
  return rows[0];
}

// ── Reviews ──────────────────────────────────────────────────────

async function createReview({ sale_id, product_id, retailer_id, rating, comment }) {
  const { rows } = await query(
    `INSERT INTO reviews (sale_id, product_id, retailer_id, rating, comment)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [sale_id, product_id, retailer_id, rating, comment || null]
  );
  return rows[0];
}

async function getProductReviews(productId) {
  const { rows } = await query(
    `SELECT rv.review_id, rv.sale_id, rv.rating, rv.comment, rv.created_at,
            r.business_name AS reviewer_name
     FROM reviews rv
     JOIN retailers r ON r.retailer_id = rv.retailer_id
     WHERE rv.product_id = $1
     ORDER BY rv.created_at DESC`,
    [productId]
  );
  return rows;
}

// ── Stock Reservations ──────────────────────────────────────────

async function releaseExpired() {
  const { rows } = await query('SELECT release_expired_reservations() AS released');
  return rows[0].released;
}

module.exports = {
  getOrCreateCart, getCartItems, addToCart, updateCartItem, clearCart,
  getOnlineCatalog, getRetailerOrders,
  getDeliveries, createDelivery, assignDriver, markDelivered, updateDeliveryStatus,
  createReview, getProductReviews,
  releaseExpired,
};
