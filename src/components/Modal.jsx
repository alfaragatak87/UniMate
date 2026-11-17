import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/*
 * Dialog bersama. Di layar kecil tampil sebagai bottom sheet (gaya .modal-sheet di theme-tokens.css).
 * Props tidak berubah: isOpen, onClose, title, children, width.
 */
export default function Modal({ isOpen, onClose, title, children, width }) {
  const titleId = useId();
  const overlayRef = useRef(null);
  const contentRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    const previouslyFocused = document.activeElement;
    // Pindahkan fokus ke dialog, kecuali isinya sudah mengambil fokus sendiri (autoFocus).
    if (contentRef.current && !contentRef.current.contains(document.activeElement)) {
      contentRef.current.focus();
    }

    // Perangkap fokus: Tab dan Shift+Tab berputar di dalam dialog (aria-modal), tidak keluar ke halaman di belakangnya.
    const trapTab = (event) => {
      const content = contentRef.current;
      if (!content) return;
      const active = document.activeElement;
      // Fokus di lapisan lain (mis. ConfirmDialog di atas Modal) bukan urusan dialog ini.
      if (active !== document.body && !content.contains(active)) return;
      const focusable = [...content.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(element => element.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        content.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (active === first || active === content || active === document.body)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || active === document.body)) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Tab' && !event.defaultPrevented) {
        trapTab(event);
        return;
      }
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Hanya lapisan teratas yang menanggapi Escape (mis. ConfirmDialog yang terbuka di atas Modal).
      const topmost = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
      if (topmost && !overlayRef.current?.contains(topmost)) return;
      onCloseRef.current?.();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused instanceof HTMLElement && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay modal-sheet" ref={overlayRef}>
      <div
        className="modal-content"
        style={{ maxWidth: width || '500px' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={contentRef}
      >
        <div className="modal-header flex-between">
          <h3 id={titleId}>{title}</h3>
          <button type="button" onClick={onClose} className="btn-icon modal-close" aria-label="Tutup">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="modal-body">
          {children}
        </div>
      </div>
    </div>
  );
}
