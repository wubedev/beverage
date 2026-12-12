import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getOnlineCatalog, addToCart, getCart } from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';
import { getProductImage, handleProductImageError } from '../../utils/productImages';
import BackButton from '../../components/common/BackButton';

const SIZE_ORDER = ['0.25L', '0.5L', '1L', '2L'];

function sortSizes(variants) {
  return [...variants].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a.size);
    const ib = SIZE_ORDER.indexOf(b.size);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return String(a.size || '').localeCompare(String(b.size || ''));
  });
}

function groupCatalogCards(rows) {
  const groups = new Map();

  for (const row of rows) {
    const isSizedCategory = row.category_name === 'Water' || row.category_name === 'Juice';
    const key = isSizedCategory
      ? `${row.category_id}::${row.brand_id || 0}::${String(row.product_name || '').trim().toLowerCase()}`
      : `single::${row.product_id}`;

    if (!groups.has(key)) {
      groups.set(key, {
        cardKey: key,
        isSizedCategory,
        category_id: row.category_id,
        category_name: row.category_name,
        brand_id: row.brand_id,
        brand_name: row.brand_name,
        product_name: row.product_name,
        unit: row.unit || (row.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen'),
        image_url: row.image_url,
        variants: [],
      });
    }
    groups.get(key).variants.push(row);
  }

  return Array.from(groups.values()).map((group) => {
    const sorted = group.isSizedCategory ? sortSizes(group.variants) : group.variants;
    return {
      ...group,
      variants: sorted,
    };
  });
}

export default function StorePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isRetailer = user?.role === 'retailer';

  const [products, setProducts] = useState([]);
  const [cartCount, setCartCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterBrand, setFilterBrand] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedVariantByCard, setSelectedVariantByCard] = useState({});
  const [quantitiesByCard, setQuantitiesByCard] = useState({});
  const [addingKey, setAddingKey] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim().toLowerCase()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadData = async () => {
    setError('');
    try {
      const catRes = await getOnlineCatalog();
      if (catRes?.success) {
        setProducts(catRes.data || []);
      } else {
        setError(catRes?.message || t('store.loadCatalogFailed', 'Failed to load catalog'));
      }

      if (isRetailer) {
        const cartRes = await getCart();
        if (cartRes?.success && Array.isArray(cartRes.data)) {
          setCartCount(cartRes.data.reduce((sum, item) => sum + (item.quantity || 0), 0));
        }
      }
    } catch (err) {
      setError(err.message || t('store.connectFailed', 'Failed to connect to store'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [isRetailer]);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category_name).filter(Boolean))],
    [products]
  );

  const brandsForCategory = useMemo(() => {
    const scoped = filterCat ? products.filter((p) => p.category_name === filterCat) : products;
    return [...new Set(scoped.map((p) => p.brand_name).filter(Boolean))].sort();
  }, [products, filterCat]);

  const groupedCards = useMemo(() => {
    let filtered = products;
    if (filterCat) filtered = filtered.filter((p) => p.category_name === filterCat);
    if (filterBrand) filtered = filtered.filter((p) => p.brand_name === filterBrand);
    if (debouncedSearch) {
      filtered = filtered.filter(
        (p) =>
          String(p.product_name || '').toLowerCase().includes(debouncedSearch) ||
          String(p.brand_name || '').toLowerCase().includes(debouncedSearch) ||
          String(p.category_name || '').toLowerCase().includes(debouncedSearch)
      );
    }
    return groupCatalogCards(filtered);
  }, [products, filterCat, filterBrand, debouncedSearch]);

  const handleCategorySwitch = (cat) => {
    setFilterCat(cat);
    setFilterBrand('');
  };

  const handleSelectSize = (cardKey, variantId) => {
    setSelectedVariantByCard((prev) => ({ ...prev, [cardKey]: variantId ? Number(variantId) : '' }));
    setQuantitiesByCard((prev) => ({ ...prev, [cardKey]: 1 }));
  };

  const handleQtyChange = (cardKey, val, maxAvail) => {
    const parsed = parseInt(val, 10) || 1;
    const bounded = Math.max(1, Math.min(parsed, maxAvail || 1));
    setQuantitiesByCard((prev) => ({ ...prev, [cardKey]: bounded }));
  };

  const handleAdd = async (card, activeVariant) => {
    if (!isRetailer) {
      setError(t('store.signInRetailerAdd', 'Sign in with a retailer account to add items and place orders.'));
      return;
    }
    if (card.isSizedCategory && !activeVariant) {
      setError(t('store.selectSizeFirstMsg', 'Please select a size for {{name}} before adding to cart.', { name: card.product_name }));
      return;
    }

    const qty = quantitiesByCard[card.cardKey] || 1;
    setAddingKey(card.cardKey);
    setError('');
    try {
      const res = await addToCart({
        product_id: activeVariant.product_id,
        quantity: qty,
        expected_size: card.isSizedCategory ? activeVariant.size : null,
      });
      if (res?.success) {
        const sizeLabel = activeVariant.size ? ` (${activeVariant.size})` : '';
        setMsg(t('store.addedToCartMsg', 'Added {{qty}} {{unit}} × {{name}}{{size}} to cart.', {
          qty,
          unit: t(`units.${String(card.unit || '').toLowerCase()}`, card.unit),
          name: card.product_name,
          size: sizeLabel,
        }));
        setTimeout(() => setMsg(''), 3500);
        await loadData();
      } else {
        setError(res?.message || t('store.addCartFailed', 'Could not add item to cart'));
      }
    } catch (err) {
      setError(err.message || t('store.addCartFailed', 'Could not add item to cart'));
    } finally {
      setAddingKey('');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <BackButton fallbackTo="/" />
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-white">{t('store.pageTitle', 'Online Wholesale Store')}</h1>
          <p className="text-slate-400 mt-1">
            {t('store.pageSubtitle', 'Order Soft Drinks by Crate, and Water & Juice by Dozen with Chapa Checkout')}
          </p>
        </div>
        {isRetailer && (
          <div className="flex items-center gap-3">
            <Link
              to="/orders"
              className="px-4 py-2.5 min-h-[44px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-medium border border-white/10 inline-flex items-center"
            >
              {t('navigation.myOrders', 'My Orders')}
            </Link>
            <Link
              to="/cart"
              className="bg-red-600 text-white keep-white px-5 py-2.5 min-h-[44px] rounded-lg font-medium shadow hover:bg-red-700 inline-flex items-center gap-2"
            >
              <span>{t('navigation.cart', 'Cart')}</span>
              {cartCount > 0 && (
                <span className="bg-white text-red-600 rounded-full px-2 py-0.5 text-xs font-bold">
                  {cartCount}
                </span>
              )}
            </Link>
          </div>
        )}
      </div>

      {!isRetailer && (
        <div className="mb-4 bg-blue-500/15 border border-blue-500/30 text-blue-300 px-4 py-2.5 rounded-lg text-sm">
          {t('store.viewingAsRole', 'Viewing store catalog as {{role}}. Sign in as a retailer account to add items and place orders.', { role: user?.role || '' })}
        </div>
      )}

      {msg && (
        <div className="mb-4 bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 px-4 py-2.5 rounded-lg text-sm">
          {msg}
        </div>
      )}

      {error && (
        <div className="mb-4 bg-red-500/20 border border-red-500/50 text-red-300 px-4 py-2.5 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Search & Category Tabs */}
      <div className="mb-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleCategorySwitch('')}
            className={`px-4 py-2 min-h-[44px] rounded-full text-sm font-medium whitespace-nowrap ${
              filterCat === '' ? 'bg-red-600 text-white keep-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {t('products.allCategories', 'All Categories')}
          </button>
          {categories.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => handleCategorySwitch(c)}
              className={`px-4 py-2 min-h-[44px] rounded-full text-sm font-medium whitespace-nowrap ${
                filterCat === c ? 'bg-red-600 text-white keep-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={t('store.searchPlaceholder', 'Search product or brand...')}
          className="w-full sm:w-72 px-4 py-2 min-h-[44px] rounded-lg bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-400"
        />
      </div>

      {/* Brand Pills */}
      {brandsForCategory.length > 0 && (
        <div className="mb-6 flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setFilterBrand('')}
            className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium border ${
              filterBrand === ''
                ? 'bg-slate-200 text-slate-900 border-slate-200'
                : 'bg-slate-900/60 text-slate-300 border-slate-700 hover:bg-slate-800'
            }`}
          >
            {t('products.allBrands', 'All Brands')}
          </button>
          {brandsForCategory.map((b) => (
            <button
              type="button"
              key={b}
              onClick={() => setFilterBrand(b)}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium border ${
                filterBrand === b
                  ? 'bg-red-500/20 text-red-300 border-red-500/50'
                  : 'bg-slate-900/60 text-slate-300 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {b}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('store.loadingCatalog', 'Loading store catalog...')}</div>
      ) : groupedCards.length === 0 ? (
        <div className="text-center py-12 bg-slate-900/60 rounded-xl border border-slate-800 text-slate-400">
          {t('store.noMatchingProducts', 'No priced in-stock products match your filter.')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {groupedCards.map((card) => {
            const selectedId = selectedVariantByCard[card.cardKey];
            const activeVariant = card.isSizedCategory
              ? card.variants.find((v) => Number(v.product_id) === Number(selectedId)) || null
              : card.variants[0];

            const imgSrc = getProductImage(
              card.product_name,
              card.category_name,
              activeVariant?.image_url || card.image_url,
              card.brand_name
            );

            const prices = card.variants.map((v) => Number(v.unit_price));
            const minPrice = Math.min(...prices);
            const maxPrice = Math.max(...prices);
            const priceText = activeVariant
              ? Number(activeVariant.unit_price).toFixed(2)
              : minPrice === maxPrice
              ? minPrice.toFixed(2)
              : `${minPrice.toFixed(2)} - ${maxPrice.toFixed(2)}`;

            const avail = activeVariant ? Number(activeVariant.available) : null;
            const qty = quantitiesByCard[card.cardKey] || 1;
            const addDisabled =
              addingKey === card.cardKey ||
              (card.isSizedCategory && !activeVariant) ||
              (activeVariant && avail <= 0);

            return (
              <div
                key={card.cardKey}
                className="bg-slate-900/75 rounded-2xl border border-slate-800 overflow-hidden flex flex-col justify-between shadow-lg"
              >
                <div>
                  <div className="aspect-[4/3] w-full bg-slate-950 relative overflow-hidden">
                    <img
                      src={imgSrc}
                      alt={card.product_name}
                      loading="lazy"
                      onError={(e) => handleProductImageError(e, card.category_name)}
                      className="w-full h-full object-cover object-center"
                    />
                    <span className="absolute top-3 left-3 text-[11px] font-semibold uppercase px-2.5 py-1 rounded-full bg-slate-950/80 text-red-400 border border-white/10">
                      {card.category_name}
                    </span>
                    <span className="absolute top-3 right-3 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-950/80 text-slate-200 border border-white/10">
                      {t('products.perUnit', 'Per {{unit}}', { unit: t(`units.${String(card.unit || '').toLowerCase()}`, card.unit) })}
                    </span>
                  </div>

                  <div className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {card.brand_name || 'BeveraFlow'}
                    </p>
                    <h3 className="text-lg font-bold text-white mt-0.5">{card.product_name}</h3>

                    {/* Water & Juice MUST choose a size before adding; Soft Drinks has NO size selector */}
                    {card.isSizedCategory && (
                      <div className="mt-3">
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          {t('products.selectSize', 'Select Size')} ({t(`units.${String(card.unit || '').toLowerCase()}`, card.unit)}) <span className="text-red-400">*</span>
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {card.variants.map((v) => {
                            const selected = Number(selectedId) === Number(v.product_id);
                            return (
                              <button
                                key={v.product_id}
                                type="button"
                                onClick={() => handleSelectSize(card.cardKey, selected ? '' : v.product_id)}
                                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold border transition ${
                                  selected
                                    ? 'bg-red-600 text-white keep-white border-red-500'
                                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                                }`}
                              >
                                {v.size} ({v.available} {t(`units.${String(card.unit || '').toLowerCase()}`, card.unit)})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="mt-4 flex items-baseline justify-between gap-2">
                      <div>
                        <span className="text-2xl font-bold text-white">{priceText}</span>
                        <span className="text-xs text-slate-400 ml-1">{t('common.currency', 'ETB')} / {t(`units.${String(card.unit || '').toLowerCase()}`, card.unit)}</span>
                      </div>
                      {activeVariant ? (
                        <span className="text-xs bg-emerald-500/20 text-emerald-300 font-semibold px-2.5 py-0.5 rounded">
                          {t('products.qtyLeft', '{{qty}} {{unit}} left', { qty: avail, unit: t(`units.${String(card.unit || '').toLowerCase()}`, card.unit) })}
                        </span>
                      ) : (
                        <span className="text-xs bg-amber-500/15 text-amber-300 font-medium px-2.5 py-0.5 rounded">
                          {t('products.chooseSize', 'Choose size')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 flex items-center gap-3">
                  <input
                    type="number"
                    min="1"
                    max={avail || 1}
                    disabled={!activeVariant}
                    value={qty}
                    onChange={(e) => handleQtyChange(card.cardKey, e.target.value, avail)}
                    aria-label={t('products.quantityFor', 'Quantity for {{name}}', { name: card.product_name })}
                    className="w-20 px-3 py-2 min-h-[44px] border border-slate-700 rounded-lg text-center bg-slate-800 text-white disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={addDisabled}
                    onClick={() => handleAdd(card, activeVariant)}
                    className="flex-1 bg-red-600 text-white keep-white font-semibold py-2 px-4 min-h-[44px] rounded-lg hover:bg-red-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {addingKey === card.cardKey
                      ? t('products.adding', 'Adding...')
                      : card.isSizedCategory && !activeVariant
                      ? t('products.selectSizeFirst', 'Select Size First')
                      : t('products.addToCart', 'Add to Cart')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
