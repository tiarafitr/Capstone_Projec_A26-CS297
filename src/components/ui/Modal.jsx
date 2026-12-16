import { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';

function Modal({ isOpen, onClose, title, children, className = '' }) {
  const dialogRef = useRef(null);
  const previousActiveElement = useRef(null);

  // Focus management + restore focus on close
  useEffect(() => {
    if (isOpen) {
      previousActiveElement.current = document.activeElement;

      const focusable = dialogRef.current?.querySelector(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      focusable?.focus();
    } else {
      previousActiveElement.current?.focus();
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Scroll lock
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Escape key listener (handles Escape when focus is outside the dialog)
  useEffect(() => {
    if (!isOpen) return;

    function handleDocumentKeyDown(e) {
      if (e.key === 'Escape') {
        onClose?.();
      }
    }

    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      onClose?.();
      return;
    }
    if (e.key !== 'Tab') return;

    const focusable = dialogRef.current?.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable?.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const content = (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-overlay"
        style={{ opacity: 0.34 }}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Content container */}
      <div className="fixed inset-0 flex items-center justify-center z-50 pointer-events-none">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? 'modal-title' : undefined}
          className={`pointer-events-auto bg-surface-white rounded-xl p-6 border border-border w-full max-w-md ${className}`}
          onKeyDown={handleKeyDown}
        >
          {title && (
            <h2 id="modal-title" className="text-sm font-semibold text-text-primary mb-4">
              {title}
            </h2>
          )}
          {children}
        </div>
      </div>
    </>
  );

  return ReactDOM.createPortal(content, document.body);
}

export default Modal;
