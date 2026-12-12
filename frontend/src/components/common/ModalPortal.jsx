import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders modal overlays directly into document.body via a React portal so parent
 * CSS transforms (such as .animate-fadein on AdminPageShell) never trap position:fixed
 * positioning or misalign modals on scroll. Kept below ToastContainer (z-[250]).
 */
export default function ModalPortal({ children, onClose, zIndexClass = 'z-[150]' }) {
  useEffect(() => {
    if (!onClose) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed inset-0 bg-black/75 backdrop-blur-sm ${zIndexClass} flex items-center justify-center p-4 overflow-y-auto`}
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-auto w-full flex items-center justify-center">
        {children}
      </div>
    </div>,
    document.body
  );
}
