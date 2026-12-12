import { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getProductImage, CATEGORY_META, handleProductImageError } from '../../utils/productImages';
import { useInView } from '../../hooks/useInView';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const TILT_ACCENT = {
  Water: '#06b6d4',
  'Soft Drinks': '#ef4444',
  Juice: '#f59e0b',
};

const ProductCard = memo(function ProductCard({
  product,
  index = 0,
  onQuickOrder,
  onAddToCart,
  isAdding = false,
}) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const [inViewRef, inView] = useInView({ threshold: 0.08, once: true });
  const cardRef = useRef(null);
  const spotlightRef = useRef(null);
  const boundsRef = useRef(null);

  const meta = CATEGORY_META[product.category] || CATEGORY_META['Soft Drinks'];
  const accent = TILT_ACCENT[product.category] || meta.accent || '#ef4444';
  const image = getProductImage(product.name, product.category, product.image_url, product.brand);

  // Size chips shown only when category requires size
  const showSizes = product.requires_size !== undefined
    ? Boolean(product.requires_size)
    : (product.category === 'Water' || product.category === 'Juice');

  const availableSizes = showSizes
    ? (product.sizes && product.sizes.length > 0 ? product.sizes : [])
    : [];
  const unitLabel = product.unit || (product.category === 'Soft Drinks' ? 'Crate' : 'Dozen');
  const unitPhrase = unitLabel === 'Crate'
    ? t('store.perCrate', 'per Crate')
    : t('store.perDozen', 'per Dozen');
  const hasPrice = Boolean(product.price && Number(product.price) > 0);
  const availabilityStatus = product.availability_status || (product.in_stock ? 'In Stock' : 'Out of Stock');
  const outOfStock = availabilityStatus === 'Out of Stock' || product.in_stock === false;

  const badgeStyle =
    availabilityStatus === 'Out of Stock'
      ? 'bg-red-50/95 text-red-800 border-red-300 dark:bg-red-950/90 dark:text-red-200 dark:border-red-700/70'
      : availabilityStatus === 'Limited Availability'
      ? 'bg-amber-50/95 text-amber-900 border-amber-300 dark:bg-amber-950/90 dark:text-amber-200 dark:border-amber-700/70'
      : 'bg-emerald-50/95 text-emerald-800 border-emerald-300 dark:bg-emerald-950/90 dark:text-emerald-200 dark:border-emerald-700/70';

  const setCombinedRef = (node) => {
    cardRef.current = node;
    inViewRef.current = node;
  };

  const handlePointerEnter = (e) => {
    if (reduceMotion || e.pointerType !== 'mouse' || !cardRef.current) return;
    boundsRef.current = cardRef.current.getBoundingClientRect();
    if (spotlightRef.current) spotlightRef.current.style.opacity = '1';
  };

  const handlePointerMove = (e) => {
    if (reduceMotion || e.pointerType !== 'mouse' || !cardRef.current || !boundsRef.current) return;
    const { left, top, width, height } = boundsRef.current;
    if (!width || !height) return;
    const relX = Math.max(0, Math.min(1, (e.clientX - left) / width));
    const relY = Math.max(0, Math.min(1, (e.clientY - top) / height));

    const rotY = ((relX - 0.5) * 7).toFixed(2);
    const rotX = ((0.5 - relY) * 7).toFixed(2);
    cardRef.current.style.transform = `perspective(820px) rotateX(${rotX}deg) rotateY(${rotY}deg) translate3d(0, -4px, 0)`;

    if (spotlightRef.current) {
      spotlightRef.current.style.setProperty('--mx', `${(relX * 100).toFixed(1)}%`);
      spotlightRef.current.style.setProperty('--my', `${(relY * 100).toFixed(1)}%`);
    }
  };

  const handlePointerLeave = () => {
    boundsRef.current = null;
    if (cardRef.current) cardRef.current.style.transform = '';
    if (spotlightRef.current) spotlightRef.current.style.opacity = '0';
  };

  const revealed = inView || reduceMotion;

  return (
    <article
      ref={setCombinedRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      data-cursor="product"
      data-cursor-accent={accent}
      style={{
        animationDelay: reduceMotion ? undefined : `${Math.min(index, 7) * 45}ms`,
        opacity: revealed ? undefined : 0,
      }}
      className={`group relative overflow-hidden rounded-2xl bf-glass-panel border p-5 flex flex-col justify-between transition-[border-color,box-shadow,transform] duration-200 ease-out hover:border-slate-300 dark:hover:border-white/25 hover:shadow-2xl ${
        revealed && !reduceMotion ? 'bf-card-drop-in' : ''
      }`}
    >
      {/* Pointer-follow cursor spotlight (fine pointers only, opacity toggled via ref) */}
      <div
        ref={spotlightRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          background: `radial-gradient(240px circle at var(--mx, 50%) var(--my, 35%), ${accent}24, transparent 72%)`,
        }}
        className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-200 hidden md:block"
      />

      <div className="relative z-10">
        {/* Product Image Floating Over Category-Tinted Glow */}
        <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-slate-100/90 dark:bg-slate-950/90 mb-4 flex items-center justify-center p-2">
          <div
            aria-hidden="true"
            style={{ backgroundColor: `${accent}36` }}
            className="absolute inset-5 rounded-full blur-2xl pointer-events-none group-hover:scale-110 transition-transform duration-500"
          />
          <img
            src={image}
            alt={product.name}
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => handleProductImageError(e, product.category)}
            className="relative z-10 w-full h-full object-cover object-center rounded-lg group-hover:scale-105 transition-transform duration-500 ease-out drop-shadow-md"
          />

          {/* Category Badge */}
          <span
            className={`absolute top-3 left-3 z-20 text-[11px] font-bold px-2.5 py-1 rounded-full border backdrop-blur-md ${meta.badgeClass}`}
          >
            {product.category}
          </span>

          {/* Customer-Safe Stock Status Badge */}
          <span
            className={`absolute top-3 right-3 z-20 text-[10px] font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-md ${badgeStyle}`}
          >
            {availabilityStatus === 'Out of Stock'
              ? t('store.outOfStock', 'Out of Stock')
              : availabilityStatus === 'Limited Availability'
                ? t('store.lowStock', 'Limited Availability')
                : t('store.inStock', 'In Stock')}
          </span>
        </div>

        {/* Brand */}
        {product.brand && (
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider block mb-1">
            {product.brand}
          </span>
        )}

        {/* Product Name */}
        <h3 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors line-clamp-1">
          {product.name}
        </h3>

        {/* Size Chips: ONLY for Water and Juice, COMPLETELY HIDDEN for Soft Drinks */}
        {showSizes && availableSizes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {availableSizes.map((sz) => (
              <span
                key={sz}
                className="text-[10px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 px-2 py-0.5 rounded-md"
              >
                {sz}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Pricing & CTA */}
      <div className="relative z-10 mt-5 pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span className="text-[11px] text-slate-600 dark:text-slate-400 block font-semibold">
              {unitPhrase}
            </span>
            <span className="text-base font-extrabold text-slate-900 dark:text-white">
              {hasPrice ? `${product.price} ${t('common.etb', 'ETB')}` : t('common.none', 'Price Not Set')}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onAddToCart && onAddToCart(product)}
            disabled={outOfStock || !hasPrice || isAdding}
            data-cursor="button"
            data-cursor-accent={accent}
            data-cursor-label="Add"
            className="px-3 py-2.5 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-900 dark:text-white text-xs font-semibold transition-all active:scale-95"
          >
            {isAdding ? t('common.loading', 'Adding...') : t('store.addToCart', 'Add to Cart')}
          </button>

          <button
            type="button"
            onClick={() => onQuickOrder && onQuickOrder(product)}
            disabled={outOfStock || !hasPrice || isAdding}
            data-cursor="button"
            data-cursor-accent={accent}
            data-cursor-label="Order"
            className="px-3 py-2.5 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-600 dark:disabled:text-slate-400 disabled:cursor-not-allowed text-white text-xs font-bold transition-all shadow-md shadow-red-600/20 active:scale-95 keep-white"
          >
            {isAdding ? t('common.loading', 'Wait...') : outOfStock ? t('store.outOfStock', 'Out of Stock') : !hasPrice ? t('common.none', 'Unavailable') : t('store.buyNow', 'Buy Now')}
          </button>
        </div>
      </div>
    </article>
  );
});

export default ProductCard;
