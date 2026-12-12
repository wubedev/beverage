import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInView } from '../../hooks/useInView';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { buildCategoryShowcase } from '../../utils/homeCatalogue';
import { getPrefetchHandlers } from '../../utils/navigationPrefetch';

export default function CategoryBento({
  categories = [],
  products = [],
  loading = false,
  error = '',
  onRetry,
}) {
  const { t } = useTranslation();
  const [ref, inView] = useInView({ threshold: 0.1 });
  const reduceMotion = useReducedMotion();
  const bentoItems = buildCategoryShowcase(categories, products);
  const prefetchProducts = getPrefetchHandlers('/products');
  const visible = inView || reduceMotion;

  return (
    <section
      id="categories-section"
      className="bf-below-fold py-20 sm:py-24 bg-slate-50/75 dark:bg-slate-950/75 backdrop-blur-[2px] relative overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="text-red-600 dark:text-red-400 font-semibold text-sm tracking-widest uppercase mb-2">
            {t('store.browseCategories', 'Wholesale Categories')}
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('store.browseCategoriesSub', 'Explore Wholesale Selections')}
          </h2>
          <p className="mt-4 text-slate-600 dark:text-slate-300 text-base sm:text-lg">
            {t('store.featuredSub', 'Wholesale distribution by Crate and Dozen. Select a category to view live pricing and current warehouse availability.')}
          </p>
        </div>

        {/* Layout-matching skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-8 min-h-[280px] md:min-h-[340px] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-8 animate-pulse flex flex-col justify-end">
              <div className="h-5 w-32 bg-slate-200 dark:bg-slate-800 rounded-full mb-3" />
              <div className="h-8 w-52 bg-slate-200 dark:bg-slate-800 rounded mb-2" />
              <div className="h-4 w-full max-w-md bg-slate-200 dark:bg-slate-800/80 rounded" />
            </div>
            <div className="md:col-span-4 md:row-span-2 min-h-[320px] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-8 animate-pulse flex flex-col justify-end">
              <div className="h-5 w-28 bg-slate-200 dark:bg-slate-800 rounded-full mb-3" />
              <div className="h-8 w-44 bg-slate-200 dark:bg-slate-800 rounded mb-2" />
              <div className="h-4 w-full bg-slate-200 dark:bg-slate-800/80 rounded" />
            </div>
            <div className="md:col-span-8 min-h-[280px] md:min-h-[320px] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-8 animate-pulse flex flex-col justify-end">
              <div className="h-5 w-32 bg-slate-200 dark:bg-slate-800 rounded-full mb-3" />
              <div className="h-8 w-52 bg-slate-200 dark:bg-slate-800 rounded mb-2" />
              <div className="h-4 w-full max-w-md bg-slate-200 dark:bg-slate-800/80 rounded" />
            </div>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-6 text-center max-w-lg mx-auto">
            <p className="text-red-700 dark:text-red-300 text-sm mb-3 font-medium">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                data-cursor="button"
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold min-h-[44px] keep-white"
              >
                {t('common.retry', 'Retry Loading Categories')}
              </button>
            )}
          </div>
        ) : bentoItems.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-10 text-center max-w-xl mx-auto">
            <p className="text-slate-700 dark:text-slate-300 text-base font-medium">
              {t('store.categoriesPreparing', 'Catalogue categories are being prepared.')}
            </p>
            <Link
              to="/products"
              viewTransition={!reduceMotion}
              {...prefetchProducts}
              data-cursor="button"
              className="mt-4 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold min-h-[44px] keep-white"
            >
              {t('store.openCatalogue', 'Open Products Catalogue')}
            </Link>
          </div>
        ) : (
          <div
            ref={ref}
            className={`grid grid-cols-1 md:grid-cols-12 gap-6 transition-[opacity,transform] duration-500 ease-out ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
            }`}
          >
            {bentoItems.map((item) => {
              const displayCat = item.category === 'Water'
                ? t('store.catWaterShort', 'Water')
                : item.category === 'Soft Drinks'
                  ? t('store.catSoftDrinksShort', 'Soft Drinks')
                  : item.category === 'Juice'
                    ? t('store.catJuiceShort', 'Juice')
                    : item.category;
              const displayBadge = item.unit === 'Crate'
                ? t('store.soldByCrate', 'Sold by Crate')
                : t('store.soldByDozen', 'Sold by Dozen');
              const displayCount = `${item.count} ${item.count === 1 ? t('stock.productSingular', 'Product') : t('common.products', 'Products')}`;
              const displayDesc = item.category === 'Water'
                ? t('store.catWaterDesc', 'Purified and mineral water varieties stocked across 0.25L, 0.5L, 1L, and 2L packs.')
                : item.category === 'Soft Drinks'
                  ? t('store.catSoftDrinksDesc', 'Popular carbonated beverages packaged and dispatched by the Crate.')
                  : item.category === 'Juice'
                    ? t('store.catJuiceDesc', 'Fruit juices and nectars distributed in Dozen packs across multiple bottle sizes.')
                    : item.description;

              return (
              <Link
                key={item.category}
                to={`/products?category=${encodeURIComponent(item.category)}`}
                viewTransition={!reduceMotion}
                {...prefetchProducts}
                data-cursor="link"
                data-cursor-accent={item.accent}
                data-cursor-label="Explore"
                className={`hero-keep-white group relative rounded-3xl overflow-hidden border border-slate-300 dark:border-slate-800/80 bg-slate-900 p-8 flex flex-col justify-end transition-[transform,border-color,box-shadow] duration-300 ease-out hover:-translate-y-1 ${item.colSpan} ${item.minHeight} ${item.glowColor}`}
              >
                <img
                  src={item.image}
                  alt={displayCat}
                  width={640}
                  height={480}
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-55 group-hover:opacity-70 group-hover:scale-105 transition-[transform,opacity] duration-500 ease-out"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-transparent" />

                <div className="relative z-10">
                  <div className="flex flex-wrap items-center gap-2.5 mb-3">
                    <span className={`keep-white text-xs uppercase font-bold tracking-wider px-3 py-1 rounded-full border ${item.badgeClass} backdrop-blur-md`}>
                      {displayBadge}
                    </span>
                    <span className="keep-white text-xs font-semibold text-slate-100 bg-slate-950/80 px-2.5 py-1 rounded-full border border-white/15">
                      {displayCount}
                    </span>
                  </div>

                  <h3 className="text-2xl sm:text-3xl font-extrabold text-white mb-2">
                    {displayCat}
                  </h3>
                  <p className="text-sm text-slate-200 max-w-md line-clamp-2 mb-4 font-normal">
                    {displayDesc}
                  </p>

                  <div className="flex items-center gap-2 text-sm font-semibold text-white group-hover:translate-x-1 transition-transform duration-300">
                    <span>{t('store.browseCategory', { category: displayCat, defaultValue: `Browse ${displayCat}` })}</span>
                    <span aria-hidden="true">&rarr;</span>
                  </div>
                </div>
              </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
