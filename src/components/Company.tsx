import { useEffect, useState } from 'react';
import { ACTIVITIES, DAILY_DUE_HHMM, dayCare, type Tone } from '../../amplify/functions/shared/bedcare';
import { mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { attributionLabel } from '../lib/attribution';
import { useT } from '../lib/i18n';
import { formatTime, startOfTodayIso } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';
import { useBedCare } from '../lib/useBedCare';

type Props = { elder: ElderLite; recorder: string; names: ReadonlyMap<string, string>; disabled?: boolean; /** Se llama después de guardar (p. ej. para actualizar "Ahora toca"). */ onSaved?: () => void };

const ICON: Record<Tone, string> = { green: '✔', yellow: '⏰', red: '⚠', gray: '○' };
const MINUTES: [string, string][] = [['10', '10 min'], ['20', '20 min'], ['30', '30 min'], ['60', '1 hora o más']];
const MINUTES_EN: Record<string, string> = { '60': '1 hour or more' };

/**
 * Compañía y bienestar emocional en /hoy. Junta lo que ya registra la app (llamadas contestadas, voces de la
 * familia y libros escuchados) con lo que anota la cuidadora (plática, música, visita...).
 */
export default function Company({ elder, recorder, names, disabled, onSaved }: Props) {
  const client = getClient();
  const { t, l, lang } = useT();
  const { events, save } = useBedCare(elder, recorder);
  const [calls, setCalls] = useState(0);
  const [listenMin, setListenMin] = useState(0);
  const [activity, setActivity] = useState('');
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const eName = elderName(elder);
  const off = disabled || busy;

  useEffect(() => {
    const since = startOfTodayIso();
    void Promise.all([
      client.models.CallLog.listCallLogByElderIdAndStartedAt({ elderId: elder.id, startedAt: { ge: since } }),
      client.models.ListeningSession.listListeningSessionByElderIdAndStartedAt({ elderId: elder.id, startedAt: { ge: since } }),
    ]).then(([c, l]) => {
      setCalls(c.data.filter((x) => x.status === 'ANSWERED').length);
      setListenMin(Math.round(l.data.reduce((n, s) => n + (s.durationSec ?? 0), 0) / 60));
    });
  }, [client, elder.id]);

  const [now, setNow] = useState(() => new Date());
  // A las 18:00 la falta de compañía pasa a rojo aunque la pantalla siga abierta.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const today = dayCare(events, mxNow(now).ymd, now);
  const any = today.company.length > 0 || calls > 0 || listenMin > 0;
  const tone: Tone = any ? 'green' : today.dailyDue ? 'red' : 'yellow';

  async function saveActivity() {
    setBusy(true);
    try {
      const error = await save({ kind: 'COMPANIA', activity, minutes: minutes ? Number(minutes) : null, note: note.trim() || null });
      setStatus(error ? `${t('No se pudo guardar', 'Could not save')}: ${error}` : t('Anotado. Gracias por acompañarla.', 'Logged. Thank you for keeping her company.'));
      setNow(new Date());
      if (!error) {
        onSaved?.();
        setActivity('');
        setMinutes('');
        setNote('');
      }
    } finally {
      setBusy(false);
    }
  }

  const chips = (items: [string, string][], value: string, set: (v: string) => void, aria: string) => (
    <div className="quick-grid" role="group" aria-label={aria}>
      {items.map(([k, lab]) => (
        <button key={k} type="button" className={`big-btn big-btn-alt${value === k ? ' selected' : ''}`} aria-pressed={value === k} disabled={off} onClick={() => set(value === k ? '' : k)}>
          {value === k && <span aria-hidden="true">✔ </span>}
          {l(lab)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="company">
      <div className={`dose st-${tone}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[tone]}</span> {any ? t('Acompañada hoy', 'Had company today') : today.dailyDue ? t('Sin compañía registrada', 'No company logged') : t('Pendiente', 'Pending')}</p>
        <p className="dose-head">
          {any ? t(`Hoy ${eName} tuvo compañía.`, `${eName} had company today.`) : t(`Todavía no hay compañía registrada hoy. Busque un rato para estar con ${eName} antes de las ${DAILY_DUE_HHMM}.`, `No company has been logged today. Find some time to be with ${eName} before ${DAILY_DUE_HHMM}.`)}
        </p>
        <ul className="company-list">
          {today.company.map((c, i) => (
            <li key={i}>
              {formatTime(c.at)} {l(c.activity)}{c.minutes ? ` (${c.minutes} min)` : ''}{c.note ? `: ${c.note}` : ''}
              {c.by ? ` · ${attributionLabel(c.by, null, names, eName, lang)}` : ''}
            </li>
          ))}
          {calls > 0 && <li>{calls === 1 ? t('1 llamada contestada', '1 call answered') : t(`${calls} llamadas contestadas`, `${calls} calls answered`)}</li>}
          {listenMin > 0 && <li>{t(`${listenMin} min escuchando voces de la familia o libros`, `${listenMin} min listening to family voices or books`)}</li>}
        </ul>
      </div>

      <fieldset>
        <legend>{t('Anotar un rato de compañía', 'Log some time together')}</legend>
        {chips(ACTIVITIES, activity, setActivity, t('Qué hicieron', 'What you did'))}
        {activity && chips(MINUTES.map(([k, v]) => [k, lang === 'en' ? (MINUTES_EN[k] ?? v) : v] as [string, string]), minutes, setMinutes, t('Cuánto tiempo (opcional)', 'How long (optional)'))}
        {activity && (
          <label className="quick-text">
            {t('Nota (opcional)', 'Note (optional)')}
            <input value={note} onChange={(e) => setNote(e.target.value)} disabled={off} placeholder={t('Ej.: cantó con la música de Javier Solís', 'E.g.: she sang along to Javier Solís')} />
          </label>
        )}
        <button type="button" className="big-btn" disabled={off || !activity} onClick={() => void saveActivity()}>
          {t('Guardar', 'Save')}
        </button>
        <p className="hoy-status" role="status" aria-live="polite">{status}</p>
      </fieldset>

      <details className="vitals-help">
        <summary>{t('Ideas para su ánimo', 'Ideas to lift her mood')}</summary>
        <ul>
          <li>{t('Háblele de frente, despacio y por su nombre. Cuéntele las noticias de la familia.', 'Speak to her face to face, slowly and by name. Tell her the family news.')}</li>
          <li>{t('Música de su época, la radio o un libro en voz alta. En Familia > Libros libres hay audiolibros gratis.', 'Music from her time, the radio or a book read aloud. In Family > Free books there are free audiobooks.')}</li>
          <li>{t('Videollamada con los nietos, o pida a la familia que grabe un mensaje en Familia > Voces de la familia.', 'A video call with the grandchildren, or ask the family to record a message in Family > Family voices.')}</li>
          <li>{t('Fotos de la familia, abrir la cortina para que entre luz natural, y si puede, acercarla a la ventana.', 'Family photos, opening the curtain for natural light and, if possible, moving her closer to the window.')}</li>
          <li>{t('Dejarla decidir cosas pequeñas: qué ropa, qué música, a qué hora la visitan.', 'Let her decide small things: what to wear, what music, what time people visit.')}</li>
        </ul>
        <p className="help">
          {t('Si la nota triste varios días seguidos, sin ganas de comer, de hablar o de nada, coméntelo con la familia y su médico. La depresión en personas mayores es frecuente y se puede tratar.', 'If you notice her sad for several days in a row, with no desire to eat, talk or do anything, talk to the family and her doctor. Depression in older people is common and can be treated.')}
        </p>
      </details>
    </div>
  );
}
