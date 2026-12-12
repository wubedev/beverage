export const OFFICIAL_DRIVER_USERNAMES = ['seid_driver', 'biniyam_driver'];

export function filterOfficialDrivers(drivers = []) {
  return (drivers || []).filter(
    (d) =>
      d &&
      d.is_active !== false &&
      OFFICIAL_DRIVER_USERNAMES.includes(d.suggested_username)
  );
}

export function getOrderAssignmentState(order, userRole) {
  const isOwnTransport =
    order?.delivery_type === 'pickup' || order?.transport_option === 'own_transport';
  const isCancelled = order?.sale_status === 'voided' || ['cancelled', 'rejected'].includes(order?.status);
  const isStockDispatched =
    Boolean(order?.stock_left) ||
    Boolean(order?.stock_deducted_at) ||
    order?.sale_status === 'completed' ||
    ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(order?.status);
  const isDelivered = order?.status === 'delivered';
  const isPaidVerified = order?.payment_status === 'paid' && order?.sale_status !== 'voided';
  const hasAssignedDriver = Boolean(order?.driver_id || order?.driver_name);
  const eligible = !isOwnTransport && !isCancelled && !isStockDispatched && isPaidVerified;
  const isAdmin = userRole === 'admin';

  let unavailableReason = '';
  if (!isOwnTransport && !eligible) {
    if (isCancelled) unavailableReason = 'Assignment unavailable: Order has been cancelled or rejected.';
    else if (isStockDispatched) {
      unavailableReason = isDelivered
        ? 'Locked: Order has been delivered (driver reassignment locked).'
        : 'Locked: Order items have left stock (driver assignment cannot be updated after dispatch).';
    } else if (!isPaidVerified) {
      unavailableReason = 'Assignment unavailable until payment is verified.';
    }
  } else if (eligible && !isAdmin) {
    unavailableReason = 'Only Admin users can assign or change company drivers.';
  }

  return {
    isOwnTransport,
    isCancelled,
    isDelivered,
    isStockDispatched,
    isPaidVerified,
    hasAssignedDriver,
    eligible,
    canAdminAssign: eligible && isAdmin,
    unavailableReason,
  };
}
