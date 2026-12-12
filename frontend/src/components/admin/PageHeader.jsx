import BackButton from './BackButton';

export default function PageHeader({ title, subtitle, fallbackTo, action, showBack = true }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
      <div className="flex items-start gap-3">
        {showBack && <BackButton fallbackTo={fallbackTo} />}
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight leading-tight">{title}</h1>
          {subtitle && <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">{subtitle}</p>}
          <div className="mt-2 w-10 h-0.5 rounded-full bg-current opacity-70" style={{ color: 'var(--accent, #ef4444)' }} />
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
