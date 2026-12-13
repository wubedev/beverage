import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const DISMISS_KEY = 'wube_pwa_install_dismissed';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function InstallPrompt() {
  const { t } = useTranslation();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Only show on mobile (<768px)
    if (typeof window === 'undefined' || window.innerWidth >= 768) return;

    // Check if already installed / standalone
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone) return;

    // Check if previously dismissed within 7 days
    const lastDismissed = localStorage.getItem(DISMISS_KEY);
    if (lastDismissed && Date.now() - parseInt(lastDismissed, 10) < SEVEN_DAYS_MS) {
      return;
    }

    // Detect iOS
    const userAgent = window.navigator.userAgent || '';
    const isIOSDevice =
      /iPad|iPhone|iPod/.test(userAgent) &&
      !window.MSStream;

    if (isIOSDevice) {
      setIsIOS(true);
      setShowPrompt(true);
      return;
    }

    // Standard Android / Chromium beforeinstallprompt
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowPrompt(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setShowPrompt(false);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, Date.now().toString());
    setShowPrompt(false);
  };

  if (!showPrompt) return null;

  return (
    <aside
      aria-label={t('store.installTitle', 'Install BeveraFlow App')}
      className="fixed bottom-20 md:bottom-4 left-4 right-4 z-50 md:hidden bg-white/95 dark:bg-slate-900/95 border border-red-500/30 backdrop-blur-xl rounded-2xl p-4 shadow-2xl shadow-slate-950/20 dark:shadow-slate-950/80 animate-slideUp"
    >
      <div className="flex items-start gap-3">
        <div className="w-12 h-12 rounded-xl bg-red-600 flex-shrink-0 flex items-center justify-center text-white font-black text-xl shadow-md shadow-red-600/30 keep-white">
          B
        </div>

        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
            {t('store.installTitle', 'Install BeveraFlow')}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
            {isIOS
              ? t('store.installDescIos', 'Install for offline ordering: Tap Share ⎋ then "Add to Home Screen"')
              : t('store.installDescAndroid', 'Add to your Home Screen for faster wholesale ordering & offline access.')}
          </p>

          <div className="flex items-center gap-2 mt-3">
            {!isIOS && deferredPrompt && (
              <button
                onClick={handleInstallClick}
                className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-all shadow-md shadow-red-600/20 active:scale-95 keep-white"
              >
                {t('store.installBtn', 'Install App')}
              </button>
            )}
            <button
              onClick={handleDismiss}
              className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-300 text-xs font-semibold hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors"
            >
              {t('store.notNow', 'Not now')}
            </button>
          </div>
        </div>

        <button
          onClick={handleDismiss}
          aria-label="Close"
          className="text-slate-500 hover:text-slate-300 text-sm p-1 -mr-1 -mt-1"
        >
          ✕
        </button>
      </div>
    </aside>
  );
}
