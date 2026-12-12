import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  getApiProducts,
  deleteApiProduct,
  updateApiProduct,
  updateProduct,
  getProductPriceHistory,
  listCategories,
  listBrands,
} from '../../services/api.service';
import { formatETB, formatDateTime } from '../../utils/format';
import { filterAdminProducts, parsePriceInput } from '../../utils/productFilters';
import { getProductImage, CATEGORY_META, handleProductImageError } from '../../utils/productImages';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';

const DEFAULT_CATEGORIES = ['All', 'Water', 'Soft Drinks', 'Juice'];

export default function ProductsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canManageProducts = ['admin', 'manager'].includes(user?.role);
  const [products, setProducts] = useState([]);
  const [categoryOptions, setCategoryOptions] = useState(DEFAULT_CATEGORIES);
  const [brandOptions, setBrandOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [brandFilter, setBrandFilter] = useState('All');
  const [exactPrice, setExactPrice] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showActiveOnly, setShowActiveOnly] = useState(false);

  // Admin-only Price Editor modal state
  const [priceModalProduct, setPriceModalProduct] = useState(null);
  const [newPrice, setNewPrice] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const [priceError, setPriceError] = useState('');
  const [priceHistory, setPriceHistory] = useState([]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (categoryFilter !== 'All') params.append('category', categoryFilter);
      if (search.trim()) params.append('search', search.trim());
      if (showActiveOnly) params.append('activeOnly', 'true');

      const [res, catRes, brandRes] = await Promise.all([
        getApiProducts(params.toString()),
        listCategories({ activeOnly: true }).catch(() => null),
        listBrands({ activeOnly: true }).catch(() => null),
      ]);
      if (catRes?.success && Array.isArray(catRes.data) && catRes.data.length > 0) {
        setCategoryOptions(['All', ...catRes.data.filter((c) => c.is_active !== false).map((c) => c.name)]);
      }
      if (brandRes?.success && Array.isArray(brandRes.data)) {
        setBrandOptions(brandRes.data.filter((b) => b.is_active !== false && b.category_id != null));
      }
      if (res?.success && Array.isArray(res.data)) {
        setProducts(res.data);
      } else {
        setError(res?.message || t('products.failedToLoad', 'Failed to load products'));
      }
    } catch (err) {
      setError(err.message || t('errors.networkError', 'Error connecting to server'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [categoryFilter, showActiveOnly]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    load();
  };

  const openPriceModal = async (product) => {
    if (!isAdmin) return;
    setPriceModalProduct(product);
    const current = Number(product.unit_price ?? product.price ?? 0);
    setNewPrice(current > 0 ? current.toFixed(2) : '');
    setPriceError('');
    setPriceHistory([]);
    try {
      const hRes = await getProductPriceHistory(product.product_id);
      if (hRes?.success && Array.isArray(hRes.data)) {
        setPriceHistory(hRes.data);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleSavePrice = async (e) => {
    e.preventDefault();
    if (!priceModalProduct || !isAdmin) return;
    const numeric = Number(newPrice);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setPriceError(t('products.priceMinError', 'Selling price must be greater than 0 ETB.'));
      return;
    }
    setSavingPrice(true);
    setPriceError('');
    try {
      const res = await updateProduct(priceModalProduct.product_id, { unit_price: numeric });
      if (res?.success) {
        setSuccessMsg(t('products.priceUpdatedSuccess', 'Updated price for "{{name}}" to {{price}}.', { name: priceModalProduct.name, price: formatETB(numeric) }));
        setPriceModalProduct(null);
        await load();
        setTimeout(() => setSuccessMsg(''), 5000);
      } else {
        setPriceError(res?.message || t('products.priceUpdateFailed', 'Failed to update product price.'));
      }
    } catch (err) {
      setPriceError(err.message || t('products.priceUpdateNetworkError', 'Network error updating price.'));
    } finally {
      setSavingPrice(false);
    }
  };

  const handleToggleActive = async (product) => {
    setError('');
    try {
      if (product.active) {
        if (!window.confirm(t('products.confirmDeactivate', 'Deactivate product "{{name}}"?', { name: product.name }))) return;
        const res = await deleteApiProduct(product.product_id);
        if (!res?.success) {
          throw new Error(res?.message || t('products.statusUpdateFailed', 'Failed to update status'));
        }
        setSuccessMsg(t('products.deactivatedSuccess', 'Product "{{name}}" deactivated.', { name: product.name }));
      } else {
        const res = await updateApiProduct(product.product_id, { active: true });
        if (!res?.success) {
          throw new Error(res?.message || t('products.statusUpdateFailed', 'Failed to update status'));
        }
        setSuccessMsg(t('products.activatedSuccess', 'Product "{{name}}" activated.', { name: product.name }));
      }
      setTimeout(() => setSuccessMsg(''), 5000);
      load();
    } catch (err) {
      setError(err.message || t('products.statusUpdateFailed', 'Failed to update status'));
    }
  };

  const parsedMin = parsePriceInput(minPrice);
  const parsedMax = parsePriceInput(maxPrice);
  const parsedExact = parsePriceInput(exactPrice);
  const invalidPriceRange = parsedMin !== null && parsedMax !== null && parsedMin > parsedMax;

  const filteredProducts = useMemo(
    () =>
      filterAdminProducts(products, {
        search,
        brandFilter,
        exactPrice,
        minPrice,
        maxPrice,
      }),
    [products, search, brandFilter, exactPrice, minPrice, maxPrice]
  );

  const hasAnyFilter =
    categoryFilter !== 'All' ||
    brandFilter !== 'All' ||
    Boolean(search.trim()) ||
    Boolean(exactPrice.trim()) ||
    Boolean(minPrice.trim()) ||
    Boolean(maxPrice.trim()) ||
    showActiveOnly;

  const handleClearFilters = () => {
    setCategoryFilter('All');
    setBrandFilter('All');
    setSearch('');
    setExactPrice('');
    setMinPrice('');
    setMaxPrice('');
    setShowActiveOnly(false);
  };

  return (
    <AdminPageShell accent="#0f2744">
      <div className="space-y-6">
        <PageHeader
          title={t('products.managementTitle', 'Products Management')}
          subtitle={t('products.managementSubtitle', 'Configure catalog items, brand rules, sizes, and pricing')}
          fallbackTo="/admin"
          action={
            canManageProducts ? (
              <Link
                to="/admin/products/new"
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white keep-white font-semibold text-sm transition shadow-lg shadow-red-950/40 flex items-center gap-2 min-h-[44px]"
              >
                <span className="text-base font-bold">+</span>
                <span>{t('products.addProduct', 'Add Product')}</span>
              </Link>
            ) : null
          }
        />

      {/* Filter / Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4 shadow-lg">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {categoryOptions.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  setBrandFilter('All');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all min-h-[44px] ${
                  categoryFilter === cat
                    ? 'bg-red-600 text-white keep-white shadow-md shadow-red-950/40'
                    : 'bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {cat === 'All' ? t('common.all', 'All') : cat}
              </button>
            ))}
          </div>

          {/* Brand filter + Search input + active toggle */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              aria-label={t('products.filterByBrandAria', 'Filter by brand')}
              className="w-full sm:w-44 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 min-h-[40px]"
            >
              <option value="All">{t('products.allBrands', 'All Brands')}</option>
              {[
                ...new Set(
                  brandOptions
                    .filter((b) => categoryFilter === 'All' || b.category_name === categoryFilter)
                    .map((b) => b.name)
                ),
              ].map((bName) => (
                <option key={bName} value={bName}>
                  {bName}
                </option>
              ))}
            </select>

            <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-64">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('products.searchPlaceholderShort', 'Search products...')}
                aria-label={t('products.searchProductsAria', 'Search products')}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500 min-h-[40px]"
              />
              <svg
                className="w-4 h-4 text-slate-500 absolute left-3 top-2.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </form>

            <label className="flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showActiveOnly}
                onChange={(e) => setShowActiveOnly(e.target.checked)}
                className="rounded bg-slate-950 border-slate-800 text-red-600 focus:ring-red-500"
              />
              <span>{t('products.activeOnly', 'Active only')}</span>
            </label>
          </div>
        </div>

        {/* Selling Price Search & Range Filter */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t('products.sellingPriceEtbColon', 'Selling Price (ETB):')}
            </span>

            <div className="flex items-center gap-1.5">
              <label htmlFor="price-exact-filter" className="text-xs text-slate-400">
                {t('products.exactPriceLabel', 'Exact')}
              </label>
              <input
                id="price-exact-filter"
                type="number"
                min="0"
                step="0.01"
                value={exactPrice}
                onChange={(e) => {
                  setExactPrice(e.target.value);
                  if (e.target.value !== '') {
                    setMinPrice('');
                    setMaxPrice('');
                  }
                }}
                placeholder={t('products.exactPricePlaceholder', 'e.g. 500')}
                className="w-28 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 tabular-nums min-h-[38px]"
              />
            </div>

            <span className="text-xs text-slate-600 hidden sm:inline">{t('common.or', 'or')}</span>

            <div className="flex items-center gap-1.5">
              <label htmlFor="price-min-filter" className="text-xs text-slate-400">
                {t('products.minLabel', 'Min')}
              </label>
              <input
                id="price-min-filter"
                type="number"
                min="0"
                step="0.01"
                value={minPrice}
                onChange={(e) => {
                  setMinPrice(e.target.value);
                  if (e.target.value !== '') setExactPrice('');
                }}
                placeholder={t('products.minEtbPlaceholder', 'Min ETB')}
                className="w-24 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 tabular-nums min-h-[38px]"
              />
              <span className="text-xs text-slate-500">-</span>
              <label htmlFor="price-max-filter" className="text-xs text-slate-400">
                {t('products.maxLabel', 'Max')}
              </label>
              <input
                id="price-max-filter"
                type="number"
                min="0"
                step="0.01"
                value={maxPrice}
                onChange={(e) => {
                  setMaxPrice(e.target.value);
                  if (e.target.value !== '') setExactPrice('');
                }}
                placeholder={t('products.maxEtbPlaceholder', 'Max ETB')}
                className="w-24 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 tabular-nums min-h-[38px]"
              />
            </div>

            {(exactPrice || minPrice || maxPrice) && (
              <button
                type="button"
                onClick={() => {
                  setExactPrice('');
                  setMinPrice('');
                  setMaxPrice('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium min-h-[36px]"
              >
                {t('products.clearPrice', 'Clear Price')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {parsedExact !== null && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                {t('products.priceBadgeExact', 'Price = {{price}}', { price: formatETB(parsedExact) })}
              </span>
            )}
            {parsedExact === null && (parsedMin !== null || parsedMax !== null) && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                {t('products.priceRangeBadge', 'Price: {{min}} – {{max}}', {
                  min: parsedMin !== null ? formatETB(parsedMin) : 'ETB 0.00',
                  max: parsedMax !== null ? formatETB(parsedMax) : t('products.anyPrice', 'Any'),
                })}
              </span>
            )}
            <span className="text-slate-400">
              {t('products.showingCount', 'Showing')} <strong className="text-white tabular-nums">{filteredProducts.length}</strong> {t('common.of', 'of')}{' '}
              <strong className="text-slate-200 tabular-nums">{products.length}</strong>
            </span>
            {hasAnyFilter && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-red-400 hover:text-red-300 font-semibold underline ml-1"
              >
                {t('products.resetAll', 'Reset All')}
              </button>
            )}
          </div>
        </div>

        {invalidPriceRange && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 dark:bg-amber-950/60 dark:border-amber-500/40 dark:text-amber-200 text-xs">
            {t('products.invalidPriceRange', 'Minimum selling price ({{min}}) cannot be greater than maximum selling price ({{max}}).', {
              min: formatETB(parsedMin),
              max: formatETB(parsedMax),
            })}
          </div>
        )}
      </div>

      {/* Success & Errors */}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-200 text-sm">
          {successMsg}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-300 text-red-900 dark:bg-red-950/60 dark:border-red-800 dark:text-red-200 text-sm">
          {error}
        </div>
      )}

      {/* Products Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-4">{t('products.productName', 'Product')}</th>
                <th className="py-3.5 px-4">{t('products.category', 'Category')}</th>
                <th className="py-3.5 px-4">{t('products.brand', 'Brand')}</th>
                <th className="py-3.5 px-4">{t('products.size', 'Size')}</th>
                <th className="py-3.5 px-4 text-right">{t('products.priceEtbCol', 'Price (ETB)')}</th>
                <th className="py-3.5 px-4 text-center">{t('common.status', 'Status')}</th>
                <th className="py-3.5 px-4 text-right">{t('common.actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <svg className="animate-spin h-5 w-5 text-red-500" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                      </svg>
                      <span>{t('products.loadingProducts', 'Loading products...')}</span>
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-500">
                    {t('products.noFilterMatch', 'No products found matching your filters.')}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const categoryLabel = p.category_name || p.category || 'Uncategorized';
                  const brandLabel = p.brand_name || p.brand || '';
                  const isActiveFlag = Boolean(p.is_active && p.active);
                  const displayPrice = Number(p.unit_price ?? p.price ?? 0);
                  const meta = CATEGORY_META[categoryLabel] || CATEGORY_META['Soft Drinks'];
                  const imageSrc = getProductImage(p.name, categoryLabel, p.image_url, brandLabel);
                  const isSoftDrink = categoryLabel === 'Soft Drinks';

                  return (
                    <tr key={p.product_id} className="hover:bg-slate-800/40 transition-colors">
                      {/* Product Name & Image */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                            <img
                              src={imageSrc}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              onError={handleProductImageError}
                            />
                          </div>
                          <div>
                            <div className="font-semibold text-white">{p.name}</div>
                            {p.description && (
                              <div className="text-xs text-slate-400 line-clamp-1 max-w-xs">
                                {p.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${meta.badgeClass}`}>
                          {categoryLabel}
                        </span>
                      </td>

                      {/* Brand */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {brandLabel ? (
                          <span className="text-xs font-medium text-slate-200 bg-slate-800 px-2 py-0.5 rounded-md border border-slate-700">
                            {brandLabel}
                          </span>
                        ) : (
                          <span className="text-slate-500 font-mono">—</span>
                        )}
                      </td>

                      {/* Size */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isSoftDrink ? (
                          <span className="text-slate-500 font-mono text-xs">—</span>
                        ) : (
                          <span className="text-[11px] font-semibold bg-sky-950/80 border border-sky-800/60 text-sky-300 px-2.5 py-0.5 rounded-lg">
                            {p.size || (p.sizes && p.sizes[0]) || 'Standard'}
                          </span>
                        )}
                      </td>

                      {/* Price */}
                      <td className="py-3.5 px-4 text-right font-semibold text-emerald-400 whitespace-nowrap">
                        {formatETB(displayPrice)}
                      </td>

                      {/* Active Status */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            isActiveFlag
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {isActiveFlag ? t('common.activeBadge', 'ACTIVE') : t('common.inactiveBadge', 'INACTIVE')}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openPriceModal(p)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-300 border border-emerald-700/50 text-xs font-semibold transition min-h-[44px]"
                            >
                              {t('products.editPrice', 'Edit Price')}
                            </button>
                          )}
                          {canManageProducts && (
                            <>
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/products/${p.product_id}/edit`)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition min-h-[44px]"
                              >
                                {t('common.edit', 'Edit')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive({ ...p, active: isActiveFlag })}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition min-h-[44px] ${
                                  isActiveFlag
                                    ? 'bg-rose-900/30 hover:bg-rose-900/50 text-rose-400 border border-rose-800/40'
                                    : 'bg-emerald-900/30 hover:bg-emerald-900/50 text-emerald-400 border border-emerald-800/40'
                                }`}
                              >
                                {isActiveFlag ? t('users.deactivate', 'Deactivate') : t('users.activate', 'Activate')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin-Only Price Editor Modal */}
      {priceModalProduct && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">{t('products.editSellingPriceTitle', 'Edit Selling Price')}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {priceModalProduct.brand_name || priceModalProduct.brand} &bull; {priceModalProduct.name}
                  {priceModalProduct.size ? ` (${priceModalProduct.size})` : ''} &bull;{' '}
                  {priceModalProduct.unit || (priceModalProduct.category_name === 'Soft Drinks' ? 'Crate' : 'Dozen')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPriceModalProduct(null)}
                className="text-slate-400 hover:text-white text-sm px-2 py-1"
              >
                ✕
              </button>
            </div>

            {priceError && (
              <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 text-xs">
                {priceError}
              </div>
            )}

            <form onSubmit={handleSavePrice} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  {t('products.newSellingPriceRequired', 'New Selling Price (ETB) *')}
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              {priceHistory.length > 0 && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5 max-h-40 overflow-y-auto">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t('products.recentPriceHistory', 'Recent Price History')}
                  </p>
                  {priceHistory.slice(0, 5).map((h) => (
                    <div key={h.history_id || `${h.changed_at}-${h.new_price}`} className="text-xs flex justify-between text-slate-300">
                      <span>
                        {h.old_price ? `${Number(h.old_price).toFixed(2)}` : '0.00'} &rarr;{' '}
                        <strong className="text-emerald-400">{Number(h.new_price).toFixed(2)} ETB</strong>
                      </span>
                      <span className="text-slate-500">{formatDateTime(h.changed_at)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPriceModalProduct(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold min-h-[44px]"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingPrice}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white keep-white text-xs font-bold min-h-[44px]"
                >
                  {savingPrice ? t('common.saving', 'Saving...') : t('products.savePrice', 'Save Price')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </AdminPageShell>
  );
}
