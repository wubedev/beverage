import { useState, useEffect, useCallback } from 'react';

const REDUCE_ANIMATION_KEY = 'beveraflow_reduce_animation';
const ANIMATION_PREF_EVENT = 'beveraflow:animation-pref';

export function readStoredReduceAnimation(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    if (!storage) return false;
    return storage.getItem(REDUCE_ANIMATION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeStoredReduceAnimation(value, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    if (!storage) return;
    storage.setItem(REDUCE_ANIMATION_KEY, value ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode access errors
  }
}

function readOsReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Shared animation / reduced-motion preference hook.
 * Combines OS `prefers-reduced-motion: reduce` with the persisted user
 * "Reduce animation" toggle so visual effects stay synced everywhere.
 */
export function useAnimationPreference() {
  const [osReduced, setOsReduced] = useState(readOsReducedMotion);
  const [userReduced, setUserReducedState] = useState(() => readStoredReduceAnimation());

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

    const handleOsChange = () => setOsReduced(Boolean(mq?.matches));
    const handleCustomSync = (ev) => {
      if (ev?.detail && typeof ev.detail.userReduced === 'boolean') {
        setUserReducedState(ev.detail.userReduced);
      } else {
        setUserReducedState(readStoredReduceAnimation());
      }
    };
    const handleStorage = (ev) => {
      if (ev?.key === REDUCE_ANIMATION_KEY) {
        setUserReducedState(ev.newValue === 'true');
      }
    };

    mq?.addEventListener?.('change', handleOsChange);
    window.addEventListener(ANIMATION_PREF_EVENT, handleCustomSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      mq?.removeEventListener?.('change', handleOsChange);
      window.removeEventListener(ANIMATION_PREF_EVENT, handleCustomSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setUserReduced = useCallback((nextVal) => {
    const boolVal = Boolean(nextVal);
    writeStoredReduceAnimation(boolVal);
    setUserReducedState(boolVal);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ANIMATION_PREF_EVENT, { detail: { userReduced: boolVal } }));
    }
  }, []);

  const toggleReduceAnimation = useCallback(() => {
    setUserReduced(!readStoredReduceAnimation());
  }, [setUserReduced]);

  return {
    osReduced,
    userReduced,
    reduceMotion: osReduced || userReduced,
    setUserReduced,
    toggleReduceAnimation,
  };
}

/**
 * Backward-compatible hook returning true when OS OR user toggle requests reduced motion.
 */
export function useReducedMotion() {
  const { reduceMotion } = useAnimationPreference();
  return reduceMotion;
}

export default useReducedMotion;
