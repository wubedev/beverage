import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  getMyOrders,
  createProductReview,
  chapaInitialize,
  chapaVerify,
  cancelOnlineOrder,
  confirmOnlineOrderDelivery,
  correctOnlineOrder,
  submitOrderRequest,
  getCheckoutDeliveryRates,
  getSavedAddresses,
  updateOrderDeliveryDetails,
  submitReturnRequest,
} from '../../services/api.service';
import { getProductImage, handleProductImageError } from '../../utils/productImages';
import { formatDateTime } from '../../utils/format';
import BackButton from '../../components/common/BackButton';
import ModalPortal from '../../components/common/ModalPortal';
import { getOrderStatusMeta } from '../../utils/orderStatus';

const STEP_KEYS = {
  owner_delivery: ['pending', 'confirmed', 'processing', 'readyForDispatch', 'dispatched', 'delivered'],
  pickup: ['pending', 'confirmed', 'processing', 'readyForPickup', 'pickedUp'],
};

const STEP_DEFAULTS = {
  pending: 'Pending Confirmation',
  confirmed: 'Confirmed',
  processing: 'Processing',
  readyForDispatch: 'Ready for Dispatch',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  readyForPickup: 'Ready for Pickup',
  pickedUp: 'Picked Up',
};

function getOrderStatusBadge(order, t) {
  const meta = getOrderStatusMeta(order);
  const label = t ? t(`orders.status.${meta.key}`, meta.label) : meta.label;
  return { label, cls: `border ${meta.badgeClass}` };
}

function computeStepIndex(order) {
  if (order.status === 'voided' || ['cancelled', 'rejected'].includes(order.delivery_status)) return -1;
  const ds = order.delivery_status || 'pending';
  const isPickup = order.delivery_type === 'pickup';
  if (isPickup) {
    if (ds === 'delivered') return 4;
    if (ds === 'ready_for_dispatch') return 3;
    if (ds === 'processing') return 2;
    if (ds === 'confirmed') return 1;
    return 0;
  }
  if (ds === 'delivered') return 5;
  if (['dispatched', 'out_for_delivery', 'in_transit'].includes(ds)) return 4;
  if (['ready_for_dispatch', 'assigned'].includes(ds)) return 3;
  if (ds === 'processing') return 2;
  if (ds === 'confirmed') return 1;
  return 0;
}

export default function OrdersPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [verifyingRef, setVerifyingRef] = useState('');
  const [paymentBanner, setPaymentBanner] = useState(null);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [correctionForm, setCorrectionForm] = useState(null);
  const [activeZones, setActiveZones] = useState([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');

  // Customer-initiated Order Correction & Cancellation Request Modals
  const [reqModalOrder, setReqModalOrder] = useState(null);
  const [reqModalMode, setReqModalMode] = useState('address_correction'); // address_correction | order_correction | cancellation
  const [reqForm, setReqForm] = useState({
    reason: '',
    customer_name: '',
    customer_phone: '',
    delivery_zone: '',
    delivery_address: '',
    delivery_subcity: '',
    delivery_kebele: '',
    delivery_house_no: '',
    delivery_landmark: '',
    notes: '',
  });
  const [reqError, setReqError] = useState('');
  const [expandedTimelineIds, setExpandedTimelineIds] = useState({});
  const [savedAddresses, setSavedAddresses] = useState([]);

  // Pre-dispatch delivery details completion modal
  const [deliveryModalOrder, setDeliveryModalOrder] = useState(null);
  const [deliveryForm, setDeliveryForm] = useState({
    delivery_zone: '',
    delivery_subcity: '',
    delivery_kebele: '',
    delivery_house_no: '',
    delivery_landmark: '',
    save_address: false,
  });
  const [deliveryErr, setDeliveryErr] = useState('');

  // Return request modal (for Delivered orders)
  const [returnModalOrder, setReturnModalOrder] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnQtyMap, setReturnQtyMap] = useState({});
  const [returnErr, setReturnErr] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await getMyOrders();
      if (res?.success) setOrders(res.data || []);
      else setLoadError(res?.message || t('orders.errors.loadFailed', 'Unable to load your orders right now.'));
    } catch (err) {
      setLoadError(err?.message || t('orders.errors.loadFailed', 'Unable to load your orders right now.'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadOrders();
    getCheckoutDeliveryRates()
      .then((res) => {
        if (res?.success && Array.isArray(res.data)) {
          const zones = [...new Set(res.data.filter((r) => r.is_active !== false).map((r) => r.zone).filter(Boolean))];
          setActiveZones(zones.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
        }
      })
      .catch(() => {});
    getSavedAddresses()
      .then((res) => {
        if (res?.success && Array.isArray(res.data)) setSavedAddresses(res.data);
      })
      .catch(() => {});
  }, [loadOrders]);

  const openCorrectionForm = (order) => {
    setEditingOrderId(order.sale_id);
    setCorrectionForm({
      customer_name: order.customer_name || '',
      customer_phone: order.customer_phone || '',
      delivery_zone: order.delivery_zone || '',
      delivery_subcity: order.delivery_subcity || '',
      delivery_kebele: order.delivery_kebele || '',
      delivery_house_no: order.delivery_house_no || '',
      delivery_landmark: order.delivery_landmark || '',
      notes: order.notes || '',
      customer_correction_note: '',
    });
  };

  const handleSubmitCorrection = async (e, order) => {
    e.preventDefault();
    if (!correctionForm) return;
    setActionBusyId(order.sale_id);
    setPaymentBanner(null);
    try {
      const payload = {
        customer_name: correctionForm.customer_name.trim(),
        customer_phone: correctionForm.customer_phone.trim(),
        notes: correctionForm.notes.trim() || null,
        customer_correction_note: correctionForm.customer_correction_note.trim() || null,
      };
      if (order.delivery_type === 'owner_delivery') {
        payload.delivery_zone = correctionForm.delivery_zone.trim() || null;
        payload.delivery_subcity = correctionForm.delivery_subcity.trim() || null;
        payload.delivery_kebele = correctionForm.delivery_kebele.trim() || null;
        payload.delivery_house_no = correctionForm.delivery_house_no.trim() || null;
        payload.delivery_landmark = correctionForm.delivery_landmark.trim() || null;
      }
      const res = await correctOnlineOrder(order.sale_id, payload);
      if (res?.success) {
        setPaymentBanner({
          type: 'success',
          text: t('orders.messages.correctionSubmitted', {
            id: order.sale_id,
            defaultValue: `Correction submitted for Order #${order.sale_id}. Admin/Manager will review your updated details.`,
          }),
        });
        setEditingOrderId(null);
        setCorrectionForm(null);
        await loadOrders();
      } else {
        setPaymentBanner({ type: 'error', text: res?.message || t('orders.errors.correctionFailed', 'Could not submit order correction') });
      }
    } catch (err) {
      setPaymentBanner({ type: 'error', text: err.message || t('orders.errors.correctionFailed', 'Could not submit order correction') });
    } finally {
      setActionBusyId(null);
    }
  };

  // Handle Chapa return redirect (?payment=return&ref=...)
  useEffect(() => {
    const paymentFlag = searchParams.get('payment');
    const ref = searchParams.get('ref') || searchParams.get('tx_ref');
    if (paymentFlag !== 'return' || !ref) return;

    let cancelled = false;
    async function verifyReturn() {
      setVerifyingRef(ref);
      try {
        const res = await chapaVerify(ref);
        if (cancelled) return;
        if (res?.success) {
          const d = res.data;
          if (d?.needs_manual_reconciliation) {
            setPaymentBanner({
              type: 'warn',
              text: d.message || t('orders.messages.manualReconciliation', 'Payment succeeded at Chapa after reservation expired. Admin manual reconciliation is pending.'),
            });
          } else if (d?.fulfilled || d?.status === 'success') {
            setPaymentBanner({
              type: 'success',
              text: t('orders.messages.paymentVerified', {
                ref: d.merchant_reference || ref,
                defaultValue: `Payment verified (${d.merchant_reference || ref}). Your order is confirmed!`,
              }),
            });
          } else {
            setPaymentBanner({
              type: 'warn',
              text: t('orders.messages.paymentStatus', {
                status: d?.status || 'pending',
                message: d?.message || '',
                defaultValue: `Payment status is "${d?.status || 'pending'}". ${d?.message || ''}`,
              }).trim(),
            });
          }
          await loadOrders();
        } else {
          setPaymentBanner({ type: 'error', text: res?.message || t('orders.errors.verifyChapaFailed', 'Could not verify Chapa payment') });
        }
      } catch (err) {
        if (!cancelled) {
          setPaymentBanner({ type: 'error', text: err.message || t('orders.errors.verificationFailed', 'Payment verification failed') });
        }
      } finally {
        if (!cancelled) {
          setVerifyingRef('');
          setSearchParams({}, { replace: true });
        }
      }
    }

    verifyReturn();
    return () => { cancelled = true; };
  }, [searchParams, setSearchParams, loadOrders, t]);

  const handlePayNow = async (order) => {
    setActionBusyId(order.sale_id);
    setPaymentBanner(null);
    try {
      const res = await chapaInitialize({
        sale_id: order.sale_id,
        customer_name: order.customer_name || undefined,
        phone: order.customer_phone || undefined,
      });
      if (res?.success && res?.data?.checkout_url) {
        window.location.href = res.data.checkout_url;
      } else {
        setPaymentBanner({ type: 'error', text: res?.message || t('orders.errors.startChapaFailed', 'Could not start Chapa payment') });
      }
    } catch (err) {
      setPaymentBanner({ type: 'error', text: err.message || t('orders.errors.initPaymentFailed', 'Could not initialize payment') });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleManualVerify = async (ref, saleId) => {
    setActionBusyId(saleId);
    try {
      const res = await chapaVerify(ref);
      if (res?.success) {
        setPaymentBanner({
          type: res.data?.fulfilled ? 'success' : 'warn',
          text: res.data?.fulfilled
            ? t('orders.messages.manualVerifySuccess', { ref, defaultValue: `Payment ${ref} verified and fulfilled!` })
            : t('orders.messages.manualVerifyPending', { ref, status: res.data?.status || 'pending', defaultValue: `Chapa status for ${ref}: ${res.data?.status || 'pending'}` }),
        });
        await loadOrders();
      } else {
        setPaymentBanner({ type: 'error', text: res?.message || t('orders.errors.verificationFailedShort', 'Verification failed') });
      }
    } catch (err) {
      setPaymentBanner({ type: 'error', text: err.message || t('orders.errors.verificationFailedShort', 'Verification failed') });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelOrder = async (saleId) => {
    if (!window.confirm(t('orders.confirmCancelUnpaid', { id: saleId, defaultValue: `Cancel unpaid order #${saleId} and release reserved stock?` }))) return;
    setActionBusyId(saleId);
    try {
      const res = await cancelOnlineOrder(saleId);
      if (res?.success) {
        setPaymentBanner({
          type: 'warn',
          text: t('orders.messages.orderCancelled', { id: saleId, defaultValue: `Order #${saleId} cancelled and reserved stock released.` }),
        });
        await loadOrders();
      } else {
        setPaymentBanner({ type: 'error', text: res?.message || t('orders.errors.cancelOrderFailed', 'Could not cancel order') });
      }
    } catch (err) {
      setPaymentBanner({ type: 'error', text: err.message });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmDelivery = async (order) => {
    setActionBusyId(order.sale_id);
    setPaymentBanner(null);
    try {
      const res = await confirmOnlineOrderDelivery(order.sale_id);
      if (res?.success) {
        setPaymentBanner({
          type: 'success',
          text: res.data?.already_confirmed
            ? t('orders.messages.receiptAlreadyConfirmed', { id: order.sale_id, defaultValue: `Order #${order.sale_id} receipt was already confirmed.` })
            : t('orders.messages.receiptConfirmed', { id: order.sale_id, defaultValue: `Thank you! You confirmed receipt of Order #${order.sale_id}.` }),
        });
        await loadOrders();
      } else {
        setPaymentBanner({ type: 'error', text: res?.message || t('orders.errors.confirmReceiptFailed', 'Could not confirm order receipt') });
      }
    } catch (err) {
      setPaymentBanner({ type: 'error', text: err?.message || t('orders.errors.confirmReceiptFailed', 'Could not confirm order receipt') });
    } finally {
      setActionBusyId(null);
    }
  };

  const openOrderRequestModal = (order, mode) => {
    setReqModalOrder(order);
    setReqModalMode(mode);
    setReqError('');
    setReqForm({
      reason: '',
      customer_name: order.customer_name || '',
      customer_phone: order.customer_phone || '',
      delivery_zone: order.delivery_zone || '',
      delivery_address: order.delivery_address || '',
      delivery_subcity: order.delivery_subcity || '',
      delivery_kebele: order.delivery_kebele || '',
      delivery_house_no: order.delivery_house_no || '',
      delivery_landmark: order.delivery_landmark || '',
      notes: order.notes || '',
    });
  };

  const handleSubmitOrderRequest = async (e) => {
    e.preventDefault();
    if (!reqModalOrder) return;
    const cleanReason = reqForm.reason.trim();
    if (cleanReason.length < 5) {
      setReqError(t('orders.errors.reasonMinLength', 'Please enter a clear reason (at least 5 characters).'));
      return;
    }
    setActionBusyId(reqModalOrder.sale_id);
    setReqError('');
    setPaymentBanner(null);
    try {
      const payload = {
        request_type: reqModalMode,
        reason: cleanReason,
      };
      if (reqModalMode !== 'cancellation') {
        if (reqForm.customer_name.trim()) payload.customer_name = reqForm.customer_name.trim();
        if (reqForm.customer_phone.trim()) payload.customer_phone = reqForm.customer_phone.trim();
        if (reqModalOrder.delivery_type === 'owner_delivery') {
          if (reqForm.delivery_zone.trim()) payload.delivery_zone = reqForm.delivery_zone.trim();
          if (reqForm.delivery_address.trim()) payload.delivery_address = reqForm.delivery_address.trim();
          if (reqForm.delivery_subcity.trim()) payload.delivery_subcity = reqForm.delivery_subcity.trim();
          if (reqForm.delivery_kebele.trim()) payload.delivery_kebele = reqForm.delivery_kebele.trim();
          if (reqForm.delivery_house_no.trim()) payload.delivery_house_no = reqForm.delivery_house_no.trim();
          if (reqForm.delivery_landmark.trim()) payload.delivery_landmark = reqForm.delivery_landmark.trim();
        }
        if (reqForm.notes.trim()) payload.notes = reqForm.notes.trim();
      }
      const res = await submitOrderRequest(reqModalOrder.sale_id, payload);
      if (res?.success) {
        setPaymentBanner({
          type: 'success',
          text: t('orders.messages.requestSubmitted', {
            type: t(`orders.requestTypes.${reqModalMode}`, reqModalMode.replace(/_/g, ' ')),
            id: reqModalOrder.sale_id,
            defaultValue: `Your ${reqModalMode.replace(/_/g, ' ')} request for Order #${reqModalOrder.sale_id} has been submitted for admin review.`,
          }),
        });
        setReqModalOrder(null);
        await loadOrders();
      } else {
        setReqError(res?.message || t('orders.errors.submitRequestFailed', 'Could not submit your request.'));
      }
    } catch (err) {
      setReqError(err?.message || t('orders.errors.submitRequestFailed', 'Could not submit your request.'));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;
    try {
      const res = await createProductReview({
        product_id: selectedProduct.productId,
        sale_id: selectedProduct.saleId,
        rating,
        comment,
      });
      if (res?.success) {
        setReviewMsg(t('orders.messages.reviewSubmitted', 'Review submitted successfully!'));
        setSelectedProduct(null);
        setComment('');
        setTimeout(() => setReviewMsg(''), 4000);
      } else {
        alert(res?.message || t('orders.errors.submitReviewFailed', 'Could not submit review'));
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const openDeliveryDetailsModal = (order) => {
    setDeliveryModalOrder(order);
    setDeliveryErr('');
    setDeliveryForm({
      delivery_zone: order.delivery_zone || '',
      delivery_subcity: order.delivery_subcity || '',
      delivery_kebele: order.delivery_kebele || '',
      delivery_house_no: order.delivery_house_no || '',
      delivery_landmark: order.delivery_landmark || '',
      save_address: false,
    });
  };

  const handleSaveDeliveryDetails = async (e) => {
    e.preventDefault();
    if (!deliveryModalOrder) return;
    if (!deliveryForm.delivery_zone.trim() || !deliveryForm.delivery_subcity.trim() || !deliveryForm.delivery_landmark.trim()) {
      setDeliveryErr(t('orders.errors.deliveryDetailsRequired', 'Qebele, Area/Sub-city, and Landmark / Street details are required before dispatch.'));
      return;
    }
    setActionBusyId(deliveryModalOrder.sale_id);
    setDeliveryErr('');
    try {
      const res = await updateOrderDeliveryDetails(deliveryModalOrder.sale_id, {
        delivery_zone: deliveryForm.delivery_zone.trim(),
        delivery_subcity: deliveryForm.delivery_subcity.trim(),
        delivery_kebele: deliveryForm.delivery_kebele.trim() || null,
        delivery_house_no: deliveryForm.delivery_house_no.trim() || null,
        delivery_landmark: deliveryForm.delivery_landmark.trim(),
        save_address: deliveryForm.save_address,
      });
      if (res?.success) {
        setPaymentBanner({
          type: 'success',
          text: t('orders.messages.deliveryDetailsConfirmed', {
            id: deliveryModalOrder.sale_id,
            defaultValue: `Delivery Qebele & address confirmed for Order #${deliveryModalOrder.sale_id}.`,
          }),
        });
        setDeliveryModalOrder(null);
        await loadOrders();
      } else {
        setDeliveryErr(res?.message || t('orders.errors.confirmDeliveryDetailsFailed', 'Could not confirm delivery address'));
      }
    } catch (err) {
      setDeliveryErr(err?.message || t('orders.errors.confirmDeliveryDetailsFailed', 'Could not confirm delivery address'));
    } finally {
      setActionBusyId(null);
    }
  };

  const openReturnModal = (order) => {
    setReturnModalOrder(order);
    setReturnReason('');
    setReturnErr('');
    const initMap = {};
    (order.items || []).forEach((it) => {
      initMap[it.product_id] = 0;
    });
    setReturnQtyMap(initMap);
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!returnModalOrder) return;
    const selectedItems = (returnModalOrder.items || [])
      .map((it) => ({
        sale_item_id: it.item_id,
        product_id: it.product_id,
        quantity: Number(returnQtyMap[it.product_id] || 0),
      }))
      .filter((x) => x.quantity > 0);
    if (selectedItems.length === 0) {
      setReturnErr(t('orders.errors.returnQtyRequired', 'Select at least 1 product quantity to return.'));
      return;
    }
    if (returnReason.trim().length < 5) {
      setReturnErr(t('orders.errors.returnReasonMinLength', 'Please enter a return reason (minimum 5 characters).'));
      return;
    }
    setActionBusyId(returnModalOrder.sale_id);
    setReturnErr('');
    try {
      const res = await submitReturnRequest(returnModalOrder.sale_id, {
        reason: returnReason.trim(),
        items: selectedItems,
      });
      if (res?.success) {
        setPaymentBanner({
          type: 'success',
          text: t('orders.messages.returnSubmitted', {
            id: returnModalOrder.sale_id,
            defaultValue: `Return request submitted for Order #${returnModalOrder.sale_id}. Our warehouse team will inspect returned items shortly.`,
          }),
        });
        setReturnModalOrder(null);
        await loadOrders();
      } else {
        setReturnErr(res?.message || t('orders.errors.submitReturnFailed', 'Could not submit return request.'));
      }
    } catch (err) {
      setReturnErr(err?.message || t('orders.errors.submitReturnFailed', 'Could not submit return request.'));
    } finally {
      setActionBusyId(null);
    }
  };

  const formatPayBadge = (payStatus, saleStatus) => {
    if (payStatus === 'paid') return { label: t('orders.payment.paid', 'Paid'), cls: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' };
    if (saleStatus === 'voided') return { label: t('orders.payment.cancelledExpired', 'Cancelled / Expired'), cls: 'bg-red-500/20 text-red-700 dark:text-red-300' };
    if (payStatus === 'partial') return { label: t('orders.payment.partial', 'Partial'), cls: 'bg-amber-500/20 text-amber-700 dark:text-amber-300' };
    return { label: t('orders.payment.awaitingChapa', 'Awaiting Chapa Payment'), cls: 'bg-orange-500/20 text-orange-700 dark:text-orange-300' };
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <BackButton fallbackTo="/products" />
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t('orders.title', 'My Orders')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('orders.subtitle', 'Track payment status, fulfillment progress, and receipts')}</p>
        </div>
        <Link
          to="/products"
          className="bg-red-600 text-white px-4 py-2 min-h-[44px] rounded-lg text-sm font-medium hover:bg-red-700 inline-flex items-center keep-white"
        >
          + {t('orders.placeNewOrder', 'Place New Order')}
        </Link>
      </div>

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3 bg-red-500/15 dark:bg-red-500/20 border border-red-500/40 dark:border-red-500/50 text-red-700 dark:text-red-200 px-4 py-3 rounded-lg text-sm">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadOrders}
            className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white font-medium text-xs shrink-0 keep-white"
          >
            {t('common.retry', 'Retry')}
          </button>
        </div>
      )}

      {verifyingRef && (
        <div className="mb-4 bg-blue-500/15 dark:bg-blue-500/20 border border-blue-500/40 text-blue-700 dark:text-blue-200 px-4 py-3 rounded-lg text-sm">
          {t('orders.verifyingChapa', { ref: verifyingRef, defaultValue: `Verifying Chapa payment (${verifyingRef}) with server...` })}
        </div>
      )}

      {paymentBanner && (
        <div
          className={`mb-4 px-4 py-3 rounded-lg text-sm border ${
            paymentBanner.type === 'success'
              ? 'bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-500/40 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-200'
              : paymentBanner.type === 'warn'
              ? 'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500/40 dark:border-amber-500/50 text-amber-800 dark:text-amber-200'
              : 'bg-red-500/15 dark:bg-red-500/20 border-red-500/40 dark:border-red-500/50 text-red-700 dark:text-red-200'
          }`}
        >
          {paymentBanner.text}
        </div>
      )}

      {reviewMsg && (
        <div className="mb-4 bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/40 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-300 px-4 py-3 rounded-lg text-sm">
          {reviewMsg}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-slate-500 dark:text-slate-400">{t('orders.loading', 'Loading your orders...')}</div>
      ) : orders.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700 p-8 shadow-sm">
          <p className="text-slate-600 dark:text-slate-400 mb-4">{t('orders.empty', 'You have not placed any orders yet.')}</p>
          <Link
            to="/products"
            className="bg-red-600 text-white px-4 py-2 min-h-[44px] rounded-lg text-sm font-medium hover:bg-red-700 inline-flex items-center justify-center keep-white"
          >
            {t('orders.browseProducts', 'Browse Products')}
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((o) => {
            const payBadge = formatPayBadge(o.payment_status, o.status);
            const orderStatusBadge = getOrderStatusBadge(o, t);
            const ds = o.delivery_status || 'pending';
            const canReview =
              o.status !== 'voided' &&
              o.payment_status === 'paid' &&
              (ds === 'delivered' || Boolean(o.customer_confirmed_at) || o.status === 'completed');
            const isPendingUnpaid = o.status === 'pending' && o.payment_status !== 'paid';
            const isDispatchedOrDelivered = ['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(ds);
            const canCustomerCancelPreDispatch =
              o.status !== 'voided' &&
              !['cancelled', 'rejected'].includes(ds) &&
              ['pending', 'confirmed', 'processing', 'ready_for_dispatch'].includes(ds) &&
              !o.customer_confirmed_at;
            const needsDeliveryConfirmation =
              o.delivery_type === 'owner_delivery' &&
              o.status !== 'voided' &&
              !['cancelled', 'rejected', 'dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(ds) &&
              (!o.delivery_zone || !o.delivery_address || o.delivery_details_confirmed === false);
            const isDeliveredForReturn =
              o.status !== 'voided' &&
              o.payment_status === 'paid' &&
              (ds === 'delivered' || Boolean(o.customer_confirmed_at));
            const orderReturns = Array.isArray(o.returns) ? o.returns : [];
            const resvValid =
              !o.reservation_expires_at || new Date(o.reservation_expires_at).getTime() > Date.now();
            const stepIdx = computeStepIndex(o);
            const steps = STEP_KEYS[o.delivery_type === 'pickup' ? 'pickup' : 'owner_delivery'];
            const customerUpdates = Array.isArray(o.customer_updates) ? o.customer_updates : [];
            const customerRequests = Array.isArray(o.customer_requests) ? o.customer_requests : [];
            const isEligibleForRequests =
              o.status !== 'voided' &&
              !['delivered', 'cancelled', 'rejected'].includes(ds) &&
              !o.customer_confirmed_at;
            const hasPendingCorrection = customerRequests.some(
              (r) => r.status === 'pending' && ['address_correction', 'order_correction'].includes(r.request_type)
            );
            const hasPendingCancellation = customerRequests.some(
              (r) => r.status === 'pending' && r.request_type === 'cancellation'
            );
            const showAllUpdates = Boolean(expandedTimelineIds[o.sale_id]);
            const visibleUpdates = showAllUpdates ? customerUpdates : customerUpdates.slice(0, 4);

            return (
              <div key={o.sale_id} className="bg-white dark:bg-slate-900/75 rounded-xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('orders.orderNumber', { id: o.sale_id, defaultValue: `ORDER #${o.sale_id}` })}</span>
                    <div className="text-sm text-slate-500 dark:text-slate-400">{formatDateTime(o.created_at)}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-semibold uppercase ${payBadge.cls}`}>
                      {payBadge.label}
                    </span>
                    <span className={`text-xs px-2.5 py-1 rounded-full font-semibold uppercase ${orderStatusBadge.cls}`}>
                      {orderStatusBadge.label}
                    </span>
                    <span className="text-lg font-bold text-slate-900 dark:text-white ml-2">
                      {parseFloat(o.total).toFixed(2)} {t('common.etb', 'ETB')}
                    </span>
                  </div>
                </div>

                {/* Progress timeline */}
                {stepIdx >= 0 && (
                  <div className="py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto text-xs">
                    {steps.map((stepKey, idx) => (
                      <div key={stepKey} className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded font-medium ${
                            idx <= stepIdx
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {t(`orders.steps.${stepKey}`, STEP_DEFAULTS[stepKey])}
                        </span>
                        {idx < steps.length - 1 && <span className="text-slate-400 dark:text-slate-600">→</span>}
                      </div>
                    ))}
                  </div>
                )}

                {/* Order Tracking Updates & Admin Messages */}
                {customerUpdates.length > 0 && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                        {t('orders.trackingUpdates', 'Order Tracking & Updates')}
                      </span>
                      {customerUpdates.length > 4 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTimelineIds((prev) => ({ ...prev, [o.sale_id]: !prev[o.sale_id] }))
                          }
                          className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
                        >
                          {showAllUpdates
                            ? t('orders.showRecent', 'Show Recent')
                            : t('orders.viewAll', { count: customerUpdates.length, defaultValue: `View All (${customerUpdates.length})` })}
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {visibleUpdates.map((upd) => (
                        <div
                          key={upd.update_id}
                          className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 border-l-2 border-cyan-500/50 pl-3 py-0.5"
                        >
                          <div className="space-y-0.5">
                            <div className="font-semibold text-slate-900 dark:text-white">{upd.status_label || upd.title}</div>
                            {upd.customer_message && (
                              <p className="text-cyan-800 dark:text-cyan-200 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-2.5 py-1.5 mt-1">
                                <span className="font-semibold text-cyan-700 dark:text-cyan-300">{t('orders.messageFromBrand', 'Message from BeveraFlow')}: </span>
                                {upd.customer_message}
                              </p>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {formatDateTime(upd.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Customer Correction & Cancellation Request History */}
                {customerRequests.length > 0 && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-indigo-500/25 space-y-2 text-xs">
                    <div className="font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                      {t('orders.yourRequests', 'Your Correction & Cancellation Requests')}
                    </div>
                    <div className="space-y-2">
                      {customerRequests.map((req) => (
                        <div
                          key={req.request_id}
                          className="p-2.5 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white capitalize">
                                {t(`orders.requestTypes.${req.request_type}`, String(req.request_type || '').replace(/_/g, ' '))}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                                  req.status === 'pending'
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                    : req.status === 'approved'
                                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                      : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                }`}
                              >
                                {t(`common.statuses.${req.status}`, req.status)}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500">{formatDateTime(req.created_at)}</span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-300">
                            <span className="text-slate-500 dark:text-slate-400">{t('orders.reasonLabel', 'Reason')}:</span> {req.reason}
                          </p>
                          {req.admin_response && (
                            <div className="p-2 rounded bg-slate-100 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-700/80 text-slate-800 dark:text-slate-200">
                              <span className="font-semibold text-cyan-700 dark:text-cyan-300">{t('orders.adminResponse', 'Admin Response')}: </span>
                              {req.admin_response}
                            </div>
                          )}
                          {req.customer_message && (
                            <p className="text-cyan-700 dark:text-cyan-200">
                              <span className="font-semibold">{t('common.note', 'Note')}: </span>
                              {req.customer_message}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {o.chapa?.last_error && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs">
                    {t('orders.paymentNote', 'Payment Note')}: {o.chapa.last_error}
                  </div>
                )}

                {/* Deferred delivery details prompt before dispatch */}
                {needsDeliveryConfirmation && (
                  <div className="mt-3 p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold text-amber-800 dark:text-amber-200">{t('orders.addressRequiredTitle', 'Delivery Address Required Before Dispatch')}</p>
                      <p className="text-amber-700 dark:text-amber-100/90">
                        {t('orders.addressRequiredDesc', 'Please confirm your Qebele and street address/landmark so our team can dispatch your delivery.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openDeliveryDetailsModal(o)}
                      className="px-3.5 py-2 min-h-[38px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shrink-0"
                    >
                      {t('orders.confirmDeliveryAddress', 'Confirm Delivery Address')}
                    </button>
                  </div>
                )}

                {/* Order Returns Tracking */}
                {orderReturns.length > 0 && (
                  <div className="mt-3 p-3 rounded-xl bg-orange-500/10 dark:bg-orange-950/25 border border-orange-500/35 space-y-2 text-xs">
                    <div className="font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-300">
                      {t('orders.returnRequestsCount', { count: orderReturns.length, defaultValue: `Return Requests (${orderReturns.length})` })}
                    </div>
                    {orderReturns.map((ret) => (
                      <div key={ret.return_id} className="p-2.5 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{t('orders.returnNumber', { id: ret.return_id, defaultValue: `Return #${ret.return_id}` })}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-orange-500/20 text-orange-700 dark:text-orange-200 border border-orange-500/35">
                            {t(`orders.returnStatuses.${ret.status}`, String(ret.status || '').replace(/_/g, ' '))}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300"><span className="text-slate-500 dark:text-slate-400">{t('orders.reasonLabel', 'Reason')}:</span> {ret.reason}</p>
                        {Array.isArray(ret.items) && ret.items.map((ri) => (
                          <p key={ri.return_item_id} className="text-slate-700 dark:text-slate-300 text-[11px]">
                            • {ri.product_name} {ri.size ? `(${ri.size})` : ''}: {t('orders.requestedQty', { qty: ri.requested_quantity, unit: ri.unit, defaultValue: `requested ${ri.requested_quantity} ${ri.unit}` })}
                            {ret.status !== 'requested'
                              ? ` • ${t('orders.inspectedQty', {
                                  sellable: ri.sellable_quantity,
                                  unusable: ri.damaged_quantity + ri.expired_quantity + ri.unsuitable_quantity,
                                  defaultValue: `Inspected: ${ri.sellable_quantity} sellable, ${ri.damaged_quantity + ri.expired_quantity + ri.unsuitable_quantity} damaged/unsuitable`,
                                })}`
                              : ''}
                          </p>
                        ))}
                        {ret.refund_decision && ret.refund_decision !== 'pending' && (
                          <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                            {t('orders.refundDecision', 'Refund Decision')}: {ret.refund_decision} {Number(ret.refund_amount || 0) > 0 ? `(${t('common.etb', 'ETB')} ${Number(ret.refund_amount).toFixed(2)})` : ''}
                          </p>
                        )}
                        {ret.rejection_reason && (
                          <p className="text-rose-700 dark:text-rose-300">{t('orders.rejectionReason', 'Rejection Reason')}: {ret.rejection_reason}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Verified Chapa Payment Confirmation */}
                {o.payment_status === 'paid' && o.chapa && (
                  <div className="mt-3 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold uppercase text-emerald-700 dark:text-emerald-300">{t('orders.chapaVerified', 'Chapa Payment Verified')}</span>
                      <span className="ml-2 font-mono text-emerald-900 dark:text-emerald-100">
                        {t('orders.refLabel', 'Ref')}: {o.chapa.chapa_reference || o.chapa.merchant_reference}
                      </span>
                      {o.chapa.chapa_reference && o.chapa.merchant_reference && (
                        <span className="ml-2 text-emerald-700 dark:text-emerald-300/80 font-mono">
                          ({o.chapa.merchant_reference})
                        </span>
                      )}
                    </div>
                    <div className="text-emerald-800 dark:text-emerald-200/90">
                      {parseFloat(o.chapa.amount || o.total_paid || o.total).toFixed(2)} {o.chapa.currency || t('common.etb', 'ETB')}
                      {o.chapa.verified_at ? ` • ${t('orders.verifiedAt', { time: formatDateTime(o.chapa.verified_at), defaultValue: `Verified ${formatDateTime(o.chapa.verified_at)}` })}` : ''}
                    </div>
                  </div>
                )}

                {/* Stage 1: Correction Requested Banner & Inline Form */}
                {o.order_review_status === 'correction_requested' && o.status !== 'voided' && (
                  <div className="mt-3 p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-amber-800 dark:text-amber-300 uppercase">{t('orders.correctionRequestedTitle', 'Action Required: Order Correction Requested')}</p>
                        <p className="text-amber-700 dark:text-amber-100 mt-0.5">{o.correction_message}</p>
                      </div>
                      {editingOrderId !== o.sale_id && (
                        <button
                          type="button"
                          onClick={() => openCorrectionForm(o)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shrink-0"
                        >
                          {t('orders.editResubmit', 'Edit & Resubmit Details')}
                        </button>
                      )}
                    </div>

                    {editingOrderId === o.sale_id && correctionForm && (
                      <form onSubmit={(e) => handleSubmitCorrection(e, o)} className="pt-2 border-t border-amber-500/30 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.contactNameRequired', 'Contact Name *')}</label>
                          <input
                            required
                            value={correctionForm.customer_name}
                            onChange={(e) => setCorrectionForm({ ...correctionForm, customer_name: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.mobilePhoneRequired', 'Mobile Phone *')}</label>
                          <input
                            required
                            value={correctionForm.customer_phone}
                            onChange={(e) => setCorrectionForm({ ...correctionForm, customer_phone: e.target.value })}
                            placeholder="09xxxxxxxx"
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>
                        {o.delivery_type === 'owner_delivery' && (
                          <>
                            <div>
                              <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">
                                {t('orders.fields.deliveryZoneLabel', 'Delivery Qebele / Zone')} {o.payment_status === 'paid' ? t('orders.fields.sameFeeZonesOnly', '(same-fee zones only)') : ''}
                              </label>
                              <select
                                value={correctionForm.delivery_zone}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, delivery_zone: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                              >
                                <option value="">{t('orders.fields.selectQebele', 'Select Qebele...')}</option>
                                {activeZones.map((z) => (
                                  <option key={z} value={z}>{z}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.subcityArea', 'Subcity / Area')}</label>
                              <input
                                value={correctionForm.delivery_subcity}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, delivery_subcity: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.kebele', 'Kebele')}</label>
                              <input
                                value={correctionForm.delivery_kebele}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, delivery_kebele: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.houseNo', 'House / Building No')}</label>
                              <input
                                value={correctionForm.delivery_house_no}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, delivery_house_no: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.landmarkDirections', 'Landmark / Directions')}</label>
                              <input
                                value={correctionForm.delivery_landmark}
                                onChange={(e) => setCorrectionForm({ ...correctionForm, delivery_landmark: e.target.value })}
                                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                              />
                            </div>
                          </>
                        )}
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] text-amber-800 dark:text-amber-200 mb-1">{t('orders.fields.replyNote', 'Reply / Correction Note to Distributor')}</label>
                          <input
                            value={correctionForm.customer_correction_note}
                            onChange={(e) => setCorrectionForm({ ...correctionForm, customer_correction_note: e.target.value })}
                            placeholder={t('orders.fields.replyNotePlaceholder', 'Optional message explaining the updated contact or address')}
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => { setEditingOrderId(null); setCorrectionForm(null); }}
                            className="px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                          >
                            {t('common.cancel', 'Cancel')}
                          </button>
                          <button
                            type="submit"
                            disabled={actionBusyId === o.sale_id}
                            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50 keep-white"
                          >
                            {actionBusyId === o.sale_id ? t('common.submitting', 'Submitting...') : t('orders.resubmitCorrected', 'Resubmit Corrected Details')}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {o.order_review_status === 'correction_resubmitted' && o.status !== 'voided' && (
                  <div className="mt-3 p-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-800 dark:text-cyan-200 text-xs">
                    {t('orders.correctionResubmittedNotice', 'Correction resubmitted — awaiting distributor review.')}
                  </div>
                )}

                {o.status === 'voided' && (
                  <div className="mt-3 p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-red-700 dark:text-red-200 text-xs space-y-1">
                    <p>
                      <strong className="uppercase">{t('orders.orderCancelledLabel', 'Order Cancelled')}:</strong> {o.void_reason || t('orders.status.cancelled', 'Cancelled')}
                    </p>
                    {o.refund_status && o.refund_status !== 'not_applicable' && (
                      <p className="text-amber-700 dark:text-amber-200">
                        <strong>{t('orders.refundStatusLabel', 'Refund Status')}:</strong> <span className="uppercase">{o.refund_status.replace(/_/g, ' ')}</span>
                        {o.refund_reference ? ` • ${t('orders.refLabel', 'Ref')}: ${o.refund_reference}` : ''}
                        {o.refund_note ? ` — ${o.refund_note}` : ''}
                      </p>
                    )}
                  </div>
                )}

                {/* Items */}
                <div className="py-3 divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {o.items?.map((item) => {
                    const unit = item.sale_unit || (item.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen');
                    const imgSrc = getProductImage(
                      item.product_name,
                      item.category_name,
                      item.image_url,
                      item.brand_name
                    );
                    return (
                      <div key={item.item_id || item.product_id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={imgSrc}
                            alt={item.product_name}
                            onError={(e) => handleProductImageError(e, item.category_name)}
                            className="w-11 h-11 rounded object-cover bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shrink-0"
                          />
                          <div>
                            <span className="font-medium text-slate-900 dark:text-slate-200">
                              {item.brand_name ? `${item.brand_name} ` : ''}
                              {item.product_name} {item.size ? `(${item.size})` : ''}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 ml-2">
                              × {item.quantity} {unit}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {parseFloat(item.line_total || item.unit_price * item.quantity).toFixed(2)} {t('common.etb', 'ETB')}
                          </span>
                          {canReview && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedProduct({
                                  productId: item.product_id,
                                  saleId: o.sale_id,
                                  name: item.product_name,
                                })
                              }
                              className="text-xs bg-slate-100 dark:bg-white/5 text-red-600 dark:text-red-400 hover:bg-slate-200 dark:hover:bg-white/10 px-2.5 py-1 min-h-[36px] rounded font-medium border border-slate-300 dark:border-slate-600"
                            >
                              {t('orders.reviewBtn', 'Review')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Metadata & Actions */}
                <div className="mt-2 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs text-slate-500 dark:text-slate-400">
                  {/* Friendly Customer Delivery / Pickup Confirmation Card */}
                  {o.status !== 'voided' &&
                    o.payment_status === 'paid' &&
                    (o.customer_confirmed_at ? (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          ✓ {t('orders.receiptConfirmedBanner', 'Receipt confirmed — Thank you for shopping with BeveraFlow!')}
                        </span>
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300/90">
                          {t('orders.confirmedAt', { time: formatDateTime(o.customer_confirmed_at), defaultValue: `Confirmed ${formatDateTime(o.customer_confirmed_at)}` })}
                        </span>
                      </div>
                    ) : (
                      (['dispatched', 'out_for_delivery', 'in_transit', 'delivered'].includes(ds) ||
                        (o.delivery_type === 'pickup' && !['cancelled', 'rejected'].includes(ds))) && (
                        <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-cyan-500/15 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                              {t('orders.arrivedTitle', 'Your order has arrived! We hope everything is perfect.')}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                              {o.delivery_type === 'pickup'
                                ? t('orders.arrivedPickupHint', 'Once you collect your order at our warehouse, let us know below.')
                                : t('orders.arrivedDeliveryHint', 'Once your driver hands over your beverages, please confirm delivery receipt below.')}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={actionBusyId === o.sale_id}
                            onClick={() => handleConfirmDelivery(o)}
                            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-md disabled:opacity-50 shrink-0 keep-white"
                          >
                            {actionBusyId === o.sale_id ? t('common.confirming', 'Confirming...') : t('orders.confirmReceivedBtn', 'I received my order, thank you!')}
                          </button>
                        </div>
                      )
                    ))}

                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>
                          {t('orders.fulfillmentLabel', 'Fulfillment')}:{' '}
                          <strong className="uppercase text-slate-900 dark:text-slate-200">
                            {o.delivery_type === 'owner_delivery'
                              ? t('orders.companyCarDelivery', 'BeveraFlow Company Car Delivery')
                              : t('orders.warehousePickup', 'Warehouse Pickup')}
                          </strong>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            o.transport_option === 'own_transport' || o.delivery_type === 'pickup'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                              : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                          }`}
                        >
                          {o.transport_option === 'own_transport' || o.delivery_type === 'pickup'
                            ? t('orders.ownTransportFree', 'My Own Transport (FREE)')
                            : t('orders.companyCarShort', 'BeveraFlow Company Car')}
                        </span>
                        {o.delivery_zone ? <span>• {o.delivery_zone}</span> : null}
                        {o.delivery_address ? <span>— {o.delivery_address}</span> : null}
                        {o.delivery_lat && o.delivery_lng && (
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${o.delivery_lat}&mlon=${o.delivery_lng}#map=17/${o.delivery_lat}/${o.delivery_lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-cyan-600 dark:text-cyan-400 hover:underline"
                          >
                            {t('orders.mapPin', 'Map Pin')} →
                          </a>
                        )}
                      </div>
                      {o.delivery_type === 'owner_delivery' && o.driver_name && (
                        <div className="text-cyan-700 dark:text-cyan-200">
                          {t('orders.assignedDriver', 'Assigned Driver')}: <strong>{o.driver_name}</strong>
                          {o.driver_vehicle ? ` (${o.driver_vehicle})` : ''}
                          {o.driver_phone && (
                            <a
                              href={`tel:${String(o.driver_phone).replace(/\s+/g, '')}`}
                              className="ml-2 underline text-emerald-700 dark:text-emerald-300 font-semibold"
                            >
                              {t('orders.callDriver', { phone: o.driver_phone, defaultValue: `Call ${o.driver_phone}` })}
                            </a>
                          )}
                        </div>
                      )}
                      <div>
                        {t('receipts.subtotal', 'Subtotal')}: {parseFloat(o.subtotal || 0).toFixed(2)} {t('common.etb', 'ETB')} • {t('receipts.delivery', 'Delivery')}:{' '}
                        {parseFloat(o.delivery_fee || 0).toFixed(2)} {t('common.etb', 'ETB')} • {t('orders.payment.paid', 'Paid')}: {parseFloat(o.total_paid || 0).toFixed(2)} {t('common.etb', 'ETB')}
                        {o.chapa?.chapa_charge != null ? ` • ${t('orders.chapaFee', 'Chapa Fee')}: ${parseFloat(o.chapa.chapa_charge).toFixed(2)} ${t('common.etb', 'ETB')}` : ''}
                        {o.chapa?.merchant_reference ? ` • ${t('receipts.chapaRef', 'Chapa Ref')}: ${o.chapa.merchant_reference}` : ''}
                      </div>
                      {isPendingUnpaid && o.reservation_expires_at && (
                        <div className="text-amber-700 dark:text-amber-300">
                          {t('orders.stockHoldExpires', 'Stock hold expires')}: {formatDateTime(o.reservation_expires_at)}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                    {isPendingUnpaid && (resvValid || ['failed', 'cancelled'].includes(o.chapa?.status)) && (
                      <button
                        type="button"
                        disabled={actionBusyId === o.sale_id}
                        onClick={() => handlePayNow(o)}
                        className="px-3.5 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold disabled:opacity-50 keep-white"
                      >
                        {actionBusyId === o.sale_id
                          ? t('common.loadingShort', 'Loading...')
                          : o.chapa
                            ? t('orders.retryChapaPayment', 'Retry Chapa Payment')
                            : t('orders.payWithChapa', 'Pay with Chapa')}
                      </button>
                    )}
                    {isPendingUnpaid && o.chapa?.merchant_reference && (
                      <button
                        type="button"
                        disabled={actionBusyId === o.sale_id}
                        onClick={() => handleManualVerify(o.chapa.merchant_reference, o.sale_id)}
                        className="px-3 py-2 min-h-[38px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600 font-medium"
                      >
                        {t('orders.checkPaymentStatus', 'Check Payment Status')}
                      </button>
                    )}
                    {isPendingUnpaid && (
                      <button
                        type="button"
                        disabled={actionBusyId === o.sale_id}
                        onClick={() => handleCancelOrder(o.sale_id)}
                        className="px-3 py-2 min-h-[38px] rounded-lg bg-red-500/10 dark:bg-white/5 hover:bg-red-500/20 text-red-700 dark:text-red-300 border border-red-500/30 font-medium"
                      >
                        {t('orders.cancelOrder', 'Cancel Order')}
                      </button>
                    )}
                    {isEligibleForRequests && (
                      <>
                        {hasPendingCorrection ? (
                          <span className="px-3 py-2 min-h-[38px] rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 font-medium inline-flex items-center">
                            {t('orders.correctionPending', 'Correction Request Pending')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={actionBusyId === o.sale_id}
                            onClick={() =>
                              openOrderRequestModal(
                                o,
                                o.delivery_type === 'owner_delivery' ? 'address_correction' : 'order_correction'
                              )
                            }
                            className="px-3 py-2 min-h-[38px] rounded-lg bg-cyan-600/15 dark:bg-cyan-600/20 hover:bg-cyan-600/25 dark:hover:bg-cyan-600/35 text-cyan-700 dark:text-cyan-200 border border-cyan-500/35 font-semibold disabled:opacity-50"
                          >
                            {o.delivery_type === 'owner_delivery'
                              ? t('orders.requestAddressCorrection', 'Request Address / Order Correction')
                              : t('orders.requestOrderCorrection', 'Request Order Correction')}
                          </button>
                        )}
                        {!isPendingUnpaid && canCustomerCancelPreDispatch && (
                          hasPendingCancellation ? (
                            <span className="px-3 py-2 min-h-[38px] rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 font-medium inline-flex items-center">
                              {t('orders.cancellationPending', 'Cancellation Request Pending')}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={actionBusyId === o.sale_id}
                              onClick={() => openOrderRequestModal(o, 'cancellation')}
                              className="px-3 py-2 min-h-[38px] rounded-lg bg-rose-600/15 hover:bg-rose-600/25 text-rose-700 dark:text-rose-200 border border-rose-500/35 font-semibold disabled:opacity-50"
                            >
                              {t('orders.requestCancellation', 'Request Cancellation')}
                            </button>
                          )
                        )}
                      </>
                    )}
                    {isDispatchedOrDelivered && o.status !== 'voided' && ds !== 'delivered' && (
                      <>
                        {/* Order is already dispatched &amp; on its way (cancellation closed). */}
                        <span className="px-3 py-2 rounded-lg bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 text-[11px] font-medium">
                          {t('orders.dispatchedCancelClosed', 'Order is already dispatched & on its way (cancellation closed).')}
                        </span>
                      </>
                    )}
                    {isDeliveredForReturn && (
                      <button
                        type="button"
                        onClick={() => openReturnModal(o)}
                        className="px-3 py-2 min-h-[38px] rounded-lg bg-orange-600/15 dark:bg-orange-600/20 hover:bg-orange-600/25 dark:hover:bg-orange-600/35 text-orange-700 dark:text-orange-200 border border-orange-500/35 font-semibold"
                      >
                        {t('orders.requestReturn', 'Request Return')}
                      </button>
                    )}
                    {o.payment_status === 'paid' && o.status !== 'voided' && (
                      <button
                        type="button"
                        onClick={() => setReceiptOrder(o)}
                        className="px-3 py-2 min-h-[38px] rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-600 font-medium"
                      >
                        {t('orders.receiptBtn', 'Receipt')}
                      </button>
                    )}
                  </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptOrder && (
        <ModalPortal onClose={() => setReceiptOrder(null)}>
          <div className="printable-receipt bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-lg w-full p-6 text-sm text-slate-800 dark:text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-700 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('receipts.title', 'BeveraFlow Receipt')}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('receipts.orderRef', { id: receiptOrder.sale_id, defaultValue: `Order #${receiptOrder.sale_id}` })} • {formatDateTime(receiptOrder.created_at)}</p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                className="no-print text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>
            <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
              <p><strong>{t('receipts.customer', 'Customer')}:</strong> {receiptOrder.customer_name || 'N/A'} ({receiptOrder.customer_phone || 'N/A'})</p>
              <p><strong>{t('receipts.method', 'Method')}:</strong> {receiptOrder.delivery_type} {receiptOrder.delivery_zone ? `(${receiptOrder.delivery_zone})` : ''}</p>
              {receiptOrder.delivery_address && <p><strong>{t('receipts.address', 'Address')}:</strong> {receiptOrder.delivery_address}</p>}
              {receiptOrder.chapa?.merchant_reference && <p><strong>{t('receipts.chapaRef', 'Chapa Ref')}:</strong> {receiptOrder.chapa.merchant_reference}</p>}
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800 py-2">
              {receiptOrder.items?.map((it) => (
                <div key={it.item_id || it.product_id} className="py-1.5 flex justify-between">
                  <span>{it.product_name} {it.size || ''} × {it.quantity} {it.sale_unit}</span>
                  <span>{parseFloat(it.line_total).toFixed(2)} {t('common.etb', 'ETB')}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-right">
              <p className="text-slate-500 dark:text-slate-400">{t('receipts.subtotal', 'Subtotal')}: {parseFloat(receiptOrder.subtotal).toFixed(2)} {t('common.etb', 'ETB')}</p>
              <p className="text-slate-500 dark:text-slate-400">{t('receipts.delivery', 'Delivery')}: {parseFloat(receiptOrder.delivery_fee || 0).toFixed(2)} {t('common.etb', 'ETB')}</p>
              <p className="text-base font-bold text-slate-900 dark:text-white">{t('receipts.totalPaid', 'Total Paid')}: {parseFloat(receiptOrder.total).toFixed(2)} {t('common.etb', 'ETB')}</p>
            </div>
            <p className="text-center text-xs text-slate-500 pt-1">{t('receipts.thankYou', 'Thank you for choosing BeveraFlow — Smarter Beverage Distribution')}</p>
            <div className="no-print flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold keep-white"
              >
                {t('receipts.print', 'Print')}
              </button>
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200"
              >
                {t('receipts.close', 'Close')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Customer Request Correction / Cancellation Modal */}
      {reqModalOrder && (
        <ModalPortal onClose={() => actionBusyId !== reqModalOrder.sale_id && setReqModalOrder(null)}>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl text-sm text-slate-700 dark:text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {reqModalMode === 'cancellation'
                    ? t('orders.reqModal.cancelTitle', { id: reqModalOrder.sale_id, defaultValue: `Request Cancellation — Order #${reqModalOrder.sale_id}` })
                    : t('orders.reqModal.correctionTitle', { id: reqModalOrder.sale_id, defaultValue: `Request Order / Address Correction — Order #${reqModalOrder.sale_id}` })}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('orders.reqModal.subtitle', 'All post-checkout change requests are reviewed by BeveraFlow admin before taking effect.')}
                </p>
              </div>
              <button
                type="button"
                disabled={actionBusyId === reqModalOrder.sale_id}
                onClick={() => setReqModalOrder(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            {['assigned', 'out_for_delivery', 'in_transit'].includes(reqModalOrder.delivery_status || '') && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs">
                {t('orders.reqModal.inTransitWarning', 'Your order is currently assigned or out for delivery. Admin approval is required before any address or cancellation update can be applied.')}
              </div>
            )}

            {reqError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-200 text-xs">
                {reqError}
              </div>
            )}

            <form onSubmit={handleSubmitOrderRequest} className="space-y-3 text-xs">
              {reqModalMode !== 'cancellation' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.reqModal.requestType', 'Request Type')}</label>
                      <select
                        value={reqModalMode}
                        onChange={(e) => setReqModalMode(e.target.value)}
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      >
                        {reqModalOrder.delivery_type === 'owner_delivery' && (
                          <option value="address_correction">{t('orders.requestTypes.address_correction', 'Delivery Address Correction')}</option>
                        )}
                        <option value="order_correction">{t('orders.requestTypes.order_correction', 'Order / Contact Correction')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.fields.contactName', 'Contact Name')}</label>
                      <input
                        type="text"
                        value={reqForm.customer_name}
                        onChange={(e) => setReqForm((f) => ({ ...f, customer_name: e.target.value }))}
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.fields.ethiopianPhone', 'Ethiopian Mobile Phone')}</label>
                      <input
                        type="tel"
                        value={reqForm.customer_phone}
                        onChange={(e) => setReqForm((f) => ({ ...f, customer_phone: e.target.value }))}
                        placeholder="09XXXXXXXX / +2519XXXXXXXX"
                        className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    {reqModalOrder.delivery_type === 'owner_delivery' && (
                      <div>
                        <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.fields.qebeleZone', 'Qebele / Delivery Zone')}</label>
                        {activeZones.length > 0 ? (
                          <select
                            value={reqForm.delivery_zone}
                            onChange={(e) => setReqForm((f) => ({ ...f, delivery_zone: e.target.value }))}
                            className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          >
                            <option value="">{t('orders.reqModal.keepCurrent', { zone: reqModalOrder.delivery_zone || 'N/A', defaultValue: `Keep current (${reqModalOrder.delivery_zone || 'N/A'})` })}</option>
                            {activeZones.map((z) => (
                              <option key={z} value={z}>{z}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={reqForm.delivery_zone}
                            onChange={(e) => setReqForm((f) => ({ ...f, delivery_zone: e.target.value }))}
                            className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {reqModalOrder.delivery_type === 'owner_delivery' && (
                    <>
                      <div>
                        <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.fields.deliveryAddress', 'Delivery Address')}</label>
                        <input
                          type="text"
                          value={reqForm.delivery_address}
                          onChange={(e) => setReqForm((f) => ({ ...f, delivery_address: e.target.value }))}
                          placeholder={t('orders.fields.deliveryAddressPlaceholder', 'Street, building, or clear directions')}
                          className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          value={reqForm.delivery_subcity}
                          onChange={(e) => setReqForm((f) => ({ ...f, delivery_subcity: e.target.value }))}
                          placeholder={t('orders.fields.subcity', 'Subcity')}
                          className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={reqForm.delivery_kebele}
                          onChange={(e) => setReqForm((f) => ({ ...f, delivery_kebele: e.target.value }))}
                          placeholder={t('orders.fields.kebele', 'Kebele')}
                          className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={reqForm.delivery_house_no}
                          onChange={(e) => setReqForm((f) => ({ ...f, delivery_house_no: e.target.value }))}
                          placeholder={t('orders.fields.houseNoShort', 'House No.')}
                          className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.fields.nearbyLandmark', 'Nearby Landmark')}</label>
                        <input
                          type="text"
                          value={reqForm.delivery_landmark}
                          onChange={(e) => setReqForm((f) => ({ ...f, delivery_landmark: e.target.value }))}
                          placeholder={t('orders.fields.landmarkPlaceholder', 'Nearby mosque, church, school, or shop...')}
                          className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.fields.orderNotes', 'Order Instructions / Notes')}</label>
                    <input
                      type="text"
                      value={reqForm.notes}
                      onChange={(e) => setReqForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder={t('orders.fields.orderNotesPlaceholder', 'Optional delivery instructions...')}
                      className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-slate-800 dark:text-slate-200 font-semibold mb-1">
                  {t('orders.reqModal.reasonLabel', 'Reason for Request * (required, minimum 5 characters)')}
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={reqForm.reason}
                  onChange={(e) => setReqForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder={
                    reqModalMode === 'cancellation'
                      ? t('orders.reqModal.cancelReasonPlaceholder', 'Please explain why you need to cancel this order...')
                      : t('orders.reqModal.correctionReasonPlaceholder', 'Please explain why you need this address or order detail updated...')
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={actionBusyId === reqModalOrder.sale_id}
                  onClick={() => setReqModalOrder(null)}
                  className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 font-semibold"
                >
                  {t('common.close', 'Close')}
                </button>
                <button
                  type="submit"
                  disabled={actionBusyId === reqModalOrder.sale_id || reqForm.reason.trim().length < 5}
                  className={`px-4 py-2 min-h-[40px] rounded-lg text-white font-bold disabled:opacity-50 keep-white ${
                    reqModalMode === 'cancellation'
                      ? 'bg-rose-600 hover:bg-rose-500'
                      : 'bg-cyan-600 hover:bg-cyan-500'
                  }`}
                >
                  {actionBusyId === reqModalOrder.sale_id
                    ? t('common.submitting', 'Submitting...')
                    : reqModalMode === 'cancellation'
                      ? t('orders.reqModal.submitCancel', 'Submit Cancellation Request')
                      : t('orders.reqModal.submitCorrection', 'Submit Correction Request')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Confirm Pre-Dispatch Delivery Address Modal */}
      {deliveryModalOrder && (
        <ModalPortal onClose={() => actionBusyId !== deliveryModalOrder.sale_id && setDeliveryModalOrder(null)}>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl text-sm text-slate-700 dark:text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('orders.deliveryModal.title', { id: deliveryModalOrder.sale_id, defaultValue: `Confirm Delivery Address — Order #${deliveryModalOrder.sale_id}` })}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('orders.deliveryModal.subtitle', 'Select destination Qebele and delivery location prior to dispatch.')}</p>
              </div>
              <button type="button" onClick={() => setDeliveryModalOrder(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1">✕</button>
            </div>
            {deliveryErr && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-200 text-xs">{deliveryErr}</div>
            )}
            {savedAddresses.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <p className="text-slate-500 dark:text-slate-400 font-semibold uppercase">{t('orders.deliveryModal.selectSavedAddress', 'Select Saved Address')}</p>
                <div className="flex flex-wrap gap-2">
                  {savedAddresses.map((sa) => (
                    <button
                      key={sa.address_id}
                      type="button"
                      onClick={() => setDeliveryForm((f) => ({
                        ...f,
                        delivery_zone: sa.delivery_zone || f.delivery_zone,
                        delivery_subcity: sa.delivery_subcity || '',
                        delivery_kebele: sa.delivery_kebele || '',
                        delivery_house_no: sa.delivery_house_no || '',
                        delivery_landmark: sa.delivery_landmark || sa.delivery_address || '',
                      }))}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-left"
                    >
                      <div className="font-bold text-slate-900 dark:text-white">{sa.delivery_zone}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">{sa.delivery_address}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <form onSubmit={handleSaveDeliveryDetails} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-medium mb-1">{t('orders.deliveryModal.destinationQebele', 'Destination Qebele *')}</label>
                {activeZones.length > 0 ? (
                  <select
                    required
                    value={deliveryForm.delivery_zone}
                    onChange={(e) => setDeliveryForm((f) => ({ ...f, delivery_zone: e.target.value }))}
                    className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="">{t('orders.deliveryModal.selectDestinationQebele', 'Select destination Qebele...')}</option>
                    {activeZones.map((z) => <option key={z} value={z}>{z}</option>)}
                  </select>
                ) : (
                  <input
                    required
                    type="text"
                    value={deliveryForm.delivery_zone}
                    onChange={(e) => setDeliveryForm((f) => ({ ...f, delivery_zone: e.target.value }))}
                    placeholder="Qebele 05"
                    className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  type="text"
                  value={deliveryForm.delivery_subcity}
                  onChange={(e) => setDeliveryForm((f) => ({ ...f, delivery_subcity: e.target.value }))}
                  placeholder={t('orders.deliveryModal.subcityPlaceholder', 'Area / Sub-city *')}
                  className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={deliveryForm.delivery_kebele}
                  onChange={(e) => setDeliveryForm((f) => ({ ...f, delivery_kebele: e.target.value }))}
                  placeholder={t('orders.deliveryModal.kebelePlaceholder', 'Kebele / Woreda')}
                  className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={deliveryForm.delivery_house_no}
                  onChange={(e) => setDeliveryForm((f) => ({ ...f, delivery_house_no: e.target.value }))}
                  placeholder={t('orders.deliveryModal.housePlaceholder', 'House / Building No.')}
                  className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <input
                  required
                  type="text"
                  value={deliveryForm.delivery_landmark}
                  onChange={(e) => setDeliveryForm((f) => ({ ...f, delivery_landmark: e.target.value }))}
                  placeholder={t('orders.deliveryModal.landmarkPlaceholder', 'Landmark / Street Details *')}
                  className="px-3 py-2 min-h-[40px] rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deliveryForm.save_address}
                  onChange={(e) => setDeliveryForm((f) => ({ ...f, save_address: e.target.checked }))}
                  className="w-4 h-4 rounded bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600"
                />
                <span>{t('orders.deliveryModal.saveForFuture', 'Save this confirmed address for future orders')}</span>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setDeliveryModalOrder(null)} className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-300 font-semibold">{t('common.close', 'Close')}</button>
                <button
                  type="submit"
                  disabled={actionBusyId === deliveryModalOrder.sale_id}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold disabled:opacity-50"
                >
                  {actionBusyId === deliveryModalOrder.sale_id ? t('common.saving', 'Saving...') : t('orders.deliveryModal.confirmBtn', 'Confirm Address')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Return Request Modal (Delivered Orders) */}
      {returnModalOrder && (
        <ModalPortal onClose={() => actionBusyId !== returnModalOrder.sale_id && setReturnModalOrder(null)}>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl text-sm text-slate-700 dark:text-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('orders.returnModal.title', { id: returnModalOrder.sale_id, defaultValue: `Request Return — Order #${returnModalOrder.sale_id}` })}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('orders.returnModal.subtitle', 'Select affected beverages and quantities. Returned items undergo warehouse inspection before restocking or refunding.')}</p>
              </div>
              <button type="button" onClick={() => setReturnModalOrder(null)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1">✕</button>
            </div>
            {returnErr && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-200 text-xs">{returnErr}</div>
            )}
            <form onSubmit={handleSubmitReturn} className="space-y-3 text-xs">
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                {(returnModalOrder.items || []).map((it) => (
                  <div key={it.item_id || it.product_id} className="p-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{it.product_name} {it.size ? `(${it.size})` : ''}</p>
                      <p className="text-slate-500 dark:text-slate-400">{t('orders.returnModal.deliveredQty', { qty: it.quantity, unit: it.sale_unit, defaultValue: `Delivered: ${it.quantity} ${it.sale_unit}` })}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="text-slate-500 dark:text-slate-400">{t('orders.returnModal.returnQty', 'Return Qty:')}</label>
                      <input
                        type="number"
                        min={0}
                        max={it.quantity}
                        value={returnQtyMap[it.product_id] ?? 0}
                        onChange={(e) => setReturnQtyMap((prev) => ({
                          ...prev,
                          [it.product_id]: Math.min(Number(it.quantity), Math.max(0, parseInt(e.target.value || '0', 10) || 0)),
                        }))}
                        className="w-20 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-center"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-slate-800 dark:text-slate-200 font-semibold mb-1">{t('orders.returnModal.reasonLabel', 'Return Reason * (min 5 characters)')}</label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder={t('orders.returnModal.reasonPlaceholder', 'Describe damaged crates, leaking seals, wrong item, or near-expiry batch...')}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setReturnModalOrder(null)} className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-300 font-semibold">{t('common.close', 'Close')}</button>
                <button
                  type="submit"
                  disabled={actionBusyId === returnModalOrder.sale_id}
                  className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-bold disabled:opacity-50 keep-white"
                >
                  {actionBusyId === returnModalOrder.sale_id ? t('common.submitting', 'Submitting...') : t('orders.returnModal.submitBtn', 'Submit Return Request')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Review Modal */}
      {selectedProduct && (
        <ModalPortal onClose={() => setSelectedProduct(null)}>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-md w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-1">{t('orders.reviewModal.title', { name: selectedProduct.name, defaultValue: `Review: ${selectedProduct.name}` })}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{t('orders.reviewModal.subtitle', 'Share your feedback on product quality and delivery')}</p>

            <form onSubmit={handleReviewSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">{t('orders.reviewModal.rating', 'Rating')}</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`text-2xl ${star <= rating ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">{t('orders.reviewModal.comments', 'Comments')}</label>
                <textarea
                  rows="3"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t('orders.reviewModal.commentsPlaceholder', 'How was the product freshness and delivery?')}
                  className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg text-sm bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="px-4 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 min-h-[44px] bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 keep-white"
                >
                  {t('orders.reviewModal.submitBtn', 'Submit Review')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
