import { useEffect } from 'react';
import Hero from '../components/home/Hero';
import CategoryBento from '../components/home/CategoryBento';
import FeaturedCarousel from '../components/home/FeaturedCarousel';
import WhyChooseUs from '../components/home/WhyChooseUs';
import StatsStrip from '../components/home/StatsStrip';
import CtaBanner from '../components/home/CtaBanner';
import useCatalogue from '../hooks/useCatalogue';
import { scheduleIdleStorefrontPrefetch } from '../utils/navigationPrefetch';

/**
 * Homepage for BeveraFlow — Smarter Beverage Distribution.
 * Uses the shared SWR catalogue cache and schedules idle route prefetching.
 */
export default function HomePage() {
  const { products, categories, loading, error, retry } = useCatalogue();

  useEffect(() => {
    if (loading) return undefined;
    return scheduleIdleStorefrontPrefetch();
  }, [loading]);

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100 selection:bg-red-600 selection:text-white">
      {/* S1. Immersive Dual-Theme Hero Showcase */}
      <Hero />

      {/* S2. Live Category Quick Links Bento Grid */}
      <CategoryBento
        categories={categories}
        products={products}
        loading={loading}
        error={error}
        onRetry={retry}
      />

      {/* S3. Live Featured Products Carousel */}
      <FeaturedCarousel
        products={products}
        loading={loading}
        error={error}
        onRetry={retry}
      />

      {/* S4. Why Choose Us Scroll Reveals */}
      <WhyChooseUs />

      {/* S5. Service Highlights Strip */}
      <StatsStrip
        categoryCount={categories.length}
        productCount={products.length}
      />

      {/* S6. Call To Action Banner */}
      <CtaBanner />
    </div>
  );
}
