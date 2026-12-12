import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  listDeliveries,
  getDeliveryOrderDetail,
  assignDeliveryDriver,
  updateDeliveryStatus,
  requestOrderCorrection,
  approveOrderCorrection,
  finalCancelOnlineOrder,
  updateOrderRefundStatus,
  listAdminOrderRequests,
  approveAdminOrderRequest,
  rejectAdminOrderRequest,
  rejectAdminOnlineOrder,
  listAdminOrderReturns,
  inspectAdminOrderReturn,
  chapaVerify,
  listCompanyDrivers,
  provisionCompanyDriver,
} from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import OrderDetailModal from '../../components/admin/OrderDetailModal';
import OrderDriverAssignment from '../../components/admin/OrderDriverAssignment';
import ModalPortal from '../../components/common/ModalPortal';
import ToastContainer from '../../components/common/ToastContainer';
import { getOrderStatusMeta } from '../../utils/orderStatus';

export default function DeliveriesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({});
  const [pagination, setPagination] = useState({ page: 1, page_size: 25, total: 0, total_pages: 1 });
  const [drivers, setDrivers] = useState([]);

  // Tabs & Filters (separate Delivery and Pickup views)
  const [fulfillmentTab, setFulfillmentTab] = useState(user?.role === 'driver' ? 'owner_delivery' : 'all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [toasts, setToasts] = useState([]);
  const [selectedDrivers, setSelectedDrivers] = useState({});
  const [assigningSaleId, setAssigningSaleId] = useState(null);
  const [modalSaleId, setModalSaleId] = useState(null);
  const [modalDetail, setModalDetail] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((type, title, message) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
  }, []);
  const [provisionDriver, setProvisionDriver] = useState(null);
  const [provisionEmail, setProvisionEmail] = useState('');
  const [provisionPassword, setProvisionPassword] = useState('');
  const [provisionBusy, setProvisionBusy] = useState(false);
  const [provisionErr, setProvisionErr] = useState('');

  // Customer Correction & Cancellation Requests tab (Admin / Manager)
  const isAdminOrManager = ['admin', 'manager'].includes(user?.role);
  const [requestsData, setRequestsData] = useState({
    items: [],
    summary: { total: 0, pending: 0, approved: 0, rejected: 0 },
    pagination: { page: 1, page_size: 25, total: 0, total_pages: 1 },
  });
  const [reqStatusFilter, setReqStatusFilter] = useState('pending');
  const [reqTypeFilter, setReqTypeFilter] = useState('');
  const [reqPage, setReqPage] = useState(1);
  const [reqLoading, setReqLoading] = useState(false);
  const [reviewReq, setReviewReq] = useState(null);
  const [reviewExplanation, setReviewExplanation] = useState('');
  const [reviewCustomerMsg, setReviewCustomerMsg] = useState('');
  const [reviewInternalNote, setReviewInternalNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Order Returns & Warehouse Inspection tab
  const [returnsData, setReturnsData] = useState({
    items: [],
    summary: { total: 0, requested: 0, approved: 0, rejected: 0 },
    pagination: { page: 1, page_size: 25, total: 0, total_pages: 1 },
  });
  const [retStatusFilter, setRetStatusFilter] = useState('requested');
  const [retLoading, setRetLoading] = useState(false);
  const [inspectReturn, setInspectReturn] = useState(null);
  const [inspectFormItems, setInspectFormItems] = useState([]);
  const [inspectDecision, setInspectDecision] = useState('approve');
  const [inspectRefundDecision, setInspectRefundDecision] = useState('none');
  const [inspectRefundAmt, setInspectRefundAmt] = useState('0');
  const [inspectRefundRef, setInspectRefundRef] = useState('');
  const [inspectAdminNote, setInspectAdminNote] = useState('');
  const [inspectRejectionReason, setInspectRejectionReason] = useState('');
  const [inspectBusy, setInspectBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    if (fulfillmentTab === 'requests') return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (fulfillmentTab) qs.set('fulfillment_type', fulfillmentTab);
      if (debouncedSearch) qs.set('search', debouncedSearch);
      if (deliveryStatus) qs.set('delivery_status', deliveryStatus);
      if (paymentStatus) qs.set('payment_status', paymentStatus);
      if (dateFrom) qs.set('date_from', dateFrom);
      if (dateTo) qs.set('date_to', dateTo);
      qs.set('page', String(page));
      qs.set('page_size', '25');

      const res = await listDeliveries(qs.toString());
      if (res?.success) {
        const payload = res.data;
        if (Array.isArray(payload)) {
          setItems(payload);
        } else {
          setItems(payload?.items || []);
          setSummary(payload?.summary_counts || {});
          setPagination(payload?.pagination || { page: 1, page_size: 25, total: 0, total_pages: 1 });
        }
      } else {
        setError(res?.message || t('deliveries.loadQueueFailed', 'Failed to load fulfillment queue'));
      }
    } catch (err) {
      setError(err.message || t('common.connectServerFailed', 'Failed to connect to server'));
    } finally {
      setLoading(false);
    }
  }, [fulfillmentTab, debouncedSearch, deliveryStatus, paymentStatus, dateFrom, dateTo, page, t]);

  const loadRequests = useCallback(async () => {
    if (!isAdminOrManager) return;
    setReqLoading(true);
    try {
      const qs = new URLSearchParams();
      if (reqStatusFilter) qs.set('status', reqStatusFilter);
      if (reqTypeFilter) qs.set('request_type', reqTypeFilter);
      if (debouncedSearch) qs.set('search', debouncedSearch);
      qs.set('page', String(reqPage));
      qs.set('page_size', '25');
      const res = await listAdminOrderRequests(qs.toString());
      if (res?.success && res.data) {
        setRequestsData({
          items: res.data.items || [],
          summary: res.data.summary || { total: 0, pending: 0, approved: 0, rejected: 0 },
          pagination: res.data.pagination || { page: 1, page_size: 25, total: 0, total_pages: 1 },
        });
      }
    } catch (err) {
      if (fulfillmentTab === 'requests') {
        setError(err.message || t('deliveries.loadRequestsFailed', 'Failed to load customer requests'));
      }
    } finally {
      setReqLoading(false);
    }
  }, [isAdminOrManager, reqStatusFilter, reqTypeFilter, debouncedSearch, reqPage, fulfillmentTab, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const loadReturns = useCallback(async () => {
    if (!isAdminOrManager) return;
    setRetLoading(true);
    try {
      const qs = new URLSearchParams();
      if (retStatusFilter) qs.set('status', retStatusFilter);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      const res = await listAdminOrderReturns(qs.toString());
      if (res?.success && res.data) setReturnsData(res.data);
    } catch (err) {
      if (fulfillmentTab === 'returns') setError(err.message || t('deliveries.loadReturnsFailed', 'Failed to load returns'));
    } finally {
      setRetLoading(false);
    }
  }, [isAdminOrManager, retStatusFilter, debouncedSearch, fulfillmentTab, t]);

  useEffect(() => {
    loadReturns();
  }, [loadReturns]);

  const loadDrivers = useCallback(async () => {
    if (!['admin', 'manager'].includes(user?.role)) return;
    try {
      const dRes = await listCompanyDrivers();
      if (dRes?.success && Array.isArray(dRes.data)) {
        setDrivers(dRes.data);
      }
    } catch {
      // Ignore transient driver list failure
    }
  }, [user?.role]);

  useEffect(() => {
    loadDrivers();
  }, [loadDrivers]);

  const handleProvisionDriverSubmit = async (e) => {
    e.preventDefault();
    if (!provisionDriver) return;
    setProvisionBusy(true);
    setProvisionErr('');
    try {
      const res = await provisionCompanyDriver(provisionDriver.company_driver_id, {
        email: provisionEmail.trim(),
        password: provisionPassword,
      });
      if (res?.success) {
        setFeedback(
          t('deliveries.driverLoginProvisioned', 'Driver login provisioned for {{name}} ({{username}}).', {
            name: provisionDriver.full_name,
            username: provisionDriver.suggested_username
          })
        );
        setProvisionDriver(null);
        setProvisionEmail('');
        setProvisionPassword('');
        await loadDrivers();
      } else {
        setProvisionErr(res?.message || t('deliveries.provisionDriverFailed', 'Could not create driver login account.'));
      }
    } catch (err) {
      setProvisionErr(err?.message || t('deliveries.provisionDriverFailed', 'Could not create driver login account.'));
    } finally {
      setProvisionBusy(false);
    }
  };

  const openOrderDetail = async (saleId) => {
    setModalSaleId(saleId);
    setModalLoading(true);
    setModalDetail(null);
    try {
      const res = await getDeliveryOrderDetail(saleId);
      if (res?.success) setModalDetail(res.data);
      else setError(res?.message || t('deliveries.loadDetailFailed', 'Failed to load order details'));
    } catch (err) {
      setError(err.message);
    } finally {
      setModalLoading(false);
    }
  };

  const handleSelectDriver = useCallback((saleId, companyDriverIdStr) => {
    setSelectedDrivers((prev) => ({ ...prev, [saleId]: companyDriverIdStr }));
  }, []);

  const handleAssignDriver = async (saleId, companyDriverId) => {
    setAssigningSaleId(saleId);
    if (modalSaleId === saleId) setModalBusy(true);
    setError('');
    setFeedback('');
    try {
      const res = await assignDeliveryDriver(saleId, { company_driver_id: companyDriverId }, true);
      if (res?.success) {
        const drvName = res.data?.driver_name || t('deliveries.officialDriverFallback', 'Official Driver');
        const drvVehicle = res.data?.driver_vehicle ? ` (${res.data.driver_vehicle})` : '';
        const msg = t('deliveries.assignedDriverOrderMsg', 'Assigned {{driver}}{{vehicle}} to Order #{{id}}.', {
          driver: drvName,
          vehicle: drvVehicle,
          id: saleId
        });
        setFeedback(msg);
        addToast('success', t('deliveries.driverAssignedToast', 'Driver Assigned'), msg);
        setSelectedDrivers((prev) => ({ ...prev, [saleId]: '' }));
        await Promise.all([
          load(),
          loadDrivers(),
          modalSaleId === saleId ? openOrderDetail(saleId) : Promise.resolve(),
        ]);
        return true;
      }
      const errMsg = res?.message || t('deliveries.assignDriverFailed', 'Failed to assign driver');
      setError(errMsg);
      addToast('error', t('deliveries.assignmentFailedToast', 'Assignment Failed'), errMsg);
      return false;
    } catch (err) {
      const errMsg = err?.message || t('deliveries.assignDriverFailed', 'Failed to assign driver');
      setError(errMsg);
      addToast('error', t('deliveries.assignmentFailedToast', 'Assignment Failed'), errMsg);
      return false;
    } finally {
      setAssigningSaleId(null);
      if (modalSaleId === saleId) setModalBusy(false);
    }
  };

  const handleTransitionStatus = async (saleId, status, note, customerMessage) => {
    setModalBusy(true);
    setError('');
    try {
      const payload = { status, note: note || null, by_sale: true };
      if (customerMessage && customerMessage.trim()) {
        payload.customer_message = customerMessage.trim();
      }
      const res = await updateDeliveryStatus(saleId, payload);
      if (res?.success) {
        setFeedback(t('deliveries.orderStatusUpdatedMsg', 'Order #{{id}} updated to "{{status}}"', { id: saleId, status: status.replace(/_/g, ' ') }));
        await Promise.all([load(), openOrderDetail(saleId)]);
      } else {
        setError(res?.message || t('deliveries.statusUpdateFailed', 'Could not update status'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleReverifyChapa = async (txRef) => {
    setModalBusy(true);
    setError('');
    try {
      const res = await chapaVerify(txRef);
      if (res?.success) {
        setFeedback(t('deliveries.chapaVerifiedMsg', 'Chapa {{ref}} verification checked: {{status}}', { ref: txRef, status: res.data?.status || t('common.updated', 'updated') }));
        if (modalSaleId) await openOrderDetail(modalSaleId);
        await load();
      } else {
        setError(res?.message || t('deliveries.verificationFailed', 'Verification failed'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleRequestCorrection = async (saleId, message) => {
    setModalBusy(true);
    setError('');
    try {
      const res = await requestOrderCorrection(saleId, { message });
      if (res?.success) {
        setFeedback(t('deliveries.correctionRequestedMsg', 'Correction requested for Order #{{id}}', { id: saleId }));
        setModalDetail(res.data);
        await load();
      } else {
        setError(res?.message || t('deliveries.requestCorrectionFailed', 'Failed to request correction'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleApproveCorrection = async (saleId, note) => {
    setModalBusy(true);
    setError('');
    try {
      const res = await approveOrderCorrection(saleId, { note: note || null });
      if (res?.success) {
        setFeedback(t('deliveries.correctionApprovedMsg', 'Correction approved for Order #{{id}}', { id: saleId }));
        setModalDetail(res.data);
        await load();
      } else {
        setError(res?.message || t('deliveries.approveCorrectionFailed', 'Failed to approve correction'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleFinalCancel = async (saleId, reason) => {
    setModalBusy(true);
    setError('');
    try {
      const res = await finalCancelOnlineOrder(saleId, { reason });
      if (res?.success) {
        setFeedback(t('deliveries.orderPermanentlyCancelledMsg', 'Order #{{id}} permanently cancelled', { id: saleId }));
        setModalDetail(res.data);
        await load();
      } else {
        setError(res?.message || t('deliveries.cancelOrderFailed', 'Failed to cancel order'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleRejectOrder = async (saleId, reason) => {
    setModalBusy(true);
    setError('');
    try {
      const res = await rejectAdminOnlineOrder(saleId, { reason });
      if (res?.success) {
        setFeedback(t('deliveries.orderRejectedMsg', 'Order #{{id}} rejected', { id: saleId }));
        setModalDetail(res.data);
        await load();
      } else {
        setError(res?.message || t('deliveries.rejectOrderFailed', 'Failed to reject order'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const openInspectReturn = (ret) => {
    setInspectReturn(ret);
    setInspectDecision('approve');
    setInspectRefundDecision('none');
    setInspectRefundAmt('0');
    setInspectRefundRef('');
    setInspectAdminNote('');
    setInspectRejectionReason('');
    setInspectFormItems(
      (ret.items || []).map((ri) => ({
        return_item_id: ri.return_item_id,
        product_name: ri.product_name,
        size: ri.size,
        unit: ri.unit,
        requested_quantity: ri.requested_quantity,
        sellable_quantity: ri.requested_quantity,
        damaged_quantity: 0,
        expired_quantity: 0,
        unsuitable_quantity: 0,
        inspection_note: '',
      }))
    );
  };

  const handleSubmitInspectReturn = async (e) => {
    e.preventDefault();
    if (!inspectReturn) return;
    setInspectBusy(true);
    setError('');
    try {
      const payload =
        inspectDecision === 'reject'
          ? {
              decision: 'reject',
              rejection_reason: inspectRejectionReason.trim(),
              admin_note: inspectAdminNote.trim() || null,
            }
          : {
              decision: 'approve',
              items: inspectFormItems.map((it) => ({
                return_item_id: it.return_item_id,
                received_quantity:
                  Number(it.sellable_quantity || 0) +
                  Number(it.damaged_quantity || 0) +
                  Number(it.expired_quantity || 0) +
                  Number(it.unsuitable_quantity || 0),
                sellable_quantity: Number(it.sellable_quantity || 0),
                damaged_quantity: Number(it.damaged_quantity || 0),
                expired_quantity: Number(it.expired_quantity || 0),
                unsuitable_quantity: Number(it.unsuitable_quantity || 0),
                inspection_note: it.inspection_note?.trim() || null,
              })),
              refund_decision: inspectRefundDecision,
              refund_amount: Number(inspectRefundAmt || 0),
              refund_reference: inspectRefundRef.trim() || null,
              admin_note: inspectAdminNote.trim() || null,
            };

      const res = await inspectAdminOrderReturn(inspectReturn.return_id, payload);
      if (res?.success) {
        setFeedback(t('deliveries.returnInspectedMsg', 'Return #{{id}} inspection completed.', { id: inspectReturn.return_id }));
        setInspectReturn(null);
        await Promise.all([load(), loadReturns()]);
      } else {
        setError(res?.message || t('deliveries.saveReturnInspectionFailed', 'Failed to save return inspection'));
      }
    } catch (err) {
      setError(err.message || t('deliveries.saveReturnInspectionFailed', 'Failed to save return inspection'));
    } finally {
      setInspectBusy(false);
    }
  };

  const handleUpdateRefundStatus = async (saleId, payload) => {
    setModalBusy(true);
    setError('');
    try {
      const res = await updateOrderRefundStatus(saleId, payload);
      if (res?.success) {
        setFeedback(t('deliveries.refundStatusUpdatedMsg', 'Refund status updated to "{{status}}" for Order #{{id}}', { status: payload.refund_status, id: saleId }));
        setModalDetail(res.data);
        await load();
      } else {
        setError(res?.message || t('deliveries.refundStatusUpdateFailed', 'Failed to update refund status'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
    }
  };

  const handleApproveOrderRequest = async (requestId, payload) => {
    setModalBusy(true);
    setReviewBusy(true);
    setError('');
    try {
      const res = await approveAdminOrderRequest(requestId, payload);
      if (res?.success) {
        setFeedback(t('deliveries.customerRequestApprovedMsg', 'Customer Request #{{id}} approved.', { id: requestId }));
        setReviewReq(null);
        setReviewExplanation('');
        setReviewCustomerMsg('');
        setReviewInternalNote('');
        await Promise.all([
          load(),
          loadRequests(),
          modalSaleId ? openOrderDetail(modalSaleId) : Promise.resolve(),
        ]);
      } else {
        setError(res?.message || t('deliveries.approveRequestFailed', 'Failed to approve customer request'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
      setReviewBusy(false);
    }
  };

  const handleRejectOrderRequest = async (requestId, payload) => {
    setModalBusy(true);
    setReviewBusy(true);
    setError('');
    try {
      const res = await rejectAdminOrderRequest(requestId, payload);
      if (res?.success) {
        setFeedback(t('deliveries.customerRequestRejectedMsg', 'Customer Request #{{id}} rejected.', { id: requestId }));
        setReviewReq(null);
        setReviewExplanation('');
        setReviewCustomerMsg('');
        setReviewInternalNote('');
        await Promise.all([
          load(),
          loadRequests(),
          modalSaleId ? openOrderDetail(modalSaleId) : Promise.resolve(),
        ]);
      } else {
        setError(res?.message || t('deliveries.rejectRequestFailed', 'Failed to reject customer request'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setModalBusy(false);
      setReviewBusy(false);
    }
  };

  return (
    <AdminPageShell accent="#06b6d4">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <div className="w-full max-w-7xl mx-auto space-y-5 overflow-x-hidden">
        <PageHeader
          title={t('deliveries.pageTitle', 'Order Fulfillment & Deliveries')}
          subtitle={t('deliveries.pageSubtitle', 'Manage Chapa online deliveries and warehouse pickups')}
          fallbackTo="/admin"
        />

        {error && (
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-sm">{error}</div>
        )}
        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm">
            {feedback}
          </div>
        )}

        {/* 9 KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2.5">
          {[
            { label: t('deliveries.kpiTotalOrders', 'Total Orders'), val: summary.total_orders ?? 0, cls: 'text-white' },
            { label: t('deliveries.kpiPendingConfirm', 'Pending Confirm'), val: summary.pending_confirmation ?? summary.pending ?? 0, cls: 'text-amber-300' },
            { label: t('deliveries.kpiConfirmed', 'Confirmed'), val: summary.confirmed ?? 0, cls: 'text-blue-300' },
            { label: t('deliveries.kpiProcessing', 'Processing'), val: summary.processing ?? 0, cls: 'text-purple-300' },
            { label: t('deliveries.kpiReadyDispatch', 'Ready Dispatch'), val: summary.ready_for_dispatch ?? summary.ready_or_assigned ?? 0, cls: 'text-indigo-300' },
            { label: t('deliveries.kpiDispatched', 'Dispatched'), val: summary.dispatched ?? summary.out_for_delivery ?? 0, cls: 'text-cyan-300' },
            { label: t('deliveries.kpiDelivered', 'Delivered'), val: summary.delivered ?? 0, cls: 'text-emerald-300' },
            { label: t('deliveries.kpiCancelRequests', 'Cancel Requests'), val: summary.cancellation_requests ?? 0, cls: 'text-red-300' },
            { label: t('deliveries.kpiReturnRequests', 'Return Requests'), val: summary.return_requests ?? returnsData.summary?.requested ?? 0, cls: 'text-orange-300' },
          ].map((k) => (
            <div key={k.label} className="rounded-xl bg-slate-900/70 border border-white/10 p-3">
              <p className="text-[10px] uppercase font-semibold text-slate-400 truncate">{k.label}</p>
              <p className={`text-xl font-bold mt-1 ${k.cls}`}>{k.val}</p>
            </div>
          ))}
        </div>

        {/* Company Fleet Bar (Official Drivers Only) */}
        {['admin', 'manager'].includes(user?.role) && drivers.length > 0 && (
          <div className="rounded-2xl bg-slate-900/70 border border-cyan-500/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                {t('deliveries.officialFleetTitle', 'Official Company Delivery Vehicles')}
              </p>
              <p className="text-xs text-slate-400">
                {t('deliveries.officialFleetHint', 'Only active company vehicle drivers can be assigned to paid delivery orders.')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {drivers.map((drv) => (
                <div
                  key={drv.company_driver_id}
                  className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-700/80 text-xs flex flex-wrap items-center gap-2"
                >
                  <div>
                    <span className="font-bold text-white">{drv.full_name}</span>
                    <span className="text-cyan-300 ml-1.5">• {drv.vehicle_label}</span>
                    <a
                      href={`tel:${String(drv.phone || '').replace(/\s+/g, '')}`}
                      className="text-emerald-300 ml-1.5 underline"
                    >
                      {drv.phone}
                    </a>
                  </div>
                  {drv.has_login_account ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {t('deliveries.loginReadyBadge', 'Login Ready ({{username}})', { username: drv.suggested_username })}
                    </span>
                  ) : user?.role === 'admin' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProvisionDriver(drv);
                        setProvisionEmail(`${drv.suggested_username}@wube.local`);
                        setProvisionPassword('');
                        setProvisionErr('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white text-[11px] font-semibold"
                    >
                      {t('deliveries.createLoginAccount', 'Create Login Account')}
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      {t('deliveries.needsAdminLoginSetup', 'Needs Admin Login Setup')}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Separate Delivery vs Warehouse Pickup & Customer Requests Tabs */}
        {user?.role !== 'driver' && (
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `${t('deliveries.tabAllOrders', 'All Orders')} (${summary.total_orders ?? 0})` },
              { id: 'owner_delivery', label: `${t('deliveries.tabDeliveries', 'Deliveries')} (${summary.delivery_orders ?? 0})` },
              { id: 'pickup', label: `${t('deliveries.tabWarehousePickup', 'Warehouse Pickup')} (${summary.pickup_orders ?? 0})` },
              ...(isAdminOrManager
                ? [
                    {
                      id: 'requests',
                      label: `${t('deliveries.tabCustomerRequests', 'Customer Requests')} (${summary.pending_customer_requests ?? requestsData.summary?.pending ?? 0})`,
                      highlight: (summary.pending_customer_requests ?? requestsData.summary?.pending ?? 0) > 0,
                    },
                    {
                      id: 'returns',
                      label: `${t('deliveries.tabReturnsInspection', 'Returns & Inspection')} (${summary.return_requests ?? returnsData.summary?.requested ?? 0})`,
                      highlight: (summary.return_requests ?? returnsData.summary?.requested ?? 0) > 0,
                    },
                  ]
                : []),
            ].map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => {
                  setFulfillmentTab(tabItem.id);
                  setPage(1);
                  setReqPage(1);
                }}
                className={`px-4 py-2 min-h-[42px] rounded-xl text-sm font-semibold border transition flex items-center gap-2 ${
                  fulfillmentTab === tabItem.id
                    ? 'bg-cyan-600 text-white keep-white border-cyan-500'
                    : tabItem.highlight
                      ? 'bg-amber-500/15 text-amber-200 border-amber-500/40 hover:bg-amber-500/25'
                      : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-slate-800'
                }`}
              >
                <span>{tabItem.label}</span>
              </button>
            ))}
          </div>
        )}

        {fulfillmentTab === 'requests' && isAdminOrManager ? (
          <div className="space-y-4">
            {/* Requests Summary + Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-900/60 p-4 rounded-2xl border border-white/5">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('deliveries.searchRequestsPlaceholder', 'Search order #, name, phone, reason...')}
                className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
              />
              <select
                value={reqStatusFilter}
                onChange={(e) => { setReqStatusFilter(e.target.value); setReqPage(1); }}
                className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
              >
                <option value="pending">{t('deliveries.pendingReviewCount', 'Pending Review')} ({requestsData.summary?.pending ?? 0})</option>
                <option value="approved">{t('deliveries.approvedCount', 'Approved')} ({requestsData.summary?.approved ?? 0})</option>
                <option value="rejected">{t('deliveries.rejectedCount', 'Rejected')} ({requestsData.summary?.rejected ?? 0})</option>
                <option value="">{t('deliveries.allRequestStatuses', 'All Request Statuses')} ({requestsData.summary?.total ?? 0})</option>
              </select>
              <select
                value={reqTypeFilter}
                onChange={(e) => { setReqTypeFilter(e.target.value); setReqPage(1); }}
                className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
              >
                <option value="">{t('deliveries.allRequestTypes', 'All Request Types')}</option>
                <option value="address_correction">{t('deliveries.addressCorrection', 'Address Correction')}</option>
                <option value="order_correction">{t('deliveries.orderCorrection', 'Order Correction')}</option>
                <option value="cancellation">{t('deliveries.cancellationRequest', 'Cancellation Request')}</option>
              </select>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950/60 border border-white/5 text-xs text-slate-300">
                <span>{t('deliveries.pendingQueueLabel', 'Pending Queue:')}</span>
                <strong className="text-amber-300 text-sm">{requestsData.summary?.pending ?? 0}</strong>
              </div>
            </div>

            {reqLoading ? (
              <div className="py-12 text-center text-slate-400 rounded-2xl bg-slate-900/60 border border-white/5">
                {t('deliveries.loadingCustomerRequests', 'Loading customer requests...')}
              </div>
            ) : requestsData.items.length === 0 ? (
              <div className="py-12 text-center text-slate-400 rounded-2xl bg-slate-900/60 border border-white/5">
                {t('deliveries.noCustomerRequestsMatch', 'No customer correction or cancellation requests match the selected filter.')}
              </div>
            ) : (
              <div className="space-y-3">
                {requestsData.items.map((req) => {
                  const reqChanges = req.requested_changes && typeof req.requested_changes === 'object' ? req.requested_changes : {};
                  const currSnap = req.current_snapshot && typeof req.current_snapshot === 'object' ? req.current_snapshot : {};
                  const changeKeys = Object.keys(reqChanges);
                  return (
                    <div
                      key={req.request_id}
                      className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 sm:p-5 space-y-3 text-sm shadow-lg"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-white">{t('orders.orderNumber', 'Order #{{id}}', { id: req.sale_id })}</span>
                            <span className="text-xs text-slate-500">{t('deliveries.reqPrefix', 'Req')} #{req.request_id}</span>
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                              {String(req.request_type || '').replace(/_/g, ' ')}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase border ${
                                req.status === 'pending'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                  : req.status === 'approved'
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                              }`}
                            >
                              {t(`common.status_${req.status}`, req.status)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-800 text-slate-300 border border-slate-700 capitalize">
                              {t('deliveries.orderLabel', 'Order')}: {String(req.delivery_status || req.order_delivery_status || 'pending').replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300">
                            <strong className="text-white">{req.customer_name || req.retailer_name}</strong>
                            {req.customer_phone && (
                              <a
                                href={`tel:${String(req.customer_phone).replace(/\s+/g, '')}`}
                                className="text-emerald-300 font-semibold ml-2 underline"
                              >
                                {req.customer_phone}
                              </a>
                            )}
                            <span className="text-slate-500 ml-2">
                              • {formatDateTime(req.created_at)}
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openOrderDetail(req.sale_id)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-white/10"
                          >
                            {t('deliveries.viewFullOrder', 'View Full Order')}
                          </button>
                          {req.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewReq(req);
                                setReviewExplanation('');
                                setReviewCustomerMsg('');
                                setReviewInternalNote('');
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white keep-white text-xs font-semibold"
                            >
                              {t('deliveries.reviewAndDecide', 'Review & Decide')}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-200">
                        <span className="text-slate-400 font-semibold">{t('deliveries.customerReason', 'Customer Reason')}: </span>
                        {req.reason}
                      </div>

                      {changeKeys.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800 space-y-1">
                            <p className="text-[10px] uppercase font-semibold text-slate-500">{t('deliveries.currentOrderInfo', 'Current Order Info')}</p>
                            {changeKeys.map((k) => (
                              <p key={`req-curr-${req.request_id}-${k}`} className="text-slate-400">
                                <span className="text-slate-500">{k.replace(/_/g, ' ')}:</span>{' '}
                                {currSnap[k] || '—'}
                              </p>
                            ))}
                          </div>
                          <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-500/25 space-y-1">
                            <p className="text-[10px] uppercase font-semibold text-cyan-400">{t('deliveries.requestedChanges', 'Requested Changes')}</p>
                            {changeKeys.map((k) => (
                              <p key={`req-new-${req.request_id}-${k}`} className="text-cyan-200 font-medium">
                                <span className="text-cyan-400/80">{k.replace(/_/g, ' ')}:</span>{' '}
                                {reqChanges[k] || '—'}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}

                      {req.status !== 'pending' && (
                        <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs space-y-1">
                          {req.admin_response && (
                            <p className="text-slate-200">
                              <span className="text-slate-400 font-semibold">{t('deliveries.adminExplanationSent', 'Admin Explanation (sent to customer)')}: </span>
                              {req.admin_response}
                            </p>
                          )}
                          {req.customer_message && (
                            <p className="text-cyan-300">
                              <span className="font-semibold">{t('deliveries.customerMessage', 'Customer Message')}: </span>
                              {req.customer_message}
                            </p>
                          )}
                          {req.internal_note && (
                            <p className="text-amber-300/90">
                              <span className="font-semibold">{t('deliveries.privateInternalNote', 'Private Internal Note')}: </span>
                              {req.internal_note}
                            </p>
                          )}
                          {req.reviewed_by_name && (
                            <p className="text-[11px] text-slate-500">
                              {t('deliveries.decidedByOn', 'Decided by {{name}} on {{date}}', { name: req.reviewed_by_name, date: formatDateTime(req.reviewed_at) })}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {requestsData.pagination?.total_pages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
                <span>
                  {t('common.pageSummaryTotal', 'Page {{page}} of {{totalPages}} ({{total}} total)', {
                    page: requestsData.pagination.page,
                    totalPages: requestsData.pagination.total_pages,
                    total: requestsData.pagination.total
                  })}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={reqPage <= 1}
                    onClick={() => setReqPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40"
                  >
                    {t('common.previous', 'Previous')}
                  </button>
                  <button
                    type="button"
                    disabled={reqPage >= requestsData.pagination.total_pages}
                    onClick={() => setReqPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40"
                  >
                    {t('common.next', 'Next')}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : fulfillmentTab === 'returns' && isAdminOrManager ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-900/60 p-4 rounded-2xl border border-white/5">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('deliveries.searchReturnsPlaceholder', 'Search Return #, Order #, Customer...')}
                className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
              />
              <select
                value={retStatusFilter}
                onChange={(e) => setRetStatusFilter(e.target.value)}
                className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
              >
                <option value="requested">{t('deliveries.requestedCount', 'Requested')} ({returnsData.summary?.requested ?? 0})</option>
                <option value="approved">{t('deliveries.approvedCount', 'Approved')} ({returnsData.summary?.approved ?? 0})</option>
                <option value="rejected">{t('deliveries.rejectedCount', 'Rejected')} ({returnsData.summary?.rejected ?? 0})</option>
                <option value="all">{t('deliveries.allReturnStatuses', 'All Return Statuses')} ({returnsData.summary?.total ?? 0})</option>
              </select>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950/60 border border-white/5 text-xs text-slate-300">
                <span>{t('deliveries.pendingReturnInspection', 'Pending Return Inspection')}:</span>
                <strong className="text-orange-300 text-sm">{returnsData.summary?.requested ?? 0}</strong>
              </div>
            </div>

            {retLoading ? (
              <div className="py-12 text-center text-slate-400 rounded-2xl bg-slate-900/60 border border-white/5">
                {t('deliveries.loadingReturns', 'Loading order returns...')}
              </div>
            ) : returnsData.items.length === 0 ? (
              <div className="py-12 text-center text-slate-400 rounded-2xl bg-slate-900/60 border border-white/5">
                {returnsData.migration_required
                  ? t('deliveries.returnsMigrationRequired', 'Order returns table requires Migration 045 before live records are persisted.')
                  : t('deliveries.noReturnRequestsMatch', 'No return requests match the selected filter.')}
              </div>
            ) : (
              <div className="space-y-3">
                {returnsData.items.map((ret) => (
                  <div key={ret.return_id} className="rounded-2xl bg-slate-900/80 border border-orange-500/25 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-white text-sm">{t('deliveries.returnPrefix', 'Return')} #{ret.return_id}</span>
                        <span className="text-slate-400">{t('orders.orderNumber', 'Order #{{id}}', { id: ret.sale_id })}</span>
                        <span className="px-2.5 py-0.5 rounded-full uppercase font-bold bg-orange-500/20 text-orange-200 border border-orange-500/35">
                          {String(ret.status || '').replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openOrderDetail(ret.sale_id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                        >
                          {t('deliveries.viewOrder', 'View Order')}
                        </button>
                        {['requested', 'under_review'].includes(ret.status) && (
                          <button
                            type="button"
                            onClick={() => openInspectReturn(ret)}
                            className="px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white keep-white font-bold"
                          >
                            {t('deliveries.inspectAndDecide', 'Inspect & Decide')}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-slate-200">
                      <strong>{ret.customer_display_name}</strong> ({ret.customer_phone || 'N/A'}) • {formatDateTime(ret.created_at)}
                    </p>
                    <p className="text-slate-300"><span className="text-slate-400">{t('common.reason', 'Reason')}:</span> {ret.reason}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(ret.items || []).map((ri) => (
                        <div key={ri.return_item_id} className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                          <div className="font-semibold text-white">{ri.product_name} {ri.size ? `(${ri.size})` : ''}</div>
                          <div className="text-slate-400">
                            {t('deliveries.requestedShort', 'Requested')}: {ri.requested_quantity} {ri.unit}
                            {ret.status !== 'requested' ? ` • ${t('deliveries.sellable', 'Sellable')}: ${ri.sellable_quantity}, ${t('deliveries.damaged', 'Damaged')}: ${ri.damaged_quantity}, ${t('deliveries.expired', 'Expired')}: ${ri.expired_quantity}, ${t('deliveries.unsuitable', 'Unsuitable')}: ${ri.unsuitable_quantity}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-900/60 p-4 rounded-2xl border border-white/5">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('deliveries.searchOrdersPlaceholder', 'Search #ID, name, phone, Chapa ref...')}
            className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
          />
          <select
            value={paymentStatus}
            onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }}
            className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
          >
            <option value="">{t('deliveries.allPayments', 'All Payments')}</option>
            <option value="paid">{t('sales.paid', 'Paid')}</option>
            <option value="unpaid">{t('deliveries.unpaidPending', 'Unpaid / Pending')}</option>
          </select>
          <select
            value={deliveryStatus}
            onChange={(e) => { setDeliveryStatus(e.target.value); setPage(1); }}
            className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white"
          >
            <option value="">{t('deliveries.allFulfillmentStatuses', 'All Fulfillment Statuses')}</option>
            <option value="awaiting_payment">{t('deliveries.awaitingChapaPayment', 'Awaiting Chapa Payment')}</option>
            <option value="pending_confirmation">{t('orders.status.pending', 'Pending Confirmation')}</option>
            <option value="confirmed">{t('orders.status.confirmed', 'Confirmed')}</option>
            <option value="processing">{t('orders.status.processing', 'Processing')}</option>
            <option value="ready_for_dispatch">{t('deliveries.readyForDispatchOrPickup', 'Ready for Dispatch / Pickup')}</option>
            <option value="assigned">{t('deliveries.assignedToDriver', 'Assigned to Driver')}</option>
            <option value="dispatched">{t('orders.status.dispatched', 'Dispatched')}</option>
            <option value="delivered">{t('deliveries.deliveredOrPickedUp', 'Delivered / Picked Up')}</option>
            <option value="failed_delivery">{t('deliveries.failedDelivery', 'Failed Delivery')}</option>
            <option value="cancelled">{t('orders.status.cancelled', 'Cancelled')}</option>
            <option value="rejected">{t('orders.status.rejected', 'Rejected')}</option>
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white dark:[color-scheme:dark]"
            aria-label={t('common.dateFrom', 'Date from')}
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            className="px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-white/10 text-sm text-white dark:[color-scheme:dark]"
            aria-label={t('common.dateTo', 'Date to')}
          />
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900/60 border-b border-white/10">
              <tr>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase">{t('deliveries.colOrderCustomer', 'Order & Customer')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase">{t('deliveries.colZoneAddress', 'Zone / Address')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase">{t('deliveries.colTotalPay', 'Total & Pay')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase min-w-[290px]">{t('deliveries.transportAndDriver', 'Transport & Driver Assignment')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase text-center">{t('common.status', 'Status')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase text-right">{t('common.action', 'Action')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">{t('orders.loadingOrders', 'Loading orders...')}</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">{t('deliveries.noMatchingOrders', 'No matching orders found')}</td>
                </tr>
              ) : (
                items.map((d) => (
                  <tr key={d.sale_id} className="border-b border-white/5 hover:bg-white/5 transition-colors align-top">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-xs text-white">#{d.sale_id}</span>
                        <span className="text-[11px] text-slate-500">({t('deliveries.linesCount', '{{count}} lines', { count: d.item_count })})</span>
                      </div>
                      <div className="font-bold text-white mt-0.5">{d.customer_name || d.retailer_name}</div>
                      {d.customer_phone ? (
                        <a
                          href={`tel:${String(d.customer_phone).replace(/\s+/g, '')}`}
                          className="text-xs font-semibold text-emerald-300 hover:underline block"
                        >
                          {d.customer_phone}
                        </a>
                      ) : null}
                      <div className="text-[11px] text-slate-400 mt-0.5">{formatDateTime(d.created_at)}</div>
                      {Number(d.pending_requests_count || 0) > 0 && (
                        <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                          {t('deliveries.pendingReqCount', '{{count}} Pending Req', { count: d.pending_requests_count })}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-300 text-xs max-w-[220px]">
                      {d.delivery_type === 'pickup' ? (
                        <span className="text-emerald-300 font-medium">{t('deliveries.warehousePickupOwnTransport', 'Warehouse Pickup (Own Transport)')}</span>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-cyan-200">{d.zone || '—'}</div>
                          <div className="text-slate-300 break-words">{d.address || '—'}</div>
                          {d.delivery_landmark && (
                            <div className="text-[11px] text-amber-300">{t('deliveries.nearLabel', 'Near')}: {d.delivery_landmark}</div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <div className="font-semibold text-white">{parseFloat(d.total).toFixed(2)} {t('common.currency', 'ETB')}</div>
                      <div className={d.payment_status === 'paid' ? 'text-emerald-400 font-semibold uppercase' : 'text-orange-300 font-semibold uppercase'}>
                        {t(`sales.${d.payment_status}`, d.payment_status)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <OrderDriverAssignment
                        order={d}
                        drivers={drivers}
                        isAdmin={user?.role === 'admin'}
                        selectedDriverId={selectedDrivers[d.sale_id] || ''}
                        onSelectDriver={handleSelectDriver}
                        onAssignDriver={handleAssignDriver}
                        busy={assigningSaleId === d.sale_id}
                        compact
                      />
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          getOrderStatusMeta(d).badgeClass
                        }`}
                      >
                        {t(`orders.status.${getOrderStatusMeta(d).key}`, getOrderStatusMeta(d).label)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openOrderDetail(d.sale_id)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/40 text-cyan-300 text-xs font-semibold border border-cyan-500/30"
                      >
                        {t('common.manage', 'Manage')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="py-8 text-center text-slate-400 text-sm">{t('orders.loadingOrders', 'Loading orders...')}</div>
          ) : items.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-sm">{t('deliveries.noMatchingOrders', 'No matching orders found')}</div>
          ) : (
            items.map((d) => (
              <div key={d.sale_id} className="rounded-xl bg-slate-900/75 border border-white/10 p-4 space-y-3 text-xs">
                <div className="flex justify-between items-center gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-white">{t('orders.orderNumber', 'Order #{{id}}', { id: d.sale_id })}</span>
                    {Number(d.pending_requests_count || 0) > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                        {t('deliveries.pendingReqCount', '{{count}} Pending Req', { count: d.pending_requests_count })}
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                      getOrderStatusMeta(d).badgeClass
                    }`}
                  >
                    {t(`orders.status.${getOrderStatusMeta(d).key}`, getOrderStatusMeta(d).label)}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-bold text-white">{d.customer_name || d.retailer_name}</p>
                  <p className="text-slate-300 mt-0.5">
                    {d.customer_phone ? (
                      <a
                        href={`tel:${String(d.customer_phone).replace(/\s+/g, '')}`}
                        className="text-emerald-300 font-semibold underline mr-2"
                      >
                        {d.customer_phone}
                      </a>
                    ) : null}
                    {[d.zone, d.address].filter(Boolean).join(' · ') || t('checkout.warehousePickup', 'Warehouse Pickup')}
                  </p>
                </div>

                <OrderDriverAssignment
                  order={d}
                  drivers={drivers}
                  isAdmin={user?.role === 'admin'}
                  selectedDriverId={selectedDrivers[d.sale_id] || ''}
                  onSelectDriver={handleSelectDriver}
                  onAssignDriver={handleAssignDriver}
                  busy={assigningSaleId === d.sale_id}
                />

                <div className="flex justify-between items-center pt-1 border-t border-white/5">
                  <span className="font-semibold text-white">
                    {parseFloat(d.total).toFixed(2)} {t('common.currency', 'ETB')} ({t(`sales.${d.payment_status}`, d.payment_status)})
                  </span>
                  <button
                    type="button"
                    onClick={() => openOrderDetail(d.sale_id)}
                    className="px-3.5 py-2 min-h-[38px] rounded-lg bg-cyan-600 text-white keep-white font-semibold"
                  >
                    {t('common.manage', 'Manage')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
            <span>
              {t('common.pageSummaryTotal', 'Page {{page}} of {{totalPages}} ({{total}} total)', {
                page: pagination.page,
                totalPages: pagination.total_pages,
                total: pagination.total
              })}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40"
              >
                {t('common.previous', 'Previous')}
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40"
              >
                {t('common.next', 'Next')}
              </button>
            </div>
          </div>
        )}
          </>
        )}
      </div>

      {provisionDriver && (
        <ModalPortal onClose={() => !provisionBusy && setProvisionDriver(null)}>
          <form
            onSubmit={handleProvisionDriverSubmit}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 text-sm text-slate-200 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {t('deliveries.provisionDriverTitle', 'Provision Driver Account — {{name}}', { name: provisionDriver.full_name })}
                </h3>
                <p className="text-xs text-cyan-300 mt-0.5">
                  {provisionDriver.vehicle_label} • {provisionDriver.phone} • {t('users.username', 'Username')}:{' '}
                  <span className="font-mono">{provisionDriver.suggested_username}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProvisionDriver(null)}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            {provisionErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
                {provisionErr}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">{t('deliveries.driverEmail', 'Driver Email')} *</label>
              <input
                type="email"
                required
                value={provisionEmail}
                onChange={(e) => setProvisionEmail(e.target.value)}
                className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-slate-700 text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {t('deliveries.initialPasswordHint', 'Initial Password * (minimum 8 characters)')}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={provisionPassword}
                onChange={(e) => setProvisionPassword(e.target.value)}
                placeholder={t('deliveries.enterDriverPassword', 'Enter secure driver password')}
                className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-slate-800 border border-slate-700 text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProvisionDriver(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={provisionBusy || provisionPassword.length < 8}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white keep-white text-xs font-bold disabled:opacity-50"
              >
                {provisionBusy ? t('common.creating', 'Creating...') : t('deliveries.createDriverLogin', 'Create Driver Login')}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}

      {reviewReq && (
        <ModalPortal onClose={() => !reviewBusy && setReviewReq(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 sm:p-6 space-y-4 text-sm text-slate-200 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {t('deliveries.reviewRequestTitle', 'Review Customer Request #{{reqId}} — Order #{{saleId}}', {
                    reqId: reviewReq.request_id,
                    saleId: reviewReq.sale_id
                  })}
                </h3>
                <p className="text-xs text-cyan-300 mt-0.5 capitalize">
                  {String(reviewReq.request_type || '').replace(/_/g, ' ')} • {reviewReq.customer_name || reviewReq.retailer_name}
                </p>
              </div>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewReq(null)}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs">
              <span className="text-slate-400 font-semibold">{t('deliveries.customerReason', 'Customer Reason')}: </span>
              {reviewReq.reason}
            </div>

            {reviewReq.requested_changes && Object.keys(reviewReq.requested_changes).length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                  <p className="text-[10px] uppercase font-semibold text-slate-500">{t('deliveries.currentInfo', 'Current Info')}</p>
                  {Object.keys(reviewReq.requested_changes).map((k) => (
                    <p key={`rev-c-${k}`} className="text-slate-400">
                      <span className="text-slate-500">{k.replace(/_/g, ' ')}:</span>{' '}
                      {reviewReq.current_snapshot?.[k] || '—'}
                    </p>
                  ))}
                </div>
                <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-500/25 space-y-1">
                  <p className="text-[10px] uppercase font-semibold text-cyan-400">{t('deliveries.requestedChanges', 'Requested Changes')}</p>
                  {Object.keys(reviewReq.requested_changes).map((k) => (
                    <p key={`rev-n-${k}`} className="text-cyan-200 font-medium">
                      <span className="text-cyan-400/80">{k.replace(/_/g, ' ')}:</span>{' '}
                      {reviewReq.requested_changes[k] || '—'}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {t('deliveries.explanationForCustomerLabel', 'Explanation for Customer * (required, min 3 characters)')}
                </label>
                <textarea
                  rows={2}
                  value={reviewExplanation}
                  onChange={(e) => setReviewExplanation(e.target.value)}
                  placeholder={t('deliveries.explanationPlaceholder', 'Explain why this request is approved or rejected...')}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-cyan-300 mb-1">
                  {t('deliveries.customCustomerMsgLabel', 'Custom Message to Customer (optional, shown on order tracking timeline)')}
                </label>
                <input
                  type="text"
                  value={reviewCustomerMsg}
                  onChange={(e) => setReviewCustomerMsg(e.target.value)}
                  placeholder={t('deliveries.customCustomerMsgPlaceholder', "e.g. Updated delivery address noted for today's dispatch.")}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-cyan-500/30 text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-amber-300 mb-1">
                  {t('deliveries.privateInternalNoteLabel', 'Private Internal Note (optional, never visible to customer)')}
                </label>
                <input
                  type="text"
                  value={reviewInternalNote}
                  onChange={(e) => setReviewInternalNote(e.target.value)}
                  placeholder={t('deliveries.privateOpsPlaceholder', 'Optional ops note for staff/managers only...')}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-amber-500/30 text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewReq(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={reviewBusy || reviewExplanation.trim().length < 3}
                onClick={() =>
                  handleRejectOrderRequest(reviewReq.request_id, {
                    explanation: reviewExplanation.trim(),
                    customer_message: reviewCustomerMsg.trim() || undefined,
                    internal_note: reviewInternalNote.trim() || undefined,
                  })
                }
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-bold disabled:opacity-50"
              >
                {reviewBusy ? t('deliveries.processing', 'Processing...') : t('deliveries.rejectRequest', 'Reject Request')}
              </button>
              <button
                type="button"
                disabled={reviewBusy || reviewExplanation.trim().length < 3}
                onClick={() =>
                  handleApproveOrderRequest(reviewReq.request_id, {
                    explanation: reviewExplanation.trim(),
                    customer_message: reviewCustomerMsg.trim() || undefined,
                    internal_note: reviewInternalNote.trim() || undefined,
                  })
                }
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold disabled:opacity-50"
              >
                {reviewBusy
                  ? t('deliveries.processing', 'Processing...')
                  : reviewReq.request_type === 'cancellation'
                    ? t('deliveries.approveCancellation', 'Approve Cancellation')
                    : t('deliveries.approveAndApply', 'Approve & Apply')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {inspectReturn && (
        <ModalPortal onClose={() => !inspectBusy && setInspectReturn(null)}>
          <div className="bg-slate-900 border border-orange-500/40 rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs text-slate-200">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  {t('deliveries.inspectReturnModalTitle', 'Inspect Return #{{retId}} (Order #{{saleId}})', {
                    retId: inspectReturn.return_id,
                    saleId: inspectReturn.sale_id
                  })}
                </h3>
                <p className="text-slate-400">{t('deliveries.sellableRestockHint', 'Only quantities classified as Sellable are returned to available stock batches.')}</p>
              </div>
              <button type="button" onClick={() => setInspectReturn(null)} className="text-slate-400 hover:text-white px-2 py-1">✕</button>
            </div>

            <form onSubmit={handleSubmitInspectReturn} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInspectDecision('approve')}
                  className={`px-3.5 py-2 rounded-lg font-bold border ${inspectDecision === 'approve' ? 'bg-emerald-600 text-white keep-white border-emerald-500' : 'bg-slate-800 text-slate-300 border-slate-700'}`}
                >
                  {t('deliveries.inspectApproveReturn', 'Inspect & Approve Return')}
                </button>
                <button
                  type="button"
                  onClick={() => setInspectDecision('reject')}
                  className={`px-3.5 py-2 rounded-lg font-bold border ${inspectDecision === 'reject' ? 'bg-red-600 text-white keep-white border-red-500' : 'bg-slate-800 text-slate-300 border-slate-700'}`}
                >
                  {t('deliveries.rejectReturnRequest', 'Reject Return Request')}
                </button>
              </div>

              {inspectDecision === 'reject' ? (
                <div>
                  <label className="block font-semibold text-red-300 mb-1">{t('deliveries.rejectionReasonMin3', 'Rejection Reason * (min 3 chars)')}</label>
                  <textarea
                    rows={3}
                    required
                    value={inspectRejectionReason}
                    onChange={(e) => setInspectRejectionReason(e.target.value)}
                    placeholder={t('deliveries.rejectReturnPlaceholder', 'Explain why this return cannot be approved...')}
                    className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-red-500/35 text-white"
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    {inspectFormItems.map((it, idx) => (
                      <div key={it.return_item_id} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                        <div className="flex justify-between font-bold text-white">
                          <span>{it.product_name} {it.size ? `(${it.size})` : ''}</span>
                          <span className="text-orange-300">{t('deliveries.requestedShort', 'Requested')}: {it.requested_quantity} {it.unit}</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {[
                            ['sellable_quantity', t('deliveries.sellableRestock', 'Sellable (Restock)')],
                            ['damaged_quantity', t('deliveries.damaged', 'Damaged')],
                            ['expired_quantity', t('deliveries.expired', 'Expired')],
                            ['unsuitable_quantity', t('deliveries.unsuitable', 'Unsuitable')],
                          ].map(([field, lbl]) => (
                            <div key={field}>
                              <label className="block text-[10px] text-slate-400 mb-0.5">{lbl}</label>
                              <input
                                type="number"
                                min={0}
                                max={it.requested_quantity}
                                value={it[field]}
                                onChange={(e) => {
                                  const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                                  setInspectFormItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
                                }}
                                className="w-full px-2 py-1.5 rounded bg-slate-800 border border-slate-700 text-white"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-slate-300 mb-1">{t('deliveries.refundDecision', 'Refund Decision')}</label>
                      <select
                        value={inspectRefundDecision}
                        onChange={(e) => setInspectRefundDecision(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                      >
                        <option value="none">{t('deliveries.noMonetaryRefund', 'No Monetary Refund')}</option>
                        <option value="approved">{t('deliveries.fullRefundApproved', 'Full Refund Approved')}</option>
                        <option value="partial">{t('deliveries.partialRefundApproved', 'Partial Refund Approved')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">{t('deliveries.refundAmountEtb', 'Refund Amount (ETB)')}</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={inspectRefundAmt}
                        onChange={(e) => setInspectRefundAmt(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">{t('deliveries.refundRefOptional', 'Refund Ref (Optional)')}</label>
                      <input
                        type="text"
                        value={inspectRefundRef}
                        onChange={(e) => setInspectRefundRef(e.target.value)}
                        placeholder={t('deliveries.bankChapaRefPlaceholder', 'Bank / Chapa ref...')}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-slate-400 mb-1">{t('deliveries.adminInspectionNote', 'Admin Inspection Note')}</label>
                <input
                  type="text"
                  value={inspectAdminNote}
                  onChange={(e) => setInspectAdminNote(e.target.value)}
                  placeholder={t('deliveries.inspectionSummaryPlaceholder', 'Optional inspection summary...')}
                  className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => setInspectReturn(null)} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 font-semibold">{t('common.cancel', 'Cancel')}</button>
                <button
                  type="submit"
                  disabled={inspectBusy}
                  className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white keep-white font-bold disabled:opacity-50"
                >
                  {inspectBusy ? t('common.saving', 'Saving...') : t('deliveries.saveInspectionDecision', 'Save Inspection Decision')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {modalSaleId !== null && (
        <OrderDetailModal
          detail={modalDetail}
          loading={modalLoading}
          userRole={user?.role}
          drivers={drivers}
          busy={modalBusy}
          onClose={() => {
            setModalSaleId(null);
            setModalDetail(null);
          }}
          onAssignDriver={handleAssignDriver}
          onTransitionStatus={handleTransitionStatus}
          onRejectOrder={handleRejectOrder}
          onReverifyChapa={handleReverifyChapa}
          onRequestCorrection={handleRequestCorrection}
          onApproveCorrection={handleApproveCorrection}
          onFinalCancel={handleFinalCancel}
          onUpdateRefundStatus={handleUpdateRefundStatus}
          onApproveOrderRequest={handleApproveOrderRequest}
          onRejectOrderRequest={handleRejectOrderRequest}
        />
      )}
    </AdminPageShell>
  );
}
