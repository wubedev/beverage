import { useTranslation } from 'react-i18next';
import { useAnimationPreference } from '../../hooks/useReducedMotion';

/**
 * Accessible "Reduce animation" toggle persisted via try/catch localStorage.
 * Stops BeverageRain, CustomCursor, 3D tilt, and view transitions when enabled.
 */
export default function AnimationToggle({ className = '' }) {
  const { t } = useTranslation();
  const { osReduced, userReduced, reduceMotion, toggleReduceAnimation } = useAnimationPreference();

  return (
    <button
      type="button"
      onClick={toggleReduceAnimation}
      aria-pressed={reduceMotion}
      disabled={osReduced}
      data-testid="reduce-animation-toggle"
      data-cursor="button"
      title={osReduced ? t('store.reducedBySystem', 'Reduced motion active in system settings') : t('store.reduceAnimationHint', 'Toggle background motion effects')}
      className={`inline-flex items-center gap-2 px-3 py-1.5 min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${
        reduceMotion
          ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white border-slate-300 dark:border-slate-700'
          : 'bg-white/85 dark:bg-slate-900/85 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
      } disabled:opacity-70 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`w-2.5 h-2.5 rounded-full transition-colors ${
          userReduced || osReduced ? 'bg-amber-500' : 'bg-emerald-500'
        }`}
      />
      <span>{t('store.reduceAnimation', 'Reduce animation')}</span>
    </button>
  );
}
