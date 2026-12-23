import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import { useT } from '../lib/i18n';
import { ConfirmContext, type Ask, type ConfirmOptions } from '../lib/confirm';

/**
 * Ventana de confirmación de toda la app (reemplaza window.confirm). Usa el mismo <dialog> que los formularios, así que
 * lleva el estilo de la app, atrapa el foco y se cierra con Escape. El foco empieza en "Cancelar": un Enter sin querer
 * no borra nada.
 */
export default function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [req, setReq] = useState<{ opts: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const ask: Ask = useCallback((opts) => new Promise<boolean>((resolve) => setReq({ opts, resolve })), []);
  const finish = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };
  useEffect(() => {
    if (!req) return;
    const id = window.setTimeout(() => cancelRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [req]);
  const o = req?.opts;
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <Modal open={!!req} title={o?.title ?? ''} onClose={() => finish(false)}>
        {o && (
          <div className="confirm">
            {o.irreversible && (
              <p className="confirm-warn" role="note">
                <Icon name="alert" size={20} /> {t('Esto no se puede deshacer.', 'This cannot be undone.')}
              </p>
            )}
            {o.body && <div className="confirm-body">{o.body}</div>}
            <div className="modal-actions">
              <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={() => finish(false)}>{o.cancelLabel ?? t('Cancelar', 'Cancel')}</button>
              <button type="button" className={o.danger ? 'btn btn-danger' : 'btn'} onClick={() => finish(true)}>{o.confirmLabel}</button>
            </div>
          </div>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}
