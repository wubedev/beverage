import { useTranslation } from 'react-i18next';
import BackButton from '../components/admin/BackButton';

function AboutPage() {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gradient-to-br dark:from-[#0a0e1a] dark:to-[#0f172a] text-slate-900 dark:text-slate-100">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex items-start gap-4 mb-8">
          <BackButton fallbackTo="/" />
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">{t('store.aboutTitle', 'About BeveraFlow')}</h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">{t('store.aboutSub', 'Smarter Beverage Distribution across Qebele zones')}</p>
          </div>
        </div>
        
        <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-white/5 p-6 sm:p-8 shadow-xl shadow-slate-200/60 dark:shadow-black/20 backdrop-blur-sm space-y-6">
          <p className="text-slate-700 dark:text-slate-300 text-base sm:text-lg leading-relaxed">
            {t('store.aboutP1', 'BeveraFlow distributes bottled water, soft drinks, and fruit juices wholesale by the crate and dozen from our Qebele 02 warehouse hub.')}
          </p>
          <p className="text-slate-700 dark:text-slate-300 text-base sm:text-lg leading-relaxed">
            {t('store.aboutP2', 'Our inventory and distribution platform tracks FEFO batches, purchases, credit balances, and Qebele deliveries accurately so retailers receive fresh stock on time.')}
          </p>
        </div>
      </div>
    </div>
  );
}

export default AboutPage;
