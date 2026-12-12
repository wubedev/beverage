/**
 * Single canonical order status normalizer & badge/label mapper shared across
 * Admin, Manager, Staff, Driver, and Customer/Retailer views so every role sees
 * identical, unambiguous order status labels and colors.
 */

export const CANONICAL_STATUS_META = {
  pending: {
    key: 'pending',
    label: 'Pending Confirmation',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  confirmed: {
    key: 'confirmed',
    label: 'Confirmed',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  },
  processing: {
    key: 'processing',
    label: 'Processing',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  ready_for_dispatch: {
    key: 'ready_for_dispatch',
    label: 'Ready for Dispatch',
    pickupLabel: 'Ready for Pickup',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  assigned: {
    key: 'assigned',
    label: 'Driver Assigned',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  dispatched: {
    key: 'dispatched',
    label: 'Dispatched',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
  out_for_delivery: {
    key: 'dispatched',
    label: 'Dispatched',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
  in_transit: {
    key: 'dispatched',
    label: 'Dispatched',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
  delivered: {
    key: 'delivered',
    label: 'Delivered',
    pickupLabel: 'Picked Up',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  failed_delivery: {
    key: 'failed_delivery',
    label: 'Delivery Failed',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  cancelled: {
    key: 'cancelled',
    label: 'Cancelled',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  rejected: {
    key: 'rejected',
    label: 'Rejected',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  return_requested: {
    key: 'return_requested',
    label: 'Return Requested',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  },
};

export function normalizeCanonicalOrderStatus(order) {
  if (!order) return 'pending';
  const rawDelivery = order.delivery_status || order.status || 'pending';
  if (
    order.order_review_status === 'rejected' ||
    rawDelivery === 'rejected' ||
    order.status === 'rejected'
  ) {
    return 'rejected';
  }
  if (
    order.sale_status === 'voided' ||
    order.status === 'voided' ||
    rawDelivery === 'cancelled' ||
    order.status === 'cancelled'
  ) {
    return 'cancelled';
  }
  const hasActiveReturn =
    Array.isArray(order.returns) &&
    order.returns.some((r) => ['requested', 'under_review'].includes(r.status));
  if (hasActiveReturn || Number(order.pending_returns_count || 0) > 0) {
    return 'return_requested';
  }
  if (['out_for_delivery', 'in_transit'].includes(rawDelivery)) {
    return 'dispatched';
  }
  return CANONICAL_STATUS_META[rawDelivery] ? rawDelivery : 'pending';
}

export function getOrderStatusMeta(order) {
  const key = normalizeCanonicalOrderStatus(order);
  const meta = CANONICAL_STATUS_META[key] || CANONICAL_STATUS_META.pending;
  const isPickup = order?.delivery_type === 'pickup' || order?.transport_option === 'own_transport';
  const label = isPickup && meta.pickupLabel ? meta.pickupLabel : meta.label;
  return {
    key,
    label,
    badgeClass: meta.badgeClass,
  };
}
