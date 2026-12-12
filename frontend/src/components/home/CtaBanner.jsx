import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getPrefetchHandlers } from '../../utils/navigationPrefetch';

export default function CtaBanner() {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const reduceMotion = useReducedMotion();
  const prefetchProducts = getPrefetchHandlers('/products');
  const prefetchRegister = getPrefetchHandlers('/register');

  return (
    <section className="bf-below-fold py-20 sm:py-24 bg-slate-50/80 dark:bg-slate-950/80 relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="hero-keep-white relative rounded-3xl overflow-hidden bg-gradient-to-r from-red-950 via-slate-900 to-slate-950 border border-red-500/35 p-8 sm:p-14 lg:p-20 text-center shadow-[0_0_70px_rgba(220,38,38,0.2)]">
          <div className="absolute top-0 right-0 w-96 h-96 bg-red-600/20 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-cyan-500/15 rounded-full blur-[100px] pointer-events-none" />

          <div className="relative z-10 max-w-3xl mx-auto">
            <span className="keep-white inline-block text-xs uppercase tracking-widest font-extrabold text-red-200 bg-red-500/20 border border-red-400/30 px-3.5 py-1.5 rounded-full mb-6">
              {t('store.ctaBadge', 'Wholesale Partnerships')}
            </span>
            <h2 className="keep-white text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-tight">
              {t('store.ctaHeading', 'Ready to Stock Your Business With Reliable Crate & Dozen Supply?')}
            </h2>
            <p className="keep-white mt-6 text-base sm:text-lg text-slate-200 font-normal leading-relaxed">
              {t('store.ctaSub', 'Register as an authorized retailer for wholesale pricing, Chapa online checkout, credit terms, and Qebele delivery from Qebele 02.')}
            </p>

            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                to="/products"
                viewTransition={!reduceMotion}
                {...prefetchProducts}
                data-magnetic="true"
                data-cursor="button"
                data-cursor-accent="#ef4444"
                data-cursor-label="Order"
                className="w-full sm:w-auto px-8 py-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-base shadow-xl shadow-red-600/30 transition-[transform,background-color] duration-200 hover:-translate-y-0.5 active:translate-y-0 min-h-[48px] flex items-center justify-center keep-white"
              >
                {t('store.visitShop', 'Visit Our Shop')}
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/register"
                  viewTransition={!reduceMotion}
                  {...prefetchRegister}
                  data-magnetic="true"
                  data-cursor="button"
                  data-cursor-accent="#06b6d4"
                  data-cursor-label="Order"
                  className="w-full sm:w-auto px-8 py-4 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/25 font-semibold text-base backdrop-blur-md transition-[transform,background-color] duration-200 hover:-translate-y-0.5 min-h-[48px] flex items-center justify-center keep-white"
                >
                  {t('store.becomeRetailer', 'Become a Retailer')}
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
