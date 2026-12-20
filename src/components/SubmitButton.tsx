import type { ReactNode } from 'react';
import { useT } from '../lib/i18n';

/** Botón de enviar con progreso: mientras `busy`, se bloquea y muestra un indicador y "Guardando…". */
export default function SubmitButton({ busy, children, busyLabel }: { busy: boolean; children: ReactNode; busyLabel?: string }) {
  const { t } = useT();
  return (
    <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
      {busy ? <><span className="spin" aria-hidden="true" /> {busyLabel ?? t('Guardando…', 'Saving…')}</> : children}
    </button>
  );
}
