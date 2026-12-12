import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { getProductImage, handleProductImageError } from '../../utils/productImages';
import { formatDateTime } from '../../utils/format';
import OrderDriverAssignment from './OrderDriverAssignment';
import { getOrderStatusMeta } from '../../utils/orderStatus';

function getAllowedNextActions(order, role, t) {
  if (!order || order.sale_status === 'voided' || ['cancelled', 'rejected'].includes(order.status)) {
    return [];
  }
  const s = order.status || 'pending';
  const isPickup = order.delivery_type === 'pickup';
  const isPaid = order.payment_status === 'paid';
  const hasAddress = isPickup || Boolean(order.delivery_zone && (order.delivery_address || order.delivery_details_confirmed));

  if (role === 'driver') {
    if (isPickup || !isPaid) return [];
    if (['assigned', 'ready_for_dispatch'].includes(s)) {
      return [
        {
          status: 'dispatched',
          label: t('deliveries.actionMarkDispatched', 'Mark Dispatched'),
          disabled: !hasAddress,
          disabledReason: t('deliveries.addressRequiredBeforeDispatch', 'Delivery Qebele and street address required before dispatch'),
          cls: 'bg-cyan-600 hover:bg-cyan-500 text-white keep-white',
        },
      ];
    }
    if (['dispatched', 'out_for_delivery', 'in_transit'].includes(s)) {
      return [
        { status: 'delivered', label: t('deliveries.actionMarkDelivered', 'Mark Delivered'), cls: 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white' },
        { status: 'failed_delivery', label: t('deliveries.actionDeliveryFailed', 'Delivery Failed'), cls: 'bg-amber-600 hover:bg-amber-500 text-white keep-white' },
      ];
    }
    return [];
  }

  if (role === 'staff') {
    const actions = [];
    if (s === 'pending') actions.push({ status: 'confirmed', label: t('deliveries.actionConfirmOrder', 'Confirm Order'), cls: 'bg-blue-600 hover:bg-blue-500 text-white keep-white' });
    if (['confirmed'].includes(s)) actions.push({ status: 'processing', label: t('deliveries.actionMarkProcessing', 'Mark as Processing'), cls: 'bg-purple-600 hover:bg-purple-500 text-white keep-white' });
    if (['processing'].includes(s)) {
      actions.push({
        status: 'ready_for_dispatch',
        label: isPickup ? t('deliveries.actionReadyPickup', 'Ready for Pickup') : t('deliveries.actionReadyDispatch', 'Mark Ready for Dispatch'),
        cls: 'bg-indigo-600 hover:bg-indigo-500 text-white keep-white',
      });
    }
    if (isPickup && s === 'ready_for_dispatch' && isPaid) {
      actions.push({ status: 'delivered', label: t('deliveries.actionMarkPickedUp', 'Mark Picked Up'), cls: 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white' });
    }
    return actions;
  }

  if (['admin', 'manager'].includes(role)) {
    const actions = [];
    if (s === 'pending') {
      actions.push({ status: 'confirmed', label: t('deliveries.actionConfirmOrder', 'Confirm Order'), cls: 'bg-blue-600 hover:bg-blue-500 text-white keep-white' });
    }
    if (s === 'confirmed') {
      actions.push({ status: 'processing', label: t('deliveries.actionMarkProcessing', 'Mark as Processing'), cls: 'bg-purple-600 hover:bg-purple-500 text-white keep-white' });
    }
    if (s === 'processing') {
      actions.push({
        status: 'ready_for_dispatch',
        label: isPickup ? t('deliveries.actionReadyPickup', 'Ready for Pickup') : t('deliveries.actionReadyDispatch', 'Mark Ready for Dispatch'),
        cls: 'bg-indigo-600 hover:bg-indigo-500 text-white keep-white',
      });
    }
    if (!isPickup && ['ready_for_dispatch', 'assigned'].includes(s)) {
      actions.push({
        status: 'dispatched',
        label: t('deliveries.actionMarkAsDispatched', 'Mark as Dispatched'),
        disabled: !isPaid || !hasAddress,
        disabledReason: !isPaid ? t('deliveries.paymentRequiredBeforeDispatch', 'Payment must be verified before dispatch') : t('deliveries.addressRequiredDispatchShort', 'Delivery Qebele & address required before dispatch'),
        cls: 'bg-cyan-600 hover:bg-cyan-500 text-white keep-white',
      });
    }
    if (
      (isPickup && s === 'ready_for_dispatch' && isPaid) ||
      (!isPickup && ['dispatched', 'out_for_delivery', 'in_transit'].includes(s) && isPaid)
    ) {
      actions.push({
        status: 'delivered',
        label: isPickup ? t('deliveries.actionMarkPickedUpDelivered', 'Mark Picked Up / Delivered') : t('deliveries.actionMarkAsDelivered', 'Mark as Delivered'),
        cls: 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white',
      });
    }
    if (!isPickup && ['dispatched', 'out_for_delivery', 'in_transit'].includes(s)) {
      actions.push({ status: 'failed_delivery', label: t('deliveries.actionDeliveryFailed', 'Delivery Failed'), cls: 'bg-amber-600 hover:bg-amber-500 text-white keep-white' });
    }
    return actions;
  }

  return [];
}

export default function OrderDetailModal({
  detail,
  loading,
  userRole,
  drivers,
  busy,
  onClose,
  onAssignDriver,
  onTransitionStatus,
  onRejectOrder,
  onReverifyChapa,
  onRequestCorrection,
  onApproveCorrection,
  onFinalCancel,
  onUpdateRefundStatus,
  onApproveOrderRequest,
  onRejectOrderRequest,
}) {
  const { t } = useTranslation();
  const [statusNote, setStatusNote] = useState('');
  const [customerStatusMsg, setCustomerStatusMsg] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [correctionMsg, setCorrectionMsg] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showFinalCancel, setShowFinalCancel] = useState(false);
  const [refundStatusInput, setRefundStatusInput] = useState('');
  const [refundRefInput, setRefundRefInput] = useState('');
  const [refundNoteInput, setRefundNoteInput] = useState('');
  const [requestForms, setRequestForms] = useState({});
  const [modalSelectedDriver, setModalSelectedDriver] = useState('');

  const getReqForm = (reqId) => requestForms[reqId] || { explanation: '', customer_message: '', internal_note: '' };
  const updateReqForm = (reqId, patch) => {
    setRequestForms((prev) => ({
      ...prev,
      [reqId]: { ...getReqForm(reqId), ...patch },
    }));
  };

  useEffect(() => {
    setModalSelectedDriver('');
    setStatusNote('');
    setCustomerStatusMsg('');
  }, [detail?.sale_id, detail?.driver_id]);

  if (!detail && !loading) return null;

  const allowedActions = detail ? getAllowedNextActions(detail, userRole, t) : [];
  const isUnpaid = detail && (detail.payment_status !== 'paid' || detail.sale_status === 'voided');
  const latestChapa = detail?.chapa_attempts?.[0];
  const customerPhone = detail?.customer_phone || detail?.retailer_phone || '';
  const customerPhoneHref = customerPhone ? `tel:${String(customerPhone).replace(/\s+/g, '')}` : null;
  const driverPhoneHref = detail?.driver_phone ? `tel:${String(detail.driver_phone).replace(/\s+/g, '')}` : null;
  const isOwnTransport = detail?.delivery_type === 'pickup' || detail?.transport_option === 'own_transport';

  return createPortal(
    <div className="fixed inset-0 bg-black/75 flex items-start sm:items-center justify-center p-3 pt-4 sm:p-6 z-[100] overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-5 sm:p-6 text-sm text-slate-200 space-y-5 my-auto">
        {loading || !detail ? (
          <div className="py-12 text-center text-slate-400">{t('orders.loadingDetails', 'Loading order details...')}</div>
        ) : (
          <>
            <div className="flex justify-between items-start gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-white">{t('orders.orderNumber', 'Order #{{id}}', { id: detail.sale_id })}</h2>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                      isOwnTransport
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    }`}
                  >
                    {isOwnTransport ? t('checkout.myOwnTransportFree', 'My Own Transport (FREE)') : t('deliveries.companyCar', 'BeveraFlow Company Car')}
                  </span>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase ${
                      detail.payment_status === 'paid'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                    }`}
                  >
                    {t(`sales.${detail.payment_status}`, detail.payment_status)}
                  </span>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase border ${
                      getOrderStatusMeta(detail).badgeClass
                    }`}
                  >
                    {t(`orders.status.${getOrderStatusMeta(detail).key}`, getOrderStatusMeta(detail).label)}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{formatDateTime(detail.created_at)}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 font-semibold"
              >
                {t('common.close', 'Close')}
              </button>
            </div>

            {isUnpaid && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  {t('deliveries.unpaidTransitionLocked', 'Dispatch and fulfillment transitions are locked until payment is verified (status: {{saleStatus}} / {{payStatus}}).', {
                    saleStatus: detail.sale_status,
                    payStatus: detail.payment_status
                  })}
                </span>
                {['admin', 'manager'].includes(userRole) && latestChapa?.merchant_reference && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onReverifyChapa(latestChapa.merchant_reference)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white font-semibold"
                  >
                    {t('deliveries.reverifyChapa', 'Re-verify Chapa')}
                  </button>
                )}
              </div>
            )}

            {/* Prominent Customer & Delivery Information */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Customer Contact Card */}
              <div className="bg-slate-950/75 p-4 rounded-xl border border-slate-700/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] uppercase tracking-wider font-bold text-slate-400">
                    {t('deliveries.customerInformation', 'Customer Information')}
                  </p>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {t('deliveries.retailerLabel', 'Retailer')}: {detail.retailer_name}
                  </span>
                </div>
                <p className="text-lg font-bold text-white leading-tight">
                  {detail.customer_name || detail.retailer_name}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {customerPhoneHref ? (
                    <a
                      href={customerPhoneHref}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-xs sm:text-sm"
                    >
                      <span>{t('common.phone', 'Phone')}:</span>
                      <span className="font-mono underline">{customerPhone}</span>
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">{t('common.phone', 'Phone')}: N/A</span>
                  )}
                  {(detail.delivery_zone || detail.retailer_zone) && (
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">
                      {detail.delivery_zone || detail.retailer_zone}
                    </span>
                  )}
                </div>
                <div className="pt-1 border-t border-slate-800/80 text-xs text-slate-300 space-y-1">
                  <p>
                    <span className="text-slate-400">{t('deliveries.deliveryAddressLabel', 'Delivery Address')}:</span>{' '}
                    <strong className="text-slate-100">
                      {detail.delivery_address || (isOwnTransport ? t('deliveries.warehousePickupMain', 'Warehouse Pickup (Qebele 02 Main Depot)') : t('common.notProvided', 'Not provided'))}
                    </strong>
                  </p>
                  {(detail.delivery_subcity || detail.delivery_kebele || detail.delivery_house_no) && (
                    <p className="text-slate-300">
                      {[
                        detail.delivery_subcity ? `${t('deliveries.areaLabel', 'Area')}: ${detail.delivery_subcity}` : null,
                        detail.delivery_kebele ? `${t('deliveries.kebeleLabel', 'Kebele')} ${detail.delivery_kebele}` : null,
                        detail.delivery_house_no ? `${t('deliveries.houseBldgLabel', 'House/Bldg')} ${detail.delivery_house_no}` : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  )}
                  {detail.delivery_landmark && (
                    <p className="text-amber-200 font-medium">
                      {t('deliveries.landmarkLabel', 'Landmark')}: {detail.delivery_landmark}
                    </p>
                  )}
                  {detail.delivery_lat && detail.delivery_lng && (
                    <p>
                      <span className="text-slate-400">{t('deliveries.gpsPin', 'GPS Pin')}:</span>{' '}
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${detail.delivery_lat}&mlon=${detail.delivery_lng}#map=17/${detail.delivery_lat}/${detail.delivery_lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-cyan-400 hover:underline font-medium"
                      >
                        {detail.delivery_lat}, {detail.delivery_lng} ({t('deliveries.openMap', 'Open Map')} &rarr;)
                      </a>
                    </p>
                  )}
                  {detail.order_notes && (
                    <p className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
                      <span className="text-slate-400">{t('deliveries.customerNotes', 'Customer Notes')}:</span> {detail.order_notes}
                    </p>
                  )}
                </div>
              </div>

              {/* Transport & Assigned Driver Card */}
              <div className="bg-slate-950/75 p-4 rounded-xl border border-slate-700/80 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] uppercase tracking-wider font-bold text-slate-400">
                    {t('deliveries.transportAndDriverStatus', 'Transport & Driver Status')}
                  </p>
                  <span className="font-bold text-white">
                    {t('deliveries.feeLabel', 'Fee')}: ETB {parseFloat(detail.delivery_fee || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-lg font-bold uppercase ${
                      isOwnTransport
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    }`}
                  >
                    {isOwnTransport ? t('deliveries.myOwnTransportFreeDash', 'My Own Transport — FREE') : t('deliveries.companyCarDelivery', 'BeveraFlow Company Car Delivery')}
                  </span>
                </div>

                {isOwnTransport ? (
                  <p className="text-slate-300 pt-1">
                    {t('deliveries.ownTransportLongNote', 'Customer is collecting with their own transport. No company driver assignment is required.')}
                  </p>
                ) : detail.driver_name ? (
                  <div className="p-3 rounded-xl bg-slate-900/90 border border-cyan-500/30 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{detail.driver_name}</span>
                      {detail.driver_vehicle && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/30">
                          {detail.driver_vehicle}
                        </span>
                      )}
                    </div>
                    {driverPhoneHref && (
                      <p>
                        <a href={driverPhoneHref} className="text-emerald-300 font-semibold underline">
                          {t('deliveries.driverPhoneLabel', 'Driver Phone')}: {detail.driver_phone}
                        </a>
                      </p>
                    )}
                    {detail.driver_assigned_at && (
                      <p className="text-slate-400">
                        {t('deliveries.assignedAt', 'Assigned {{date}}', { date: formatDateTime(detail.driver_assigned_at) })}
                        {detail.driver_assigned_by_name ? ` ${t('common.byLower', 'by')} ${detail.driver_assigned_by_name}` : ''}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-amber-300 pt-1">
                    {t('deliveries.noDriverAssigned', 'No company driver assigned yet.')}{' '}
                    {userRole === 'admin'
                      ? t('deliveries.selectSeidOrBiniyam', 'Select Seid or Biniyam below to assign a driver.')
                      : t('deliveries.waitingForAdminDriver', 'Waiting for Admin driver assignment.')}
                  </p>
                )}

                {detail.customer_confirmed_at && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-medium">
                    ✓ {t('deliveries.customerConfirmedReceiptOn', 'Customer confirmed receipt on {{date}}', { date: formatDateTime(detail.customer_confirmed_at) })}
                  </div>
                )}

                {detail.delivered_at && (
                  <p className="text-slate-400">
                    {t('deliveries.deliveredTimestamp', 'Delivered timestamp')}: <strong className="text-slate-200">{formatDateTime(detail.delivered_at)}</strong>
                  </p>
                )}

                {Array.isArray(detail.assignment_history) && detail.assignment_history.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-1">
                    <p className="text-[11px] font-semibold uppercase text-slate-400">{t('deliveries.assignmentHistory', 'Assignment History')}</p>
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {detail.assignment_history.map((ah, idx) => (
                        <p key={idx} className="text-[11px] text-slate-300">
                          {ah.previous_driver_name || t('deliveries.unassigned', 'Unassigned')} &rarr; <strong>{ah.new_driver_name}</strong>
                          {ah.assigned_by_name ? ` (${t('common.byLower', 'by')} ${ah.assigned_by_name})` : ''}
                          {ah.assigned_at ? ` • ${formatDateTime(ah.assigned_at)}` : ''}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Order Items */}
            <div>
              <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">{t('deliveries.orderItems', 'Order Items')}</h3>
              <div className="bg-slate-950/50 rounded-xl border border-slate-800 divide-y divide-slate-800">
                {detail.items?.map((item) => (
                  <div key={item.item_id} className="p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={getProductImage(item.product_name, item.category_name, item.image_url, item.brand_name)}
                        alt={item.product_name}
                        onError={(e) => handleProductImageError(e, item.category_name)}
                        className="w-10 h-10 rounded object-cover bg-slate-900 border border-slate-800 shrink-0"
                      />
                      <div>
                        <p className="font-semibold text-white">
                          {item.brand_name ? `${item.brand_name} ` : ''}
                          {item.product_name} {item.size ? `(${item.size})` : ''}
                        </p>
                        <p className="text-xs text-slate-400">
                          {item.quantity} {item.sale_unit} × {parseFloat(item.unit_price).toFixed(2)} {t('common.currency', 'ETB')}
                        </p>
                      </div>
                    </div>
                    <span className="font-semibold text-white">{parseFloat(item.line_total).toFixed(2)} {t('common.currency', 'ETB')}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap justify-end gap-4 text-xs text-slate-300">
                <span>{t('common.subtotal', 'Subtotal')}: <strong>{parseFloat(detail.subtotal).toFixed(2)} {t('common.currency', 'ETB')}</strong></span>
                <span>{t('common.delivery', 'Delivery')}: <strong>{parseFloat(detail.delivery_fee || 0).toFixed(2)} {t('common.currency', 'ETB')}</strong></span>
                <span className="text-white text-sm">{t('common.total', 'Total')}: <strong>{parseFloat(detail.total).toFixed(2)} {t('common.currency', 'ETB')}</strong></span>
              </div>
            </div>

            {/* Chapa Payment History */}
            {detail.chapa_attempts?.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase text-slate-400">{t('deliveries.chapaTransactions', 'Chapa Transactions')}</h3>
                  {['admin', 'manager'].includes(userRole) && latestChapa?.merchant_reference && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onReverifyChapa(latestChapa.merchant_reference)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold"
                    >
                      {t('deliveries.reverifyLatest', 'Re-verify Latest Attempt')}
                    </button>
                  )}
                </div>
                <div className="space-y-2 text-xs">
                  {detail.chapa_attempts.map((c) => (
                    <div key={c.chapa_id} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-mono text-white">{c.merchant_reference}</span>
                        {c.chapa_reference && <span className="text-slate-400 ml-2">({c.chapa_reference})</span>}
                        {c.last_error && <p className="text-amber-300 mt-0.5">{c.last_error}</p>}
                      </div>
                      <div className="text-right">
                        <span className="uppercase font-semibold text-slate-200">{c.status}</span>
                        <p className="text-slate-500">{c.verified_at ? formatDateTime(c.verified_at) : formatDateTime(c.created_at)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Driver Assignment (Admin only on Company Car deliveries) */}
            <OrderDriverAssignment
              order={detail}
              drivers={drivers}
              isAdmin={userRole === 'admin'}
              selectedDriverId={modalSelectedDriver}
              onSelectDriver={(_saleId, val) => setModalSelectedDriver(val)}
              onAssignDriver={async (saleId, companyDriverId) => {
                const ok = await onAssignDriver(saleId, companyDriverId);
                if (ok) setModalSelectedDriver('');
                return ok;
              }}
              busy={busy}
            />

            {/* Status Transitions */}
            {allowedActions.length > 0 && (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <p className="text-xs font-semibold uppercase text-slate-400">{t('deliveries.updateFulfillmentStatus', 'Update Fulfillment Status')}</p>
                {['admin', 'manager'].includes(userRole) && (
                  <div>
                    <label className="block text-[11px] font-medium text-cyan-300 mb-1">
                      {t('deliveries.customerMsgOptionalLabel', 'Message to Customer (visible on customer tracking timeline, optional)')}
                    </label>
                    <input
                      type="text"
                      value={customerStatusMsg}
                      onChange={(e) => setCustomerStatusMsg(e.target.value)}
                      placeholder={t('deliveries.customerMsgPlaceholder', 'e.g. Driver departed warehouse and will call upon arrival...')}
                      className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-cyan-500/30 text-xs text-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    {t('deliveries.internalNoteLabel', 'Internal Operational Note (private to staff/admin, never shown to customer)')}
                  </label>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder={t('deliveries.internalNotePlaceholder', 'Optional private note (receiver name, vehicle, dispatch log...)')}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {allowedActions.map((act) => (
                    <button
                      key={act.status}
                      type="button"
                      disabled={busy || act.disabled}
                      title={act.disabled ? act.disabledReason : ''}
                      onClick={() => setConfirmAction(act)}
                      className={`px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold disabled:opacity-50 ${act.cls}`}
                    >
                      {act.label}
                    </button>
                  ))}
                  {['admin', 'manager'].includes(userRole) &&
                    ['pending', 'confirmed'].includes(detail.status || 'pending') &&
                    onRejectOrder && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setShowRejectBox((v) => !v)}
                        className="px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/40"
                      >
                        {t('deliveries.rejectOrderBtn', 'Reject Order...')}
                      </button>
                    )}
                </div>

                {!isOwnTransport && !detail.delivery_address && ['confirmed', 'processing', 'ready_for_dispatch'].includes(detail.status || '') && (
                  <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span>{t('deliveries.missingAddressDispatchBlocked', 'Missing delivery Qebele / street address — dispatch is blocked until delivery details are confirmed.')}</span>
                    {onRequestCorrection && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRequestCorrection(detail.sale_id, 'Please confirm your destination Qebele and street address/landmark before dispatch.')}
                        className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                      >
                        {t('deliveries.requestAddress', 'Request Address')}
                      </button>
                    )}
                  </div>
                )}

                {confirmAction && (
                  <div className="p-3 rounded-xl bg-slate-900 border border-cyan-500/40 space-y-2 text-xs">
                    <p className="font-bold text-white">
                      {t('deliveries.confirmActionOrder', 'Confirm action: {{label}} for Order #{{id}}?', { label: confirmAction.label, id: detail.sale_id })}
                    </p>
                    <p className="text-slate-300">
                      {t('deliveries.immutableAuditNote', 'This records an immutable audit status transition ({{from}} → {{to}}).', {
                        from: String(detail.status || 'pending').replace(/_/g, ' '),
                        to: confirmAction.status.replace(/_/g, ' ')
                      })}
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 font-semibold"
                      >
                        {t('common.cancel', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const target = confirmAction.status;
                          setConfirmAction(null);
                          await onTransitionStatus(detail.sale_id, target, statusNote, customerStatusMsg);
                          setStatusNote('');
                          setCustomerStatusMsg('');
                        }}
                        className="px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-bold"
                      >
                        {t('deliveries.confirmAndApply', 'Confirm & Apply')}
                      </button>
                    </div>
                  </div>
                )}

                {showRejectBox && onRejectOrder && (
                  <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/40 space-y-2 text-xs">
                    <p className="font-bold text-red-300">{t('deliveries.rejectOrderTitle', 'Reject Order #{{id}}', { id: detail.sale_id })}</p>
                    <textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={t('deliveries.rejectReasonPlaceholder', 'Mandatory rejection reason (min 5 characters)...')}
                      className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-red-500/30 text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => { setShowRejectBox(false); setRejectReason(''); }}
                        className="px-3 py-1.5 text-slate-400 hover:text-white"
                      >
                        {t('common.cancel', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={busy || rejectReason.trim().length < 5}
                        onClick={async () => {
                          await onRejectOrder(detail.sale_id, rejectReason.trim());
                          setShowRejectBox(false);
                          setRejectReason('');
                        }}
                        className="px-3.5 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white keep-white font-bold disabled:opacity-50"
                      >
                        {t('deliveries.confirmRejectOrder', 'Confirm Reject Order')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Customer Correction & Cancellation Requests */}
            {Array.isArray(detail.requests) && detail.requests.length > 0 && (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-cyan-500/30 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase text-cyan-300">
                    {t('deliveries.customerCorrectionCancelRequestsCount', 'Customer Correction & Cancellation Requests ({{count}})', { count: detail.requests.length })}
                  </p>
                </div>
                <div className="space-y-3">
                  {detail.requests.map((req) => {
                    const rf = getReqForm(req.request_id);
                    const reqChanges = req.requested_changes && typeof req.requested_changes === 'object' ? req.requested_changes : {};
                    const currSnap = req.current_snapshot && typeof req.current_snapshot === 'object' ? req.current_snapshot : {};
                    const changeKeys = Object.keys(reqChanges);
                    return (
                      <div key={req.request_id} className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-700/80 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-slate-400">{t('deliveries.reqPrefix', 'Req')} #{req.request_id}</span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                              {String(req.request_type || '').replace(/_/g, ' ')}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase border ${
                                req.status === 'pending'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                  : req.status === 'approved'
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                              }`}
                            >
                              {t(`common.status_${req.status}`, req.status)}
                            </span>
                          </div>
                          <span className="text-slate-500">{formatDateTime(req.created_at)}</span>
                        </div>

                        <p className="text-slate-200">
                          <span className="text-slate-400 font-semibold">{t('deliveries.customerReason', 'Customer Reason')}:</span> {req.reason}
                        </p>

                        {changeKeys.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                            <div>
                              <p className="text-[10px] uppercase text-slate-500 font-semibold mb-1">{t('deliveries.currentOrderInfo', 'Current Order Info')}</p>
                              {changeKeys.map((k) => (
                                <p key={`curr-${k}`} className="text-slate-400 truncate">
                                  <span className="text-slate-500">{k.replace(/_/g, ' ')}:</span>{' '}
                                  {currSnap[k] || '—'}
                                </p>
                              ))}
                            </div>
                            <div>
                              <p className="text-[10px] uppercase text-cyan-400 font-semibold mb-1">{t('deliveries.requestedUpdate', 'Requested Update')}</p>
                              {changeKeys.map((k) => (
                                <p key={`new-${k}`} className="text-cyan-200 font-medium truncate">
                                  <span className="text-cyan-400/80">{k.replace(/_/g, ' ')}:</span>{' '}
                                  {reqChanges[k] || '—'}
                                </p>
                              ))}
                            </div>
                          </div>
                        )}

                        {req.status !== 'pending' ? (
                          <div className="space-y-1 pt-1 border-t border-slate-800">
                            {req.admin_response && (
                              <p className="text-slate-200">
                                <span className="text-slate-400 font-semibold">{t('deliveries.explanationSentCustomer', 'Explanation sent to customer')}:</span> {req.admin_response}
                              </p>
                            )}
                            {req.customer_message && (
                              <p className="text-cyan-300">
                                <span className="font-semibold">{t('deliveries.customerMessage', 'Customer Message')}:</span> {req.customer_message}
                              </p>
                            )}
                            {['admin', 'manager'].includes(userRole) && req.internal_note && (
                              <p className="text-amber-300/90">
                                <span className="font-semibold">{t('deliveries.privateInternalNote', 'Private Internal Note')}:</span> {req.internal_note}
                              </p>
                            )}
                            {req.reviewed_by_name && (
                              <p className="text-[11px] text-slate-500">
                                {t('deliveries.reviewedByOn', 'Reviewed by {{name}} on {{date}}', { name: req.reviewed_by_name, date: formatDateTime(req.reviewed_at) })}
                              </p>
                            )}
                          </div>
                        ) : (
                          ['admin', 'manager'].includes(userRole) && (onApproveOrderRequest || onRejectOrderRequest) && (
                            <div className="space-y-2 pt-2 border-t border-slate-800">
                              <input
                                type="text"
                                value={rf.explanation}
                                onChange={(e) => updateReqForm(req.request_id, { explanation: e.target.value })}
                                placeholder={t('deliveries.mandatoryExplanationPlaceholder', 'Mandatory decision explanation (visible to customer, min 3 chars)...')}
                                className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={rf.customer_message}
                                  onChange={(e) => updateReqForm(req.request_id, { customer_message: e.target.value })}
                                  placeholder={t('deliveries.optionalExtraMsgPlaceholder', 'Optional extra message to customer...')}
                                  className="px-3 py-2 rounded-lg bg-slate-800 border border-cyan-500/30 text-white"
                                />
                                <input
                                  type="text"
                                  value={rf.internal_note}
                                  onChange={(e) => updateReqForm(req.request_id, { internal_note: e.target.value })}
                                  placeholder={t('deliveries.optionalInternalNotePlaceholder', 'Optional private internal note...')}
                                  className="px-3 py-2 rounded-lg bg-slate-800 border border-amber-500/30 text-white"
                                />
                              </div>
                              <div className="flex flex-wrap justify-end gap-2">
                                {onRejectOrderRequest && (
                                  <button
                                    type="button"
                                    disabled={busy || rf.explanation.trim().length < 3}
                                    onClick={async () => {
                                      await onRejectOrderRequest(req.request_id, {
                                        explanation: rf.explanation.trim(),
                                        customer_message: rf.customer_message.trim() || undefined,
                                        internal_note: rf.internal_note.trim() || undefined,
                                      });
                                    }}
                                    className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white font-semibold disabled:opacity-50"
                                  >
                                    {t('deliveries.rejectRequest', 'Reject Request')}
                                  </button>
                                )}
                                {onApproveOrderRequest && (
                                  <button
                                    type="button"
                                    disabled={busy || rf.explanation.trim().length < 3}
                                    onClick={async () => {
                                      await onApproveOrderRequest(req.request_id, {
                                        explanation: rf.explanation.trim(),
                                        customer_message: rf.customer_message.trim() || undefined,
                                        internal_note: rf.internal_note.trim() || undefined,
                                      });
                                    }}
                                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold disabled:opacity-50"
                                  >
                                    {req.request_type === 'cancellation'
                                      ? t('deliveries.approveCancellation', 'Approve Cancellation')
                                      : t('deliveries.approveApplyChanges', 'Approve & Apply Changes')}
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Two-Stage Order Correction & Final Cancellation (Admin/Manager) */}
            {['admin', 'manager'].includes(userRole) &&
              detail.sale_status !== 'voided' &&
              detail.status !== 'delivered' && (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-amber-500/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase text-amber-300">
                      {t('deliveries.twoStageCorrectionTitle', 'Two-Stage Order Correction & Cancellation')}
                    </p>
                    {detail.order_review_status && detail.order_review_status !== 'none' && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        {detail.order_review_status.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>

                  {detail.correction_message && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
                      <span className="font-semibold">{t('deliveries.requestedCorrection', 'Requested Correction')}:</span> {detail.correction_message}
                    </div>
                  )}

                  {detail.order_review_status === 'correction_resubmitted' && (
                    <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200 space-y-1.5">
                      <p className="font-semibold">{t('deliveries.customerResubmittedCorrection', 'Customer Resubmitted Correction')}</p>
                      {detail.customer_correction_note && (
                        <p>{t('deliveries.customerNote', 'Customer Note')}: {detail.customer_correction_note}</p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {onApproveCorrection && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onApproveCorrection(detail.sale_id, 'Correction reviewed and approved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold disabled:opacity-50"
                          >
                            {t('deliveries.approveCorrection', 'Approve Correction')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {onRequestCorrection && (
                    <div className="space-y-2">
                      <label className="block text-[11px] text-slate-400">
                        {t('deliveries.stage1CorrectionLabel', 'Stage 1: Request customer to correct phone/delivery details (order stays alive)')}
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={correctionMsg}
                          onChange={(e) => setCorrectionMsg(e.target.value)}
                          placeholder={t('deliveries.correctionMsgPlaceholder', 'Explain what needs correction (e.g. phone unreachable, clarify landmark)...')}
                          className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={busy || correctionMsg.trim().length < 3}
                          onClick={async () => {
                            await onRequestCorrection(detail.sale_id, correctionMsg.trim());
                            setCorrectionMsg('');
                          }}
                          className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white text-xs font-semibold disabled:opacity-50"
                        >
                          {detail.order_review_status === 'correction_resubmitted'
                            ? t('deliveries.rerequestCorrection', 'Re-request Correction')
                            : t('deliveries.requestCorrection', 'Request Correction')}
                        </button>
                      </div>
                    </div>
                  )}

                  {onFinalCancel && (
                    <div className="pt-2 border-t border-slate-800">
                      {!showFinalCancel ? (
                        <button
                          type="button"
                          onClick={() => setShowFinalCancel(true)}
                          className="px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/30 text-red-300 border border-red-500/40 text-xs font-semibold"
                        >
                          {t('deliveries.stage2FinalCancel', 'Stage 2: Final Cancel Order...')}
                        </button>
                      ) : (
                        <div className="space-y-2 p-3 rounded-lg bg-red-950/30 border border-red-500/30">
                          <p className="text-xs font-semibold text-red-300">
                            {t('deliveries.confirmPermanentCancel', 'Confirm Permanent Order Cancellation')}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {isUnpaid
                              ? t('deliveries.unpaidCancelHint', 'Unpaid order: releases stock reservation and marks order cancelled.')
                              : t('deliveries.paidCancelHint', 'Paid order: restores stock, preserves Chapa payment record, and opens refund tracking (not_started).')}
                          </p>
                          <textarea
                            rows={2}
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder={t('deliveries.finalCancelReasonPlaceholder', 'Mandatory final cancellation reason (min 5 characters)...')}
                            className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-red-500/30 text-xs text-white"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => { setShowFinalCancel(false); setCancelReason(''); }}
                              className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                            >
                              {t('common.back', 'Back')}
                            </button>
                            <button
                              type="button"
                              disabled={busy || cancelReason.trim().length < 5}
                              onClick={async () => {
                                await onFinalCancel(detail.sale_id, cancelReason.trim());
                                setShowFinalCancel(false);
                                setCancelReason('');
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white keep-white text-xs font-semibold disabled:opacity-50"
                            >
                              {t('deliveries.confirmFinalCancelBtn', 'Confirm Final Cancellation')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            {/* Refund Tracking (Admin on cancelled paid orders) */}
            {detail.sale_status === 'voided' && detail.refund_status && detail.refund_status !== 'not_applicable' && (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-rose-500/30 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold uppercase text-rose-300">{t('deliveries.manualRefundTrackingTitle', 'Cancelled Paid Order — Manual Refund Tracking')}</p>
                    <p className="text-[11px] text-slate-400">
                      {t('deliveries.manualRefundTrackingHint', 'Refunds are processed externally (bank / Chapa dashboard) and tracked here; marking "Refunded" requires a verified reference and verification note.')}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full font-semibold uppercase bg-rose-500/20 text-rose-200 border border-rose-500/30">
                    {detail.refund_status.replace(/_/g, ' ')}
                  </span>
                </div>
                {detail.void_reason && (
                  <p className="text-slate-300"><span className="text-slate-400">{t('deliveries.cancellationReason', 'Cancellation Reason')}:</span> {detail.void_reason}</p>
                )}
                {detail.refund_reference && (
                  <p className="text-slate-300"><span className="text-slate-400">{t('deliveries.refundRef', 'Refund Ref')}:</span> <span className="font-mono">{detail.refund_reference}</span></p>
                )}
                {detail.refund_note && (
                  <p className="text-slate-300"><span className="text-slate-400">{t('deliveries.refundNote', 'Refund Note')}:</span> {detail.refund_note}</p>
                )}
                {userRole === 'admin' && onUpdateRefundStatus && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800">
                    <select
                      value={refundStatusInput || detail.refund_status}
                      onChange={(e) => setRefundStatusInput(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                    >
                      <option value="not_started">{t('deliveries.refundNotStarted', 'Not Started')}</option>
                      <option value="pending">{t('common.pending', 'Pending')}</option>
                      <option value="processing">{t('deliveries.processing', 'Processing')}</option>
                      <option value="refunded">{t('deliveries.refunded', 'Refunded')}</option>
                      <option value="failed">{t('common.failed', 'Failed')}</option>
                    </select>
                    <input
                      type="text"
                      value={refundRefInput}
                      onChange={(e) => setRefundRefInput(e.target.value)}
                      placeholder={t('deliveries.refundRefPlaceholder', 'Refund reference / Txn ID')}
                      className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={refundNoteInput}
                        onChange={(e) => setRefundNoteInput(e.target.value)}
                        placeholder={t('deliveries.refundNotePlaceholder', 'Refund note')}
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                      />
                      <button
                        type="button"
                        disabled={
                          busy ||
                          ((refundStatusInput || detail.refund_status) === 'refunded' &&
                            ((refundRefInput.trim() || detail.refund_reference || '').length < 3 ||
                              (refundNoteInput.trim() || detail.refund_note || '').length < 5))
                        }
                        onClick={() =>
                          onUpdateRefundStatus(detail.sale_id, {
                            refund_status: refundStatusInput || detail.refund_status,
                            refund_reference: refundRefInput.trim() || undefined,
                            refund_note: refundNoteInput.trim() || undefined,
                          })
                        }
                        className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white font-semibold disabled:opacity-50 shrink-0"
                      >
                        {t('common.save', 'Save')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Correction History */}
            {Array.isArray(detail.correction_history) && detail.correction_history.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">{t('deliveries.correctionReviewHistory', 'Correction & Review History')}</h3>
                <div className="space-y-2 text-xs max-h-40 overflow-y-auto pr-1">
                  {detail.correction_history.map((h, idx) => (
                    <div key={idx} className="p-2.5 rounded-lg bg-slate-950/40 border border-slate-800/80 flex justify-between gap-2">
                      <div>
                        <span className="font-semibold text-amber-300 uppercase">{String(h.stage || '').replace(/_/g, ' ')}</span>
                        {h.by_name && <span className="text-slate-400 ml-1.5">{t('common.byLower', 'by')} {h.by_name} ({h.by_role})</span>}
                        {h.message && <p className="text-slate-300 mt-0.5">{h.message}</p>}
                        {h.note && <p className="text-slate-300 mt-0.5">{h.note}</p>}
                        {h.reason && <p className="text-rose-300 mt-0.5">{t('common.reason', 'Reason')}: {h.reason}</p>}
                      </div>
                      {h.at && <span className="text-slate-500 shrink-0">{formatDateTime(h.at)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Customer Updates & Admin Messages */}
            {Array.isArray(detail.customer_updates) && detail.customer_updates.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">{t('deliveries.customerVisibleUpdates', 'Customer-Visible Status Updates')}</h3>
                <div className="space-y-2 text-xs max-h-44 overflow-y-auto pr-1">
                  {detail.customer_updates.map((upd) => (
                    <div key={upd.update_id} className="p-2.5 rounded-lg bg-slate-950/40 border border-cyan-500/20 flex justify-between gap-2">
                      <div>
                        <span className="font-semibold text-cyan-300">{upd.status_label || upd.title}</span>
                        {upd.actor_name && (
                          <span className="text-slate-400 ml-1.5">{t('common.byLower', 'by')} {upd.actor_name}</span>
                        )}
                        {upd.customer_message && (
                          <p className="text-slate-200 mt-0.5">{upd.customer_message}</p>
                        )}
                        {['admin', 'manager'].includes(userRole) && upd.internal_note && (
                          <p className="text-amber-300/90 mt-0.5">{t('deliveries.privateNoteLabel', 'Private Note')}: {upd.internal_note}</p>
                        )}
                      </div>
                      <span className="text-slate-500 shrink-0">{formatDateTime(upd.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Return History */}
            {Array.isArray(detail.returns) && detail.returns.length > 0 && (
              <div className="p-4 rounded-xl bg-orange-950/20 border border-orange-500/35 space-y-2 text-xs">
                <p className="font-semibold uppercase text-orange-300">{t('deliveries.returnRequestsCount', 'Return Requests ({{count}})', { count: detail.returns.length })}</p>
                {detail.returns.map((ret) => (
                  <div key={ret.return_id} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-bold text-white">{t('deliveries.returnPrefix', 'Return')} #{ret.return_id} — {String(ret.status || '').replace(/_/g, ' ')}</span>
                      <span className="text-slate-400">{formatDateTime(ret.created_at)}</span>
                    </div>
                    <p className="text-slate-300">{t('common.reason', 'Reason')}: {ret.reason}</p>
                    {Array.isArray(ret.items) && ret.items.map((ri) => (
                      <p key={ri.return_item_id} className="text-slate-300">
                        • {ri.product_name}: {t('deliveries.returnItemBreakdown', 'requested {{req}} {{unit}} (Sellable: {{sellable}}, Damaged: {{damaged}}, Expired: {{expired}}, Unsuitable: {{unsuitable}})', {
                          req: ri.requested_quantity,
                          unit: ri.unit,
                          sellable: ri.sellable_quantity,
                          damaged: ri.damaged_quantity,
                          expired: ri.expired_quantity,
                          unsuitable: ri.unsuitable_quantity
                        })}
                      </p>
                    ))}
                    {ret.refund_decision && ret.refund_decision !== 'pending' && (
                      <p className="text-emerald-300">{t('deliveries.refundLabel', 'Refund')}: {ret.refund_decision} {Number(ret.refund_amount || 0) > 0 ? `(ETB ${Number(ret.refund_amount).toFixed(2)})` : ''}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Audit Trail */}
            {detail.timeline?.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">{t('deliveries.auditStatusTimeline', 'Audit & Status Timeline')}</h3>
                <div className="space-y-2 text-xs max-h-48 overflow-y-auto pr-1">
                  {detail.timeline.map((ev) => (
                    <div key={ev.log_id} className="p-2.5 rounded-lg bg-slate-950/40 border border-slate-800/80 flex justify-between gap-2">
                      <div>
                        <span className="font-semibold text-white">{ev.action}</span>
                        {ev.actor_name && (
                          <span className="text-slate-400 ml-1.5">
                            {t('common.byLower', 'by')} {ev.actor_name} ({ev.actor_role})
                          </span>
                        )}
                        {ev.details?.previous_status && ev.details?.new_status && (
                          <span className="text-cyan-300 ml-2">
                            {ev.details.previous_status} → {ev.details.new_status}
                          </span>
                        )}
                        {ev.details?.note && <p className="text-slate-400 mt-0.5">{ev.details.note}</p>}
                      </div>
                      <span className="text-slate-500 shrink-0">{formatDateTime(ev.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
