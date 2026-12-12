export const CART_UPDATED_EVENT = 'wube:cart-updated';

/**
 * Notify listeners (Header, ProductsPage) that the server cart changed.
 */
export function dispatchCartUpdated(totalCount = null) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(CART_UPDATED_EVENT, {
      detail: { totalCount },
    })
  );
}

/**
 * Translate backend cart API errors into safe, actionable customer messages
 * without exposing raw SQL, database identifiers, or stack traces.
 */
export function formatCartActionError(resOrErr, fallback = 'Unable to add this item right now. Please try again.') {
  const code = resOrErr?.code || '';
  const msg = String(resOrErr?.message || '').trim();

  if (code === 'UNAUTHENTICATED') {
    return 'Please sign in to add products.';
  }
  if (code === 'NOT_FOUND') {
    return msg || 'Product unavailable.';
  }
  if (code === 'INSUFFICIENT_STOCK' || code === 'SIZE_REQUIRED' || code === 'SIZE_MISMATCH' || code === 'BUSINESS_RULE') {
    return msg || fallback;
  }
  if (code === 'CART_SCHEMA_MIGRATION_REQUIRED' || code === 'ORDER_SCHEMA_MIGRATION_REQUIRED') {
    return 'Online shopping cart is unavailable for this account role until a pending database update is applied. Please sign in with a linked retailer account or contact an administrator.';
  }
  if (
    code === 'INTERNAL_ERROR' ||
    /database error|sql|column |relation |pg_|postgres|wube_db/i.test(msg)
  ) {
    return fallback;
  }
  return msg || fallback;
}
