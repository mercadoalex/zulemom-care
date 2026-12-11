import { useEffect, useState } from 'react';
import { ACTIVITIES, DAILY_DUE_HHMM, dayCare, type Tone } from '../../amplify/functions/shared/bedcare';
import { mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { attributionLabel } from '../lib/attribution';
import { formatTime, startOfTodayIso } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';
import { useBedCare } from '../lib/useBedCare';

type Props = { elder: ElderLite; recorder: string; names: ReadonlyMap<string, string>; disabled?: boolean; /** Se llama después de guardar (p. ej. para actualizar "Ahora toca"). */ onSaved?: () => void };

const ICON: Record<Tone, string> = { green: '✔', yellow: '⏰', red: '⚠', gray: '○' };
const MINUTES: [string, string][] = [['10', '10 min'], ['20', '20 min'], ['30', '30 min'], ['60', '1 hora o más']];

/**
 * Compañía y bienestar emocional en /hoy. Junta lo que ya registra la app (llamadas contestadas, voces de la
 * familia y libros escuchados) con lo que anota la cuidadora (plática, música, visita...).
 */
export default function Company({ elder, recorder, names, disabled, onSaved }: Props) {
  const client = getClient();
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
      setStatus(error ? `No se pudo guardar: ${error}` : 'Anotado. Gracias por acompañarla.');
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
      {items.map(([k, l]) => (
        <button key={k} type="button" className={`big-btn big-btn-alt${value === k ? ' selected' : ''}`} aria-pressed={value === k} disabled={off} onClick={() => set(value === k ? '' : k)}>
          {value === k && <span aria-hidden="true">✔ </span>}
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <div className="company">
      <div className={`dose st-${tone}`}>
        <p className="st-badge"><span aria-hidden="true">{ICON[tone]}</span> {any ? 'Acompañada hoy' : today.dailyDue ? 'Sin compañía registrada' : 'Pendiente'}</p>
        <p className="dose-head">
          {any ? `Hoy ${eName} tuvo compañía.` : `Todavía no hay compañía registrada hoy. Busque un rato para estar con ${eName} antes de las ${DAILY_DUE_HHMM}.`}
        </p>
        <ul className="company-list">
          {today.company.map((c, i) => (
            <li key={i}>
              {formatTime(c.at)} {c.activity}{c.minutes ? ` (${c.minutes} min)` : ''}{c.note ? `: ${c.note}` : ''}
              {c.by ? ` · ${attributionLabel(c.by, null, names, eName)}` : ''}
            </li>
          ))}
          {calls > 0 && <li>{calls === 1 ? '1 llamada contestada' : `${calls} llamadas contestadas`}</li>}
          {listenMin > 0 && <li>{listenMin} min escuchando voces de la familia o libros</li>}
        </ul>
      </div>

      <fieldset>
        <legend>Anotar un rato de compañía</legend>
        {chips(ACTIVITIES, activity, setActivity, 'Qué hicieron')}
        {activity && chips(MINUTES, minutes, setMinutes, 'Cuánto tiempo (opcional)')}
        {activity && (
          <label className="quick-text">
            Nota (opcional)
            <input value={note} onChange={(e) => setNote(e.target.value)} disabled={off} placeholder="Ej.: cantó con la música de Javier Solís" />
          </label>
        )}
        <button type="button" className="big-btn" disabled={off || !activity} onClick={() => void saveActivity()}>
          Guardar
        </button>
        <p className="hoy-status" role="status" aria-live="polite">{status}</p>
      </fieldset>

      <details className="vitals-help">
        <summary>Ideas para su ánimo</summary>
        <ul>
          <li>Háblele de frente, despacio y por su nombre. Cuéntele las noticias de la familia.</li>
          <li>Música de su época, la radio o un libro en voz alta. En Familia &gt; Libros libres hay audiolibros gratis.</li>
          <li>Videollamada con los nietos, o pida a la familia que grabe un mensaje en Familia &gt; Voces de la familia.</li>
          <li>Fotos de la familia, abrir la cortina para que entre luz natural, y si puede, acercarla a la ventana.</li>
          <li>Dejarla decidir cosas pequeñas: qué ropa, qué música, a qué hora la visitan.</li>
        </ul>
        <p className="help">
          Si la nota triste varios días seguidos, sin ganas de comer, de hablar o de nada, coméntelo con la familia y su médico. La depresión en
          personas mayores es frecuente y se puede tratar.
        </p>
      </details>
    </div>
  );
}
