import { useEffect, useState } from 'react';
import { alexaPhrase, programLabel, spokenTime, todaysProgram, type TvCategory } from '../../amplify/functions/shared/tv';
import { getClient } from '../lib/client';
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
const CATEGORIES: Record<TvCategory, string> = { NEWS: 'Noticias', NOVELA: 'Novela', MUSIC: 'Música', MOVIE: 'Película', OTHER: 'Otro' };

/** Guía para crear la Rutina de Alexa, rutinas registradas y programa del día. Ver docs/TV.md. */
export default function TvSection({ elder }: { elder: ElderLite }) {
  const client = getClient();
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
    if (errors?.length) return setError(errors[0].message);
    setForm({ ...form, phrase: '', description: '', time: '', days: [] });
    void load();
  }

  const toggleDay = (d: number) =>
    setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() }));
  const program = todaysProgram(routines);

  return (
    <div>
      <p>
        Alexa ya controla el Fire TV por su cuenta. Nuestra skill no puede controlarlo (Amazon no lo permite). La familia
        crea una <strong>Rutina de Alexa</strong> y aquí la registra para que la app se la sugiera a {elderName(elder)}.
      </p>

      <details>
        <summary>Guía paso a paso para crear una Rutina de Alexa</summary>
        <ol>
          <li>
            <strong>Activar HDMI-CEC en la tele</strong> (así el Fire TV puede encender la tele). Cada marca le pone otro nombre, y el menú
            cambia según modelo y año:
            <ul>
              <li>Samsung: <em>Anynet+ (HDMI-CEC)</em></li>
              <li>LG: <em>SIMPLINK (HDMI-CEC)</em></li>
              <li>Sony: <em>Bravia Sync</em> o <em>Control para HDMI</em></li>
              <li>Otras marcas: busque “HDMI-CEC” o “Control HDMI”.</li>
            </ul>
          </li>
          <li>En el Fire TV: Configuración, Pantalla y sonidos, y active el control de dispositivos HDMI-CEC.</li>
          <li>
            Compruebe que Alexa lo ve: en la app de Alexa, Dispositivos, debe aparecer el Fire TV. Pruebe: “Alexa, enciende el Fire TV”.
          </li>
          <li>
            En la app de Alexa: Más, Rutinas, “+”. En <em>Cuando</em> elija <em>Tú dices</em> y escriba la frase sin la palabra Alexa, por ejemplo
            “quiero ver las noticias”.
          </li>
          <li>
            En <em>Acciones</em>: (1) el Fire TV, encender; (2) si hace falta, una pausa de unos segundos; (3) una acción personalizada con lo que
            debe pasar, por ejemplo “abre YouTube y busca noticias en vivo”.
          </li>
          <li>Guarde la rutina. Pruebe la frase completa frente a la tele: “Alexa, quiero ver las noticias”.</li>
          <li>Registre la rutina abajo con la <strong>misma frase</strong>, para que la app se la sugiera.</li>
        </ol>
        <p>
          <strong>Límites:</strong> los canales de cable o de Izzi con su propia caja normalmente no se controlan con Alexa: la caja se maneja con su propio
          control remoto. Lo que sí funciona bien: YouTube, Netflix, Prime Video y otras apps del Fire TV. Los nombres de las pantallas de la app de Alexa
          pueden variar con la versión.
        </p>
      </details>

      <h3>Registrar una rutina</h3>
      <form onSubmit={(e) => void add(e)}>
        <p>
          <label>Frase <input required size={34} value={form.phrase} onChange={(e) => setForm({ ...form, phrase: e.target.value })} placeholder="Alexa, quiero ver las noticias" /></label>
        </p>
        <p>
          <label>Qué hace <input size={44} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Prende la tele y pone el noticiero en YouTube" /></label>
        </p>
        <p>
          <label>
            Tipo{' '}
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TvCategory })}>
              {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>{' '}
          <label>Hora ({TZ}) <input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
        </p>
        <p>
          Días (vacío = todos):{' '}
          {DAYS.map((d, i) => (
            <label key={d}>
              <input type="checkbox" checked={form.days.includes(i)} onChange={() => toggleDay(i)} /> {d}{' '}
            </label>
          ))}
        </p>
        <button className="btn" type="submit">Guardar rutina</button>
      </form>
      {error && <p role="alert">{error}</p>}

      <h3>Programa del día</h3>
      {program.length === 0 ? (
        <p className="empty">Hoy no hay programas con hora. Al registrar una rutina, ponga la hora (por ejemplo 19:00 para su novela).</p>
      ) : (
        <ul>
          {program.map((r) => (
            <li key={r.id}>
              <strong>{r.scheduledTime}</strong> ({spokenTime(r.scheduledTime!)}): {programLabel(r.category).replace(/^tu /, 'su ')}. Ella dirá: <em>{r.phrase}</em>
            </li>
          ))}
        </ul>
      )}

      <h3>Rutinas registradas</h3>
      <ul>
        {routines.map((r) => (
          <li key={r.id}>
            <em>{r.phrase}</em>{r.description ? `: ${r.description}` : ''} ({CATEGORIES[r.category ?? 'OTHER']}
            {r.scheduledTime ? `, ${r.scheduledTime}` : ''}
            {r.daysOfWeek?.length ? `, ${r.daysOfWeek.map((d) => DAYS[d ?? 0]).join(' ')}` : ''}){' '}
            <label>
              <input type="checkbox" checked={r.active !== false} onChange={() => client.models.TvRoutine.update({ id: r.id, active: r.active === false }).then(load)} /> activa
            </label>{' '}
            <button type="button" className="btn" onClick={() => void client.models.TvRoutine.delete({ id: r.id }).then(load)}>Quitar</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
