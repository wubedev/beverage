import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function HomeSkeleton() {
  return (
    <div className="min-h-screen bf-hero-surface animate-pulse" aria-busy="true">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-14 py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center min-h-[560px]">
        <div className="lg:col-span-7 space-y-5">
          <div className="h-7 w-56 rounded-full bg-slate-300/60 dark:bg-white/10" />
          <div className="h-14 w-4/5 rounded-2xl bg-slate-300/60 dark:bg-white/10" />
          <div className="h-14 w-3/5 rounded-2xl bg-slate-300/60 dark:bg-white/10" />
          <div className="h-5 w-full max-w-xl rounded-lg bg-slate-300/50 dark:bg-white/10" />
          <div className="flex gap-4 pt-3">
            <div className="h-12 w-44 rounded-xl bg-red-500/40" />
            <div className="h-12 w-36 rounded-xl bg-slate-300/50 dark:bg-white/10" />
          </div>
        </div>
        <div className="lg:col-span-5 hidden sm:flex justify-center">
          <div className="w-72 h-72 rounded-3xl bg-slate-300/60 dark:bg-white/10" />
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-8 h-72 rounded-3xl bg-slate-200/80 dark:bg-slate-900/60" />
        <div className="md:col-span-4 h-72 rounded-3xl bg-slate-200/80 dark:bg-slate-900/60" />
      </div>
    </div>
  );
}

export function ProductsSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 animate-pulse" aria-busy="true">
      <div className="py-12 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col items-center gap-3">
          <div className="h-4 w-32 rounded-full bg-slate-300 dark:bg-slate-800" />
          <div className="h-10 w-64 rounded-xl bg-slate-300 dark:bg-slate-800" />
          <div className="h-5 w-80 max-w-full rounded bg-slate-200 dark:bg-slate-800/80" />
        </div>
      </div>
      <div className="border-b border-slate-200 dark:border-slate-800 py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-11 w-32 rounded-full bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="aspect-square w-full rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-5 w-36 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
              <div className="h-11 rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="h-11 rounded-lg bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function RouteFallback() {
  const { pathname } = useLocation();
  const { t } = useTranslation();

  if (pathname === '/') return <HomeSkeleton />;
  if (pathname.startsWith('/products')) return <ProductsSkeleton />;

  return (
    <div className="min-h-[55vh] max-w-5xl mx-auto px-4 py-12 space-y-6 animate-pulse" aria-busy="true">
      <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="h-4 w-80 rounded bg-slate-200 dark:bg-slate-800/80" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="h-36 rounded-2xl bg-slate-200 dark:bg-slate-800/80" />
        <div className="h-36 rounded-2xl bg-slate-200 dark:bg-slate-800/80" />
      </div>
      <span className="sr-only">{t('common.loadingPage', 'Loading page...')}</span>
    </div>
  );
}
