'use strict';

/**
 * Inspect table columns dynamically in information_schema so endpoints and
 * services remain compatible across unmigrated and migrated databases
 * without failing with SQLSTATE 42703.
 */
async function getOrderSchemaFlags(execFn) {
  const [{ rows }, { rows: tblRows }] = await Promise.all([
    execFn(
      `SELECT table_name, column_name, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND (
           (table_name IN ('delivery_rates', 'categories') AND column_name IN ('is_active', 'origin_qebele', 'fee_per_unit'))
           OR (table_name = 'carts' AND column_name IN ('user_id', 'retailer_id'))
           OR (table_name = 'sales' AND column_name IN ('customer_user_id', 'delivery_rate_applied', 'stock_deducted_at', 'delivery_details_confirmed', 'rejected_at'))
           OR (table_name = 'deliveries' AND column_name IN ('delivery_details_confirmed', 'dispatched_at', 'rejected_at', 'rejection_reason'))
           OR (table_name = 'stock_reservations' AND column_name IN ('user_id', 'is_confirmed', 'converted_at'))
           OR (table_name IN ('payments', 'reviews') AND column_name = 'user_id')
         )`
    ),
    execFn(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('customer_addresses', 'order_returns', 'order_return_items', 'order_status_history')`
    ),
  ]);

  const byTable = new Map();
  for (const row of rows) {
    if (!byTable.has(row.table_name)) byTable.set(row.table_name, new Map());
    byTable.get(row.table_name).set(row.column_name, row.is_nullable);
  }
  const tables = new Set(tblRows.map((t) => t.table_name));

  const has = (tbl, col) => Boolean(byTable.get(tbl)?.has(col));
  const nullable = (tbl, col) => byTable.get(tbl)?.get(col) === 'YES';

  return {
    hasIsActive: has('delivery_rates', 'is_active'),
    hasOriginQebele: has('delivery_rates', 'origin_qebele'),
    hasFeePerUnit: has('delivery_rates', 'fee_per_unit'),
    hasCategoryIsActive: has('categories', 'is_active'),
    hasCartUserId: has('carts', 'user_id'),
    hasCartNullableRetailer: nullable('carts', 'retailer_id'),
    hasSalesCustomerUserId: has('sales', 'customer_user_id'),
    hasSalesDeliveryRateApplied: has('sales', 'delivery_rate_applied'),
    hasSalesStockDeductedAt: has('sales', 'stock_deducted_at'),
    hasSalesDeliveryDetailsConfirmed: has('sales', 'delivery_details_confirmed'),
    hasDeliveryDetailsConfirmed: has('deliveries', 'delivery_details_confirmed'),
    hasDeliveryDispatchedAt: has('deliveries', 'dispatched_at'),
    hasDeliveryRejectedAt: has('deliveries', 'rejected_at'),
    hasStockResUserId: has('stock_reservations', 'user_id'),
    hasStockResIsConfirmed: has('stock_reservations', 'is_confirmed'),
    hasPaymentUserId: has('payments', 'user_id'),
    hasReviewUserId: has('reviews', 'user_id'),
    hasCustomerAddressesTable: tables.has('customer_addresses'),
    hasOrderReturnsTable: tables.has('order_returns') && tables.has('order_return_items'),
    hasOrderStatusHistoryTable: tables.has('order_status_history'),
  };
}

async function getDeliveryRateSchemaFlags(execFn) {
  return getOrderSchemaFlags(execFn);
}

async function getConstraintSupport(execFn) {
  try {
    const { rows } = await execFn(
      `SELECT conname, pg_get_constraintdef(oid) AS def
       FROM pg_constraint
       WHERE conname IN ('deliveries_status_check', 'stock_movements_movement_type_check', 'sales_order_review_status_check')`
    );
    const byName = new Map(rows.map((r) => [r.conname, String(r.def || '')]));
    const delivDef = byName.get('deliveries_status_check') || '';
    const moveDef = byName.get('stock_movements_movement_type_check') || '';
    return {
      supportsDispatchedStatus: delivDef.includes("'dispatched'"),
      supportsRejectedStatus: delivDef.includes("'rejected'"),
      supportsReturnMovementTypes: moveDef.includes("'return_restock'"),
    };
  } catch {
    return {
      supportsDispatchedStatus: false,
      supportsRejectedStatus: false,
      supportsReturnMovementTypes: false,
    };
  }
}

module.exports = {
  getOrderSchemaFlags,
  getDeliveryRateSchemaFlags,
  getConstraintSupport,
};
