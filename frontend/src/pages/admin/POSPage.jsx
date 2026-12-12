import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import Decimal from 'decimal.js-light';
import {
  getPosCatalog,
  checkout,
  getWalkIn,
  listRetailers,
  createRetailer,
  listDeliveryRates,
  getSale
} from '../../services/api.service';
import { formatETB } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export default function POSPage() {
  const { t } = useTranslation();
  const [catalog, setCatalog] = useState([]);
  const [cart, setCart] = useState([]);
  const [retailers, setRetailers] = useState([]);
  const [deliveryRates, setDeliveryRates] = useState([]);

  // Checkout form state
  const [retailerId, setRetailerId] = useState('');
  const [deliveryType, setDeliveryType] = useState('pickup');
  const [deliveryZone, setDeliveryZone] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');

  // Catalog filtering
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedBrand, setSelectedBrand] = useState('All');

  // Customer search & quick add
  const { user } = useAuth();
  const canAuthorizeCredit = user?.role === 'admin';

  const [customerSearch, setCustomerSearch] = useState('');
  const [authorizeCredit, setAuthorizeCredit] = useState(false);
  const [knownCustomerName, setKnownCustomerName] = useState('');
  const [knownCustomerPhone, setKnownCustomerPhone] = useState('');
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [newCustomerForm, setNewCustomerForm] = useState({ business_name: '', phone: '', address: '', zone: '' });

  // Receipt Modal
  const [lastSaleReceipt, setLastSaleReceipt] = useState(null);

  // Status & loading
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = async () => {
    try {
      const [cRes, rRes, dRes] = await Promise.all([
        getPosCatalog(),
        listRetailers('is_active=true'), // All active retailers (both cash and credit authorized)
        listDeliveryRates('activeOnly=true'),
      ]);
      if (cRes?.success) setCatalog(cRes.data || []);
      if (rRes?.success) setRetailers(rRes.data || []);
      if (dRes?.success) setDeliveryRates(dRes.data || []);
    } catch {
      setError(t('pos.loadError', 'Error loading POS catalog data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Category and Brand lists from catalog
  const categories = useMemo(() => {
    const cats = ['All', ...new Set(catalog.map(p => p.category_name).filter(Boolean))];
    return cats;
  }, [catalog]);

  const brands = useMemo(() => {
    let pool = catalog;
    if (selectedCategory !== 'All') {
      pool = pool.filter(p => p.category_name === selectedCategory);
    }
    return ['All', ...new Set(pool.map(p => p.brand_name).filter(Boolean))];
  }, [catalog, selectedCategory]);

  const availableZones = useMemo(() => {
    return [...new Set(deliveryRates.map(r => r.zone).filter(Boolean))].sort();
  }, [deliveryRates]);

  // Selected Retailer info
  const selectedRetailer = useMemo(() => {
    return retailers.find(r => String(r.retailer_id) === String(retailerId)) || null;
  }, [retailers, retailerId]);

  const isWalkIn = selectedRetailer?.phone === 'WALK-IN';
  const isCreditApproved = selectedRetailer?.is_approved && !isWalkIn;
  const availableCredit = isCreditApproved ? Number(selectedRetailer.available_credit || 0) : 0;

  // Add to cart with unit & stock checks
  const addToCart = (product) => {
    const avail = Number(product.available || 0);
    if (avail <= 0) {
      setError(t('pos.zeroStockError', '{{product}} has 0 stock available.', { product: product.product_name }));
      return;
    }
    setError('');
    setCart(prev => {
      const existing = prev.find(i => i.product_id === product.product_id);
      if (existing) {
        if (existing.quantity >= avail) {
          setError(t('pos.exceedStockError', 'Cannot exceed available stock ({{avail}} {{unit}}) for {{product}}.', { avail, unit: product.unit || t('dashboard.unitsWord', 'units'), product: product.product_name }));
          return prev;
        }
        return prev.map(i => i.product_id === product.product_id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, {
        product_id: product.product_id,
        product_name: product.product_name,
        category_name: product.category_name,
        brand_name: product.brand_name,
        size: product.size,
        container: product.container,
        unit: product.unit || 'Crate',
        unit_price: product.unit_price,
        available: avail,
        quantity: 1
      }];
    });
  };

  const updateQty = (productId, qty) => {
    setError('');
    if (qty <= 0) {
      setCart(prev => prev.filter(i => i.product_id !== productId));
    } else {
      const item = cart.find(i => i.product_id === productId);
      const maxAvail = item ? item.available : Infinity;
      if (qty > maxAvail) {
        setError(t('pos.onlyAvailError', 'Only {{max}} {{unit}} available for {{product}}.', { max: maxAvail, unit: item?.unit || t('dashboard.unitsWord', 'units'), product: item?.product_name || t('pos.thisItem', 'this item') }));
        return;
      }
      setCart(prev => prev.map(i => i.product_id === productId ? { ...i, quantity: qty } : i));
    }
  };

  // Subtotal calculation
  const subtotalDec = cart.reduce(
    (sum, i) => sum.plus(new Decimal(i.unit_price || 0).times(i.quantity)),
    new Decimal(0)
  );

  // Delivery fee calculation
  const deliveryFeeDec = (() => {
    if (deliveryType !== 'owner_delivery' || !deliveryZone || cart.length === 0) return new Decimal(0);
    const qtyByCategory = new Map();
    cart.forEach(item => {
      qtyByCategory.set(item.category_name, (qtyByCategory.get(item.category_name) || 0) + item.quantity);
    });
    let fee = new Decimal(0);
    for (const [catName, qty] of qtyByCategory.entries()) {
      const rate = deliveryRates.find(r => r.category_name === catName && r.zone === deliveryZone);
      if (rate) {
        fee = fee.plus(new Decimal(rate.fee_per_order || 0));
        const ratePerUnit = rate.fee_per_unit !== undefined && rate.fee_per_unit !== null ? rate.fee_per_unit : rate.fee_per_crate;
        fee = fee.plus(new Decimal(ratePerUnit || 0).times(qty));
      }
    }
    return fee.toDecimalPlaces(2);
  })();

  const totalDec = subtotalDec.plus(deliveryFeeDec).toDecimalPlaces(2);
  const subtotal = subtotalDec.toNumber();
  const deliveryFee = deliveryFeeDec.toNumber();
  const grandTotal = totalDec.toNumber();

  const paidNum = parseFloat(paymentAmount) || 0;
  const balance = Math.max(0, totalDec.minus(new Decimal(paidNum)).toNumber());

  // Quick Customer Selection / Walk-in
  const useWalkIn = async () => {
    try {
      const res = await getWalkIn();
      if (res.success) {
        setRetailerId(String(res.data.retailer_id));
        if (!retailers.find(r => r.retailer_id === res.data.retailer_id)) {
          setRetailers(prev => [...prev, res.data]);
        }
        if (grandTotal > 0) setPaymentAmount(totalDec.toFixed(2));
      }
    } catch {
      setError(t('pos.walkInSelectError', 'Could not select Walk-in customer'));
    }
  };

  // Quick Add Customer Handler
  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await createRetailer(newCustomerForm);
      if (res.success) {
        const created = res.data;
        setRetailers(prev => [created, ...prev]);
        setRetailerId(String(created.retailer_id));
        setShowAddCustomerModal(false);
        setNewCustomerForm({ business_name: '', phone: '', address: '', zone: '' });
        setSuccess(t('pos.customerAddedSelected', 'Customer "{{name}}" added and selected (Active for cash sale).', { name: created.business_name }));
      } else {
        setError(res.message || t('pos.createCustomerFailed', 'Failed to create customer'));
      }
    } catch {
      setError(t('pos.createCustomerFailed', 'Failed to create customer'));
    }
  };

  // Checkout Action
  const handleCheckout = async () => {
    setError('');
    setSuccess('');
    const creditOverrideActive = canAuthorizeCredit && authorizeCredit;
    if (!retailerId && !creditOverrideActive) {
      return setError(t('pos.selectCustomerOrWalkIn', 'Please select a customer or click Walk-in.'));
    }
    if (cart.length === 0) return setError(t('pos.cartEmptyError', 'Cart is empty.'));
    if (deliveryType === 'owner_delivery' && !deliveryZone.trim()) {
      return setError(t('pos.deliveryZoneRequired', 'Delivery zone is required for Owner Delivery.'));
    }
    if (grandTotal > 0 && paidNum > grandTotal + 0.001) {
      return setError(t('pos.amountPaidExceedsError', 'Amount paid ({{paid}}) cannot be greater than total sale ({{total}}).', { paid: formatETB(paidNum), total: formatETB(grandTotal) }));
    }

    // Business rule check: credit requested
    if (balance > 0) {
      if (creditOverrideActive) {
        if ((!retailerId || isWalkIn) && (!knownCustomerName.trim() || !knownCustomerPhone.trim())) {
          return setError(t('pos.creditCustomerIdentityRequired', 'Customer name and phone are required when authorizing credit.'));
        }
      } else {
        if (isWalkIn) {
          return setError(t('pos.fullUpfrontRequired', 'Full upfront payment is required unless credit is authorized.'));
        }
        if (!isCreditApproved) {
          return setError(t('pos.customerNotCreditApproved', 'Customer "{{name}}" is not approved for credit purchases. Full upfront payment is required.', { name: selectedRetailer?.business_name }));
        }
        if (balance > availableCredit) {
          return setError(t('pos.creditLimitExceeded', 'Credit limit exceeded. Balance ({{balance}}) exceeds available credit ({{available}}).', { balance: formatETB(balance), available: formatETB(availableCredit) }));
        }
      }
    }

    let effectiveRetailerId = retailerId ? parseInt(retailerId, 10) : null;
    if (!effectiveRetailerId && creditOverrideActive) {
      const walkInObj = retailers.find(r => r.phone === 'WALK-IN') || (await getWalkIn())?.data;
      if (!walkInObj?.retailer_id) {
        return setError(t('pos.walkInPlaceholderError', 'Could not resolve Walk-in placeholder for credit customer.'));
      }
      effectiveRetailerId = walkInObj.retailer_id;
    }

    setSubmitting(true);
    try {
      const payload = {
        retailer_id: effectiveRetailerId,
        items: cart.map(i => ({ product_id: i.product_id, quantity: i.quantity })),
        delivery_type: deliveryType,
        delivery_zone: deliveryType === 'owner_delivery' ? deliveryZone.trim() : undefined,
        payment_amount: paidNum,
        payment_method: paymentMethod,
        payment_reference: paymentReference.trim() || undefined,
        shown_total: grandTotal,
        notes: notes.trim() || undefined,
        authorize_credit: creditOverrideActive,
        customer_name: creditOverrideActive && (!retailerId || isWalkIn) ? knownCustomerName.trim() : undefined,
        customer_phone: creditOverrideActive && (!retailerId || isWalkIn) ? knownCustomerPhone.trim() : undefined,
      };

      const res = await checkout(payload);
      if (res.success) {
        setSuccess(t('pos.saleCompletedSuccess', 'Sale #{{id}} completed successfully!', { id: res.data.sale_id }));
        setCart([]);
        setPaymentAmount('');
        setPaymentReference('');
        setNotes('');
        setAuthorizeCredit(false);
        setKnownCustomerName('');
        setKnownCustomerPhone('');

        // Load full sale details for receipt modal
        const saleRes = await getSale(res.data.sale_id);
        if (saleRes.success) {
          setLastSaleReceipt(saleRes.data);
        }

        // Refresh catalog & retailer lists
        loadData();
      } else {
        setError(res.message || t('pos.checkoutFailed', 'Checkout failed'));
      }
    } catch {
      setError(t('pos.networkErrorCheckout', 'Network error completing checkout'));
    } finally {
      setSubmitting(false);
    }
  };

  // Catalog filtering logic
  const filteredCatalog = catalog.filter(p => {
    if (selectedCategory !== 'All' && p.category_name !== selectedCategory) return false;
    if (selectedBrand !== 'All' && p.brand_name !== selectedBrand) return false;
    if (search) {
      const q = search.toLowerCase();
      const match =
        (p.product_name || '').toLowerCase().includes(q) ||
        (p.brand_name || '').toLowerCase().includes(q) ||
        (p.size || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  // Filtered Retailers for customer search
  const filteredRetailers = retailers.filter(r => {
    if (!customerSearch) return true;
    const q = customerSearch.toLowerCase();
    return (
      (r.business_name || '').toLowerCase().includes(q) ||
      (r.phone || '').toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <AdminPageShell accent="#22c55e">
        <PageHeader title={t('pos.title', 'Point of Sale')} subtitle={t('pos.loadingSub', 'FEFO inventory checkout')} fallbackTo="/admin" />
        <div className="flex items-center justify-center py-20 text-slate-400 text-sm">
          {t('pos.loadingCatalogue', 'Loading catalogue and inventory...')}
        </div>
      </AdminPageShell>
    );
  }

  return (
    <AdminPageShell accent="#22c55e">
      <PageHeader
        title={t('pos.title', 'Point of Sale')}
        subtitle={t('pos.subtitle', 'Live catalog, category-specific units (Crates & Dozens), and credit verification')}
        fallbackTo="/admin"
      />

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4 mx-4">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 text-sm mb-4 mx-4 flex justify-between items-center">
          <span>{success}</span>
          {lastSaleReceipt && (
            <button
              onClick={() => setLastSaleReceipt(lastSaleReceipt)}
              className="text-xs font-bold underline hover:text-green-300 ml-4"
            >
              {t('pos.viewReceiptNum', 'View Receipt #{{id}}', { id: lastSaleReceipt.sale_id })}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6 p-4">
        {/* Left Column: Catalogue & Category Tabs */}
        <div className="flex-1 min-w-0">
          {/* Category Filter Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-3 border-b border-white/5 scrollbar-thin">
            {categories.map(cat => {
              const count = cat === 'All' ? catalog.length : catalog.filter(p => p.category_name === cat).length;
              const unitBadge = cat === 'Soft Drinks' ? 'Crate' : (cat === 'Water' || cat === 'Juice') ? 'Dozen' : '';
              return (
                <button
                  key={cat}
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedBrand('All');
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition flex items-center gap-2 ${
                    selectedCategory === cat
                      ? 'bg-green-500 text-white keep-white shadow-lg shadow-green-500/25'
                      : 'bg-slate-900/60 text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span>{cat === 'All' ? t('common.all', 'All') : cat}</span>
                  {unitBadge && (
                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.2 rounded bg-black/30 text-slate-200 keep-white">
                      {unitBadge}
                    </span>
                  )}
                  <span className="text-[11px] opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Search & Brand Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <input
              type="text"
              placeholder={t('pos.searchPlaceholder', 'Search products by name or size...')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-slate-900/60 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-green-500/50"
            />

            <select
              value={selectedBrand}
              onChange={e => setSelectedBrand(e.target.value)}
              className="w-full bg-slate-900/60 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-slate-200 focus:outline-none focus:border-green-500/50"
            >
              {brands.map(b => (
                <option key={b} value={b} className="bg-slate-900 text-white">
                  {t('pos.brandFilterLabel', 'Brand: {{brand}}', { brand: b === 'All' ? t('common.all', 'All') : b })}
                </option>
              ))}
            </select>
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredCatalog.map(p => {
              const outOfStock = Number(p.available || 0) <= 0;
              const cartItem = cart.find(i => i.product_id === p.product_id);
              const inCartQty = cartItem ? cartItem.quantity : 0;
              const unit = p.unit || (p.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen');

              return (
                <button
                  key={p.product_id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(p)}
                  className={`bg-slate-900/70 border rounded-2xl p-3.5 transition text-left flex flex-col justify-between relative group ${
                    outOfStock
                      ? 'border-white/5 opacity-50 cursor-not-allowed'
                      : inCartQty > 0
                      ? 'border-green-500/50 bg-green-500/5 hover:border-green-400'
                      : 'border-white/5 hover:border-green-500/30 hover:bg-white/5'
                  }`}
                >
                  {inCartQty > 0 && (
                    <span className="absolute top-2.5 right-2.5 bg-green-500 text-black font-extrabold text-xs px-2 py-0.5 rounded-full shadow">
                      {t('pos.inCartBadge', '{{qty}} in cart', { qty: inCartQty })}
                    </span>
                  )}

                  <div>
                    <span className="text-[10px] font-semibold tracking-wider uppercase text-slate-400 font-mono">
                      {p.brand_name} · {p.category_name}
                    </span>
                    <p className="font-bold text-sm text-white mt-1 leading-snug">
                      {p.product_name}
                    </p>
                    {p.size && (
                      <p className="text-xs text-slate-400 mt-0.5">{p.size} {p.container || ''}</p>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-white/5 flex items-end justify-between">
                    <div>
                      <p className="text-green-400 font-bold text-base tabular-nums">
                        {formatETB(p.unit_price)}
                      </p>
                      <p className="text-[10px] text-slate-400">{t('pos.perUnit', 'per {{unit}}', { unit })}</p>
                    </div>

                    <div className="text-right">
                      <span className={`text-xs font-semibold tabular-nums ${outOfStock ? 'text-red-400' : 'text-slate-300'}`}>
                        {p.available} {unit}s
                      </span>
                      <p className="text-[10px] text-slate-500">{t('pos.availableWord', 'available')}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Cart, Customer & Checkout */}
        <div className="w-full lg:w-96 bg-slate-900/80 border border-white/5 rounded-2xl backdrop-blur-md p-5 shadow-2xl shadow-black/30 flex flex-col h-fit">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-lg text-white">{t('store.cartTitle', 'Cart')} ({cart.reduce((s, i) => s + i.quantity, 0)})</h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs text-slate-400 hover:text-red-400 transition"
              >
                {t('pos.clearCart', 'Clear Cart')}
              </button>
            )}
          </div>

          {/* Cart Item List */}
          <div className="overflow-y-auto max-h-72 divide-y divide-white/5 pr-1">
            {cart.length === 0 ? (
              <div className="text-center py-10 text-slate-500 text-sm">
                <p>{t('pos.cartEmpty', 'Cart is empty')}</p>
                <p className="text-xs text-slate-600 mt-1">{t('pos.clickProductsHint', 'Click products on the left to add')}</p>
              </div>
            ) : (
              cart.map(item => (
                <div key={item.product_id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{item.product_name}</p>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {formatETB(item.unit_price)} / {item.unit}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product_id, item.quantity - 1)}
                      className="w-7 h-7 flex items-center justify-center bg-white/10 hover:bg-white/20 text-white rounded-lg transition text-xs font-bold"
                    >
                      -
                    </button>
                    <span className="w-7 text-center text-sm font-bold text-white tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product_id, item.quantity + 1)}
                      className="w-7 h-7 flex items-center justify-center bg-white/10 hover:bg-white/20 text-white rounded-lg transition text-xs font-bold"
                    >
                      +
                    </button>
                  </div>

                  <p className="text-sm font-bold text-white tabular-nums ml-1 w-20 text-right shrink-0">
                    {formatETB(Number(item.unit_price) * item.quantity)}
                  </p>
                </div>
              ))
            )}
          </div>

          {/* Pricing Totals */}
          <div className="border-t border-white/10 pt-3 mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-400">
              <span>{t('orders.subtotal', 'Subtotal')}</span>
              <span className="tabular-nums text-white">{formatETB(subtotal)}</span>
            </div>
            {deliveryType === 'owner_delivery' && (
              <div className="flex justify-between text-slate-400">
                <span>{t('orders.deliveryFee', 'Delivery Fee')}</span>
                <span className="tabular-nums text-white">{formatETB(deliveryFee)}</span>
              </div>
            )}
            <div className="flex justify-between font-extrabold text-lg text-white pt-1.5 border-t border-white/10">
              <span>{t('pos.grandTotal', 'Grand Total')}</span>
              <span className="tabular-nums text-green-400">{formatETB(grandTotal)}</span>
            </div>
          </div>

          {/* Customer Selection */}
          <div className="mt-4 pt-4 border-t border-white/10 space-y-3 text-sm">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-300">{t('pos.customerRetailerRequired', 'Customer / Retailer *')}</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={useWalkIn}
                    className="text-xs text-green-400 hover:text-green-300 font-semibold"
                  >
                    {t('pos.walkIn', 'Walk-in')}
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => setShowAddCustomerModal(true)}
                    className="text-xs text-purple-400 hover:text-purple-300 font-semibold"
                  >
                    {t('pos.addNewBtn', '+ Add New')}
                  </button>
                </div>
              </div>

              <input
                type="text"
                placeholder={t('pos.searchCustomerPlaceholder', 'Search customer by name or phone...')}
                value={customerSearch}
                onChange={e => setCustomerSearch(e.target.value)}
                className="w-full mb-2 bg-slate-800/80 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-green-500/50"
              />

              <select
                value={retailerId}
                onChange={e => {
                  setRetailerId(e.target.value);
                  setAuthorizeCredit(false);
                  if (grandTotal > 0 && !paymentAmount) {
                    setPaymentAmount(totalDec.toFixed(2));
                  }
                }}
                className="w-full bg-slate-800/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-green-500/50"
              >
                <option value="" className="bg-slate-900 text-slate-400">{t('pos.selectCustomer', 'Select Customer...')}</option>
                {retailers
                  .filter(r => {
                    const q = customerSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (r.business_name || '').toLowerCase().includes(q) || (r.phone || '').toLowerCase().includes(q);
                  })
                  .map(r => (
                    <option key={r.retailer_id} value={r.retailer_id} className="bg-slate-900 text-white">
                      {r.business_name} ({r.phone}) {r.is_approved ? `★ ${t('pos.creditTag', 'Credit')}` : `• ${t('pos.cashOnlyTag', 'Cash Only')}`}
                    </option>
                  ))}
              </select>

              {/* Customer Standing & Credit Status Banner */}
              {selectedRetailer && (
                <div className="mt-2 p-2.5 rounded-xl bg-slate-800/60 border border-white/5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-medium">{t('pos.customerStatusColon', 'Customer Status:')}</span>
                    <span className={`font-semibold ${selectedRetailer.is_approved ? 'text-purple-400' : 'text-amber-400'}`}>
                      {isWalkIn
                        ? t('pos.walkInCashOnly', 'Walk-in (Cash Only)')
                        : selectedRetailer.is_approved
                          ? t('pos.creditAuthorized', 'Credit Authorized')
                          : t('pos.cashPurchasesOnly', 'Cash Purchases Only')}
                    </span>
                  </div>
                  {isCreditApproved && (
                    <div className="flex items-center justify-between text-slate-300">
                      <span>{t('pos.availableCreditColon', 'Available Credit:')}</span>
                      <span className="font-bold text-emerald-400 tabular-nums">
                        {formatETB(availableCredit)}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Delivery Type & Zone */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">{t('pos.fulfillmentLabel', 'Fulfillment')}</label>
                <select
                  value={deliveryType}
                  onChange={e => setDeliveryType(e.target.value)}
                  className="w-full bg-slate-800/80 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="pickup">{t('pos.pickupOption', 'Pickup')}</option>
                  <option value="owner_delivery">{t('pos.ownerDeliveryOption', 'Owner Delivery')}</option>
                </select>
              </div>

              {deliveryType === 'owner_delivery' && (
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">{t('pos.zoneRequired', 'Zone *')}</label>
                  {availableZones.length > 0 ? (
                    <select
                      value={deliveryZone}
                      onChange={e => setDeliveryZone(e.target.value)}
                      className="w-full bg-slate-800/80 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white"
                    >
                      <option value="">{t('pos.selectZone', 'Select Zone...')}</option>
                      {availableZones.map(z => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="e.g. Bole"
                      value={deliveryZone}
                      onChange={e => setDeliveryZone(e.target.value)}
                      className="w-full bg-slate-800/80 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white placeholder-slate-500"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Payment Presets */}
            {grandTotal > 0 && (
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">{t('pos.quickPaymentPresets', 'Quick Payment Presets')}</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(totalDec.toFixed(2))}
                    className="py-1.5 rounded-lg bg-green-500/20 hover:bg-green-500/30 text-green-300 text-xs font-bold border border-green-500/30 transition"
                  >
                    {t('pos.fullCash', 'Full Cash')}
                  </button>
                  <button
                    type="button"
                    disabled={!isCreditApproved && !(canAuthorizeCredit && authorizeCredit)}
                    onClick={() => setPaymentAmount(totalDec.dividedBy(2).toDecimalPlaces(2).toFixed(2))}
                    className="py-1.5 rounded-lg bg-yellow-500/20 hover:bg-yellow-500/30 disabled:opacity-30 text-yellow-300 text-xs font-bold border border-yellow-500/30 transition"
                  >
                    {t('pos.halfCash', '50% Cash')}
                  </button>
                  <button
                    type="button"
                    disabled={!isCreditApproved && !(canAuthorizeCredit && authorizeCredit)}
                    onClick={() => setPaymentAmount('0')}
                    className="py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 disabled:opacity-30 text-purple-300 text-xs font-bold border border-purple-500/30 transition"
                  >
                    {t('pos.fullCredit', 'Full Credit')}
                  </button>
                </div>
              </div>
            )}

            {/* Payment Input & Method */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">{t('pos.amountPaidEtb', 'Amount Paid (ETB)')}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={grandTotal}
                  value={paymentAmount}
                  onChange={e => setPaymentAmount(e.target.value)}
                  className={`w-full bg-slate-800/80 border rounded-xl px-3 py-2 text-sm text-white tabular-nums ${
                    grandTotal > 0 && paidNum > grandTotal + 0.001
                      ? 'border-red-500 ring-1 ring-red-500/40'
                      : 'border-white/10'
                  }`}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">{t('pos.methodLabel', 'Method')}</label>
                <select
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value)}
                  className="w-full bg-slate-800/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white"
                >
                  <option value="cash">{t('pos.methodCash', 'Cash')}</option>
                  <option value="bank">{t('pos.methodBank', 'Bank Transfer')}</option>
                  <option value="mobile">{t('pos.methodMobile', 'Mobile Money')}</option>
                </select>
              </div>
            </div>

            {grandTotal > 0 && paidNum > grandTotal + 0.001 && (
              <p className="text-xs text-red-400 font-semibold">
                ⚠ {t('pos.amountExceedsHint', 'Amount paid ({{paid}}) is greater than total sale ({{total}}). Please enter an amount less than or equal to {{total}}.', {
                  paid: formatETB(paidNum),
                  total: formatETB(grandTotal),
                })}
              </p>
            )}

            {/* Owner/Admin one-time credit authorization checkbox */}
            {canAuthorizeCredit && !isCreditApproved && (
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none p-2.5 rounded-xl bg-slate-800/70 border border-white/10 hover:border-purple-500/40 transition">
                  <input
                    type="checkbox"
                    checked={authorizeCredit}
                    onChange={e => setAuthorizeCredit(e.target.checked)}
                    className="w-4 h-4 rounded accent-purple-500"
                  />
                  <span className="text-xs font-medium text-slate-200">
                    {t('pos.authorizeCreditCheckbox', 'Known customer — I authorize credit for this customer.')}
                  </span>
                </label>

                {authorizeCredit && (!retailerId || isWalkIn) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-800/50 border border-purple-500/25">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-300 block mb-1">{t('pos.customerNameRequired', 'Customer Name *')}</label>
                      <input
                        type="text"
                        placeholder={t('pos.fullBusinessNamePlaceholder', 'Full / Business Name')}
                        value={knownCustomerName}
                        onChange={e => setKnownCustomerName(e.target.value)}
                        className="w-full bg-slate-900/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-300 block mb-1">{t('pos.customerPhoneRequired', 'Customer Phone *')}</label>
                      <input
                        type="tel"
                        placeholder="09..."
                        value={knownCustomerPhone}
                        onChange={e => setKnownCustomerPhone(e.target.value)}
                        className="w-full bg-slate-900/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Balance / Remaining Credit Display */}
            {grandTotal > 0 && (
              <div className="flex justify-between items-center py-1 text-xs">
                <span className="text-slate-400">{t('pos.creditBalanceRequired', 'Credit Balance Required:')}</span>
                <span className={`font-bold tabular-nums text-sm ${balance > 0 ? 'text-amber-400' : 'text-green-400'}`}>
                  {formatETB(balance)}
                </span>
              </div>
            )}

            {balance > 0 && !(isCreditApproved || (canAuthorizeCredit && authorizeCredit)) && (
              <p className="text-xs text-red-400">{t('pos.fullUpfrontRequired', 'Full upfront payment is required unless credit is authorized.')}</p>
            )}
          </div>

          {/* Complete Sale Button */}
          <button
            type="button"
            disabled={submitting || cart.length === 0}
            onClick={handleCheckout}
            className="w-full bg-green-500 hover:bg-green-600 disabled:opacity-40 text-white keep-white py-3 px-4 rounded-xl mt-4 font-bold text-sm transition shadow-lg shadow-green-500/25 cursor-pointer"
          >
            {submitting ? t('pos.processingFefo', 'Processing FEFO Allocation...') : t('pos.completeSale', 'Complete Sale & Deduct Stock')}
          </button>
        </div>
      </div>

      {/* Modal: Quick Add Retailer */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2">{t('pos.quickRegisterTitle', 'Quick Register Customer')}</h3>
            <p className="text-xs text-slate-400 mb-4">
              {t('pos.quickRegisterSub', 'Registered customers can immediately purchase with cash.')}
            </p>
            <form onSubmit={handleCreateCustomer} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{t('retailers.businessNameRequired', 'Business Name *')}</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Merkato Mart"
                  value={newCustomerForm.business_name}
                  onChange={e => setNewCustomerForm({ ...newCustomerForm, business_name: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{t('retailers.phoneRequired', 'Phone Number *')}</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 0911002233"
                  value={newCustomerForm.phone}
                  onChange={e => setNewCustomerForm({ ...newCustomerForm, phone: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{t('retailers.addressLandmark', 'Address / Landmark')}</label>
                <input
                  type="text"
                  placeholder="e.g. Piassa"
                  value={newCustomerForm.address}
                  onChange={e => setNewCustomerForm({ ...newCustomerForm, address: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{t('retailers.deliveryZoneLabel', 'Delivery Zone')}</label>
                <input
                  type="text"
                  placeholder="e.g. Kazanchis"
                  value={newCustomerForm.zone}
                  onChange={e => setNewCustomerForm({ ...newCustomerForm, zone: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddCustomerModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-purple-500 hover:bg-purple-600 text-white keep-white transition"
                >
                  {t('pos.saveAndSelect', 'Save & Select')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Receipt View */}
      {lastSaleReceipt && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="printable-receipt bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-white">{t('receipts.saleTitle', 'Receipt: Sale #{{id}}', { id: lastSaleReceipt.sale_id })}</h3>
              <button
                onClick={() => setLastSaleReceipt(null)}
                className="no-print text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-4">
              {t('receipts.customerLabel', 'Customer')}: <span className="text-white font-medium">{lastSaleReceipt.retailer_name}</span> · {t('receipts.soldByLabel', 'Sold by')}: <span className="text-white font-medium">{lastSaleReceipt.sold_by_name}</span>
            </p>

            <div className="divide-y divide-white/5 max-h-60 overflow-y-auto mb-4 pr-1">
              {lastSaleReceipt.items?.map(i => (
                <div key={i.item_id} className="py-2 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-semibold text-white">{i.product_name} {i.size || ''}</p>
                    <p className="text-slate-400">{i.quantity} {i.sale_unit || t('dashboard.unitsWord', 'units')} @ {formatETB(i.unit_price)}</p>
                  </div>
                  <p className="font-bold text-white tabular-nums">{formatETB(i.line_total)}</p>
                </div>
              ))}
            </div>

            <div className="border-t border-white/10 pt-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>{t('orders.subtotal', 'Subtotal')}:</span>
                <span className="tabular-nums text-white">{formatETB(lastSaleReceipt.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>{t('receipts.deliveryLabel', 'Delivery')}:</span>
                <span className="tabular-nums text-white">{formatETB(lastSaleReceipt.delivery_fee)}</span>
              </div>
              <div className="flex justify-between font-extrabold text-sm text-white pt-1 border-t border-white/5">
                <span>{t('orders.total', 'Total')}:</span>
                <span className="tabular-nums text-green-400">{formatETB(lastSaleReceipt.total)}</span>
              </div>
              <div className="flex justify-between text-emerald-400 font-semibold">
                <span>{t('receipts.paidLabel', 'Paid')}:</span>
                <span className="tabular-nums">{formatETB(lastSaleReceipt.amount_paid)}</span>
              </div>
              <div className="flex justify-between text-amber-400 font-semibold">
                <span>{t('receipts.balanceLabel', 'Balance')}:</span>
                <span className="tabular-nums">{formatETB(lastSaleReceipt.balance)}</span>
              </div>
            </div>

            <div className="no-print flex justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-500 text-white keep-white transition"
              >
                🖨️ {t('receipts.printReceipt', 'Print Receipt')}
              </button>
              <button
                type="button"
                onClick={() => setLastSaleReceipt(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
              >
                {t('receipts.closeReceipt', 'Close Receipt')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminPageShell>
  );
}
