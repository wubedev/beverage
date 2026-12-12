import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Decimal from 'decimal.js-light';
import { getCart, updateCartItem, clearCart, getCheckoutDeliveryRates } from '../../services/api.service';
import { getProductImage, handleProductImageError } from '../../utils/productImages';
import BackButton from '../../components/common/BackButton';
import { dispatchCartUpdated, formatCartActionError } from '../../utils/cartErrors';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export default function CartPage() {
  const { t } = useTranslation();
  const [cartItems, setCartItems] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectionInitialized, setSelectionInitialized] = useState(false);
  const [deliveryRates, setDeliveryRates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [draftQtys, setDraftQtys] = useState({});
  const navigate = useNavigate();

  const loadCart = async () => {
    setError('');
    try {
      const [cartRes, ratesRes] = await Promise.all([
        getCart(),
        getCheckoutDeliveryRates().catch(() => null),
      ]);
      if (cartRes?.success) {
        const items = cartRes.data || [];
        setCartItems(items);
        dispatchCartUpdated(items.reduce((sum, i) => sum + Number(i.quantity || 0), 0));
        setSelectedIds((prev) => {
          const validIds = new Set(items.map((i) => i.product_id));
          if (!selectionInitialized) {
            setSelectionInitialized(true);
            return items.filter((i) => i.is_purchasable !== false).map((i) => i.product_id);
          }
          return prev.filter((id) => validIds.has(id));
        });
      } else {
        setError(formatCartActionError(cartRes, 'Failed to load cart'));
      }

      if (ratesRes?.success && Array.isArray(ratesRes.data)) {
        setDeliveryRates(ratesRes.data);
      }
    } catch (err) {
      setError(err.message || 'Failed to connect');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCart();
    const handleFocus = () => loadCart();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') loadCart();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const clearDraftQty = (productId) => {
    setDraftQtys((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleUpdate = async (productId, newQty) => {
    setError('');
    setBusyId(productId);
    try {
      const q = Math.max(0, parseInt(newQty, 10) || 0);
      const res = await updateCartItem(productId, { quantity: q });
      if (res?.success) {
        clearDraftQty(productId);
        await loadCart();
      } else {
        setError(formatCartActionError(res, 'Could not update item'));
      }
    } catch (err) {
      setError(err.message || 'Could not update item');
    } finally {
      setBusyId(null);
    }
  };

  const handleQtyDraftChange = (productId, rawValue) => {
    setDraftQtys((prev) => ({ ...prev, [productId]: rawValue }));
  };

  const commitQtyDraft = async (item) => {
    const raw = draftQtys[item.product_id];
    if (raw === undefined) return;
    const parsed = parseInt(String(raw).trim(), 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      clearDraftQty(item.product_id);
      return;
    }
    if (parsed === Number(item.quantity)) {
      clearDraftQty(item.product_id);
      return;
    }
    const maxAvail = Number(item.available) > 0 ? Number(item.available) : parsed;
    const bounded = Math.min(parsed, maxAvail);
    await handleUpdate(item.product_id, bounded);
  };

  const handleSizeSwitch = async (productId, newProductId, currentQty) => {
    if (!newProductId || Number(newProductId) === Number(productId)) return;
    setError('');
    setBusyId(productId);
    try {
      const res = await updateCartItem(productId, {
        new_product_id: Number(newProductId),
        quantity: currentQty,
      });
      if (res?.success) {
        await loadCart();
      } else {
        setError(res?.message || 'Could not switch product size');
      }
    } catch (err) {
      setError(err.message || 'Could not switch product size');
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Clear all items from your cart?')) return;
    setError('');
    try {
      await clearCart();
      setCartItems([]);
      dispatchCartUpdated(0);
    } catch (err) {
      setError(err.message);
    }
  };

  const selectedSet = new Set(selectedIds);
  const selectedItems = cartItems.filter((item) => selectedSet.has(item.product_id));
  const allSelected = cartItems.length > 0 && selectedItems.length === cartItems.length;

  const toggleSelectItem = (productId) => {
    setSelectedIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cartItems.map((i) => i.product_id));
    }
  };

  const handleProceedToCheckout = () => {
    if (selectedItems.length === 0) return;
    const ids = selectedItems.map((i) => i.product_id);
    try {
      sessionStorage.setItem('wube_checkout_selected_ids', JSON.stringify(ids));
    } catch {
      // Ignore storage errors
    }
    navigate('/checkout', { state: { selectedProductIds: ids } });
  };

  const subtotalDec = selectedItems.reduce((acc, item) => {
    return acc.plus(new Decimal(item.unit_price || 0).times(parseInt(item.quantity || 0, 10)));
  }, new Decimal(0));

  const totalUnits = selectedItems.reduce((sum, item) => sum + (parseInt(item.quantity || 0, 10)), 0);
  const hasUnavailable = selectedItems.some((item) => item.is_purchasable === false);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <BackButton fallbackTo="/products" />
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{t('store.cartTitle', 'Your Shopping Cart')}</h1>
        <Link to="/products" className="text-red-500 dark:text-red-400 hover:text-red-400 dark:hover:text-red-300 hover:underline text-sm">
          ← {t('store.browseCatalogue', 'Continue Shopping')}
        </Link>
      </div>

      {error && (
        <div className="mb-4 bg-red-500/20 border border-red-500/50 text-red-300 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {hasUnavailable && (
        <div className="mb-4 bg-amber-500/15 border border-amber-500/40 text-amber-300 px-4 py-3 rounded-lg text-sm">
          One or more items have reduced stock or are no longer available. Adjust quantities or remove them before checkout.
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-slate-500 dark:text-slate-400">{t('common.loading', 'Loading cart...')}</div>
      ) : cartItems.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700 p-8">
          <p className="text-slate-600 dark:text-slate-400 mb-4">{t('store.cartEmpty', 'Your cart is currently empty.')}</p>
          <Link
            to="/products"
            className="bg-red-600 text-white px-5 py-2.5 min-h-[44px] rounded-lg font-medium hover:bg-red-700 inline-flex items-center justify-center keep-white"
          >
            {t('store.browseCatalogue', 'Browse Products')}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 px-4 py-3 rounded-xl border border-slate-700">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-white cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded text-red-600 focus:ring-red-500 bg-slate-950 border-slate-600"
              />
              <span>
                {allSelected ? 'Deselect All' : 'Select All'} ({selectedItems.length} of {cartItems.length} selected)
              </span>
            </label>
            <span className="text-xs text-slate-400">
              Only checked items are included in checkout
            </span>
          </div>

          <div className="bg-slate-900/70 rounded-xl border border-slate-700 divide-y divide-slate-800">
            {cartItems.map((item) => {
              const unit = item.unit || (item.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen');
              const isSizedCategory = item.category_name === 'Water' || item.category_name === 'Juice';
              const variants = Array.isArray(item.variants) ? item.variants : [];
              const lineTotal = new Decimal(item.unit_price || 0).times(parseInt(item.quantity || 0, 10)).toFixed(2);
              const imgSrc = getProductImage(
                item.product_name,
                item.category_name,
                item.image_url,
                item.brand_name
              );
              const isBusy = busyId === item.product_id;
              const isSelected = selectedSet.has(item.product_id);

              return (
                <div
                  key={item.product_id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-opacity ${
                    isSelected ? '' : 'opacity-60 bg-slate-950/40'
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectItem(item.product_id)}
                      aria-label={`Select ${item.product_name}`}
                      className="w-4 h-4 rounded text-red-600 focus:ring-red-500 bg-slate-950 border-slate-600 shrink-0 cursor-pointer"
                    />
                    <img
                      src={imgSrc}
                      alt={item.product_name}
                      onError={(e) => handleProductImageError(e, item.category_name)}
                      className="w-16 h-16 rounded-lg object-cover bg-slate-950 border border-slate-800 shrink-0"
                    />
                    <div className="space-y-1">
                      <p className="text-xs text-slate-400 uppercase font-semibold">
                        {item.brand_name} &middot; {item.category_name}
                      </p>
                      <h4 className="font-semibold text-white">
                        {item.product_name} {item.size ? `(${item.size})` : ''}
                        {!isSelected && (
                          <span className="ml-2 text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                            Not selected
                          </span>
                        )}
                      </h4>
                      <p className="text-sm text-slate-400">
                        {Number(item.unit_price || 0).toFixed(2)} ETB / {unit} &bull; Available: {item.available} {unit}
                      </p>

                      {/* Size selector ONLY for Water & Juice */}
                      {isSizedCategory && variants.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <label
                            htmlFor={`size-select-${item.product_id}`}
                            className="text-xs text-slate-400 font-medium"
                          >
                            Size:
                          </label>
                          <select
                            id={`size-select-${item.product_id}`}
                            value={item.product_id}
                            disabled={isBusy}
                            onChange={(e) => handleSizeSwitch(item.product_id, e.target.value, item.quantity)}
                            className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-slate-800 border border-slate-600 text-xs font-semibold text-white focus:outline-none focus:border-red-500"
                          >
                            {variants.map((v) => (
                              <option
                                key={v.product_id}
                                value={v.product_id}
                                disabled={v.available <= 0 && v.product_id !== item.product_id}
                              >
                                {v.size} — {Number(v.unit_price).toFixed(2)} ETB/{unit}
                                {v.available <= 0 ? ' (Out of stock)' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {item.is_purchasable === false && (
                        <p className="text-xs text-amber-400 mt-0.5 font-medium">
                          Unavailable or exceeds current stock ({item.available} {unit})
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3">
                    <div className="flex items-center border border-slate-600 rounded-lg overflow-hidden bg-slate-800">
                      <button
                        type="button"
                        disabled={isBusy || item.quantity <= 1}
                        onClick={() => handleUpdate(item.product_id, Math.max(1, item.quantity - 1))}
                        className="px-3 py-2 min-h-[44px] text-white hover:bg-slate-700 disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min="1"
                        max={item.available || 9999}
                        value={draftQtys[item.product_id] ?? String(item.quantity)}
                        disabled={isBusy}
                        onChange={(e) => handleQtyDraftChange(item.product_id, e.target.value)}
                        onBlur={() => commitQtyDraft(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          } else if (e.key === 'Escape') {
                            clearDraftQty(item.product_id);
                          }
                        }}
                        aria-label={`Quantity in ${unit}`}
                        className="w-16 py-1 min-h-[44px] text-center bg-slate-800 text-white border-x border-slate-700"
                      />
                      <button
                        type="button"
                        disabled={isBusy || item.quantity >= item.available}
                        onClick={() => handleUpdate(item.product_id, item.quantity + 1)}
                        className="px-3 py-2 min-h-[44px] text-white hover:bg-slate-700 disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                    <span className="text-xs text-slate-400 hidden sm:inline w-12">
                      {unit}
                    </span>
                    <div className="w-28 text-right font-bold text-white">
                      {lineTotal} ETB
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleUpdate(item.product_id, 0)}
                      className="text-red-400 hover:text-red-300 px-2 py-1 min-h-[44px] min-w-[44px] flex items-center justify-center disabled:opacity-40"
                      title="Remove item"
                      aria-label={`Remove ${item.product_name}`}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-700 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-4">
              <button
                type="button"
                onClick={handleClear}
                className="text-sm text-red-400 hover:text-red-300 hover:underline font-medium min-h-[44px]"
              >
                Clear Cart ({totalUnits} units)
              </button>
              <div className="text-right">
                <span className="text-sm text-slate-400 mr-2">Selected Subtotal ({totalUnits} units):</span>
                <span className="text-2xl font-bold text-white">{subtotalDec.toFixed(2)} ETB</span>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap justify-between gap-2">
              <span>Warehouse Pickup (Qebele 02): 0.00 ETB (Free)</span>
              <span>
                {deliveryRates.length > 0
                  ? `Distributor Delivery (${new Set(deliveryRates.map((r) => r.zone)).size} active Qebele zones): ${Math.min(...deliveryRates.map((r) => Number(r.fee_per_unit || 0))).toFixed(2)} – ${Math.max(...deliveryRates.map((r) => Number(r.fee_per_unit || 0))).toFixed(2)} ETB/unit`
                  : 'Delivery zones are configured by store admin'}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={hasUnavailable || selectedItems.length === 0}
              onClick={handleProceedToCheckout}
              className="bg-red-600 text-white font-semibold px-6 py-3 min-h-[44px] rounded-lg shadow hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed keep-white"
            >
              {t('store.proceedToCheckout', 'Proceed to Checkout')} ({selectedItems.length}) →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
