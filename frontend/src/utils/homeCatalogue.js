import { CATEGORY_META, getCategoryFallbackImage } from './productImages.js';

const SIZE_PREFERENCE = { '1L': 0, '0.5L': 1, '2L': 2, '0.25L': 3 };

/**
 * Selects real featured products from active database rows.
 * Groups Water/Juice size variants to highlight distinct products first,
 * prioritizes in-stock items, and preserves genuine prices and units.
 */
export function buildFeaturedProducts(products, limit = 8) {
  if (!Array.isArray(products) || products.length === 0) return [];

  const active = products.filter((p) => p && p.is_active !== false);
  const grouped = new Map();

  for (const p of active) {
    const category = p.category_name || p.category || 'Uncategorized';
    const brand = p.brand_name || p.brand || '';
    const unit = p.unit || (category === 'Soft Drinks' ? 'Crate' : 'Dozen');
    const rawPrice = Number(p.unit_price ?? p.price);
    const price = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
    const stock = Number(p.available_stock ?? p.stock_quantity ?? 0);
    const inStock = Boolean(p.in_stock) || stock > 0;
    const groupKey = `${category}::${brand}::${p.name}`.toLowerCase();

    const candidate = {
      product_id: p.product_id,
      name: p.name,
      brand,
      category,
      unit,
      size: category === 'Soft Drinks' ? null : (p.size || null),
      price,
      available_stock: stock,
      in_stock: inStock,
      availability_status: p.availability_status || (inStock ? 'In Stock' : 'Out of Stock'),
      image_url: p.image_url || null,
      description: p.description || '',
    };

    const existing = grouped.get(groupKey);
    if (!existing) {
      grouped.set(groupKey, candidate);
      continue;
    }

    // Prefer in-stock, priced, and popular bottle size (1L -> 0.5L)
    const candScore =
      (candidate.in_stock ? 100 : 0) +
      (candidate.price !== null ? 20 : 0) -
      (SIZE_PREFERENCE[candidate.size] ?? 5);
    const existScore =
      (existing.in_stock ? 100 : 0) +
      (existing.price !== null ? 20 : 0) -
      (SIZE_PREFERENCE[existing.size] ?? 5);

    if (candScore > existScore) {
      grouped.set(groupKey, candidate);
    }
  }

  return Array.from(grouped.values())
    .sort((a, b) => {
      if (a.in_stock !== b.in_stock) return a.in_stock ? -1 : 1;
      if ((a.price !== null) !== (b.price !== null)) return a.price !== null ? -1 : 1;
      return String(a.name).localeCompare(String(b.name));
    })
    .slice(0, limit);
}

const DEFAULT_CATEGORY_DESCRIPTIONS = {
  Water: 'Purified and mineral water varieties stocked across 0.25L, 0.5L, 1L, and 2L packs.',
  'Soft Drinks': 'Popular carbonated beverages packaged and dispatched by the Crate.',
  Juice: 'Fruit juices and nectars distributed in Dozen packs across multiple bottle sizes.',
};

const BENTO_STYLES = {
  Water: {
    title: 'Spring & Bottled Water',
    badge: 'Sold by Dozen',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    glowColor: 'hover:shadow-[0_0_40px_rgba(14,165,233,0.3)] hover:border-sky-500/50',
    colSpan: 'md:col-span-8 md:row-span-1',
    minHeight: 'min-h-[280px] md:min-h-[340px]',
  },
  'Soft Drinks': {
    title: 'Carbonated Soft Drinks',
    badge: 'Sold by Crate',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/30',
    glowColor: 'hover:shadow-[0_0_40px_rgba(239,68,68,0.3)] hover:border-red-500/50',
    colSpan: 'md:col-span-4 md:row-span-2',
    minHeight: 'min-h-[320px] md:min-h-full',
  },
  Juice: {
    title: 'Tropical & Pure Juices',
    badge: 'Sold by Dozen',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    glowColor: 'hover:shadow-[0_0_40px_rgba(245,158,11,0.3)] hover:border-amber-500/50',
    colSpan: 'md:col-span-8 md:row-span-1',
    minHeight: 'min-h-[280px] md:min-h-[320px]',
  },
};

/**
 * Builds Bento category cards strictly from live active categories & products.
 */
export function buildCategoryShowcase(categories, products) {
  if (!Array.isArray(categories) || categories.length === 0) return [];

  const counts = new Map();
  if (Array.isArray(products)) {
    for (const p of products) {
      if (!p || p.is_active === false) continue;
      const catName = p.category_name || p.category;
      if (!catName) continue;
      counts.set(catName, (counts.get(catName) || 0) + 1);
    }
  }

  return categories
    .filter((c) => c && c.is_active !== false)
    .map((c) => {
      const meta = CATEGORY_META[c.name] || {};
      const style = BENTO_STYLES[c.name] || {
        title: c.name,
        badge: `Sold by ${c.category_unit || 'Unit'}`,
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
        glowColor: 'hover:shadow-[0_0_40px_rgba(16,185,129,0.25)] hover:border-emerald-500/50',
        colSpan: 'md:col-span-6 md:row-span-1',
        minHeight: 'min-h-[260px]',
      };
      const count = counts.get(c.name) || 0;
      const unitLabel = c.category_unit || (c.name === 'Soft Drinks' ? 'Crate' : 'Dozen');
      return {
        category_id: c.category_id,
        category: c.name,
        name: style.title,
        unit: unitLabel,
        count,
        countLabel: `${count} ${count === 1 ? 'Product' : 'Products'}`,
        description:
          c.description ||
          DEFAULT_CATEGORY_DESCRIPTIONS[c.name] ||
          `Active wholesale selection packaged and priced per ${unitLabel}.`,
        image: meta.image || getCategoryFallbackImage(),
        accent: meta.accent || '#ef4444',
        badge: `Sold by ${unitLabel}`,
        badgeClass: style.badgeClass,
        glowColor: style.glowColor,
        colSpan: style.colSpan,
        minHeight: style.minHeight,
      };
    });
}
