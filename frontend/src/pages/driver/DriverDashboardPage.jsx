import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { listDeliveries, updateDeliveryStatus } from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import { getOrderStatusMeta } from '../../utils/orderStatus';

const DRIVER_NEXT_ACTIONS = {
  pending: [
    { status: 'confirmed', labelKey: 'deliveries.actionConfirmOrder', label: 'Confirm Order', cls: 'bg-blue-600 hover:bg-blue-500 text-white keep-white' },
  ],
  confirmed: [
    { status: 'processing', labelKey: 'driver.startPreparing', label: 'Start Preparing', cls: 'bg-purple-600 hover:bg-purple-500 text-white keep-white' },
  ],
  assigned: [
    { status: 'processing', labelKey: 'driver.startPreparing', label: 'Start Preparing', cls: 'bg-purple-600 hover:bg-purple-500 text-white keep-white' },
    { status: 'ready_for_dispatch', labelKey: 'deliveries.readyForDispatch', label: 'Ready for Dispatch', cls: 'bg-indigo-600 hover:bg-indigo-500 text-white keep-white' },
    { status: 'dispatched', labelKey: 'deliveries.actionMarkDispatched', label: 'Mark Dispatched', cls: 'bg-cyan-600 hover:bg-cyan-500 text-white keep-white' },
  ],
  processing: [
    { status: 'ready_for_dispatch', labelKey: 'deliveries.readyForDispatch', label: 'Ready for Dispatch', cls: 'bg-indigo-600 hover:bg-indigo-500 text-white keep-white' },
  ],
  ready_for_dispatch: [
    { status: 'dispatched', labelKey: 'deliveries.actionMarkDispatched', label: 'Mark Dispatched', cls: 'bg-cyan-600 hover:bg-cyan-500 text-white keep-white' },
  ],
  dispatched: [
    { status: 'delivered', labelKey: 'deliveries.actionMarkDelivered', label: 'Mark Delivered', cls: 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white' },
    { status: 'failed_delivery', labelKey: 'driver.deliveryIssue', label: 'Delivery Issue', cls: 'bg-amber-600 hover:bg-amber-500 text-white keep-white' },
  ],
  out_for_delivery: [
    { status: 'delivered', labelKey: 'deliveries.actionMarkDelivered', label: 'Mark Delivered', cls: 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white' },
    { status: 'failed_delivery', labelKey: 'driver.deliveryIssue', label: 'Delivery Issue', cls: 'bg-amber-600 hover:bg-amber-500 text-white keep-white' },
  ],
  in_transit: [
    { status: 'delivered', labelKey: 'deliveries.actionMarkDelivered', label: 'Mark Delivered', cls: 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white' },
    { status: 'failed_delivery', labelKey: 'driver.deliveryIssue', label: 'Delivery Issue', cls: 'bg-amber-600 hover:bg-amber-500 text-white keep-white' },
  ],
};

function formatStatusLabel(status) {
  return String(status || 'assigned')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export default function DriverDashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [deliveries, setDeliveries] = useState([]);
  const [summary, setSummary] = useState({});
  const [filter, setFilter] = useState('all');
  const [notesBySale, setNotesBySale] = useState({});
  const [loading, setLoading] = useState(true);
  const [busySaleId, setBusySaleId] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadAssignedDeliveries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listDeliveries('fulfillment_type=owner_delivery&page_size=50');
      if (res?.success) {
        const data = res.data || {};
        setDeliveries(Array.isArray(data) ? data : data.items || []);
        setSummary(data.summary_counts || {});
      } else {
        setError(res?.message || t('driver.loadAssignedFailed', 'Unable to load assigned deliveries.'));
      }
    } catch (err) {
      setError(err?.message || t('driver.connectFailed', 'Unable to connect to the delivery service.'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadAssignedDeliveries();
  }, [loadAssignedDeliveries]);

  const filteredDeliveries = useMemo(() => {
    if (filter === 'active') {
      return deliveries.filter((d) => ['assigned', 'processing', 'ready_for_dispatch'].includes(d.status));
    }
    if (filter === 'out_for_delivery') {
      return deliveries.filter((d) => ['dispatched', 'out_for_delivery', 'in_transit'].includes(d.status));
    }
    if (filter === 'delivered') {
      return deliveries.filter((d) => d.status === 'delivered');
    }
    return deliveries;
  }, [deliveries, filter]);

  const handleStageUpdate = async (saleId, nextStatus) => {
    setBusySaleId(saleId);
    setError('');
    setFeedback('');
    try {
      const note = String(notesBySale[saleId] || '').trim() || null;
      const res = await updateDeliveryStatus(saleId, { status: nextStatus, note, by_sale: true });
      if (res?.success) {
        setFeedback(t('driver.orderUpdatedMsg', 'Order #{{id}} updated to {{status}}.', {
          id: saleId,
          status: t(`orders.status.${nextStatus}`, formatStatusLabel(nextStatus))
        }));
        setNotesBySale((prev) => ({ ...prev, [saleId]: '' }));
        await loadAssignedDeliveries();
      } else {
        setError(res?.message || t('driver.updateStageFailed', 'Could not update delivery stage.'));
      }
    } catch (err) {
      setError(err?.message || t('driver.updateStageFailed', 'Could not update delivery stage.'));
    } finally {
      setBusySaleId(null);
    }
  };

  return (
    <AdminPageShell accent="#06b6d4">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Driver Header */}
        <div className="rounded-2xl bg-slate-900/80 border border-cyan-500/30 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
              {t('driver.portalBadge', 'BeveraFlow Company Driver Portal')}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-2">
              {t('driver.queueTitle', { name: user?.full_name || 'Company Driver', defaultValue: `${user?.full_name || 'Company Driver'}'s Delivery Queue` })}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              {t('driver.queueSubtitle', 'Showing only company-vehicle orders assigned to your account.')}
            </p>
          </div>
          <button
            type="button"
            onClick={loadAssignedDeliveries}
            disabled={loading}
            className="px-4 py-2 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs sm:text-sm font-semibold disabled:opacity-50 keep-white"
          >
            {loading ? t('common.refreshing', 'Refreshing...') : t('driver.refreshQueue', 'Refresh Queue')}
          </button>
        </div>

        {/* Driver Queue KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-900/75 border border-white/10 p-3.5">
            <p className="text-[11px] uppercase font-semibold text-slate-400">{t('driver.myAssigned', 'My Assigned')}</p>
            <p className="text-2xl font-bold text-white mt-1">{summary.total_orders ?? deliveries.length}</p>
          </div>
          <div className="rounded-xl bg-slate-900/75 border border-blue-500/20 p-3.5">
            <p className="text-[11px] uppercase font-semibold text-slate-400">{t('driver.readyPreparing', 'Ready / Preparing')}</p>
            <p className="text-2xl font-bold text-sky-300 mt-1">
              {(summary.ready_or_assigned ?? 0) + (summary.confirmed_or_processing ?? 0)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/75 border border-cyan-500/20 p-3.5">
            <p className="text-[11px] uppercase font-semibold text-slate-400">{t('driver.outForDelivery', 'Out for Delivery')}</p>
            <p className="text-2xl font-bold text-cyan-300 mt-1">{summary.out_for_delivery ?? 0}</p>
          </div>
          <div className="rounded-xl bg-slate-900/75 border border-emerald-500/20 p-3.5">
            <p className="text-[11px] uppercase font-semibold text-slate-400">{t('orders.status.delivered', 'Delivered')}</p>
            <p className="text-2xl font-bold text-emerald-300 mt-1">{summary.delivered ?? 0}</p>
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `${t('common.all', 'All')} (${deliveries.length})` },
            { id: 'active', label: t('driver.assignedPreparing', 'Assigned / Preparing') },
            { id: 'out_for_delivery', label: t('driver.outForDelivery', 'Out for Delivery') },
            { id: 'delivered', label: t('orders.status.delivered', 'Delivered') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold border transition ${
                filter === tab.id
                  ? 'bg-cyan-600 text-white keep-white border-cyan-400'
                  : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm">
            {error}
          </div>
        )}
        {feedback && (
          <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-sm">
            {feedback}
          </div>
        )}

        {/* Assigned Orders List */}
        {loading ? (
          <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center text-slate-400 text-sm">
            {t('driver.loadingAssigned', 'Loading assigned deliveries...')}
          </div>
        ) : filteredDeliveries.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center text-slate-400 text-sm">
            {t('driver.noAssignedInView', 'No assigned deliveries in this view.')}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredDeliveries.map((d) => {
              const actions =
                (d.is_dispatch_eligible ?? (d.payment_status === 'paid' && d.sale_status !== 'voided'))
                  ? DRIVER_NEXT_ACTIONS[d.status] || []
                  : [];
              const phoneHref = d.customer_phone ? `tel:${String(d.customer_phone).replace(/\s+/g, '')}` : null;
              const statusMeta = getOrderStatusMeta(d);

              return (
                <article
                  key={d.sale_id}
                  className="rounded-2xl bg-slate-900/85 border border-slate-700/80 p-4 sm:p-5 space-y-4 shadow-lg"
                >
                  {/* Top Bar */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-white">{t('orders.orderNumber', 'Order #{{id}}', { id: d.sale_id })}</span>
                        {d.driver_vehicle && (
                          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-cyan-500/30">
                            {d.driver_vehicle}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {t('deliveries.assigned', 'Assigned')}: {formatDateTime(d.driver_assigned_at || d.created_at)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase border ${
                          (d.is_dispatch_eligible ?? d.payment_status === 'paid')
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {(d.is_dispatch_eligible ?? d.payment_status === 'paid')
                          ? t('driver.dispatchReady', 'Dispatch Ready')
                          : t('driver.awaitingClearance', 'Awaiting Clearance')}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase border ${statusMeta.badgeClass}`}
                      >
                        {t(`orders.status.${statusMeta.key}`, statusMeta.label)}
                      </span>
                    </div>
                  </div>

                  {/* Customer & Location Highlight Card */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs sm:text-sm">
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t('driver.customerContact', 'Customer Contact')}</p>
                      <p className="text-base font-bold text-white">{d.customer_name || d.retailer_name}</p>
                      {phoneHref ? (
                        <a
                          href={phoneHref}
                          className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-sm"
                        >
                          <span>{t('driver.callLabel', 'Call')}:</span>
                          <span className="font-mono underline">{d.customer_phone}</span>
                        </a>
                      ) : (
                        <p className="text-slate-400">{t('driver.phoneNotProvided', 'Phone not provided')}</p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t('driver.destination', 'Destination')}</p>
                        {d.zone && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">
                            {d.zone}
                          </span>
                        )}
                      </div>
                      <p className="text-slate-100 font-medium">{d.address || t('driver.addressPending', 'Address pending')}</p>
                      <div className="text-xs text-slate-300 space-y-0.5">
                        {d.delivery_subcity && <p>{t('driver.subcityArea', 'Sub-city / Area')}: {d.delivery_subcity}</p>}
                        {d.delivery_kebele && <p>{t('deliveries.kebeleLabel', 'Kebele')}: {d.delivery_kebele}</p>}
                        {d.delivery_house_no && <p>{t('driver.houseBldg', 'House / Bldg')}: {d.delivery_house_no}</p>}
                        {d.delivery_landmark && (
                          <p className="text-amber-200 font-medium">{t('deliveries.landmarkLabel', 'Landmark')}: {d.delivery_landmark}</p>
                        )}
                      </div>
                      {d.delivery_lat && d.delivery_lng && (
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${d.delivery_lat}&mlon=${d.delivery_lng}#map=17/${d.delivery_lat}/${d.delivery_lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-xs font-semibold text-cyan-400 hover:underline"
                        >
                          {t('driver.openGpsPin', 'Open GPS Pin')} ({d.delivery_lat}, {d.delivery_lng}) &rarr;
                        </a>
                      )}
                      {(d.order_notes || d.delivery_notes) && (
                        <div className="p-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300">
                          <strong>{t('driver.instructions', 'Instructions')}:</strong> {d.order_notes || d.delivery_notes}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Items & Quantities */}
                  <div className="rounded-xl bg-slate-950/45 border border-slate-800 p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                      {t('driver.itemsToDeliver', 'Items to Deliver')} ({Array.isArray(d.items) ? d.items.length : d.item_count || 0})
                    </p>
                    <div className="divide-y divide-slate-800/80 text-xs sm:text-sm">
                      {(d.items || []).map((it) => (
                        <div key={it.item_id || it.product_id} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="text-slate-200 font-medium">
                            {it.brand_name ? `${it.brand_name} ` : ''}
                            {it.product_name} {it.size ? `(${it.size})` : ''}
                          </span>
                          <span className="font-bold text-cyan-300 shrink-0">
                            × {it.quantity} {it.sale_unit || ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {d.customer_confirmed_at && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                      {t('driver.customerConfirmedReceiptAt', 'Customer confirmed delivery receipt on {{date}}.', { date: formatDateTime(d.customer_confirmed_at) })}
                    </div>
                  )}

                  {/* Driver Stage Actions */}
                  {actions.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-2.5">
                      <input
                        type="text"
                        value={notesBySale[d.sale_id] || ''}
                        onChange={(e) => setNotesBySale((prev) => ({ ...prev, [d.sale_id]: e.target.value }))}
                        placeholder={t('driver.notePlaceholder', 'Optional delivery note (e.g., handed to receiver at gate)...')}
                        className="w-full px-3 py-2 min-h-[42px] rounded-xl bg-slate-800 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500"
                      />
                      <div className="flex flex-wrap gap-2">
                        {actions.map((act) => (
                          <button
                            key={act.status}
                            type="button"
                            disabled={busySaleId === d.sale_id}
                            onClick={() => handleStageUpdate(d.sale_id, act.status)}
                            className={`flex-1 sm:flex-none px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold transition disabled:opacity-50 ${act.cls}`}
                          >
                            {busySaleId === d.sale_id ? t('common.updating', 'Updating...') : t(act.labelKey, act.label)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AdminPageShell>
  );
}
