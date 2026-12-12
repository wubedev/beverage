import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

const TONE_STYLES = {
  success: {
    container: 'bg-emerald-50 border-emerald-300 text-emerald-950 shadow-emerald-950/10 dark:bg-emerald-950/95 dark:border-emerald-500/70 dark:text-emerald-100 dark:shadow-emerald-950/60',
    badge: 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
    titleColor: 'text-emerald-800 dark:text-emerald-200',
    icon: '✓',
  },
  error: {
    container: 'bg-rose-50 border-rose-300 text-rose-950 shadow-rose-950/10 dark:bg-rose-950/95 dark:border-rose-500/80 dark:text-rose-100 dark:shadow-rose-950/70',
    badge: 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-500/25 dark:text-rose-200 dark:border-rose-500/50',
    titleColor: 'text-rose-800 dark:text-rose-200',
    icon: '!',
  },
  warning: {
    container: 'bg-amber-50 border-amber-300 text-amber-950 shadow-amber-950/10 dark:bg-amber-950/95 dark:border-amber-500/75 dark:text-amber-100 dark:shadow-amber-950/60',
    badge: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/50',
    titleColor: 'text-amber-800 dark:text-amber-200',
    icon: '!',
  },
  info: {
    container: 'bg-sky-50 border-sky-300 text-sky-950 shadow-sky-950/10 dark:bg-sky-950/95 dark:border-sky-500/70 dark:text-sky-100 dark:shadow-sky-950/60',
    badge: 'bg-sky-100 text-sky-700 border-sky-300 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-500/40',
    titleColor: 'text-sky-800 dark:text-sky-200',
    icon: 'i',
  },
};

function ToastItem({ toast, onDismiss, t }) {
  const [paused, setPaused] = useState(false);
  const tone = TONE_STYLES[toast.type] || TONE_STYLES.info;
  const duration = toast.duration ?? (toast.type === 'error' ? 10000 : toast.type === 'warning' ? 6500 : 4500);

  useEffect(() => {
    if (!duration || duration <= 0 || paused) return undefined;
    const timer = setTimeout(() => onDismiss(toast.id), duration);
    return () => clearTimeout(timer);
  }, [toast.id, duration, paused, onDismiss]);

  return (
    <div
      role={toast.type === 'error' ? 'alert' : 'status'}
      aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto w-full rounded-2xl border backdrop-blur-md shadow-2xl px-4 py-3.5 flex items-start gap-3 transition-all ${tone.container}`}
    >
      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full border flex items-center justify-center text-xs font-black shrink-0 mt-0.5 ${tone.badge}`}
      >
        {tone.icon}
      </span>

      <div className="flex-1 min-w-0">
        {toast.title && (
          <p className={`text-xs font-bold uppercase tracking-wider mb-0.5 ${tone.titleColor}`}>
            {toast.title}
          </p>
        )}
        <p className="text-sm font-medium leading-snug break-words">{toast.message}</p>
      </div>

      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={t('notifications.dismiss', 'Dismiss notification')}
        className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 transition"
      >
        ✕
      </button>
    </div>
  );
}

/**
 * Portal-rendered notification stack placed above all modals, dropdowns, and sticky headers.
 */
export default function ToastContainer({ toasts = [], onDismiss }) {
  const { t } = useTranslation();
  if (!Array.isArray(toasts) || toasts.length === 0) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-label={t('notifications.title', 'Notifications')}
      className="fixed top-3 left-3 right-3 sm:left-auto sm:right-6 sm:top-5 sm:w-full sm:max-w-md z-[250] flex flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} t={t} />
      ))}
    </div>,
    document.body
  );
}
