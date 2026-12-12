import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getPrefetchHandlers } from '../../utils/navigationPrefetch';
import AnimationToggle from '../common/AnimationToggle';

const HERO_SLIDES = [
  {
    id: 'distribution',
    badgeKey: 'store.heroSlide1Badge',
    badge: 'BeveraFlow • Smarter Beverage Distribution',
    titleTopKey: 'store.heroSlide1TitleTop',
    titleTop: 'Pure Refreshment,',
    titleAccentKey: 'store.heroSlide1TitleAccent',
    titleAccent: 'Crate & Dozen Supply',
    subtitleKey: 'store.heroSlide1Sub',
    subtitle:
      'Wholesale Soft Drinks by the Crate plus Mineral Water and Fruit Juices by the Dozen — delivered across Qebele zones 01 to 10.',
    bgImage: '/assets/images/hero/ice-cube.jpg',
    spotlightImage: '/assets/images/products/Coca-Cola.jpg',
    spotlightLabelKey: 'store.heroSlide1Spot',
    spotlightLabel: 'Soft Drinks • Sold by Crate',
    primaryTo: '/products',
    accentColor: '#ef4444',
    accentGradient: 'from-red-600 via-amber-600 to-cyan-700 dark:from-red-400 dark:via-amber-300 dark:to-cyan-300',
    glowStyle: 'rgba(239, 68, 68, 0.34)',
  },
  {
    id: 'soft-drinks',
    badgeKey: 'store.heroSlide2Badge',
    badge: 'Soft Drinks Portfolio',
    titleTopKey: 'store.heroSlide2TitleTop',
    titleTop: 'Chilled Soft Drinks,',
    titleAccentKey: 'store.heroSlide2TitleAccent',
    titleAccent: 'Wholesale Crates',
    subtitleKey: 'store.heroSlide2Sub',
    subtitle:
      'Order Coca-Cola, Sprite, Fanta, Pepsi, 7Up, and Mirinda by the Crate with real-time warehouse availability.',
    bgImage: '/assets/images/hero/bubbles.jpg',
    spotlightImage: '/assets/images/products/Fanta Orange.jpg',
    spotlightLabelKey: 'store.heroSlide2Spot',
    spotlightLabel: 'Soft Drinks • Crate Pricing',
    primaryTo: '/products?category=Soft%20Drinks',
    accentColor: '#ef4444',
    accentGradient: 'from-red-600 via-orange-600 to-amber-600 dark:from-red-400 dark:via-orange-300 dark:to-amber-300',
    glowStyle: 'rgba(239, 68, 68, 0.36)',
  },
  {
    id: 'water',
    badgeKey: 'store.heroSlide3Badge',
    badge: 'Bottled Drinking Water',
    titleTopKey: 'store.heroSlide3TitleTop',
    titleTop: 'Crystal Clear Water,',
    titleAccentKey: 'store.heroSlide3TitleAccent',
    titleAccent: 'Every Bottle Size',
    subtitleKey: 'store.heroSlide3Sub',
    subtitle:
      'Order 0.25L, 0.5L, 1L, and 2L bottled water packs by the Dozen with FEFO batch freshness and fast dispatch.',
    bgImage: '/assets/images/hero/ice-cube.jpg',
    spotlightImage: '/assets/images/products/Dega water.jpg',
    spotlightLabelKey: 'store.heroSlide3Spot',
    spotlightLabel: 'Natural Water • Sold by Dozen',
    primaryTo: '/products?category=Water',
    accentColor: '#06b6d4',
    accentGradient: 'from-cyan-700 via-sky-600 to-teal-700 dark:from-cyan-300 dark:via-sky-300 dark:to-teal-200',
    glowStyle: 'rgba(6, 182, 212, 0.36)',
  },
  {
    id: 'juice',
    badgeKey: 'store.heroSlide4Badge',
    badge: 'Fruit Juices & Nectars',
    titleTopKey: 'store.heroSlide4TitleTop',
    titleTop: 'Vibrant Fruit Nectars,',
    titleAccentKey: 'store.heroSlide4TitleAccent',
    titleAccent: 'Ready for Your Shelf',
    subtitleKey: 'store.heroSlide4Sub',
    subtitle:
      'Convenient Dozen packs across 0.25L, 0.5L, 1L, and 2L sizes—order online with Chapa payment and track delivery status.',
    bgImage: '/assets/images/hero/bubbles.jpg',
    spotlightImage: '/assets/images/products/Alang.png',
    spotlightLabelKey: 'store.heroSlide4Spot',
    spotlightLabel: 'Fruit Juices • Sold by Dozen',
    primaryTo: '/products?category=Juice',
    accentColor: '#f59e0b',
    accentGradient: 'from-amber-700 via-orange-600 to-yellow-700 dark:from-amber-300 dark:via-yellow-200 dark:to-orange-300',
    glowStyle: 'rgba(245, 158, 11, 0.36)',
  },
];

const QUICK_CATEGORY_CHIPS = [
  { id: 'Water', accent: '#06b6d4', dotClass: 'bg-cyan-500', labelKey: 'store.catWaterShort', fallback: 'Water' },
  { id: 'Soft Drinks', accent: '#ef4444', dotClass: 'bg-red-500', labelKey: 'store.catSoftDrinksShort', fallback: 'Soft Drinks' },
  { id: 'Juice', accent: '#f59e0b', dotClass: 'bg-amber-500', labelKey: 'store.catJuiceShort', fallback: 'Juice' },
];

const AUTO_ROTATE_MS = 6000;

export default function Hero() {
  const { t } = useTranslation();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const reduceMotion = useReducedMotion();

  const nextSlide = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length);
  }, []);

  const prevSlide = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }, []);

  useEffect(() => {
    if (isPaused || reduceMotion) return undefined;
    const timer = setInterval(nextSlide, AUTO_ROTATE_MS);
    return () => clearInterval(timer);
  }, [isPaused, reduceMotion, nextSlide]);

  const current = HERO_SLIDES[activeIndex];
  const productsPrefetch = getPrefetchHandlers('/products');

  return (
    <section
      aria-label={t('store.heroSectionLabel', 'Featured Beverage Showcase')}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="bf-hero-surface relative w-full min-h-[580px] sm:min-h-[650px] lg:min-h-[82vh] flex items-center overflow-hidden border-b border-slate-200/80 dark:border-white/10"
    >
      {/* Background Atmospheric Photo Texture */}
      {HERO_SLIDES.map((slide, idx) => {
        const isActive = idx === activeIndex;
        return (
          <div
            key={slide.id}
            aria-hidden="true"
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
              isActive ? 'opacity-100 z-0' : 'opacity-0 pointer-events-none z-0'
            }`}
          >
            <img
              src={slide.bgImage}
              alt=""
              width={1280}
              height={720}
              loading={idx === 0 ? 'eager' : 'lazy'}
              decoding="async"
              className={`w-full h-full object-cover opacity-[0.07] dark:opacity-[0.22] transition-transform duration-[6000ms] ease-out ${
                isActive && !reduceMotion ? 'scale-105' : 'scale-100'
              }`}
            />
          </div>
        );
      })}

      {/* Theme-Aware Readability Scrim */}
      <div className="absolute inset-0 z-[2] bg-gradient-to-r from-white/80 via-white/65 to-transparent dark:from-slate-950/90 dark:via-slate-950/75 dark:to-slate-950/45 pointer-events-none" />

      {/* Main Slide Content */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-8 lg:px-14 pt-12 pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-7 text-center lg:text-left flex flex-col items-center lg:items-start">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bf-glass-panel border text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold tracking-wide uppercase mb-5 shadow-sm">
            <span
              style={{ backgroundColor: current.accentColor, boxShadow: `0 0 12px ${current.accentColor}` }}
              className={`w-2.5 h-2.5 rounded-full ${reduceMotion ? '' : 'animate-pulse'}`}
            />
            <span>{t(current.badgeKey, current.badge)}</span>
          </div>

          <h1
            style={{ fontSize: 'clamp(2.25rem, 4.8vw + 0.75rem, 4.6rem)' }}
            className="font-extrabold text-slate-950 dark:text-white tracking-tight leading-[1.06]"
          >
            {t(current.titleTopKey, current.titleTop)} <br />
            <span className={`bg-gradient-to-r ${current.accentGradient} bg-clip-text text-transparent`}>
              {t(current.titleAccentKey, current.titleAccent)}
            </span>
          </h1>

          <p className="mt-5 text-base sm:text-lg text-slate-700 dark:text-slate-200 max-w-xl leading-relaxed font-medium">
            {t(current.subtitleKey, current.subtitle)}
          </p>

          {/* Quick Category Accent Pills */}
          <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-2">
            {QUICK_CATEGORY_CHIPS.map((chip) => (
              <Link
                key={chip.id}
                to={`/products?category=${encodeURIComponent(chip.id)}`}
                viewTransition={!reduceMotion}
                {...productsPrefetch}
                data-cursor="button"
                data-cursor-label="Explore"
                data-cursor-accent={chip.accent}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 min-h-[44px] rounded-full bf-glass-panel border text-xs font-bold text-slate-800 dark:text-slate-100 hover:-translate-y-0.5 transition-all shadow-sm"
              >
                <span className={`w-2 h-2 rounded-full ${chip.dotClass}`} aria-hidden="true" />
                <span>{t(chip.labelKey, chip.fallback)}</span>
              </Link>
            ))}
            <AnimationToggle />
          </div>

          {/* Primary CTA Buttons */}
          <div className="mt-7 flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
            <Link
              to={current.primaryTo}
              viewTransition={!reduceMotion}
              {...productsPrefetch}
              data-magnetic="true"
              data-cursor="button"
              data-cursor-accent={current.accentColor}
              data-cursor-label="Explore"
              className="w-full sm:w-auto px-7 py-3.5 min-h-[48px] inline-flex items-center justify-center rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-base shadow-lg shadow-red-600/30 transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 keep-white"
            >
              {t('store.exploreProducts', 'Explore Products')}
            </Link>
            <Link
              to="/products"
              viewTransition={!reduceMotion}
              {...productsPrefetch}
              data-magnetic="true"
              data-cursor="button"
              data-cursor-accent={current.accentColor}
              data-cursor-label="Order"
              className="w-full sm:w-auto px-7 py-3.5 min-h-[48px] inline-flex items-center justify-center rounded-xl bf-glass-panel border text-slate-900 dark:text-white hover:border-slate-400 dark:hover:border-white/30 font-semibold text-base transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 shadow-sm"
            >
              {t('store.orderNow', 'Order Now')}
            </Link>
          </div>
        </div>

        {/* Floating Spotlight Visual over Category-Tinted Glow */}
        <div className="lg:col-span-5 hidden sm:flex justify-center">
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              style={{ backgroundColor: current.glowStyle }}
              className="absolute inset-4 rounded-full blur-3xl opacity-80 pointer-events-none transition-colors duration-500"
            />
            <div className="relative w-72 h-72 md:w-80 md:h-80 rounded-3xl overflow-hidden bf-glass-panel border shadow-2xl p-3.5 flex flex-col items-center justify-center transition-transform duration-500 hover:scale-[1.02]">
              <img
                key={current.spotlightImage}
                ref={(el) => { if (el) el.fetchPriority = 'high'; }}
                src={current.spotlightImage}
                alt={t(current.spotlightLabelKey, current.spotlightLabel)}
                width={320}
                height={320}
                decoding="async"
                className="w-full h-full object-cover rounded-2xl"
              />
              <span
                style={{ backgroundColor: '#0f172a', color: '#ffffff' }}
                className="keep-white absolute bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap px-3.5 py-1.5 rounded-full border border-white/25 text-xs font-bold shadow-lg"
              >
                {t(current.spotlightLabelKey, current.spotlightLabel)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Previous / Next Desktop Controls */}
      <button
        type="button"
        onClick={prevSlide}
        aria-label={t('store.previousSlide', 'Previous slide')}
        data-cursor="button"
        data-cursor-accent={current.accentColor}
        className="hidden sm:flex absolute left-3 lg:left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bf-glass-panel border text-slate-900 dark:text-white items-center justify-center hover:scale-105 transition-transform shadow-md"
      >
        &#8592;
      </button>
      <button
        type="button"
        onClick={nextSlide}
        aria-label={t('store.nextSlide', 'Next slide')}
        data-cursor="button"
        data-cursor-accent={current.accentColor}
        className="hidden sm:flex absolute right-3 lg:right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bf-glass-panel border text-slate-900 dark:text-white items-center justify-center hover:scale-105 transition-transform shadow-md"
      >
        &#8594;
      </button>

      {/* Slide Dots + Mobile Arrows */}
      <div
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)' }}
        className="keep-white absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-1.5 rounded-full border border-white/20 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={prevSlide}
          aria-label={t('store.previousSlide', 'Previous slide')}
          className="sm:hidden text-white hover:text-slate-200 min-w-[44px] min-h-[44px] flex items-center justify-center text-sm font-bold"
        >
          &#8592;
        </button>
        <div className="flex items-center gap-2" role="tablist" aria-label={t('store.carouselSlidesLabel', 'Featured carousel slides')}>
          {HERO_SLIDES.map((slide, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={t('store.goToSlide', { number: idx + 1, defaultValue: `Go to slide ${idx + 1}` })}
                onClick={() => setActiveIndex(idx)}
                className={`h-2.5 rounded-full transition-all duration-300 ${
                  isActive ? 'w-8 bg-red-500' : 'w-2.5 bg-slate-300/75 hover:bg-white'
                }`}
              />
            );
          })}
        </div>
        <button
          type="button"
          onClick={nextSlide}
          aria-label={t('store.nextSlide', 'Next slide')}
          className="sm:hidden text-white hover:text-slate-200 min-w-[44px] min-h-[44px] flex items-center justify-center text-sm font-bold"
        >
          &#8594;
        </button>
      </div>
    </section>
  );
}
