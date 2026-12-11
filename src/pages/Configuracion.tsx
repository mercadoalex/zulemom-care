import { useState } from 'react';
import { Link } from 'react-router-dom';
import CareTeam from '../components/CareTeam';
import ElderConfig from '../components/ElderConfig';
import NotificationPrefs from '../components/NotificationPrefs';
import NotificationsSent from '../components/NotificationsSent';
import RegisterElder from '../components/RegisterElder';
import { ROLE_EMOJI, useRole } from '../lib/roles';
import { useSession } from '../lib/session';
import { elderName } from '../lib/types';
import { notifyEldersChanged, useElder } from '../lib/useElder';

const ROLE_TEXT = { FAMILY: 'Familia', CAREGIVER: 'Cuidador/a', NONE: 'Sin rol asignado' } as const;

/**
 * Configuración (enlace "⚙ Configuración" del encabezado): alta de la persona que se cuida si todavía no hay ninguna,
 * sus datos, el equipo de cuidado, los avisos y la cuenta. Solo la familia edita; la cuidadora ve y edita sus avisos.
 */
export default function Configuracion() {
  const role = useRole();
  const { displayName, email, signOut } = useSession();
  const { elders, elder, setElderId, loaded } = useElder();
  const canEdit = role === 'FAMILY';
  const [adding, setAdding] = useState(false);
  const added = (id: string) => {
    setAdding(false);
    setElderId(id);
    notifyEldersChanged();
  };

  return (
    <section className="config" aria-labelledby="t-config">
      <h1 id="t-config">Configuración</h1>

      {/* El evento actualiza esta página y el encabezado ("Modo Zulemom"), que leen la lista por separado. */}
      {loaded && !elder && role === 'FAMILY' && <RegisterElder onDone={added} />}
      {loaded && !elder && role && role !== 'FAMILY' && (
        <p className="empty">
          Todavía no tiene acceso a ninguna persona. Pida a la familia que la registre y que lo agregue a usted en "Equipo de cuidado".
        </p>
      )}

      {elders.length > 1 && (
        <p>
          <label>
            Persona{' '}
            <select value={elder?.id ?? ''} onChange={(e) => setElderId(e.target.value)}>
              {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
            </select>
          </label>
        </p>
      )}

      {elder && canEdit && (
        <p className="cfg-people">
          {elders.length > 1 ? `Personas que cuidan: ${elders.map((e) => elderName(e)).join(', ')}.` : `Cuidan a ${elderName(elder)}.`}{' '}
          {!adding && (
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              Agregar otra persona
            </button>
          )}
        </p>
      )}
      {elder && adding && <RegisterElder circleOf={elder} onDone={added} onCancel={() => setAdding(false)} />}

      {elder && (
        <>
          {canEdit ? (
            <ElderConfig key={elder.id} elder={elder} />
          ) : (
            <>
              <h2>Datos de {elderName(elder)}</h2>
              <p className="empty">Solo la familia puede editarlos (nombre, edad, padecimientos, alergias, doctor, contactos de emergencia y límites de presión).</p>
            </>
          )}

          <h2>Equipo de cuidado</h2>
          <CareTeam elder={elder} canEdit={canEdit} />

          <h2>Avisos</h2>
          <NotificationPrefs key={elder.id} elder={elder} canEdit={canEdit} />

          {canEdit && (
            <>
              <h2>Notificaciones enviadas</h2>
              <NotificationsSent key={elder.id} elder={elder} />
            </>
          )}
        </>
      )}

      <h2>Mi cuenta</h2>
      <dl className="cfg-account">
        <dt>Nombre</dt>
        <dd>{displayName ?? '—'}</dd>
        {email && (
          <>
            <dt>Correo</dt>
            <dd>{email}</dd>
          </>
        )}
        <dt>Rol</dt>
        <dd>
          {role && ROLE_EMOJI[role] && <span aria-hidden="true">{ROLE_EMOJI[role]} </span>}
          {role ? ROLE_TEXT[role] : '…'}
        </dd>
      </dl>
      {signOut && (
        <p>
          <button type="button" className="btn" onClick={signOut}>Cerrar sesión</button>
        </p>
      )}
      {elder && <p className="help">Medicinas y horarios: <Link to="/medicinas">Medicinas</Link>. Alertas, voces, libros y tele: <Link to="/familia">Familia</Link>.</p>}
    </section>
  );
}
