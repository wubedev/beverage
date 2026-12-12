/**
 * Shared public catalogue cache for Home and Products.
 * Strictly scopes caching to public active catalogue reads only:
 * NEVER caches authenticated, user, cart, checkout, order, or payment endpoints.
 */
export const CATALOGUE_CACHE_TTL_MS = 60_000;

let defaultFetchers = {
  fetchProducts: null,
  fetchCategories: null,
};

export function configureCatalogueFetchers({ fetchProducts, fetchCategories }) {
  if (typeof fetchProducts === 'function') defaultFetchers.fetchProducts = fetchProducts;
  if (typeof fetchCategories === 'function') defaultFetchers.fetchCategories = fetchCategories;
}

let cacheEntry = null; // { products, categories, fetchedAt }
let inflightPromise = null;
const listeners = new Set();

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber notification failure
    }
  }
}

export function subscribeCatalogue(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCatalogueSnapshot(nowMs = Date.now()) {
  if (!cacheEntry) {
    return {
      products: [],
      categories: [],
      fetchedAt: null,
      isFresh: false,
      hasData: false,
    };
  }
  const age = nowMs - cacheEntry.fetchedAt;
  const withinWindow = age >= 0 && age < CATALOGUE_CACHE_TTL_MS;
  if (!withinWindow) {
    return {
      products: [],
      categories: [],
      fetchedAt: null,
      isFresh: false,
      hasData: false,
    };
  }
  return {
    products: cacheEntry.products,
    categories: cacheEntry.categories,
    fetchedAt: cacheEntry.fetchedAt,
    isFresh: true,
    hasData: true,
  };
}

export function clearCatalogueCache() {
  cacheEntry = null;
  inflightPromise = null;
  notifyListeners();
}

/**
 * Fetch active public catalogue (products + categories) with in-flight deduplication
 * and a strict 60-second memory cache window.
 */
export async function fetchPublicCatalogue({
  forceRefresh = false,
  now = () => Date.now(),
  fetchProducts = defaultFetchers.fetchProducts,
  fetchCategories = defaultFetchers.fetchCategories,
} = {}) {
  const currentTs = now();
  if (!forceRefresh && cacheEntry && currentTs - cacheEntry.fetchedAt < CATALOGUE_CACHE_TTL_MS) {
    // Return cached entry synchronously-equivalent AND run stale-while-revalidate refresh
    // unless an identically-scoped refresh is already running.
    if (!inflightPromise) {
      triggerNetworkRefresh({ now, fetchProducts, fetchCategories }).catch(() => {});
    }
    return {
      products: cacheEntry.products,
      categories: cacheEntry.categories,
      fromCache: true,
    };
  }

  return triggerNetworkRefresh({ now, fetchProducts, fetchCategories });
}

export function triggerNetworkRefresh({
  now = () => Date.now(),
  fetchProducts = defaultFetchers.fetchProducts,
  fetchCategories = defaultFetchers.fetchCategories,
} = {}) {
  if (inflightPromise) return inflightPromise;
  if (typeof fetchProducts !== 'function' || typeof fetchCategories !== 'function') {
    return Promise.reject(new Error('Catalogue fetchers are not configured.'));
  }

  inflightPromise = Promise.all([
    fetchProducts(),
    fetchCategories().catch(() => null),
  ])
    .then(([prodRes, catRes]) => {
      if (!prodRes || prodRes.success === false || !Array.isArray(prodRes.data)) {
        const msg = prodRes?.message || 'Unable to load products right now.';
        const err = new Error(msg);
        err.code = prodRes?.code || 'CATALOGUE_FETCH_FAILED';
        throw err;
      }

      const nextCategories =
        catRes?.success && Array.isArray(catRes.data)
          ? catRes.data.filter((c) => c && c.is_active !== false)
          : (cacheEntry?.categories || []);

      cacheEntry = {
        products: prodRes.data,
        categories: nextCategories,
        fetchedAt: now(),
      };
      notifyListeners();

      return {
        products: cacheEntry.products,
        categories: cacheEntry.categories,
        fromCache: false,
      };
    })
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}
