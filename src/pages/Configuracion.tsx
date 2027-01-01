import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CareTeam from '../components/CareTeam';
import BackupContacts from '../components/BackupContacts';
import TabletLinks from '../components/TabletLinks';
import ElderConfig from '../components/ElderConfig';
import Breadcrumb from '../components/Breadcrumb';
import Icon, { type IconName } from '../components/Icon';
import NotificationPrefs from '../components/NotificationPrefs';
import NotificationsSent from '../components/NotificationsSent';
import DeleteAccount from '../components/DeleteAccount';
import ExportData from '../components/ExportData';
import RegisterElder from '../components/RegisterElder';
import BajaPersona from '../components/BajaPersona';
import AdminOnlyNotice from '../components/AdminOnlyNotice';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { myIdentity, sameUser } from '../lib/identity';
import { useSession } from '../lib/session';
import { elderName, type ElderLite } from '../lib/types';
import { ADMIN_CHANGED, useAdmin } from '../lib/useAdmin';
import { notifyEldersChanged, useElder } from '../lib/useElder';
import { ELDERS_LIMIT_MESSAGE, MAX_ELDERS_PER_CIRCLE } from '../../amplify/functions/shared/elder-validation';
import { useConfirm } from '../lib/confirm';

type SectionId = 'persona' | 'equipo' | 'respaldo' | 'tableta' | 'avisos' | 'personas' | 'admin';
type Member = { id: string; displayName: string; role?: string | null; active?: boolean | null; cognitoSub?: string | null };

/**
 * Configuración: solo el administrador del círculo (quien registró a la persona). Antes era una página larga con todo
 * junto; ahora es un tablero de secciones con ícono, para ir directo a la tarea:
 *   /configuracion            -> las secciones, con un resumen de cada una
 *   /configuracion/<sección>  -> una sola sección, con el menú de secciones arriba para cambiar sin regresar
 * Lo de cada quien (sus datos y sus avisos) está en Mi cuenta (/cuenta), para todos.
 */
export default function Configuracion() {
  const { t } = useT();
  const { seccion } = useParams();
  const { elders, elder, elderId, setElderId } = useElder();
  const { isAdmin, canSetup, loaded, emptyCircleId } = useAdmin();
  const [members, setMembers] = useState<Member[]>([]);
  const client = getClient();

  const circleId = elder?.careCircleId;
  useEffect(() => {
    if (!circleId || !isAdmin) return;
    let alive = true;
    client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: circleId }).then(({ data }) => alive && setMembers(data));
    return () => {
      alive = false;
    };
  }, [client, circleId, isAdmin, seccion]);

  const registered = (id: string) => {
    setElderId(id);
    notifyEldersChanged();
    window.dispatchEvent(new Event(ADMIN_CHANGED));
  };

  if (!loaded) return <p className="empty">{t('Cargando…', 'Loading…')}</p>;
  if (canSetup) {
    return (
      <section className="config" aria-labelledby="t-config">
        <h1 id="t-config">{t('Configuración', 'Settings')}</h1>
        <p className="cfg-intro">{t('Empiece por registrar a la persona que cuidan. Usted quedará como administrador del círculo.', 'Start by registering the person you care for. You will be the circle admin.')}</p>
        <RegisterElder onDone={registered} />
      </section>
    );
  }
  // Se dio de baja a la última persona: el círculo sigue (equipo, historial, memoriales). Se registra a otra en el MISMO círculo.
  if (emptyCircleId && isAdmin) {
    return (
      <section className="config" aria-labelledby="t-config">
        <Breadcrumb items={[{ label: t('Inicio', 'Home'), to: '/hoy' }, { label: t('Configuración', 'Settings') }]} />
        <h1 id="t-config">{t('Configuración', 'Settings')}</h1>
        <p className="cfg-intro">
          {t(
            'Ya no hay una persona registrada en este círculo. Se conservan el equipo, el historial de cambios y los memoriales (en Familia). Si cuidan a otra persona, regístrela aquí; quedará en este mismo círculo.',
            'There is no person registered in this circle anymore. The team, the change history and the memorials (in Family) are kept. If you care for someone else, register her here; she will be in this same circle.',
          )}
        </p>
        <RegisterElder circleId={emptyCircleId} onDone={registered} />
        <h2>{t('Cerrar la cuenta', 'Close the account')}</h2>
        <p className="cfg-hint">{t('Si ya no van a cuidar a nadie, puede eliminar la cuenta y todos sus datos, memoriales incluidos.', 'If you will not be caring for anyone, you can delete the account and all its data, memorials included.')}</p>
        <DeleteAccount key={emptyCircleId} careCircleId={emptyCircleId} />
      </section>
    );
  }
  if (!isAdmin || !elder) {
    return (
      <section className="config" aria-labelledby="t-config">
        <h1 id="t-config">{t('Configuración', 'Settings')}</h1>
        {elder ? <AdminOnlyNotice /> : <p className="empty">{t('Todavía no hay una persona registrada.', 'No person has been registered yet.')}</p>}
      </section>
    );
  }

  const name = elderName(elder);
  const active = members.filter((m) => m.active !== false);
  const pending = active.filter((m) => !m.cognitoSub).length;
  const sections: { id: SectionId; icon: IconName; title: string; short: string; desc: string; badge?: string }[] = [
    { id: 'persona', icon: 'user', title: t(`Datos de ${name}`, `${name}'s details`), short: t('Datos', 'Details'), desc: t('Nombre, edad, padecimientos, alergias, doctor, contactos de emergencia y límites de presión.', 'Name, age, conditions, allergies, doctor, emergency contacts and blood pressure limits.') },
    {
      id: 'equipo', icon: 'users', title: t('Equipo e invitaciones', 'Team and invitations'), short: t('Equipo', 'Team'),
      desc: t('Quién ayuda a cuidar, con qué papel, y sus invitaciones a la app.', 'Who helps with care, in what role, and their app invitations.'),
      badge: members.length ? t(`${active.length} miembros${pending ? ` · ${pending} sin invitar` : ''}`, `${active.length} members${pending ? ` · ${pending} not invited` : ''}`) : undefined,
    },
    { id: 'tableta', icon: 'tablet', title: t(`Tableta de ${name}`, `${name}'s tablet`), short: t('Tableta', 'Tablet'), desc: t('Vincular su tableta con un código: tiene su propia cuenta, solo abre su pantalla y entra sola.', 'Link her tablet with a code: it has its own account, only opens her screen and signs in by itself.') },
    { id: 'respaldo', icon: 'shield', title: t('Respaldo: agencias y suplentes', 'Backup: agencies and stand-ins'), short: t('Respaldo', 'Backup'), desc: t('A quién pedirle una cuidadora de reemplazo cuando la de siempre descansa o falta.', 'Who to ask for a replacement caregiver when the usual one is off or absent.') },
    { id: 'avisos', icon: 'bell', title: t('Avisos de la familia', 'Family notifications'), short: t('Avisos', 'Notifications'), desc: t('Quién recibe el correo diario y los SMS de alerta, y qué se ha enviado.', 'Who gets the daily email and alert texts, and what has been sent.') },
    {
      id: 'personas', icon: 'family', title: t('Personas que cuidamos', 'People we care for'), short: t('Personas', 'People'),
      desc: t('Agregue a otra persona del mismo círculo, por ejemplo al abuelo.', 'Add another person to the same circle, for example grandpa.'),
      badge: elders.map((e) => elderName(e)).join(', '),
    },
    { id: 'admin', icon: 'shield', title: t('Administrador', 'Admin'), short: t('Administrador', 'Admin'), desc: t('Usted administra este círculo. Aquí puede ceder el papel a alguien de la familia.', 'You manage this circle. Here you can hand the role to a family member.') },
  ];
  const elsewhere: { to: string; icon: IconName; title: string; desc: string }[] = [
    { to: '/medicinas', icon: 'pill', title: t('Medicinas y horarios', 'Medications and schedules'), desc: t('Agregar, cambiar o suspender medicinas.', 'Add, change or stop medications.') },
    { to: '/reporte', icon: 'list', title: t('Reporte para el médico (PDF)', 'Report for the doctor (PDF)'), desc: t('Lo registrado del día o de un periodo, para llevar a la consulta.', "What was logged today or over a period, to bring to the doctor.") },
    { to: '/familia/fotos', icon: 'image', title: t('Fotos y voces', 'Photos and voices'), desc: t('Lo que ve y escucha en su tableta.', 'What they see and hear on the tablet.') },
    { to: '/familia/entretenimiento', icon: 'tablet', title: t('Tele, libros, teléfono y Alexa', 'TV, books, phone and Alexa'), desc: t('Entretenimiento, contactos y vinculación de Alexa.', 'Entertainment, contacts and Alexa linking.') },
  ];
  const current = sections.find((s) => s.id === seccion);

  const personPicker = elders.length > 1 && (
    <label className="cfg-person">
      {t('Persona', 'Person')}{' '}
      <select value={elderId} onChange={(e) => setElderId(e.target.value)}>
        {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
      </select>
    </label>
  );

  if (!current) {
    return (
      <section className="config" aria-labelledby="t-config">
        <div className="cfg-head">
          <h1 id="t-config">{t('Configuración', 'Settings')}</h1>
          {personPicker}
        </div>
        <p className="cfg-intro">{t(`¿Qué quiere hacer? Elija una sección. Lo que cambie aquí aplica a ${name} y a su equipo.`, `What do you want to do? Pick a section. Changes here apply to ${name} and their team.`)}</p>
        <ul className="cfg-hub">
          {sections.map((s) => (
            <li key={s.id}>
              <Link className="cfg-tile" to={`/configuracion/${s.id}`}>
                <span className="cfg-tile-ico" aria-hidden="true"><Icon name={s.icon} size={28} /></span>
                <span className="cfg-tile-text">
                  <strong>{s.title}</strong>
                  <span>{s.desc}</span>
                  {s.badge && <span className="cfg-badge">{s.badge}</span>}
                </span>
                <Icon name="chevron" size={22} className="cfg-tile-go" />
              </Link>
            </li>
          ))}
        </ul>
        <h2 className="cfg-h2">{t('En otras pantallas', 'On other screens')}</h2>
        <ul className="cfg-hub cfg-hub-small">
          {elsewhere.map((s) => (
            <li key={s.to}>
              <Link className="cfg-tile" to={s.to}>
                <span className="cfg-tile-ico" aria-hidden="true"><Icon name={s.icon} size={24} /></span>
                <span className="cfg-tile-text">
                  <strong>{s.title}</strong>
                  <span>{s.desc}</span>
                </span>
                <Icon name="chevron" size={20} className="cfg-tile-go" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section className="config cfg-section" aria-labelledby="t-section">
      <Breadcrumb items={[{ label: t('Inicio', 'Home'), to: '/hoy' }, { label: t('Configuración', 'Settings'), to: '/configuracion' }, { label: current.short }]} />
      <nav className="cfg-crumbs" aria-label={t('Secciones de Configuración', 'Settings sections')}>
        <ul className="cfg-tabs">
          {sections.map((s) => (
            <li key={s.id}>
              <Link to={`/configuracion/${s.id}`} aria-current={s.id === current.id ? 'page' : undefined} title={s.title}>
                <Icon name={s.icon} size={20} /> <span>{s.short}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="cfg-head">
        <h1 id="t-section">
          <span className="cfg-h1-ico" aria-hidden="true"><Icon name={current.icon} size={28} /></span> {current.title}
        </h1>
        {current.id !== 'personas' && current.id !== 'admin' && personPicker}
      </div>
      <p className="cfg-intro">{current.desc}</p>

      {current.id === 'persona' && <ElderConfig key={elder.id} elder={elder} />}
      {current.id === 'equipo' && <CareTeam elder={elder} canEdit />}
      {current.id === 'respaldo' && <BackupContacts elder={elder} />}
      {current.id === 'tableta' && <TabletLinks key={elder.id} elder={elder} />}
      {current.id === 'avisos' && (
        <>
          <NotificationPrefs key={elder.id} elder={elder} canEdit />
          <h2 className="cfg-h2"><Icon name="list" size={24} /> {t('Notificaciones enviadas', 'Notifications sent')}</h2>
          <NotificationsSent key={`sent-${elder.id}`} elder={elder} />
        </>
      )}
      {current.id === 'personas' && <People elders={elders} elder={elder} onAdded={registered} />}
      {current.id === 'admin' && (
        <>
          <AdminSection elder={elder} members={active} />
          <ExportData key={`export-${elder.careCircleId}`} elder={elder} />
          {__DEMO__ ? (
            <p className="cfg-hint">{t('En la demo no se puede eliminar la cuenta: los datos son de ejemplo y "Reiniciar demo" los restablece.', 'In the demo the account cannot be deleted: the data is sample data and "Reset demo" restores it.')}</p>
          ) : (
            <DeleteAccount key={elder.careCircleId} careCircleId={elder.careCircleId} />
          )}
        </>
      )}
    </section>
  );
}

function People({ elders, elder, onAdded }: { elders: ElderLite[]; elder: ElderLite; onAdded: (id: string) => void }) {
  const { t, lang } = useT();
  // El límite es por círculo: solo cuentan las personas de este círculo.
  const here = elders.filter((e) => e.careCircleId === elder.careCircleId).length;
  const full = here >= MAX_ELDERS_PER_CIRCLE;
  const { setElderId } = useElder();
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState('');

  const [leaving, setLeaving] = useState<ElderLite | null>(null);
  // Tras una baja con memorial: a dónde quedó, con un enlace directo (el formulario se cierra solo).
  const [memorial, setMemorial] = useState<{ id: string; name: string } | null>(null);
  const navigate = useNavigate();

  /** La baja ya se hizo (BajaPersona): se cambia a otra persona si era la elegida y se avisa. */
  function removed(e: ElderLite, memorialId?: string) {
    const name = elderName(e);
    // Si era la última persona, esta pantalla cambia a "registrar a otra persona" y el aviso se perdería: se va directo al memorial.
    if (memorialId && elders.length === 1) {
      notifyEldersChanged();
      return navigate(`/familia/memoriales/${memorialId}`);
    }
    setMemorial(memorialId ? { id: memorialId, name } : null);
    if (e.id === elder.id) setElderId(elders.find((x) => x.id !== e.id)?.id ?? '');
    notifyEldersChanged();
    setLeaving(null);
    setStatus(t(`Listo: ${name} se dio de baja y se liberó un lugar.`, `Done: ${name} was removed and a spot was freed.`));
  }

  return (
    <>
      <ul className="cfg-people-list">
        {elders.map((e) => (
          <li key={e.id} className={e.id === elder.id ? 'is-current' : undefined}>
            <Icon name="user" size={24} />
            <strong>{elderName(e)}</strong>
            {e.id === elder.id ? (
              <span className="tag">{t('Elegida', 'Selected')}</span>
            ) : (
              <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setElderId(e.id)}>{t('Elegir', 'Select')}</button>
            )}
            <button type="button" className="ui-btn ui-btn-danger" onClick={() => setLeaving(e)}>
              <Icon name="trash" size={18} /> {t('Dar de baja', 'Remove')}
            </button>
          </li>
        ))}
      </ul>
      {adding && !full ? (
        <RegisterElder
          circleOf={elder}
          onDone={(id) => {
            setAdding(false);
            onAdded(id);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <p>
          <button type="button" className="ui-btn ui-btn-primary" disabled={full} onClick={() => setAdding(true)}>
            <Icon name="plus" size={20} /> {t('Agregar otra persona', 'Add another person')}
          </button>
        </p>
      )}
      <p className="cfg-hint">
        {t(`${here} de ${MAX_ELDERS_PER_CIRCLE} personas.`, `${here} of ${MAX_ELDERS_PER_CIRCLE} people.`)}
        {full && ` ${lang === 'en' ? ELDERS_LIMIT_MESSAGE.en : ELDERS_LIMIT_MESSAGE.es}`}
      </p>
      <p className="cfg-hint">{t('Cada tableta muestra a una sola persona: la que esté elegida al entrar al modo de la tableta.', 'Each tablet shows one person: whoever is selected when tablet mode is opened.')}</p>
      <p className="cfg-hint">
        {t(
          'Si una persona fallece: al darla de baja con el motivo «Falleció», Zulemom ofrece crear un memorial, un lugar para sus fotos, unas palabras de la familia y los mensajes de quienes la quisieron. No lleva símbolos religiosos y se puede compartir con un enlace. ',
          'If someone passes away: when you remove her with the reason “She passed away”, Zulemom offers to create a memorial, a place for her photos, a few words from the family and messages from those who loved her. It carries no religious symbols and can be shared with a link. ',
        )}
        <a href="/ayuda#memorial">{t('Más información', 'More information')}</a>
      </p>
      {leaving && <BajaPersona elder={leaving} isLast={elders.length === 1} open onClose={() => setLeaving(null)} onDone={(id) => removed(leaving, id)} />}
      <p role="status" aria-live="polite">{status}</p>
      {memorial && (
        <div className="ui-card memorial-created" role="region" aria-label={t('Memorial creado', 'Memorial created')}>
          <p>{t(`Se creó el memorial de ${memorial.name}. Está en Familia › Memoriales.`, `The memorial for ${memorial.name} was created. It is in Family › Memorials.`)}</p>
          <Link className="btn" to={`/familia/memoriales/${memorial.id}`}>{t('Ver el memorial', 'View the memorial')}</Link>
        </div>
      )}
    </>
  );
}

/**
 * Ceder el papel de administrador a alguien de la familia que ya tiene acceso (mutación transferAdmin: solo el
 * administrador actual puede).
 */
function AdminSection({ elder, members }: { elder: ElderLite; members: Member[] }) {
  const { t } = useT();
  const ask = useConfirm();
  const client = getClient();
  const session = useSession();
  const navigate = useNavigate();
  const [target, setTarget] = useState('');
  const [status, setStatus] = useState('');
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    void myIdentity(session).then((x) => setMe(x ?? null));
  }, [session]);

  // Candidatos: familia activa, ya con cuenta, que esté en las listas del círculo (y no sea usted).
  const identityOf = (m: Member) => (elder.familyMembers ?? []).find((x) => !!m.cognitoSub && x.startsWith(`${m.cognitoSub}::`)) ?? null;
  const candidates = members.filter((m) => m.role === 'FAMILY' && identityOf(m) && !sameUser(identityOf(m), me));

  async function cede() {
    const m = candidates.find((c) => c.id === target);
    const id = m && identityOf(m);
    if (!m || !id) return;
    if (!(await ask({ title: t(`¿Ceder la administración a ${m.displayName}?`, `Hand the admin role to ${m.displayName}?`), body: t('Usted seguirá en la familia, pero ya no entrará a Configuración.', "You'll stay in the family but will no longer open Settings."), confirmLabel: t('Ceder administración', 'Hand over admin role') }))) return;
    // El servidor comprueba que usted sea el administrador y saca la identidad nueva del propio círculo.
    const { errors } = await client.mutations.transferAdmin({ careCircleId: elder.careCircleId, memberId: m.id });
    if (errors?.length) return setStatus(`${t('No se pudo ceder', 'Could not hand it over')}: ${errors[0].message}`);
    window.dispatchEvent(new Event(ADMIN_CHANGED));
    navigate('/cuenta');
  }

  return (
    <div className="ui-card cfg-admin">
      <p>
        <strong>{t('Usted es el administrador.', 'You are the admin.')}</strong>{' '}
        {t(
          'Solo usted cambia los datos de la persona, el equipo, las invitaciones y los avisos de todos. El resto de la familia hace todo lo del día a día: tomas, cuidados, fotos y voces.',
          "Only you change the person's details, the team, invitations and everyone's notifications. The rest of the family does everything day to day: doses, care, photos and voices.",
        )}
      </p>
      {candidates.length ? (
        <p className="cfg-admin-cede">
          <label>
            {t('Ceder el papel a', 'Hand the role to')}{' '}
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">{t('Elija a alguien de la familia', 'Choose a family member')}</option>
              {candidates.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          </label>{' '}
          <button type="button" className="ui-btn ui-btn-secondary" disabled={!target} onClick={() => void cede()}>
            {t('Ceder administración', 'Hand over admin')}
          </button>
        </p>
      ) : (
        <p className="cfg-hint">{t('Para ceder el papel, primero invite a alguien de la familia en "Equipo e invitaciones".', 'To hand over the role, first invite a family member in "Team and invitations".')}</p>
      )}
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
