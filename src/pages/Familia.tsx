import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon, { type IconName } from '../components/Icon';
import { newsOn } from '../../amplify/functions/shared/news';
import { mxNow } from '../../amplify/functions/shared/time';
import AlertsList from '../components/AlertsList';
import ChangeHistory from '../components/ChangeHistory';
import BookShelf from '../components/BookShelf';
import FreeBooks from '../components/FreeBooks';
import CallsToday from '../components/CallsToday';
import FamilyPhotos from '../components/FamilyPhotos';
import FamilyNews from '../components/FamilyNews';
import Coverage from '../components/Coverage';
import ListeningToday from '../components/ListeningToday';
import PhoneContacts from '../components/PhoneContacts';
import TvSection from '../components/TvSection';
import VoiceRecorder from '../components/VoiceRecorder';
import { getClient } from '../lib/client';
import { useRole } from '../lib/roles';
import { useElder } from '../lib/useElder';
import { elderName, membersOf, type ElderLite } from '../lib/types';

const CODE_TTL_MIN = 15;

type SectionId = 'noticias' | 'cobertura' | 'alertas' | 'fotos' | 'entretenimiento' | 'telefono' | 'alexa' | 'historial';

/**
 * Familia: antes era una sola página muy larga. Ahora es un tablero de secciones con ícono (como Configuración):
 *   /familia            -> las secciones, con un resumen
 *   /familia/<sección>  -> una sola sección, con el menú de secciones arriba para cambiar sin regresar
 */
export default function Familia() {
  const client = getClient();
  const role = useRole();
  const canEdit = role === 'FAMILY';
  const { elders, elder, elderId, setElderId } = useElder();
  const { seccion } = useParams();
  // Resumen en las tarjetas: alertas sin resolver y noticias de hoy.
  const [counts, setCounts] = useState<{ alerts: number; news: number } | null>(null);
  useEffect(() => {
    if (!elderId) return;
    let alive = true;
    void Promise.all([
      client.models.Alert.listAlertByElderId({ elderId }, { filter: { resolved: { ne: true } } }),
      client.models.FamilyNews.listFamilyNewsByElderId({ elderId }),
    ]).then(([a, n]) => alive && setCounts({ alerts: a.data.length, news: newsOn(n.data, mxNow().ymd).length }));
    return () => {
      alive = false;
    };
  }, [client, elderId, seccion]);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [reminders, setReminders] = useState<{ id: string; enabled: boolean }[]>([]);

  useEffect(() => {
    if (!elderId) return;
    client.models.AlexaLink.listAlexaLinkByElderId({ elderId }, { filter: { status: { eq: 'LINKED' } } }).then(({ data }) =>
      setReminders(data.map((l) => ({ id: l.id, enabled: l.remindersEnabled === true }))),
    );
  }, [client, elderId]);

  async function toggleReminders(enabled: boolean) {
    setError('');
    for (const l of reminders) {
      const { errors } = await client.models.AlexaLink.update({ id: l.id, remindersEnabled: enabled });
      if (errors?.length) return setError(errors[0].message);
    }
    setReminders(reminders.map((l) => ({ ...l, enabled })));
  }

  // Código de 6 dígitos que Zulemom/cuidador dicta una sola vez a Alexa (sin account linking OAuth).
  async function generateCode(e: ElderLite) {
    setError('');
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const c = String(100000 + (buf[0] % 900000));
    const { errors } = await client.models.AlexaLink.create({
      ...membersOf(e),
      code: c,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
    });
    if (errors?.length) return setError(errors[0].message);
    setCode(c);
  }

  const nm = elder ? elderName(elder) : '';
  const sections: { id: SectionId; icon: IconName; title: string; short: string; desc: string; badge?: string }[] = [
    { id: 'noticias', icon: 'bell', title: `Noticias para ${nm}`, short: 'Noticias', desc: `Cumpleaños y noticias que su tableta y su Alexa le dicen.`, badge: counts?.news ? `${counts.news} hoy` : undefined },
    { id: 'cobertura', icon: 'calendar', title: 'Cuidadora y respaldo', short: 'Cuidadora', desc: 'Calendario de descansos, quién la cubre y pedir reemplazo.' },
    { id: 'alertas', icon: 'alert', title: 'Alertas', short: 'Alertas', desc: 'Lo que pidió una decisión o fue urgente.', badge: counts?.alerts ? `${counts.alerts} sin resolver` : undefined },
    { id: 'fotos', icon: 'image', title: 'Fotos y voces', short: 'Fotos y voces', desc: 'Lo que ve y escucha en su tableta: fotos de la familia y mensajes de voz.' },
    { id: 'entretenimiento', icon: 'smile', title: 'Entretenimiento', short: 'Entretenimiento', desc: 'Lo que escuchó hoy, su estante, libros libres y la tele.' },
    { id: 'telefono', icon: 'users', title: 'Teléfono', short: 'Teléfono', desc: 'Quién puede llamarle y las llamadas de hoy.' },
    { id: 'alexa', icon: 'tablet', title: 'Alexa', short: 'Alexa', desc: 'Vincular su Echo con un código y los recordatorios de pastillas.' },
    { id: 'historial', icon: 'list', title: 'Historial de cambios', short: 'Historial', desc: 'Quién cambió qué y cuándo: medicinas, datos y equipo.' },
  ];
  const current = sections.find((x) => x.id === seccion);

  return (
    <section aria-labelledby="t-familia">
      <h1 id="t-familia">Familia</h1>
      {elders.length > 1 && (
        <p>
          <label>
            Persona{' '}
            <select value={elderId} onChange={(e) => { setElderId(e.target.value); setCode(''); }}>
              {elders.map((e) => (
                <option key={e.id} value={e.id}>{elderName(e)}</option>
              ))}
            </select>
          </label>
        </p>
      )}
      {!elder && (
        <p className="empty">
          Todavía no hay una persona registrada. Regístrela en <Link to="/configuracion">Configuración</Link>.
        </p>
      )}

      {elder && !current && (
        <>
          <p className="cfg-intro">¿Qué quiere ver? Elija una sección. Datos de {elderName(elder)}, equipo y avisos: <Link to="/configuracion">Configuración</Link>.</p>
          <ul className="cfg-hub">
            {sections.map((x) => (
              <li key={x.id}>
                <Link className="cfg-tile" to={`/familia/${x.id}`}>
                  <span className="cfg-tile-ico" aria-hidden="true"><Icon name={x.icon} size={28} /></span>
                  <span className="cfg-tile-text">
                    <strong>{x.title}</strong>
                    <span>{x.desc}</span>
                    {x.badge && <span className="cfg-badge">{x.badge}</span>}
                  </span>
                  <Icon name="chevron" size={22} className="cfg-tile-go" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {elder && current && (
        <>
          <nav className="cfg-crumbs" aria-label="Secciones de Familia">
            <Link to="/familia" className="cfg-back">
              <Icon name="chevron" size={18} className="cfg-back-ico" /> Familia
            </Link>
            <ul className="cfg-tabs">
              {sections.map((x) => (
                <li key={x.id}>
                  <Link to={`/familia/${x.id}`} aria-current={x.id === current.id ? 'page' : undefined} title={x.title}>
                    <Icon name={x.icon} size={20} /> <span>{x.short}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <h2 className="cfg-head-h">
            <span className="cfg-h1-ico" aria-hidden="true"><Icon name={current.icon} size={28} /></span> {current.title}
          </h2>

          {current.id === 'noticias' && (
            <>
                    <FamilyNews elder={elder} canCreate={role === 'FAMILY' || role === 'CAREGIVER'} canDelete={canEdit} />

            </>
          )}
          {current.id === 'cobertura' && (
            <>
                    <Coverage elder={elder} canEdit={canEdit} />

            </>
          )}
          {current.id === 'alertas' && (
            <>
                    <AlertsList elder={elder} />

            </>
          )}
          {current.id === 'fotos' && (
            <>
          <h3>Fotos de la familia</h3>
          <FamilyPhotos elder={elder} canEdit={canEdit} />

          <h3>Voces de la familia</h3>
          <VoiceRecorder elder={elder} />

            </>
          )}
          {current.id === 'entretenimiento' && (
            <>
          <h3>Entretenimiento de hoy</h3>
          <ListeningToday elder={elder} />
          {/* TODO: DailySummary del día (client.generations.dailySummary) con los minutos escuchados en `events`. */}

          <h3>Estante de {elderName(elder)}</h3>
          <BookShelf elder={elder} />

          <h3>Libros libres</h3>
          <FreeBooks elder={elder} />

          <h3>Tele</h3>
          <TvSection elder={elder} />

            </>
          )}
          {current.id === 'telefono' && (
            <>
          <h3>Contactos del teléfono</h3>
          <PhoneContacts elder={elder} />

          <h3>Llamadas de hoy</h3>
          <CallsToday elder={elder} />

            </>
          )}
          {current.id === 'historial' && <ChangeHistory key={`hist-${elder.id}`} elder={elder} />}
          {current.id === 'alexa' && (
            <>
                    <p>
            Genere un código y dígalo una vez a Alexa: “Alexa, abre mi cuidadora” y luego “mi código es…”. Vence en{' '}
            {CODE_TTL_MIN} minutos.
          </p>
          <p>
            <button type="button" className="btn" onClick={() => void generateCode(elder)}>
              Generar código para {elderName(elder)}
            </button>{' '}
            {code && <strong aria-live="polite" className="code">{code}</strong>}
          </p>
          {canEdit && reminders.length > 0 && (
            <p>
              <label>
                <input type="checkbox" checked={reminders.every((r) => r.enabled)} onChange={(e) => void toggleReminders(e.target.checked)} />{' '}
                Recordatorios de pastillas en Alexa (a cada hora de toma, Alexa le dice: “{elderName(elder)}, es hora de su pastilla”)
              </label>
              <br />
              <small>Después de activarlos, {elderName(elder)} o usted deben aceptar el permiso en la app de Alexa (aparece una tarjeta al abrir la skill).</small>
            </p>
          )}
          {error && <p role="alert">{error}</p>}
            </>
          )}
        </>
      )}
    </section>
  );
}
