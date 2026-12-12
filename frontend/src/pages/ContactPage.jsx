import { useTranslation } from 'react-i18next';
import BackButton from '../components/admin/BackButton';

function ContactPage() {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gradient-to-br dark:from-[#0a0e1a] dark:to-[#0f172a] text-slate-900 dark:text-slate-100">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex items-start gap-4 mb-8">
          <BackButton fallbackTo="/" />
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">{t('store.contactTitle', 'Contact Us')}</h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">{t('store.contactSub', 'Get in touch with our wholesale team')}</p>
          </div>
        </div>
        
        <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-white/5 p-6 sm:p-8 shadow-xl shadow-slate-200/60 dark:shadow-black/20 backdrop-blur-sm">
          <div className="grid md:grid-cols-2 gap-8">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">{t('store.getInTouch', 'Get in Touch')}</h2>
              <div className="space-y-3 text-slate-700 dark:text-slate-300">
                <p className="flex items-center gap-2">
                  <span className="text-red-500">📍</span> {t('store.warehouseHub', 'Warehouse Hub: Qebele 02, Ethiopia')}
                </p>
                <p className="flex items-center gap-2">
                  <span className="text-red-500">🚚</span> {t('store.routeDelivery', 'Route Delivery: Qebele Zones 01 – 10')}
                </p>
                <p className="flex items-center gap-2">
                  <span className="text-red-500">✉️</span> info@beveraflow.com
                </p>
              </div>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">{t('store.businessHours', 'Business Hours')}</h2>
              <div className="space-y-2 text-slate-700 dark:text-slate-300">
                <p>{t('store.hoursWeekday', 'Monday – Saturday: 8:00 AM – 6:00 PM')}</p>
                <p>{t('store.hoursSunday', 'Sunday: Closed')}</p>
                <p className="text-sm text-slate-500 mt-2">{t('store.timezoneEat', 'East Africa Time (EAT)')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ContactPage;
