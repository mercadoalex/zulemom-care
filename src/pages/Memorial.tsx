import { useEffect, useState } from 'react';
import { LangSwitch } from '../components/LangProvider';
import MemorialCard from '../components/MemorialCard';
import ShareMemorial from '../components/ShareMemorial';
import { useT } from '../lib/i18n';
import { CANDLE_LIMITS } from '../../amplify/functions/shared/memorial-validation';
import { getMemorial, lightCandleCall, type MemorialView } from '../lib/memorialPublic';

/** Un identificador al azar de este navegador (solo para no encender más de una vela al día). No identifica a nadie. */
function visitorId(): string {
  try {
    let v = localStorage.getItem('zc.visitor');
    if (!v) {
      v = crypto.randomUUID();
      localStorage.setItem('zc.visitor', v);
    }
    return v;
  } catch {
    return crypto.randomUUID();
  }
}

/**
 * /memorial/<token>: la página que se comparte con un enlace. No pide iniciar sesión y no se indexa (cabecera
 * X-Robots-Tag en customHttp.yml y meta robots). Muestra lo que la familia puso y deja encender una vela al día.
 */
export default function MemorialPublic({ token }: { token: string }) {
  const { t } = useT();
  const [view, setView] = useState<MemorialView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [signName, setSignName] = useState('');
  const [signPlace, setSignPlace] = useState('');

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => void meta.remove();
  }, []);
  useEffect(() => {
    getMemorial(token).then(setView, (e: Error) => setError(e.message));
  }, [token]);

  async function candle() {
    if (!view || busy) return;
    setBusy(true);
    setNote('');
    try {
      const r = await lightCandleCall(token, visitorId(), { name: signName.trim() || undefined, place: signPlace.trim() || undefined });
      setView({ ...view, candleCount: r.candleCount });
      setNote(r.already ? t('Ya encendió una vela hoy. Gracias por acompañarnos.', 'You already lit a candle today. Thank you for being with us.') : t('Encendió una vela. Gracias por acompañarnos.', 'You lit a candle. Thank you for being with us.'));
    } catch (e) {
      setNote(e instanceof Error ? e.message : t('No se pudo encender la vela.', 'Could not light the candle.'));
    } finally {
      setBusy(false);
    }
  }

  const url = typeof window !== 'undefined' ? `${window.location.origin}/memorial/${token}` : '';
  return (
    <main className="memorial-page">
      <p className="memorial-lang"><LangSwitch /></p>
      {error && (
        <section className="memorial-missing" role="alert">
          <h1>{t('Este memorial no está disponible', 'This memorial is not available')}</h1>
          <p>{error}</p>
        </section>
      )}
      {!view && !error && <p className="setup"><span className="spin" aria-hidden="true" /> {t('Abriendo el memorial…', 'Opening the memorial…')}</p>}
      {view && (
        <>
          <MemorialCard
            view={view}
            candleSlot={
              <>
                <div className="memorial-sign">
                  <p className="cfg-hint">{t('Si quiere, diga quién es. Solo la familia lo verá.', 'If you like, tell the family who you are. Only the family will see it.')}</p>
                  <label>
                    {t('Su nombre (opcional)', 'Your name (optional)')}
                    <input type="text" name="candle-name" autoComplete="name" maxLength={CANDLE_LIMITS.name} value={signName} onChange={(e) => setSignName(e.target.value)} />
                  </label>
                  <label>
                    {t('Desde dónde (opcional)', 'From where (optional)')}
                    <input type="text" name="candle-place" maxLength={CANDLE_LIMITS.place} placeholder={t('Ej.: Guadalajara', 'E.g.: Madrid')} value={signPlace} onChange={(e) => setSignPlace(e.target.value)} />
                  </label>
                </div>
                <button type="button" className="btn memorial-candle-btn" disabled={busy} onClick={() => void candle()}>
                  {busy ? <><span className="spin" aria-hidden="true" /> {t('Encendiendo…', 'Lighting…')}</> : t('Encender una vela', 'Light a candle')}
                </button>
                {note && <p role="status" aria-live="polite" className="memorial-note">{note}</p>}
              </>
            }
          />
          <ShareMemorial url={url} name={view.name} />
          <p className="cfg-hint memorial-foot">{t('Este memorial lo comparte la familia, con cariño. Hecho con Zulemom Care.', 'This memorial is shared by the family, with love. Made with Zulemom Care.')}</p>
        </>
      )}
    </main>
  );
}
