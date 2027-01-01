import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon, { type IconName } from '../components/Icon';
import Breadcrumb from '../components/Breadcrumb';
import Entretenimiento from '../components/Entretenimiento';
import { entSubs } from '../lib/entertainment';
import { newsOn } from '../../amplify/functions/shared/news';
import { mxNow } from '../../amplify/functions/shared/time';
import AlertsList from '../components/AlertsList';
import ChangeHistory from '../components/ChangeHistory';
import CallsToday from '../components/CallsToday';
import FamilyPhotos from '../components/FamilyPhotos';
import FamilyNews from '../components/FamilyNews';
import Coverage from '../components/Coverage';
import PhoneContacts from '../components/PhoneContacts';
import VoiceRecorder from '../components/VoiceRecorder';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { phoneEnabled } from '../lib/phone';
import { useRole } from '../lib/roles';
import { useAdmin } from '../lib/useAdmin';
import Memorials from '../components/Memorials';
import { useElder } from '../lib/useElder';
import { elderName, membersOf, type ElderLite } from '../lib/types';

const CODE_TTL_MIN = 15;

type SectionId = 'memoriales' | 'noticias' | 'cobertura' | 'alertas' | 'fotos' | 'entretenimiento' | 'telefono' | 'alexa' | 'historial';

/**
 * Familia: antes era una sola página muy larga. Ahora es un tablero de secciones con ícono (como Configuración):
 *   /familia            -> las secciones, con un resumen
 *   /familia/<sección>  -> una sola sección, con el menú de secciones arriba para cambiar sin regresar
 */
export default function Familia() {
  const client = getClient();
  const { t } = useT();
  const role = useRole();
  const canEdit = role === 'FAMILY';
  const { elders, elder, elderId, setElderId } = useElder();
  const circleId = elder?.careCircleId;
  const { isAdmin, emptyCircleId } = useAdmin();
  const { seccion, sub } = useParams();
  // Resumen en las tarjetas: alertas sin resolver y noticias de hoy.
  const [counts, setCounts] = useState<{ alerts: number; news: number; memorials: number } | null>(null);
  useEffect(() => {
    if (!elderId) return;
    let alive = true;
    void Promise.all([
      client.models.Alert.listAlertByElderId({ elderId }, { filter: { resolved: { ne: true } } }),
      client.models.FamilyNews.listFamilyNewsByElderId({ elderId }),
      circleId ? client.models.Memorial.listMemorialByCareCircleId({ careCircleId: circleId }) : Promise.resolve({ data: [] as unknown[] }),
    ]).then(([a, n, m]) => alive && setCounts({ alerts: a.data.length, news: newsOn(n.data, mxNow().ymd).length, memorials: m.data.length }));
    return () => {
      alive = false;
    };
  }, [client, elderId, circleId, seccion]);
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
    { id: 'noticias', icon: 'bell', title: t(`Noticias para ${nm}`, `News for ${nm}`), short: t('Noticias', 'News'), desc: t('Cumpleaños y noticias que su tableta y su Alexa le dicen.', 'Birthdays and news that her tablet and her Alexa tell her.'), badge: counts?.news ? t(`${counts.news} hoy`, `${counts.news} today`) : undefined },
    { id: 'cobertura', icon: 'calendar', title: t('Cuidadora y respaldo', 'Caregiver and backup'), short: t('Cuidadora', 'Caregiver'), desc: t('Calendario de descansos, quién la cubre y pedir reemplazo.', 'Calendar of days off, who covers, and requesting a replacement.') },
    { id: 'alertas', icon: 'alert', title: t('Alertas', 'Alerts'), short: t('Alertas', 'Alerts'), desc: t('Lo que pidió una decisión o fue urgente.', 'What needed a decision or was urgent.'), badge: counts?.alerts ? t(`${counts.alerts} sin resolver`, `${counts.alerts} unresolved`) : undefined },
    { id: 'fotos', icon: 'image', title: t('Fotos y voces', 'Photos and voices'), short: t('Fotos y voces', 'Photos and voices'), desc: t('Lo que ve y escucha en su tableta: fotos de la familia y mensajes de voz.', 'What she sees and hears on her tablet: family photos and voice messages.') },
    { id: 'entretenimiento', icon: 'smile', title: t('Entretenimiento', 'Entertainment'), short: t('Entretenimiento', 'Entertainment'), desc: t('Lo que escuchó hoy, su librero, libros libres y la tele.', 'What she listened to today, her shelf, free books and TV.') },
    { id: 'telefono', icon: 'users', title: t('Teléfono', 'Phone'), short: t('Teléfono', 'Phone'), desc: phoneEnabled ? t('Quién puede llamarle y las llamadas de hoy.', 'Who can call her and today\'s calls.') : t('Los contactos que podrán llamarle. Las llamadas todavía no están disponibles.', 'The contacts who will be able to call her. Calls are not available yet.') },
    { id: 'alexa', icon: 'tablet', title: 'Alexa', short: 'Alexa', desc: t('Vincular su Echo con un código y los recordatorios de pastillas.', 'Link her Echo with a code, and the pill reminders.') },
    ...(counts?.memorials ? [{ id: 'memoriales' as const, icon: 'heart' as const, title: t('Memoriales', 'Memorials'), short: t('Memoriales', 'Memorials'), desc: t('El recuerdo de quienes ya no están, y un lugar para dejarles un mensaje.', 'In memory of those who are no longer with us, and a place to leave a message.'), badge: t(`${counts.memorials}`, `${counts.memorials}`) }] : []),
    { id: 'historial', icon: 'list', title: t('Historial de cambios', 'Change history'), short: t('Historial', 'History'), desc: t('Quién cambió qué y cuándo: medicinas, datos y equipo.', 'Who changed what and when: medications, details and team.') },
  ];
  const current = sections.find((x) => x.id === seccion);

  // Ruta completa: Inicio › Familia › Noticias (y, en Entretenimiento, › Audible).
  const entSub = current?.id === 'entretenimiento' ? entSubs(t, nm).find((x) => x.id === sub) : undefined;
  const crumbs = current
    ? [
        { label: t('Inicio', 'Home'), to: '/hoy' },
        { label: t('Familia', 'Family'), to: '/familia' },
        { label: current.short, ...(entSub ? { to: `/familia/${current.id}` } : {}) },
        ...(entSub ? [{ label: entSub.short }] : []),
      ]
    : [{ label: t('Inicio', 'Home'), to: '/hoy' }, { label: t('Familia', 'Family') }];

  return (
    <section aria-labelledby="t-familia">
      <Breadcrumb items={crumbs} />
      <h1 id="t-familia">{t('Familia', 'Family')}</h1>
      {elders.length > 1 && (
        <p>
          <label>
            {t('Persona', 'Person')}{' '}
            <select value={elderId} onChange={(e) => { setElderId(e.target.value); setCode(''); }}>
              {elders.map((e) => (
                <option key={e.id} value={e.id}>{elderName(e)}</option>
              ))}
            </select>
          </label>
        </p>
      )}
      {!elder && !emptyCircleId && (
        <p className="empty">
          {t('Todavía no hay una persona registrada. Regístrela en ', 'No person has been registered yet. Register her in ')}<Link to="/configuracion">{t('Configuración', 'Settings')}</Link>.
        </p>
      )}
      {!elder && emptyCircleId && (
        <>
          <p className="empty">
            {t('Hoy no hay una persona registrada en este círculo. ', 'There is no person registered in this circle today. ')}
            {isAdmin && <Link to="/configuracion">{t('Registrar a otra persona', 'Register another person')}</Link>}
          </p>
          <h2 className="cfg-head-h">
            <span className="cfg-h1-ico" aria-hidden="true"><Icon name="heart" size={28} /></span> {t('Memoriales', 'Memorials')}
          </h2>
          <Memorials careCircleId={emptyCircleId} isAdmin={isAdmin} openId={seccion === 'memoriales' ? sub : undefined} />
        </>
      )}

      {elder && !current && (
        <>
          <p className="cfg-intro">{t(`¿Qué quiere ver? Elija una sección. Datos de ${elderName(elder)}, equipo y avisos: `, `What do you want to see? Pick a section. ${elderName(elder)}'s details, team and notifications: `)}<Link to="/configuracion">{t('Configuración', 'Settings')}</Link>.</p>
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
          <nav className="cfg-crumbs" aria-label={t('Secciones de Familia', 'Family sections')}>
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

          {current.id === 'memoriales' && <Memorials careCircleId={elder.careCircleId} isAdmin={isAdmin} openId={sub} />}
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
          <h3>{t('Fotos de la familia', 'Family photos')}</h3>
          <FamilyPhotos elder={elder} canEdit={canEdit} />

          <h3>{t('Voces de la familia', 'Family voices')}</h3>
          <VoiceRecorder elder={elder} />

            </>
          )}
          {current.id === 'entretenimiento' && <Entretenimiento elder={elder} sub={sub} />}
          {current.id === 'telefono' && (
            <>
          <h3>{t('Contactos del teléfono', 'Phone contacts')}</h3>
          <PhoneContacts elder={elder} />

          {phoneEnabled && (
            <>
              <h3>{t('Llamadas de hoy', 'Calls today')}</h3>
              <CallsToday elder={elder} />
            </>
          )}

            </>
          )}
          {current.id === 'historial' && <ChangeHistory key={`hist-${elder.id}`} elder={elder} />}
          {current.id === 'alexa' && (
            <>
                    <p>
            {t('Genere un código y dígalo una vez a Alexa: “Alexa, abre mi cuidadora” y luego “mi código es…”. Vence en', 'Generate a code and say it once to Alexa: “Alexa, abre mi cuidadora” and then “mi código es…”. It expires in')}{' '}
            {CODE_TTL_MIN} {t('minutos', 'minutes')}.
          </p>
          <p>
            <button type="button" className="btn" onClick={() => void generateCode(elder)}>
              {t(`Generar código para ${elderName(elder)}`, `Generate a code for ${elderName(elder)}`)}
            </button>{' '}
            {code && <strong aria-live="polite" className="code">{code}</strong>}
          </p>
          {canEdit && reminders.length > 0 && (
            <p>
              <label>
                <input type="checkbox" checked={reminders.every((r) => r.enabled)} onChange={(e) => void toggleReminders(e.target.checked)} />{' '}
                {t(`Recordatorios de pastillas en Alexa (a cada hora de toma, Alexa le dice: “${elderName(elder)}, es hora de tu pastilla”)`, `Pill reminders on Alexa (at each dose time, Alexa tells her: “${elderName(elder)}, es hora de tu pastilla”, in Spanish)`)}
              </label>
              <br />
              <small>{t(`Después de activarlos, ${elderName(elder)} o usted deben aceptar el permiso en la app de Alexa (aparece una tarjeta al abrir la skill).`, `After turning them on, ${elderName(elder)} or you must accept the permission in the Alexa app (a card appears when the skill opens).`)}</small>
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
