'use strict';

const AppError = require('../utils/AppError');

const DEFAULT_RESERVATION_TTL_MINUTES = Math.max(
  1,
  parseInt(process.env.ONLINE_RESERVATION_TTL_MINUTES, 10) || 30
);

const PROTECTED_DELIVERY_STATUSES = [
  'confirmed',
  'processing',
  'ready_for_dispatch',
  'dispatched',
  'assigned',
  'out_for_delivery',
  'in_transit',
  'delivered',
];

function buildUnvoidableOrderGuardSql(
  salesAlias = 's',
  { hasIsConfirmed = false } = {}
) {
  const quotedStatuses = PROTECTED_DELIVERY_STATUSES.map((st) => `'${st}'`).join(', ');
  const srConfirmedCond = hasIsConfirmed ? ' OR COALESCE(sr.is_confirmed, false) = true' : '';

  return `NOT EXISTS (
    SELECT 1 FROM deliveries d
    WHERE d.sale_id = ${salesAlias}.sale_id
      AND d.status IN (${quotedStatuses})
  )
  AND NOT EXISTS (
    SELECT 1 FROM stock_reservations sr
    WHERE sr.sale_id = ${salesAlias}.sale_id
      AND (
        (sr.status = 'active' AND sr.expires_at > NOW())
        OR sr.status IN ('converted', 'used')${srConfirmedCond}
      )
  )
  AND NOT EXISTS (
    SELECT 1 FROM chapa_transactions ct
    WHERE ct.sale_id = ${salesAlias}.sale_id AND ct.status = 'success'
  )`;
}

async function getProtectionSchemaFlags(client) {
  const { rows: colCheck } = await client.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'stock_reservations' AND column_name = 'is_confirmed'`
  );
  return {
    hasIsConfirmed: colCheck.length > 0,
  };
}

/**
 * Expires overdue stock_reservations and voids abandoned unpaid online orders
 * inside the provided transaction/connection.
 */
async function expireStaleReservations(client, productIds = null) {
  const schemaFlags = await getProtectionSchemaFlags(client);
  const confirmedGuardSql = schemaFlags.hasIsConfirmed ? 'AND COALESCE(sr.is_confirmed, false) = false' : '';
  const quotedStatuses = PROTECTED_DELIVERY_STATUSES.map((st) => `'${st}'`).join(', ');

  const protectedOrderGuardSql = `
    ${confirmedGuardSql}
    AND NOT EXISTS (
      SELECT 1 FROM sales s
      LEFT JOIN deliveries d ON d.sale_id = s.sale_id
      WHERE s.sale_id = sr.sale_id
        AND (
          s.status = 'completed'
          OR s.payment_status = 'paid'
          OR COALESCE(d.status, 'pending') IN (${quotedStatuses})
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM chapa_transactions ct
      WHERE ct.sale_id = sr.sale_id AND ct.status = 'success'
    )
  `;

  let expiredRes;
  if (Array.isArray(productIds) && productIds.length > 0) {
    expiredRes = await client.query(
      `UPDATE stock_reservations sr
       SET status = 'expired'
       WHERE sr.product_id = ANY($1::int[])
         AND sr.status = 'active'
         AND sr.expires_at <= NOW()
         ${protectedOrderGuardSql}
       RETURNING sr.reservation_id, sr.sale_id`,
      [productIds]
    );
  } else {
    expiredRes = await client.query(
      `UPDATE stock_reservations sr
       SET status = 'expired'
       WHERE sr.status = 'active'
         AND sr.expires_at <= NOW()
         ${protectedOrderGuardSql}
       RETURNING sr.reservation_id, sr.sale_id`
    );
  }

  const candidateSaleIds = [
    ...new Set(
      expiredRes.rows
        .map((r) => r.sale_id)
        .filter((id) => id !== null && id !== undefined)
    ),
  ];

  let voidedSalesCount = 0;
  if (candidateSaleIds.length > 0) {
    // Only void pending, unpaid online sales whose reservations expired and are NOT confirmed/paid.
    const unvoidableGuard = buildUnvoidableOrderGuardSql('s', schemaFlags);
    const voidRes = await client.query(
      `UPDATE sales s
       SET status = 'voided',
           void_reason = COALESCE(s.void_reason, 'Online payment expired'),
           voided_at = COALESCE(s.voided_at, NOW())
       WHERE s.sale_id = ANY($1::int[])
         AND s.is_online = true
         AND s.status = 'pending'
         AND s.payment_status = 'unpaid'
         AND ${unvoidableGuard}
       RETURNING s.sale_id`,
      [candidateSaleIds]
    );
    voidedSalesCount = voidRes.rowCount;

    if (voidedSalesCount > 0) {
      const voidedIds = voidRes.rows.map((r) => r.sale_id);
      await client.query(
        `UPDATE chapa_transactions
         SET status = 'expired'
         WHERE sale_id = ANY($1::int[])
           AND status = 'pending'`,
        [voidedIds]
      );
    }
  }

  return {
    expiredReservationsCount: expiredRes.rowCount,
    voidedSalesCount,
  };
}

/**
 * Idempotently converts an order's active reservations and guarantees FEFO physical
 * stock deduction happens at most once per sale.
 */
async function ensureStockAllocatedOnce(client, saleId, _actorUser = null, { skipAvailabilityCheck = false } = {}) {
  const { rows: saleRows } = await client.query(
    `SELECT sale_id, status FROM sales WHERE sale_id = $1 FOR UPDATE`,
    [saleId]
  );
  if (saleRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', `Order ${saleId} not found`);
  }
  const sale = saleRows[0];
  if (sale.status === 'voided') {
    throw new AppError(409, 'ORDER_CANCELLED', 'Cancelled/voided orders cannot deduct stock');
  }

  const { rows: existingAlloc } = await client.query(
    `SELECT 1 FROM sale_allocations sa
     JOIN sale_items si ON si.item_id = sa.sale_item_id
     WHERE si.sale_id = $1
     LIMIT 1`,
    [saleId]
  );

  // Consume any remaining active reservations for this sale without ever double-deducting stock
  await client.query(
    `UPDATE stock_reservations
     SET status = 'used'
     WHERE sale_id = $1 AND status = 'active'`,
    [saleId]
  );

  if (existingAlloc.length > 0 || sale.status === 'completed') {
    return { alreadyAllocated: true, deducted: false };
  }

  if (!skipAvailabilityCheck) {
    const { rows: saleItems } = await client.query(
      `SELECT product_id, quantity FROM sale_items WHERE sale_id = $1 ORDER BY item_id`,
      [saleId]
    );
    if (saleItems.length > 0) {
      await lockAndCheckAvailability(client, saleItems, { excludeSaleId: saleId });
    }
  }

  await client.query('SELECT complete_sale($1)', [saleId]);

  const { rows: hasCol } = await client.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'stock_deducted_at'`
  );
  if (hasCol.length > 0) {
    await client.query(`UPDATE sales SET stock_deducted_at = COALESCE(stock_deducted_at, NOW()) WHERE sale_id = $1`, [saleId]);
  }

  return { alreadyAllocated: false, deducted: true };
}

/**
 * Shared concurrency-safe availability check used by BOTH POS (sale.service)
 * and Online Ordering (online.service).
 *
 * Acquires deterministic row locks (`ORDER BY product_id FOR UPDATE OF p`) inside
 * the caller's BEGIN...COMMIT transaction to prevent deadlocks and overselling.
 */
async function lockAndCheckAvailability(client, items, { excludeSaleId = null } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'Order items are required');
  }

  // Merge duplicate product_ids cleanly so total requested per product is checked accurately
  const requestedByProduct = new Map();
  for (const item of items) {
    const pid = Number(item.product_id);
    const qty = Number(item.quantity);
    if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(qty) || qty <= 0) {
      throw new AppError(400, 'BAD_INPUT', 'Invalid product_id or quantity');
    }
    requestedByProduct.set(pid, (requestedByProduct.get(pid) || 0) + qty);
  }

  const productIds = [...requestedByProduct.keys()].sort((a, b) => a - b);

  // 1. Deterministic product row locks prevent deadlocks under concurrent POS / online checkouts
  const { rows: lockedProducts } = await client.query(
    `SELECT p.product_id,
            p.name AS product_name,
            p.unit_price,
            p.is_active,
            p.active,
            p.size,
            p.container,
            p.image_url,
            p.category_id,
            c.name AS category_name,
            c.category_unit AS unit,
            p.brand_id,
            b.name AS brand_name
     FROM products p
     JOIN categories c ON c.category_id = p.category_id
     LEFT JOIN brands b ON b.brand_id = p.brand_id
     WHERE p.product_id = ANY($1::int[])
     ORDER BY p.product_id
     FOR UPDATE OF p`,
    [productIds]
  );

  const productMap = new Map(lockedProducts.map((p) => [Number(p.product_id), p]));

  for (const pid of productIds) {
    const prod = productMap.get(pid);
    if (!prod || !prod.is_active || !prod.active) {
      throw new AppError(404, 'NOT_FOUND', `Product ${pid} not found or inactive`);
    }
    if (prod.unit_price === null || prod.unit_price === undefined || Number(prod.unit_price) <= 0) {
      throw new AppError(422, 'BUSINESS_RULE', `Product ${prod.product_name} has no valid selling price`);
    }
  }

  // 2. Lazily expire stale reservations for locked products
  await expireStaleReservations(client, productIds);

  // 3. Compute valid non-expired unit-matched stock minus active unexpired reservations
  const { rows: stockRows } = await client.query(
    `WITH phys AS (
       SELECT p.product_id,
              COALESCE(SUM(sb.quantity_on_hand) FILTER (
                WHERE sb.stock_unit::text = c.category_unit::text
                  AND sb.expiry_date >= CURRENT_DATE
                  AND sb.quantity_on_hand > 0
              ), 0)::int AS physical_qty
       FROM products p
       JOIN categories c ON c.category_id = p.category_id
       LEFT JOIN stock_batches sb ON sb.product_id = p.product_id
       WHERE p.product_id = ANY($1::int[])
       GROUP BY p.product_id
     ),
     resv AS (
       SELECT sr.product_id,
              COALESCE(SUM(sr.quantity), 0)::int AS reserved_qty
       FROM stock_reservations sr
       WHERE sr.product_id = ANY($1::int[])
         AND sr.status = 'active'
         AND sr.expires_at > NOW()
         AND ($2::int IS NULL OR sr.sale_id IS DISTINCT FROM $2::int)
       GROUP BY sr.product_id
     )
     SELECT p.product_id,
            COALESCE(phys.physical_qty, 0)::int AS physical_qty,
            COALESCE(resv.reserved_qty, 0)::int AS reserved_qty,
            GREATEST(0, COALESCE(phys.physical_qty, 0) - COALESCE(resv.reserved_qty, 0))::int AS available_qty
     FROM (SELECT unnest($1::int[]) AS product_id) p
     LEFT JOIN phys ON phys.product_id = p.product_id
     LEFT JOIN resv ON resv.product_id = p.product_id`,
    [productIds, excludeSaleId]
  );

  const availMap = new Map();
  for (const row of stockRows) {
    const pid = Number(row.product_id);
    const prod = productMap.get(pid);
    const needed = requestedByProduct.get(pid);
    if (row.available_qty < needed) {
      throw new AppError(
        422,
        'INSUFFICIENT_STOCK',
        `Insufficient available stock for ${prod.product_name}${prod.size ? ` (${prod.size})` : ''}: requested ${needed} ${prod.unit}, available ${row.available_qty} ${prod.unit}`
      );
    }
    availMap.set(pid, {
      ...prod,
      physical_qty: row.physical_qty,
      reserved_qty: row.reserved_qty,
      available_qty: row.available_qty,
    });
  }

  return availMap;
}

/**
 * Protects active reservations on order confirmation or payment verification
 * so the TTL sweep never expires confirmed/paid holds before dispatch.
 */
async function protectOrderReservations(client, saleId) {
  const { rows: colCheck } = await client.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'stock_reservations' AND column_name = 'is_confirmed'`
  );
  if (colCheck.length > 0) {
    await client.query(
      `UPDATE stock_reservations
       SET is_confirmed = true,
           expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
       WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
  } else {
    await client.query(
      `UPDATE stock_reservations
       SET expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
       WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
  }
}

module.exports = {
  DEFAULT_RESERVATION_TTL_MINUTES,
  PROTECTED_DELIVERY_STATUSES,
  getProtectionSchemaFlags,
  buildUnvoidableOrderGuardSql,
  expireStaleReservations,
  protectOrderReservations,
  lockAndCheckAvailability,
  ensureStockAllocatedOnce,
};
