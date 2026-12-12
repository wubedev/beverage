'use strict';

const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, multiply, formatMoney } = require('../utils/money');
const { normalizeEthiopianPhone, ethiopianPhoneVariants } = require('../utils/phone');
const stockAvailability = require('./stockAvailability.service');
const { getDeliveryRateSchemaFlags, getOrderSchemaFlags, getConstraintSupport } = require('../utils/deliverySchema');

const query = (...args) => db.query(...args);
const getClient = (...args) => db.getClient(...args);

const ETHIOPIAN_MOBILE_REGEX = /^0[79]\d{8}$/;

function normalizeCustomerRef(customerOrRetailerId, actorUser = null) {
  if (customerOrRetailerId && typeof customerOrRetailerId === 'object') {
    const uid = customerOrRetailerId.user_id ?? customerOrRetailerId.id ?? actorUser?.user_id ?? null;
    const rid = customerOrRetailerId.retailer_id ?? null;
    return {
      userId: uid ? Number(uid) : null,
      retailerId: rid ? Number(rid) : null,
      role: customerOrRetailerId.role ?? actorUser?.role ?? null,
    };
  }
  const numericRid = customerOrRetailerId ? Number(customerOrRetailerId) : null;
  const uid = actorUser?.user_id ?? actorUser?.id ?? null;
  return {
    userId: uid ? Number(uid) : null,
    retailerId: Number.isFinite(numericRid) && numericRid > 0 ? numericRid : null,
    role: actorUser?.role ?? null,
  };
}

function isOrderOwnedByCustomer(sale, customerRef) {
  if (!sale || !customerRef) return false;
  if (customerRef.retailerId && sale.retailer_id && Number(sale.retailer_id) === Number(customerRef.retailerId)) {
    return true;
  }
  if (customerRef.userId && sale.customer_user_id && Number(sale.customer_user_id) === Number(customerRef.userId)) {
    return true;
  }
  return false;
}

function buildOrderOwnerWhere(alias, customerRef, startIdx = 1, flags = { hasSalesCustomerUserId: true }) {
  const parts = [];
  const params = [];
  let idx = startIdx;
  if (customerRef.retailerId) {
    parts.push(`${alias}.retailer_id = $${idx++}`);
    params.push(customerRef.retailerId);
  }
  if (customerRef.userId && flags?.hasSalesCustomerUserId !== false) {
    parts.push(`${alias}.customer_user_id = $${idx++}`);
    params.push(customerRef.userId);
  }
  if (parts.length === 0) {
    return { sql: '1=0', params: [] };
  }
  return { sql: `(${parts.join(' OR ')})`, params };
}

async function resolveBuyerAccount(client, customerRef) {
  const exec = client ? (...a) => client.query(...a) : (...a) => query(...a);
  if (customerRef.userId) {
    const { rows: uRows } = await exec(
      'SELECT user_id, role, is_active, full_name FROM users WHERE user_id = $1',
      [customerRef.userId]
    );
    if (uRows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Authenticated user account not found');
    }
    if (!uRows[0].is_active) {
      throw new AppError(403, 'FORBIDDEN', 'Account is inactive or suspended');
    }
  }
  let effectiveRetailerId = customerRef.retailerId || null;
  if (!effectiveRetailerId && customerRef.userId) {
    const { rows: linkedRet } = await exec(
      'SELECT retailer_id, is_active FROM retailers WHERE user_id = $1 LIMIT 1',
      [customerRef.userId]
    );
    if (linkedRet.length > 0) {
      if (!linkedRet[0].is_active) {
        throw new AppError(403, 'FORBIDDEN', 'Retailer account is inactive or suspended');
      }
      effectiveRetailerId = linkedRet[0].retailer_id;
    }
  } else if (effectiveRetailerId) {
    const { rows: retRows } = await exec(
      'SELECT retailer_id, business_name, is_active, is_approved FROM retailers WHERE retailer_id = $1',
      [effectiveRetailerId]
    );
    if (retRows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Retailer account not found');
    }
    if (!retRows[0].is_active) {
      throw new AppError(403, 'FORBIDDEN', 'Retailer account is inactive or suspended');
    }
  }
  if (!customerRef.userId && !effectiveRetailerId) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  return {
    userId: customerRef.userId || null,
    retailerId: effectiveRetailerId,
  };
}

// ── Cart ────────────────────────────────────────────────────────────────────

async function getOrCreateCart(customerOrRetailerId, execClient = null) {
  const exec = execClient ? (...a) => execClient.query(...a) : (...a) => query(...a);
  const customer = await resolveBuyerAccount(execClient, normalizeCustomerRef(customerOrRetailerId));
  const flags = await getOrderSchemaFlags(exec);

  if (flags.hasCartUserId && customer.userId && customer.retailerId) {
    const { rows } = await exec(
      'SELECT * FROM carts WHERE user_id = $1 OR retailer_id = $2 ORDER BY cart_id ASC LIMIT 1',
      [customer.userId, customer.retailerId]
    );
    if (rows.length > 0) return rows[0];
    const { rows: created } = await exec(
      'INSERT INTO carts (retailer_id, user_id) VALUES ($1, $2) RETURNING *',
      [customer.retailerId, customer.userId]
    );
    return created[0];
  }
  if (flags.hasCartUserId && customer.userId) {
    if (!customer.retailerId && !flags.hasCartNullableRetailer) {
      console.warn(`[online.service] Migration 043 incomplete: carts.retailer_id is NOT NULL for user ${customer.userId}`);
      throw new AppError(
        503,
        'CART_SCHEMA_MIGRATION_REQUIRED',
        'Online shopping cart requires a pending database update (Migration 043) for your account role. Please contact an administrator or sign in with a linked retailer account.'
      );
    }
    const { rows } = await exec('SELECT * FROM carts WHERE user_id = $1 LIMIT 1', [customer.userId]);
    if (rows.length > 0) return rows[0];
    const { rows: created } = await exec(
      'INSERT INTO carts (retailer_id, user_id) VALUES (NULL, $1) RETURNING *',
      [customer.userId]
    );
    return created[0];
  }
  if (customer.retailerId) {
    const { rows } = await exec('SELECT * FROM carts WHERE retailer_id = $1 LIMIT 1', [customer.retailerId]);
    if (rows.length > 0) return rows[0];
    const { rows: created } = await exec(
      'INSERT INTO carts (retailer_id) VALUES ($1) RETURNING *',
      [customer.retailerId]
    );
    return created[0];
  }

  console.warn(`[online.service] Schema missing migration 043 (carts.user_id) for non-retailer user ${customer.userId}`);
  throw new AppError(
    503,
    'CART_SCHEMA_MIGRATION_REQUIRED',
    'Online shopping cart requires a pending database update (Migration 043) for your account role. Please contact an administrator or sign in with a linked retailer account.'
  );
}

async function getCartItems(retailerId) {
  const cart = await getOrCreateCart(retailerId);
  const { rows } = await query(
    `SELECT ci.cart_item_id, ci.product_id, ci.quantity,
            p.name AS product_name, p.size, p.container, p.unit_price, p.category_id, p.brand_id,
            p.image_url, p.is_active, p.active,
            b.name AS brand_name, c.name AS category_name, c.category_unit AS unit,
            c.requires_size, c.allowed_sizes,
            COALESCE(vc.available, 0)::int AS available
     FROM cart_items ci
     JOIN products p ON p.product_id = ci.product_id
     LEFT JOIN brands b ON b.brand_id = p.brand_id
     JOIN categories c ON c.category_id = p.category_id
     LEFT JOIN v_pos_catalog vc ON vc.product_id = p.product_id
     WHERE ci.cart_id = $1
     ORDER BY ci.cart_item_id`,
    [cart.cart_id]
  );

  // Fetch size variants for sized categories in cart
  const sizedRows = rows.filter(
    (r) => Boolean(r.requires_size) || r.category_name === 'Water' || r.category_name === 'Juice'
  );
  const variantsByKey = new Map();
  if (sizedRows.length > 0) {
    const { rows: variantRows } = await query(
      `SELECT p.product_id, p.category_id, p.brand_id, LOWER(p.name) AS norm_name,
              p.size, p.unit_price, COALESCE(vc.available, 0)::int AS available
       FROM products p
       JOIN categories c ON c.category_id = p.category_id
       LEFT JOIN v_pos_catalog vc ON vc.product_id = p.product_id
       WHERE p.is_active = true AND p.active = true
         AND p.unit_price IS NOT NULL AND p.unit_price > 0
         AND c.requires_size = true
         AND p.size IS NOT NULL
       ORDER BY CASE p.size
         WHEN '0.25L' THEN 1
         WHEN '0.5L' THEN 2
         WHEN '1L' THEN 3
         WHEN '2L' THEN 4
         ELSE 5
       END, p.size ASC`
    );
    for (const v of variantRows) {
      const key = `${v.category_id}:${v.brand_id || 0}:${v.norm_name}`;
      if (!variantsByKey.has(key)) variantsByKey.set(key, []);
      variantsByKey.get(key).push({
        product_id: v.product_id,
        size: v.size,
        unit_price: Number(v.unit_price),
        available: Number(v.available),
      });
    }
  }

  return rows.map((row) => {
    const isSized = Boolean(row.requires_size) || row.category_name === 'Water' || row.category_name === 'Juice';
    const key = `${row.category_id}:${row.brand_id || 0}:${String(row.product_name || '').toLowerCase()}`;
    return {
      ...row,
      variants: isSized ? (variantsByKey.get(key) || []) : [],
      is_purchasable:
        Boolean(row.is_active) &&
        Boolean(row.active) &&
        row.unit_price !== null &&
        Number(row.unit_price) > 0 &&
        Number(row.available) >= Number(row.quantity),
    };
  });
}

async function addToCart(retailerId, productId, quantity, expectedSize = undefined) {
  const { rows: catalogRows } = await query(
    `SELECT vc.product_id, vc.product_name, vc.category_name, vc.unit, vc.size, vc.unit_price, vc.available
     FROM v_pos_catalog vc
     WHERE vc.product_id = $1`,
    [productId]
  );
  if (catalogRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found or inactive');
  }
  const prod = catalogRows[0];
  if (prod.unit_price === null || Number(prod.unit_price) <= 0) {
    throw new AppError(422, 'BUSINESS_RULE', 'Product has no selling price configured');
  }
  if (expectedSize !== undefined && expectedSize !== null && String(prod.size || '') !== String(expectedSize)) {
    throw new AppError(422, 'SIZE_MISMATCH', 'Selected size does not match product variant');
  }
  if ((prod.category_name === 'Water' || prod.category_name === 'Juice') && !prod.size) {
    throw new AppError(422, 'SIZE_REQUIRED', 'Product size must be selected for Water and Juice');
  }
  const available = Number(prod.available || 0);
  if (available <= 0) {
    throw new AppError(422, 'INSUFFICIENT_STOCK', 'Product is currently out of stock');
  }

  const cart = await getOrCreateCart(retailerId);
  const { rows: existing } = await query(
    'SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2',
    [cart.cart_id, productId]
  );
  const newQty = (existing[0]?.quantity || 0) + quantity;
  if (newQty > available) {
    throw new AppError(
      422,
      'INSUFFICIENT_STOCK',
      `Requested quantity (${newQty} ${prod.unit}) exceeds available stock (${available} ${prod.unit})`
    );
  }

  const resolvedUnit = prod.unit || (prod.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen');
  const { rows } = await query(
    `INSERT INTO cart_items (cart_id, product_id, quantity, unit)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (cart_id, product_id) DO UPDATE
       SET quantity = cart_items.quantity + $3,
           unit = EXCLUDED.unit
     RETURNING *`,
    [cart.cart_id, productId, quantity, resolvedUnit]
  );
  return rows[0];
}

async function updateCartItem(retailerId, productId, quantity, newProductId = null) {
  const cart = await getOrCreateCart(retailerId);
  if (quantity !== undefined && quantity < 0) {
    throw new AppError(400, 'BAD_INPUT', 'Quantity cannot be negative');
  }

  // Variant switch (e.g. changing Water/Juice size 0.25L -> 0.5L)
  if (newProductId && Number(newProductId) !== Number(productId)) {
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const { rows: oldRows } = await client.query(
        'SELECT cart_item_id, quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 FOR UPDATE',
        [cart.cart_id, productId]
      );
      if (oldRows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Item not in cart');
      }
      const requestedQty = quantity !== undefined ? quantity : oldRows[0].quantity;
      if (requestedQty <= 0) {
        throw new AppError(400, 'BAD_INPUT', 'Quantity must be at least 1 when switching size');
      }

      const { rows: targetCatalog } = await client.query(
        `SELECT product_id, unit, unit_price, available, category_name, size
         FROM v_pos_catalog WHERE product_id = $1`,
        [newProductId]
      );
      if (targetCatalog.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Selected size variant not found or inactive');
      }
      const targetProd = targetCatalog[0];
      if (targetProd.unit_price === null || Number(targetProd.unit_price) <= 0) {
        throw new AppError(422, 'BUSINESS_RULE', 'Selected variant has no selling price configured');
      }

      const { rows: existingTarget } = await client.query(
        'SELECT cart_item_id, quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 FOR UPDATE',
        [cart.cart_id, newProductId]
      );
      const finalQty = (existingTarget[0]?.quantity || 0) + requestedQty;
      const available = Number(targetProd.available || 0);
      if (finalQty > available) {
        throw new AppError(
          422,
          'INSUFFICIENT_STOCK',
          `Requested quantity (${finalQty} ${targetProd.unit}) exceeds available stock (${available} ${targetProd.unit})`
        );
      }

      await client.query('DELETE FROM cart_items WHERE cart_item_id = $1', [oldRows[0].cart_item_id]);
      let saved;
      if (existingTarget.length > 0) {
        const { rows: merged } = await client.query(
          'UPDATE cart_items SET quantity = $2 WHERE cart_item_id = $1 RETURNING *',
          [existingTarget[0].cart_item_id, finalQty]
        );
        saved = merged[0];
      } else {
        const targetUnit = targetProd.unit || (targetProd.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen');
        const { rows: inserted } = await client.query(
          'INSERT INTO cart_items (cart_id, product_id, quantity, unit) VALUES ($1, $2, $3, $4) RETURNING *',
          [cart.cart_id, newProductId, finalQty, targetUnit]
        );
        saved = inserted[0];
      }
      await client.query('COMMIT');
      return saved;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (quantity === undefined) {
    throw new AppError(400, 'BAD_INPUT', 'quantity is required');
  }
  if (quantity === 0) {
    await query('DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2', [cart.cart_id, productId]);
    return null;
  }
  const { rows: catalogRows } = await query(
    `SELECT product_id, unit, unit_price, available FROM v_pos_catalog WHERE product_id = $1`,
    [productId]
  );
  if (catalogRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Product not found or inactive');
  }
  const prod = catalogRows[0];
  if (prod.unit_price === null || Number(prod.unit_price) <= 0) {
    throw new AppError(422, 'BUSINESS_RULE', 'Product has no selling price configured');
  }
  const available = Number(prod.available || 0);
  if (quantity > available) {
    throw new AppError(
      422,
      'INSUFFICIENT_STOCK',
      `Requested quantity (${quantity} ${prod.unit}) exceeds available stock (${available} ${prod.unit})`
    );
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

// ── Online Catalog ──────────────────────────────────────────────────────────

async function getCheckoutDeliveryRates() {
  const flags = await getDeliveryRateSchemaFlags(query);
  const feePerUnitExpr = flags.hasFeePerUnit
    ? 'COALESCE(dr.fee_per_unit, dr.fee_per_crate)'
    : 'dr.fee_per_crate';
  const isActiveExpr = flags.hasIsActive ? 'COALESCE(dr.is_active, true)' : 'true';
  const originExpr = flags.hasOriginQebele
    ? "COALESCE(dr.origin_qebele, 'Qebele 02')"
    : "'Qebele 02'::text";
  const whereClauses = [];
  if (flags.hasIsActive) whereClauses.push('COALESCE(dr.is_active, true) = true');
  if (flags.hasCategoryIsActive) whereClauses.push('COALESCE(c.is_active, true) = true');
  const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const { rows } = await query(
    `SELECT dr.rate_id, dr.category_id, c.name AS category_name, c.category_unit AS unit,
            dr.zone, dr.fee_per_order, dr.fee_per_crate,
            ${feePerUnitExpr} AS fee_per_unit,
            ${isActiveExpr} AS is_active,
            ${originExpr} AS origin_qebele
     FROM delivery_rates dr
     JOIN categories c ON c.category_id = dr.category_id
     ${whereSql}
     ORDER BY dr.zone, c.name`
  );
  return rows.sort((a, b) => {
    const zoneCmp = String(a.zone || '').localeCompare(String(b.zone || ''), undefined, { numeric: true });
    if (zoneCmp !== 0) return zoneCmp;
    return String(a.category_name || '').localeCompare(String(b.category_name || ''));
  });
}

async function getOnlineCatalog({ category_id, brand_id, search } = {}) {
  let sql = `
    SELECT vc.product_id, vc.product_name, vc.category_id, vc.category_name, vc.unit,
           vc.brand_id, vc.brand_name, vc.size, vc.container, vc.unit_price,
           vc.image_url, vc.active, vc.is_active, vc.available
    FROM v_pos_catalog vc
    WHERE vc.is_active = true
      AND vc.active = true
      AND vc.unit_price IS NOT NULL
      AND vc.unit_price > 0
      AND vc.available > 0`;
  const params = [];
  let idx = 1;

  if (category_id) {
    sql += ` AND vc.category_id = $${idx++}`;
    params.push(Number(category_id));
  }
  if (brand_id) {
    sql += ` AND vc.brand_id = $${idx++}`;
    params.push(Number(brand_id));
  }
  if (search && String(search).trim()) {
    sql += ` AND (vc.product_name ILIKE $${idx} OR vc.brand_name ILIKE $${idx} OR vc.category_name ILIKE $${idx})`;
    params.push(`%${String(search).trim()}%`);
    idx++;
  }

  sql += ' ORDER BY vc.category_name, vc.brand_name, vc.product_name, vc.size NULLS FIRST, vc.product_id';
  const { rows } = await query(sql, params);
  return rows;
}

// ── Online Order Placement (Deferred Settlement + Safe Reservation) ─────────

async function placeOnlineOrder(
  {
    retailer_id = null,
    customer_user_id = null,
    items,
    delivery_type = 'pickup',
    transport_option = null,
    delivery_zone = null,
    delivery_address = null,
    delivery_subcity = null,
    delivery_kebele = null,
    delivery_house_no = null,
    delivery_landmark = null,
    delivery_lat = null,
    delivery_lng = null,
    defer_delivery_details = false,
    save_address = false,
    address_label = null,
    customer_name,
    customer_phone,
    notes = null,
    shown_total = null,
    client_order_key = null,
  },
  actor
) {
  const userId = actor?.user_id || actor;
  const cleanName = String(customer_name || '').trim();
  const normalizedPhone = normalizeEthiopianPhone(customer_phone);

  if (!cleanName) {
    throw new AppError(400, 'BAD_INPUT', 'Customer name is required');
  }
  if (!ETHIOPIAN_MOBILE_REGEX.test(normalizedPhone)) {
    throw new AppError(400, 'BAD_INPUT', 'Enter a valid Ethiopian phone number (e.g. 09xxxxxxxx or 07xxxxxxxx)');
  }

  // Normalize transport_option <-> delivery_type consistently
  let resolvedTransport = transport_option || null;
  let resolvedDeliveryType = delivery_type;
  if (resolvedTransport === 'own_transport') {
    resolvedDeliveryType = 'pickup';
  } else if (resolvedTransport === 'company_vehicle') {
    resolvedDeliveryType = 'owner_delivery';
  } else {
    resolvedTransport = resolvedDeliveryType === 'owner_delivery' ? 'company_vehicle' : 'own_transport';
  }

  const isDelivery = resolvedDeliveryType === 'owner_delivery';
  const cleanSubcity = isDelivery && delivery_subcity ? String(delivery_subcity).trim() : null;
  const cleanKebele = isDelivery && delivery_kebele ? String(delivery_kebele).trim() : null;
  const cleanHouseNo = isDelivery && delivery_house_no ? String(delivery_house_no).trim() : null;
  const cleanLandmark = isDelivery && delivery_landmark ? String(delivery_landmark).trim() : null;
  const structuredParts = [
    cleanSubcity,
    cleanKebele ? `Kebele ${cleanKebele}` : null,
    cleanHouseNo ? `House/Bldg ${cleanHouseNo}` : null,
    cleanLandmark ? `Near ${cleanLandmark}` : null,
  ].filter(Boolean);
  const rawAddress = isDelivery && delivery_address ? String(delivery_address).trim() : '';
  const composedAddress = isDelivery
    ? (rawAddress || structuredParts.join(', '))
    : null;

  const hasZoneInput = Boolean(delivery_zone && String(delivery_zone).trim());
  const hasAddressInput = Boolean(composedAddress && composedAddress.trim());
  const isDeferredAddress = isDelivery && (Boolean(defer_delivery_details) || !hasZoneInput || !hasAddressInput);
  const deliveryDetailsConfirmed = !isDelivery || (hasZoneInput && hasAddressInput && !defer_delivery_details);

  const cleanZone = isDelivery && hasZoneInput ? String(delivery_zone).trim() : null;
  const cleanAddress = composedAddress ? composedAddress.trim() : null;
  const cleanLat = isDelivery && Number.isFinite(Number(delivery_lat)) ? Number(delivery_lat) : null;
  const cleanLng = isDelivery && Number.isFinite(Number(delivery_lng)) ? Number(delivery_lng) : null;
  const cleanClientKey = client_order_key ? String(client_order_key).trim() : null;
  const resolvedActorUserId = Number(customer_user_id || userId || 0) || null;
  const initialCustomerRef = normalizeCustomerRef({
    user_id: resolvedActorUserId,
    retailer_id: retailer_id || actor?.retailer_id || null,
    role: actor?.role || null,
  });

  const client = await getClient();
  let createdSaleId = null;
  let effectiveRetailerId = initialCustomerRef.retailerId;
  let effectiveCustomerUserId = initialCustomerRef.userId;

  try {
    await client.query('BEGIN');

    // Verify authenticated user & optional retailer profile are active (no fake retailer creation)
    const resolvedBuyer = await resolveBuyerAccount(client, initialCustomerRef);
    effectiveRetailerId = resolvedBuyer.retailerId;
    effectiveCustomerUserId = resolvedBuyer.userId;

    const schemaFlags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    if (!schemaFlags.hasSalesCustomerUserId && !effectiveRetailerId) {
      console.warn(`[online.service] Migration 043 required (sales.customer_user_id) for non-retailer user ${effectiveCustomerUserId}`);
      throw new AppError(
        503,
        'ORDER_SCHEMA_MIGRATION_REQUIRED',
        'Online ordering requires a pending database update (Migration 043) for your account role. Please contact an administrator or sign in with a linked retailer account.'
      );
    }

    // Idempotency return if same client_order_key was already persisted for this user/retailer
    if (cleanClientKey) {
      const ownerCond = buildOrderOwnerWhere('sales', {
        retailerId: effectiveRetailerId,
        userId: effectiveCustomerUserId,
      }, 2, schemaFlags);
      const { rows: dupRows } = await client.query(
        `SELECT sale_id FROM sales WHERE client_order_key = $1 AND ${ownerCond.sql} LIMIT 1`,
        [cleanClientKey, ...ownerCond.params]
      );
      if (dupRows.length > 0) {
        await client.query('COMMIT');
        return getRetailerOrderById({
          user_id: effectiveCustomerUserId,
          retailer_id: effectiveRetailerId,
        }, dupRows[0].sale_id);
      }
    }

    // Lock involved products deterministically & verify unreserved stock availability
    const availMap = await stockAvailability.lockAndCheckAvailability(client, items);

    // Enforce category size / unit rules & accumulate per-category quantities
    const categoryTotals = new Map();
    const categoryNames = new Map();
    let subtotal = money(0);
    const mergedItems = new Map();

    for (const item of items) {
      const pid = Number(item.product_id);
      const qty = Number(item.quantity);
      const prod = availMap.get(pid);

      if ((prod.category_name === 'Water' || prod.category_name === 'Juice') && !prod.size) {
        throw new AppError(422, 'SIZE_REQUIRED', `Size missing on ${prod.product_name}`);
      }
      if (prod.category_name === 'Soft Drinks' && prod.size) {
        throw new AppError(422, 'INVALID_VARIANT', `Soft Drinks product ${prod.product_name} cannot carry a size variant`);
      }
      if (item.expected_size !== undefined && item.expected_size !== null && String(prod.size || '') !== String(item.expected_size)) {
        throw new AppError(422, 'SIZE_MISMATCH', `Size mismatch for ${prod.product_name}`);
      }

      const prevQty = mergedItems.get(pid)?.quantity || 0;
      mergedItems.set(pid, { prod, quantity: prevQty + qty });

      const lineTotal = multiply(prod.unit_price, qty);
      subtotal = subtotal.plus(lineTotal);

      categoryTotals.set(prod.category_id, (categoryTotals.get(prod.category_id) || 0) + qty);
      categoryNames.set(prod.category_id, prod.category_name);
    }

    // Compute configurable delivery fee strictly from active delivery_rates — NEVER default to 0 silently!
    let deliveryFee = money(0);
    let totalOrderUnits = 0;
    const appliedUnitRates = new Set();

    if (isDelivery && cleanZone) {
      const drFlags = await getDeliveryRateSchemaFlags((sql, params) => client.query(sql, params));
      const feeUnitCol = drFlags.hasFeePerUnit ? 'fee_per_unit' : 'fee_per_crate AS fee_per_unit';
      const activeCol = drFlags.hasIsActive ? 'COALESCE(is_active, true) AS is_active' : 'true AS is_active';

      for (const [catId, catQty] of categoryTotals.entries()) {
        const { rows: rateRows } = await client.query(
          `SELECT fee_per_order, ${feeUnitCol}, fee_per_crate, ${activeCol}
           FROM delivery_rates
           WHERE category_id = $1 AND LOWER(TRIM(zone)) = LOWER(TRIM($2))
           LIMIT 1`,
          [catId, cleanZone]
        );
        if (rateRows.length === 0 || !rateRows[0].is_active) {
          throw new AppError(
            422,
            'DELIVERY_RATE_NOT_CONFIGURED',
            `Delivery is not available for ${categoryNames.get(catId) || 'this category'} in zone "${cleanZone}". Select My Own Transport (Free) instead.`
          );
        }
        const rate = rateRows[0];
        const unitRate =
          rate.fee_per_unit !== undefined && rate.fee_per_unit !== null
            ? rate.fee_per_unit
            : rate.fee_per_crate;
        appliedUnitRates.add(formatMoney(money(unitRate)));
        totalOrderUnits += catQty;
        deliveryFee = deliveryFee.plus(money(rate.fee_per_order)).plus(multiply(unitRate, catQty));
      }
    }

    const deliveryRateApplied =
      !isDelivery
        ? '0.00'
        : appliedUnitRates.size === 1
        ? [...appliedUnitRates][0]
        : totalOrderUnits > 0
        ? formatMoney(deliveryFee.div(totalOrderUnits))
        : null;

    const total = subtotal.plus(deliveryFee);

    if (shown_total !== undefined && shown_total !== null) {
      const shownMoney = money(shown_total);
      if (!total.equals(shownMoney)) {
        throw new AppError(
          409,
          'PRICE_CHANGED',
          `Total changed since checkout loaded (expected ETB ${formatMoney(shownMoney)}, actual ETB ${formatMoney(total)}). Please review and confirm.`
        );
      }
    }

    // Insert unpaid pending online sale — DO NOT call complete_sale() before Chapa verifies payment!
    const saleCols = ['retailer_id'];
    const saleVals = [effectiveRetailerId];
    if (schemaFlags.hasSalesCustomerUserId) {
      saleCols.push('customer_user_id');
      saleVals.push(effectiveCustomerUserId);
    }
    saleCols.push('sold_by', 'subtotal', 'delivery_fee');
    saleVals.push(userId, formatMoney(subtotal), formatMoney(deliveryFee));
    if (schemaFlags.hasSalesDeliveryRateApplied) {
      saleCols.push('delivery_rate_applied');
      saleVals.push(deliveryRateApplied);
    }
    if (schemaFlags.hasSalesDeliveryDetailsConfirmed) {
      saleCols.push('delivery_details_confirmed');
      saleVals.push(deliveryDetailsConfirmed);
    }
    saleCols.push(
      'total', 'delivery_type', 'transport_option', 'delivery_zone', 'delivery_address',
      'delivery_subcity', 'delivery_kebele', 'delivery_house_no', 'delivery_landmark',
      'delivery_lat', 'delivery_lng', 'customer_name', 'customer_phone',
      'is_online', 'client_order_key', 'status', 'payment_status', 'amount_paid', 'notes'
    );
    saleVals.push(
      formatMoney(total), resolvedDeliveryType, resolvedTransport, cleanZone, cleanAddress,
      cleanSubcity, cleanKebele, cleanHouseNo, cleanLandmark,
      cleanLat, cleanLng, cleanName, normalizedPhone,
      true, cleanClientKey, 'pending', 'unpaid', 0, notes ? String(notes).trim() : null
    );
    const salePlaceholders = saleVals.map((_, idx) => `$${idx + 1}`).join(', ');
    const { rows: [sale] } = await client.query(
      `INSERT INTO sales (${saleCols.join(', ')}) VALUES (${salePlaceholders}) RETURNING sale_id`,
      saleVals
    );
    createdSaleId = sale.sale_id;

    const ttlMinutes = stockAvailability.DEFAULT_RESERVATION_TTL_MINUTES;

    for (const { prod, quantity } of mergedItems.values()) {
      const lineTotal = multiply(prod.unit_price, quantity);
      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total, sale_unit)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [createdSaleId, prod.product_id, quantity, formatMoney(prod.unit_price), formatMoney(lineTotal), prod.unit]
      );

      if (schemaFlags.hasStockResUserId) {
        await client.query(
          `INSERT INTO stock_reservations (product_id, quantity, retailer_id, user_id, sale_id, unit, status, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'active', NOW() + make_interval(mins => $7))`,
          [prod.product_id, quantity, effectiveRetailerId, effectiveCustomerUserId, createdSaleId, prod.unit, ttlMinutes]
        );
      } else {
        await client.query(
          `INSERT INTO stock_reservations (product_id, quantity, retailer_id, sale_id, unit, status, expires_at)
           VALUES ($1, $2, $3, $4, $5, 'active', NOW() + make_interval(mins => $6))`,
          [prod.product_id, quantity, effectiveRetailerId, createdSaleId, prod.unit, ttlMinutes]
        );
      }
    }

    // Remove ONLY the checked-out items from persisted cart (preserve unselected items)
    const cartWhere = [];
    const cartParams = [];
    let cartIdx = 1;
    if (schemaFlags.hasCartUserId && effectiveCustomerUserId) {
      cartWhere.push(`user_id = $${cartIdx++}`);
      cartParams.push(effectiveCustomerUserId);
    }
    if (effectiveRetailerId) {
      cartWhere.push(`retailer_id = $${cartIdx++}`);
      cartParams.push(effectiveRetailerId);
    }
    const cart = cartWhere.length
      ? await client.query(`SELECT cart_id FROM carts WHERE ${cartWhere.join(' OR ')}`, cartParams)
      : { rows: [] };
    if (cart.rows.length > 0) {
      const cartIds = cart.rows.map((r) => r.cart_id);
      await client.query(
        'DELETE FROM cart_items WHERE cart_id = ANY($1::int[]) AND product_id = ANY($2::int[])',
        [cartIds, [...mergedItems.keys()]]
      );
    }

    await client.query(
      `INSERT INTO deliveries (sale_id, status${schemaFlags.hasDeliveryDetailsConfirmed ? ', delivery_details_confirmed' : ''})
       VALUES ($1, 'pending'${schemaFlags.hasDeliveryDetailsConfirmed ? ', $2' : ''})
       ON CONFLICT (sale_id) DO NOTHING`,
      schemaFlags.hasDeliveryDetailsConfirmed ? [createdSaleId, deliveryDetailsConfirmed] : [createdSaleId]
    );

    if (save_address && isDelivery && deliveryDetailsConfirmed && schemaFlags.hasCustomerAddressesTable && cleanAddress && cleanZone) {
      await client.query(
        `INSERT INTO customer_addresses (
           user_id, retailer_id, label, delivery_zone, delivery_subcity, delivery_kebele,
           delivery_house_no, delivery_landmark, delivery_address, delivery_lat, delivery_lng
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          effectiveCustomerUserId,
          effectiveRetailerId,
          address_label ? String(address_label).trim().slice(0, 80) : cleanZone,
          cleanZone,
          cleanSubcity,
          cleanKebele,
          cleanHouseNo,
          cleanLandmark,
          cleanAddress,
          cleanLat,
          cleanLng,
        ]
      );
    }

    if (schemaFlags.hasOrderStatusHistoryTable) {
      await client.query(
        `INSERT INTO order_status_history (sale_id, previous_status, new_status, changed_by, actor_role, reason)
         VALUES ($1, NULL, 'pending', $2, $3, $4)`,
        [
          createdSaleId,
          userId || null,
          actor?.role || 'customer',
          isDeferredAddress ? 'Order placed (delivery details pending before dispatch)' : 'Order placed',
        ]
      );
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_CREATED', 'sales', $2, $3)`,
      [
        userId,
        createdSaleId,
        JSON.stringify({
          total: formatMoney(total),
          delivery_type: resolvedDeliveryType,
          transport_option: resolvedTransport,
          delivery_zone: cleanZone,
          delivery_details_confirmed: deliveryDetailsConfirmed,
          reservation_ttl_minutes: ttlMinutes,
        }),
      ]
    );

    await recordCustomerUpdate(client, {
      saleId: createdSaleId,
      eventType: 'order_received',
      statusLabel: 'Order received',
      orderStatusSnapshot: 'pending',
      customerMessage: isDeferredAddress
        ? 'Your order request has been received. Please confirm your delivery Qebele and address before dispatch.'
        : 'Your order has been received.',
      actorUser: actor,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return getRetailerOrderById(
    { user_id: effectiveCustomerUserId, retailer_id: effectiveRetailerId },
    createdSaleId
  );
}

// ── Customer Orders History, Detail & Unpaid Cancel ─────────────────────────

function buildOrderSelectSql(flags) {
  const customerUserCol = flags?.hasSalesCustomerUserId
    ? 's.customer_user_id'
    : 'NULL::integer AS customer_user_id';
  const rateAppliedCol = flags?.hasSalesDeliveryRateApplied
    ? 's.delivery_rate_applied'
    : 'NULL::numeric AS delivery_rate_applied';
  const detailsConfirmedExpr = flags?.hasDeliveryDetailsConfirmed
    ? `COALESCE(d.delivery_details_confirmed, s.delivery_type = 'pickup' OR (s.delivery_zone IS NOT NULL AND s.delivery_address IS NOT NULL)) AS delivery_details_confirmed`
    : `(s.delivery_type = 'pickup' OR (s.delivery_zone IS NOT NULL AND s.delivery_address IS NOT NULL)) AS delivery_details_confirmed`;
  const returnsExpr = flags?.hasOrderReturnsTable
    ? `COALESCE(
         (SELECT json_agg(
            json_build_object(
              'return_id', rret.return_id,
              'sale_id', rret.sale_id,
              'status', rret.status,
              'reason', rret.reason,
              'refund_decision', rret.refund_decision,
              'refund_amount', rret.refund_amount,
              'refund_reference', rret.refund_reference,
              'refund_note', rret.refund_note,
              'admin_note', rret.admin_note,
              'rejection_reason', rret.rejection_reason,
              'reviewed_at', rret.reviewed_at,
              'stock_restored_at', rret.stock_restored_at,
              'created_at', rret.created_at,
              'items', COALESCE(
                (SELECT json_agg(
                   json_build_object(
                     'return_item_id', ri.return_item_id,
                     'sale_item_id', ri.sale_item_id,
                     'product_id', ri.product_id,
                     'product_name', rp.name,
                     'size', rp.size,
                     'unit', ri.unit,
                     'requested_quantity', ri.requested_quantity,
                     'received_quantity', ri.received_quantity,
                     'sellable_quantity', ri.sellable_quantity,
                     'damaged_quantity', ri.damaged_quantity,
                     'expired_quantity', ri.expired_quantity,
                     'unsuitable_quantity', ri.unsuitable_quantity,
                     'inspection_condition', ri.inspection_condition,
                     'inspection_note', ri.inspection_note
                   ) ORDER BY ri.return_item_id
                 )
                 FROM order_return_items ri
                 JOIN products rp ON rp.product_id = ri.product_id
                 WHERE ri.return_id = rret.return_id),
                '[]'::json
              )
            ) ORDER BY rret.created_at DESC, rret.return_id DESC
          )
          FROM order_returns rret
          WHERE rret.sale_id = s.sale_id),
         '[]'::json
       ) AS returns`
    : `'[]'::json AS returns`;
  const statusHistoryExpr = flags?.hasOrderStatusHistoryTable
    ? `COALESCE(
         (SELECT json_agg(
            json_build_object(
              'history_id', osh.history_id,
              'previous_status', osh.previous_status,
              'new_status', osh.new_status,
              'actor_role', osh.actor_role,
              'reason', osh.reason,
              'created_at', osh.created_at
            ) ORDER BY osh.created_at ASC, osh.history_id ASC
          )
          FROM order_status_history osh
          WHERE osh.sale_id = s.sale_id),
         '[]'::json
       ) AS status_history`
    : `'[]'::json AS status_history`;

  const stockLeftExpr = flags?.hasSalesStockDeductedAt
    ? `(s.stock_deducted_at IS NOT NULL OR s.status = 'completed' OR COALESCE(d.status, 'pending') IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered')) AS stock_left,`
    : `(s.status = 'completed' OR COALESCE(d.status, 'pending') IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered')) AS stock_left,`;
  return `
  SELECT s.sale_id, s.retailer_id, ${customerUserCol}, s.subtotal, s.delivery_fee, ${rateAppliedCol}, s.total,
         s.delivery_type, COALESCE(s.transport_option, CASE WHEN s.delivery_type = 'owner_delivery' THEN 'company_vehicle' ELSE 'own_transport' END) AS transport_option,
         s.delivery_zone, s.delivery_address,
         s.delivery_subcity, s.delivery_kebele, s.delivery_house_no, s.delivery_landmark,
         s.delivery_lat, s.delivery_lng,
         ${detailsConfirmedExpr},
         ${stockLeftExpr}
         s.customer_name, s.customer_phone, s.is_online,
         s.status, s.payment_status, s.amount_paid AS total_paid,
         (s.total - s.amount_paid) AS balance, s.void_reason, s.notes, s.created_at,
         s.order_review_status, s.correction_message, s.correction_requested_at,
         s.customer_correction_note, s.correction_resubmitted_at, s.correction_history,
         s.previous_status, s.refund_status, s.refund_reference, s.refund_note, s.refund_updated_at,
         d.delivery_id,
         CASE
           WHEN s.order_review_status = 'rejected' OR d.status = 'rejected' THEN 'rejected'
           WHEN s.status = 'voided' OR d.status = 'cancelled' THEN 'cancelled'
           ELSE COALESCE(d.status, 'pending')
         END AS delivery_status,
         d.delivered_at,
         d.driver_assigned_at, d.customer_confirmed_at,
         u.full_name AS driver_name, u.phone AS driver_phone, cd.vehicle_label AS driver_vehicle,
         (SELECT MAX(sr.expires_at)
          FROM stock_reservations sr
          WHERE sr.sale_id = s.sale_id AND sr.status = 'active') AS reservation_expires_at,
         (SELECT json_build_object(
            'chapa_id', ct.chapa_id,
            'tx_ref', ct.tx_ref,
            'merchant_reference', ct.tx_ref,
            'chapa_reference', ct.chapa_reference,
            'amount', ct.amount,
            'currency', ct.currency,
            'status', ct.status,
            'checkout_url', ct.checkout_url,
            'chapa_charge', (ct.raw_response->'data'->>'charge')::numeric,
            'verified_at', ct.verified_at,
            'last_error', ct.last_error
          )
          FROM chapa_transactions ct
          WHERE ct.sale_id = s.sale_id
          ORDER BY ct.chapa_id DESC
          LIMIT 1) AS chapa,
         COALESCE(
           (SELECT json_agg(
              json_build_object(
                'item_id', si.item_id,
                'product_id', si.product_id,
                'product_name', pr.name,
                'brand_name', b.name,
                'category_name', c.name,
                'size', pr.size,
                'container', pr.container,
                'sale_unit', si.sale_unit,
                'image_url', pr.image_url,
                'quantity', si.quantity,
                'unit_price', si.unit_price,
                'line_total', si.line_total
              ) ORDER BY si.item_id
            )
            FROM sale_items si
            JOIN products pr ON pr.product_id = si.product_id
            LEFT JOIN brands b ON b.brand_id = pr.brand_id
            LEFT JOIN categories c ON c.category_id = pr.category_id
            WHERE si.sale_id = s.sale_id),
           '[]'::json
         ) AS items,
         COALESCE(
           (SELECT json_agg(
              json_build_object(
                'request_id', orq.request_id,
                'sale_id', orq.sale_id,
                'request_type', orq.request_type,
                'status', orq.status,
                'reason', orq.reason,
                'requested_changes', orq.requested_changes,
                'current_snapshot', orq.current_snapshot,
                'requires_admin_review', orq.requires_admin_review,
                'admin_response', orq.admin_response,
                'customer_message', orq.customer_message,
                'reviewed_by_name', orq.reviewed_by_name,
                'reviewed_at', orq.reviewed_at,
                'created_at', orq.created_at
              ) ORDER BY orq.created_at DESC, orq.request_id DESC
            )
            FROM order_requests orq
            WHERE orq.sale_id = s.sale_id),
           '[]'::json
         ) AS customer_requests,
         COALESCE(
           (SELECT json_agg(
              json_build_object(
                'update_id', ocu.update_id,
                'sale_id', ocu.sale_id,
                'event_type', ocu.event_type,
                'status_label', ocu.status_label,
                'order_status_snapshot', ocu.order_status_snapshot,
                'customer_message', ocu.customer_message,
                'request_id', ocu.request_id,
                'created_at', ocu.created_at
              ) ORDER BY ocu.created_at ASC, ocu.update_id ASC
            )
            FROM order_customer_updates ocu
            WHERE ocu.sale_id = s.sale_id AND ocu.is_customer_visible = true),
           '[]'::json
         ) AS customer_updates,
         ${returnsExpr},
         ${statusHistoryExpr}
  FROM sales s
  LEFT JOIN deliveries d ON d.sale_id = s.sale_id
  LEFT JOIN users u ON u.user_id = d.driver_id
  LEFT JOIN company_drivers cd ON cd.user_id = d.driver_id
`;
}

async function getRetailerOrders(customerOrRetailerId) {
  const customer = normalizeCustomerRef(customerOrRetailerId);
  const flags = await getOrderSchemaFlags(query);
  const ownerWhere = buildOrderOwnerWhere('s', customer, 1, flags);
  const { rows } = await query(
    `${buildOrderSelectSql(flags)}
     WHERE ${ownerWhere.sql}
     ORDER BY s.created_at DESC`,
    ownerWhere.params
  );
  return rows;
}

async function getRetailerOrderById(customerOrRetailerId, saleId) {
  const customer = normalizeCustomerRef(customerOrRetailerId);
  const flags = await getOrderSchemaFlags(query);
  const ownerWhere = buildOrderOwnerWhere('s', customer, 2, flags);
  const { rows } = await query(
    `${buildOrderSelectSql(flags)}
     WHERE s.sale_id = $1 AND ${ownerWhere.sql}`,
    [saleId, ...ownerWhere.params]
  );
  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Order not found');
  }
  return rows[0];
}

async function cancelUnpaidOrder(customerOrRetailerId, saleId, userId) {
  const customer = normalizeCustomerRef(customerOrRetailerId, { user_id: userId });
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    const custCol = flags.hasSalesCustomerUserId
      ? 'customer_user_id'
      : 'NULL::integer AS customer_user_id';
    const { rows: [sale] } = await client.query(
      `SELECT s.sale_id, s.retailer_id, ${custCol}, s.status, s.payment_status,
              COALESCE(d.status, 'pending') AS delivery_status
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 FOR UPDATE OF s`,
      [saleId]
    );
    if (!sale || !isOrderOwnedByCustomer(sale, customer)) {
      throw new AppError(404, 'NOT_FOUND', 'Order not found');
    }
    if (sale.status === 'voided' || sale.delivery_status === 'cancelled') {
      await client.query('COMMIT');
      return getRetailerOrderById(customerOrRetailerId, saleId);
    }
    if (['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(sale.delivery_status)) {
      throw new AppError(
        422,
        'CANCEL_AFTER_DISPATCH_BLOCKED',
        'This order has already been dispatched and is on its way, so it can no longer be cancelled.'
      );
    }
    if (sale.status === 'completed' || sale.payment_status === 'paid') {
      throw new AppError(409, 'CANNOT_CANCEL_PAID_ORDER', 'Paid orders require submitting a cancellation request for admin review.');
    }

    await client.query(
      `UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
    await client.query(
      `UPDATE chapa_transactions SET status = 'cancelled', last_error = 'Cancelled by customer'
       WHERE sale_id = $1 AND status = 'pending'`,
      [saleId]
    );
    await client.query(
      `UPDATE sales
       SET status = 'voided',
           void_reason = 'Cancelled by customer',
           voided_by = $2,
           voided_at = NOW()
       WHERE sale_id = $1`,
      [saleId, userId]
    );
    await client.query(
      `UPDATE deliveries
       SET previous_status = status, status = 'cancelled', status_changed_by = $2, status_changed_at = NOW(), updated_at = NOW()
       WHERE sale_id = $1 AND status <> 'cancelled'`,
      [saleId, userId]
    );
    if (flags.hasOrderStatusHistoryTable) {
      await client.query(
        `INSERT INTO order_status_history (sale_id, previous_status, new_status, changed_by, actor_role, reason)
         VALUES ($1, $2, 'cancelled', $3, $4, 'Cancelled by customer before dispatch')`,
        [saleId, sale.delivery_status || 'pending', userId, customer.role || 'customer']
      );
    }
    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_CANCELLED', 'sales', $2, $3)`,
      [userId, saleId, JSON.stringify({ by: customer.role || 'customer' })]
    );
    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'cancelled',
      statusLabel: 'Cancelled',
      orderStatusSnapshot: 'cancelled',
      customerMessage: 'Your unpaid order was cancelled and reserved stock was released.',
      actorUser: { user_id: userId, role: customer.role || 'customer' },
    });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getRetailerOrderById(customerOrRetailerId, saleId);
}

// ── Admin Delivery & Pickup Management ──────────────────────────────────────

const CUSTOMER_STATUS_LABELS = {
  pending: { label: 'Pending Confirmation', message: 'Your order request has been received and is pending confirmation.' },
  confirmed: { label: 'Confirmed', message: 'Wube Beverage has confirmed your order.' },
  processing: { label: 'Processing', message: 'Your order is being prepared at the warehouse.' },
  ready_for_dispatch: { label: 'Ready for Dispatch', message: 'Your order is packed and ready for dispatch or pickup.' },
  assigned: { label: 'Driver Assigned', message: 'A Wube company driver has been assigned to your order.' },
  dispatched: { label: 'Dispatched', message: 'Your order has been dispatched and is on its way.' },
  out_for_delivery: { label: 'Dispatched', message: 'Your order has been dispatched and is on its way.' },
  in_transit: { label: 'Dispatched', message: 'Your order has been dispatched and is on its way.' },
  delivered: { label: 'Delivered', message: 'Your order has been delivered.' },
  failed_delivery: { label: 'Delivery Update', message: 'Delivery could not be completed on this attempt. Our team will contact you.' },
  cancelled: { label: 'Cancelled', message: 'Your order has been cancelled.' },
  rejected: { label: 'Rejected', message: 'Your order request was declined by the store.' },
};

async function recordCustomerUpdate(
  client,
  {
    saleId,
    eventType,
    statusLabel,
    orderStatusSnapshot = null,
    customerMessage = null,
    internalNote = null,
    actorUser = null,
    requestId = null,
    isCustomerVisible = true,
  }
) {
  await client.query(
    `INSERT INTO order_customer_updates (
       sale_id, event_type, status_label, order_status_snapshot,
       customer_message, internal_note, actor_user_id, actor_name,
       actor_role, request_id, is_customer_visible
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      saleId,
      eventType,
      statusLabel,
      orderStatusSnapshot,
      customerMessage ? String(customerMessage).trim() : null,
      internalNote ? String(internalNote).trim() : null,
      actorUser?.user_id || null,
      actorUser?.full_name || null,
      actorUser?.role || null,
      requestId,
      Boolean(isCustomerVisible),
    ]
  );
}

const ALLOWED_TRANSITIONS = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['processing', 'assigned', 'cancelled', 'rejected'],
  processing: ['ready_for_dispatch', 'assigned', 'cancelled'],
  ready_for_dispatch: ['assigned', 'dispatched', 'out_for_delivery', 'delivered', 'cancelled'],
  assigned: ['processing', 'ready_for_dispatch', 'dispatched', 'out_for_delivery', 'in_transit', 'delivered', 'failed_delivery', 'cancelled'],
  dispatched: ['out_for_delivery', 'in_transit', 'delivered', 'failed_delivery'],
  in_transit: ['delivered', 'failed_delivery'],
  out_for_delivery: ['delivered', 'failed_delivery'],
  failed_delivery: ['assigned', 'dispatched', 'out_for_delivery', 'cancelled'],
  delivered: [],
  cancelled: [],
  rejected: [],
};

const PRE_DISPATCH_CUSTOMER_CANCEL_STATUSES = ['pending', 'confirmed', 'processing', 'ready_for_dispatch'];
const POST_DISPATCH_LOCKED_STATUSES = ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'];

async function getDeliveries(
  {
    fulfillment_type = 'all',
    delivery_status,
    status,
    payment_status,
    delivery_zone,
    driver_id,
    search,
    date_from,
    date_to,
    page = 1,
    page_size = 25,
  } = {},
  actorUser = null
) {
  const effectiveStatus = delivery_status || status;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(page_size, 10) || 25));
  const offset = (pageNum - 1) * limitNum;

  let baseWhere = `WHERE (s.is_online = true OR d.delivery_id IS NOT NULL)`;
  const params = [];
  let idx = 1;

  // Enforce strict driver row scoping
  if (actorUser?.role === 'driver') {
    baseWhere += ` AND s.delivery_type = 'owner_delivery' AND d.driver_id = $${idx++}`;
    params.push(actorUser.user_id);
  } else if (driver_id) {
    baseWhere += ` AND d.driver_id = $${idx++}`;
    params.push(Number(driver_id));
  }

  if (fulfillment_type === 'owner_delivery' || fulfillment_type === 'pickup') {
    baseWhere += ` AND s.delivery_type = $${idx++}`;
    params.push(fulfillment_type);
  }

  if (effectiveStatus) {
    if (effectiveStatus === 'awaiting_payment') {
      baseWhere += ` AND s.payment_status = 'unpaid' AND s.status = 'pending'`;
    } else if (effectiveStatus === 'pending_confirmation') {
      baseWhere += ` AND s.status <> 'voided' AND COALESCE(d.status, 'pending') = 'pending'`;
    } else if (effectiveStatus === 'ready_for_dispatch') {
      baseWhere += ` AND COALESCE(d.status, '') IN ('ready_for_dispatch', 'assigned')`;
    } else if (effectiveStatus === 'out_for_delivery' || effectiveStatus === 'dispatched') {
      baseWhere += ` AND d.status IN ('dispatched', 'out_for_delivery', 'in_transit')`;
    } else if (effectiveStatus === 'rejected') {
      baseWhere += ` AND (COALESCE(d.status, '') = 'rejected' OR s.order_review_status = 'rejected')`;
    } else {
      baseWhere += ` AND COALESCE(d.status, CASE WHEN s.status = 'voided' THEN 'cancelled' ELSE 'pending' END) = $${idx++}`;
      params.push(effectiveStatus);
    }
  }

  if (payment_status) {
    baseWhere += ` AND s.payment_status = $${idx++}`;
    params.push(payment_status);
  }

  if (delivery_zone) {
    baseWhere += ` AND LOWER(TRIM(COALESCE(s.delivery_zone, r.zone, ''))) = LOWER(TRIM($${idx++}))`;
    params.push(delivery_zone);
  }

  if (date_from) {
    baseWhere += ` AND (s.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date >= $${idx++}::date`;
    params.push(date_from);
  }
  if (date_to) {
    baseWhere += ` AND (s.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date <= $${idx++}::date`;
    params.push(date_to);
  }

  if (search && String(search).trim()) {
    const rawSearch = String(search).trim();
    const numericId = /^\d+$/.test(rawSearch.replace(/^#/, '')) ? parseInt(rawSearch.replace(/^#/, ''), 10) : null;
    const phoneVariants = ethiopianPhoneVariants(rawSearch);
    const searchParamIdx = idx++;
    params.push(`%${rawSearch}%`);

    let searchClause = `(
      COALESCE(s.customer_name, '') ILIKE $${searchParamIdx}
      OR r.business_name ILIKE $${searchParamIdx}
      OR COALESCE(s.customer_phone, '') ILIKE $${searchParamIdx}
      OR COALESCE(r.phone, '') ILIKE $${searchParamIdx}
      OR COALESCE(s.delivery_zone, '') ILIKE $${searchParamIdx}
      OR EXISTS (
        SELECT 1 FROM chapa_transactions ct
        WHERE ct.sale_id = s.sale_id AND (ct.tx_ref ILIKE $${searchParamIdx} OR COALESCE(ct.chapa_reference, '') ILIKE $${searchParamIdx})
      )`;

    if (numericId !== null) {
      const idIdx = idx++;
      params.push(numericId);
      searchClause += ` OR s.sale_id = $${idIdx} OR d.delivery_id = $${idIdx}`;
    }
    if (phoneVariants.length > 0) {
      const pIdx = idx++;
      params.push(phoneVariants);
      searchClause += ` OR s.customer_phone = ANY($${pIdx}::text[]) OR r.phone = ANY($${pIdx}::text[])`;
    }
    searchClause += `)`;
    baseWhere += ` AND ${searchClause}`;
  }

  const delivFlags = await getOrderSchemaFlags(query);
  const custJoinExpr = delivFlags.hasSalesCustomerUserId
    ? 'COALESCE(s.customer_user_id, s.sold_by)'
    : 's.sold_by';
  const fromJoin = `
    FROM sales s
    LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
    LEFT JOIN users cu ON cu.user_id = ${custJoinExpr}
    LEFT JOIN deliveries d ON d.sale_id = s.sale_id
    LEFT JOIN users u ON u.user_id = d.driver_id
    LEFT JOIN company_drivers cd ON cd.user_id = d.driver_id
  `;

  const countSql = `SELECT COUNT(*)::int AS total ${fromJoin} ${baseWhere}`;
  const { rows: countRows } = await query(countSql, params);
  const total = countRows[0]?.total || 0;

  const summaryScopeWhere =
    actorUser?.role === 'driver'
      ? `WHERE (s.is_online = true OR d.delivery_id IS NOT NULL) AND s.delivery_type = 'owner_delivery' AND d.driver_id = $1`
      : `WHERE (s.is_online = true OR d.delivery_id IS NOT NULL)`;
  const summaryParams = actorUser?.role === 'driver' ? [actorUser.user_id] : [];

  const returnCountExpr = delivFlags.hasOrderReturnsTable
    ? `(SELECT COUNT(*)::int FROM order_returns WHERE status IN ('requested', 'under_review'))`
    : '0';

  const { rows: summaryRows } = await query(
    `SELECT
       COUNT(*)::int AS total_orders,
       COUNT(*) FILTER (WHERE s.delivery_type = 'owner_delivery')::int AS delivery_orders,
       COUNT(*) FILTER (WHERE s.delivery_type = 'pickup')::int AS pickup_orders,
       COUNT(*) FILTER (WHERE s.payment_status = 'unpaid' AND s.status = 'pending')::int AS awaiting_payment,
       COUNT(*) FILTER (WHERE s.status <> 'voided' AND COALESCE(d.status, 'pending') = 'pending')::int AS pending_confirmation,
       COUNT(*) FILTER (WHERE s.payment_status = 'paid' AND COALESCE(d.status, 'pending') = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') = 'confirmed')::int AS confirmed,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') = 'processing')::int AS processing,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') IN ('confirmed', 'processing'))::int AS confirmed_or_processing,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') IN ('ready_for_dispatch', 'assigned'))::int AS ready_for_dispatch,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') IN ('ready_for_dispatch', 'assigned'))::int AS ready_or_assigned,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') IN ('dispatched', 'out_for_delivery', 'in_transit'))::int AS dispatched,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') IN ('dispatched', 'out_for_delivery', 'in_transit'))::int AS out_for_delivery,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') = 'delivered')::int AS delivered,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') = 'rejected' OR s.order_review_status = 'rejected')::int AS rejected,
       COUNT(*) FILTER (WHERE COALESCE(d.status, '') IN ('failed_delivery', 'cancelled', 'rejected') OR s.status = 'voided')::int AS failed_or_cancelled,
       (SELECT COUNT(*)::int FROM order_requests WHERE status = 'pending' AND request_type = 'cancellation') AS cancellation_requests,
       ${returnCountExpr} AS return_requests,
       (SELECT COUNT(*)::int FROM order_requests WHERE status = 'pending') AS pending_customer_requests
     ${fromJoin}
     ${summaryScopeWhere}`,
    summaryParams
  );

  const listDelivConfirmedCol = delivFlags.hasDeliveryDetailsConfirmed
    ? `COALESCE(d.delivery_details_confirmed, s.delivery_type = 'pickup' OR (s.delivery_zone IS NOT NULL AND s.delivery_address IS NOT NULL))`
    : `(s.delivery_type = 'pickup' OR (s.delivery_zone IS NOT NULL AND s.delivery_address IS NOT NULL))`;
  const listReturnsCountExpr = delivFlags.hasOrderReturnsTable
    ? `(SELECT COUNT(*)::int FROM order_returns oret WHERE oret.sale_id = s.sale_id AND oret.status IN ('requested', 'under_review'))`
    : '0';

  const listStockLeftExpr = delivFlags.hasSalesStockDeductedAt
    ? `(s.stock_deducted_at IS NOT NULL OR s.status = 'completed' OR COALESCE(d.status, 'pending') IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered') OR EXISTS (SELECT 1 FROM sale_allocations sa JOIN sale_items si ON si.item_id = sa.sale_item_id WHERE si.sale_id = s.sale_id)) AS stock_left`
    : `(s.status = 'completed' OR COALESCE(d.status, 'pending') IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered') OR EXISTS (SELECT 1 FROM sale_allocations sa JOIN sale_items si ON si.item_id = sa.sale_item_id WHERE si.sale_id = s.sale_id)) AS stock_left`;

  const listSql = `
    SELECT d.delivery_id, s.sale_id, s.delivery_type,
           COALESCE(s.transport_option, CASE WHEN s.delivery_type = 'owner_delivery' THEN 'company_vehicle' ELSE 'own_transport' END) AS transport_option,
           s.subtotal, s.delivery_fee, s.total,
           s.status AS sale_status, s.payment_status, s.amount_paid,
           ${listStockLeftExpr},
           s.customer_name, COALESCE(s.customer_phone, r.phone) AS customer_phone,
           COALESCE(s.delivery_zone, r.zone) AS zone,
           COALESCE(s.delivery_address, r.address) AS address,
           ${listDelivConfirmedCol} AS delivery_details_confirmed,
           s.delivery_subcity, s.delivery_kebele, s.delivery_house_no, s.delivery_landmark,
           s.delivery_lat, s.delivery_lng,
           s.notes AS order_notes, s.created_at,
           s.order_review_status, s.refund_status, s.previous_status AS sale_previous_status,
           r.retailer_id, COALESCE(r.business_name, cu.full_name, s.customer_name, 'Online Customer') AS retailer_name,
           d.driver_id, cd.company_driver_id,
           COALESCE(cd.full_name, u.full_name) AS driver_name,
           COALESCE(cd.phone, u.phone) AS driver_phone,
           cd.vehicle_label AS driver_vehicle,
           d.driver_assigned_at, d.customer_confirmed_at,
           CASE
             WHEN s.order_review_status = 'rejected' OR d.status = 'rejected' THEN 'rejected'
             WHEN s.status = 'voided' OR d.status = 'cancelled' THEN 'cancelled'
             ELSE COALESCE(d.status, 'pending')
           END AS status,
           d.previous_status, d.status_changed_at, d.delivered_at, d.notes AS delivery_notes,
           (SELECT ct.tx_ref FROM chapa_transactions ct WHERE ct.sale_id = s.sale_id ORDER BY ct.chapa_id DESC LIMIT 1) AS chapa_tx_ref,
           (SELECT ct.status FROM chapa_transactions ct WHERE ct.sale_id = s.sale_id ORDER BY ct.chapa_id DESC LIMIT 1) AS chapa_status,
           (SELECT ct.last_error FROM chapa_transactions ct WHERE ct.sale_id = s.sale_id ORDER BY ct.chapa_id DESC LIMIT 1) AS chapa_last_error,
           (SELECT COUNT(*)::int FROM order_requests orq WHERE orq.sale_id = s.sale_id AND orq.status = 'pending') AS pending_requests_count,
           ${listReturnsCountExpr} AS pending_returns_count,
           (SELECT COUNT(*)::int FROM sale_items si WHERE si.sale_id = s.sale_id) AS item_count,
           COALESCE(
             (SELECT json_agg(
                json_build_object(
                  'item_id', si.item_id,
                  'product_id', si.product_id,
                  'product_name', pr.name,
                  'brand_name', b.name,
                  'size', pr.size,
                  'sale_unit', si.sale_unit,
                  'quantity', si.quantity
                ) ORDER BY si.item_id
              )
              FROM sale_items si
              JOIN products pr ON pr.product_id = si.product_id
              LEFT JOIN brands b ON b.brand_id = pr.brand_id
              WHERE si.sale_id = s.sale_id),
             '[]'::json
           ) AS items
    ${fromJoin}
    ${baseWhere}
    ORDER BY s.created_at DESC, s.sale_id DESC
    LIMIT $${idx++} OFFSET $${idx++}
  `;
  const { rows: items } = await query(listSql, [...params, limitNum, offset]);

  const summaryCounts = summaryRows[0] || {};
  if (actorUser?.role === 'driver') {
    delete summaryCounts.pending_customer_requests;
    delete summaryCounts.awaiting_payment;
  }

  const sanitizedItems = actorUser?.role === 'driver'
    ? items.map((row) => {
        const isDispatchEligible = row.payment_status === 'paid' && row.sale_status !== 'voided';
        const {
          subtotal,
          delivery_fee,
          total,
          payment_status,
          amount_paid,
          refund_status,
          order_review_status,
          sale_previous_status,
          chapa_tx_ref,
          chapa_status,
          chapa_last_error,
          pending_requests_count,
          ...driverSafeRow
        } = row;
        return {
          ...driverSafeRow,
          is_dispatch_eligible: isDispatchEligible,
        };
      })
    : items;

  return {
    items: sanitizedItems,
    summary_counts: summaryCounts,
    pagination: {
      page: pageNum,
      page_size: limitNum,
      total,
      total_pages: Math.max(1, Math.ceil(total / limitNum)),
    },
  };
}

async function getDeliveryOrderDetail(saleId, actorUser) {
  const flags = await getOrderSchemaFlags(query);
  const custJoinExpr = flags.hasSalesCustomerUserId
    ? 'COALESCE(s.customer_user_id, s.sold_by)'
    : 's.sold_by';
  const detailDelivConfirmedExpr = flags.hasDeliveryDetailsConfirmed
    ? `COALESCE(d.delivery_details_confirmed, s.delivery_type = 'pickup' OR (s.delivery_zone IS NOT NULL AND s.delivery_address IS NOT NULL))`
    : `(s.delivery_type = 'pickup' OR (s.delivery_zone IS NOT NULL AND s.delivery_address IS NOT NULL))`;
  const detailStockLeftExpr = flags.hasSalesStockDeductedAt
    ? `(s.stock_deducted_at IS NOT NULL OR s.status = 'completed' OR COALESCE(d.status, 'pending') IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered') OR EXISTS (SELECT 1 FROM sale_allocations sa JOIN sale_items si ON si.item_id = sa.sale_item_id WHERE si.sale_id = s.sale_id)) AS stock_left`
    : `(s.status = 'completed' OR COALESCE(d.status, 'pending') IN ('dispatched', 'out_for_delivery', 'in_transit', 'delivered') OR EXISTS (SELECT 1 FROM sale_allocations sa JOIN sale_items si ON si.item_id = sa.sale_item_id WHERE si.sale_id = s.sale_id)) AS stock_left`;
  const { rows } = await query(
    `SELECT s.sale_id, s.retailer_id, s.subtotal, s.delivery_fee, s.total,
            s.delivery_type, COALESCE(s.transport_option, CASE WHEN s.delivery_type = 'owner_delivery' THEN 'company_vehicle' ELSE 'own_transport' END) AS transport_option,
            s.delivery_zone, s.delivery_address,
            ${detailDelivConfirmedExpr} AS delivery_details_confirmed,
            ${detailStockLeftExpr},
            s.delivery_subcity, s.delivery_kebele, s.delivery_house_no, s.delivery_landmark,
            s.delivery_lat, s.delivery_lng,
            s.customer_name, COALESCE(s.customer_phone, r.phone) AS customer_phone,
            s.status AS sale_status, s.payment_status, s.amount_paid,
            s.void_reason, s.notes AS order_notes, s.created_at,
            s.order_review_status, s.correction_message, s.correction_requested_by, s.correction_requested_at,
            s.customer_correction_note, s.correction_resubmitted_at, s.correction_history,
            s.previous_status AS sale_previous_status, s.refund_status, s.refund_reference, s.refund_note, s.refund_updated_at,
            COALESCE(r.business_name, cu.full_name, s.customer_name, 'Online Customer') AS retailer_name, r.phone AS retailer_phone, r.zone AS retailer_zone,
            d.delivery_id, d.driver_id, cd.company_driver_id,
            COALESCE(cd.full_name, dr.full_name) AS driver_name,
            COALESCE(cd.phone, dr.phone) AS driver_phone,
            cd.vehicle_label AS driver_vehicle,
            d.driver_assigned_at, d.driver_assigned_by, ab.full_name AS driver_assigned_by_name,
            d.assignment_history, d.customer_confirmed_at, d.customer_confirmed_by,
            CASE
              WHEN s.order_review_status = 'rejected' OR d.status = 'rejected' THEN 'rejected'
              WHEN s.status = 'voided' OR d.status = 'cancelled' THEN 'cancelled'
              ELSE COALESCE(d.status, 'pending')
            END AS status,
            d.previous_status, d.status_changed_by, ch.full_name AS status_changed_by_name,
            d.status_changed_at, d.delivered_at, d.notes AS delivery_notes
     FROM sales s
     LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
     LEFT JOIN users cu ON cu.user_id = ${custJoinExpr}
     LEFT JOIN deliveries d ON d.sale_id = s.sale_id
     LEFT JOIN users dr ON dr.user_id = d.driver_id
     LEFT JOIN company_drivers cd ON cd.user_id = d.driver_id
     LEFT JOIN users ab ON ab.user_id = d.driver_assigned_by
     LEFT JOIN users ch ON ch.user_id = d.status_changed_by
     WHERE s.sale_id = $1`,
    [saleId]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Order not found');
  const order = rows[0];

  if (actorUser?.role === 'driver') {
    if (order.delivery_type !== 'owner_delivery' || Number(order.driver_id) !== Number(actorUser.user_id)) {
      throw new AppError(403, 'FORBIDDEN', 'Drivers can only inspect their own assigned deliveries');
    }
  }

  const { rows: items } = await query(
    `SELECT si.item_id, si.product_id, pr.name AS product_name, b.name AS brand_name,
            c.name AS category_name, pr.size, pr.container, si.sale_unit, pr.image_url,
            si.quantity, si.unit_price, si.line_total
     FROM sale_items si
     JOIN products pr ON pr.product_id = si.product_id
     LEFT JOIN brands b ON b.brand_id = pr.brand_id
     LEFT JOIN categories c ON c.category_id = pr.category_id
     WHERE si.sale_id = $1
     ORDER BY si.item_id`,
    [saleId]
  );

  const { rows: chapaAttempts } = await query(
    `SELECT chapa_id, tx_ref AS merchant_reference, chapa_reference, amount, currency,
            status, verification_count, verified_at, fulfillment_completed_at, last_error, created_at
     FROM chapa_transactions
     WHERE sale_id = $1
     ORDER BY chapa_id DESC`,
    [saleId]
  );

  const { rows: timeline } = await query(
    `SELECT al.id AS log_id, al.action, al.entity, al.entity_id, al.details, al.created_at,
            u.full_name AS actor_name, u.role AS actor_role
     FROM audit_log al
     LEFT JOIN users u ON u.user_id = al.user_id
     WHERE (al.entity = 'sales' AND al.entity_id = $1)
        OR ($2::int IS NOT NULL AND al.entity = 'deliveries' AND al.entity_id = $2)
     ORDER BY al.created_at ASC, al.id ASC`,
    [saleId, order.delivery_id || null]
  );

  const isDriver = actorUser?.role === 'driver';
  const { rows: requestRows } = isDriver
    ? { rows: [] }
    : await query(
        `SELECT request_id, sale_id, retailer_id, requested_by, request_type, status, reason,
                requested_changes, current_snapshot, requires_admin_review,
                admin_response, customer_message, internal_note,
                reviewed_by, reviewed_by_name, reviewed_at, created_at, updated_at
         FROM order_requests
         WHERE sale_id = $1
         ORDER BY created_at DESC, request_id DESC`,
        [saleId]
      );

  const { rows: customerUpdates } = await query(
    isDriver
      ? `SELECT update_id, sale_id, event_type, status_label, order_status_snapshot,
                customer_message, request_id, created_at
         FROM order_customer_updates
         WHERE sale_id = $1 AND is_customer_visible = true
         ORDER BY created_at ASC, update_id ASC`
      : `SELECT update_id, sale_id, event_type, status_label, order_status_snapshot,
                customer_message, internal_note, actor_user_id, actor_name, actor_role,
                request_id, is_customer_visible, created_at
         FROM order_customer_updates
         WHERE sale_id = $1
         ORDER BY created_at ASC, update_id ASC`,
    [saleId]
  );

  if (isDriver) {
    const isDispatchEligible = order.payment_status === 'paid' && order.sale_status !== 'voided';
    const {
      subtotal,
      delivery_fee,
      total,
      payment_status,
      amount_paid,
      order_review_status,
      correction_message,
      correction_requested_by,
      correction_requested_at,
      customer_correction_note,
      correction_resubmitted_at,
      correction_history,
      sale_previous_status,
      refund_status,
      refund_reference,
      refund_note,
      refund_updated_at,
      ...driverOrder
    } = order;

    const driverItems = items.map(({ unit_price, line_total, ...safeItem }) => safeItem);
    const driverTimeline = timeline
      .filter((t) =>
        [
          'ONLINE_ORDER_DRIVER_ASSIGNED',
          'DELIVERY_STATUS_UPDATED',
          'ONLINE_DELIVERY_COMPLETED',
          'CUSTOMER_DELIVERY_CONFIRMED',
        ].includes(t.action)
      )
      .map(({ details, ...rest }) => rest);

    return {
      ...driverOrder,
      is_dispatch_eligible: isDispatchEligible,
      items: driverItems,
      timeline: driverTimeline,
      requests: [],
      customer_updates: customerUpdates,
    };
  }

  const { rows: returnRows } = !isDriver && flags.hasOrderReturnsTable
    ? await query(
        `SELECT oret.*,
                COALESCE(
                  (SELECT json_agg(
                     json_build_object(
                       'return_item_id', ri.return_item_id,
                       'sale_item_id', ri.sale_item_id,
                       'product_id', ri.product_id,
                       'product_name', rp.name,
                       'size', rp.size,
                       'unit', ri.unit,
                       'requested_quantity', ri.requested_quantity,
                       'received_quantity', ri.received_quantity,
                       'sellable_quantity', ri.sellable_quantity,
                       'damaged_quantity', ri.damaged_quantity,
                       'expired_quantity', ri.expired_quantity,
                       'unsuitable_quantity', ri.unsuitable_quantity,
                       'inspection_condition', ri.inspection_condition,
                       'inspection_note', ri.inspection_note
                     ) ORDER BY ri.return_item_id
                   )
                   FROM order_return_items ri
                   JOIN products rp ON rp.product_id = ri.product_id
                   WHERE ri.return_id = oret.return_id),
                  '[]'::json
                ) AS items
         FROM order_returns oret
         WHERE oret.sale_id = $1
         ORDER BY oret.created_at DESC, oret.return_id DESC`,
        [saleId]
      )
    : { rows: [] };

  const { rows: statusHistoryRows } = flags.hasOrderStatusHistoryTable
    ? await query(
        `SELECT osh.*, u.full_name AS changed_by_name
         FROM order_status_history osh
         LEFT JOIN users u ON u.user_id = osh.changed_by
         WHERE osh.sale_id = $1
         ORDER BY osh.created_at ASC, osh.history_id ASC`,
        [saleId]
      )
    : { rows: [] };

  return {
    ...order,
    items,
    chapa_attempts: chapaAttempts,
    timeline,
    requests: requestRows,
    customer_updates: customerUpdates,
    returns: returnRows,
    status_history: statusHistoryRows,
  };
}

async function resolveOrCreateDeliveryForSale(client, idOrSaleId, bySale = false) {
  const { rows } = await client.query(
    bySale
      ? `SELECT d.*, s.sale_id AS parent_sale_id, s.delivery_type, s.payment_status, s.status AS sale_status,
                s.delivery_zone, s.delivery_address
         FROM sales s
         LEFT JOIN deliveries d ON d.sale_id = s.sale_id
         WHERE s.sale_id = $1
         FOR UPDATE OF s`
      : `SELECT d.*, s.sale_id AS parent_sale_id, s.delivery_type, s.payment_status, s.status AS sale_status,
                s.delivery_zone, s.delivery_address
         FROM deliveries d
         JOIN sales s ON s.sale_id = d.sale_id
         WHERE d.delivery_id = $1
         FOR UPDATE OF d, s`,
    [idOrSaleId]
  );

  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery order not found');
  const row = rows[0];

  if (!row.delivery_id) {
    const { rows: [created] } = await client.query(
      `INSERT INTO deliveries (sale_id, status) VALUES ($1, 'pending')
       ON CONFLICT (sale_id) DO UPDATE SET updated_at = NOW()
       RETURNING *`,
      [row.parent_sale_id]
    );
    return {
      ...created,
      delivery_type: row.delivery_type,
      payment_status: row.payment_status,
      sale_status: row.sale_status,
      delivery_zone: row.delivery_zone,
      delivery_address: row.delivery_address,
    };
  }

  return row;
}

async function assignDriver(deliveryId, driverTarget, actorUser, { bySale = false } = {}) {
  if (actorUser?.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only Admin users can assign or change company drivers');
  }

  const targetObj =
    typeof driverTarget === 'object' && driverTarget !== null
      ? driverTarget
      : { driverId: driverTarget };
  const requestedDriverId = targetObj.driverId ? Number(targetObj.driverId) : null;
  const requestedCompanyDriverId = targetObj.companyDriverId ? Number(targetObj.companyDriverId) : null;

  if (!requestedDriverId && !requestedCompanyDriverId) {
    throw new AppError(400, 'BAD_INPUT', 'Select an official company driver (Seid or Biniyam)');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: rawSaleRows } = await client.query(
      bySale
        ? `SELECT d.*, s.sale_id AS parent_sale_id, s.delivery_type, s.transport_option, s.payment_status, s.status AS sale_status
           FROM sales s
           LEFT JOIN deliveries d ON d.sale_id = s.sale_id
           WHERE s.sale_id = $1
           FOR UPDATE OF s`
        : `SELECT d.*, s.sale_id AS parent_sale_id, s.delivery_type, s.transport_option, s.payment_status, s.status AS sale_status
           FROM deliveries d
           JOIN sales s ON s.sale_id = d.sale_id
           WHERE d.delivery_id = $1
           FOR UPDATE OF d, s`,
      [deliveryId]
    );
    if (rawSaleRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery order not found');
    let delivery = rawSaleRows[0];

    if (delivery.sale_status === 'voided' || delivery.status === 'cancelled') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cannot assign a driver to a cancelled order');
    }
    if (delivery.delivery_type !== 'owner_delivery' || delivery.transport_option === 'own_transport') {
      throw new AppError(422, 'BUSINESS_RULE', 'Own Transport / Warehouse Pickup orders do not require a company driver');
    }

    // Read-only driver authorization and existence check before payment/stock-left state locks
    let officialProfile = null;
    let resolvedDriverUserId = null;
    let driverMatchByUsername = null;
    let needsDriverUserProvisioning = false;

    if (requestedCompanyDriverId) {
      const { rows: profRows } = await client.query(
        `SELECT cd.*, u.user_id AS linked_uid, u.role AS linked_role, u.is_active AS linked_active
         FROM company_drivers cd
         LEFT JOIN users u ON u.user_id = cd.user_id
         WHERE cd.company_driver_id = $1
         FOR UPDATE OF cd`,
        [requestedCompanyDriverId]
      );
      if (profRows.length === 0 || !profRows[0].is_active) {
        throw new AppError(422, 'DRIVER_NOT_AUTHORIZED', 'Only active official company drivers can be assigned');
      }
      officialProfile = profRows[0];
      if (requestedDriverId && officialProfile.linked_uid && Number(officialProfile.linked_uid) !== requestedDriverId) {
        throw new AppError(400, 'BAD_INPUT', 'Selected driver profile does not match the provided driver ID');
      }
      if (officialProfile.linked_uid && officialProfile.linked_role === 'driver' && officialProfile.linked_active) {
        resolvedDriverUserId = officialProfile.linked_uid;
      } else {
        const { rows: byUsername } = await client.query(
          `SELECT user_id, role FROM users WHERE username = $1 FOR UPDATE`,
          [officialProfile.suggested_username]
        );
        if (byUsername.length > 0 && byUsername[0].role !== 'driver') {
          throw new AppError(409, 'INVALID_DRIVER', 'Official driver username conflicts with a non-driver user');
        }
        driverMatchByUsername = byUsername[0] || null;
        needsDriverUserProvisioning = true;
      }
    } else {
      const { rows: userRows } = await client.query(
        `SELECT u.user_id, u.full_name, u.phone, u.role, u.is_active,
                cd.company_driver_id, cd.full_name AS company_name, cd.phone AS company_phone,
                cd.vehicle_label, cd.is_active AS company_active, cd.suggested_username
         FROM users u
         LEFT JOIN company_drivers cd ON cd.user_id = u.user_id
         WHERE u.user_id = $1`,
        [requestedDriverId]
      );
      if (userRows.length === 0 || !userRows[0].is_active) {
        throw new AppError(422, 'BAD_INPUT', 'Selected driver account is missing or inactive');
      }
      if (userRows[0].role !== 'driver') {
        throw new AppError(422, 'INVALID_DRIVER', 'Assigned user must have the driver role');
      }
      if (!userRows[0].company_driver_id || !userRows[0].company_active) {
        throw new AppError(422, 'DRIVER_NOT_AUTHORIZED', 'Only active official company drivers can be assigned');
      }
      officialProfile = {
        company_driver_id: userRows[0].company_driver_id,
        full_name: userRows[0].company_name || userRows[0].full_name,
        phone: userRows[0].company_phone || userRows[0].phone,
        vehicle_label: userRows[0].vehicle_label,
      };
      resolvedDriverUserId = userRows[0].user_id;
    }

    if (delivery.payment_status !== 'paid' || delivery.sale_status === 'voided') {
      throw new AppError(409, 'UNPAID_ORDER_DISPATCH_BLOCKED', 'Cannot assign a driver before payment is verified');
    }
    const { rows: allocRows } = await client.query(
      `SELECT 1 FROM sale_allocations sa JOIN sale_items si ON si.item_id = sa.sale_item_id WHERE si.sale_id = $1 LIMIT 1`,
      [delivery.parent_sale_id]
    );
    const hasStockLeft =
      delivery.sale_status === 'completed' ||
      allocRows.length > 0 ||
      ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(delivery.status);
    if (hasStockLeft) {
      throw new AppError(
        409,
        'DRIVER_ASSIGNMENT_LOCKED',
        'Cannot assign or update driver after order items have left stock (dispatched/delivered).'
      );
    }

    if (!delivery.delivery_id) {
      const { rows: [createdDeliv] } = await client.query(
        `INSERT INTO deliveries (sale_id, status) VALUES ($1, 'pending')
         ON CONFLICT (sale_id) DO UPDATE SET updated_at = NOW()
         RETURNING *`,
        [delivery.parent_sale_id]
      );
      delivery = {
        ...createdDeliv,
        parent_sale_id: delivery.parent_sale_id,
        delivery_type: delivery.delivery_type,
        transport_option: delivery.transport_option,
        payment_status: delivery.payment_status,
        sale_status: delivery.sale_status,
      };
    }

    const { rows: [prevDriverRow] } = delivery.driver_id
      ? await client.query(`SELECT user_id, full_name FROM users WHERE user_id = $1`, [delivery.driver_id])
      : { rows: [null] };

    // Ensure the official driver has an unprovisioned, login-locked FK user record (no hardcoded passwords)
    if (needsDriverUserProvisioning) {
      if (driverMatchByUsername) {
        await client.query(
          `UPDATE users SET full_name = $2, phone = $3, is_active = true WHERE user_id = $1`,
          [driverMatchByUsername.user_id, officialProfile.full_name, officialProfile.phone]
        );
        resolvedDriverUserId = driverMatchByUsername.user_id;
      } else {
        const lockedHash = `!LOCKED!${await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)}`;
        const unprovisionedEmail = `${officialProfile.suggested_username}@unprovisioned.wube.local`;
        const { rows: [createdDriverUser] } = await client.query(
          `INSERT INTO users (username, email, password, full_name, role, phone, is_active)
           VALUES ($1, $2, $3, $4, 'driver', $5, true)
           RETURNING user_id`,
          [officialProfile.suggested_username, unprovisionedEmail, lockedHash, officialProfile.full_name, officialProfile.phone]
        );
        resolvedDriverUserId = createdDriverUser.user_id;
      }
      await client.query(
        `UPDATE company_drivers SET user_id = $2, updated_at = NOW() WHERE company_driver_id = $1`,
        [officialProfile.company_driver_id, resolvedDriverUserId]
      );
    }

    const assignedDriverName = officialProfile.full_name;
    const assignedDriverPhone = officialProfile.phone || null;
    const assignedVehicle = officialProfile.vehicle_label || null;

    if (delivery.driver_id && Number(delivery.driver_id) === Number(resolvedDriverUserId)) {
      throw new AppError(
        409,
        'DUPLICATE_ASSIGNMENT',
        `${assignedDriverName}${assignedVehicle ? ` (${assignedVehicle})` : ''} is already assigned to this order.`
      );
    }

    const nextStatus = ['pending', 'confirmed', 'processing', 'ready_for_dispatch', 'failed_delivery'].includes(delivery.status)
      ? 'assigned'
      : delivery.status;
    const assignedAtIso = new Date().toISOString();

    const assignHistoryEntry = {
      previous_driver_id: delivery.driver_id || null,
      previous_driver_name: prevDriverRow?.full_name || null,
      new_driver_id: resolvedDriverUserId,
      new_driver_name: assignedDriverName,
      company_driver_id: officialProfile.company_driver_id,
      driver_id: resolvedDriverUserId,
      driver_name: assignedDriverName,
      driver_phone: assignedDriverPhone,
      vehicle_label: assignedVehicle,
      assigned_by: actorUser?.user_id || null,
      assigned_by_name: actorUser?.full_name || 'Admin',
      assigned_at: assignedAtIso,
      previous_status: delivery.status,
      new_status: nextStatus,
    };

    const { rows: [updated] } = await client.query(
      `UPDATE deliveries
       SET driver_id = $2,
           previous_status = status,
           status = $3,
           status_changed_by = $4,
           status_changed_at = NOW(),
           driver_assigned_at = NOW(),
           driver_assigned_by = $4,
           assignment_history = COALESCE(assignment_history, '[]'::jsonb) || $5::jsonb,
           updated_at = NOW()
       WHERE delivery_id = $1
       RETURNING *`,
      [delivery.delivery_id, resolvedDriverUserId, nextStatus, actorUser?.user_id || null, JSON.stringify([assignHistoryEntry])]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'DELIVERY_DRIVER_ASSIGNED', 'deliveries', $2, $3)`,
      [
        actorUser?.user_id || null,
        delivery.delivery_id,
        JSON.stringify({
          sale_id: delivery.sale_id,
          ...assignHistoryEntry,
        }),
      ]
    );

    await recordCustomerUpdate(client, {
      saleId: delivery.sale_id,
      eventType: 'driver_assigned',
      statusLabel: 'Driver assigned',
      orderStatusSnapshot: nextStatus,
      customerMessage: `Assigned driver: ${assignedDriverName}${assignedVehicle ? ` (${assignedVehicle})` : ''}.`,
      actorUser,
    });

    await client.query('COMMIT');
    return {
      ...updated,
      company_driver_id: officialProfile.company_driver_id,
      driver_name: assignedDriverName,
      driver_phone: assignedDriverPhone,
      driver_vehicle: assignedVehicle,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function transitionDeliveryStatus(
  deliveryId,
  newStatus,
  actorUser,
  note = null,
  { bySale = false, customerMessage = null } = {}
) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const delivery = await resolveOrCreateDeliveryForSale(client, deliveryId, bySale);
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    const constraintSupport = await getConstraintSupport((sql, p) => client.query(sql, p));

    if (delivery.sale_status === 'voided' || ['cancelled', 'rejected'].includes(delivery.status)) {
      throw new AppError(409, 'ORDER_CLOSED', 'Cancelled or rejected orders cannot change fulfillment status');
    }

    const role = actorUser?.role;
    const currentStatus = delivery.status;
    const cleanCustomerMessage = customerMessage ? String(customerMessage).trim() : null;
    if (cleanCustomerMessage && !['admin', 'manager'].includes(role)) {
      throw new AppError(403, 'FORBIDDEN', 'Only admin or manager users can send custom customer status messages');
    }

    if (role === 'driver') {
      if (delivery.delivery_type !== 'owner_delivery' || Number(delivery.driver_id) !== Number(actorUser.user_id)) {
        throw new AppError(403, 'FORBIDDEN', 'Drivers may only update their own assigned deliveries');
      }
      if (!['processing', 'ready_for_dispatch', 'dispatched', 'out_for_delivery', 'in_transit', 'delivered', 'failed_delivery'].includes(newStatus)) {
        throw new AppError(403, 'FORBIDDEN', `Drivers are not permitted to set status "${newStatus}"`);
      }
    } else if (role === 'staff') {
      const staffAllowed =
        delivery.delivery_type === 'pickup'
          ? ['confirmed', 'processing', 'ready_for_dispatch', 'delivered']
          : ['confirmed', 'processing', 'ready_for_dispatch'];
      if (!staffAllowed.includes(newStatus)) {
        throw new AppError(403, 'FORBIDDEN', `Staff cannot transition delivery orders to "${newStatus}"`);
      }
    } else if (!['admin', 'manager'].includes(role)) {
      throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions');
    }

    if (newStatus === 'cancelled' || newStatus === 'rejected') {
      throw new AppError(
        422,
        'BUSINESS_RULE',
        'Use the dedicated cancellation or rejection workflow so stock reservations and payment records stay synchronized'
      );
    }

    if (currentStatus === newStatus && !cleanCustomerMessage) {
      await client.query('COMMIT');
      return delivery;
    }

    if (currentStatus !== newStatus) {
      const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];
      if (!allowedNext.includes(newStatus)) {
        throw new AppError(
          422,
          'INVALID_TRANSITION',
          `Cannot move status from "${currentStatus}" to "${newStatus}"`
        );
      }
    }

    const isDispatchOrDeliverTarget = ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(newStatus);
    if (isDispatchOrDeliverTarget && delivery.payment_status !== 'paid') {
      throw new AppError(409, 'UNPAID_ORDER_DISPATCH_BLOCKED', 'Payment must be verified before dispatching or delivering an order');
    }

    if (
      delivery.delivery_type === 'owner_delivery' &&
      newStatus === 'delivered' &&
      ['pending', 'confirmed', 'processing', 'ready_for_dispatch', 'assigned'].includes(currentStatus)
    ) {
      throw new AppError(
        422,
        'INVALID_TRANSITION',
        'Delivery orders must be marked as Dispatched before being marked Delivered'
      );
    }

    if (['dispatched', 'out_for_delivery', 'in_transit'].includes(newStatus) && delivery.delivery_type === 'owner_delivery') {
      const hasZone = Boolean(delivery.delivery_zone && String(delivery.delivery_zone).trim());
      const hasAddr = Boolean(delivery.delivery_address && String(delivery.delivery_address).trim());
      if (!hasZone || !hasAddr) {
        throw new AppError(
          422,
          'DELIVERY_DETAILS_REQUIRED',
          'Delivery Qebele and street address/landmark must be confirmed before dispatching this delivery order.'
        );
      }
    }

    // Retain & protect active reservations on confirmation so TTL sweep never releases confirmed holds
    if (newStatus === 'confirmed') {
      await stockAvailability.protectOrderReservations(client, delivery.sale_id);
    }

    // Ensure physical FEFO stock deduction executes at most once across payment + dispatch
    if (isDispatchOrDeliverTarget) {
      await stockAvailability.ensureStockAllocatedOnce(client, delivery.sale_id, actorUser);
    }

    const persistedStatus =
      newStatus === 'dispatched' && !constraintSupport.supportsDispatchedStatus
        ? 'out_for_delivery'
        : newStatus;

    const cleanNote = note ? String(note).trim() : null;
    const setDispatchedAt =
      flags.hasDeliveryDispatchedAt && ['dispatched', 'out_for_delivery', 'in_transit'].includes(newStatus)
        ? `, dispatched_at = COALESCE(dispatched_at, NOW()), dispatched_by = COALESCE(dispatched_by, $3)`
        : '';
    const { rows: [updated] } = await client.query(
      `UPDATE deliveries
       SET previous_status = CASE WHEN $2 <> status THEN status ELSE previous_status END,
           status = $2,
           status_changed_by = $3,
           status_changed_at = NOW(),
           updated_at = NOW(),
           delivered_at = CASE WHEN $2 = 'delivered' THEN COALESCE(delivered_at, NOW()) ELSE delivered_at END${setDispatchedAt},
           notes = COALESCE($4, notes)
       WHERE delivery_id = $1
       RETURNING *`,
      [delivery.delivery_id, persistedStatus, actorUser?.user_id || null, cleanNote]
    );

    const statusMeta = CUSTOMER_STATUS_LABELS[newStatus] || CUSTOMER_STATUS_LABELS[persistedStatus] || {
      label: String(newStatus).replace(/_/g, ' '),
      message: null,
    };
    const effectiveCustomerMessage = cleanCustomerMessage || (currentStatus !== newStatus ? statusMeta.message : null);

    if (flags.hasOrderStatusHistoryTable && currentStatus !== persistedStatus) {
      await client.query(
        `INSERT INTO order_status_history (sale_id, delivery_id, previous_status, new_status, changed_by, actor_role, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [delivery.sale_id, delivery.delivery_id, currentStatus, persistedStatus, actorUser?.user_id || null, role || null, effectiveCustomerMessage || null]
      );
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'DELIVERY_STATUS_CHANGE', 'deliveries', $2, $3)`,
      [
        actorUser?.user_id || null,
        delivery.delivery_id,
        JSON.stringify({
          sale_id: delivery.sale_id,
          delivery_type: delivery.delivery_type,
          previous_status: currentStatus,
          new_status: persistedStatus,
          requested_status: newStatus,
          actor_role: role,
          customer_message: effectiveCustomerMessage,
          note: cleanNote,
        }),
      ]
    );

    if (effectiveCustomerMessage || currentStatus !== newStatus) {
      await recordCustomerUpdate(client, {
        saleId: delivery.sale_id,
        eventType: currentStatus === newStatus ? 'admin_message' : 'status_update',
        statusLabel: currentStatus === newStatus ? 'Message from Wube' : statusMeta.label,
        orderStatusSnapshot: newStatus,
        customerMessage: effectiveCustomerMessage,
        internalNote: cleanNote,
        actorUser,
      });
    }

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function markDelivered(deliveryId, actorUser) {
  const actor = typeof actorUser === 'object' ? actorUser : { user_id: actorUser, role: 'admin' };
  const client = await getClient();
  let delivery;
  try {
    const { rows } = await client.query(
      `SELECT d.delivery_id, d.status, d.driver_id, s.delivery_type
       FROM deliveries d JOIN sales s ON s.sale_id = d.sale_id
       WHERE d.delivery_id = $1`,
      [deliveryId]
    );
    if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Delivery not found');
    delivery = rows[0];
  } finally {
    client.release();
  }

  return transitionDeliveryStatus(delivery.delivery_id, 'delivered', actor, null);
}

// ── Reviews ──────────────────────────────────────────────────────────────────

async function createReview({ sale_id, product_id, retailer_id = null, user_id = null, customer = null, rating, comment }) {
  const customerRef = normalizeCustomerRef(customer || { retailer_id, user_id });
  const flags = await getOrderSchemaFlags(query);
  const custCol = flags.hasSalesCustomerUserId ? 'customer_user_id' : 'NULL::integer AS customer_user_id';
  const { rows: saleRows } = await query(
    `SELECT sale_id, retailer_id, ${custCol} FROM sales WHERE sale_id = $1`,
    [sale_id]
  );
  if (saleRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Order not found');
  }
  if (!isOrderOwnedByCustomer(saleRows[0], customerRef)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only review your own delivered orders');
  }

  if (flags.hasReviewUserId) {
    const { rows } = await query(
      `INSERT INTO reviews (sale_id, product_id, retailer_id, user_id, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [sale_id, product_id, customerRef.retailerId, customerRef.userId, rating, comment || null]
    );
    return rows[0];
  }
  const { rows } = await query(
    `INSERT INTO reviews (sale_id, product_id, retailer_id, rating, comment)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [sale_id, product_id, customerRef.retailerId, rating, comment || null]
  );
  return rows[0];
}

async function getProductReviews(productId) {
  const flags = await getOrderSchemaFlags(query);
  const joinUser = flags.hasReviewUserId ? 'LEFT JOIN users u ON u.user_id = rv.user_id' : '';
  const nameExpr = flags.hasReviewUserId
    ? "COALESCE(r.business_name, u.full_name, 'Verified Buyer')"
    : "COALESCE(r.business_name, 'Verified Buyer')";
  const { rows } = await query(
    `SELECT rv.review_id, rv.sale_id, rv.rating, rv.comment, rv.created_at,
            ${nameExpr} AS reviewer_name
     FROM reviews rv
     LEFT JOIN retailers r ON r.retailer_id = rv.retailer_id
     ${joinUser}
     WHERE rv.product_id = $1
     ORDER BY rv.created_at DESC`,
    [productId]
  );
  return rows;
}

async function releaseExpired() {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const res = await stockAvailability.expireStaleReservations(client, null);
    await client.query('COMMIT');
    return res.expiredReservationsCount;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ── Two-Stage Order Correction, Cancellation & Refund Handling ────────────────

async function requestOrderCorrection(saleId, message, actorUser) {
  const cleanMsg = String(message || '').trim();
  if (cleanMsg.length < 3) {
    throw new AppError(400, 'BAD_INPUT', 'Correction message must be at least 3 characters');
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.status AS delivery_status
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Online order not found');
    if (sale.status === 'voided') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cannot request correction on a cancelled order');
    }
    if (['delivered', 'cancelled'].includes(sale.delivery_status)) {
      throw new AppError(409, 'ORDER_CLOSED', `Cannot request correction when order is ${sale.delivery_status}`);
    }

    const historyEntry = {
      stage: 'correction_requested',
      by_user_id: actorUser?.user_id || null,
      by_name: actorUser?.full_name || 'Admin',
      by_role: actorUser?.role || 'admin',
      message: cleanMsg,
      at: new Date().toISOString(),
    };

    await client.query(
      `UPDATE sales
       SET order_review_status = 'correction_requested',
           correction_message = $2,
           correction_requested_by = $3,
           correction_requested_at = NOW(),
           correction_history = COALESCE(correction_history, '[]'::jsonb) || $4::jsonb
       WHERE sale_id = $1`,
      [saleId, cleanMsg, actorUser?.user_id || null, JSON.stringify([historyEntry])]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_CORRECTION_REQUESTED', 'sales', $2, $3)`,
      [actorUser?.user_id || null, saleId, JSON.stringify(historyEntry)]
    );

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'correction_requested',
      statusLabel: 'Correction requested',
      orderStatusSnapshot: sale.delivery_status || 'pending',
      customerMessage: cleanMsg,
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getDeliveryOrderDetail(saleId, actorUser);
}

async function validateAndPrepareOrderChanges(client, sale, payload) {
  const updatedFields = {};
  const nextName = payload.customer_name !== undefined ? String(payload.customer_name).trim() : sale.customer_name;
  if (!nextName) throw new AppError(400, 'BAD_INPUT', 'Customer name is required');
  if (nextName !== sale.customer_name) updatedFields.customer_name = nextName;

  let nextPhone = sale.customer_phone;
  if (payload.customer_phone !== undefined) {
    const normalized = normalizeEthiopianPhone(payload.customer_phone);
    if (!ETHIOPIAN_MOBILE_REGEX.test(normalized)) {
      throw new AppError(400, 'INVALID_PHONE', 'Valid Ethiopian mobile number is required (09xxxxxxxx or 07xxxxxxxx)');
    }
    nextPhone = normalized;
    if (nextPhone !== sale.customer_phone) updatedFields.customer_phone = nextPhone;
  }

  const hasAddressEdit = [
    payload.delivery_zone,
    payload.delivery_address,
    payload.delivery_subcity,
    payload.delivery_kebele,
    payload.delivery_house_no,
    payload.delivery_landmark,
    payload.delivery_lat,
    payload.delivery_lng,
  ].some((v) => v !== undefined && v !== null && String(v).trim() !== '');

  if (sale.delivery_type === 'pickup' && hasAddressEdit) {
    throw new AppError(422, 'BUSINESS_RULE', 'Warehouse Pickup orders do not have a delivery address to change');
  }

  const nextZone = payload.delivery_zone !== undefined ? (payload.delivery_zone ? String(payload.delivery_zone).trim() : null) : sale.delivery_zone;
  const nextSubcity = payload.delivery_subcity !== undefined ? (payload.delivery_subcity ? String(payload.delivery_subcity).trim() : null) : sale.delivery_subcity;
  const nextKebele = payload.delivery_kebele !== undefined ? (payload.delivery_kebele ? String(payload.delivery_kebele).trim() : null) : sale.delivery_kebele;
  const nextHouseNo = payload.delivery_house_no !== undefined ? (payload.delivery_house_no ? String(payload.delivery_house_no).trim() : null) : sale.delivery_house_no;
  const nextLandmark = payload.delivery_landmark !== undefined ? (payload.delivery_landmark ? String(payload.delivery_landmark).trim() : null) : sale.delivery_landmark;
  const nextLat = payload.delivery_lat !== undefined ? payload.delivery_lat : sale.delivery_lat;
  const nextLng = payload.delivery_lng !== undefined ? payload.delivery_lng : sale.delivery_lng;
  const nextNotes = payload.notes !== undefined ? (payload.notes ? String(payload.notes).trim() : null) : sale.notes;
  const nextAddress = payload.delivery_address !== undefined
    ? (payload.delivery_address ? String(payload.delivery_address).trim() : null)
    : ([nextZone, nextSubcity, nextKebele ? `Kebele ${nextKebele}` : null, nextHouseNo ? `House ${nextHouseNo}` : null, nextLandmark].filter(Boolean).join(', ') || sale.delivery_address);

  if (nextZone !== sale.delivery_zone) updatedFields.delivery_zone = nextZone;
  if (nextSubcity !== sale.delivery_subcity) updatedFields.delivery_subcity = nextSubcity;
  if (nextKebele !== sale.delivery_kebele) updatedFields.delivery_kebele = nextKebele;
  if (nextHouseNo !== sale.delivery_house_no) updatedFields.delivery_house_no = nextHouseNo;
  if (nextLandmark !== sale.delivery_landmark) updatedFields.delivery_landmark = nextLandmark;
  if (nextAddress !== sale.delivery_address) updatedFields.delivery_address = nextAddress;
  if (nextNotes !== sale.notes) updatedFields.notes = nextNotes;

  let nextDeliveryFee = money(sale.delivery_fee || 0);
  let nextTotal = money(sale.total || 0);
  let nextRateApplied = sale.delivery_rate_applied;

  if (sale.delivery_type === 'owner_delivery' && nextZone && nextZone !== sale.delivery_zone) {
    const { rows: saleItems } = await client.query(
      `SELECT si.quantity, p.category_id
       FROM sale_items si
       JOIN products p ON p.product_id = si.product_id
       WHERE si.sale_id = $1`,
      [sale.sale_id]
    );
    const { rows: rateRows } = await client.query(
      `SELECT * FROM delivery_rates WHERE LOWER(TRIM(zone)) = LOWER(TRIM($1)) AND is_active = true`,
      [nextZone]
    );
    if (rateRows.length === 0) {
      throw new AppError(422, 'DELIVERY_RATE_MISSING', `No active delivery rate configured for "${nextZone}"`);
    }
    const qtyByCategory = new Map();
    for (const si of saleItems) {
      qtyByCategory.set(si.category_id, (qtyByCategory.get(si.category_id) || 0) + Number(si.quantity));
    }
    let calcFee = money(0);
    let calcUnits = 0;
    const appliedUnitRates = new Set();
    for (const [catId, qty] of qtyByCategory.entries()) {
      const rate = rateRows.find((r) => Number(r.category_id) === Number(catId));
      if (!rate) {
        throw new AppError(422, 'DELIVERY_RATE_MISSING', `No active delivery rate for category #${catId} in "${nextZone}"`);
      }
      const unitRate = rate.fee_per_unit ?? rate.fee_per_crate ?? 0;
      calcFee = calcFee.plus(money(rate.fee_per_order || 0)).plus(multiply(unitRate, qty));
      calcUnits += qty;
      appliedUnitRates.add(formatMoney(money(unitRate)));
    }
    if (!calcFee.equals(nextDeliveryFee) && sale.payment_status === 'paid') {
      throw new AppError(
        409,
        'DELIVERY_ZONE_FEE_CHANGE_BLOCKED',
        `Cannot change to "${nextZone}" after payment because delivery fee would change from ETB ${formatMoney(nextDeliveryFee)} to ETB ${formatMoney(calcFee)}.`
      );
    }
    if (sale.payment_status !== 'paid') {
      nextDeliveryFee = calcFee;
      nextTotal = money(sale.subtotal || 0).plus(nextDeliveryFee);
      nextRateApplied =
        appliedUnitRates.size === 1
          ? [...appliedUnitRates][0]
          : calcUnits > 0
          ? formatMoney(calcFee.div(calcUnits))
          : '0.00';
    }
  }

  return {
    updatedFields,
    nextName,
    nextPhone,
    nextZone,
    nextAddress,
    nextSubcity,
    nextKebele,
    nextHouseNo,
    nextLandmark,
    nextLat,
    nextLng,
    nextNotes,
    nextDeliveryFee,
    nextTotal,
    nextRateApplied,
  };
}

async function cancelOnlineOrderInTx(client, sale, cleanReason, actorUser, historyExtra = {}) {
  const saleId = sale.sale_id;
  const { rows: [chapaSuccess] } = await client.query(
    `SELECT chapa_id, tx_ref, chapa_reference, amount
     FROM chapa_transactions
     WHERE sale_id = $1 AND status = 'success'
     ORDER BY chapa_id DESC LIMIT 1`,
    [saleId]
  );
  const wasPaid = sale.payment_status === 'paid' || sale.status === 'completed' || Boolean(chapaSuccess);
  const prevSaleStatus = sale.status;

  const historyEntry = {
    stage: 'final_cancelled',
    by_user_id: actorUser?.user_id || null,
    by_name: actorUser?.full_name || 'Admin',
    by_role: actorUser?.role || 'admin',
    reason: cleanReason,
    previous_status: prevSaleStatus,
    was_paid: wasPaid,
    chapa_reference: chapaSuccess?.chapa_reference || null,
    tx_ref: chapaSuccess?.tx_ref || null,
    ...historyExtra,
    at: new Date().toISOString(),
  };

  if (wasPaid) {
    await client.query('SELECT void_sale($1, $2, $3)', [saleId, cleanReason, actorUser?.user_id || null]);
    await client.query(
      `UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
    await client.query(
      `UPDATE sales
       SET previous_status = $2,
           order_review_status = 'cancelled',
           refund_status = 'not_started',
           correction_history = COALESCE(correction_history, '[]'::jsonb) || $3::jsonb
       WHERE sale_id = $1`,
      [saleId, prevSaleStatus, JSON.stringify([historyEntry])]
    );
  } else {
    await client.query(
      `UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
    await client.query(
      `UPDATE chapa_transactions SET status = 'cancelled', last_error = $2 WHERE sale_id = $1 AND status = 'pending'`,
      [saleId, cleanReason]
    );
    await client.query(
      `UPDATE sales
       SET previous_status = status,
           status = 'voided',
           void_reason = $2,
           voided_by = $3,
           voided_at = NOW(),
           order_review_status = 'cancelled',
           refund_status = 'not_applicable',
           correction_history = COALESCE(correction_history, '[]'::jsonb) || $4::jsonb
       WHERE sale_id = $1`,
      [saleId, cleanReason, actorUser?.user_id || null, JSON.stringify([historyEntry])]
    );
  }

  if (sale.delivery_id && sale.delivery_status !== 'cancelled') {
    await client.query(
      `UPDATE deliveries
       SET previous_status = status, status = 'cancelled',
           status_changed_by = $2, status_changed_at = NOW(), updated_at = NOW(),
           notes = COALESCE($3, notes)
       WHERE delivery_id = $1`,
      [sale.delivery_id, actorUser?.user_id || null, cleanReason]
    );
  }

  return historyEntry;
}

async function submitCustomerOrderCorrection(customerOrRetailerId, saleId, payload, actorUser) {
  const customer = normalizeCustomerRef(customerOrRetailerId, actorUser);
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    const ownerWhere = buildOrderOwnerWhere('s', customer, 2, flags);
    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.status AS delivery_status
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND ${ownerWhere.sql} AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId, ...ownerWhere.params]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Order not found');
    if (sale.status === 'voided') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cancelled orders cannot be edited');
    }
    if (sale.delivery_status === 'delivered') {
      throw new AppError(409, 'ORDER_DELIVERED', 'Delivered orders cannot be modified');
    }
    if (sale.order_review_status !== 'correction_requested') {
      throw new AppError(409, 'CORRECTION_NOT_REQUESTED', 'Order is not awaiting customer correction');
    }

    const prep = await validateAndPrepareOrderChanges(client, sale, payload);
    const customerNote = payload.customer_correction_note ? String(payload.customer_correction_note).trim() : null;
    const historyEntry = {
      stage: 'correction_resubmitted',
      by_user_id: actorUser?.user_id || null,
      by_name: actorUser?.full_name || prep.nextName,
      by_role: actorUser?.role || 'customer',
      note: customerNote,
      updated_fields: prep.updatedFields,
      at: new Date().toISOString(),
    };

    await client.query(
      `UPDATE sales
       SET customer_name = $2,
           customer_phone = $3,
           delivery_zone = $4,
           delivery_address = $5,
           delivery_subcity = $6,
           delivery_kebele = $7,
           delivery_house_no = $8,
           delivery_landmark = $9,
           delivery_lat = $10,
           delivery_lng = $11,
           notes = $12,
           delivery_fee = $13,
           total = $14,
           delivery_rate_applied = $15,
           order_review_status = 'correction_resubmitted',
           customer_correction_note = $16,
           correction_resubmitted_at = NOW(),
           correction_history = COALESCE(correction_history, '[]'::jsonb) || $17::jsonb
       WHERE sale_id = $1`,
      [
        saleId,
        prep.nextName,
        prep.nextPhone,
        prep.nextZone,
        prep.nextAddress,
        prep.nextSubcity,
        prep.nextKebele,
        prep.nextHouseNo,
        prep.nextLandmark,
        prep.nextLat,
        prep.nextLng,
        prep.nextNotes,
        formatMoney(prep.nextDeliveryFee),
        formatMoney(prep.nextTotal),
        prep.nextRateApplied,
        customerNote,
        JSON.stringify([historyEntry]),
      ]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_CORRECTION_RESUBMITTED', 'sales', $2, $3)`,
      [actorUser?.user_id || null, saleId, JSON.stringify(historyEntry)]
    );

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'correction_resubmitted',
      statusLabel: 'Correction submitted',
      orderStatusSnapshot: sale.delivery_status || 'pending',
      customerMessage: customerNote || 'You submitted updated order details for review.',
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getRetailerOrderById(customerOrRetailerId, saleId);
}

async function approveOrderCorrection(saleId, note, actorUser) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows: [sale] } = await client.query(
      `SELECT s.sale_id, s.status, s.order_review_status, d.status AS delivery_status
       FROM sales s LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND s.is_online = true FOR UPDATE OF s`,
      [saleId]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Online order not found');
    if (sale.status === 'voided') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cannot approve correction on a cancelled order');
    }
    if (!['correction_requested', 'correction_resubmitted'].includes(sale.order_review_status)) {
      throw new AppError(409, 'INVALID_REVIEW_STATE', 'Order does not have a pending correction to approve');
    }

    const cleanNote = note ? String(note).trim() : null;
    const historyEntry = {
      stage: 'approved',
      by_user_id: actorUser?.user_id || null,
      by_name: actorUser?.full_name || 'Admin',
      by_role: actorUser?.role || 'admin',
      note: cleanNote,
      at: new Date().toISOString(),
    };

    await client.query(
      `UPDATE sales
       SET order_review_status = 'approved',
           correction_history = COALESCE(correction_history, '[]'::jsonb) || $2::jsonb
       WHERE sale_id = $1`,
      [saleId, JSON.stringify([historyEntry])]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_CORRECTION_APPROVED', 'sales', $2, $3)`,
      [actorUser?.user_id || null, saleId, JSON.stringify(historyEntry)]
    );

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'correction_approved',
      statusLabel: 'Approved',
      orderStatusSnapshot: sale.delivery_status || 'pending',
      customerMessage: cleanNote || 'Your order details have been reviewed and approved.',
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getDeliveryOrderDetail(saleId, actorUser);
}

async function finalCancelOrder(saleId, reason, actorUser) {
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    throw new AppError(400, 'BAD_INPUT', 'A final cancellation reason of at least 5 characters is required');
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.delivery_id, d.status AS delivery_status
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Online order not found');
    if (sale.status === 'voided') {
      throw new AppError(409, 'ALREADY_CANCELLED', 'Order is already cancelled');
    }
    if (sale.delivery_status === 'delivered') {
      throw new AppError(409, 'ORDER_DELIVERED', 'Cannot cancel an order that has already been delivered');
    }

    const historyEntry = await cancelOnlineOrderInTx(client, sale, cleanReason, actorUser);

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_FINAL_CANCELLED', 'sales', $2, $3)`,
      [actorUser?.user_id || null, saleId, JSON.stringify(historyEntry)]
    );

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'cancelled',
      statusLabel: 'Cancelled',
      orderStatusSnapshot: 'cancelled',
      customerMessage: `Order cancelled: ${cleanReason}`,
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getDeliveryOrderDetail(saleId, actorUser);
}

// ── Customer-Initiated Order Correction & Cancellation Requests ─────────────

async function createCustomerOrderRequest(customerOrRetailerId, saleId, payload, actorUser) {
  const customer = normalizeCustomerRef(customerOrRetailerId, actorUser);
  const requestType = payload.request_type;
  const cleanReason = String(payload.reason || '').trim();
  if (!['address_correction', 'order_correction', 'cancellation'].includes(requestType)) {
    throw new AppError(400, 'BAD_INPUT', 'Invalid request type');
  }
  if (cleanReason.length < 5) {
    throw new AppError(400, 'BAD_INPUT', 'Please provide a reason of at least 5 characters');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.delivery_id, d.status AS delivery_status, d.driver_id, d.customer_confirmed_at
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId]
    );
    if (!sale) {
      throw new AppError(404, 'NOT_FOUND', 'Order not found');
    }
    if (!isOrderOwnedByCustomer(sale, customer)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only request changes for your own orders');
    }
    if (sale.status === 'voided' || ['cancelled', 'rejected'].includes(sale.delivery_status)) {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cancelled or rejected orders cannot be modified or cancelled again');
    }
    if (sale.delivery_status === 'delivered' || sale.customer_confirmed_at) {
      throw new AppError(409, 'ORDER_DELIVERED', 'Delivered orders cannot be modified or cancelled. Submit a return request if an item has an issue.');
    }
    const currDelivStatus = sale.delivery_status || 'pending';
    if (requestType === 'cancellation' && (POST_DISPATCH_LOCKED_STATUSES.includes(currDelivStatus) || !PRE_DISPATCH_CUSTOMER_CANCEL_STATUSES.includes(currDelivStatus))) {
      throw new AppError(
        422,
        'CANCEL_AFTER_DISPATCH_BLOCKED',
        'This order has already been dispatched and is on its way, so it can no longer be cancelled. If there is an issue upon delivery, you may request a return afterward.'
      );
    }

    const { rows: existingPending } = await client.query(
      `SELECT request_id, request_type
       FROM order_requests
       WHERE sale_id = $1 AND status = 'pending' AND (request_type = $2 OR $2 = 'cancellation' OR request_type = 'cancellation')`,
      [saleId, requestType]
    );
    if (existingPending.some((r) => r.request_type === requestType)) {
      throw new AppError(
        409,
        'DUPLICATE_PENDING_REQUEST',
        `A pending ${requestType.replace(/_/g, ' ')} request already exists for this order.`
      );
    }

    const currentSnapshot = {
      customer_name: sale.customer_name,
      customer_phone: sale.customer_phone,
      delivery_type: sale.delivery_type,
      delivery_zone: sale.delivery_zone,
      delivery_subcity: sale.delivery_subcity,
      delivery_kebele: sale.delivery_kebele,
      delivery_house_no: sale.delivery_house_no,
      delivery_landmark: sale.delivery_landmark,
      delivery_address: sale.delivery_address,
      delivery_fee: Number(sale.delivery_fee || 0),
      notes: sale.notes,
      delivery_status: sale.delivery_status || 'pending',
    };

    let requestedChanges = {};
    if (requestType !== 'cancellation') {
      const prep = await validateAndPrepareOrderChanges(client, sale, payload);
      if (Object.keys(prep.updatedFields).length === 0) {
        throw new AppError(400, 'NO_CHANGES_SPECIFIED', 'Please update at least one contact, address, or order detail.');
      }
      requestedChanges = {
        ...prep.updatedFields,
        ...(payload.delivery_lat !== undefined && payload.delivery_lat !== sale.delivery_lat ? { delivery_lat: prep.nextLat } : {}),
        ...(payload.delivery_lng !== undefined && payload.delivery_lng !== sale.delivery_lng ? { delivery_lng: prep.nextLng } : {}),
        ...(sale.payment_status !== 'paid' && prep.nextZone !== sale.delivery_zone
          ? { computed_delivery_fee: formatMoney(prep.nextDeliveryFee), computed_total: formatMoney(prep.nextTotal) }
          : {}),
      };
    }

    const { rows: [createdReq] } = await client.query(
      `INSERT INTO order_requests (
         sale_id, retailer_id, requested_by, request_type, status, reason,
         requested_changes, current_snapshot, requires_admin_review
       ) VALUES ($1, $2, $3, $4, 'pending', $5, $6::jsonb, $7::jsonb, true)
       RETURNING *`,
      [
        saleId,
        sale.retailer_id || customer.retailerId || null,
        actorUser?.user_id || customer.userId || null,
        requestType,
        cleanReason,
        JSON.stringify(requestedChanges),
        JSON.stringify(currentSnapshot),
      ]
    );

    const statusLabel =
      requestType === 'cancellation'
        ? 'Cancellation requested'
        : requestType === 'address_correction'
        ? 'Address correction requested'
        : 'Order correction requested';

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'request_submitted',
      statusLabel,
      orderStatusSnapshot: sale.delivery_status || 'pending',
      customerMessage:
        requestType === 'cancellation'
          ? 'Your cancellation request is being reviewed.'
          : 'Your request is being reviewed.',
      actorUser,
      requestId: createdReq.request_id,
    });

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_REQUEST_SUBMITTED', 'order_requests', $2, $3)`,
      [
        actorUser?.user_id || null,
        createdReq.request_id,
        JSON.stringify({
          sale_id: saleId,
          request_type: requestType,
          reason: cleanReason,
          requested_changes: requestedChanges,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return getRetailerOrderById(customerOrRetailerId, saleId);
}

async function listOrderRequests({ status = 'all', request_type = 'all', search = '', page = 1, page_size = 25 } = {}) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(page_size, 10) || 25));
  const offset = (pageNum - 1) * limitNum;

  const params = [];
  let idx = 1;
  let where = 'WHERE 1=1';

  if (status && status !== 'all') {
    where += ` AND orq.status = $${idx++}`;
    params.push(status);
  }
  if (request_type && request_type !== 'all') {
    where += ` AND orq.request_type = $${idx++}`;
    params.push(request_type);
  }
  if (search && String(search).trim()) {
    const raw = String(search).trim();
    const numericId = /^\d+$/.test(raw.replace(/^#/, '')) ? parseInt(raw.replace(/^#/, ''), 10) : null;
    const pIdx = idx++;
    params.push(`%${raw}%`);
    where += ` AND (COALESCE(s.customer_name, '') ILIKE $${pIdx} OR r.business_name ILIKE $${pIdx} OR COALESCE(s.customer_phone, '') ILIKE $${pIdx} OR orq.reason ILIKE $${pIdx}`;
    if (numericId !== null) {
      const idIdx = idx++;
      params.push(numericId);
      where += ` OR orq.sale_id = $${idIdx} OR orq.request_id = $${idIdx}`;
    }
    where += ')';
  }

  const reqFlags = await getOrderSchemaFlags(query);
  const reqCustExpr = reqFlags.hasSalesCustomerUserId
    ? 'COALESCE(orq.requested_by, s.customer_user_id, s.sold_by)'
    : 'COALESCE(orq.requested_by, s.sold_by)';
  const fromSql = `
    FROM order_requests orq
    JOIN sales s ON s.sale_id = orq.sale_id
    LEFT JOIN retailers r ON r.retailer_id = orq.retailer_id
    LEFT JOIN users req_u ON req_u.user_id = ${reqCustExpr}
    LEFT JOIN deliveries d ON d.sale_id = s.sale_id
    LEFT JOIN users dr ON dr.user_id = d.driver_id
    LEFT JOIN company_drivers cd ON cd.user_id = d.driver_id
  `;

  const { rows: [cntRow] } = await query(`SELECT COUNT(*)::int AS total ${fromSql} ${where}`, params);
  const { rows: [summaryRow] } = await query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
       COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected
     FROM order_requests`
  );

  const { rows: items } = await query(
    `SELECT orq.*,
            s.status AS sale_status,
            s.payment_status,
            s.total AS order_total,
            s.delivery_type,
            s.delivery_fee,
            s.customer_name,
            COALESCE(s.customer_phone, r.phone) AS customer_phone,
            s.delivery_zone,
            s.delivery_address,
            COALESCE(r.business_name, req_u.full_name, s.customer_name, 'Online Customer') AS retailer_name,
            CASE WHEN s.status = 'voided' THEN 'cancelled' ELSE COALESCE(d.status, 'pending') END AS delivery_status,
            d.driver_id,
            dr.full_name AS driver_name,
            cd.vehicle_label AS driver_vehicle
     ${fromSql}
     ${where}
     ORDER BY CASE WHEN orq.status = 'pending' THEN 0 ELSE 1 END, orq.created_at DESC, orq.request_id DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, limitNum, offset]
  );

  return {
    items,
    summary: summaryRow || { total: 0, pending: 0, approved: 0, rejected: 0 },
    pagination: {
      page: pageNum,
      page_size: limitNum,
      total: cntRow?.total || 0,
      total_pages: Math.max(1, Math.ceil((cntRow?.total || 0) / limitNum)),
    },
  };
}

async function approveOrderRequest(requestId, { explanation, customer_message = null, internal_note = null }, actorUser) {
  const cleanExplanation = String(explanation || '').trim();
  if (cleanExplanation.length < 3) {
    throw new AppError(400, 'BAD_INPUT', 'Admin explanation (min 3 characters) is required');
  }
  const cleanCustomerMsg = customer_message ? String(customer_message).trim() : null;
  const cleanInternalNote = internal_note ? String(internal_note).trim() : null;

  const client = await getClient();
  let targetSaleId;
  try {
    await client.query('BEGIN');

    const { rows: [reqRow] } = await client.query(
      `SELECT * FROM order_requests WHERE request_id = $1 FOR UPDATE`,
      [requestId]
    );
    if (!reqRow) {
      throw new AppError(404, 'NOT_FOUND', 'Order request not found');
    }
    if (reqRow.status !== 'pending') {
      throw new AppError(409, 'REQUEST_ALREADY_PROCESSED', `This request has already been ${reqRow.status}`);
    }
    targetSaleId = reqRow.sale_id;

    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.delivery_id, d.status AS delivery_status, d.driver_id
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND s.is_online = true
       FOR UPDATE OF s`,
      [targetSaleId]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Order not found');
    if (sale.status === 'voided' || sale.delivery_status === 'cancelled') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cannot approve request for an already cancelled order');
    }
    if (sale.delivery_status === 'delivered') {
      throw new AppError(409, 'ORDER_DELIVERED', 'Cannot approve request for an already delivered order');
    }

    if (reqRow.request_type === 'cancellation') {
      await cancelOnlineOrderInTx(client, sale, cleanExplanation, actorUser, {
        request_id: requestId,
        via_customer_request: true,
        customer_reason: reqRow.reason,
      });

      // Close any sibling pending correction requests on this now-cancelled order
      await client.query(
        `UPDATE order_requests
         SET status = 'rejected',
             admin_response = 'Closed automatically because order cancellation was approved.',
             reviewed_by = $2,
             reviewed_by_name = $3,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE sale_id = $1 AND request_id <> $4 AND status = 'pending'`,
        [targetSaleId, actorUser?.user_id || null, actorUser?.full_name || 'Admin', requestId]
      );

      await recordCustomerUpdate(client, {
        saleId: targetSaleId,
        eventType: 'request_approved',
        statusLabel: 'Cancellation Approved',
        orderStatusSnapshot: 'cancelled',
        customerMessage: cleanCustomerMsg || cleanExplanation,
        internalNote: cleanInternalNote,
        actorUser,
        requestId,
      });
    } else {
      const requested = reqRow.requested_changes || {};
      const prep = await validateAndPrepareOrderChanges(client, sale, requested);

      const historyEntry = {
        stage: 'customer_request_approved',
        request_id: requestId,
        request_type: reqRow.request_type,
        by_user_id: actorUser?.user_id || null,
        by_name: actorUser?.full_name || 'Admin',
        by_role: actorUser?.role || 'admin',
        explanation: cleanExplanation,
        updated_fields: prep.updatedFields,
        at: new Date().toISOString(),
      };

      await client.query(
        `UPDATE sales
         SET customer_name = $2,
             customer_phone = $3,
             delivery_zone = $4,
             delivery_address = $5,
             delivery_subcity = $6,
             delivery_kebele = $7,
             delivery_house_no = $8,
             delivery_landmark = $9,
             delivery_lat = $10,
             delivery_lng = $11,
             notes = $12,
             delivery_fee = $13,
             total = $14,
             delivery_rate_applied = $15,
             order_review_status = 'approved',
             correction_history = COALESCE(correction_history, '[]'::jsonb) || $16::jsonb
         WHERE sale_id = $1`,
        [
          targetSaleId,
          prep.nextName,
          prep.nextPhone,
          prep.nextZone,
          prep.nextAddress,
          prep.nextSubcity,
          prep.nextKebele,
          prep.nextHouseNo,
          prep.nextLandmark,
          prep.nextLat,
          prep.nextLng,
          prep.nextNotes,
          formatMoney(prep.nextDeliveryFee),
          formatMoney(prep.nextTotal),
          prep.nextRateApplied,
          JSON.stringify([historyEntry]),
        ]
      );

      await recordCustomerUpdate(client, {
        saleId: targetSaleId,
        eventType: 'request_approved',
        statusLabel: 'Approved',
        orderStatusSnapshot: sale.delivery_status || 'pending',
        customerMessage:
          cleanCustomerMsg ||
          (reqRow.request_type === 'address_correction'
            ? `Your address has been updated. (${cleanExplanation})`
            : `Your order update has been approved. (${cleanExplanation})`),
        internalNote: cleanInternalNote,
        actorUser,
        requestId,
      });
    }

    const { rows: [updatedReq] } = await client.query(
      `UPDATE order_requests
       SET status = 'approved',
           admin_response = $2,
           customer_message = $3,
           internal_note = $4,
           reviewed_by = $5,
           reviewed_by_name = $6,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE request_id = $1
       RETURNING *`,
      [
        requestId,
        cleanExplanation,
        cleanCustomerMsg,
        cleanInternalNote,
        actorUser?.user_id || null,
        actorUser?.full_name || 'Admin',
      ]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_REQUEST_APPROVED', 'order_requests', $2, $3)`,
      [
        actorUser?.user_id || null,
        requestId,
        JSON.stringify({
          sale_id: targetSaleId,
          request_type: reqRow.request_type,
          explanation: cleanExplanation,
          customer_message: cleanCustomerMsg,
        }),
      ]
    );

    await client.query('COMMIT');
    const detail = await getDeliveryOrderDetail(targetSaleId, actorUser);
    return { request: updatedReq, order: detail };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function rejectOrderRequest(requestId, { explanation, customer_message = null, internal_note = null }, actorUser) {
  const cleanExplanation = String(explanation || '').trim();
  if (cleanExplanation.length < 3) {
    throw new AppError(400, 'BAD_INPUT', 'Rejection explanation (min 3 characters) is required');
  }
  const cleanCustomerMsg = customer_message ? String(customer_message).trim() : null;
  const cleanInternalNote = internal_note ? String(internal_note).trim() : null;

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: [reqRow] } = await client.query(
      `SELECT orq.*, COALESCE(d.status, CASE WHEN s.status = 'voided' THEN 'cancelled' ELSE 'pending' END) AS delivery_status
       FROM order_requests orq
       JOIN sales s ON s.sale_id = orq.sale_id
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE orq.request_id = $1
       FOR UPDATE OF orq`,
      [requestId]
    );
    if (!reqRow) {
      throw new AppError(404, 'NOT_FOUND', 'Order request not found');
    }
    if (reqRow.status !== 'pending') {
      throw new AppError(409, 'REQUEST_ALREADY_PROCESSED', `This request has already been ${reqRow.status}`);
    }

    const { rows: [updatedReq] } = await client.query(
      `UPDATE order_requests
       SET status = 'rejected',
           admin_response = $2,
           customer_message = $3,
           internal_note = $4,
           reviewed_by = $5,
           reviewed_by_name = $6,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE request_id = $1
       RETURNING *`,
      [
        requestId,
        cleanExplanation,
        cleanCustomerMsg,
        cleanInternalNote,
        actorUser?.user_id || null,
        actorUser?.full_name || 'Admin',
      ]
    );

    await recordCustomerUpdate(client, {
      saleId: reqRow.sale_id,
      eventType: 'request_rejected',
      statusLabel: 'Rejected',
      orderStatusSnapshot: reqRow.delivery_status,
      customerMessage: cleanCustomerMsg || cleanExplanation,
      internalNote: cleanInternalNote,
      actorUser,
      requestId,
    });

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_REQUEST_REJECTED', 'order_requests', $2, $3)`,
      [
        actorUser?.user_id || null,
        requestId,
        JSON.stringify({
          sale_id: reqRow.sale_id,
          request_type: reqRow.request_type,
          explanation: cleanExplanation,
          customer_message: cleanCustomerMsg,
        }),
      ]
    );

    await client.query('COMMIT');
    const detail = await getDeliveryOrderDetail(reqRow.sale_id, actorUser);
    return { request: updatedReq, order: detail };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function updateOrderRefundStatus(saleId, { refund_status, refund_reference = null, refund_note = null }, actorUser) {
  const allowed = ['not_started', 'pending', 'processing', 'refunded', 'failed'];
  if (!allowed.includes(refund_status)) {
    throw new AppError(400, 'BAD_INPUT', `Invalid refund_status "${refund_status}"`);
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows: [sale] } = await client.query(
      `SELECT sale_id, status, refund_status, refund_reference, refund_note FROM sales WHERE sale_id = $1 AND is_online = true FOR UPDATE`,
      [saleId]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Online order not found');
    if (sale.status !== 'voided' || sale.refund_status === 'not_applicable') {
      throw new AppError(409, 'REFUND_NOT_APPLICABLE', 'Refund tracking applies only to cancelled paid orders');
    }

    const cleanRef = refund_reference ? String(refund_reference).trim() : null;
    const cleanNote = refund_note ? String(refund_note).trim() : null;
    const effectiveRef = cleanRef || sale.refund_reference || null;
    const effectiveNote = cleanNote || sale.refund_note || null;
    if (refund_status === 'refunded' && (!effectiveRef || effectiveRef.length < 3 || !effectiveNote || effectiveNote.length < 5)) {
      throw new AppError(
        400,
        'REFUND_EVIDENCE_REQUIRED',
        'Verified refund_reference (min 3 characters) and refund_note (min 5 characters) are required before marking a refund as refunded.'
      );
    }
    const historyEntry = {
      stage: 'refund_updated',
      by_user_id: actorUser?.user_id || null,
      by_name: actorUser?.full_name || 'Admin',
      by_role: actorUser?.role || 'admin',
      from_status: sale.refund_status,
      to_status: refund_status,
      refund_reference: cleanRef,
      refund_note: cleanNote,
      at: new Date().toISOString(),
    };

    await client.query(
      `UPDATE sales
       SET refund_status = $2,
           refund_reference = COALESCE($3, refund_reference),
           refund_note = COALESCE($4, refund_note),
           refund_updated_by = $5,
           refund_updated_at = NOW(),
           correction_history = COALESCE(correction_history, '[]'::jsonb) || $6::jsonb
       WHERE sale_id = $1`,
      [saleId, refund_status, cleanRef, cleanNote, actorUser?.user_id || null, JSON.stringify([historyEntry])]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_REFUND_UPDATED', 'sales', $2, $3)`,
      [actorUser?.user_id || null, saleId, JSON.stringify(historyEntry)]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return getDeliveryOrderDetail(saleId, actorUser);
}

async function listCompanyDrivers() {
  const { rows } = await query(
    `SELECT cd.company_driver_id,
            cd.user_id,
            cd.full_name,
            cd.suggested_username,
            cd.phone,
            cd.vehicle_label,
            cd.is_active,
            u.username,
            u.email AS user_email,
            COALESCE(u.is_active, false) AS user_is_active,
            (
              cd.user_id IS NOT NULL
              AND u.user_id IS NOT NULL
              AND u.role = 'driver'
              AND COALESCE(u.is_active, false) = true
              AND COALESCE(u.password, '') NOT LIKE '!LOCKED!%'
            ) AS has_login_account
     FROM company_drivers cd
     LEFT JOIN users u ON u.user_id = cd.user_id
     WHERE cd.is_active = true
     ORDER BY cd.company_driver_id ASC`
  );
  return rows;
}

async function provisionCompanyDriverAccount(companyDriverId, { email, password }, actorUser) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new AppError(400, 'BAD_INPUT', 'A valid driver email address is required');
  }
  if (!password || String(password).length < 8) {
    throw new AppError(400, 'BAD_INPUT', 'Password must be at least 8 characters');
  }

  const hash = await bcrypt.hash(String(password), 12);
  const client = await getClient();
  let linked;
  try {
    await client.query('BEGIN');
    const { rows: [driverProf] } = await client.query(
      `SELECT * FROM company_drivers WHERE company_driver_id = $1 FOR UPDATE`,
      [companyDriverId]
    );
    if (!driverProf || !driverProf.is_active) {
      throw new AppError(404, 'NOT_FOUND', 'Official company driver profile not found');
    }

    const { rows: targetUsers } = await client.query(
      `SELECT user_id, username, role
       FROM users
       WHERE username = $1
          OR ($2::int IS NOT NULL AND user_id = $2)
       ORDER BY CASE WHEN username = $1 THEN 0 ELSE 1 END
       LIMIT 1`,
      [driverProf.suggested_username, driverProf.user_id || null]
    );

    const { rows: emailUsers } = await client.query(
      `SELECT user_id, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [cleanEmail]
    );
    if (emailUsers.length > 0 && (targetUsers.length === 0 || emailUsers[0].user_id !== targetUsers[0].user_id)) {
      throw new AppError(
        409,
        'EMAIL_CONFLICT',
        emailUsers[0].role !== 'driver'
          ? 'Email is already registered to a non-driver account'
          : 'Email is already registered to another driver account'
      );
    }

    let userId;
    if (targetUsers.length > 0) {
      if (targetUsers[0].role !== 'driver') {
        throw new AppError(409, 'EMAIL_CONFLICT', 'Official driver username is linked to a non-driver account');
      }
      const { rows: [updUser] } = await client.query(
        `UPDATE users
         SET email = $2,
             password = $3,
             full_name = $4,
             phone = $5,
             is_active = true,
             must_change_password = true,
             password_changed_at = NOW(),
             token_version = COALESCE(token_version, 1) + 1
         WHERE user_id = $1
         RETURNING user_id`,
        [targetUsers[0].user_id, cleanEmail, hash, driverProf.full_name, driverProf.phone]
      );
      userId = updUser.user_id;
    } else {
      const { rows: [insUser] } = await client.query(
        `INSERT INTO users (username, email, password, full_name, role, phone, is_active, must_change_password, token_version)
         VALUES ($1, $2, $3, $4, 'driver', $5, true, true, 1)
         RETURNING user_id`,
        [driverProf.suggested_username, cleanEmail, hash, driverProf.full_name, driverProf.phone]
      );
      userId = insUser.user_id;
    }

    const { rows: [updProf] } = await client.query(
      `UPDATE company_drivers SET user_id = $2, updated_at = NOW() WHERE company_driver_id = $1 RETURNING *`,
      [companyDriverId, userId]
    );
    linked = updProf;

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'COMPANY_DRIVER_PROVISIONED', 'company_drivers', $2, $3)`,
      [
        actorUser?.user_id || null,
        companyDriverId,
        JSON.stringify({
          driver_user_id: userId,
          username: driverProf.suggested_username,
          full_name: driverProf.full_name,
          vehicle_label: driverProf.vehicle_label,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const all = await listCompanyDrivers();
  return all.find((d) => Number(d.company_driver_id) === Number(linked.company_driver_id)) || linked;
}

async function confirmOrderDelivery(customerOrRetailerId, saleId, actorUser) {
  const customer = normalizeCustomerRef(customerOrRetailerId, actorUser);
  const client = await getClient();
  let alreadyConfirmed = false;
  try {
    await client.query('BEGIN');

    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.delivery_id, d.status AS delivery_status, d.driver_id,
              d.delivered_at, d.customer_confirmed_at
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1
       FOR UPDATE OF s`,
      [saleId]
    );

    if (!sale) {
      throw new AppError(404, 'NOT_FOUND', 'Order not found');
    }
    if (!isOrderOwnedByCustomer(sale, customer)) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to confirm delivery for another customer order');
    }
    if (sale.status === 'voided' || sale.delivery_status === 'cancelled') {
      throw new AppError(409, 'ORDER_CANCELLED', 'Cancelled orders cannot be confirmed as delivered');
    }
    if (sale.payment_status !== 'paid') {
      throw new AppError(409, 'UNPAID_ORDER_CONFIRM_BLOCKED', 'Only paid orders can be confirmed as received');
    }

    if (sale.customer_confirmed_at) {
      alreadyConfirmed = true;
      await client.query('COMMIT');
    } else {
      const isPickup = sale.delivery_type === 'pickup' || sale.transport_option === 'own_transport';
      if (!isPickup) {
        const eligibleStatuses = ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'];
        if (!sale.delivery_status || !eligibleStatuses.includes(sale.delivery_status)) {
          throw new AppError(409, 'NOT_READY_FOR_CONFIRMATION', 'Order must be dispatched or delivered before customer receipt confirmation');
        }
      }
      await stockAvailability.ensureStockAllocatedOnce(client, saleId, actorUser);

      let targetDeliveryId = sale.delivery_id;
      if (!targetDeliveryId) {
        const { rows: [insertedDeliv] } = await client.query(
          `INSERT INTO deliveries (
             sale_id, driver_id, status, delivered_at,
             status_changed_by, status_changed_at,
             customer_confirmed_at, customer_confirmed_by,
             notes
           ) VALUES ($1, NULL, 'delivered', NOW(), $2, NOW(), NOW(), $2, $3)
           ON CONFLICT (sale_id) DO UPDATE
           SET status = 'delivered',
               delivered_at = COALESCE(deliveries.delivered_at, NOW()),
               customer_confirmed_at = COALESCE(deliveries.customer_confirmed_at, NOW()),
               customer_confirmed_by = COALESCE(deliveries.customer_confirmed_by, EXCLUDED.customer_confirmed_by),
               updated_at = NOW()
           RETURNING delivery_id`,
          [saleId, actorUser?.user_id || null, isPickup ? 'Customer confirmed own-transport pickup' : 'Customer confirmed receipt']
        );
        targetDeliveryId = insertedDeliv.delivery_id;
      } else if (sale.delivery_status === 'delivered') {
        // Driver already marked delivered: preserve delivered_at and driver status, only stamp customer confirmation
        await client.query(
          `UPDATE deliveries
           SET customer_confirmed_at = COALESCE(customer_confirmed_at, NOW()),
               customer_confirmed_by = COALESCE(customer_confirmed_by, $2),
               updated_at = NOW()
           WHERE delivery_id = $1`,
          [targetDeliveryId, actorUser?.user_id || null]
        );
      } else {
        await client.query(
          `UPDATE deliveries
           SET previous_status = status,
               status = 'delivered',
               delivered_at = COALESCE(delivered_at, NOW()),
               status_changed_by = $2,
               status_changed_at = NOW(),
               customer_confirmed_at = COALESCE(customer_confirmed_at, NOW()),
               customer_confirmed_by = COALESCE(customer_confirmed_by, $2),
               updated_at = NOW()
           WHERE delivery_id = $1`,
          [targetDeliveryId, actorUser?.user_id || null]
        );
      }

      await client.query(
        `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
         VALUES ($1, 'CUSTOMER_DELIVERY_CONFIRMED', 'deliveries', $2, $3)`,
        [
          actorUser?.user_id || null,
          targetDeliveryId,
          JSON.stringify({
            sale_id: saleId,
            retailer_id: sale.retailer_id || customer.retailerId || null,
            customer_user_id: sale.customer_user_id || customer.userId || null,
            previous_delivery_status: sale.delivery_status || 'pending',
            transport_option: sale.transport_option || (isPickup ? 'own_transport' : 'company_vehicle'),
            confirmed_at: new Date().toISOString(),
          }),
        ]
      );

      await recordCustomerUpdate(client, {
        saleId,
        eventType: 'delivered',
        statusLabel: 'Delivered',
        orderStatusSnapshot: 'delivered',
        customerMessage: 'You confirmed order receipt. Thank you for shopping with Wube Beverage!',
        actorUser,
      });

      await client.query('COMMIT');
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const order = await getRetailerOrderById(customerOrRetailerId, saleId);
  return { ...order, already_confirmed: alreadyConfirmed };
}

// ── Saved Delivery Addresses & Pre-Dispatch Address Confirmation ────────────

async function getSavedCustomerAddresses(customerOrRetailerId) {
  const customer = normalizeCustomerRef(customerOrRetailerId);
  const flags = await getOrderSchemaFlags(query);
  const results = [];
  const seen = new Set();

  if (flags.hasCustomerAddressesTable) {
    const conds = [];
    const params = [];
    let idx = 1;
    if (customer.userId) {
      conds.push(`user_id = $${idx++}`);
      params.push(customer.userId);
    }
    if (customer.retailerId) {
      conds.push(`retailer_id = $${idx++}`);
      params.push(customer.retailerId);
    }
    if (conds.length > 0) {
      const { rows } = await query(
        `SELECT address_id, label, delivery_zone, delivery_subcity, delivery_kebele,
                delivery_house_no, delivery_landmark, delivery_address,
                delivery_lat, delivery_lng, is_default, created_at
         FROM customer_addresses
         WHERE ${conds.join(' OR ')}
         ORDER BY is_default DESC, created_at DESC
         LIMIT 10`,
        params
      );
      for (const r of rows) {
        const key = `${String(r.delivery_zone || '').toLowerCase()}|${String(r.delivery_address || '').toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          results.push({ ...r, source: 'saved_profile' });
        }
      }
    }
  }

  const ownerWhere = buildOrderOwnerWhere('s', customer, 1, flags);
  const { rows: historyRows } = await query(
    `SELECT s.sale_id, s.delivery_zone, s.delivery_subcity, s.delivery_kebele,
            s.delivery_house_no, s.delivery_landmark, s.delivery_address,
            s.delivery_lat, s.delivery_lng, s.created_at
     FROM sales s
     WHERE ${ownerWhere.sql}
       AND s.delivery_type = 'owner_delivery'
       AND s.delivery_zone IS NOT NULL
       AND s.delivery_address IS NOT NULL
       AND trim(s.delivery_address) <> ''
     ORDER BY s.created_at DESC
     LIMIT 10`,
    ownerWhere.params
  );

  for (const h of historyRows) {
    const key = `${String(h.delivery_zone || '').toLowerCase()}|${String(h.delivery_address || '').toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        address_id: `order-${h.sale_id}`,
        label: h.delivery_zone,
        delivery_zone: h.delivery_zone,
        delivery_subcity: h.delivery_subcity,
        delivery_kebele: h.delivery_kebele,
        delivery_house_no: h.delivery_house_no,
        delivery_landmark: h.delivery_landmark,
        delivery_address: h.delivery_address,
        delivery_lat: h.delivery_lat,
        delivery_lng: h.delivery_lng,
        is_default: false,
        created_at: h.created_at,
        source: 'previous_order',
      });
    }
  }

  return results;
}

async function updateOrderDeliveryDetails(customerOrRetailerId, saleId, payload, actorUser) {
  const customer = normalizeCustomerRef(customerOrRetailerId, actorUser);
  const client = await getClient();

  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    const ownerWhere = buildOrderOwnerWhere('s', customer, 2, flags);
    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.delivery_id, COALESCE(d.status, 'pending') AS delivery_status
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND ${ownerWhere.sql} AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId, ...ownerWhere.params]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Order not found');
    if (sale.status === 'voided' || ['cancelled', 'rejected'].includes(sale.delivery_status)) {
      throw new AppError(409, 'ORDER_CLOSED', 'Cancelled or rejected orders cannot update delivery details');
    }
    if (['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(sale.delivery_status)) {
      throw new AppError(409, 'ORDER_ALREADY_DISPATCHED', 'Delivery address cannot be edited directly after dispatch; contact support.');
    }
    if (sale.delivery_type !== 'owner_delivery') {
      throw new AppError(422, 'BUSINESS_RULE', 'Warehouse Pickup orders do not require a delivery address');
    }

    const cleanZone = payload.delivery_zone ? String(payload.delivery_zone).trim() : null;
    const cleanSubcity = payload.delivery_subcity ? String(payload.delivery_subcity).trim() : null;
    const cleanKebele = payload.delivery_kebele ? String(payload.delivery_kebele).trim() : null;
    const cleanHouseNo = payload.delivery_house_no ? String(payload.delivery_house_no).trim() : null;
    const cleanLandmark = payload.delivery_landmark ? String(payload.delivery_landmark).trim() : null;
    const rawAddr = payload.delivery_address ? String(payload.delivery_address).trim() : '';
    const structured = [
      cleanSubcity,
      cleanKebele ? `Kebele ${cleanKebele}` : null,
      cleanHouseNo ? `House/Bldg ${cleanHouseNo}` : null,
      cleanLandmark ? `Near ${cleanLandmark}` : null,
    ].filter(Boolean);
    const cleanAddress = rawAddr || structured.join(', ');

    if (!cleanZone) {
      throw new AppError(400, 'BAD_INPUT', 'Destination Qebele is required');
    }
    if (!cleanAddress) {
      throw new AppError(400, 'BAD_INPUT', 'Delivery street address or landmark is required');
    }

    const prep = await validateAndPrepareOrderChanges(client, sale, {
      delivery_zone: cleanZone,
      delivery_address: cleanAddress,
      delivery_subcity: cleanSubcity,
      delivery_kebele: cleanKebele,
      delivery_house_no: cleanHouseNo,
      delivery_landmark: cleanLandmark,
      delivery_lat: payload.delivery_lat ?? null,
      delivery_lng: payload.delivery_lng ?? null,
    });

    const updateParts = [
      'delivery_zone = $2',
      'delivery_address = $3',
      'delivery_subcity = $4',
      'delivery_kebele = $5',
      'delivery_house_no = $6',
      'delivery_landmark = $7',
      'delivery_lat = $8',
      'delivery_lng = $9',
      'delivery_fee = $10',
      'total = $11',
    ];
    const updateVals = [
      saleId,
      prep.nextZone,
      prep.nextAddress,
      prep.nextSubcity,
      prep.nextKebele,
      prep.nextHouseNo,
      prep.nextLandmark,
      prep.nextLat,
      prep.nextLng,
      formatMoney(prep.nextDeliveryFee),
      formatMoney(prep.nextTotal),
    ];
    let pIdx = updateVals.length + 1;
    if (flags.hasSalesDeliveryRateApplied) {
      updateParts.push(`delivery_rate_applied = $${pIdx++}`);
      updateVals.push(prep.nextRateApplied);
    }
    if (flags.hasSalesDeliveryDetailsConfirmed) {
      updateParts.push(`delivery_details_confirmed = true`);
    }

    await client.query(`UPDATE sales SET ${updateParts.join(', ')} WHERE sale_id = $1`, updateVals);

    if (sale.delivery_id && flags.hasDeliveryDetailsConfirmed) {
      await client.query(
        `UPDATE deliveries SET delivery_details_confirmed = true, updated_at = NOW() WHERE delivery_id = $1`,
        [sale.delivery_id]
      );
    }

    if (payload.save_address && flags.hasCustomerAddressesTable) {
      await client.query(
        `INSERT INTO customer_addresses (
           user_id, retailer_id, label, delivery_zone, delivery_subcity, delivery_kebele,
           delivery_house_no, delivery_landmark, delivery_address, delivery_lat, delivery_lng
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          customer.userId,
          customer.retailerId,
          payload.address_label ? String(payload.address_label).trim().slice(0, 80) : prep.nextZone,
          prep.nextZone,
          prep.nextSubcity,
          prep.nextKebele,
          prep.nextHouseNo,
          prep.nextLandmark,
          prep.nextAddress,
          prep.nextLat,
          prep.nextLng,
        ]
      );
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_DELIVERY_DETAILS_CONFIRMED', 'sales', $2, $3)`,
      [
        actorUser?.user_id || customer.userId || null,
        saleId,
        JSON.stringify({
          delivery_zone: prep.nextZone,
          delivery_address: prep.nextAddress,
          delivery_fee: formatMoney(prep.nextDeliveryFee),
          total: formatMoney(prep.nextTotal),
        }),
      ]
    );

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'delivery_details_confirmed',
      statusLabel: 'Delivery Details Confirmed',
      orderStatusSnapshot: sale.delivery_status || 'pending',
      customerMessage: `Delivery details confirmed for ${prep.nextZone} (${prep.nextAddress}).`,
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return getRetailerOrderById(customerOrRetailerId, saleId);
}

// ── Admin Order Rejection ────────────────────────────────────────────────────

async function rejectOnlineOrder(saleId, reason, actorUser) {
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    throw new AppError(400, 'BAD_INPUT', 'A rejection reason of at least 5 characters is required');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    const constraintSupport = await getConstraintSupport((sql, p) => client.query(sql, p));
    const { rows: [sale] } = await client.query(
      `SELECT s.*, d.delivery_id, COALESCE(d.status, 'pending') AS delivery_status
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Online order not found');
    if (sale.status === 'voided' || ['cancelled', 'rejected'].includes(sale.delivery_status)) {
      throw new AppError(409, 'ORDER_CLOSED', 'Order has already been cancelled or rejected');
    }
    if (['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(sale.delivery_status)) {
      throw new AppError(409, 'ORDER_DISPATCHED', 'Dispatched or delivered orders cannot be rejected');
    }

    const prevStatus = sale.delivery_status || 'pending';
    await cancelOnlineOrderInTx(client, sale, `Rejected: ${cleanReason}`, actorUser, {
      stage: 'rejected',
      rejection_reason: cleanReason,
    });

    const targetDelivStatus = constraintSupport.supportsRejectedStatus ? 'rejected' : 'cancelled';
    if (sale.delivery_id) {
      if (flags.hasDeliveryRejectedAt) {
        await client.query(
          `UPDATE deliveries
           SET previous_status = $5,
               status = $2,
               status_changed_by = $3,
               status_changed_at = NOW(),
               rejected_at = NOW(),
               rejected_by = $3,
               rejection_reason = $4,
               updated_at = NOW()
           WHERE delivery_id = $1`,
          [sale.delivery_id, targetDelivStatus, actorUser?.user_id || null, cleanReason, prevStatus]
        );
      } else {
        await client.query(
          `UPDATE deliveries
           SET previous_status = $4,
               status = $2,
               status_changed_by = $3,
               status_changed_at = NOW(),
               updated_at = NOW()
           WHERE delivery_id = $1`,
          [sale.delivery_id, targetDelivStatus, actorUser?.user_id || null, prevStatus]
        );
      }
    }

    if (flags.hasOrderStatusHistoryTable) {
      await client.query(
        `INSERT INTO order_status_history (sale_id, delivery_id, previous_status, new_status, changed_by, actor_role, reason)
         VALUES ($1, $2, $3, 'rejected', $4, $5, $6)`,
        [saleId, sale.delivery_id || null, prevStatus, actorUser?.user_id || null, actorUser?.role || 'admin', cleanReason]
      );
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ONLINE_ORDER_REJECTED', 'sales', $2, $3)`,
      [
        actorUser?.user_id || null,
        saleId,
        JSON.stringify({ previous_status: prevStatus, reason: cleanReason, actor_role: actorUser?.role || null }),
      ]
    );

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'order_rejected',
      statusLabel: 'Rejected',
      orderStatusSnapshot: 'rejected',
      customerMessage: `Order declined: ${cleanReason}`,
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return getDeliveryOrderDetail(saleId, actorUser);
}

// ── Customer Return Requests & Admin Inspection Workflow ───────────────────

async function createReturnRequest(customerOrRetailerId, saleId, { reason, items }, actorUser) {
  const customer = normalizeCustomerRef(customerOrRetailerId, actorUser);
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    throw new AppError(400, 'BAD_INPUT', 'Please provide a return reason of at least 5 characters');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'Select at least one item to return');
  }

  const client = await getClient();
  let createdReturnId = null;

  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    if (!flags.hasOrderReturnsTable) {
      throw new AppError(
        503,
        'RETURN_SCHEMA_MIGRATION_REQUIRED',
        'Order returns require applying pending Migration 045 (order_returns tables). Contact an administrator.'
      );
    }

    const ownerWhere = buildOrderOwnerWhere('s', customer, 2, flags);
    const { rows: [sale] } = await client.query(
      `SELECT s.*, COALESCE(d.status, 'pending') AS delivery_status, d.customer_confirmed_at
       FROM sales s
       LEFT JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.sale_id = $1 AND ${ownerWhere.sql} AND s.is_online = true
       FOR UPDATE OF s`,
      [saleId, ...ownerWhere.params]
    );
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'Order not found');
    if (sale.status !== 'completed' || (sale.delivery_status !== 'delivered' && !sale.customer_confirmed_at)) {
      throw new AppError(
        422,
        'RETURN_ONLY_AFTER_DELIVERY',
        'Return requests are only permitted after an order has been delivered.'
      );
    }

    const { rows: saleItems } = await client.query(
      `SELECT item_id, product_id, quantity, sale_unit, unit_price
       FROM sale_items WHERE sale_id = $1`,
      [saleId]
    );
    const byProductId = new Map();
    const bySaleItemId = new Map();
    for (const si of saleItems) {
      byProductId.set(Number(si.product_id), si);
      bySaleItemId.set(Number(si.item_id), si);
    }

    const { rows: existingRetQty } = await client.query(
      `SELECT ori.product_id, COALESCE(SUM(ori.requested_quantity), 0)::int AS already_requested
       FROM order_return_items ori
       JOIN order_returns oret ON oret.return_id = ori.return_id
       WHERE oret.sale_id = $1 AND oret.status <> 'rejected'
       GROUP BY ori.product_id`,
      [saleId]
    );
    const prevByProd = new Map(existingRetQty.map((r) => [Number(r.product_id), Number(r.already_requested)]));

    const validatedItems = [];
    const seenProducts = new Set();
    for (const reqItem of items) {
      const pid = reqItem.product_id ? Number(reqItem.product_id) : null;
      const siid = reqItem.sale_item_id ? Number(reqItem.sale_item_id) : null;
      const qty = Number(reqItem.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new AppError(400, 'BAD_INPUT', 'Return item quantity must be a positive whole number');
      }
      const matched = (siid && bySaleItemId.get(siid)) || (pid && byProductId.get(pid));
      if (!matched) {
        throw new AppError(400, 'BAD_INPUT', 'Requested return item does not belong to this order');
      }
      if (seenProducts.has(matched.product_id)) {
        throw new AppError(400, 'BAD_INPUT', 'Duplicate product in return request');
      }
      seenProducts.add(matched.product_id);

      const alreadyReq = prevByProd.get(Number(matched.product_id)) || 0;
      if (alreadyReq + qty > Number(matched.quantity)) {
        throw new AppError(
          422,
          'RETURN_QUANTITY_EXCEEDED',
          `Return quantity (${qty}) plus prior requested quantity (${alreadyReq}) exceeds ordered quantity (${matched.quantity} ${matched.sale_unit})`
        );
      }
      validatedItems.push({
        sale_item_id: matched.item_id,
        product_id: matched.product_id,
        requested_quantity: qty,
        unit: matched.sale_unit || 'Crate',
        unit_price: matched.unit_price,
      });
    }

    const { rows: [createdRet] } = await client.query(
      `INSERT INTO order_returns (sale_id, user_id, retailer_id, reason, status, refund_decision, refund_amount)
       VALUES ($1, $2, $3, $4, 'requested', 'pending', 0)
       RETURNING *`,
      [saleId, customer.userId, sale.retailer_id || customer.retailerId || null, cleanReason]
    );
    createdReturnId = createdRet.return_id;

    for (const vi of validatedItems) {
      await client.query(
        `INSERT INTO order_return_items (
           return_id, sale_item_id, product_id, requested_quantity, unit, unit_price, inspection_condition
         ) VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
        [createdReturnId, vi.sale_item_id, vi.product_id, vi.requested_quantity, vi.unit, vi.unit_price]
      );
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ORDER_RETURN_REQUESTED', 'order_returns', $2, $3)`,
      [
        actorUser?.user_id || customer.userId || null,
        createdReturnId,
        JSON.stringify({ sale_id: saleId, reason: cleanReason, item_count: validatedItems.length }),
      ]
    );

    if (flags.hasOrderStatusHistoryTable) {
      await client.query(
        `INSERT INTO order_status_history (sale_id, previous_status, new_status, changed_by, actor_role, reason)
         VALUES ($1, 'delivered', 'return_requested', $2, $3, $4)`,
        [saleId, actorUser?.user_id || customer.userId || null, actorUser?.role || 'customer', cleanReason]
      );
    }

    await recordCustomerUpdate(client, {
      saleId,
      eventType: 'return_requested',
      statusLabel: 'Return Requested',
      orderStatusSnapshot: 'delivered',
      customerMessage: `Return request #${createdReturnId} submitted and pending warehouse inspection.`,
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return getRetailerOrderById(customerOrRetailerId, saleId);
}

async function listOrderReturns({ status = 'all', search = '', page = 1, page_size = 25 } = {}) {
  const flags = await getOrderSchemaFlags(query);
  if (!flags.hasOrderReturnsTable) {
    return {
      items: [],
      summary: { total: 0, requested: 0, approved: 0, rejected: 0 },
      pagination: { page: 1, page_size: 25, total: 0, total_pages: 1 },
      migration_required: true,
    };
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(page_size, 10) || 25));
  const offset = (pageNum - 1) * limitNum;

  const params = [];
  let idx = 1;
  let where = 'WHERE 1=1';

  if (status && status !== 'all') {
    where += ` AND oret.status = $${idx++}`;
    params.push(status);
  }
  if (search && String(search).trim()) {
    const raw = String(search).trim();
    const numericId = /^\d+$/.test(raw.replace(/^#/, '')) ? parseInt(raw.replace(/^#/, ''), 10) : null;
    const pIdx = idx++;
    params.push(`%${raw}%`);
    where += ` AND (COALESCE(s.customer_name, '') ILIKE $${pIdx} OR r.business_name ILIKE $${pIdx} OR COALESCE(s.customer_phone, '') ILIKE $${pIdx} OR oret.reason ILIKE $${pIdx}`;
    if (numericId !== null) {
      const idIdx = idx++;
      params.push(numericId);
      where += ` OR oret.sale_id = $${idIdx} OR oret.return_id = $${idIdx}`;
    }
    where += ')';
  }

  const fromSql = `
    FROM order_returns oret
    JOIN sales s ON s.sale_id = oret.sale_id
    LEFT JOIN retailers r ON r.retailer_id = oret.retailer_id
    LEFT JOIN users cu ON cu.user_id = oret.user_id
    LEFT JOIN users rv ON rv.user_id = oret.reviewed_by
  `;

  const [{ rows: [cntRow] }, { rows: [summaryRow] }] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total ${fromSql} ${where}`, params),
    query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE status IN ('requested', 'under_review'))::int AS requested,
         COUNT(*) FILTER (WHERE status IN ('approved', 'partially_approved', 'completed'))::int AS approved,
         COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected
       FROM order_returns`
    ),
  ]);

  const { rows: items } = await query(
    `SELECT oret.*,
            s.total AS order_total,
            s.customer_name,
            COALESCE(s.customer_phone, r.phone) AS customer_phone,
            COALESCE(r.business_name, cu.full_name, s.customer_name, 'Online Customer') AS customer_display_name,
            rv.full_name AS reviewed_by_name,
            COALESCE(
              (SELECT json_agg(
                 json_build_object(
                   'return_item_id', ri.return_item_id,
                   'sale_item_id', ri.sale_item_id,
                   'product_id', ri.product_id,
                   'product_name', pr.name,
                   'size', pr.size,
                   'unit', ri.unit,
                   'requested_quantity', ri.requested_quantity,
                   'received_quantity', ri.received_quantity,
                   'sellable_quantity', ri.sellable_quantity,
                   'damaged_quantity', ri.damaged_quantity,
                   'expired_quantity', ri.expired_quantity,
                   'unsuitable_quantity', ri.unsuitable_quantity,
                   'inspection_condition', ri.inspection_condition,
                   'unit_price', ri.unit_price,
                   'inspection_note', ri.inspection_note
                 ) ORDER BY ri.return_item_id
               )
               FROM order_return_items ri
               JOIN products pr ON pr.product_id = ri.product_id
               WHERE ri.return_id = oret.return_id),
              '[]'::json
            ) AS items
     ${fromSql}
     ${where}
     ORDER BY CASE WHEN oret.status IN ('requested', 'under_review') THEN 0 ELSE 1 END, oret.created_at DESC, oret.return_id DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, limitNum, offset]
  );

  return {
    items,
    summary: summaryRow || { total: 0, requested: 0, approved: 0, rejected: 0 },
    pagination: {
      page: pageNum,
      page_size: limitNum,
      total: cntRow?.total || 0,
      total_pages: Math.max(1, Math.ceil((cntRow?.total || 0) / limitNum)),
    },
  };
}

async function inspectReturnRequest(
  returnId,
  {
    decision,
    items = [],
    refund_decision = 'none',
    refund_amount = 0,
    refund_reference = null,
    refund_note = null,
    admin_note = null,
    rejection_reason = null,
  },
  actorUser
) {
  if (!['approve', 'reject'].includes(decision)) {
    throw new AppError(400, 'BAD_INPUT', 'decision must be "approve" or "reject"');
  }

  const client = await getClient();
  let targetSaleId = null;

  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    if (!flags.hasOrderReturnsTable) {
      throw new AppError(503, 'RETURN_SCHEMA_MIGRATION_REQUIRED', 'Return inspection requires Migration 045.');
    }
    const constraintSupport = await getConstraintSupport((sql, p) => client.query(sql, p));

    const { rows: [retRow] } = await client.query(
      `SELECT oret.*, s.total AS order_total, s.retailer_id AS sale_retailer_id
       FROM order_returns oret
       JOIN sales s ON s.sale_id = oret.sale_id
       WHERE oret.return_id = $1
       FOR UPDATE OF oret`,
      [returnId]
    );
    if (!retRow) throw new AppError(404, 'NOT_FOUND', 'Return request not found');
    targetSaleId = retRow.sale_id;

    if (!['requested', 'under_review'].includes(retRow.status) || retRow.stock_restored_at) {
      throw new AppError(409, 'RETURN_ALREADY_PROCESSED', `Return #${returnId} has already been processed (${retRow.status})`);
    }

    if (decision === 'reject') {
      const cleanRejReason = String(rejection_reason || admin_note || '').trim();
      if (cleanRejReason.length < 3) {
        throw new AppError(400, 'BAD_INPUT', 'Rejection reason (min 3 characters) is required');
      }
      await client.query(
        `UPDATE order_returns
         SET status = 'rejected',
             refund_decision = 'rejected',
             refund_amount = 0,
             rejection_reason = $2,
             admin_note = $3,
             reviewed_by = $4,
             reviewed_at = NOW(),
             updated_at = NOW()
         WHERE return_id = $1`,
        [returnId, cleanRejReason, admin_note ? String(admin_note).trim() : null, actorUser?.user_id || null]
      );

      await client.query(
        `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
         VALUES ($1, 'ORDER_RETURN_REJECTED', 'order_returns', $2, $3)`,
        [actorUser?.user_id || null, returnId, JSON.stringify({ sale_id: targetSaleId, rejection_reason: cleanRejReason })]
      );

      await recordCustomerUpdate(client, {
        saleId: targetSaleId,
        eventType: 'return_rejected',
        statusLabel: 'Return Declined',
        orderStatusSnapshot: 'delivered',
        customerMessage: `Return request #${returnId} declined: ${cleanRejReason}`,
        actorUser,
      });

      await client.query('COMMIT');
      return getDeliveryOrderDetail(targetSaleId, actorUser);
    }

    const refundAmtNum = Number(refund_amount || 0);
    if (!Number.isFinite(refundAmtNum) || refundAmtNum < 0 || refundAmtNum > Number(retRow.order_total || 0)) {
      throw new AppError(422, 'INVALID_REFUND_AMOUNT', `Refund amount must be between 0 and order total (ETB ${retRow.order_total})`);
    }

    const { rows: dbItems } = await client.query(
      `SELECT * FROM order_return_items WHERE return_id = $1 ORDER BY return_item_id FOR UPDATE`,
      [returnId]
    );
    const inputByItemId = new Map(items.map((it) => [Number(it.return_item_id), it]));

    let totalSellable = 0;
    let totalDamagedOrUnsuitable = 0;
    let anyPartial = false;

    for (const dbItem of dbItems) {
      const inp = inputByItemId.get(Number(dbItem.return_item_id));
      if (!inp) {
        throw new AppError(400, 'BAD_INPUT', `Inspection breakdown is required for return item #${dbItem.return_item_id}`);
      }
      const received = Number(inp.received_quantity ?? (Number(inp.sellable_quantity || 0) + Number(inp.damaged_quantity || 0) + Number(inp.expired_quantity || 0) + Number(inp.unsuitable_quantity || 0)));
      const sellable = Number(inp.sellable_quantity || 0);
      const damaged = Number(inp.damaged_quantity || 0);
      const expired = Number(inp.expired_quantity || 0);
      const unsuitable = Number(inp.unsuitable_quantity || 0);

      if ([received, sellable, damaged, expired, unsuitable].some((v) => !Number.isInteger(v) || v < 0)) {
        throw new AppError(400, 'BAD_INPUT', 'Inspection quantities must be non-negative whole numbers');
      }
      if (received > dbItem.requested_quantity) {
        throw new AppError(422, 'RETURN_QUANTITY_EXCEEDED', `Received quantity (${received}) cannot exceed requested (${dbItem.requested_quantity})`);
      }
      if (sellable + damaged + expired + unsuitable !== received) {
        throw new AppError(422, 'INSPECTION_MISMATCH', 'Sum of Sellable + Damaged + Expired + Unsuitable quantities must equal Received quantity');
      }
      if (received < dbItem.requested_quantity) anyPartial = true;

      let cond = 'pending';
      const nonZeroClasses = [
        sellable > 0 ? 'sellable' : null,
        damaged > 0 ? 'damaged' : null,
        expired > 0 ? 'expired' : null,
        unsuitable > 0 ? 'unsuitable' : null,
      ].filter(Boolean);
      if (nonZeroClasses.length === 1) cond = nonZeroClasses[0];
      else if (nonZeroClasses.length > 1) cond = 'mixed';
      else cond = 'unsuitable';

      let restockBatchId = null;
      // CRITICAL RULE: ONLY verified sellable quantities are restored back to sellable stock_batches
      if (sellable > 0) {
        const { rows: batchRows } = await client.query(
          `SELECT sb.batch_id
           FROM stock_batches sb
           LEFT JOIN sale_allocations sa ON sa.batch_id = sb.batch_id AND sa.sale_item_id = $2
           WHERE sb.product_id = $1
             AND sb.expiry_date >= CURRENT_DATE
             AND sb.stock_unit::text = $3::text
           ORDER BY (sa.batch_id IS NOT NULL) DESC, sb.expiry_date ASC, sb.batch_id ASC
           LIMIT 1
           FOR UPDATE OF sb`,
          [dbItem.product_id, dbItem.sale_item_id || null, dbItem.unit]
        );

        if (batchRows.length === 0) {
          throw new AppError(
            422,
            'NO_VALID_RESTOCK_BATCH',
            `Cannot restore ${sellable} ${dbItem.unit} of product #${dbItem.product_id}: no unexpired stock batch found. Classify as expired/unsuitable instead.`
          );
        }

        restockBatchId = batchRows[0].batch_id;
        await client.query(
          `UPDATE stock_batches SET quantity_on_hand = quantity_on_hand + $2 WHERE batch_id = $1`,
          [restockBatchId, sellable]
        );
        await client.query(
          `INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, unit, reference_id, reference_type, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, 'order_return', $7)`,
          [
            restockBatchId,
            dbItem.product_id,
            constraintSupport.supportsReturnMovementTypes ? 'return_restock' : 'adjustment',
            sellable,
            dbItem.unit,
            returnId,
            actorUser?.user_id || null,
          ]
        );
        totalSellable += sellable;
      }

      const writeOffQty = damaged + expired + unsuitable;
      if (writeOffQty > 0) {
        totalDamagedOrUnsuitable += writeOffQty;
        if (constraintSupport.supportsReturnMovementTypes) {
          const { rows: anyBatch } = await client.query(
            `SELECT batch_id FROM stock_batches WHERE product_id = $1 ORDER BY expiry_date ASC LIMIT 1`,
            [dbItem.product_id]
          );
          if (anyBatch.length > 0) {
            await client.query(
              `INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, unit, reference_id, reference_type, created_by)
               VALUES ($1, $2, 'return_writeoff', 0, $3, $4, 'order_return', $5)`,
              [anyBatch[0].batch_id, dbItem.product_id, dbItem.unit, returnId, actorUser?.user_id || null]
            );
          }
        }
      }

      await client.query(
        `UPDATE order_return_items
         SET received_quantity = $2,
             sellable_quantity = $3,
             damaged_quantity = $4,
             expired_quantity = $5,
             unsuitable_quantity = $6,
             inspection_condition = $7,
             restock_batch_id = $8,
             inspection_note = $9
         WHERE return_item_id = $1`,
        [
          dbItem.return_item_id,
          received,
          sellable,
          damaged,
          expired,
          unsuitable,
          cond,
          restockBatchId,
          inp.inspection_note ? String(inp.inspection_note).trim() : null,
        ]
      );
    }

    const finalReturnStatus = anyPartial ? 'partially_approved' : 'approved';
    await client.query(
      `UPDATE order_returns
       SET status = $2,
           refund_decision = $3,
           refund_amount = $4,
           refund_reference = $5,
           refund_note = $6,
           admin_note = $7,
           reviewed_by = $8,
           reviewed_at = NOW(),
           stock_restored_at = NOW(),
           updated_at = NOW()
       WHERE return_id = $1`,
      [
        returnId,
        finalReturnStatus,
        refund_decision || (refundAmtNum > 0 ? 'approved' : 'none'),
        formatMoney(money(refundAmtNum)),
        refund_reference ? String(refund_reference).trim() : null,
        refund_note ? String(refund_note).trim() : null,
        admin_note ? String(admin_note).trim() : null,
        actorUser?.user_id || null,
      ]
    );

    if (refundAmtNum > 0) {
      const targetRefundStatus = refund_reference ? 'refunded' : 'pending';
      await client.query(
        `UPDATE sales
         SET refund_status = $2,
             refund_reference = COALESCE($3, refund_reference),
             refund_note = COALESCE($4, refund_note),
             refund_updated_by = $5,
             refund_updated_at = NOW()
         WHERE sale_id = $1`,
        [
          targetSaleId,
          targetRefundStatus,
          refund_reference ? String(refund_reference).trim() : null,
          refund_note ? String(refund_note).trim() : null,
          actorUser?.user_id || null,
        ]
      );
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'ORDER_RETURN_INSPECTED', 'order_returns', $2, $3)`,
      [
        actorUser?.user_id || null,
        returnId,
        JSON.stringify({
          sale_id: targetSaleId,
          status: finalReturnStatus,
          sellable_restocked: totalSellable,
          non_sellable_quarantined: totalDamagedOrUnsuitable,
          refund_decision,
          refund_amount: refundAmtNum,
        }),
      ]
    );

    await recordCustomerUpdate(client, {
      saleId: targetSaleId,
      eventType: 'return_approved',
      statusLabel: anyPartial ? 'Return Partially Approved' : 'Return Approved',
      orderStatusSnapshot: 'delivered',
      customerMessage: `Return #${returnId} inspected (${totalSellable} sellable restocked, ${totalDamagedOrUnsuitable} damaged/unsuitable quarantined). Refund decision: ${refund_decision}${refundAmtNum > 0 ? ` (ETB ${refundAmtNum.toFixed(2)})` : ''}.`,
      actorUser,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return getDeliveryOrderDetail(targetSaleId, actorUser);
}

module.exports = {
  getOrCreateCart,
  getCartItems,
  addToCart,
  updateCartItem,
  clearCart,
  getOnlineCatalog,
  getCheckoutDeliveryRates,
  getSavedCustomerAddresses,
  placeOnlineOrder,
  updateOrderDeliveryDetails,
  getRetailerOrders,
  getRetailerOrderById,
  cancelUnpaidOrder,
  confirmOrderDelivery,
  createCustomerOrderRequest,
  listOrderRequests,
  approveOrderRequest,
  rejectOrderRequest,
  listCompanyDrivers,
  provisionCompanyDriverAccount,
  requestOrderCorrection,
  submitCustomerOrderCorrection,
  approveOrderCorrection,
  finalCancelOrder,
  rejectOnlineOrder,
  createReturnRequest,
  listOrderReturns,
  inspectReturnRequest,
  updateOrderRefundStatus,
  getDeliveries,
  getDeliveryOrderDetail,
  assignDriver,
  transitionDeliveryStatus,
  markDelivered,
  createReview,
  getProductReviews,
  releaseExpired,
};
