import { useEffect, useState } from 'react';
import Icon from '../components/Icon';
import { getClient } from '../lib/client';
import NotificationPrefs from '../components/NotificationPrefs';
import { useT } from '../lib/i18n';
import { useRole } from '../lib/roles';
import { MEMBER_NAME_CHANGED, useSession } from '../lib/session';
import { elderName } from '../lib/types';
import { useAdmin } from '../lib/useAdmin';
import { useElder } from '../lib/useElder';

/**
 * Mi cuenta (enlace "Hola, …" del encabezado): lo de cada quien, sea o no administrador. Sus datos, su papel y sus
 * propios avisos (correo diario, SMS, horas de silencio). Lo del círculo vive en Configuración (solo el administrador).
 */
export default function Cuenta() {
  const { t } = useT();
  const role = useRole();
  const { displayName, email, signOut, sub } = useSession();
  const client = getClient();
  // Su nombre en el equipo de cuidado. La familia lo cambia aquí; a la cuidadora se lo cambia el administrador.
  const [mine, setMine] = useState<{ id: string; displayName: string }[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [nameStatus, setNameStatus] = useState('');
  useEffect(() => {
    if (!sub) return;
    let alive = true;
    client.models.CareMember.list({ filter: { cognitoSub: { eq: sub } }, limit: 1000 }).then(({ data }) => alive && setMine(data.filter((m) => m.active !== false)));
    return () => {
      alive = false;
    };
  }, [client, sub]);
  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const name = (editing ?? '').trim();
    if (!name) return setNameStatus(t('Escriba su nombre.', 'Type your name.'));
    // La misma persona puede estar en varios círculos: se cambia en todos.
    const results = await Promise.all(mine.map((m) => client.models.CareMember.update({ id: m.id, displayName: name })));
    const failed = results.find((r) => r.errors?.length);
    if (failed) return setNameStatus(`${t('No se pudo guardar', 'Could not save')}: ${failed.errors![0].message}`);
    setMine(mine.map((m) => ({ ...m, displayName: name })));
    setEditing(null);
    setNameStatus(t('Nombre guardado.', 'Name saved.'));
    window.dispatchEvent(new Event(MEMBER_NAME_CHANGED));
  }
  const { elder, elders, elderId, setElderId } = useElder();
  const { isAdmin } = useAdmin();
  const roleText = role === 'FAMILY' ? t('Familia', 'Family') : role === 'CAREGIVER' ? t('Cuidador/a', 'Caregiver') : t('Sin rol asignado', 'No role assigned');

  return (
    <section className="config" aria-labelledby="t-cuenta">
      <h1 id="t-cuenta">{t('Mi cuenta', 'My account')}</h1>

      <div className="ui-card cfg-me">
        <span className="cfg-me-ico" aria-hidden="true"><Icon name="user" size={32} /></span>
        <dl className="cfg-account">
          <dt>{t('Nombre', 'Name')}</dt>
          <dd>
            {editing !== null ? (
              <form onSubmit={(e) => void saveName(e)} className="cfg-name-form">
                <input aria-label={t('Nombre', 'Name')} value={editing} maxLength={80} onChange={(e) => setEditing(e.target.value)} autoFocus />{' '}
                <button type="submit" className="ui-btn ui-btn-primary">{t('Guardar', 'Save')}</button>{' '}
                <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setEditing(null)}>{t('Cancelar', 'Cancel')}</button>
              </form>
            ) : (
              <>
                {mine[0]?.displayName || displayName || '—'}{' '}
                {role === 'FAMILY' && mine.length > 0 && (
                  <button type="button" className="ui-btn ui-btn-ghost" onClick={() => { setNameStatus(''); setEditing(mine[0].displayName); }}>{t('Cambiar', 'Change')}</button>
                )}
              </>
            )}
            {nameStatus && <span role="status" className="cfg-hint"> {nameStatus}</span>}
            {role === 'CAREGIVER' && <span className="cfg-hint"> {t('Si su nombre está mal, pídale al administrador que lo cambie.', 'If your name is wrong, ask the admin to change it.')}</span>}
          </dd>
          {email && (
            <>
              <dt>{t('Correo', 'Email')}</dt>
              <dd>{email}</dd>
            </>
          )}
          <dt>{t('Papel', 'Role')}</dt>
          <dd>
            {roleText}
            {isAdmin && <span className="tag tag-admin">{t('Administrador del círculo', 'Circle admin')}</span>}
          </dd>
        </dl>
        {signOut && (
          <button type="button" className="ui-btn ui-btn-secondary" onClick={signOut}>
            <Icon name="logout" size={20} /> {t('Cerrar sesión', 'Sign out')}
          </button>
        )}
      </div>

      {elder && (
        <>
          <h2 className="cfg-h2"><Icon name="bell" size={24} /> {t('Mis avisos', 'My notifications')}</h2>
          {elders.length > 1 && (
            <p>
              <label>
                {t('Persona', 'Person')}{' '}
                <select value={elderId} onChange={(e) => setElderId(e.target.value)}>
                  {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
                </select>
              </label>
            </p>
          )}
          <NotificationPrefs key={elder.id} elder={elder} canEdit={false} onlyMine />
        </>
      )}

      {!isAdmin && (
        <p className="help">
          {t(
            'Los datos de la persona, el equipo y los avisos de los demás los cambia el administrador del círculo (quien la registró). Si algo está mal, avísele.',
            "The person's details, the team and other people's notifications are changed by the circle admin (whoever registered them). If something is wrong, let them know.",
          )}
        </p>
      )}
    </section>
  );
}
