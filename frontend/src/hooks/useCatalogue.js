import { useState, useEffect, useCallback } from 'react';
import { getApiProducts, listCategories } from '../services/api.service';
import {
  configureCatalogueFetchers,
  getCatalogueSnapshot,
  subscribeCatalogue,
  triggerNetworkRefresh,
} from '../utils/catalogueCache';

configureCatalogueFetchers({
  fetchProducts: () => getApiProducts('activeOnly=true'),
  fetchCategories: () => listCategories('activeOnly=true'),
});

/**
 * Shared public catalogue hook for HomePage and ProductsPage.
 * Provides:
 * - Instant initial hydration from the 60s in-memory cache (if valid)
 * - In-flight request deduplication
 * - Stale-while-revalidate background refresh that updates prices & stock in place
 * - Explicit error state and retry() handler
 */
export function useCatalogue() {
  const initial = getCatalogueSnapshot();
  const [products, setProducts] = useState(initial.products);
  const [categories, setCategories] = useState(initial.categories);
  const [loading, setLoading] = useState(!initial.hasData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const syncFromSnapshot = useCallback(() => {
    const snap = getCatalogueSnapshot();
    if (snap.hasData) {
      setProducts(snap.products);
      setCategories(snap.categories);
      setLoading(false);
    }
  }, []);

  const load = useCallback(async ({ showLoading = false } = {}) => {
    const snap = getCatalogueSnapshot();
    if (snap.hasData) {
      setProducts(snap.products);
      setCategories(snap.categories);
      setLoading(false);
      setIsRefreshing(true);
    } else if (showLoading) {
      setLoading(true);
    }
    setError('');

    try {
      const fresh = await triggerNetworkRefresh();
      setProducts(fresh.products);
      setCategories(fresh.categories);
      setError('');
    } catch (err) {
      const fallbackSnap = getCatalogueSnapshot();
      if (!fallbackSnap.hasData) {
        setProducts([]);
        setCategories([]);
        setError(err?.message || 'Unable to load products right now.');
      }
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeCatalogue(syncFromSnapshot);
    load({ showLoading: !getCatalogueSnapshot().hasData });
    return unsub;
  }, [load, syncFromSnapshot]);

  const retry = useCallback(() => load({ showLoading: true }), [load]);

  return {
    products,
    categories,
    loading,
    isRefreshing,
    error,
    retry,
  };
}

export default useCatalogue;
