import { NavLink, Outlet } from 'react-router-dom';
import { useRole } from '../lib/roles';
import Icon, { type IconName } from './Icon';
import { useSession } from '../lib/session';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useT } from '../lib/i18n';
import { LangSwitch } from './LangProvider';
import { useAdmin } from '../lib/useAdmin';


export default function Layout() {
  const role = useRole();
  const { displayName, signOut } = useSession();
  const { elder } = useElder();
  const { isAdmin, canSetup } = useAdmin();
  const { t } = useT();
  const roleLabel = { FAMILY: t('Familia', 'Family'), CAREGIVER: t('Cuidador/a', 'Caregiver'), TABLET: t('Tableta', 'Tablet'), NONE: t('Sin rol asignado', 'No role assigned') } as const;
  // La ruta sigue siendo /zulemom (nombre del producto), pero la etiqueta usa el nombre configurado.
  const tabletMode = elder ? t(`Modo ${elderName(elder)}`, `${elderName(elder)}'s tablet`) : t('Modo de la persona', 'Tablet mode');
  const links: { to: string; label: string; icon: IconName }[] = [
    { to: '/hoy', label: t('Hoy', 'Today'), icon: 'home' },
    { to: '/familia', label: t('Familia', 'Family'), icon: 'family' },
    { to: '/medicinas', label: t('Medicinas', 'Medications'), icon: 'pill' },
    { to: '/analisis', label: t('Análisis', 'Insights'), icon: 'chart' },
    { to: '/zulemom', label: tabletMode, icon: 'tablet' },
  ];
  return (
    <>
      <a className="skip-link" href="#contenido">
        {t('Saltar al contenido', 'Skip to content')}
      </a>
      <header className="app-header">
        <p className="brand">
          <img className="app-logo" src="/logo-mark.svg" alt="" />
          Zulemom Care
        </p>
        <nav aria-label={t('Principal', 'Main')}>
          <ul>
            {links.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  <Icon name={l.icon} size={20} /> {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="session">
          {/* Configuración: solo el administrador del círculo (o quien todavía tiene que registrar a la primera persona). */}
          {(isAdmin || canSetup) && (
            <NavLink to="/configuracion" className={({ isActive }) => `role${isActive ? ' active' : ''}`}>
              <Icon name="settings" size={20} /> {t('Configuración', 'Settings')}
            </NavLink>
          )}
          <NavLink to="/ayuda" className={({ isActive }) => `role${isActive ? ' active' : ''}`}>
            {t('Ayuda', 'Help')}
          </NavLink>
          <LangSwitch />
          {/* Mi cuenta: los datos y los avisos de cada quien, también de quien no administra. */}
          <NavLink to="/cuenta" className={({ isActive }) => `role account-link${isActive ? ' active' : ''}`} title={t('Mi cuenta', 'My account')}>
            <Icon name="user" size={20} /> {displayName ? `${t('Hola', 'Hi')}, ${displayName}` : t('Mi cuenta', 'My account')}
            {role && (
              <span className="role-text">
                <span className="role-sep" aria-hidden="true">·</span> {isAdmin ? t('Administrador', 'Admin') : roleLabel[role]}
              </span>
            )}
          </NavLink>
          {signOut && (
            <button type="button" className="btn btn-secondary" onClick={signOut}>
              <Icon name="logout" size={20} /> {t('Salir', 'Sign out')}
            </button>
          )}
        </div>
      </header>
      <main id="contenido" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="app-footer">
        <div>
          <p className="credit">2026-27 Alex mercadoalex[at]gmail.com was the human in the loop.</p>
          <p className="made-for">
            <strong>{t('Hecha para:', 'Made for:')}</strong>{' '}
          </p>
          <ul className="made-for-list">
            <li>{t('Cuidadores familiares que atienden a un padre, madre, cónyuge o ser querido en el hogar', 'Family caregivers caring for a parent, spouse, or loved one at home')}</li>
            <li>{t('Familiares que viven lejos y no siempre pueden estar presentes en persona', "Long-distance family members who can't always be there in person")}</li>
            <li>{t('Hermanos adultos que coordinan entre sí las responsabilidades de cuidado', 'Adult siblings coordinating care responsibilities together')}</li>
            <li>{t('Cónyuges y parejas que gestionan la salud de un ser querido en el día a día', "Spouses and partners managing a loved one's health day to day")}</li>
          </ul>
        </div>
      </footer>
    </>
  );
}
