import Icon from '../components/Icon';
import NotificationPrefs from '../components/NotificationPrefs';
import { useT } from '../lib/i18n';
import { useRole } from '../lib/roles';
import { useSession } from '../lib/session';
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
  const { displayName, email, signOut } = useSession();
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
          <dd>{displayName ?? '—'}</dd>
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
