import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useT } from '../lib/i18n';

/**
 * Ventana modal con el elemento nativo <dialog>: atrapa el foco, se cierra con Escape y tapa la página de atrás, así
 * que un formulario no puede pasar desapercibido debajo de una lista larga. Al cerrar, el foco vuelve a quien la abrió.
 */
export default function Modal({ open, title, onClose, children, busy = false }: { open: boolean; title: string; onClose: () => void; children: ReactNode; busy?: boolean }) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement as HTMLElement | null;
      d.showModal();
      // El cursor va al primer campo (no al botón de cerrar) para empezar a escribir de inmediato.
      d.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')?.focus();
    } else if (!open && d.open) {
      d.close();
      opener.current?.focus?.();
    }
  }, [open]);
  const titleId = useId();
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault(); // Escape: lo decide el estado, no el navegador
        e.stopPropagation(); // una ventana dentro de otra (foto del memorial): Escape cierra solo la de arriba
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose(); // clic en el fondo
      }}
    >
      {open && (
        <div className="modal-card">
          <div className="modal-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="modal-x" aria-label={t('Cerrar', 'Close')} disabled={busy} onClick={onClose}>×</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
