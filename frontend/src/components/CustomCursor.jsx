import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from '../hooks/useReducedMotion';

const INPUT_SELECTOR = 'input, textarea, select, [contenteditable="true"], [data-cursor="text"]';
const INTERACTIVE_SELECTOR = '[data-cursor], button, a, [role="button"]';

function isTextInputElement(el) {
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('input, textarea, select, [contenteditable="true"]'));
}

/**
 * Upgraded desktop (pointer: fine) cursor mounted once in MainLayout.
 * Uses event delegation via data-cursor attributes, zero React state per move,
 * zero layout reads inside requestAnimationFrame, and capped 8px magnetic pull.
 */
export default function CustomCursor() {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const ringRef = useRef(null);
  const dotRef = useRef(null);
  const labelRef = useRef(null);

  const labelsRef = useRef({ view: 'View', add: 'Add', order: 'Order', explore: 'Explore' });
  labelsRef.current = {
    view: t('cursor.view', 'View'),
    add: t('cursor.add', 'Add'),
    order: t('cursor.order', 'Order'),
    explore: t('cursor.explore', 'Explore'),
  };

  const [isFinePointer, setIsFinePointer] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: fine)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(pointer: fine)');
    const sync = () => setIsFinePointer(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || reduceMotion || !isFinePointer) return undefined;

    const pointer = {
      targetX: -120,
      targetY: -120,
      currentX: -120,
      currentY: -120,
      visible: false,
      suppressed: false,
      focusedInput: isTextInputElement(document.activeElement),
      mode: 'default', // default | product | button | link | text
      accent: '#ef4444',
      label: '',
      ringSize: 28,
      magnetic: null, // { el, cx, cy } computed only on mouseover
    };

    let rafId = null;
    let idleTimer = null;

    const applyRingVisuals = () => {
      const ring = ringRef.current;
      const dot = dotRef.current;
      const labelEl = labelRef.current;
      if (!ring || !dot || !labelEl) return;

      const hidden = !pointer.visible || pointer.suppressed || pointer.focusedInput;
      ring.style.opacity = hidden ? '0' : '1';
      dot.style.opacity = hidden || pointer.mode === 'product' || pointer.mode === 'button' ? '0' : '1';

      const expanded = pointer.mode === 'product' || pointer.mode === 'button';
      const targetSize = pointer.mode === 'product' ? 56 : pointer.mode === 'button' ? 50 : pointer.mode === 'link' ? 38 : 28;
      pointer.ringSize = targetSize;

      ring.style.width = `${targetSize}px`;
      ring.style.height = `${targetSize}px`;
      ring.style.marginLeft = `${-targetSize / 2}px`;
      ring.style.marginTop = `${-targetSize / 2}px`;
      ring.style.borderColor = pointer.accent;
      ring.style.backgroundColor = expanded ? `${pointer.accent}1f` : 'transparent';
      ring.style.boxShadow = expanded ? `0 0 22px ${pointer.accent}55` : 'none';

      dot.style.backgroundColor = pointer.accent;
      labelEl.textContent = pointer.label;
      labelEl.style.color = pointer.accent;
      labelEl.style.opacity = expanded && pointer.label ? '1' : '0';
    };

    const scheduleIdleHide = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        pointer.visible = false;
        applyRingVisuals();
      }, 3200);
    };

    const resolveCursorLabel = (el, mode) => {
      const custom = el.getAttribute('data-cursor-label');
      if (custom) {
        const lower = custom.trim().toLowerCase();
        if (lower === 'view') return labelsRef.current.view;
        if (lower === 'add') return labelsRef.current.add;
        if (lower === 'order' || lower === 'buy' || lower === 'shop') return labelsRef.current.order;
        if (lower === 'explore') return labelsRef.current.explore;
        return custom;
      }
      if (mode === 'product') return labelsRef.current.view;
      if (mode === 'button') return labelsRef.current.add;
      return '';
    };

    const resetMagnetic = () => {
      if (pointer.magnetic?.el) {
        pointer.magnetic.el.style.transform = '';
      }
      pointer.magnetic = null;
    };

    const onMouseOver = (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;

      // Native cursor & suppression over inputs/textareas/selects
      if (target.closest(INPUT_SELECTOR)) {
        pointer.suppressed = true;
        pointer.mode = 'text';
        resetMagnetic();
        applyRingVisuals();
        return;
      }
      pointer.suppressed = false;

      const interactive = target.closest(INTERACTIVE_SELECTOR);
      if (interactive) {
        const attrMode = interactive.getAttribute('data-cursor');
        const inferred = attrMode || (interactive.tagName === 'A' ? 'link' : 'button');
        pointer.mode = inferred;
        pointer.accent = interactive.getAttribute('data-cursor-accent') || '#ef4444';
        pointer.label = resolveCursorLabel(interactive, inferred);

        // Cache bounding box once on enter (NEVER inside requestAnimationFrame)
        const magEl = target.closest('[data-magnetic="true"]');
        if (magEl && magEl !== pointer.magnetic?.el) {
          resetMagnetic();
          const rect = magEl.getBoundingClientRect();
          pointer.magnetic = {
            el: magEl,
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2,
          };
        } else if (!magEl) {
          resetMagnetic();
        }
      } else {
        pointer.mode = 'default';
        pointer.accent = '#ef4444';
        pointer.label = '';
        resetMagnetic();
      }
      applyRingVisuals();
    };

    const onMouseMove = (e) => {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      if (!pointer.visible) {
        pointer.visible = true;
        onMouseOver(e);
      }
      scheduleIdleHide();

      if (pointer.magnetic?.el) {
        const dx = Math.max(-8, Math.min(8, (e.clientX - pointer.magnetic.cx) * 0.22));
        const dy = Math.max(-8, Math.min(8, (e.clientY - pointer.magnetic.cy) * 0.22));
        pointer.magnetic.el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
      }
    };

    const onFocusIn = (e) => {
      pointer.focusedInput = isTextInputElement(e.target);
      applyRingVisuals();
    };

    const onFocusOut = () => {
      pointer.focusedInput = isTextInputElement(document.activeElement);
      applyRingVisuals();
    };

    const onMouseLeave = () => {
      pointer.visible = false;
      resetMagnetic();
      applyRingVisuals();
    };

    const render = () => {
      pointer.currentX += (pointer.targetX - pointer.currentX) * 0.2;
      pointer.currentY += (pointer.targetY - pointer.currentY) * 0.2;

      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${pointer.currentX}px, ${pointer.currentY}px, 0)`;
      }
      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${pointer.targetX}px, ${pointer.targetY}px, 0)`;
      }
      rafId = requestAnimationFrame(render);
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    document.addEventListener('mouseover', onMouseOver, { passive: true });
    document.addEventListener('focusin', onFocusIn, { passive: true });
    document.addEventListener('focusout', onFocusOut, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    rafId = requestAnimationFrame(render);

    return () => {
      resetMagnetic();
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (idleTimer) clearTimeout(idleTimer);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseover', onMouseOver);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [reduceMotion, isFinePointer]);

  if (reduceMotion || !isFinePointer) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="custom-cursor-layer"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden hidden md:block"
    >
      <div
        ref={ringRef}
        style={{ width: 28, height: 28, marginLeft: -14, marginTop: -14, opacity: 0, borderColor: '#ef4444' }}
        className="fixed top-0 left-0 rounded-full border-2 border-solid transition-[width,height,margin,opacity,background-color,box-shadow,border-color] duration-150 ease-out flex items-center justify-center will-change-transform"
      >
        <span
          ref={labelRef}
          style={{ opacity: 0 }}
          className="text-[10px] font-extrabold uppercase tracking-wider select-none transition-opacity duration-100"
        />
      </div>
      <div
        ref={dotRef}
        style={{ opacity: 0, backgroundColor: '#ef4444' }}
        className="fixed top-0 left-0 w-1.5 h-1.5 -ml-[3px] -mt-[3px] rounded-full transition-opacity duration-150 will-change-transform"
      />
    </div>
  );
}
