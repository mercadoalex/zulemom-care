import { useEffect, useState } from 'react';
import { ackHelpCall, type AckView } from '../lib/helpAck';
import { useT } from '../lib/i18n';
import { hhmm } from '../lib/time';

/**
 * /voy/<token>: el enlace del SMS de "Necesito ayuda". No pide iniciar sesión (el enlace es personal y vence en 24 h).
 * Al abrirlo solo se muestra de qué se trata: los teléfonos abren los enlaces solos para la vista previa, y eso no
 * debe contestar por la persona. "Ya voy" se anota al tocar el botón, y su tableta se lo dice a ella.
 */
export default function YaVoy({ token }: { token: string }) {
  const { t } = useT();
  const [view, setView] = useState<AckView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ackHelpCall(token, false).then(setView, (e: Error) => setError(e.message));
  }, [token]);

  async function confirm() {
    setBusy(true);
    try {
      setView(await ackHelpCall(token, true));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('No se pudo', 'It did not work'));
    } finally {
      setBusy(false);
    }
  }

  const what = view ? (view.need === 'ALGO' ? t('necesita algo', 'needs something') : view.need === 'MAL' ? t('se siente mal', 'feels sick') : t('pidió ayuda urgente', 'asked for urgent help')) : '';
  const said = view?.reason.match(/"([^"]*)"/)?.[1];
  const mine = view?.ackByName && view.ackByName === view.to;

  return (
    <main className="voy">
      <img src="/logo.svg" alt="ZuleMom Care" className="voy-logo" />
      {error && <p className="voy-msg" role="alert">{error}</p>}
      {!error && !view && <p className="voy-msg">{t('Cargando…', 'Loading…')}</p>}
      {view && (
        <>
          <h1 className="voy-title">{view.elderName} {what}</h1>
          {said && <p className="voy-said">“{said}”</p>}
          <p className="voy-when">{t('A las', 'At')} {hhmm(new Date(view.createdAt))}</p>
          {view.ackByName ? (
            <p className="voy-done" role="status">
              {mine ? t(`Listo, ${view.to.split(' ')[0]}. ${view.elderName} ya sabe que vas.`, `Done, ${view.to.split(' ')[0]}. ${view.elderName} knows you are coming.`) : t(`${view.ackByName} ya contestó que va.`, `${view.ackByName} already answered that they are coming.`)}
            </p>
          ) : view.resolved ? (
            <p className="voy-done" role="status">{t('Este aviso ya se resolvió.', 'This alert has already been resolved.')}</p>
          ) : (
            <button type="button" className="voy-btn" disabled={busy} onClick={() => void confirm()}>
              {busy ? t('Avisando…', 'Notifying…') : t("Ya voy", "I'm on my way")}
            </button>
          )}
          {view.need !== 'ALGO' && <p className="voy-hint">{t('Si es una emergencia, llame al 911.', 'If it is an emergency, call 911.')}</p>}
        </>
      )}
    </main>
  );
}
