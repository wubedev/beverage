import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import CategoryFilter from '../components/product/CategoryFilter';
import ProductCard from '../components/product/ProductCard';
import BackButton from '../components/common/BackButton';
import AnimationToggle from '../components/common/AnimationToggle';
import useCatalogue from '../hooks/useCatalogue';
import { addToCart, getCart } from '../services/api.service';
import { useAuth } from '../context/AuthContext';
import { CATEGORY_META } from '../utils/productImages';
import {
  addToGuestCart,
  getGuestCart,
  setPendingAuthRedirect,
} from '../utils/guestCart';
import {
  CART_UPDATED_EVENT,
  dispatchCartUpdated,
  formatCartActionError,
} from '../utils/cartErrors';

const CATEGORY_ORDER = ['Water', 'Soft Drinks', 'Juice'];
const CANONICAL_SIZE_ORDER = ['0.25L', '0.5L', '1L', '2L'];

function normalizeCatalogueProducts(rawRows) {
  if (!Array.isArray(rawRows)) return [];
  return rawRows.map((p) => {
    const cat = p.category_name || p.category || 'Soft Drinks';
    const rawPrice = Number(p.unit_price ?? p.price);
    return {
      product_id: p.product_id,
      name: p.name,
      category: cat,
      brand: p.brand_name || p.brand || '',
      price: Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice.toFixed(2) : null,
      size: cat === 'Soft Drinks' ? null : (p.size || null),
      sizes: cat === 'Soft Drinks' ? null : (p.size ? [p.size] : (p.sizes && p.sizes.length ? p.sizes : [])),
      unit: p.unit || (cat === 'Soft Drinks' ? 'Crate' : 'Dozen'),
      availability_status: p.availability_status || 'Out of Stock',
      in_stock: Boolean(p.in_stock),
      image_url: p.image_url,
      description: p.description,
    };
  });
}

export default function ProductsPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const {
    products: rawProducts,
    categories: dbCategories,
    loading,
    error: catalogueError,
    retry: retryCatalogue,
  } = useCatalogue();

  const [actionError, setActionError] = useState('');
  const [cartNotice, setCartNotice] = useState(null);
  const [guestCount, setGuestCount] = useState(() =>
    getGuestCart().reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  );
  const [authCartCount, setAuthCartCount] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedSize, setSelectedSize] = useState('All');
  const [selectedBrand, setSelectedBrand] = useState('All');
  const [addingId, setAddingId] = useState(null);

  const products = useMemo(() => normalizeCatalogueProducts(rawProducts), [rawProducts]);

  // Sync category with URL query param ?category=...
  const categoryParam = searchParams.get('category') || 'All';
  const [selectedCategory, setSelectedCategory] = useState(categoryParam);

  useEffect(() => {
    const fromUrl = searchParams.get('category') || 'All';
    setSelectedCategory(fromUrl);
    setSelectedSize('All');
    setSelectedBrand('All');
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated) {
      setAuthCartCount(0);
      return undefined;
    }
    const loadCount = async (explicit = null) => {
      if (typeof explicit === 'number' && Number.isFinite(explicit)) {
        if (active) setAuthCartCount(Math.max(0, explicit));
        return;
      }
      try {
        const res = await getCart();
        if (active && res?.success && Array.isArray(res.data)) {
          setAuthCartCount(res.data.reduce((sum, item) => sum + Number(item.quantity || 0), 0));
        }
      } catch {
        // Ignore initial count load failures on public products view
      }
    };
    loadCount();
    const onCartUpdate = (ev) => loadCount(ev?.detail?.totalCount ?? null);
    window.addEventListener(CART_UPDATED_EVENT, onCartUpdate);
    return () => {
      active = false;
      window.removeEventListener(CART_UPDATED_EVENT, onCartUpdate);
    };
  }, [isAuthenticated]);

  const selectedCategoryObj = useMemo(
    () => dbCategories.find((c) => c.name === selectedCategory) || null,
    [dbCategories, selectedCategory]
  );
  const selectedCategoryRequiresSize = selectedCategoryObj
    ? Boolean(selectedCategoryObj.requires_size)
    : (selectedCategory === 'Water' || selectedCategory === 'Juice');

  const availableSizesForCategory = useMemo(() => {
    if (selectedCategory === 'All' || !selectedCategoryRequiresSize) return [];
    const found = new Set(
      products
        .filter((p) => p.category === selectedCategory && p.size)
        .map((p) => p.size)
    );
    const ordered = CANONICAL_SIZE_ORDER.filter((s) => found.has(s));
    const extras = [...found].filter((s) => !CANONICAL_SIZE_ORDER.includes(s)).sort();
    return [...ordered, ...extras];
  }, [products, selectedCategory, selectedCategoryRequiresSize]);

  const availableBrandsForSoftDrinks = useMemo(() => {
    if (selectedCategory === 'All' || selectedCategoryRequiresSize) return [];
    const brands = Array.from(
      new Set(
        products
          .filter((p) => p.category === selectedCategory && p.brand)
          .map((p) => p.brand)
      )
    );
    return brands.sort((a, b) => (a === 'Mirinda' ? -1 : b === 'Mirinda' ? 1 : a.localeCompare(b)));
  }, [products, selectedCategory, selectedCategoryRequiresSize]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (selectedCategoryRequiresSize && selectedSize !== 'All' && p.size !== selectedSize) {
        return false;
      }
      if (!selectedCategoryRequiresSize && selectedCategory !== 'All' && selectedBrand !== 'All' && p.brand !== selectedBrand) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, selectedCategoryRequiresSize, selectedSize, selectedBrand, search]);

  const groupedSections = useMemo(() => {
    const map = new Map();
    CATEGORY_ORDER.forEach((c) => map.set(c, []));
    filteredProducts.forEach((p) => {
      const cat = p.category || 'Other';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(p);
    });
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [filteredProducts]);

  const handleAddToCart = useCallback(async (product) => {
    setActionError('');
    setCartNotice(null);
    if (!isAuthenticated) {
      const updated = addToGuestCart(product, 1);
      const count = updated.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
      setGuestCount(count);
      setCartNotice({
        key: 'store.guestCartSavedNotice',
        params: { name: product.name },
      });
      return;
    }

    setAddingId(product.product_id);
    try {
      const res = await addToCart({
        product_id: product.product_id,
        quantity: 1,
        ...(product.size ? { expected_size: product.size } : {}),
      });
      if (res?.success) {
        let nextTotal = null;
        try {
          const cartRes = await getCart();
          if (cartRes?.success && Array.isArray(cartRes.data)) {
            nextTotal = cartRes.data.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
            setAuthCartCount(nextTotal);
          }
        } catch {
          // Ignore follow-up badge refresh failure
        }
        dispatchCartUpdated(nextTotal);
        setCartNotice({
          key: 'store.addedItemNotice',
          params: { name: product.name },
        });
      } else {
        console.error('[ProductsPage] Add to Cart failed:', res?.code || 'ERROR');
        setActionError(
          formatCartActionError(
            res,
            t('store.addCartTryAgain', 'Unable to add this item right now. Please try again.')
          )
        );
      }
    } catch (err) {
      console.error('[ProductsPage] Add to Cart network error:', err?.message);
      setActionError(t('store.addCartTryAgain', 'Unable to add this item right now. Please try again.'));
    } finally {
      setAddingId(null);
    }
  }, [isAuthenticated, t]);

  const handleBuyNow = useCallback(async (product) => {
    setActionError('');
    setCartNotice(null);
    if (!isAuthenticated) {
      const updated = addToGuestCart(product, 1);
      setGuestCount(updated.reduce((sum, item) => sum + Number(item.quantity || 0), 0));
      setPendingAuthRedirect('/checkout');
      navigate('/login?redirect=%2Fcheckout');
      return;
    }

    setAddingId(product.product_id);
    try {
      const res = await addToCart({
        product_id: product.product_id,
        quantity: 1,
        ...(product.size ? { expected_size: product.size } : {}),
      });
      if (res?.success) {
        dispatchCartUpdated(null);
        try {
          sessionStorage.setItem('wube_checkout_selected_ids', JSON.stringify([product.product_id]));
        } catch {
          // Ignore storage error
        }
        navigate('/checkout', { state: { selectedProductIds: [product.product_id] } });
      } else {
        console.error('[ProductsPage] Buy Now failed:', res?.code || 'ERROR');
        setActionError(
          formatCartActionError(
            res,
            t('store.addCartTryAgain', 'Unable to add this item right now. Please try again.')
          )
        );
      }
    } catch (err) {
      console.error('[ProductsPage] Buy Now network error:', err?.message);
      setActionError(t('store.addCartTryAgain', 'Unable to add this item right now. Please try again.'));
    } finally {
      setAddingId(null);
    }
  }, [isAuthenticated, navigate, t]);

  const displayedError = actionError || (catalogueError ? t('store.unableToLoad', 'Unable to load products right now.') : '');

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100 selection:bg-red-600 selection:text-white">
      {/* Immersive Page Header */}
      <div className="bf-hero-surface pt-14 pb-10 border-b border-slate-200 dark:border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <BackButton fallbackTo="/" />
            <div className="flex-1 text-center">
              <span className="text-red-600 dark:text-red-400 font-extrabold text-xs tracking-widest uppercase mb-2 inline-block">
                {t('store.wholesaleCatalog', 'Wholesale Catalog')}
              </span>
              <h1 className="text-4xl sm:text-5xl font-black text-slate-950 dark:text-white tracking-tight">
                {t('store.ourProducts', 'Our Products')}
              </h1>
              <p className="mt-3 text-base sm:text-lg text-slate-700 dark:text-slate-300 max-w-xl mx-auto">
                {t('store.browseCountDesc', {
                  count: filteredProducts.length,
                  defaultValue: `Browse all ${filteredProducts.length} beverage crates available for immediate bulk distribution.`,
                })}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Category Filter Bar */}
      <CategoryFilter
        currentCategory={selectedCategory}
        categories={dbCategories}
        onSelectCategory={(cat) => {
          setSelectedCategory(cat);
          setSelectedSize('All');
          setSelectedBrand('All');
        }}
      />

      {/* Product Grid / States */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {selectedCategory !== 'All' && !selectedCategoryRequiresSize && availableBrandsForSoftDrinks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mr-1">
              {t('products.brandLabel', 'Brand')} ({selectedCategory}):
            </span>
            <button
              type="button"
              onClick={() => setSelectedBrand('All')}
              data-cursor="button"
              className={`px-3.5 py-1.5 min-h-[44px] rounded-full text-xs font-bold transition-colors ${
                selectedBrand === 'All'
                  ? 'bg-red-600 text-white keep-white shadow-md'
                  : 'bf-glass-panel border text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
              }`}
            >
              {t('store.allBrands', 'All Brands')}
            </button>
            {availableBrandsForSoftDrinks.map((br) => (
              <button
                key={br}
                type="button"
                onClick={() => setSelectedBrand(br)}
                data-cursor="button"
                className={`px-3.5 py-1.5 min-h-[44px] rounded-full text-xs font-bold transition-colors ${
                  selectedBrand === br
                    ? 'bg-red-600 text-white keep-white shadow-md'
                    : 'bf-glass-panel border text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
              >
                {br}
              </button>
            ))}
          </div>
        )}

        {selectedCategory !== 'All' && selectedCategoryRequiresSize && availableSizesForCategory.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mr-1">
              {t('products.sizeLabel', 'Size')} ({selectedCategory}):
            </span>
            <button
              type="button"
              onClick={() => setSelectedSize('All')}
              data-cursor="button"
              className={`px-3.5 py-1.5 min-h-[44px] rounded-full text-xs font-bold transition-colors ${
                selectedSize === 'All'
                  ? 'bg-red-600 text-white keep-white shadow-md'
                  : 'bf-glass-panel border text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
              }`}
            >
              {t('store.allSizes', 'All Sizes')}
            </button>
            {availableSizesForCategory.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setSelectedSize(sz)}
                data-cursor="button"
                className={`px-3.5 py-1.5 min-w-[44px] min-h-[44px] rounded-full text-xs font-bold transition-colors ${
                  selectedSize === sz
                    ? 'bg-red-600 text-white keep-white shadow-md'
                    : 'bf-glass-panel border text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('store.searchProducts', 'Search beverage or brand...')}
              aria-label={t('store.searchProducts', 'Search beverages')}
              data-cursor="text"
              className="w-full px-4 py-2.5 min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-500 dark:placeholder-slate-400 focus:outline-none focus:border-red-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <AnimationToggle />
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/cart')}
                  data-cursor="button"
                  className="px-4 py-2.5 min-h-[44px] rounded-xl bf-glass-panel border text-sm font-semibold text-slate-900 dark:text-white transition-colors"
                >
                  {authCartCount > 0 ? `${t('navigation.cart', 'View Cart')} (${authCartCount})` : t('navigation.cart', 'View Cart')} &rarr;
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/checkout')}
                  data-cursor="button"
                  data-cursor-label="Order"
                  className="px-4 py-2.5 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white transition-colors keep-white"
                >
                  {t('store.proceedToCheckout', 'Checkout')}
                </button>
              </>
            ) : guestCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setPendingAuthRedirect('/checkout');
                  navigate('/login?redirect=%2Fcheckout');
                }}
                data-cursor="button"
                data-cursor-label="Order"
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white transition-colors keep-white"
              >
                {t('store.signInToOrder', 'Sign In to Checkout')} ({guestCount}) &rarr;
              </button>
            ) : null}
          </div>
        </div>

        {cartNotice && (
          <div
            role="status"
            className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-800 dark:text-emerald-200 text-sm font-medium flex flex-wrap items-center justify-between gap-3"
          >
            <span>{t(cartNotice.key, cartNotice.params)}</span>
            <div className="flex items-center gap-2">
              {isAuthenticated ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/cart')}
                    className="px-3 py-2 min-h-[44px] rounded-lg bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-900 dark:text-white text-xs font-semibold"
                  >
                    {t('navigation.cart', 'View Cart')}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/checkout')}
                    className="px-3 py-2 min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold keep-white"
                  >
                    {t('store.proceedToCheckout', 'Proceed to Checkout')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPendingAuthRedirect('/checkout');
                    navigate('/login?redirect=%2Fcheckout');
                  }}
                  className="px-3 py-2 min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold keep-white"
                >
                  {t('store.signInAndCheckout', 'Sign In & Checkout')}
                </button>
              )}
            </div>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-red-500/10 border border-red-500/35 text-red-800 dark:text-red-200 text-sm font-medium flex flex-wrap items-center justify-between gap-3"
          >
            <span>{displayedError}</span>
            {catalogueError && (
              <button
                type="button"
                onClick={retryCatalogue}
                data-cursor="button"
                className="px-4 py-2 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold keep-white"
              >
                {t('store.retryLoading', 'Retry Loading Products')}
              </button>
            )}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl bf-glass-panel border p-5 space-y-4 animate-pulse"
              >
                <div className="aspect-square w-full rounded-xl bg-slate-200 dark:bg-slate-800" />
                <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="h-5 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-11 rounded-xl bg-slate-200 dark:bg-slate-800" />
                    <div className="h-11 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : groupedSections.length === 0 ? (
          <div className="text-center py-20 rounded-3xl bf-glass-panel border p-10">
            <div className="text-5xl mb-4" aria-hidden="true">🥤</div>
            <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
              {t('store.noBeveragesFound', 'No beverages found')}
            </h3>
            <p className="text-slate-600 dark:text-slate-300 text-sm max-w-sm mx-auto mb-6">
              {t('store.noProductsMatchFilter', 'There are currently no products matching your filter.')}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSelectedSize('All');
                setSelectedBrand('All');
                setSearch('');
                setSearchParams({});
              }}
              data-cursor="button"
              className="px-6 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-500 transition-colors min-h-[44px] keep-white"
            >
              {t('store.clearFilter', 'Clear Filter')}
            </button>
          </div>
        ) : (
          <div className="space-y-12">
            {groupedSections.map(([categoryName, items], secIdx) => {
              const catMeta = CATEGORY_META[categoryName];
              const displayCat = categoryName === 'Water'
                ? t('store.catWaterShort', 'Water')
                : categoryName === 'Soft Drinks'
                  ? t('store.catSoftDrinksShort', 'Soft Drinks')
                  : categoryName === 'Juice'
                    ? t('store.catJuiceShort', 'Juice')
                    : categoryName;
              const displayTagline = categoryName === 'Water'
                ? t('store.categoryTaglineWater', 'Pure natural springs & bottled drinking water')
                : categoryName === 'Soft Drinks'
                  ? t('store.categoryTaglineSoftDrinks', 'Refreshing carbonated beverages sold by Crate')
                  : categoryName === 'Juice'
                    ? t('store.categoryTaglineJuice', 'Fruit juices & nectars sold by Dozen')
                    : catMeta?.tagline;
              return (
                <section key={categoryName} className={secIdx > 0 ? 'bf-below-fold' : undefined}>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5 border-b border-slate-200 dark:border-slate-800/80 pb-3.5">
                    <div className="flex items-center gap-3">
                      {catMeta?.image && (
                        <img
                          src={catMeta.image}
                          alt={displayCat}
                          width={40}
                          height={40}
                          loading="lazy"
                          decoding="async"
                          className="w-10 h-10 rounded-xl object-cover border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 shrink-0"
                        />
                      )}
                      <div>
                        <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                          {displayCat}
                        </h2>
                        {displayTagline && (
                          <p className="text-xs text-slate-600 dark:text-slate-400">{displayTagline}</p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                      {items.length} {items.length === 1 ? t('stock.productSingular', 'Product') : t('common.products', 'Products')} &middot; {categoryName === 'Soft Drinks' ? t('store.soldByCrate', 'Sold by Crate') : t('store.soldByDozen', 'Sold by Dozen')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {items.map((product, idx) => (
                      <ProductCard
                        key={`${product.product_id}-${product.name}`}
                        product={product}
                        index={idx}
                        onQuickOrder={handleBuyNow}
                        onAddToCart={handleAddToCart}
                        isAdding={addingId === product.product_id}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
