import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { HIERARCHY, SIZES } from '../constants/productHierarchy';
import { getToken, API_URL } from '../utils/tokenUtils';
import { useAuth } from '../context/AuthContext';
import { listProducts, handleAuthHttpStatus } from '../services/api.service';

/** Format number with thousands separator + 2 decimals */
function fmt(n) {
  if (!n && n !== 0) return '0.00';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * PurchaseSaleForm
 * @param {{ mode: "buy"|"sell", onSuccess?: () => void }} props
 */
export default function PurchaseSaleForm({ mode, onSuccess }) {
  const { t } = useTranslation();
  const isBuy = mode === 'buy';

  // ── Product selection ──────────────────────────────────────────────
  const [category, setCategory] = useState('');
  const [brand,    setBrand]    = useState('');
  const [flavor,   setFlavor]   = useState('');
  const [size,     setSize]     = useState('');
  const [quantity, setQuantity] = useState('');
  const [price,    setPrice]    = useState('');

  // ── Delivery (sell mode only) ──────────────────────────────────────
  const [shopPaysDelivery, setShopPaysDelivery] = useState(false);
  const [deliveryCost,     setDeliveryCost]     = useState('');

  // ── Buy-mode extras ────────────────────────────────────────────────
  const [supplierName, setSupplierName] = useState('');
  const [invoiceNo,    setInvoiceNo]    = useState('');

  // ── Sell-mode extras ───────────────────────────────────────────────
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canAuthorizeCredit = isAdmin;

  const [catalogProducts, setCatalogProducts] = useState([]);
  const [customerName,    setCustomerName]    = useState('');
  const [customerPhone,   setCustomerPhone]   = useState('');
  const [retailerId,      setRetailerId]      = useState('');
  const [retailers,       setRetailers]       = useState([]);
  const [retailerSearch,  setRetailerSearch]  = useState('');
  const [authorizeCredit, setAuthorizeCredit] = useState(false);

  // ── Payment ────────────────────────────────────────────────────────
  const [amountPaid,       setAmountPaid]       = useState('');
  const [paymentMethod,    setPaymentMethod]    = useState('cash');
  const [paymentReference, setPaymentReference] = useState('');

  // ── UI ─────────────────────────────────────────────────────────────
  const [status,  setStatus]  = useState(null); // null | { ok, msg }
  const [loading, setLoading] = useState(false);

  // Load retailers & catalog products for sell mode
  useEffect(() => {
    if (!isBuy) {
      fetch(`${API_URL}/retailers`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      })
        .then(async (r) => {
          const j = await r.json().catch(() => ({}));
          handleAuthHttpStatus(r.status, j, true);
          return j;
        })
        .then(j => { if (j.success) setRetailers(j.data); })
        .catch(() => {});

      listProducts()
        .then((res) => {
          if (res?.success && Array.isArray(res.data)) {
            setCatalogProducts(res.data.filter((p) => p.is_active !== false && p.active !== false));
          }
        })
        .catch(() => {});
    }
  }, [isBuy]);

  // ── Derived values ─────────────────────────────────────────────────
  const categories = Object.keys(HIERARCHY);
  const catInfo    = category ? HIERARCHY[category] : null;
  const hasBrand   = catInfo?.hasBrand ?? false;
  const needsSize  = category === 'Water' || category === 'Juice';
  const brands     = hasBrand ? Object.keys(catInfo.brands) : [];
  const rawFlavors = hasBrand && brand ? (catInfo.brands[brand] ?? []) : (catInfo?.products ?? []);
  const hasFlavorSelector = rawFlavors.length > 0;
  const flavors    = rawFlavors;

  // Is product resolved enough to choose quantity & price?
  const resolvedProduct = hasFlavorSelector ? flavor : brand;
  const isProductResolved = Boolean(resolvedProduct && (!needsSize || size));
  const matchedCatalogProduct = (!isBuy && isProductResolved && catalogProducts.length > 0)
    ? catalogProducts.find((p) => {
        const catOk = (p.category_name || '').toLowerCase() === (category || '').toLowerCase();
        if (!catOk) return false;
        const brandOk = !hasBrand || (p.brand_name || '').toLowerCase() === (brand || '').toLowerCase();
        if (!brandOk) return false;
        if (needsSize) {
          return (p.size || '').toLowerCase() === (size || '').toLowerCase();
        }
        return (p.name || '').toLowerCase() === (resolvedProduct || '').toLowerCase();
      }) || null
    : null;
  const unitSingular = matchedCatalogProduct?.unit || (needsSize ? 'Dozen' : 'Crate');
  const unitPlural = unitSingular.toLowerCase() === 'dozen' ? 'dozens' : `${unitSingular.toLowerCase()}s`;

  // Resolve official DB catalogue price when product & optional size are selected
  useEffect(() => {
    if (isBuy || !matchedCatalogProduct) return;
    if (matchedCatalogProduct.unit_price !== undefined && matchedCatalogProduct.unit_price !== null) {
      setPrice(Number(matchedCatalogProduct.unit_price).toFixed(2));
    }
  }, [isBuy, matchedCatalogProduct]);

  const qty     = parseFloat(quantity) || 0;
  const prc     = parseFloat(price)    || 0;
  const delCost = !isBuy && shopPaysDelivery ? (parseFloat(deliveryCost) || 0) : 0;

  const productTotal = qty * prc;
  const grandTotal   = productTotal + delCost;
  const paidNum      = parseFloat(amountPaid) || 0;
  const exceedsTotal = grandTotal > 0 && paidNum > grandTotal + 0.001;

  // ── Reset cascade ──────────────────────────────────────────────────
  const onCategory = val => {
    setCategory(val);
    setBrand(''); setFlavor(''); setSize(''); setQuantity(''); setPrice('');
    setStatus(null);
  };
  const onBrand = val => {
    setBrand(val);
    const brandFlavors = HIERARCHY[category]?.brands?.[val] ?? [];
    setFlavor(brandFlavors.length === 0 ? val : '');
    setSize(''); setQuantity(''); setPrice('');
    setStatus(null);
  };
  const onFlavor = val => {
    setFlavor(val);
    setSize(''); setQuantity(''); setPrice('');
    setStatus(null);
  };
  const onSize = val => {
    setSize(val);
    setQuantity(''); setPrice('');
    setStatus(null);
  };

  // ── Validation ─────────────────────────────────────────────────────
  const canSubmit = useCallback(() => {
    if (!category) return false;
    if (hasBrand && !brand) return false;
    if (!resolvedProduct) return false;
    if (needsSize && !size) return false;
    if (!needsSize && size) return false;
    if (qty <= 0) return false;
    if (prc <= 0) return false;
    if (exceedsTotal) return false;
    if (isBuy && !supplierName.trim()) return false;
    if (!isBuy && (!customerName.trim() || !customerPhone.trim())) return false;
    return true;
  }, [category, hasBrand, needsSize, brand, resolvedProduct, size, qty, prc, exceedsTotal, isBuy, supplierName, customerName, customerPhone]);

  // ── Reset entire form ──────────────────────────────────────────────
  const resetAll = () => {
    setCategory(''); setBrand(''); setFlavor(''); setSize('');
    setQuantity(''); setPrice('');
    setShopPaysDelivery(false); setDeliveryCost('');
    setSupplierName(''); setInvoiceNo('');
    setCustomerName(''); setCustomerPhone(''); setRetailerId(''); setRetailerSearch('');
    setAmountPaid(''); setPaymentMethod('cash'); setPaymentReference('');
    setAuthorizeCredit(false);
    setStatus(null);
  };

  // ── Submit ─────────────────────────────────────────────────────────
  const handleSubmit = async e => {
    e.preventDefault();
    if (!canSubmit()) return;
    setLoading(true);
    setStatus(null);

    const endpoint = isBuy ? '/purchases/quick' : '/sales/quick';

    const body = isBuy
      ? {
          category,
          brand:               hasBrand ? brand : null,
          product:             flavor,
          size:                needsSize ? size : null,
          quantity_crate:      parseInt(quantity, 10),
          price:               parseFloat(price),
          supplier_name:       supplierName.trim(),
          supplier_invoice_no: invoiceNo.trim() || undefined,
          amount_paid:         parseFloat(amountPaid) || 0,
          payment_method:      paymentMethod,
          payment_reference:   paymentReference.trim() || undefined,
        }
      : {
          category,
          brand:              hasBrand ? brand : null,
          product:            matchedCatalogProduct?.name || resolvedProduct,
          size:               needsSize ? size : null,
          quantity_crate:     parseInt(quantity, 10),
          ...(isAdmin ? { price: parseFloat(price) } : {}),
          customer_name:      customerName.trim(),
          customer_phone:     customerPhone.trim(),
          retailer_id:        retailerId ? parseInt(retailerId, 10) : undefined,
          shop_paid_delivery: shopPaysDelivery,
          delivery_cost:      shopPaysDelivery ? (parseFloat(deliveryCost) || 0) : 0,
          amount_paid:        parseFloat(amountPaid) || 0,
          payment_method:     paymentMethod,
          payment_reference:  paymentReference.trim() || undefined,
          authorize_credit:   canAuthorizeCredit && authorizeCredit,
        };

    try {
      const res  = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization:  `Bearer ${getToken()}`,
        },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      handleAuthHttpStatus(res.status, json, true);
      if (json.success) {
        const d = json.data;
        const display = isBuy
          ? t('sales.quickForm.purchaseSavedMsg', 'Purchase saved! Total: ETB {{total}}', { total: fmt(d.total) })
          : t('sales.quickForm.saleSavedMsg', 'Sale saved! Product: ETB {{product}}', { product: fmt(d.product_total ?? d.total) }) +
            (d.delivery_cost > 0 ? `  |  ${t('receipts.deliveryLabel', 'Delivery')}: ETB ${fmt(d.delivery_cost)}` : '') +
            `  |  ${t('pos.grandTotal', 'Grand Total')}: ETB ${fmt(d.grand_total ?? d.total)}`;
        setStatus({ ok: true, msg: display });
        resetAll();
        if (onSuccess) onSuccess();
      } else {
        setStatus({ ok: false, msg: json.message || t('sales.quickForm.saveFailed', 'Save failed') });
      }
    } catch {
      setStatus({ ok: false, msg: t('sales.quickForm.networkError', 'Network error. Please try again.') });
    } finally {
      setLoading(false);
    }
  };

  // ── Styles ─────────────────────────────────────────────────────────
  const sel     = 'w-full border border-white/10 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-500 bg-slate-900/60 text-white';
  const inp     = 'w-full border border-white/10 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-500 bg-slate-900/60 text-white';
  const stepLbl = 'block text-sm font-semibold text-slate-300 mb-1';

  const crumbs = [category, hasBrand && brand, hasFlavorSelector ? flavor : matchedCatalogProduct?.name, needsSize && size].filter(Boolean).join(' › ');
  const hasProduct = qty > 0 && prc > 0;

  // Step numbering calculation
  let stepIndex = 1;
  const catStep = stepIndex++;
  const brandStep = hasBrand ? stepIndex++ : null;
  const flavorStep = stepIndex++;
  const sizeStep = needsSize ? stepIndex++ : null;
  const qtyStep = stepIndex++;
  const priceStep = stepIndex++;

  // Buy mode is DISABLED - quick purchases removed from architecture
  if (isBuy) {
    return (
      <div className="bg-red-900/20 border border-red-500/30 rounded-xl p-6">
        <h3 className="text-red-300 font-semibold mb-3">🚫 {t('sales.quickForm.purchaseDisabledTitle', 'Purchase Form Disabled')}</h3>
        <p className="text-red-200 text-sm mb-3">
          {t('sales.quickForm.purchaseDisabledBody', 'Quick purchase form has been removed. All purchases must use the proper interface with registered suppliers, products, and expiry dates.')}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-slate-900/70 rounded-xl shadow-2xl border border-white/10 p-6 mb-6 backdrop-blur-sm"
    >
      <h2 className="text-lg font-bold text-white mb-1">
        {isBuy ? `🛒 ${t('sales.quickForm.recordPurchaseTitle', 'Record Purchase from Supplier')}` : `💰 ${t('sales.quickForm.recordSaleTitle', 'Record Sale to Customer')}`}
      </h2>

      {crumbs && (
        <p className="text-xs text-red-400 mb-4 font-medium tracking-wide">{crumbs}</p>
      )}

      {/* Status banner */}
      {status && (
        <div className={`mb-4 p-3 rounded-md text-sm font-medium ${
          status.ok
            ? 'bg-emerald-950/60 text-emerald-200 border border-emerald-500/30'
            : 'bg-red-950/60 text-red-200 border border-red-500/30'
        }`}>
          {status.msg}
        </div>
      )}

      {/* ── Product selection grid ──────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Category */}
        <div>
          <label className={stepLbl}>{catStep}. {t('products.category', 'Category')}</label>
          <select value={category} onChange={e => onCategory(e.target.value)} className={sel} required>
            <option value="">{t('sales.quickForm.selectCategory', 'Select category…')}</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Brand (only if category has brands) */}
        {hasBrand && (
          <div>
            <label className={stepLbl}>{brandStep}. {t('products.brand', 'Brand')}</label>
            <select value={brand} onChange={e => onBrand(e.target.value)} className={sel} required>
              <option value="">{t('sales.quickForm.selectBrand', 'Select brand…')}</option>
              {brands.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
        )}

        {/* Product / Flavor (Soft Drinks only — Water & Juice select by Brand + Size) */}
        {category && (!hasBrand || brand) && hasFlavorSelector && (
          <div>
            <label className={stepLbl}>{flavorStep}. {t('sales.quickForm.productFlavor', 'Product / Flavor')}</label>
            <select value={flavor} onChange={e => onFlavor(e.target.value)} className={sel} required>
              <option value="">{t('sales.quickForm.selectProduct', 'Select product…')}</option>
              {flavors.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
        )}

        {/* Size (only if category requires size: Water & Juice, hidden for Soft Drinks) */}
        {needsSize && resolvedProduct && (
          <div>
            <label className={stepLbl}>{hasFlavorSelector ? sizeStep : flavorStep}. {t('products.size', 'Size')}</label>
            <select value={size} onChange={e => onSize(e.target.value)} className={sel} required>
              <option value="">{t('sales.quickForm.selectSize', 'Select size…')}</option>
              {SIZES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        )}

        {/* Quantity (appears once product & size if applicable are selected) */}
        {isProductResolved && (
          <div>
            <label className={stepLbl}>{qtyStep}. {t('orders.quantity', 'Quantity')} ({unitPlural})</label>
            <input
              type="number" min="1" step="1"
              value={quantity}
              onChange={e => { setQuantity(e.target.value); setStatus(null); }}
              placeholder="e.g. 10"
              className={inp}
              required
            />
          </div>
        )}

        {/* Price per selling unit */}
        {isProductResolved && (
          <div>
            <label className={stepLbl}>{priceStep}. {t('products.form.pricePerUnitEtb', 'Price per {{unit}} (ETB)', { unit: unitSingular })}</label>
            <input
              type="number" min="0.01" step="0.01"
              value={price}
              readOnly={!isBuy && !isAdmin}
              disabled={!isBuy && !isAdmin}
              onChange={e => {
                if (!isBuy && !isAdmin) return;
                setPrice(e.target.value);
                setStatus(null);
              }}
              placeholder={!isBuy && !isAdmin ? t('sales.quickForm.autoLoadedPrice', 'Auto-loaded catalogue price') : 'e.g. 480.00'}
              className={`${inp} ${!isBuy && !isAdmin ? 'opacity-75 cursor-not-allowed' : ''}`}
              required
            />
            {!isBuy && !isAdmin && (
              <p className="text-[11px] text-amber-300/80 mt-1">
                {t('sales.quickForm.lockedCataloguePriceHint', 'Locked to catalogue selling price (Admin only to override).')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Delivery section (sell mode only) ──────────────────── */}
      {!isBuy && hasProduct && (
        <div className="mt-5 border border-white/10 rounded-lg p-4 bg-slate-900/60">
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={shopPaysDelivery}
              onChange={e => {
                setShopPaysDelivery(e.target.checked);
                if (!e.target.checked) setDeliveryCost('');
                setStatus(null);
              }}
              className="w-4 h-4 accent-red-600"
            />
            <span className="text-sm font-semibold text-slate-200">
              🚚 {t('sales.quickForm.shopPaysDelivery', 'Shop / Owner pays delivery')}
              <span className="ml-1 text-xs font-normal text-slate-400">({t('sales.quickForm.addDeliveryCostHint', 'add delivery cost to this sale')})</span>
            </span>
          </label>

          {shopPaysDelivery && (
            <div className="mt-3">
              <label className={stepLbl}>
                {t('sales.quickForm.deliveryCostEtb', 'Delivery Cost (ETB)')}
                <span className="text-slate-400 font-normal ml-1">({t('sales.quickForm.zeroFreeHint', 'enter 0 for free shop-arranged delivery')})</span>
              </label>
              <input
                type="number" min="0" step="0.01"
                value={deliveryCost}
                onChange={e => { setDeliveryCost(e.target.value); setStatus(null); }}
                placeholder="e.g. 200.00"
                className={`${inp} max-w-xs`}
              />
              {shopPaysDelivery && (!deliveryCost || parseFloat(deliveryCost) === 0) && (
                <p className="text-xs text-amber-400 mt-1">
                  {t('sales.quickForm.deliveryCostZeroHint', 'Enter delivery cost, or uncheck the box if the customer handles delivery.')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Live total breakdown ───────────────────────────────── */}
      {hasProduct && (
        <div className="mt-4 p-4 bg-slate-900/60 rounded-lg border border-white/10">
          <div className="flex justify-between text-sm text-slate-300 mb-1">
            <span>{t('orders.subtotal', 'Subtotal')} ({qty} {qty === 1 ? unitSingular.toLowerCase() : unitPlural} × ETB {fmt(prc)})</span>
            <span>ETB {fmt(productTotal)}</span>
          </div>
          {!isBuy && shopPaysDelivery && (
            <div className="flex justify-between text-sm text-sky-400 mb-1">
              <span>🚚 {t('sales.quickForm.deliveryCostWord', 'Delivery cost')}</span>
              <span>ETB {fmt(delCost)}</span>
            </div>
          )}
          <div className="border-t border-white/10 my-2" />
          <div className="flex justify-between items-center">
            <span className="text-sm font-semibold text-slate-200">{t('pos.grandTotal', 'Grand Total')}</span>
            <span className="text-2xl font-extrabold text-white">ETB {fmt(grandTotal)}</span>
          </div>
        </div>
      )}

      {/* ── Mode-specific fields ───────────────────────────────── */}
      {hasProduct && (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t pt-4">
          {isBuy ? (
            <>
              <div>
                <label className={stepLbl}>{t('sales.quickForm.supplierNameRequired', 'Supplier Name')} <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={supplierName}
                  onChange={e => { setSupplierName(e.target.value); setStatus(null); }}
                  placeholder="e.g. Addis Beverage PLC"
                  className={inp}
                  required
                />
              </div>
              <div>
                <label className={stepLbl}>{t('sales.quickForm.invoiceNo', 'Invoice No.')} <span className="text-slate-400 font-normal">({t('common.optionalLower', 'optional')})</span></label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={e => setInvoiceNo(e.target.value)}
                  placeholder="e.g. INV-2024-001"
                  className={inp}
                />
              </div>
            </>
          ) : (
            <>
              <div className="sm:col-span-2">
                <label className={stepLbl}>
                  {t('sales.quickForm.registeredRetailerCustomer', 'Registered Retailer / Customer')} <span className="text-slate-400 font-normal">({t('sales.quickForm.searchOrEnterBelow', 'search & select if registered, or enter customer below')})</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
                  <input
                    type="text"
                    value={retailerSearch}
                    onChange={e => setRetailerSearch(e.target.value)}
                    placeholder={t('pos.searchCustomerPlaceholder', 'Search customer by name or phone...')}
                    className={inp}
                  />
                  <select
                    value={retailerId}
                    onChange={e => {
                      const id = e.target.value;
                      setRetailerId(id);
                      setAuthorizeCredit(false);
                      setStatus(null);
                      if (id) {
                        const found = retailers.find(r => String(r.retailer_id) === String(id));
                        if (found) {
                          setCustomerName(found.business_name || found.name || '');
                          setCustomerPhone(found.phone || '');
                        }
                      } else {
                        setCustomerName('');
                        setCustomerPhone('');
                      }
                    }}
                    className={`${sel} sm:col-span-2`}
                  >
                    <option value="">{t('sales.quickForm.walkInOrNew', 'Walk-in customer / new customer')}</option>
                    {retailers
                      .filter(r => r.is_active !== false)
                      .filter(r => {
                        const q = retailerSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (r.business_name || r.name || '').toLowerCase().includes(q) || (r.phone || '').toLowerCase().includes(q);
                      })
                      .map(r => (
                        <option key={r.retailer_id} value={r.retailer_id}>
                          {r.business_name || r.name}{r.phone ? ` (${r.phone})` : ''}{r.is_approved ? ` ★ ${t('pos.creditTag', 'Credit')}` : ` • ${t('sales.quickForm.cashShortTag', 'Cash')}`}
                        </option>
                      ))}
                  </select>
                </div>
                {retailerId && (() => {
                  const found = retailers.find(r => String(r.retailer_id) === String(retailerId));
                  if (!found) return null;
                  return (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <span className={`px-2 py-0.5 rounded-full font-medium border ${
                        found.is_approved
                          ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}>
                        {found.is_approved ? `★ ${t('pos.creditAuthorized', 'Credit Authorized')}` : `• ${t('pos.cashOnlyTag', 'Cash Only')}`}
                      </span>
                      {found.is_approved && found.credit_limit != null && (
                        <span className="text-slate-400">
                          {t('retailers.creditLimitColon', 'Credit Limit:')} <span className="text-emerald-400 font-semibold">ETB {fmt(found.credit_limit)}</span>
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div>
                <label className={stepLbl}>{t('sales.quickForm.customerNameLabel', 'Customer Name')} <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={customerName}
                  onChange={e => { setCustomerName(e.target.value); setStatus(null); }}
                  placeholder="e.g. Kebede Alemu"
                  className={inp}
                  required
                />
              </div>
              <div>
                <label className={stepLbl}>{t('sales.quickForm.customerPhoneLabel', 'Customer Phone')} <span className="text-red-500">*</span></label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={e => { setCustomerPhone(e.target.value); setStatus(null); }}
                  placeholder="+251912345678"
                  className={inp}
                  required
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Payment section ───────────────────────────────────── */}
      {hasProduct && (() => {
        const selectedRet = retailers.find(r => String(r.retailer_id) === String(retailerId)) || null;
        const isRetCreditApproved = Boolean(selectedRet?.is_approved && selectedRet?.phone !== 'WALK-IN');
        const creditAllowed = isRetCreditApproved || (canAuthorizeCredit && authorizeCredit);
        return (
        <div className="mt-5 border border-white/10 rounded-lg p-4 bg-slate-900/60">
          <h3 className="text-sm font-bold text-slate-200 mb-3">💳 {t('orders.paymentTitle', 'Payment')}</h3>

          {/* Quick buttons */}
          <div className="flex flex-wrap gap-2 mb-3">
            <button type="button"
              onClick={() => { setAmountPaid(String(grandTotal.toFixed(2))); setStatus(null); }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-green-500/20 hover:bg-green-500/30 text-green-400 border border-green-500/30 transition min-h-[36px]">
              {t('sales.quickForm.paidInFull', 'Paid in Full')}
            </button>
            <button type="button"
              disabled={!creditAllowed}
              onClick={() => { setAmountPaid(String((grandTotal / 2).toFixed(2))); setStatus(null); }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-yellow-500/20 hover:bg-yellow-500/30 disabled:opacity-35 disabled:cursor-not-allowed text-yellow-400 border border-yellow-500/30 transition min-h-[36px]">
              50 %
            </button>
            <button type="button"
              disabled={!creditAllowed}
              onClick={() => { setAmountPaid('0'); setStatus(null); }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500/20 hover:bg-red-500/30 disabled:opacity-35 disabled:cursor-not-allowed text-red-400 border border-red-500/30 transition min-h-[36px]">
              {t('sales.quickForm.zeroCredit', '0 (Credit)')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Amount paid */}
            <div>
              <label className={stepLbl}>{t('pos.amountPaidEtb', 'Amount Paid (ETB)')}</label>
              <input
                type="number" min="0" max={grandTotal > 0 ? grandTotal : undefined} step="0.01"
                value={amountPaid}
                onChange={e => { setAmountPaid(e.target.value); setStatus(null); }}
                placeholder="0.00"
                className={`${inp} ${exceedsTotal ? '!border-red-500 ring-1 ring-red-500/40' : ''}`}
              />
            </div>

            {/* Method */}
            <div>
              <label className={stepLbl}>{t('pos.methodLabel', 'Method')}</label>
              <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className={sel}>
                <option value="cash">{t('pos.methodCash', 'Cash')}</option>
                <option value="bank">{t('pos.methodBankShort', 'Bank')}</option>
                <option value="mobile">{t('pos.methodMobileShort', 'Mobile')}</option>
                <option value="other">{t('common.other', 'Other')}</option>
              </select>
            </div>

            {/* Reference (only for purchases; face-to-face sales do not require online transaction reference) */}
            {isBuy && (paymentMethod === 'bank' || paymentMethod === 'mobile') && (
              <div className="sm:col-span-2">
                <label className={stepLbl}>{t('stock.col.reference', 'Reference')} <span className="text-slate-400 font-normal">({t('common.optionalLower', 'optional')})</span></label>
                <input
                  type="text"
                  value={paymentReference}
                  onChange={e => setPaymentReference(e.target.value)}
                  placeholder={t('sales.quickForm.txRefPlaceholder', 'Transaction / cheque reference')}
                  className={inp}
                />
              </div>
            )}
          </div>

          {/* Summary row */}
          <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
            <div className="rounded-lg bg-slate-800/50 p-2 text-center">
              <p className="text-slate-400 text-xs">{t('orders.total', 'Total')}</p>
              <p className="font-bold text-white">ETB {fmt(grandTotal)}</p>
            </div>
            <div className="rounded-lg bg-slate-800/50 p-2 text-center">
              <p className="text-slate-400 text-xs">{t('receipts.paidLabel', 'Paid')}</p>
              <p className={`font-bold ${exceedsTotal ? 'text-red-400' : 'text-green-400'}`}>ETB {fmt(paidNum)}</p>
            </div>
            <div className="rounded-lg bg-slate-800/50 p-2 text-center">
              <p className="text-slate-400 text-xs">{t('receipts.balanceLabel', 'Balance')}</p>
              <p className={`font-bold tabular-nums ${grandTotal - paidNum > 0 ? 'text-red-400' : 'text-green-400'}`}>
                ETB {fmt(Math.max(0, grandTotal - paidNum))}
              </p>
            </div>
          </div>

          {/* Owner/Admin one-time credit authorization checkbox */}
          {!isBuy && canAuthorizeCredit && !isRetCreditApproved && (
            <label className="mt-3 flex items-center gap-2.5 cursor-pointer select-none p-2.5 rounded-lg bg-slate-800/70 border border-white/10 hover:border-purple-500/40 transition">
              <input
                type="checkbox"
                checked={authorizeCredit}
                onChange={e => { setAuthorizeCredit(e.target.checked); setStatus(null); }}
                className="w-4 h-4 rounded accent-purple-500"
              />
              <span className="text-xs font-medium text-slate-200">
                {t('pos.authorizeCreditCheckbox', 'Known customer — I authorize credit for this customer.')}
              </span>
            </label>
          )}

          {/* Validation & Credit warnings */}
          {exceedsTotal && (
            <p className="mt-2 text-xs text-red-400 font-semibold">
              ⚠ {t('sales.quickForm.exceedsTotalError', 'Amount paid (ETB {{paid}}) is greater than total (ETB {{total}}). Please enter an amount less than or equal to ETB {{total}}.', { paid: fmt(paidNum), total: fmt(grandTotal) })}
            </p>
          )}
          {!isBuy && !creditAllowed && paidNum < grandTotal && grandTotal > 0 && (
            <p className="mt-2 text-xs text-red-400 font-medium">
              ⚠ {t('sales.quickForm.fullUpfrontWarn', 'Full upfront payment is required.')}
            </p>
          )}
          {!isBuy && creditAllowed && paidNum < grandTotal && grandTotal > 0 && (
            <p className="mt-2 text-xs text-yellow-400 font-medium">
              ℹ {t('sales.quickForm.creditBalanceNotice', "This sale will add ETB {{amount}} to the customer's credit balance.", { amount: fmt(grandTotal - paidNum) })}
            </p>
          )}
          {isBuy && paidNum < grandTotal && grandTotal > 0 && (
            <p className="mt-2 text-xs text-yellow-400 font-medium">
              ℹ {t('sales.quickForm.supplierPayableNotice', "This will add ETB {{amount}} to the supplier's payable.", { amount: fmt(grandTotal - paidNum) })}
            </p>
          )}
        </div>
        );
      })()}

      {/* ── Submit ─────────────────────────────────────────────── */}
      <div className="mt-6">        <button
          type="submit"
          disabled={!canSubmit() || loading || (!isBuy && !(Boolean(retailers.find(r => String(r.retailer_id) === String(retailerId))?.is_approved && retailers.find(r => String(r.retailer_id) === String(retailerId))?.phone !== 'WALK-IN') || (canAuthorizeCredit && authorizeCredit)) && paidNum < grandTotal && grandTotal > 0)}
          className="w-full sm:w-auto px-8 py-3 min-h-[44px] bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white keep-white font-bold rounded-lg transition-colors text-base"
        >
          {loading ? t('common.saving', 'Saving…') : isBuy ? `🛒 ${t('sales.quickForm.savePurchase', 'Save Purchase')}` : `💰 ${t('sales.quickForm.saveSale', 'Save Sale')}`}
        </button>
        {!canSubmit() && !loading && (
          <p className="text-xs text-slate-400 mt-1">{t('sales.quickForm.fillRequiredHint', 'Fill all required fields to enable save')}</p>
        )}
      </div>
    </form>
  );
}
