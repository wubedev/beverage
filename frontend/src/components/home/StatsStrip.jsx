import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useInView } from '../../hooks/useInView';
import { useReducedMotion } from '../../hooks/useReducedMotion';

function StatCounter({ target, suffix, inView, reduceMotion }) {
  const [count, setCount] = useState(() => (reduceMotion ? target : 0));

  useEffect(() => {
    if (reduceMotion) {
      setCount(target);
      return undefined;
    }
    if (!inView) return undefined;

    let current = 0;
    const steps = 28;
    const stepTime = 36;
    const increment = Math.max(1, target / steps);

    const timer = setInterval(() => {
      current += increment;
      if (current >= target) {
        setCount(target);
        clearInterval(timer);
      } else {
        setCount(Math.floor(current));
      }
    }, stepTime);

    return () => clearInterval(timer);
  }, [inView, target, reduceMotion]);

  return (
    <span className="text-4xl sm:text-5xl lg:text-6xl font-black text-slate-900 dark:text-white tracking-tight">
      {Number(count || 0).toLocaleString('en-US')}
      {suffix && <span className="text-red-600 dark:text-red-500 font-extrabold ml-0.5">{suffix}</span>}
    </span>
  );
}

export default function StatsStrip({ categoryCount = 0, productCount = 0 }) {
  const { t } = useTranslation();
  const [ref, inView] = useInView({ threshold: 0.2 });
  const reduceMotion = useReducedMotion();

  const stats = [
    {
      isNumeric: true,
      target: categoryCount > 0 ? categoryCount : 3,
      suffix: '',
      label: t('store.browseCategories', 'Wholesale Categories'),
      sub: t('store.browseCategoriesSub', 'Water, Soft Drinks & Juice'),
    },
    productCount > 0
      ? {
          isNumeric: true,
          target: productCount,
          suffix: '',
          label: t('products.title', 'Catalogue Products'),
          sub: t('store.productsPageSub', 'Live database availability'),
        }
      : {
          isNumeric: false,
          display: 'FEFO',
          label: t('store.feature1Title', 'Freshness Guarantee'),
          sub: t('store.feature1Desc', 'Batch expiry protection'),
        },
    {
      isNumeric: true,
      target: 10,
      suffix: '',
      label: t('deliveries.ratesTitle', 'Qebele Delivery Zones'),
      sub: t('navigation.hubLocation', 'Dispatched from Qebele 02'),
    },
    {
      isNumeric: false,
      display: t('store.monSatShort', 'Mon–Sat'),
      label: t('store.businessHours', 'Dispatch Hours'),
      sub: t('store.hoursWeekday', '8:00 AM – 6:00 PM EAT'),
    },
  ];

  return (
    <section className="bf-below-fold py-16 sm:py-20 bg-slate-100/80 dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800/80 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div
          ref={ref}
          className="grid grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-8 text-center"
        >
          {stats.map((stat) => (
            <div key={stat.label} className="bf-glass-panel rounded-2xl border p-5 sm:p-6 flex flex-col items-center justify-center shadow-sm">
              {stat.isNumeric ? (
                <StatCounter
                  target={stat.target}
                  suffix={stat.suffix}
                  inView={inView}
                  reduceMotion={reduceMotion}
                />
              ) : (
                <span className="text-3xl sm:text-4xl lg:text-5xl font-black text-slate-900 dark:text-white tracking-tight">
                  {stat.display}
                </span>
              )}
              <span className="mt-3 text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100">
                {stat.label}
              </span>
              <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                {stat.sub}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
