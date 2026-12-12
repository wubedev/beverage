import { normalizeDriveUrl, extractDriveFileId } from './driveImage.js';

/**
 * Maps BeveraFlow categories, brands, and products to served assets
 * under frontend/public/assets/... (Vite publicDir -> /assets/...).
 */

export const HERO_VIDEO = '/assets/videos/hero-bg.mp4';
export const HERO_POSTER = '/assets/images/hero/hero-drinks.jpg';

export const CATEGORY_META = {
  Water: {
    name: 'Water',
    image: '/assets/images/products/Dega water.jpg',
    accent: '#0ea5e9',
    badgeClass: 'bg-white/90 text-sky-800 border border-sky-300 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/30',
    hoverGlow: 'hover:shadow-[0_0_35px_rgba(14,165,233,0.35)]',
    tagline: 'Pure natural springs & bottled drinking water',
  },
  'Soft Drinks': {
    name: 'Soft Drinks',
    image: '/assets/images/products/Coca-Cola.jpg',
    accent: '#ef4444',
    badgeClass: 'bg-white/90 text-red-800 border border-red-300 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30',
    hoverGlow: 'hover:shadow-[0_0_35px_rgba(239,68,68,0.35)]',
    tagline: 'Refreshing carbonated beverages sold by Crate',
  },
  Juice: {
    name: 'Juice',
    image: '/assets/images/products/Alang.png',
    accent: '#f59e0b',
    badgeClass: 'bg-white/90 text-amber-800 border border-amber-300 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30',
    hoverGlow: 'hover:shadow-[0_0_35px_rgba(245,158,11,0.35)]',
    tagline: 'Fruit juices & nectars sold by Dozen',
  },
};

function normalizeKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/^[\s\-_]+/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Verified 13 product assets copied from frontend/assets/images/products/
const SOFT_DRINK_IMAGE_MAP = {
  apple: '/assets/images/products/Apple mirinda.jpg',
  'apple mirinda': '/assets/images/products/Apple mirinda.jpg',
  'mirinda apple': '/assets/images/products/Apple mirinda.jpg',
  '7up': '/assets/images/products/7Up.jpg',
  'mirinda 7up': '/assets/images/products/7Up.jpg',
  pepsi: '/assets/images/products/pepsi.jpg',
  'pepsi cola': '/assets/images/products/pepsi.jpg',
  'mirinda pepsi': '/assets/images/products/pepsi.jpg',
  'mirinda orange': '/assets/images/products/- Mirinda Orange.jpg',
  'fanta ananas': '/assets/images/products/Fanta Ananas.jpg',
  'fanta pineapple': '/assets/images/products/Fanta Ananas.jpg',
  'coca fanta ananas': '/assets/images/products/Fanta Ananas.jpg',
  'fanta orange': '/assets/images/products/Fanta Orange.jpg',
  'coca fanta orange': '/assets/images/products/Fanta Orange.jpg',
  sprite: '/assets/images/products/Sprite.jpg',
  'coca sprite': '/assets/images/products/Sprite.jpg',
  'coca cola': '/assets/images/products/Coca-Cola.jpg',
  coca: '/assets/images/products/Coca-Cola.jpg',
  coke: '/assets/images/products/Coca-Cola.jpg',
};

const BRAND_IMAGE_MAP = {
  Water: {
    dega: '/assets/images/products/Dega water.jpg',
    'dega water': '/assets/images/products/Dega water.jpg',
    one: '/assets/images/products/one water.jpg',
    'one water': '/assets/images/products/one water.jpg',
    delta: '/assets/images/products/Delta water.png',
    'delta water': '/assets/images/products/Delta water.png',
  },
  Juice: {
    alang: '/assets/images/products/Alang.png',
    kk: '/assets/images/products/KK.png',
  },
};

const NEUTRAL_BEVERAGE_PLACEHOLDER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" fill="none">' +
      '<rect width="240" height="240" rx="20" fill="#0f172a"/>' +
      '<rect x="92" y="54" width="56" height="132" rx="14" stroke="#475569" stroke-width="6" fill="#1e293b"/>' +
      '<rect x="104" y="38" width="32" height="16" rx="4" fill="#475569"/>' +
      '<path d="M98 118h44v44a8 8 0 0 1-8 8h-28a8 8 0 0 1-8-8v-44z" fill="#334155"/>' +
      '<text x="120" y="212" text-anchor="middle" fill="#94a3b8" font-family="Arial,sans-serif" font-size="13" font-weight="bold">BEVERAFLOW</text>' +
    '</svg>'
  );

export function getCategoryFallbackImage() {
  return NEUTRAL_BEVERAGE_PLACEHOLDER;
}

export function handleProductImageError(event) {
  const img = event?.currentTarget;
  if (!img) return;
  const driveId = extractDriveFileId(img.src);
  if (driveId && img.dataset.driveAltTried !== '1') {
    img.dataset.driveAltTried = '1';
    img.src = `https://lh3.googleusercontent.com/d/${driveId}=w1000`;
    return;
  }
  if (img.dataset.fallbackApplied === '1') return;
  img.dataset.fallbackApplied = '1';
  img.src = NEUTRAL_BEVERAGE_PLACEHOLDER;
}

/**
 * Resolves a product image URL safely with backward compatibility for 3-arg callers.
 * Precedence:
 * 1. Valid customImageUrl from DB (normalized)
 * 2. Exact/normalized Soft Drinks match on productName / brandName+productName
 * 3. Exact/normalized Water or Juice brand match (all sizes share brand visual)
 * 4. Category fallback -> HERO_POSTER
 */
export function getProductImage(productName, category, customImageUrl = null, brandName = '') {
  if (customImageUrl && typeof customImageUrl === 'string' && customImageUrl.trim()) {
    return normalizeDriveUrl(customImageUrl.trim());
  }

  const normProduct = normalizeKey(productName);
  const normBrand = normalizeKey(brandName);
  const normCombined = normalizeKey(`${brandName} ${productName}`);

  // Water & Juice map reliably by brand_name (and tolerate productName containing brand)
  if (category && BRAND_IMAGE_MAP[category]) {
    const brandMap = BRAND_IMAGE_MAP[category];
    if (normBrand && brandMap[normBrand]) return brandMap[normBrand];
    if (normProduct && brandMap[normProduct]) return brandMap[normProduct];
    for (const [key, path] of Object.entries(brandMap)) {
      if (normBrand.includes(key) || normProduct.includes(key)) {
        return path;
      }
    }
  }

  // Soft Drinks (or unknown category): match product or brand+product
  if (normProduct && SOFT_DRINK_IMAGE_MAP[normProduct]) {
    return SOFT_DRINK_IMAGE_MAP[normProduct];
  }
  if (normCombined && SOFT_DRINK_IMAGE_MAP[normCombined]) {
    return SOFT_DRINK_IMAGE_MAP[normCombined];
  }

  // Fallback check across Water/Juice brands if category wasn't passed
  for (const brandMap of Object.values(BRAND_IMAGE_MAP)) {
    if (normBrand && brandMap[normBrand]) return brandMap[normBrand];
    if (normProduct && brandMap[normProduct]) return brandMap[normProduct];
  }

  // Safe partial match for known soft drinks names (only when product name contains the full known flavor key)
  for (const [key, path] of Object.entries(SOFT_DRINK_IMAGE_MAP)) {
    if (normProduct && key.length >= 4 && normProduct.includes(key)) {
      return path;
    }
  }

  return NEUTRAL_BEVERAGE_PLACEHOLDER;
}
