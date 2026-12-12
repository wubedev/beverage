import { useState, useEffect, useRef, useMemo, memo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CATEGORY_META, getProductImage, handleProductImageError } from '../../utils/productImages';
import { buildFeaturedProducts } from '../../utils/homeCatalogue';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getPrefetchHandlers } from '../../utils/navigationPrefetch';

const FeaturedItemCard = memo(function FeaturedItemCard({ item, visibleCount, reduceMotion, t }) {
  const meta = CATEGORY_META[item.category] || CATEGORY_META['Soft Drinks'];
  const image = getProductImage(item.name, item.category, item.image_url, item.brand);
  const prefetchProducts = getPrefetchHandlers('/products');
  const unitPhrase = item.unit === 'Crate'
    ? t('store.perCrate', 'per Crate')
    : t('store.perDozen', 'per Dozen');
  const unitName = item.unit === 'Crate'
    ? t('store.unitCrate', 'Crate')
    : t('store.unitDozen', 'Dozen');
  const displayCat = item.category === 'Water'
    ? t('store.catWaterShort', 'Water')
    : item.category === 'Soft Drinks'
      ? t('store.catSoftDrinksShort', 'Soft Drinks')
      : item.category === 'Juice'
        ? t('store.catJuiceShort', 'Juice')
        : item.category;
  const stockText = item.availability_status === 'Out of Stock' || !item.in_stock
    ? t('store.outOfStock', 'Out of Stock')
    : item.availability_status === 'Limited Availability'
      ? t('store.lowStock', 'Limited Availability')
      : t('store.inStock', 'In Stock');

  return (
    <div style={{ flex: `0 0 ${100 / visibleCount}%` }} className="px-3">
      <div
        data-cursor="product"
        data-cursor-accent={meta.accent}
        className="group bf-glass-panel rounded-2xl border p-5 flex flex-col justify-between h-full transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-1.5 hover:shadow-2xl"
      >
        <div>
          <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 mb-4 flex items-center justify-center p-2">
            <div
              aria-hidden="true"
              style={{ backgroundColor: `${meta.accent}33` }}
              className="absolute inset-6 rounded-full blur-2xl pointer-events-none group-hover:scale-110 transition-transform duration-500"
            />
            <img
              src={image}
              alt={`${item.name}${item.size ? ` (${item.size})` : ''}`}
              width={400}
              height={400}
              onError={(e) => handleProductImageError(e, item.category)}
              loading="lazy"
              decoding="async"
              className="relative z-10 w-full h-full object-cover rounded-lg object-center group-hover:scale-105 transition-transform duration-500 drop-shadow-md"
            />
            <span className="hero-keep-white keep-white absolute top-3 left-3 z-20 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-950/85 text-white border border-white/15 backdrop-blur-md">
              {item.brand || displayCat}
            </span>
            {item.size && (
              <span className="keep-white absolute top-3 right-3 z-20 text-[11px] font-bold px-2.5 py-1 rounded-full bg-red-600/95 text-white">
                {item.size}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
            <span>{displayCat}</span>
            <span className={`font-semibold ${item.in_stock ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {stockText}
            </span>
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors">
            {item.name}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
            {item.description || t('store.wholesaleUnitDesc', 'Distributed in wholesale {{unit}} packaging.', { unit: unitName })}
          </p>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] text-slate-600 dark:text-slate-400 block uppercase font-semibold">
              {unitPhrase}
            </span>
            <span className="text-base font-extrabold text-slate-900 dark:text-white">
              {item.price !== null ? `${item.price.toFixed(2)} ${t('common.etb', 'ETB')}` : t('store.contactForPrice', 'Contact for Price')}
            </span>
          </div>
          <Link
            to={`/products?category=${encodeURIComponent(item.category)}`}
            viewTransition={!reduceMotion}
            {...prefetchProducts}
            data-cursor="button"
            data-cursor-accent={meta.accent}
            data-cursor-label="Order"
            className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white keep-white text-xs font-bold transition-colors shadow-md shadow-red-600/20 min-h-[44px] inline-flex items-center"
          >
            {t('store.orderUnit', 'Order {{unit}}', { unit: unitName })}
          </Link>
        </div>
      </div>
    </div>
  );
});

export default function FeaturedCarousel({
  products = [],
  loading = false,
  error = '',
  onRetry,
}) {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [visibleCount, setVisibleCount] = useState(3);
  const timerRef = useRef(null);
  const reduceMotion = useReducedMotion();

  const items = useMemo(() => buildFeaturedProducts(products, 8), [products]);

  useEffect(() => {
    const updateCount = () => {
      const width = window.innerWidth;
      if (width < 640) setVisibleCount(1);
      else if (width < 1024) setVisibleCount(2);
      else setVisibleCount(3);
    };
    updateCount();
    window.addEventListener('resize', updateCount, { passive: true });
    return () => window.removeEventListener('resize', updateCount);
  }, []);

  const maxIndex = Math.max(0, items.length - visibleCount);

  useEffect(() => {
    setCurrentIndex((prev) => Math.min(prev, maxIndex));
  }, [maxIndex]);

  const nextSlide = () => setCurrentIndex((prev) => (prev >= maxIndex ? 0 : prev + 1));
  const prevSlide = () => setCurrentIndex((prev) => (prev <= 0 ? maxIndex : prev - 1));

  useEffect(() => {
    if (isPaused || reduceMotion || maxIndex === 0) return undefined;
    timerRef.current = setInterval(nextSlide, 5500);
    return () => clearInterval(timerRef.current);
  }, [isPaused, reduceMotion, maxIndex]);

  return (
    <section className="bf-below-fold py-20 sm:py-24 bg-slate-100/70 dark:bg-slate-900/55 border-y border-slate-200 dark:border-slate-800/60 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-12 gap-4">
          <div>
            <p className="text-red-600 dark:text-red-400 font-semibold text-sm tracking-widest uppercase mb-2">
              {t('store.productsPageTitle', 'Live Warehouse Catalogue')}
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {t('store.featuredTitle', 'Featured Products')}
            </h2>
            <p className="mt-2 text-slate-600 dark:text-slate-300 text-sm sm:text-base">
              {t('store.featuredSub', 'Real wholesale inventory from Qebele 02 warehouse — priced accurately by Crate or Dozen.')}
            </p>
          </div>

          {items.length > visibleCount && (
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={prevSlide}
                aria-label={t('store.previousSlide', 'Previous slide')}
                data-cursor="button"
                data-cursor-accent="#ef4444"
                className="w-11 h-11 rounded-full bf-glass-panel border text-slate-900 dark:text-white flex items-center justify-center hover:scale-105 transition-transform"
              >
                ←
              </button>
              <button
                type="button"
                onClick={nextSlide}
                aria-label={t('store.nextSlide', 'Next slide')}
                data-cursor="button"
                data-cursor-accent="#ef4444"
                className="w-11 h-11 rounded-full bf-glass-panel border text-slate-900 dark:text-white flex items-center justify-center hover:scale-105 transition-transform"
              >
                →
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="rounded-2xl bf-glass-panel border p-5 animate-pulse">
                <div className="w-full aspect-square rounded-xl bg-slate-200 dark:bg-slate-800 mb-4" />
                <div className="h-4 w-24 bg-slate-200 dark:bg-slate-800 rounded mb-2" />
                <div className="h-6 w-44 bg-slate-200 dark:bg-slate-800 rounded mb-3" />
                <div className="h-11 w-full bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-8 text-center max-w-lg mx-auto">
            <p className="text-red-700 dark:text-red-300 text-sm mb-4 font-medium">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                data-cursor="button"
                className="px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white keep-white text-sm font-semibold min-h-[44px]"
              >
                {t('store.retryLoading', 'Retry Loading Products')}
              </button>
            )}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl bf-glass-panel border p-10 text-center max-w-xl mx-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
              {t('store.productsComingSoon', 'Products coming soon')}
            </h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm mb-5">
              {t('store.productsComingSoonSub', 'Our wholesale catalogue is currently being stocked. Check back shortly or visit the Products page.')}
            </p>
            <Link
              to="/products"
              viewTransition={!reduceMotion}
              data-cursor="button"
              className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white keep-white text-sm font-bold min-h-[44px]"
            >
              {t('store.browseProducts', 'Browse Products')}
            </Link>
          </div>
        ) : (
          <>
            <div
              className="overflow-hidden"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
            >
              <div
                className={`flex ${reduceMotion ? '' : 'transition-transform duration-500 ease-out'}`}
                style={{ transform: `translateX(-${currentIndex * (100 / visibleCount)}%)` }}
              >
                {items.map((item) => (
                  <FeaturedItemCard
                    key={item.product_id}
                    item={item}
                    visibleCount={visibleCount}
                    reduceMotion={reduceMotion}
                    t={t}
                  />
                ))}
              </div>
            </div>

            {maxIndex > 0 && (
              <div className="flex items-center justify-center gap-2 mt-8">
                {Array.from({ length: maxIndex + 1 }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={t('store.goToSlide', { number: idx + 1, defaultValue: `Go to slide ${idx + 1}` })}
                    className={`h-2.5 rounded-full transition-all duration-300 ${
                      currentIndex === idx ? 'w-8 bg-red-500' : 'w-2.5 bg-slate-400 dark:bg-slate-700 hover:bg-slate-500'
                    }`}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
