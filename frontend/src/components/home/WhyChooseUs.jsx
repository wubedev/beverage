import { useTranslation } from 'react-i18next';
import { useInView } from '../../hooks/useInView';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const FEATURES = [
  {
    icon: '⚡',
    titleKey: 'store.feature1Title',
    title: 'Guaranteed FEFO Freshness',
    descKey: 'store.feature1Desc',
    description: 'First-Expiry, First-Out batch tracking ensures zero expired inventory is dispatched to your shelves.',
    accent: '#ef4444',
  },
  {
    icon: '🚚',
    titleKey: 'store.feature2Title',
    title: 'Qebele-Based Delivery',
    descKey: 'store.feature2Desc',
    description: 'Clear delivery rates from Qebele 02 warehouse to Qebele zones 01–10, plus free warehouse pickup.',
    accent: '#06b6d4',
  },
  {
    icon: '💳',
    titleKey: 'store.feature3Title',
    title: 'Chapa & B2B Credit Terms',
    descKey: 'store.feature3Desc',
    description: 'Pay online securely via Chapa or order under approved retail partner credit limits.',
    accent: '#f59e0b',
  },
  {
    icon: '🤝',
    titleKey: 'store.feature4Title',
    title: 'Direct Beverage Sourcing',
    descKey: 'store.feature4Desc',
    description: 'Wholesale partnerships supplying authentic Soft Drinks, Bottled Water, and Juices.',
    accent: '#10b981',
  },
];

export default function WhyChooseUs() {
  const { t } = useTranslation();
  const [ref, inView] = useInView({ threshold: 0.12 });
  const reduceMotion = useReducedMotion();
  const visible = inView || reduceMotion;

  return (
    <section className="bf-below-fold py-20 sm:py-24 bg-slate-50/80 dark:bg-slate-950/80 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="text-red-600 dark:text-red-400 font-semibold text-sm tracking-widest uppercase mb-2">
            {t('store.whyChooseBadge', 'The Distributor Advantage')}
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('store.whyChooseTitle', 'Why Retailers Choose BeveraFlow')}
          </h2>
          <p className="mt-4 text-slate-600 dark:text-slate-300 text-base sm:text-lg">
            {t('store.whyChooseSub', 'Built from the ground up to solve wholesale supply delays, inventory shrinkage, and beverage logistics in Ethiopia.')}
          </p>
        </div>

        <div ref={ref} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {FEATURES.map((feature, idx) => {
            const delay = `${idx * 85}ms`;
            return (
              <div
                key={feature.title}
                style={reduceMotion ? undefined : { transitionDelay: delay }}
                className={`group bf-glass-panel rounded-2xl border p-6 flex flex-col justify-between transition-[transform,opacity,border-color,box-shadow] duration-500 ease-out hover:-translate-y-1.5 hover:shadow-xl ${
                  visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
                }`}
              >
                <div>
                  <div
                    style={{ boxShadow: `0 0 24px ${feature.accent}22` }}
                    className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 flex items-center justify-center text-2xl mb-5 group-hover:scale-110 transition-transform duration-300"
                  >
                    {feature.icon}
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2 group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors">
                    {t(feature.titleKey, feature.title)}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t(feature.descKey, feature.description)}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800/80 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <span>{t('store.verifiedBadge', 'BeveraFlow Verified')}</span>
                  <span aria-hidden="true">✓</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
