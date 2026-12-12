import { useState, useEffect, useRef } from 'react';
import { useReducedMotion } from './useReducedMotion';

/**
 * Scroll reveal hook using IntersectionObserver.
 * Automatically respects prefers-reduced-motion by marking inView immediately.
 */
export function useInView(options = {}) {
  const prefersReduced = useReducedMotion();
  const [inView, setInView] = useState(() => prefersReduced);
  const ref = useRef(null);

  useEffect(() => {
    if (prefersReduced) {
      setInView(true);
      return;
    }

    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (options.once !== false) {
            observer.unobserve(element);
          }
        } else if (options.once === false) {
          setInView(false);
        }
      },
      {
        threshold: options.threshold ?? 0.15,
        rootMargin: options.rootMargin ?? '0px',
      }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [options.threshold, options.rootMargin, options.once, prefersReduced]);

  return [ref, inView];
}

export default useInView;
