import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getCanonicalHomePath, APP_BRAND_NAME, APP_BRAND_TAGLINE } from '../../utils/roleUtils';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getPrefetchHandlers } from '../../utils/navigationPrefetch';
import AnimationToggle from '../common/AnimationToggle';

function Footer() {
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const reduceMotion = useReducedMotion();
  const homePath = getCanonicalHomePath(user, isAuthenticated);

  return (
    <footer className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 mt-auto transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-400 text-center md:text-left">
            &copy; {new Date().getFullYear()}{' '}
            <Link
              to={homePath}
              viewTransition={!reduceMotion}
              {...getPrefetchHandlers('/')}
              data-cursor="link"
              className="font-semibold text-slate-900 dark:text-white hover:text-red-500 dark:hover:text-red-400 transition-colors"
            >
              {APP_BRAND_NAME}
            </Link>
            {' — '}
            <span className="text-slate-600 dark:text-slate-400">{t('common.tagline', APP_BRAND_TAGLINE)}</span>. {t('navigation.footerRights', 'All rights reserved.')}
          </p>
          <nav aria-label="Footer Navigation" className="flex flex-wrap items-center justify-center gap-5 text-sm text-slate-600 dark:text-slate-400">
            <Link
              to="/products"
              viewTransition={!reduceMotion}
              {...getPrefetchHandlers('/products')}
              data-cursor="link"
              className="hover:text-slate-950 dark:hover:text-white transition-colors py-2 min-h-[44px] inline-flex items-center"
            >
              {t('navigation.products', 'Products')}
            </Link>
            <Link
              to="/about"
              viewTransition={!reduceMotion}
              {...getPrefetchHandlers('/about')}
              data-cursor="link"
              className="hover:text-slate-950 dark:hover:text-white transition-colors py-2 min-h-[44px] inline-flex items-center"
            >
              {t('navigation.about', 'About')}
            </Link>
            <Link
              to="/contact"
              viewTransition={!reduceMotion}
              {...getPrefetchHandlers('/contact')}
              data-cursor="link"
              className="hover:text-slate-950 dark:hover:text-white transition-colors py-2 min-h-[44px] inline-flex items-center"
            >
              {t('navigation.contact', 'Contact')}
            </Link>
            <AnimationToggle />
          </nav>
          <p className="text-sm text-slate-600 dark:text-slate-400 text-center md:text-right">
            {t('navigation.hubLocation', 'Qebele 02 Distribution Hub • Ethiopia')}
          </p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
