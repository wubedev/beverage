/**
 * Pure filtering helpers for the Admin Product Catalogue (/admin/products).
 */

/**
 * Parse a price filter string into a non-negative finite number, or null if empty/invalid.
 */
export function parsePriceInput(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

/**
 * Extract numeric selling price for a product row (preferring unit_price, falling back to price).
 */
export function getProductSellingPrice(product) {
  const val = Number(product?.unit_price ?? product?.price ?? 0);
  return Number.isFinite(val) ? val : 0;
}

/**
 * Filter product list by brand, free-text search, and selling price (exact or min/max range).
 */
export function filterAdminProducts(
  products = [],
  { search = '', brandFilter = 'All', exactPrice = '', minPrice = '', maxPrice = '' } = {}
) {
  if (!Array.isArray(products)) return [];

  const exactNum = parsePriceInput(exactPrice);
  const minNum = parsePriceInput(minPrice);
  const maxNum = parsePriceInput(maxPrice);

  if (exactNum === null && minNum !== null && maxNum !== null && minNum > maxNum) {
    return [];
  }

  const q = String(search || '').trim().toLowerCase();

  return products.filter((p) => {
    const brandLabel = String(p.brand_name || p.brand || '');
    if (brandFilter && brandFilter !== 'All' && brandLabel !== brandFilter) {
      return false;
    }

    if (q) {
      const haystack = [
        p.name,
        brandLabel,
        p.category_name || p.category,
        p.size,
        p.description,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }

    const sellingPrice = getProductSellingPrice(p);

    if (exactNum !== null) {
      return Math.round(sellingPrice * 100) === Math.round(exactNum * 100);
    }

    if (minNum !== null && sellingPrice < minNum - 0.005) {
      return false;
    }
    if (maxNum !== null && sellingPrice > maxNum + 0.005) {
      return false;
    }

    return true;
  });
}
