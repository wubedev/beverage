import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Decimal from 'decimal.js-light';
import {
  getCart,
  getSavedAddresses,
  placeOnlineOrder,
  getCheckoutDeliveryRates,
  chapaInitialize,
} from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';
import BackButton from '../../components/common/BackButton';
import {
  extractAvailableZones,
  buildZoneRateSummary,
  filterActiveDeliveryRates,
  calculateCheckoutDelivery,
} from '../../utils/deliveryCheckout';
import { dispatchCartUpdated, formatCartActionError } from '../../utils/cartErrors';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

function normalizeMobilePreview(raw) {
  const cleaned = String(raw || '').trim().replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('+251')) return '0' + cleaned.slice(4);
  if (cleaned.startsWith('00251')) return '0' + cleaned.slice(5);
  if (cleaned.startsWith('251') && cleaned.length === 12) return '0' + cleaned.slice(3);
  if (/^[79]\d{8}$/.test(cleaned)) return '0' + cleaned;
  return cleaned;
}

export default function CheckoutPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const selectedProductIds = useMemo(() => {
    const fromState = location.state?.selectedProductIds;
    if (Array.isArray(fromState) && fromState.length > 0) return fromState.map(Number);
    try {
      const saved = sessionStorage.getItem('wube_checkout_selected_ids');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(Number);
      }
    } catch {
      // Ignore
    }
    return null;
  }, [location.state]);

  const [cartItems, setCartItems] = useState([]);
  const [deliveryRates, setDeliveryRates] = useState([]);
  const [ratesLoaded, setRatesLoaded] = useState(false);
  const [ratesError, setRatesError] = useState('');
  const [loading, setLoading] = useState(true);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [fulfillmentMethod, setFulfillmentMethod] = useState('warehouse_pickup');
  const [transportChoice, setTransportChoice] = useState('own_transport');
  const transportOption =
    fulfillmentMethod === 'warehouse_pickup' && transportChoice === 'own_transport'
      ? 'own_transport'
      : 'company_vehicle';
  const deliveryType = transportOption === 'own_transport' ? 'pickup' : 'owner_delivery';
  const [deliveryZone, setDeliveryZone] = useState('');
  const [deliverySubcity, setDeliverySubcity] = useState('');
  const [deliveryKebele, setDeliveryKebele] = useState('');
  const [deliveryHouseNo, setDeliveryHouseNo] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryLat, setDeliveryLat] = useState(null);
  const [deliveryLng, setDeliveryLng] = useState(null);
  const [geoStatus, setGeoStatus] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);
  const [notes, setNotes] = useState('');
  const [deferDeliveryDetails, setDeferDeliveryDetails] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedSavedId, setSelectedSavedId] = useState(null);
  const [saveAddressChecked, setSaveAddressChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState(null);
  const [clientOrderKey, setClientOrderKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');

  useEffect(() => {
    setCustomerName(user?.full_name || '');
    setCustomerEmail(user?.email || '');
  }, [user?.full_name, user?.email]);

  const refreshCheckoutData = async ({ showLoader = false } = {}) => {
    if (showLoader) setLoading(true);
    try {
      const [cartRes, ratesRes, addrRes] = await Promise.all([
        getCart(),
        getCheckoutDeliveryRates(),
        getSavedAddresses().catch(() => null),
      ]);
      if (cartRes?.success) {
        const allCart = cartRes.data || [];
        const filtered = selectedProductIds
          ? allCart.filter((i) => selectedProductIds.includes(Number(i.product_id)))
          : allCart;
        setCartItems(filtered);
      }
      if (addrRes?.success && Array.isArray(addrRes.data)) {
        setSavedAddresses(addrRes.data);
      }
      if (ratesRes?.success) {
        const rates = filterActiveDeliveryRates(ratesRes.data || []);
        setDeliveryRates(rates);
        setRatesError('');
        setDeliveryZone((prevZone) => {
          const activeSet = new Set(rates.map((r) => String(r.zone || '').trim()).filter(Boolean));
          if (prevZone && activeSet.has(prevZone)) return prevZone;
          return prevZone || '';
        });
      } else {
        setRatesError(ratesRes?.message || 'Unable to load delivery zones and rates right now.');
      }
      setRatesLoaded(true);
    } catch (err) {
      const msg = err.message || 'Failed to load checkout details';
      setError(msg);
      setRatesError(msg);
      setRatesLoaded(true);
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useEffect(() => {
    refreshCheckoutData({ showLoader: true });
    const handleFocus = () => {
      refreshCheckoutData({ showLoader: false });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshCheckoutData({ showLoader: false });
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [selectedProductIds]);

  const availableZones = useMemo(
    () => extractAvailableZones(deliveryRates),
    [deliveryRates]
  );

  const zoneRateSummary = useMemo(
    () => buildZoneRateSummary(deliveryRates),
    [deliveryRates]
  );

  const subtotalDec = useMemo(
    () =>
      cartItems.reduce(
        (acc, item) => acc.plus(new Decimal(item.unit_price || 0).times(parseInt(item.quantity || 0, 10))),
        new Decimal(0)
      ),
    [cartItems]
  );

  const deliveryCheck = useMemo(
    () =>
      calculateCheckoutDelivery({
        deliveryType,
        deliveryZone,
        cartItems,
        deliveryRates,
      }),
    [deliveryType, deliveryZone, cartItems, deliveryRates]
  );

  const effectiveDeliveryFeeDec =
    deliveryType === 'owner_delivery' && (deferDeliveryDetails || !deliveryZone.trim())
      ? new Decimal(0)
      : deliveryCheck.feeDec;
  const totalDec = subtotalDec.plus(effectiveDeliveryFeeDec).toDecimalPlaces(2);
  const phoneNorm = normalizeMobilePreview(customerPhone);
  const phoneValid = /^0[79]\d{8}$/.test(phoneNorm);
  const hasUnpurchasable = cartItems.some((item) => item.is_purchasable === false);
  const deliveryRateBlocked =
    deliveryType === 'owner_delivery' &&
    !deferDeliveryDetails &&
    (Boolean(ratesError) || !deliveryZone.trim() || deliveryCheck.missingCategories.length > 0);

  const composedAddress = useMemo(() => {
    const parts = [
      deliverySubcity.trim(),
      deliveryKebele.trim() ? `Kebele ${deliveryKebele.trim()}` : '',
      deliveryHouseNo.trim() ? `House/Bldg ${deliveryHouseNo.trim()}` : '',
      deliveryLandmark.trim() ? `Near ${deliveryLandmark.trim()}` : '',
    ].filter(Boolean);
    return parts.join(', ');
  }, [deliverySubcity, deliveryKebele, deliveryHouseNo, deliveryLandmark]);

  const handleUseCurrentLocation = () => {
    setGeoStatus('');
    if (!navigator.geolocation) {
      setGeoStatus(t('checkout.geoNotSupported', 'Browser location is not supported on this device. Please enter your address manually.'));
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setDeliveryLat(lat);
        setDeliveryLng(lng);
        setGeoStatus(t('checkout.geoPinnedMsg', 'Location pinned ({{lat}}, {{lng}}). You can still edit your address below.', { lat, lng }));
        setGeoLoading(false);
      },
      (err) => {
        setGeoStatus(
          err?.code === 1
            ? t('checkout.geoPermissionDeclined', 'Location permission was declined. Please enter your manual address below.')
            : t('checkout.geoDetectFailed', 'Unable to detect GPS coordinates right now. Please enter your manual address below.')
        );
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handlePayWithChapa = async (saleIdToPay) => {
    const initRes = await chapaInitialize({
      sale_id: saleIdToPay,
      customer_name: customerName.trim(),
      phone: phoneNorm,
      ...(customerEmail.trim() ? { email: customerEmail.trim() } : {}),
    });
    if (!initRes?.success || !initRes?.data?.checkout_url) {
      throw new Error(initRes?.message || t('checkout.chapaInitFailed', 'Unable to start Chapa checkout session'));
    }
    window.location.href = initRes.data.checkout_url;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cartItems.length === 0) return;
    setError('');

    if (!customerName.trim()) {
      setError(t('checkout.customerNameRequired', 'Customer full name is required.'));
      return;
    }
    if (!phoneValid) {
      setError(t('checkout.validPhoneRequired', 'Enter a valid Ethiopian mobile number (09xxxxxxxx or 07xxxxxxxx).'));
      return;
    }
    if (deliveryRateBlocked) {
      setError(t('checkout.deliveryRateBlockedErr', 'Delivery pricing is not configured for the selected zone/category. Select Warehouse Pickup or defer delivery details.'));
      return;
    }
    if (deliveryType === 'owner_delivery' && !deferDeliveryDetails && (!deliverySubcity.trim() || !deliveryLandmark.trim())) {
      setError(t('checkout.addressDetailsRequiredErr', 'Area / Sub-city and Landmark / Street details are required when entering address now, or choose to provide address before dispatch.'));
      return;
    }

    setSubmitting(true);
    try {
      let saleId = createdOrderId;
      if (!saleId) {
        const sendAddressNow = deliveryType === 'owner_delivery' && !deferDeliveryDetails;
        const orderRes = await placeOnlineOrder({
          items: cartItems.map((i) => ({
            product_id: i.product_id,
            quantity: i.quantity,
            expected_size: i.size || null,
          })),
          delivery_type: deliveryType,
          transport_option: transportOption,
          defer_delivery_details: deliveryType === 'owner_delivery' ? deferDeliveryDetails : false,
          delivery_zone: sendAddressNow && deliveryZone.trim() ? deliveryZone.trim() : undefined,
          delivery_address: sendAddressNow && composedAddress ? composedAddress : undefined,
          delivery_subcity: sendAddressNow ? deliverySubcity.trim() : undefined,
          delivery_kebele: sendAddressNow && deliveryKebele.trim() ? deliveryKebele.trim() : undefined,
          delivery_house_no: sendAddressNow && deliveryHouseNo.trim() ? deliveryHouseNo.trim() : undefined,
          delivery_landmark: sendAddressNow ? deliveryLandmark.trim() : undefined,
          delivery_lat: sendAddressNow && deliveryLat !== null ? deliveryLat : undefined,
          delivery_lng: sendAddressNow && deliveryLng !== null ? deliveryLng : undefined,
          save_address: sendAddressNow ? saveAddressChecked : false,
          customer_name: customerName.trim(),
          customer_phone: phoneNorm,
          payment_method: 'chapa',
          notes: notes.trim() || undefined,
          shown_total: totalDec.toNumber(),
          client_order_key: clientOrderKey,
        });
        if (!orderRes?.success) {
          if (orderRes?.code === 'PRICE_CHANGED') {
            await refreshCheckoutData({ showLoader: false });
            setClientOrderKey(crypto.randomUUID());
          }
          throw new Error(formatCartActionError(orderRes, 'Could not create order'));
        }
        saleId = orderRes.data.sale_id;
        setCreatedOrderId(saleId);
        dispatchCartUpdated(null);
        try {
          sessionStorage.removeItem('wube_checkout_selected_ids');
        } catch {
          // Ignore
        }
      }

      await handlePayWithChapa(saleId);
    } catch (err) {
      setError(err.message || 'Checkout error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-slate-400">{t('checkout.loadingCheckout', 'Loading checkout...')}</div>;
  }

  if (cartItems.length === 0 && !createdOrderId) {
    return (
      <div className="max-w-md mx-auto p-8 text-center">
        <BackButton fallbackTo="/products" />
        <p className="text-slate-400 mb-4">{t('cart.empty', 'Your cart is empty.')}</p>
        <Link
          to="/products"
          className="bg-red-600 text-white keep-white px-5 py-2.5 min-h-[44px] rounded-lg font-medium hover:bg-red-700 inline-flex items-center justify-center"
        >
          {t('products.browseProducts', 'Browse Products')}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <BackButton fallbackTo="/cart" />
      <h1 className="text-2xl font-bold text-white mb-6">{t('checkout.pageTitle', 'Checkout & Chapa Payment')}</h1>

      {error && (
        <div className="mb-6 bg-red-500/20 border border-red-500/50 text-red-200 px-4 py-3 rounded-lg text-sm space-y-2">
          <p>{error}</p>
          {createdOrderId && (
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => handlePayWithChapa(createdOrderId).catch((e) => setError(e.message))}
                className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white keep-white text-xs font-semibold"
              >
                {t('checkout.retryChapaRedirect', 'Retry Chapa Redirect')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/orders')}
                className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
              >
                {t('checkout.viewOrderInMyOrders', 'View Order #{{id}} in My Orders', { id: createdOrderId })}
              </button>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Customer Contact */}
        <div className="bg-slate-900/70 p-5 rounded-xl border border-slate-700 space-y-4">
          <h3 className="font-semibold text-white">1. {t('checkout.contactDetails', 'Contact Details')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                {t('common.fullName', 'Full Name')} <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t('checkout.contactPersonPlaceholder', 'Contact person name')}
                className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                {t('checkout.ethiopianMobilePhone', 'Ethiopian Mobile Phone')} <span className="text-red-400">*</span>
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="0911223344 or +251911223344"
                className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white"
              />
              {customerPhone && !phoneValid && (
                <p className="text-xs text-amber-400 mt-1">{t('checkout.validPhoneHint', 'Must be a valid 10-digit Ethiopian number (09... or 07...)')}</p>
              )}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">{t('checkout.receiptEmailChapa', 'Receipt Email (for Chapa)')}</label>
            <input
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white"
            />
          </div>
        </div>

        {/* 2. Fulfillment & Transport Options */}
        <div className="bg-slate-900/70 p-5 rounded-xl border border-slate-700 space-y-4">
          <h3 className="font-semibold text-white">2. {t('checkout.fulfillmentTransportTitle', 'Fulfillment & Transport Method')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setFulfillmentMethod('warehouse_pickup')}
              className={`p-3 min-h-[44px] rounded-lg border text-center font-medium transition ${
                fulfillmentMethod === 'warehouse_pickup'
                  ? 'border-red-500 bg-red-500/20 text-red-200'
                  : 'border-slate-600 text-slate-300 bg-white/5 hover:bg-white/10'
              }`}
            >
              {t('checkout.warehousePickup', 'Warehouse Pickup')}
            </button>
            <button
              type="button"
              onClick={() => {
                setFulfillmentMethod('distributor_delivery');
                setTransportChoice('company_vehicle');
              }}
              className={`p-3 min-h-[44px] rounded-lg border text-center font-medium transition ${
                fulfillmentMethod === 'distributor_delivery'
                  ? 'border-red-500 bg-red-500/20 text-red-200'
                  : 'border-slate-600 text-slate-300 bg-white/5 hover:bg-white/10'
              }`}
            >
              {t('checkout.distributorDelivery', 'Distributor Delivery')}
            </button>
          </div>

          {fulfillmentMethod === 'warehouse_pickup' && (
            <div className="space-y-3 pt-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t('checkout.choosePickupTransport', 'Choose Your Pickup Transport Option')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTransportChoice('own_transport')}
                  className={`p-4 rounded-xl border text-left transition space-y-1.5 ${
                    transportChoice === 'own_transport'
                      ? 'border-emerald-500 bg-emerald-500/15 text-white'
                      : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{t('checkout.optionAOwnTransport', 'Option A: My Own Transport')}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-500/25 text-emerald-300 border border-emerald-500/40">
                      {t('common.free', 'FREE')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {t('checkout.ownTransportDesc', 'Collect your order with your own vehicle. ETB 0.00 delivery fee, no Qebele charge, no company driver assigned.')}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setTransportChoice('company_vehicle')}
                  className={`p-4 rounded-xl border text-left transition space-y-1.5 ${
                    transportChoice === 'company_vehicle'
                      ? 'border-cyan-500 bg-cyan-500/15 text-white'
                      : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{t('store.companyCarOption', 'Option B: BeveraFlow Company Car')}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40">
                      {t('checkout.qebeleRateBadge', 'Qebele Rate')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t('store.companyCarDesc', 'Send this order using a BeveraFlow company vehicle to your Qebele. Delivery fee follows active Qebele rates.')}
                  </p>
                </button>
              </div>
            </div>
          )}

          {deliveryType === 'pickup' && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-1">
              <p className="font-bold text-emerald-300">
                {t('checkout.freePickupSummary', 'FREE Warehouse Pickup — My Own Transport (ETB 0.00)')}
              </p>
              <p>
                {t('checkout.freePickupDispatchDesc', 'Dispatch Warehouse: Qebele 02 Main Depot. No Qebele delivery rate is charged and no company driver will be assigned.')}
              </p>
            </div>
          )}

          {deliveryType === 'owner_delivery' && (
            <div className="space-y-4 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-700/80 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {t('checkout.whenProvideAddressPrompt', 'When would you like to provide delivery address details?')}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeferDeliveryDetails(false)}
                    className={`p-3 rounded-lg border text-left text-xs transition ${
                      !deferDeliveryDetails
                        ? 'border-cyan-500 bg-cyan-500/15 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-bold">{t('checkout.confirmAddressNow', 'Confirm Address Now')}</div>
                    <div className="text-slate-400 mt-0.5">{t('checkout.confirmAddressNowDesc', 'Select Qebele and enter address details immediately.')}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeferDeliveryDetails(true)}
                    className={`p-3 rounded-lg border text-left text-xs transition ${
                      deferDeliveryDetails
                        ? 'border-blue-500 bg-blue-500/15 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-bold">{t('checkout.submitOrderRequestFirst', 'Submit Order Request First')}</div>
                    <div className="text-slate-400 mt-0.5">{t('checkout.submitOrderRequestFirstDesc', 'Finalize delivery Qebele & address in My Orders before dispatch.')}</div>
                  </button>
                </div>
              </div>

              {deferDeliveryDetails ? (
                <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-200 space-y-1">
                  <p className="font-bold text-blue-300">{t('checkout.addressDeferredTitle', 'Delivery Address Deferred Until Confirmation')}</p>
                  <p>
                    {t('checkout.addressDeferredDesc', 'You can submit your initial order request right now without entering a street address. Before the order is dispatched, you will confirm your Qebele and delivery address on the My Orders page.')}
                  </p>
                </div>
              ) : !ratesLoaded && availableZones.length === 0 ? (
                <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 text-sm">
                  {t('checkout.loadingZonesRates', 'Loading Qebele delivery zones and rates...')}
                </div>
              ) : ratesError ? (
                <div className="p-3.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-200 text-sm flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{t('checkout.unableLoadZones', 'Unable to load delivery zones right now')}</p>
                    <p className="text-xs text-red-300 mt-0.5">{ratesError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => refreshCheckoutData({ showLoader: false })}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white keep-white text-xs font-semibold transition"
                  >
                    {t('common.retry', 'Retry')}
                  </button>
                </div>
              ) : availableZones.length === 0 ? (
                <div className="p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-sm">
                  {t('checkout.noZonesConfigured', 'No delivery zones/rates are configured yet by the store owner. Choose Warehouse Pickup or ask admin to configure rates in Delivery Rates.')}
                </div>
              ) : (
                <>
                  {savedAddresses.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-700 space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        {t('checkout.savedAddressesTitle', 'Previously Used Delivery Addresses (Click to Apply)')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {savedAddresses.map((addr) => {
                          const active = selectedSavedId === addr.address_id;
                          return (
                            <button
                              key={addr.address_id}
                              type="button"
                              onClick={() => {
                                setSelectedSavedId(addr.address_id);
                                if (addr.delivery_zone) setDeliveryZone(addr.delivery_zone);
                                setDeliverySubcity(addr.delivery_subcity || '');
                                setDeliveryKebele(addr.delivery_kebele || '');
                                setDeliveryHouseNo(addr.delivery_house_no || '');
                                setDeliveryLandmark(addr.delivery_landmark || addr.delivery_address || '');
                                setDeliveryLat(addr.delivery_lat ?? null);
                                setDeliveryLng(addr.delivery_lng ?? null);
                              }}
                              className={`text-left px-3 py-2 rounded-lg border text-xs transition ${
                                active
                                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <div className="font-bold">{addr.delivery_zone}</div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                                {addr.delivery_address}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-sm font-medium text-slate-300">
                        {t('deliveryRates.destinationQebele', 'Destination Qebele')} <span className="text-red-400">*</span>
                      </label>
                      <span className="text-xs text-slate-400">
                        {t('checkout.dispatchedFrom', 'Dispatched from')}: <strong className="text-slate-200">Qebele 02</strong>
                      </span>
                    </div>
                    <select
                      value={deliveryZone}
                      onChange={(e) => setDeliveryZone(e.target.value)}
                      required
                      className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white"
                    >
                      <option value="">{t('checkout.selectDestinationQebele', 'Select destination Qebele...')}</option>
                      {availableZones.map((z) => {
                        const r = zoneRateSummary.get(z);
                        return (
                          <option key={z} value={z}>
                            {z} — {r !== undefined ? (r === 0 ? t('deliveryRates.freeRate', 'ETB 0.00 (Free)') : `ETB ${r.toFixed(2)} / Crate or Dozen`) : t('checkout.deliveryUnavailable', 'Delivery unavailable')}
                          </option>
                        );
                      })}
                    </select>
                    {deliveryZone && zoneRateSummary.has(deliveryZone) && (
                      <p className="text-xs text-emerald-300 mt-1.5">
                        {t('checkout.rateSummaryLine', 'Rate for {{zone}}: ETB {{rate}} per Crate/Dozen → Delivery Fee: ETB {{fee}}', {
                          zone: deliveryZone,
                          rate: zoneRateSummary.get(deliveryZone).toFixed(2),
                          fee: deliveryCheck.feeDec.toFixed(2)
                        })}
                      </p>
                    )}
                  </div>

                  {deliveryCheck.missingCategories.length > 0 && deliveryZone && (
                    <div className="p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-sm">
                      {t('checkout.zoneMissingRateWarning', 'Delivery is not available for {{zone}} (missing active rate for: {{cats}}). Please select Warehouse Pickup instead.', {
                        zone: deliveryZone,
                        cats: deliveryCheck.missingCategories.join(', ')
                      })}
                    </div>
                  )}

                  <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-white">{t('checkout.locationPinOptional', 'Location Pin (Optional)')}</p>
                        <p className="text-xs text-slate-400">
                          {t('checkout.locationPinHint', 'Share browser GPS coordinates or enter your address manually below.')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleUseCurrentLocation}
                          disabled={geoLoading}
                          className="px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-white transition-colors disabled:opacity-50"
                        >
                          {geoLoading ? t('checkout.detecting', 'Detecting...') : t('checkout.useCurrentLocation', 'Use My Current Location')}
                        </button>
                        {deliveryLat !== null && deliveryLng !== null && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryLat(null);
                              setDeliveryLng(null);
                              setGeoStatus('');
                            }}
                            className="px-2.5 py-2 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-slate-600"
                          >
                            {t('checkout.clearPin', 'Clear Pin')}
                          </button>
                        )}
                      </div>
                    </div>

                    {geoStatus && (
                      <p className="text-xs text-slate-300">{geoStatus}</p>
                    )}

                    {deliveryLat !== null && deliveryLng !== null && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
                          <span>{t('checkout.coordinates', 'Coordinates')}: {deliveryLat}, {deliveryLng}</span>
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${deliveryLat}&mlon=${deliveryLng}#map=17/${deliveryLat}/${deliveryLng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="underline hover:text-emerald-200"
                          >
                            {t('checkout.openOpenStreetMap', 'Open in OpenStreetMap')} &rarr;
                          </a>
                        </div>
                        <iframe
                          title={t('checkout.pinPreviewTitle', 'Selected Delivery Pin Preview')}
                          src={`https://www.openstreetmap.org/export/embed.html?bbox=${deliveryLng - 0.005}%2C${deliveryLat - 0.004}%2C${deliveryLng + 0.005}%2C${deliveryLat + 0.004}&layer=mapnik&marker=${deliveryLat}%2C${deliveryLng}`}
                          className="w-full h-44 rounded-lg border border-slate-700 bg-slate-900"
                          loading="lazy"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-1">
                        {t('driver.subcityArea', 'Area / Sub-city')} <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        required={!deferDeliveryDetails}
                        value={deliverySubcity}
                        onChange={(e) => setDeliverySubcity(e.target.value)}
                        placeholder={t('checkout.subcityPlaceholder', 'e.g. Bole, Yeka, Kirkos')}
                        className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-1">
                        {t('checkout.kebeleWoreda', 'Kebele / Woreda')}
                      </label>
                      <input
                        type="text"
                        value={deliveryKebele}
                        onChange={(e) => setDeliveryKebele(e.target.value)}
                        placeholder={t('checkout.kebelePlaceholder', 'e.g. 03 or Woreda 08')}
                        className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-1">
                        {t('checkout.houseBuildingNo', 'House / Building No.')}
                      </label>
                      <input
                        type="text"
                        value={deliveryHouseNo}
                        onChange={(e) => setDeliveryHouseNo(e.target.value)}
                        placeholder={t('checkout.housePlaceholder', 'e.g. B-14, Floor 2')}
                        className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-300 mb-1">
                        {t('checkout.landmarkStreetDetails', 'Landmark / Street Details')} <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        required={!deferDeliveryDetails}
                        value={deliveryLandmark}
                        onChange={(e) => setDeliveryLandmark(e.target.value)}
                        placeholder={t('checkout.landmarkPlaceholder', 'e.g. Behind Edna Mall')}
                        className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white text-sm"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={saveAddressChecked}
                      onChange={(e) => setSaveAddressChecked(e.target.checked)}
                      className="w-4 h-4 rounded bg-slate-800 border-slate-600 text-emerald-500"
                    />
                    <span>{t('checkout.saveAddressForFuture', 'Save this confirmed delivery address for future orders')}</span>
                  </label>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">{t('checkout.orderNotesOptional', 'Order Notes (Optional)')}</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('checkout.orderNotesPlaceholder', 'Gate instructions or preferred delivery hours')}
              className="w-full px-3 py-2 min-h-[44px] border border-slate-600 rounded-lg bg-slate-800 text-white text-sm"
            />
          </div>
        </div>

        {/* 3. Payment Method (Chapa Hosted Checkout Only) */}
        <div className="bg-slate-900/70 p-5 rounded-xl border border-slate-700 space-y-3">
          <h3 className="font-semibold text-white">3. {t('checkout.onlinePaymentTitle', 'Online Payment (Chapa Test Mode)')}</h3>
          <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-emerald-300">{t('checkout.chapaHostedCheckout', 'Chapa Hosted Checkout (Sandbox)')}</p>
              <p className="text-xs text-slate-300 mt-0.5">
                {t('checkout.chapaHoldHint', 'Stock is held for 30 minutes while you complete secure payment. Inventory is deducted only after Chapa verification succeeds.')}
              </p>
            </div>
            <span className="text-xs font-bold uppercase px-2.5 py-1 rounded bg-emerald-600/30 text-emerald-200 border border-emerald-500/40">
              {t('checkout.testMode', 'Test Mode')}
            </span>
          </div>
        </div>

        {/* 4. Summary */}
        <div className="bg-slate-900/70 p-5 rounded-xl border border-slate-700">
          <h3 className="font-semibold text-white mb-3">4. {t('checkout.orderSummary', 'Order Summary')}</h3>
          <div className="divide-y divide-slate-800 text-sm">
            {cartItems.map((item) => {
              const unit = item.unit || (item.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen');
              return (
                <div key={item.product_id} className="py-2 flex justify-between text-slate-300">
                  <span>
                    {item.brand_name ? `${item.brand_name} ` : ''}
                    {item.product_name} {item.size ? `(${item.size})` : ''} × {item.quantity} {t(`units.${String(unit).toLowerCase()}`, unit)}
                  </span>
                  <span className="font-medium text-white">
                    {new Decimal(item.unit_price || 0).times(item.quantity).toFixed(2)} {t('common.etb', 'ETB')}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-700 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-400">
              <span>{t('checkout.transportOption', 'Transport Option')}:</span>
              <span className="font-medium text-slate-200">
                {transportOption === 'own_transport'
                  ? t('checkout.myOwnTransportFree', 'My Own Transport (FREE)')
                  : `${t('deliveries.companyCar', 'BeveraFlow Company Car')}${deliveryZone ? ` (${deliveryZone})` : ''}`}
              </span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>{t('receipts.subtotal', 'Product Subtotal')}:</span>
              <span>{subtotalDec.toFixed(2)} {t('common.etb', 'ETB')}</span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>{t('receipts.delivery', 'Delivery Fee')}:</span>
              <span>
                {deliveryType === 'pickup'
                  ? `0.00 ${t('common.etb', 'ETB')}`
                  : deferDeliveryDetails
                    ? t('orders.pendingConfirmation', 'Pending Qebele confirmation')
                    : `${effectiveDeliveryFeeDec.toFixed(2)} ${t('common.etb', 'ETB')}`}
              </span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400 text-xs">
              <span>{t('checkout.chapaFeeLabel', 'Chapa Processing Fee')}:</span>
              <span>{t('checkout.chapaFeeHint', 'Shown by Chapa at checkout (if applicable)')}</span>
            </div>
            <div className="flex justify-between text-lg font-bold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-700">
              <span>{t('common.total', 'Grand Total')}:</span>
              <span>{totalDec.toFixed(2)} {t('common.etb', 'ETB')}</span>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || hasUnpurchasable || deliveryRateBlocked}
          className="w-full bg-red-600 text-white keep-white font-bold py-3.5 min-h-[48px] rounded-xl shadow-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {submitting
            ? t('checkout.connectingChapa', 'Connecting to Chapa...')
            : t('checkout.payWithChapaAmt', 'Pay ETB {{amount}} with Chapa', { amount: totalDec.toFixed(2) })}
        </button>
      </form>
    </div>
  );
}
