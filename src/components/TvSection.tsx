import { useEffect, useState } from 'react';
import { alexaPhrase, programLabel, spokenTime, todaysProgram, type TvCategory } from '../../amplify/functions/shared/tv';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { TZ } from '../lib/time';
import { elderName, membersOf, type ElderLite } from '../lib/types';

type Routine = {
  id: string;
  phrase: string;
  description?: string | null;
  category?: TvCategory | null;
  scheduledTime?: string | null;
  daysOfWeek?: (number | null)[] | null;
  active?: boolean | null;
};

const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CATEGORIES: Record<TvCategory, { es: string; en: string }> = {
  NEWS: { es: 'Noticias', en: 'News' },
  NOVELA: { es: 'Novela', en: 'Soap opera' },
  MUSIC: { es: 'Música', en: 'Music' },
  MOVIE: { es: 'Película', en: 'Movie' },
  OTHER: { es: 'Otro', en: 'Other' },
};

/** Guía para crear la Rutina de Alexa, rutinas registradas y programa del día. Ver docs/TV.md. */
export default function TvSection({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const days = lang === 'en' ? DAYS_EN : DAYS;
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ phrase: '', description: '', category: 'NEWS' as TvCategory, time: '', days: [] as number[] });

  const load = () => client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }).then(({ data }) => setRoutines(data));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const { errors } = await client.models.TvRoutine.create({
      ...membersOf(elder),
      phrase: alexaPhrase(form.phrase),
      description: form.description.trim() || undefined,
      category: form.category,
      scheduledTime: /^\d{2}:\d{2}$/.test(form.time) ? form.time : undefined,
      daysOfWeek: form.days,
      active: true,
    });
    if (errors?.length) return setError(friendlyError(errors[0].message, t));
    setForm({ ...form, phrase: '', description: '', time: '', days: [] });
    void load();
  }

  const toggleDay = (d: number) =>
    setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() }));
  const program = todaysProgram(routines);

  return (
    <div>
      <p>
        {t('Alexa ya controla el Fire TV por su cuenta. Nuestra skill no puede controlarlo (Amazon no lo permite). La familia crea una ', 'Alexa already controls the Fire TV on its own. Our skill cannot control it (Amazon does not allow it). The family creates an ')}
        <strong>{t('Rutina de Alexa', 'Alexa Routine')}</strong>{t(` y aquí la registra para que la app se la sugiera a ${elderName(elder)}.`, ` and registers it here so the app suggests it to ${elderName(elder)}.`)}
      </p>

      <details>
        <summary>{t('Guía paso a paso para crear una Rutina de Alexa', 'Step-by-step guide to create an Alexa Routine')}</summary>
        <ol>
          <li>
            <strong>{t('Activar HDMI-CEC en la tele', 'Turn on HDMI-CEC on the TV')}</strong> {t('(así el Fire TV puede encender la tele). Cada marca le pone otro nombre, y el menú cambia según modelo y año:', '(so the Fire TV can turn the TV on). Each brand calls it something different, and the menu changes by model and year:')}
            <ul>
              <li>Samsung: <em>Anynet+ (HDMI-CEC)</em></li>
              <li>LG: <em>SIMPLINK (HDMI-CEC)</em></li>
              <li>Sony: <em>Bravia Sync</em> {t('o', 'or')} <em>{t('Control para HDMI', 'Control for HDMI')}</em></li>
              <li>{t('Otras marcas: busque “HDMI-CEC” o “Control HDMI”.', 'Other brands: look for “HDMI-CEC” or “HDMI Control”.')}</li>
            </ul>
          </li>
          <li>{t('En el Fire TV: Configuración, Pantalla y sonidos, y active el control de dispositivos HDMI-CEC.', 'On the Fire TV: Settings, Display & Sounds, and turn on HDMI-CEC device control.')}</li>
          <li>
            {t('Compruebe que Alexa lo ve: en la app de Alexa, Dispositivos, debe aparecer el Fire TV. Pruebe: “Alexa, enciende el Fire TV”.', 'Check that Alexa sees it: in the Alexa app, Devices, the Fire TV should appear. Try: “Alexa, turn on the Fire TV”.')}
          </li>
          <li>
            {t('En la app de Alexa: Más, Rutinas, “+”. En ', 'In the Alexa app: More, Routines, “+”. Under ')}<em>{t('Cuando', 'When')}</em> {t('elija', 'choose')} <em>{t('Tú dices', 'You say')}</em> {t('y escriba la frase sin la palabra Alexa, por ejemplo “quiero ver las noticias”.', 'and type the phrase without the word Alexa, for example “quiero ver las noticias”.')}
          </li>
          <li>
            {t('En ', 'Under ')}<em>{t('Acciones', 'Actions')}</em>: {t('(1) el Fire TV, encender; (2) si hace falta, una pausa de unos segundos; (3) una acción personalizada con lo que debe pasar, por ejemplo “abre YouTube y busca noticias en vivo”.', '(1) the Fire TV, turn on; (2) if needed, a pause of a few seconds; (3) a custom action with what should happen, for example “abre YouTube y busca noticias en vivo”.')}
          </li>
          <li>{t('Guarde la rutina. Pruebe la frase completa frente a la tele: “Alexa, quiero ver las noticias”.', 'Save the routine. Test the full phrase in front of the TV: “Alexa, quiero ver las noticias”.')}</li>
          <li>{t('Registre la rutina abajo con la ', 'Register the routine below with the ')}<strong>{t('misma frase', 'same phrase')}</strong>{t(', para que la app se la sugiera.', ', so the app suggests it to her.')}</li>
        </ol>
        <p>
          <strong>{t('Límites:', 'Limits:')}</strong> {t('los canales de cable o de Izzi con su propia caja normalmente no se controlan con Alexa: la caja se maneja con su propio control remoto. Lo que sí funciona bien: YouTube, Netflix, Prime Video y otras apps del Fire TV. Los nombres de las pantallas de la app de Alexa pueden variar con la versión.', 'cable or Izzi channels with their own box usually cannot be controlled with Alexa: the box is operated with its own remote. What does work well: YouTube, Netflix, Prime Video and other Fire TV apps. The screen names in the Alexa app may vary by version.')}
        </p>
      </details>

      <h3>{t('Registrar una rutina', 'Register a routine')}</h3>
      <form onSubmit={(e) => void add(e)}>
        <p>
          <label>{t('Frase', 'Phrase')} <input required size={34} value={form.phrase} onChange={(e) => setForm({ ...form, phrase: e.target.value })} placeholder="Alexa, quiero ver las noticias" /></label>
        </p>
        <p>
          <label>{t('Qué hace', 'What it does')} <input size={44} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={t('Prende la tele y pone el noticiero en YouTube', 'Turns on the TV and plays the news on YouTube')} /></label>
        </p>
        <p>
          <label>
            {t('Tipo', 'Type')}{' '}
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TvCategory })}>
              {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{t(v.es, v.en)}</option>)}
            </select>
          </label>{' '}
          <label>{t('Hora', 'Time')} ({TZ}) <input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
        </p>
        <p>
          {t('Días (vacío = todos):', 'Days (empty = all):')}{' '}
          {days.map((d, i) => (
            <label key={d}>
              <input type="checkbox" checked={form.days.includes(i)} onChange={() => toggleDay(i)} /> {d}{' '}
            </label>
          ))}
        </p>
        <button className="btn" type="submit">{t('Guardar rutina', 'Save routine')}</button>
      </form>
      {error && <p role="alert">{error}</p>}

      <h3>{t('Programa del día', "Today's schedule")}</h3>
      {program.length === 0 ? (
        <p className="empty">{t('Hoy no hay programas con hora. Al registrar una rutina, ponga la hora (por ejemplo 19:00 para su novela).', 'There are no timed shows today. When registering a routine, set the time (for example 19:00 for her soap opera).')}</p>
      ) : (
        <ul>
          {program.map((r) => (
            <li key={r.id}>
              <strong>{r.scheduledTime}</strong> {lang === 'en' ? `(${CATEGORIES[r.category ?? 'OTHER'].en}). She will say: ` : `(${spokenTime(r.scheduledTime!)}): ${programLabel(r.category, 'USTED')}. Ella dirá: `}<em>{r.phrase}</em>
            </li>
          ))}
        </ul>
      )}

      <h3>{t('Rutinas registradas', 'Registered routines')}</h3>
      <ul>
        {routines.map((r) => (
          <li key={r.id}>
            <em>{r.phrase}</em>{r.description ? `: ${r.description}` : ''} ({t(CATEGORIES[r.category ?? 'OTHER'].es, CATEGORIES[r.category ?? 'OTHER'].en)}
            {r.scheduledTime ? `, ${r.scheduledTime}` : ''}
            {r.daysOfWeek?.length ? `, ${r.daysOfWeek.map((d) => days[d ?? 0]).join(' ')}` : ''}){' '}
            <label>
              <input type="checkbox" checked={r.active !== false} onChange={() => client.models.TvRoutine.update({ id: r.id, active: r.active === false }).then(load)} /> {t('activa', 'active')}
            </label>{' '}
            <button type="button" className="btn" onClick={() => void client.models.TvRoutine.delete({ id: r.id }).then(load)}>{t('Quitar', 'Remove')}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
