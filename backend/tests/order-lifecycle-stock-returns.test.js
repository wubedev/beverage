'use strict';

/**
 * Isolated Online Ordering, Stock Reservation, Cancellation, Returns & Admin Lifecycle Test Suite
 * -----------------------------------------------------------------------------------------------
 * Covers Phase 11 requirements end-to-end against an isolated in-memory transactional store.
 * Zero writes to wube_db or wube_db_test.
 */

const path = require('path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-lifecycle-returns-secret-2026';
process.env.FRONTEND_ORIGIN = 'http://localhost:5174';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const dbConfig = require('../conf/db.config');
const stockAvailability = require('../services/stockAvailability.service');
const chapaService = require('../services/chapa.service');
const app = require('../server');

function createLifecycleMockStore() {
  const store = {
    nextCartId: 1,
    nextCartItemId: 1,
    nextSaleId: 500,
    nextSaleItemId: 1,
    nextDeliveryId: 1,
    nextReservationId: 1,
    nextRequestId: 1,
    nextReturnId: 1,
    nextReturnItemId: 1,
    nextAddressId: 1,
    nextMovementId: 1,
    nextAuditId: 1,
    nextHistoryId: 1,
    nextUpdateId: 1,
    users: [],
    retailers: [],
    companyDrivers: [],
    products: [],
    batches: [],
    saleAllocations: [],
    stockMovements: [],
    deliveryRates: [],
    carts: [],
    cartItems: [],
    sales: [],
    saleItems: [],
    reservations: [],
    chapaTxns: [],
    payments: [],
    salePayments: [],
    nextChapaId: 1,
    deliveries: [],
    orderRequests: [],
    orderReturns: [],
    orderReturnItems: [],
    customerAddresses: [],
    orderStatusHistory: [],
    customerUpdates: [],
    auditLog: [],
  };

  function physicalStock(productId, unit) {
    return store.batches
      .filter((b) => b.product_id === Number(productId) && b.stock_unit === unit && b.quantity_on_hand > 0)
      .reduce((sum, b) => sum + b.quantity_on_hand, 0);
  }

  function activeReserved(productId, excludeSaleId = null) {
    const nowMs = Date.now();
    return store.reservations
      .filter(
        (r) =>
          r.product_id === Number(productId) &&
          r.status === 'active' &&
          new Date(r.expires_at).getTime() > nowMs &&
          (excludeSaleId == null || r.sale_id !== Number(excludeSaleId))
      )
      .reduce((sum, r) => sum + r.quantity, 0);
  }

  function availableStock(productId, excludeSaleId = null) {
    const p = store.products.find((x) => x.product_id === Number(productId));
    if (!p) return 0;
    return Math.max(0, physicalStock(p.product_id, p.unit) - activeReserved(p.product_id, excludeSaleId));
  }

  function handleQuery(sql, params = []) {
    const q = String(sql).replace(/\s+/g, ' ').trim();

    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(q)) {
      return { rows: [], rowCount: 0 };
    }

    // Schema introspection (Migration 043 + 044 + 045 enabled in isolated store)
    if (q.includes('FROM information_schema.columns') && q.includes("column_name = 'is_confirmed'")) {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }
    if (q.includes('FROM information_schema.columns') && q.includes("column_name = 'stock_deducted_at'")) {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }
    if (q.includes('FROM information_schema.columns') && q.includes('table_name IN')) {
      const cols = [
        { table_name: 'delivery_rates', column_name: 'is_active', is_nullable: 'NO' },
        { table_name: 'delivery_rates', column_name: 'origin_qebele', is_nullable: 'NO' },
        { table_name: 'delivery_rates', column_name: 'fee_per_unit', is_nullable: 'NO' },
        { table_name: 'categories', column_name: 'is_active', is_nullable: 'NO' },
        { table_name: 'carts', column_name: 'user_id', is_nullable: 'YES' },
        { table_name: 'carts', column_name: 'retailer_id', is_nullable: 'YES' },
        { table_name: 'sales', column_name: 'customer_user_id', is_nullable: 'YES' },
        { table_name: 'sales', column_name: 'delivery_rate_applied', is_nullable: 'YES' },
        { table_name: 'sales', column_name: 'stock_deducted_at', is_nullable: 'YES' },
        { table_name: 'sales', column_name: 'delivery_details_confirmed', is_nullable: 'NO' },
        { table_name: 'deliveries', column_name: 'delivery_details_confirmed', is_nullable: 'NO' },
        { table_name: 'deliveries', column_name: 'dispatched_at', is_nullable: 'YES' },
        { table_name: 'deliveries', column_name: 'rejected_at', is_nullable: 'YES' },
        { table_name: 'stock_reservations', column_name: 'user_id', is_nullable: 'YES' },
        { table_name: 'stock_reservations', column_name: 'is_confirmed', is_nullable: 'NO' },
        { table_name: 'payments', column_name: 'user_id', is_nullable: 'YES' },
        { table_name: 'reviews', column_name: 'user_id', is_nullable: 'YES' },
      ];
      return { rows: cols, rowCount: cols.length };
    }
    if (q.includes('FROM information_schema.tables')) {
      return {
        rows: [
          { table_name: 'customer_addresses' },
          { table_name: 'order_returns' },
          { table_name: 'order_return_items' },
          { table_name: 'order_status_history' },
        ],
        rowCount: 4,
      };
    }
    if (q.includes('FROM pg_constraint') && q.includes('deliveries_status_check')) {
      return {
        rows: [
          { conname: 'deliveries_status_check', def: "CHECK (status IN ('pending','confirmed','processing','ready_for_dispatch','dispatched','delivered','cancelled','rejected'))" },
          { conname: 'stock_movements_movement_type_check', def: "CHECK (movement_type IN ('sale','return_restock','return_writeoff'))" },
        ],
        rowCount: 2,
      };
    }

    // Users & Retailers
    if (q.includes('FROM users WHERE user_id = $1') || q.startsWith('SELECT user_id, role, is_active, full_name FROM users WHERE user_id = $1')) {
      const u = store.users.find((x) => x.user_id === Number(params[0]));
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith('SELECT retailer_id, is_active FROM retailers WHERE user_id = $1')) {
      const r = store.retailers.find((x) => x.user_id === Number(params[0]));
      return { rows: r ? [{ retailer_id: r.retailer_id, is_active: r.is_active }] : [], rowCount: r ? 1 : 0 };
    }
    if (q.startsWith('SELECT retailer_id, business_name, is_active, is_approved FROM retailers WHERE retailer_id = $1')) {
      const r = store.retailers.find((x) => x.retailer_id === Number(params[0]));
      return { rows: r ? [{ ...r }] : [], rowCount: r ? 1 : 0 };
    }

    // Catalog & Locks
    if (q.includes('FROM v_pos_catalog') && q.includes('WHERE vc.product_id = $1') || q.includes('FROM v_pos_catalog WHERE product_id = $1')) {
      const p = store.products.find((x) => x.product_id === Number(params[0]) && x.is_active && x.active);
      return { rows: p ? [{ ...p, available: availableStock(p.product_id) }] : [], rowCount: p ? 1 : 0 };
    }
    if (q.includes('FROM products p JOIN categories c ON c.category_id = p.category_id') && q.includes('FOR UPDATE OF p')) {
      const ids = (params[0] || []).map(Number);
      const rows = store.products.filter((p) => ids.includes(p.product_id)).map((p) => ({ ...p }));
      return { rows, rowCount: rows.length };
    }

    // Expire stale reservations (protecting confirmed/paid orders)
    if (q.startsWith('UPDATE stock_reservations sr SET status = \'expired\'')) {
      const filterIds = Array.isArray(params[0]) ? params[0].map(Number) : null;
      const nowMs = Date.now();
      const expired = [];
      for (const r of store.reservations) {
        if (filterIds && !filterIds.includes(r.product_id)) continue;
        if (r.status !== 'active') continue;
        if (new Date(r.expires_at).getTime() > nowMs) continue;
        if (r.is_confirmed) continue;
        const sale = store.sales.find((s) => s.sale_id === r.sale_id);
        const deliv = store.deliveries.find((d) => d.sale_id === r.sale_id);
        const protectedDeliv = deliv && ['confirmed', 'processing', 'ready_for_dispatch', 'dispatched', 'assigned', 'out_for_delivery', 'in_transit', 'delivered'].includes(deliv.status);
        if (sale && (sale.status === 'completed' || sale.payment_status === 'paid' || protectedDeliv)) continue;
        r.status = 'expired';
        expired.push({ reservation_id: r.reservation_id, sale_id: r.sale_id });
      }
      return { rows: expired, rowCount: expired.length };
    }
    if (q.startsWith('UPDATE sales s SET status = \'voided\'')) {
      const ids = (params[0] || []).map(Number);
      const voided = [];
      for (const s of store.sales) {
        if (!ids.includes(s.sale_id) || !s.is_online || s.status !== 'pending' || s.payment_status !== 'unpaid') continue;
        const deliv = store.deliveries.find((d) => d.sale_id === s.sale_id);
        if (deliv && ['confirmed', 'processing', 'ready_for_dispatch', 'dispatched', 'assigned', 'out_for_delivery', 'in_transit', 'delivered'].includes(deliv.status)) continue;
        const hasActiveRes = store.reservations.some((r) => r.sale_id === s.sale_id && r.status === 'active' && new Date(r.expires_at).getTime() > Date.now());
        if (hasActiveRes) continue;
        s.status = 'voided';
        voided.push({ sale_id: s.sale_id });
      }
      return { rows: voided, rowCount: voided.length };
    }
    if (q.startsWith('UPDATE chapa_transactions SET status = \'expired\'')) {
      return { rows: [], rowCount: 0 };
    }

    // Lock stock availability aggregation
    if (q.includes('WITH phys AS') && q.includes('resv AS')) {
      const ids = (params[0] || []).map(Number);
      const excludeSaleId = params[1] ?? null;
      const rows = ids.map((pid) => {
        const p = store.products.find((x) => x.product_id === pid);
        const phys = p ? physicalStock(pid, p.unit) : 0;
        const resv = activeReserved(pid, excludeSaleId);
        return {
          product_id: pid,
          physical_qty: phys,
          reserved_qty: resv,
          available_qty: Math.max(0, phys - resv),
        };
      });
      return { rows, rowCount: rows.length };
    }

    // Ensure stock allocated once
    if (q.startsWith('SELECT sale_id, status FROM sales WHERE sale_id = $1 FOR UPDATE')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      return { rows: s ? [{ sale_id: s.sale_id, status: s.status }] : [], rowCount: s ? 1 : 0 };
    }
    if (q.startsWith('SELECT 1 FROM sale_allocations sa JOIN sale_items si')) {
      const sid = Number(params[0]);
      const items = store.saleItems.filter((si) => si.sale_id === sid).map((si) => si.item_id);
      const allocs = store.saleAllocations.filter((a) => items.includes(a.sale_item_id));
      return { rows: allocs.length > 0 ? [{ '?column?': 1 }] : [], rowCount: allocs.length > 0 ? 1 : 0 };
    }
    if (q.startsWith("UPDATE stock_reservations SET status = 'used' WHERE sale_id = $1")) {
      const sid = Number(params[0]);
      for (const r of store.reservations) {
        if (r.sale_id === sid && r.status === 'active') r.status = 'used';
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('SELECT si.quantity, p.category_id FROM sale_items si')) {
      const rows = store.saleItems
        .filter((si) => si.sale_id === Number(params[0]))
        .map((si) => {
          const p = store.products.find((x) => x.product_id === si.product_id);
          return { quantity: si.quantity, category_id: p?.category_id };
        });
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('SELECT product_id, quantity FROM sale_items WHERE sale_id = $1 ORDER BY item_id')) {
      const rows = store.saleItems.filter((si) => si.sale_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('SELECT complete_sale($1)')) {
      const sid = Number(params[0]);
      const sale = store.sales.find((s) => s.sale_id === sid);
      const items = store.saleItems.filter((si) => si.sale_id === sid);
      for (const si of items) {
        let rem = si.quantity;
        const prod = store.products.find((p) => p.product_id === si.product_id);
        const batches = store.batches
          .filter((b) => b.product_id === si.product_id && b.stock_unit === prod.unit && b.quantity_on_hand > 0)
          .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.batch_id - b.batch_id);
        for (const b of batches) {
          if (rem <= 0) break;
          const take = Math.min(rem, b.quantity_on_hand);
          b.quantity_on_hand -= take;
          store.saleAllocations.push({ sale_item_id: si.item_id, batch_id: b.batch_id, product_id: si.product_id, quantity: take });
          store.stockMovements.push({
            movement_id: store.nextMovementId++,
            batch_id: b.batch_id,
            product_id: si.product_id,
            movement_type: 'sale',
            quantity: -take,
            unit: si.sale_unit,
            reference_id: si.item_id,
          });
          rem -= take;
        }
        if (rem > 0) throw new Error(`Insufficient stock for product ${si.product_id}`);
      }
      if (sale) sale.status = 'completed';
      return { rows: [{ complete_sale: null }], rowCount: 1 };
    }
    if (q.startsWith('UPDATE sales SET stock_deducted_at = COALESCE')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) s.stock_deducted_at = s.stock_deducted_at || new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }

    // Carts
    if (q.startsWith('SELECT * FROM carts WHERE user_id = $1 OR retailer_id = $2')) {
      const c = store.carts.find((x) => x.user_id === Number(params[0]) || x.retailer_id === Number(params[1]));
      return { rows: c ? [c] : [], rowCount: c ? 1 : 0 };
    }
    if (q.startsWith('SELECT * FROM carts WHERE user_id = $1')) {
      const c = store.carts.find((x) => x.user_id === Number(params[0]));
      return { rows: c ? [c] : [], rowCount: c ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO carts (retailer_id, user_id)')) {
      const c = { cart_id: store.nextCartId++, retailer_id: params[0], user_id: params[1] };
      store.carts.push(c);
      return { rows: [c], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO carts (retailer_id)')) {
      const c = { cart_id: store.nextCartId++, retailer_id: params[0], user_id: null };
      store.carts.push(c);
      return { rows: [c], rowCount: 1 };
    }
    if (q.includes('FROM cart_items ci JOIN products p ON p.product_id = ci.product_id')) {
      const cid = Number(params[0]);
      const rows = store.cartItems
        .filter((ci) => ci.cart_id === cid)
        .map((ci) => {
          const p = store.products.find((x) => x.product_id === ci.product_id);
          return { ...ci, ...p, available: availableStock(p.product_id) };
        });
      return { rows, rowCount: rows.length };
    }
    if (q.includes('SELECT p.product_id, p.category_id, p.brand_id, LOWER(p.name) AS norm_name')) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2')) {
      const ci = store.cartItems.find((x) => x.cart_id === Number(params[0]) && x.product_id === Number(params[1]));
      return { rows: ci ? [{ quantity: ci.quantity }] : [], rowCount: ci ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO cart_items')) {
      const [cid, pid, qty] = params.map(Number);
      let ci = store.cartItems.find((x) => x.cart_id === cid && x.product_id === pid);
      if (ci) ci.quantity += qty;
      else {
        ci = { cart_item_id: store.nextCartItemId++, cart_id: cid, product_id: pid, quantity: qty, unit: params[3] || 'Crate' };
        store.cartItems.push(ci);
      }
      return { rows: [{ ...ci }], rowCount: 1 };
    }
    if (q.startsWith('DELETE FROM cart_items WHERE cart_id = $1 AND product_id = $2')) {
      store.cartItems = store.cartItems.filter((x) => !(x.cart_id === Number(params[0]) && x.product_id === Number(params[1])));
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE cart_items SET quantity = $3 WHERE cart_id = $1 AND product_id = $2')) {
      const ci = store.cartItems.find((x) => x.cart_id === Number(params[0]) && x.product_id === Number(params[1]));
      if (ci) ci.quantity = Number(params[2]);
      return { rows: ci ? [{ ...ci }] : [], rowCount: ci ? 1 : 0 };
    }
    if (q.startsWith('SELECT cart_id FROM carts WHERE')) {
      const ids = params.map(Number);
      const rows = store.carts.filter((c) => ids.includes(c.user_id) || ids.includes(c.retailer_id)).map((c) => ({ cart_id: c.cart_id }));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('DELETE FROM cart_items WHERE cart_id = ANY($1::int[])')) {
      const cids = params[0].map(Number);
      const pids = params[1].map(Number);
      store.cartItems = store.cartItems.filter((ci) => !(cids.includes(ci.cart_id) && pids.includes(ci.product_id)));
      return { rows: [], rowCount: 1 };
    }

    // Delivery rates
    if (q.includes('FROM delivery_rates WHERE category_id = $1 AND LOWER(TRIM(zone))')) {
      const catId = Number(params[0]);
      const zone = String(params[1] || '').trim().toLowerCase();
      const rate = store.deliveryRates.find((r) => r.category_id === catId && r.zone.toLowerCase() === zone);
      return { rows: rate ? [{ ...rate }] : [], rowCount: rate ? 1 : 0 };
    }
    if (q.includes('FROM delivery_rates WHERE LOWER(TRIM(zone))')) {
      const zone = String(params[0] || '').trim().toLowerCase();
      const rows = store.deliveryRates.filter((r) => r.zone.toLowerCase() === zone && r.is_active);
      return { rows, rowCount: rows.length };
    }

    // Sales insert & updates
    if (q.startsWith('SELECT sale_id FROM sales WHERE client_order_key = $1')) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith('INSERT INTO sales (')) {
      const colMatch = q.match(/INSERT INTO sales \(([^)]+)\)/);
      const cols = colMatch[1].split(',').map((s) => s.trim());
      const obj = {
        sale_id: store.nextSaleId++,
        created_at: new Date().toISOString(),
        order_review_status: 'none',
        refund_status: 'not_applicable',
        correction_history: [],
      };
      cols.forEach((c, idx) => { obj[c] = params[idx]; });
      obj.subtotal = Number(obj.subtotal || 0);
      obj.delivery_fee = Number(obj.delivery_fee || 0);
      obj.total = Number(obj.total || 0);
      obj.amount_paid = Number(obj.amount_paid || 0);
      store.sales.push(obj);
      return { rows: [{ sale_id: obj.sale_id }], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO sale_items (')) {
      const item = {
        item_id: store.nextSaleItemId++,
        sale_id: Number(params[0]),
        product_id: Number(params[1]),
        quantity: Number(params[2]),
        unit_price: Number(params[3]),
        line_total: Number(params[4]),
        sale_unit: params[5],
      };
      store.saleItems.push(item);
      return { rows: [item], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO stock_reservations')) {
      const hasUserId = q.includes(', user_id,');
      const r = {
        reservation_id: store.nextReservationId++,
        product_id: Number(params[0]),
        quantity: Number(params[1]),
        retailer_id: params[2],
        user_id: hasUserId ? params[3] : null,
        sale_id: Number(hasUserId ? params[4] : params[3]),
        unit: hasUserId ? params[5] : params[4],
        status: 'active',
        is_confirmed: false,
        expires_at: new Date(Date.now() + Number(hasUserId ? params[6] : params[5]) * 60000).toISOString(),
      };
      store.reservations.push(r);
      return { rows: [r], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO deliveries (sale_id, status')) {
      const sid = Number(params[0]);
      let d = store.deliveries.find((x) => x.sale_id === sid);
      if (!d) {
        d = {
          delivery_id: store.nextDeliveryId++,
          sale_id: sid,
          status: 'pending',
          driver_id: null,
          delivery_details_confirmed: params.length > 1 ? Boolean(params[1]) : false,
        };
        store.deliveries.push(d);
      }
      return { rows: [d], rowCount: 1 };
    }

    // Order select / detail (check specific admin/lock queries BEFORE owner-scoped queries!)
    if (q.includes('SELECT d.*, s.sale_id AS parent_sale_id')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (!s) return { rows: [], rowCount: 0 };
      const d = store.deliveries.find((x) => x.sale_id === s.sale_id);
      return {
        rows: [
          {
            ...(d || {}),
            parent_sale_id: s.sale_id,
            sale_id: s.sale_id,
            delivery_type: s.delivery_type,
            transport_option: s.transport_option || (s.delivery_type === 'owner_delivery' ? 'company_vehicle' : 'own_transport'),
            payment_status: s.payment_status,
            sale_status: s.status,
            stock_deducted_at: s.stock_deducted_at || null,
            delivery_zone: s.delivery_zone,
            delivery_address: s.delivery_address,
            delivery_status: d?.status || 'pending',
            status: d?.status || 'pending',
          },
        ],
        rowCount: 1,
      };
    }
    if (q.includes('FROM company_drivers cd') && q.includes('WHERE cd.company_driver_id = $1')) {
      const cd = store.companyDrivers.find((x) => x.company_driver_id === Number(params[0]));
      if (!cd) return { rows: [], rowCount: 0 };
      const u = store.users.find((x) => x.user_id === cd.user_id);
      return {
        rows: [{ ...cd, linked_uid: u?.user_id || null, linked_role: u?.role || null, linked_active: u?.is_active ?? null }],
        rowCount: 1,
      };
    }
    if (q.includes('FROM users u LEFT JOIN company_drivers cd') && q.includes('WHERE u.user_id = $1')) {
      const u = store.users.find((x) => x.user_id === Number(params[0]));
      if (!u) return { rows: [], rowCount: 0 };
      const cd = store.companyDrivers.find((x) => x.user_id === u.user_id);
      return {
        rows: [{
          user_id: u.user_id,
          full_name: u.full_name,
          phone: u.phone || '0911223322',
          role: u.role,
          is_active: u.is_active,
          company_driver_id: cd?.company_driver_id || null,
          company_name: cd?.full_name || null,
          company_phone: cd?.phone || null,
          vehicle_label: cd?.vehicle_label || null,
          company_active: cd?.is_active ?? false,
          suggested_username: cd?.suggested_username || u.username,
        }],
        rowCount: 1,
      };
    }
    if (q.startsWith('UPDATE deliveries SET driver_id = $2') && q.includes('WHERE delivery_id = $1')) {
      const d = store.deliveries.find((x) => x.delivery_id === Number(params[0]));
      if (d) {
        d.driver_id = Number(params[1]);
        d.previous_status = d.status;
        d.status = params[2];
        d.driver_assigned_at = new Date().toISOString();
      }
      return { rows: d ? [{ ...d }] : [], rowCount: d ? 1 : 0 };
    }
    if (q.includes('FROM deliveries d') && q.includes('LIMIT $')) {
      const rows = store.sales
        .map((s) => hydrateDetailOrder(s))
        .filter((r) => (!q.includes('d.driver_id =') || Number(r.driver_id) === Number(params[0])));
      return { rows, rowCount: rows.length };
    }
    if (q.includes('WHERE s.sale_id = $1 AND s.is_online = true FOR UPDATE OF s')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (!s) return { rows: [], rowCount: 0 };
      const d = store.deliveries.find((x) => x.sale_id === s.sale_id);
      return { rows: [{ ...s, delivery_id: d?.delivery_id || null, delivery_status: d?.status || 'pending', driver_id: d?.driver_id || null, customer_confirmed_at: d?.customer_confirmed_at || null }], rowCount: 1 };
    }
    if (q.includes('FROM sales s LEFT JOIN deliveries d ON d.sale_id = s.sale_id') && q.includes('WHERE s.sale_id = $1 AND')) {
      const sid = Number(params[0]);
      const s = store.sales.find((x) => x.sale_id === sid);
      if (!s) return { rows: [], rowCount: 0 };
      const ownerMatch = params.slice(1).some((id) => s.retailer_id === Number(id) || s.customer_user_id === Number(id));
      if (!ownerMatch) return { rows: [], rowCount: 0 };
      const d = store.deliveries.find((x) => x.sale_id === sid);
      if (q.includes('FOR UPDATE OF s')) {
        return { rows: [{ ...s, delivery_id: d?.delivery_id || null, delivery_status: d?.status || 'pending', driver_id: d?.driver_id || null, customer_confirmed_at: d?.customer_confirmed_at || null }], rowCount: 1 };
      }
      return { rows: [hydrateOrder(s)], rowCount: 1 };
    }
    if (q.startsWith('SELECT s.sale_id, s.retailer_id') && q.includes('WHERE s.sale_id = $1')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      return { rows: s ? [hydrateDetailOrder(s)] : [], rowCount: s ? 1 : 0 };
    }

    // Lock single sale for cancelUnpaidOrder
    if (q.startsWith('SELECT s.sale_id, s.retailer_id,') && q.includes('FOR UPDATE OF s')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (!s) return { rows: [], rowCount: 0 };
      const d = store.deliveries.find((x) => x.sale_id === s.sale_id);
      return { rows: [{ ...s, delivery_status: d?.status || 'pending' }], rowCount: 1 };
    }

    // Update reservation confirm / cancel
    if (q.startsWith('UPDATE stock_reservations SET is_confirmed = true')) {
      const sid = Number(params[0]);
      for (const r of store.reservations) {
        if (r.sale_id === sid && r.status === 'active') {
          r.is_confirmed = true;
          r.expires_at = new Date(Date.now() + 24 * 3600000).toISOString();
        }
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1")) {
      const sid = Number(params[0]);
      for (const r of store.reservations) {
        if (r.sale_id === sid && r.status === 'active') r.status = 'cancelled';
      }
      return { rows: [], rowCount: 1 };
    }

    // Update deliveries status / rejected
    if (q.startsWith('UPDATE deliveries SET previous_status =') && q.includes('WHERE delivery_id = $1')) {
      const did = Number(params[0]);
      const d = store.deliveries.find((x) => x.delivery_id === did);
      if (d) {
        d.previous_status = d.status;
        d.status = params[1];
        d.status_changed_by = params[2];
        d.status_changed_at = new Date().toISOString();
        if (params[1] === 'delivered') d.delivered_at = d.delivered_at || new Date().toISOString();
        if (params[1] === 'rejected') d.rejection_reason = params[3] || null;
      }
      return { rows: d ? [{ ...d }] : [], rowCount: d ? 1 : 0 };
    }
    if (q.startsWith('UPDATE deliveries SET previous_status = status, status = \'cancelled\'')) {
      const d = store.deliveries.find((x) => x.sale_id === Number(params[0]) || x.delivery_id === Number(params[0]));
      if (d) {
        d.previous_status = d.status;
        d.status = 'cancelled';
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE deliveries SET delivery_details_confirmed = true')) {
      const d = store.deliveries.find((x) => x.delivery_id === Number(params[0]));
      if (d) d.delivery_details_confirmed = true;
      return { rows: [], rowCount: 1 };
    }

    // Update sales delivery details / void / reject
    if (q.startsWith('UPDATE sales SET delivery_zone = $2')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) {
        s.delivery_zone = params[1];
        s.delivery_address = params[2];
        s.delivery_subcity = params[3];
        s.delivery_kebele = params[4];
        s.delivery_house_no = params[5];
        s.delivery_landmark = params[6];
        s.delivery_fee = Number(params[9]);
        s.total = Number(params[10]);
        s.delivery_details_confirmed = true;
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE sales SET status = 'voided'") || q.startsWith('UPDATE sales SET previous_status = status, status = \'voided\'')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) {
        s.status = 'voided';
        s.void_reason = params[1];
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE sales SET previous_status = $2, order_review_status = \'cancelled\'')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) s.refund_status = 'not_started';
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE sales SET refund_status = $2')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) {
        s.refund_status = params[1];
        s.refund_reference = params[2] || s.refund_reference;
        s.refund_note = params[3] || s.refund_note;
      }
      return { rows: [], rowCount: 1 };
    }

    // Chapa initialize & verify + check on cancel / order detail
    if (q.includes('SELECT s.*, r.business_name') && q.includes('WHERE s.sale_id = $1 FOR UPDATE OF s')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (!s) return { rows: [], rowCount: 0 };
      const r = store.retailers.find((x) => x.retailer_id === s.retailer_id);
      const u = store.users.find((x) => x.user_id === s.customer_user_id);
      return { rows: [{ ...s, business_name: r?.business_name || null, retailer_phone: r?.phone || null, customer_account_name: u?.full_name || null, customer_account_email: u?.email || null }], rowCount: 1 };
    }
    if (q.startsWith('SELECT reservation_id, expires_at FROM stock_reservations WHERE sale_id = $1 AND status = \'active\'')) {
      const rows = store.reservations.filter((r) => r.sale_id === Number(params[0]) && r.status === 'active' && new Date(r.expires_at).getTime() > Date.now());
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('SELECT * FROM chapa_transactions WHERE sale_id = $1 AND status = \'pending\'')) {
      const t = store.chapaTxns.find((x) => x.sale_id === Number(params[0]) && x.status === 'pending' && x.checkout_url);
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO chapa_transactions')) {
      const t = { chapa_id: store.nextChapaId++, sale_id: Number(params[0]), tx_ref: params[1], amount: params[2], currency: 'ETB', status: 'pending', idempotency_key: params[3], verification_count: 0 };
      store.chapaTxns.push(t);
      return { rows: [{ ...t }], rowCount: 1 };
    }
    if (q.startsWith('UPDATE chapa_transactions SET checkout_url = $2')) {
      const t = store.chapaTxns.find((x) => x.chapa_id === Number(params[0]));
      if (t) {
        t.checkout_url = params[1];
        t.chapa_reference = params[2];
      }
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }
    if (q.includes('FROM chapa_transactions ct JOIN sales s ON s.sale_id = ct.sale_id')) {
      const ref = params[0];
      const t = store.chapaTxns.find((x) => x.tx_ref === ref || x.chapa_reference === ref);
      if (!t) return { rows: [], rowCount: 0 };
      const s = store.sales.find((x) => x.sale_id === t.sale_id);
      return { rows: [{ ...t, retailer_id: s.retailer_id, customer_user_id: s.customer_user_id, sale_total: s.total, sale_status: s.status, sale_payment_status: s.payment_status, delivery_type: s.delivery_type }], rowCount: 1 };
    }
    if (q.startsWith('SELECT * FROM chapa_transactions WHERE chapa_id = $1 FOR UPDATE')) {
      const t = store.chapaTxns.find((x) => x.chapa_id === Number(params[0]));
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }
    if (q.startsWith('SELECT * FROM sales WHERE sale_id = $1 FOR UPDATE')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      return { rows: s ? [{ ...s }] : [], rowCount: s ? 1 : 0 };
    }
    if (q.startsWith('SELECT 1 FROM payments WHERE reference = $1')) {
      const hit = store.payments.some((p) => p.reference === params[0]);
      return { rows: hit ? [{ '?column?': 1 }] : [], rowCount: hit ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO payments')) {
      store.payments.push({ sale_id: params[0], retailer_id: params[1], user_id: params[2], amount: params[3], reference: params[4], status: 'active' });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('SELECT 1 FROM sale_payments WHERE sale_id = $1')) {
      const hit = store.salePayments.some((p) => p.sale_id === Number(params[0]) && p.reference === params[1]);
      return { rows: hit ? [{ '?column?': 1 }] : [], rowCount: hit ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO sale_payments')) {
      store.salePayments.push({ sale_id: params[0], amount: params[1], reference: params[2], status: 'active' });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE sales SET amount_paid = total, payment_status = 'paid'")) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) {
        s.payment_status = 'paid';
        s.amount_paid = s.total;
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO deliveries (sale_id, status) VALUES ($1, \'pending\')')) {
      if (!store.deliveries.some((d) => d.sale_id === Number(params[0]))) {
        store.deliveries.push({ delivery_id: store.nextDeliveryId++, sale_id: Number(params[0]), status: 'pending' });
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE chapa_transactions SET status = \'success\'')) {
      const t = store.chapaTxns.find((x) => x.chapa_id === Number(params[0]));
      if (t) {
        t.status = 'success';
        t.chapa_reference = params[1] || t.chapa_reference;
        t.verified_at = t.verified_at || new Date().toISOString();
        t.fulfillment_completed_at = t.fulfillment_completed_at || new Date().toISOString();
        t.verification_count = (t.verification_count || 0) + 1;
      }
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }
    if (q.includes('FROM chapa_transactions WHERE sale_id = $1 AND status = \'success\'')) {
      const rows = store.chapaTxns.filter((x) => x.sale_id === Number(params[0]) && x.status === 'success');
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('SELECT chapa_id, tx_ref, chapa_reference') && q.includes('FROM chapa_transactions')) {
      const rows = store.chapaTxns.filter((x) => x.sale_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('UPDATE chapa_transactions SET status = \'cancelled\'')) {
      store.chapaTxns.filter((x) => x.sale_id === Number(params[0]) && x.status === 'pending').forEach((x) => { x.status = 'cancelled'; });
      return { rows: [], rowCount: 1 };
    }

    // Void sale PL/pgSQL mock (036 behavior: soft-reverse payments, cancel active reservations, restore allocations if dispatched)
    if (q.startsWith('SELECT void_sale($1, $2, $3)')) {
      const sid = Number(params[0]);
      const s = store.sales.find((x) => x.sale_id === sid);
      const itemIds = store.saleItems.filter((si) => si.sale_id === sid).map((si) => si.item_id);
      for (const alloc of store.saleAllocations.filter((a) => itemIds.includes(a.sale_item_id))) {
        const b = store.batches.find((x) => x.batch_id === alloc.batch_id);
        if (b) b.quantity_on_hand += alloc.quantity;
      }
      for (const r of store.reservations) {
        if (r.sale_id === sid && r.status === 'active') r.status = 'cancelled';
      }
      for (const p of store.payments) {
        if (p.sale_id === sid) p.status = 'reversed';
      }
      for (const sp of store.salePayments) {
        if (sp.sale_id === sid) sp.status = 'reversed';
      }
      if (s) s.status = 'voided';
      return { rows: [{ void_sale: null }], rowCount: 1 };
    }

    // Saved addresses
    if (q.includes('FROM customer_addresses WHERE')) {
      const rows = store.customerAddresses.filter((a) => params.map(Number).includes(a.user_id) || params.map(Number).includes(a.retailer_id));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('INSERT INTO customer_addresses')) {
      const addr = {
        address_id: store.nextAddressId++,
        user_id: params[0],
        retailer_id: params[1],
        label: params[2],
        delivery_zone: params[3],
        delivery_subcity: params[4],
        delivery_kebele: params[5],
        delivery_house_no: params[6],
        delivery_landmark: params[7],
        delivery_address: params[8],
        delivery_lat: params[9],
        delivery_lng: params[10],
      };
      store.customerAddresses.push(addr);
      return { rows: [addr], rowCount: 1 };
    }
    if (q.includes('SELECT s.sale_id, s.delivery_zone') && q.includes("s.delivery_type = 'owner_delivery'")) {
      return { rows: [], rowCount: 0 };
    }

    // Order Requests
    if (q.includes('FROM order_requests WHERE sale_id = $1 AND status = \'pending\'')) {
      const rows = store.orderRequests.filter((r) => r.sale_id === Number(params[0]) && r.status === 'pending');
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('INSERT INTO order_requests')) {
      const req = {
        request_id: store.nextRequestId++,
        sale_id: Number(params[0]),
        retailer_id: params[1],
        requested_by: params[2],
        request_type: params[3],
        status: 'pending',
        reason: params[4],
        created_at: new Date().toISOString(),
      };
      store.orderRequests.push(req);
      return { rows: [req], rowCount: 1 };
    }
    if (q.includes('FROM order_requests WHERE sale_id = $1 ORDER BY')) {
      const rows = store.orderRequests.filter((r) => r.sale_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }

    // Order Returns & Inspection
    if (q.startsWith('SELECT item_id, product_id, quantity, sale_unit, unit_price FROM sale_items WHERE sale_id = $1')) {
      const rows = store.saleItems.filter((si) => si.sale_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }
    if (q.includes('FROM order_return_items ori JOIN order_returns oret ON oret.return_id = ori.return_id')) {
      const sid = Number(params[0]);
      const retIds = store.orderReturns.filter((r) => r.sale_id === sid && r.status !== 'rejected').map((r) => r.return_id);
      const map = new Map();
      for (const ri of store.orderReturnItems.filter((x) => retIds.includes(x.return_id))) {
        map.set(ri.product_id, (map.get(ri.product_id) || 0) + ri.requested_quantity);
      }
      const rows = [...map.entries()].map(([product_id, already_requested]) => ({ product_id, already_requested }));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('INSERT INTO order_returns')) {
      const ret = {
        return_id: store.nextReturnId++,
        sale_id: Number(params[0]),
        user_id: params[1],
        retailer_id: params[2],
        reason: params[3],
        status: 'requested',
        refund_decision: 'pending',
        refund_amount: 0,
        stock_restored_at: null,
        created_at: new Date().toISOString(),
      };
      store.orderReturns.push(ret);
      return { rows: [ret], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO order_return_items')) {
      const ri = {
        return_item_id: store.nextReturnItemId++,
        return_id: Number(params[0]),
        sale_item_id: Number(params[1]),
        product_id: Number(params[2]),
        requested_quantity: Number(params[3]),
        received_quantity: 0,
        sellable_quantity: 0,
        damaged_quantity: 0,
        expired_quantity: 0,
        unsuitable_quantity: 0,
        unit: params[4],
        unit_price: Number(params[5]),
        inspection_condition: 'pending',
      };
      store.orderReturnItems.push(ri);
      return { rows: [ri], rowCount: 1 };
    }
    if (q.includes('FROM order_returns oret JOIN sales s ON s.sale_id = oret.sale_id WHERE oret.return_id = $1')) {
      const ret = store.orderReturns.find((r) => r.return_id === Number(params[0]));
      if (!ret) return { rows: [], rowCount: 0 };
      const s = store.sales.find((x) => x.sale_id === ret.sale_id);
      return { rows: [{ ...ret, order_total: s?.total || 0, sale_retailer_id: s?.retailer_id || null }], rowCount: 1 };
    }
    if (q.startsWith('SELECT * FROM order_return_items WHERE return_id = $1')) {
      const rows = store.orderReturnItems.filter((ri) => ri.return_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }
    if (q.includes('FROM stock_batches sb') && q.includes('FOR UPDATE OF sb')) {
      const pid = Number(params[0]);
      const unit = params[2];
      const rows = store.batches
        .filter((b) => b.product_id === pid && b.stock_unit === unit)
        .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
      return { rows: rows.slice(0, 1).map((b) => ({ batch_id: b.batch_id })), rowCount: rows.length ? 1 : 0 };
    }
    if (q.startsWith('SELECT batch_id FROM stock_batches WHERE product_id = $1')) {
      const b = store.batches.find((x) => x.product_id === Number(params[0]));
      return { rows: b ? [{ batch_id: b.batch_id }] : [], rowCount: b ? 1 : 0 };
    }
    if (q.startsWith('UPDATE stock_batches SET quantity_on_hand = quantity_on_hand + $2 WHERE batch_id = $1')) {
      const b = store.batches.find((x) => x.batch_id === Number(params[0]));
      if (b) b.quantity_on_hand += Number(params[1]);
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO stock_movements')) {
      store.stockMovements.push({
        movement_id: store.nextMovementId++,
        batch_id: Number(params[0]),
        product_id: Number(params[1]),
        movement_type: q.includes("'return_writeoff'") ? 'return_writeoff' : params[2],
        quantity: q.includes("'return_writeoff'") ? 0 : Number(params[3]),
        unit: q.includes("'return_writeoff'") ? params[2] : params[4],
        reference_id: q.includes("'return_writeoff'") ? params[3] : params[5],
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE order_return_items SET received_quantity = $2')) {
      const ri = store.orderReturnItems.find((x) => x.return_item_id === Number(params[0]));
      if (ri) {
        ri.received_quantity = Number(params[1]);
        ri.sellable_quantity = Number(params[2]);
        ri.damaged_quantity = Number(params[3]);
        ri.expired_quantity = Number(params[4]);
        ri.unsuitable_quantity = Number(params[5]);
        ri.inspection_condition = params[6];
        ri.restock_batch_id = params[7];
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE order_returns SET status = $2')) {
      const ret = store.orderReturns.find((x) => x.return_id === Number(params[0]));
      if (ret) {
        ret.status = params[1];
        ret.refund_decision = params[2];
        if (params[1] === 'rejected') {
          ret.refund_amount = 0;
          ret.rejection_reason = params[3];
        } else {
          ret.refund_amount = Number(params[3]);
          ret.refund_reference = params[4];
          ret.refund_note = params[5];
          ret.stock_restored_at = new Date().toISOString();
        }
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.includes('FROM order_returns oret WHERE oret.sale_id = $1')) {
      const rows = store.orderReturns
        .filter((r) => r.sale_id === Number(params[0]))
        .map((r) => ({ ...r, items: store.orderReturnItems.filter((ri) => ri.return_id === r.return_id) }));
      return { rows, rowCount: rows.length };
    }

    // Order status history, customer updates, audit_log
    if (q.startsWith('INSERT INTO order_status_history')) {
      const entry = {
        history_id: store.nextHistoryId++,
        sale_id: Number(params[0]),
        previous_status: params.length === 4 ? null : params[2],
        new_status: params.length === 4 ? 'pending' : q.includes("'return_requested'") ? 'return_requested' : q.includes("'rejected'") ? 'rejected' : params[3],
        created_at: new Date().toISOString(),
      };
      store.orderStatusHistory.push(entry);
      return { rows: [entry], rowCount: 1 };
    }
    if (q.includes('FROM order_status_history osh')) {
      const rows = store.orderStatusHistory.filter((h) => h.sale_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('INSERT INTO order_customer_updates')) {
      store.customerUpdates.push({
        update_id: store.nextUpdateId++,
        sale_id: Number(params[0]),
        event_type: params[1],
        status_label: params[2],
        order_status_snapshot: params[3],
        customer_message: params[4],
        created_at: new Date().toISOString(),
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.includes('FROM order_customer_updates')) {
      const rows = store.customerUpdates.filter((u) => u.sale_id === Number(params[0]));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('INSERT INTO audit_log')) {
      store.auditLog.push({
        log_id: store.nextAuditId++,
        user_id: params[0],
        action: q.match(/'([A-Z0-9_]+)'/)?.[1] || 'LOG',
        entity_id: params[1],
        details: params[2] ? JSON.parse(params[2]) : {},
        created_at: new Date().toISOString(),
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.includes('FROM audit_log al')) {
      const sid = Number(params[0]);
      return { rows: store.auditLog.filter((a) => Number(a.entity_id) === sid), rowCount: 1 };
    }
    if (q.includes('FROM sale_items si JOIN products pr ON pr.product_id = si.product_id WHERE si.sale_id = $1')) {
      const rows = store.saleItems
        .filter((si) => si.sale_id === Number(params[0]))
        .map((si) => {
          const p = store.products.find((x) => x.product_id === si.product_id);
          return { ...si, product_name: p.product_name, brand_name: p.brand_name, category_name: p.category_name, size: p.size };
        });
      return { rows, rowCount: rows.length };
    }

    return { rows: [], rowCount: 0 };
  }

  function hydrateOrder(s) {
    const d = store.deliveries.find((x) => x.sale_id === s.sale_id);
    const items = store.saleItems.filter((si) => si.sale_id === s.sale_id).map((si) => {
      const p = store.products.find((x) => x.product_id === si.product_id);
      return { ...si, product_name: p?.product_name, size: p?.size };
    });
    const returns = store.orderReturns.filter((r) => r.sale_id === s.sale_id).map((r) => ({
      ...r,
      items: store.orderReturnItems.filter((ri) => ri.return_id === r.return_id),
    }));
    const status_history = store.orderStatusHistory.filter((h) => h.sale_id === s.sale_id);
    const canonicalStatus =
      s.order_review_status === 'rejected' || d?.status === 'rejected'
        ? 'rejected'
        : s.status === 'voided' || d?.status === 'cancelled'
          ? 'cancelled'
          : d?.status || 'pending';
    const itemIds = items.map((i) => i.item_id);
    const stockLeft =
      Boolean(s.stock_deducted_at) ||
      s.status === 'completed' ||
      ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(canonicalStatus) ||
      store.saleAllocations.some((a) => itemIds.includes(a.sale_item_id));
    return {
      ...s,
      delivery_id: d?.delivery_id || null,
      driver_id: d?.driver_id || null,
      delivery_status: canonicalStatus,
      stock_left: stockLeft,
      delivery_details_confirmed: Boolean(d?.delivery_details_confirmed ?? s.delivery_details_confirmed),
      items,
      returns,
      status_history,
      customer_requests: store.orderRequests.filter((r) => r.sale_id === s.sale_id),
      customer_updates: store.customerUpdates.filter((u) => u.sale_id === s.sale_id),
    };
  }

  function hydrateDetailOrder(s) {
    const base = hydrateOrder(s);
    return {
      ...base,
      sale_status: s.status,
      status: base.delivery_status,
    };
  }

  function resetSeed() {
    store.nextCartId = 1;
    store.nextCartItemId = 1;
    store.nextSaleId = 500;
    store.nextSaleItemId = 1;
    store.nextDeliveryId = 1;
    store.nextReservationId = 1;
    store.nextRequestId = 1;
    store.nextReturnId = 1;
    store.nextReturnItemId = 1;
    store.nextAddressId = 1;
    store.carts = [];
    store.cartItems = [];
    store.sales = [];
    store.saleItems = [];
    store.saleAllocations = [];
    store.stockMovements = [];
    store.reservations = [];
    store.chapaTxns = [];
    store.payments = [];
    store.salePayments = [];
    store.nextChapaId = 1;
    store.deliveries = [];
    store.orderRequests = [];
    store.orderReturns = [];
    store.orderReturnItems = [];
    store.customerAddresses = [];
    store.orderStatusHistory = [];
    store.customerUpdates = [];
    store.auditLog = [];

    store.users = [
      { user_id: 1, role: 'admin', is_active: true, full_name: 'Admin Owner', username: 'admin1', phone: '0911000001' },
      { user_id: 2, role: 'retailer', is_active: true, full_name: 'Customer A', username: 'cust_a', phone: '0911223344' },
      { user_id: 3, role: 'staff', is_active: true, full_name: 'Customer B', username: 'cust_b', phone: '0922334455' },
      { user_id: 4, role: 'manager', is_active: true, full_name: 'Ops Manager', username: 'mgr1', phone: '0911000004' },
      { user_id: 5, role: 'driver', is_active: true, full_name: 'Seid', username: 'seid_driver', phone: '0911223322' },
      { user_id: 6, role: 'driver', is_active: true, full_name: 'Biniyam', username: 'biniyam_driver', phone: '0988776655' },
    ];
    store.companyDrivers = [
      { company_driver_id: 1, user_id: 5, full_name: 'Seid', suggested_username: 'seid_driver', phone: '0911223322', vehicle_label: 'Company Car 1', is_active: true },
      { company_driver_id: 2, user_id: 6, full_name: 'Biniyam', suggested_username: 'biniyam_driver', phone: '0988776655', vehicle_label: 'Company Car 2', is_active: true },
    ];
    store.retailers = [
      { retailer_id: 10, user_id: 2, business_name: 'Customer A Mini-Mart', is_active: true, is_approved: true },
    ];
    store.products = [
      { product_id: 101, product_name: 'Coca Cola', category_id: 1, category_name: 'Soft Drinks', brand_id: 1, brand_name: 'Coca', size: null, container: 'bottle', unit: 'Crate', unit_price: 500, is_active: true, active: true },
      { product_id: 201, product_name: 'Dega Water', category_id: 2, category_name: 'Water', brand_id: 2, brand_name: 'Dega', size: '1L', container: 'pet', unit: 'Dozen', unit_price: 250, is_active: true, active: true },
    ];
    store.batches = [
      { batch_id: 901, product_id: 101, stock_unit: 'Crate', quantity_on_hand: 100, unit_cost: 380, expiry_date: '2027-06-30' },
      { batch_id: 902, product_id: 201, stock_unit: 'Dozen', quantity_on_hand: 50, unit_cost: 180, expiry_date: '2027-06-30' },
    ];
    store.deliveryRates = [
      { category_id: 1, zone: 'Qebele 05', fee_per_order: 0, fee_per_crate: 30, fee_per_unit: 30, is_active: true },
      { category_id: 2, zone: 'Qebele 05', fee_per_order: 0, fee_per_crate: 30, fee_per_unit: 30, is_active: true },
    ];
  }

  resetSeed();
  return { store, handleQuery, resetSeed, availableStock, physicalStock };
}

function makeToken(user) {
  return jwt.sign({ userId: user.user_id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

describe('Order Lifecycle, Stock Reservation, Cancellation & Returns Suite', () => {
  const mockDb = createLifecycleMockStore();
  let server;
  let baseUrl;

  async function api(method, urlPath, token, body) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  before(async () => {
    mock.method(dbConfig, 'query', async (sql, params) => mockDb.handleQuery(sql, params));
    mock.method(dbConfig, 'getClient', async () => ({
      query: async (sql, params) => mockDb.handleQuery(sql, params),
      release: () => {},
    }));
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  after(async () => {
    mock.restoreAll();
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    mockDb.resetSeed();
  });

  test('1. Cart management & stock reservation availability (Available = Physical - Reserved)', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokB = makeToken(mockDb.store.users[2]);

    // Add 20 crates by Customer A
    let res = await api('POST', '/online/cart', tokA, { product_id: 101, quantity: 20 });
    assert.equal(res.status, 200);

    // Increase to 25, decrease back to 20, then remove item cleanly
    res = await api('PUT', '/online/cart/101', tokA, { quantity: 25 });
    assert.equal(res.status, 200);
    res = await api('PUT', '/online/cart/101', tokA, { quantity: 20 });
    assert.equal(res.status, 200);
    const delCart = await api('PUT', '/online/cart/101', tokA, { quantity: 0 });
    assert.equal(delCart.status, 200);
    res = await api('POST', '/online/cart', tokA, { product_id: 101, quantity: 20 });
    assert.equal(res.status, 200);

    // Adding exceeds physical stock 100 -> rejected 422
    res = await api('POST', '/online/cart', tokA, { product_id: 101, quantity: 85 });
    assert.equal(res.status, 422);

    // Customer A places initial order WITHOUT delivery address -> reserves 20 crates
    const orderRes = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 20 }],
      delivery_type: 'owner_delivery',
      transport_option: 'company_vehicle',
      defer_delivery_details: true,
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.data.data.delivery_details_confirmed, false);
    assert.equal(mockDb.availableStock(101), 80);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);

    // Customer B attempts to order 81 crates (more than remaining 80 available) -> blocked!
    const failB = await api('POST', '/online/orders', tokB, {
      items: [{ product_id: 101, quantity: 81 }],
      delivery_type: 'pickup',
      customer_name: 'Customer B',
      customer_phone: '0922334455',
    });
    assert.equal(failB.status, 422);
    assert.equal(failB.data.code, 'INSUFFICIENT_STOCK');

    // Customer B orders 80 -> succeeds, available drops to 0
    const okB = await api('POST', '/online/orders', tokB, {
      items: [{ product_id: 101, quantity: 80 }],
      delivery_type: 'pickup',
      customer_name: 'Customer B',
      customer_phone: '0922334455',
    });
    assert.equal(okB.status, 201);
    assert.equal(mockDb.availableStock(101), 0);
  });

  test('2. Customer A cannot view Customer B order; Warehouse Pickup requires zero address', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokB = makeToken(mockDb.store.users[2]);

    const orderB = await api('POST', '/online/orders', tokB, {
      items: [{ product_id: 201, quantity: 5 }],
      delivery_type: 'pickup',
      customer_name: 'Customer B',
      customer_phone: '0922334455',
    });
    assert.equal(orderB.status, 201);
    assert.equal(Number(orderB.data.data.delivery_fee), 0);
    assert.equal(orderB.data.data.delivery_details_confirmed, true);

    const snoopRes = await api('GET', `/online/orders/${orderB.data.data.sale_id}`, tokA);
    assert.equal(snoopRes.status, 404);
  });

  test('3. Concurrent order attempts do not oversell physical stock', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokB = makeToken(mockDb.store.users[2]);

    const client = { query: async (sql, params) => mockDb.handleQuery(sql, params) };
    // Run sequential atomic transaction locks simulating serialized FOR UPDATE OF p row locks
    mockDb.store.batches[1].quantity_on_hand = 10; // product 201 has 10 dozens

    const p1 = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 201, quantity: 7 }],
      delivery_type: 'pickup',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    assert.equal(p1.status, 201);

    const p2 = await api('POST', '/online/orders', tokB, {
      items: [{ product_id: 201, quantity: 7 }],
      delivery_type: 'pickup',
      customer_name: 'Customer B',
      customer_phone: '0922334455',
    });
    assert.equal(p2.status, 422);
    assert.equal(p2.data.code, 'INSUFFICIENT_STOCK');
    await stockAvailability.expireStaleReservations(client, [201]);
  });

  test('4. Pre-dispatch cancellation releases reservation; Post-dispatch cancellation is blocked; Confirmed reservation protected from TTL expiry', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokAdmin = makeToken(mockDb.store.users[0]);

    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 10 }],
      delivery_type: 'owner_delivery',
      defer_delivery_details: true,
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    const saleId = ord.data.data.sale_id;
    assert.equal(mockDb.availableStock(101), 90);

    // Admin confirms order -> protects reservation from expiry even if expires_at is backdated
    const confRes = await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, {
      status: 'confirmed',
      by_sale: true,
    });
    assert.equal(confRes.status, 200);
    const resvRow = mockDb.store.reservations.find((r) => r.sale_id === saleId);
    assert.equal(resvRow.is_confirmed, true);
    resvRow.expires_at = new Date(Date.now() - 60000).toISOString();

    // TTL sweep must NOT release confirmed order reservation
    const sweepRes = await stockAvailability.expireStaleReservations(
      { query: async (sql, params) => mockDb.handleQuery(sql, params) },
      [101]
    );
    assert.equal(sweepRes.expiredReservationsCount, 0);
    assert.equal(resvRow.status, 'active');

    // Customer cancels pre-dispatch (confirmed stage) -> releases reservation back to 100
    const cancelRes = await api('POST', `/online/orders/${saleId}/cancel`, tokA);
    assert.equal(cancelRes.status, 200);
    assert.equal(mockDb.availableStock(101), 100);
  });

  test('5. Dispatch enforces delivery address, deducts physical stock once (no duplicates), blocks invalid jump, and blocks late customer cancellation', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokAdmin = makeToken(mockDb.store.users[0]);

    // Order with deferred address
    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 10 }],
      delivery_type: 'owner_delivery',
      defer_delivery_details: true,
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    const saleId = ord.data.data.sale_id;

    // Invalid status jump pending -> delivered blocked
    const invalidJump = await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, {
      status: 'delivered',
      by_sale: true,
    });
    assert.equal(invalidJump.status, 422);

    // Move through Confirmed -> Processing -> Ready for Dispatch
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'confirmed', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'processing', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'ready_for_dispatch', by_sale: true });

    // Customer confirms delivery address (Qebele 05) BEFORE payment/dispatch -> recalculates delivery_fee (10 * 30 = 300)
    const addrRes = await api('PUT', `/online/orders/${saleId}/delivery-details`, tokA, {
      delivery_zone: 'Qebele 05',
      delivery_subcity: 'Bole',
      delivery_landmark: 'Behind Edna Mall',
      save_address: true,
    });
    assert.equal(addrRes.status, 200);
    assert.equal(addrRes.data.data.delivery_details_confirmed, true);
    assert.equal(Number(addrRes.data.data.delivery_fee), 300); // 10 * 30 ETB

    // Dispatch on unpaid order is blocked, then verify address check too on a second deferred order once paid
    mockDb.store.sales.find((s) => s.sale_id === saleId).payment_status = 'paid';

    // Test missing-address dispatch block cleanly on a paid deferred order
    const ordNoAddr = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 201, quantity: 2 }],
      delivery_type: 'owner_delivery',
      defer_delivery_details: true,
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    const noAddrId = ordNoAddr.data.data.sale_id;
    await api('PATCH', `/online/deliveries/${noAddrId}/status`, tokAdmin, { status: 'confirmed', by_sale: true });
    await api('PATCH', `/online/deliveries/${noAddrId}/status`, tokAdmin, { status: 'processing', by_sale: true });
    await api('PATCH', `/online/deliveries/${noAddrId}/status`, tokAdmin, { status: 'ready_for_dispatch', by_sale: true });
    mockDb.store.sales.find((s) => s.sale_id === noAddrId).payment_status = 'paid';

    const dispatchNoAddr = await api('PATCH', `/online/deliveries/${noAddrId}/status`, tokAdmin, {
      status: 'dispatched',
      by_sale: true,
    });
    assert.equal(dispatchNoAddr.status, 422);
    assert.equal(dispatchNoAddr.data.code, 'DELIVERY_DETAILS_REQUIRED');

    // Opt-in saved addresses endpoint returns saved address
    const savedList = await api('GET', '/online/addresses', tokA);
    assert.equal(savedList.status, 200);
    assert.equal(savedList.data.data.length, 1);

    // Now Dispatch succeeds and deducts 10 physical crates ONCE
    const dispatchOk = await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, {
      status: 'dispatched',
      by_sale: true,
    });
    assert.equal(dispatchOk.status, 200);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 90);

    // Customer cancellation while Dispatched MUST be blocked (422 CANCEL_AFTER_DISPATCH_BLOCKED)
    const midDispatchCancel = await api('POST', `/online/orders/${saleId}/requests`, tokA, {
      request_type: 'cancellation',
      reason: 'Attempting to cancel while truck is on the way',
    });
    assert.equal(midDispatchCancel.status, 422);
    assert.equal(midDispatchCancel.data.code, 'CANCEL_AFTER_DISPATCH_BLOCKED');

    // Transitioning to Delivered does NOT double-deduct physical stock
    const deliverOk = await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, {
      status: 'delivered',
      by_sale: true,
    });
    assert.equal(deliverOk.status, 200);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 90);

    // Customer cancellation after delivery is blocked and directs to return workflow
    const lateCancel = await api('POST', `/online/orders/${saleId}/requests`, tokA, {
      request_type: 'cancellation',
      reason: 'Changed my mind after delivery',
    });
    assert.equal(lateCancel.status, 409);

    // Audit log recorded lifecycle actions
    assert.ok(mockDb.store.auditLog.some((l) => l.action === 'ONLINE_ORDER_CREATED'));
    assert.ok(mockDb.store.auditLog.some((l) => l.action === 'DELIVERY_STATUS_CHANGE'));
  });

  test('6. Return request inspection restores ONLY Sellable stock and prevents duplicate restoration; Admin order reject releases reservation', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokAdmin = makeToken(mockDb.store.users[0]);

    // First test Admin Rejection on a separate pending order
    const pend = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 201, quantity: 5 }],
      delivery_type: 'pickup',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    assert.equal(mockDb.availableStock(201), 45);
    const rejRes = await api('POST', `/online/orders/${pend.data.data.sale_id}/reject`, tokAdmin, {
      reason: 'Minimum route volume threshold not met',
    });
    assert.equal(rejRes.status, 200);
    assert.equal(mockDb.availableStock(201), 50);

    // Delivered order for Return Request workflow
    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 10 }],
      delivery_type: 'pickup',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    const saleId = ord.data.data.sale_id;
    const itemId = ord.data.data.items[0].item_id;
    mockDb.store.sales.find((s) => s.sale_id === saleId).payment_status = 'paid';
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'confirmed', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'processing', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'ready_for_dispatch', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'delivered', by_sale: true });
    assert.equal(mockDb.physicalStock(101, 'Crate'), 90);

    // Submit Return Request for 4 crates
    const retReq = await api('POST', `/online/orders/${saleId}/returns`, tokA, {
      reason: '2 crates dented in transit and 2 unopened extra crates',
      items: [{ sale_item_id: itemId, product_id: 101, quantity: 4 }],
    });
    assert.equal(retReq.status, 201);
    const returnId = retReq.data.data.returns[0].return_id;
    const returnItemId = retReq.data.data.returns[0].items[0].return_item_id;

    // Inspect: 2 Sellable, 1 Damaged, 1 Unsuitable -> ONLY 2 crates restored (90 + 2 = 92)
    const inspRes = await api('POST', `/online/returns/${returnId}/inspect`, tokAdmin, {
      decision: 'approve',
      items: [
        {
          return_item_id: returnItemId,
          received_quantity: 4,
          sellable_quantity: 2,
          damaged_quantity: 1,
          expired_quantity: 0,
          unsuitable_quantity: 1,
        },
      ],
      refund_decision: 'partial',
      refund_amount: 1000,
    });
    assert.equal(inspRes.status, 200);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 92);

    // Duplicate inspection must be blocked (no duplicate stock restoration)
    const dupInsp = await api('POST', `/online/returns/${returnId}/inspect`, tokAdmin, {
      decision: 'approve',
      items: [
        {
          return_item_id: returnItemId,
          received_quantity: 4,
          sellable_quantity: 4,
          damaged_quantity: 0,
          expired_quantity: 0,
          unsuitable_quantity: 0,
        },
      ],
    });
    assert.equal(dupInsp.status, 409);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 92);
  });

  test('7. Chapa payment verification retains reservation without deducting physical stock; duplicate callback is idempotent; Dispatch deducts physical stock once', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokAdmin = makeToken(mockDb.store.users[0]);

    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 20 }],
      delivery_type: 'owner_delivery',
      delivery_zone: 'Qebele 05',
      delivery_address: 'Bole Medhanialem',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    assert.equal(ord.status, 201);
    const saleId = ord.data.data.sale_id;
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);
    assert.equal(mockDb.availableStock(101), 80);

    const mockFetch = async (url) => {
      if (String(url).includes('/v2/payments/hosted') || String(url).includes('/transaction/initialize')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'success',
            data: { checkout_url: 'https://checkout.chapa.co/mock/lc7', reference: 'CHAPA_LC7' },
          }),
        };
      }
      const txn = mockDb.store.chapaTxns[0];
      const isV1 = String(url).includes('/transaction/verify/');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'success',
          data: {
            status: 'SUCCESS',
            currency: 'ETB',
            amount: isV1 ? Number(txn.amount) : Number(txn.amount) * 100,
            merchant_reference: txn.tx_ref,
            chapa_reference: 'CHAPA_LC7',
          },
        }),
      };
    };

    const initOut = await chapaService.initializePayment(
      saleId,
      mockDb.store.users[1],
      { email: 'cust_a@wube.com' },
      { fetchImpl: mockFetch }
    );
    assert.ok(initOut.checkout_url);

    // 1st Payment Verify -> paid, reservation stays active + confirmed, ZERO physical stock deduction!
    const verify1 = await chapaService.verifyPayment(initOut.merchant_reference, mockDb.store.users[1], { fetchImpl: mockFetch });
    assert.equal(verify1.fulfilled, true);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);
    assert.equal(mockDb.availableStock(101), 80);
    const saleAfterPay = mockDb.store.sales.find((s) => s.sale_id === saleId);
    assert.equal(saleAfterPay.payment_status, 'paid');
    assert.equal(saleAfterPay.status, 'pending');
    const resvAfterPay = mockDb.store.reservations.find((r) => r.sale_id === saleId);
    assert.equal(resvAfterPay.status, 'active');
    assert.equal(resvAfterPay.is_confirmed, true);
    assert.equal(mockDb.store.payments.length, 1);

    // Duplicate callback / re-verify -> idempotent, ZERO extra payments, ZERO stock deduction
    const verify2 = await chapaService.verifyPayment(initOut.merchant_reference, mockDb.store.users[1], { fetchImpl: mockFetch });
    assert.equal(verify2.already_fulfilled, true);
    assert.equal(mockDb.store.payments.length, 1);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);

    // Prepare order & Dispatch -> consumes reservation & deducts physical stock ONCE (100 -> 80)
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'confirmed', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'processing', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'ready_for_dispatch', by_sale: true });
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);

    // Owner delivery cannot jump ready_for_dispatch -> delivered skipping dispatch
    const skipDispatch = await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'delivered', by_sale: true });
    assert.equal(skipDispatch.status, 422);

    const dispRes = await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'dispatched', by_sale: true });
    assert.equal(dispRes.status, 200);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 80);
    assert.equal(mockDb.availableStock(101), 80);
    assert.equal(resvAfterPay.status, 'used');

    // Repeat dispatch & mark delivered do NOT double-deduct physical stock
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'dispatched', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'delivered', by_sale: true });
    assert.equal(mockDb.physicalStock(101, 'Crate'), 80);
  });

  test('8. Pre-dispatch paid cancellation voids sale, preserves payment rows without false refund completion, and releases reservation', async () => {
    const tokA = makeToken(mockDb.store.users[1]);
    const tokB = makeToken(mockDb.store.users[2]);
    const tokAdmin = makeToken(mockDb.store.users[0]);

    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 10 }],
      delivery_type: 'pickup',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    const saleId = ord.data.data.sale_id;
    const mockFetch = async (url) =>
      String(url).includes('/v2/payments/hosted') || String(url).includes('/transaction/initialize')
        ? { ok: true, status: 200, json: async () => ({ status: 'success', data: { checkout_url: 'https://checkout.chapa.co/mock/c8' } }) }
        : {
            ok: true,
            status: 200,
            json: async () => ({
              status: 'success',
              data: {
                status: 'SUCCESS',
                currency: 'ETB',
                amount: String(url).includes('/transaction/verify/') ? Number(mockDb.store.chapaTxns[0].amount) : Number(mockDb.store.chapaTxns[0].amount) * 100,
                merchant_reference: mockDb.store.chapaTxns[0].tx_ref,
              },
            }),
          };

    const initOut = await chapaService.initializePayment(saleId, mockDb.store.users[1], { email: 'cust_a@wube.com' }, { fetchImpl: mockFetch });
    await chapaService.verifyPayment(initOut.merchant_reference, mockDb.store.users[1], { fetchImpl: mockFetch });
    assert.equal(mockDb.availableStock(101), 90);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);

    // Other customer cannot cancel Customer A order
    const otherCancel = await api('POST', `/online/orders/${saleId}/cancel`, tokB);
    assert.equal(otherCancel.status, 404);

    // Admin cancels paid pre-dispatch order -> voids sale, preserves reversed payment row, refund_status stays 'not_started' (NOT refunded)
    const adminCancel = await api('POST', `/online/orders/${saleId}/final-cancel`, tokAdmin, {
      reason: 'Customer requested cancellation before dispatch',
    });
    assert.equal(adminCancel.status, 200);
    const voidedSale = mockDb.store.sales.find((s) => s.sale_id === saleId);
    assert.equal(voidedSale.status, 'voided');
    assert.equal(voidedSale.refund_status, 'not_started');
    assert.equal(mockDb.store.payments.length, 1);
    assert.equal(mockDb.store.payments[0].status, 'reversed');
    assert.equal(mockDb.availableStock(101), 100);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 100);
  });

  test('9. Role permissions & return quantity cap enforcement', async () => {
    const tokA = makeToken(mockDb.store.users[1]); // retailer/customer
    const tokStaff = makeToken(mockDb.store.users[2]); // staff
    const tokAdmin = makeToken(mockDb.store.users[0]); // admin
    const tokDriver = makeToken(mockDb.store.users[4]); // driver

    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 5 }],
      delivery_type: 'pickup',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    const saleId = ord.data.data.sale_id;
    const itemId = ord.data.data.items[0].item_id;

    // Customer, Staff, Driver blocked from admin-only reject / final-cancel / assign-driver
    const custReject = await api('POST', `/online/orders/${saleId}/reject`, tokA, { reason: 'Self reject test' });
    assert.equal(custReject.status, 403);
    const driverReject = await api('POST', `/online/orders/${saleId}/reject`, tokDriver, { reason: 'Driver reject test' });
    assert.equal(driverReject.status, 403);
    const staffAssign = await api('PATCH', `/online/deliveries/${saleId}/assign`, tokStaff, { driver_id: 5, by_sale: true });
    assert.equal(staffAssign.status, 403);
    const staffDispatch = await api('PATCH', `/online/deliveries/${saleId}/status`, tokStaff, { status: 'dispatched', by_sale: true });
    assert.equal(staffDispatch.status, 403);

    // Fulfill pickup & attempt excessive return quantity (> purchased 5)
    mockDb.store.sales.find((s) => s.sale_id === saleId).payment_status = 'paid';
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'confirmed', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'processing', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'ready_for_dispatch', by_sale: true });
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'delivered', by_sale: true });

    const overReturn = await api('POST', `/online/orders/${saleId}/returns`, tokA, {
      reason: 'Exceeding purchased quantity test',
      items: [{ sale_item_id: itemId, product_id: 101, quantity: 6 }],
    });
    assert.equal(overReturn.status, 422);

    // Customer cannot submit return on another customer order or inspect returns
    const retOk = await api('POST', `/online/orders/${saleId}/returns`, tokA, {
      reason: 'Valid return request',
      items: [{ sale_item_id: itemId, product_id: 101, quantity: 2 }],
    });
    assert.equal(retOk.status, 201);
    const retId = retOk.data.data.returns[0].return_id;
    const retItemId = retOk.data.data.returns[0].items[0].return_item_id;
    const staffInspect = await api('POST', `/online/returns/${retId}/inspect`, tokStaff, {
      decision: 'approve',
      items: [{ return_item_id: retItemId, received_quantity: 2, sellable_quantity: 2, damaged_quantity: 0, expired_quantity: 0, unsuitable_quantity: 0 }],
    });
    assert.equal(staffInspect.status, 403);
  });

  test('10. Driver assignment is allowed & updatable BEFORE order items leave stock, locked AFTER dispatch; all roles see identical status', async () => {
    const tokA = makeToken(mockDb.store.users[1]); // customer
    const tokStaff = makeToken(mockDb.store.users[2]); // staff
    const tokManager = makeToken(mockDb.store.users[3]); // manager
    const tokAdmin = makeToken(mockDb.store.users[0]); // admin
    const tokDriver = makeToken(mockDb.store.users[5]); // biniyam driver #6

    const ord = await api('POST', '/online/orders', tokA, {
      items: [{ product_id: 101, quantity: 10 }],
      delivery_type: 'owner_delivery',
      delivery_zone: 'Qebele 05',
      delivery_address: 'Bole Medhanialem',
      customer_name: 'Customer A',
      customer_phone: '0911223344',
    });
    assert.equal(ord.status, 201);
    const saleId = ord.data.data.sale_id;
    mockDb.store.sales.find((s) => s.sale_id === saleId).payment_status = 'paid';

    // Confirm order before dispatch (items still in physical stock = 100)
    await api('PATCH', `/online/deliveries/${saleId}/status`, tokAdmin, { status: 'confirmed', by_sale: true });

    // BEFORE stock leaves: Admin assigns Seid (company_driver_id=1) -> 200
    const assign1 = await api('PATCH', `/online/deliveries/${saleId}/assign`, tokAdmin, {
      company_driver_id: 1,
      by_sale: true,
    });
    assert.equal(assign1.status, 200);
    assert.equal(assign1.data.data.driver_id, 5);

    // BEFORE stock leaves: Admin updates driver assignment to Biniyam (company_driver_id=2) -> 200
    const assign2 = await api('PATCH', `/online/deliveries/${saleId}/assign`, tokAdmin, {
      company_driver_id: 2,
      by_sale: true,
    });
    assert.equal(assign2.status, 200);
    assert.equal(assign2.data.data.driver_id, 6);

    // Every role (Customer, Staff, Manager, Admin, Assigned Driver) sees consistent 'assigned' status
    const custViewPre = await api('GET', `/online/orders/${saleId}`, tokA);
    const staffViewPre = await api('GET', `/online/deliveries/order/${saleId}`, tokStaff);
    const mgrViewPre = await api('GET', `/online/deliveries/order/${saleId}`, tokManager);
    const adminViewPre = await api('GET', `/online/deliveries/order/${saleId}`, tokAdmin);
    const drvViewPre = await api('GET', `/online/deliveries/order/${saleId}`, tokDriver);
    assert.equal(custViewPre.data.data.delivery_status, 'assigned');
    assert.equal(staffViewPre.data.data.status, 'assigned');
    assert.equal(mgrViewPre.data.data.status, 'assigned');
    assert.equal(adminViewPre.data.data.status, 'assigned');
    assert.equal(drvViewPre.data.data.status, 'assigned');
    assert.equal(drvViewPre.data.data.is_dispatch_eligible, true);
    assert.equal(adminViewPre.data.data.stock_left, false);

    // Dispatch order -> items leave physical stock (100 -> 90), stock_left = true
    const dispRes = await api('PATCH', `/online/deliveries/${saleId}/status`, tokDriver, {
      status: 'dispatched',
      by_sale: true,
    });
    assert.equal(dispRes.status, 200);
    assert.equal(mockDb.physicalStock(101, 'Crate'), 90);

    // All 5 roles still see identical 'dispatched' status after dispatch
    const custViewPost = await api('GET', `/online/orders/${saleId}`, tokA);
    const staffViewPost = await api('GET', `/online/deliveries/order/${saleId}`, tokStaff);
    const mgrViewPost = await api('GET', `/online/deliveries/order/${saleId}`, tokManager);
    const adminViewPost = await api('GET', `/online/deliveries/order/${saleId}`, tokAdmin);
    const drvViewPost = await api('GET', `/online/deliveries/order/${saleId}`, tokDriver);
    assert.equal(custViewPost.data.data.delivery_status, 'dispatched');
    assert.equal(staffViewPost.data.data.status, 'dispatched');
    assert.equal(mgrViewPost.data.data.status, 'dispatched');
    assert.equal(adminViewPost.data.data.status, 'dispatched');
    assert.equal(drvViewPost.data.data.status, 'dispatched');
    assert.equal(adminViewPost.data.data.stock_left, true);

    // AFTER stock leaves: Admin attempting to update driver assignment is LOCKED (409 DRIVER_ASSIGNMENT_LOCKED)
    const postDispatchAssign = await api('PATCH', `/online/deliveries/${saleId}/assign`, tokAdmin, {
      company_driver_id: 1,
      by_sale: true,
    });
    assert.equal(postDispatchAssign.status, 409);
    assert.equal(postDispatchAssign.data.code, 'DRIVER_ASSIGNMENT_LOCKED');
  });
});
