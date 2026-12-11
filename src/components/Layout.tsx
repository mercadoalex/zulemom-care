import { NavLink, Outlet } from 'react-router-dom';
import { useRole } from '../lib/roles';
import Icon, { type IconName } from './Icon';
import { useSession } from '../lib/session';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';

const roleLabel = { FAMILY: 'Familia', CAREGIVER: 'Cuidador/a', NONE: 'Sin rol asignado' } as const;

export default function Layout() {
  const role = useRole();
  const { displayName, signOut } = useSession();
  const { elder } = useElder();
  // La ruta sigue siendo /zulemom (nombre del producto), pero la etiqueta usa el nombre configurado.
  const tabletMode = `Modo ${elder ? elderName(elder) : 'de la persona'}`;
  const links: { to: string; label: string; icon: IconName }[] = [
    { to: '/hoy', label: 'Hoy', icon: 'home' },
    { to: '/familia', label: 'Familia', icon: 'family' },
    { to: '/medicinas', label: 'Medicinas', icon: 'pill' },
    { to: '/analisis', label: 'Análisis', icon: 'chart' },
    { to: '/zulemom', label: tabletMode, icon: 'tablet' },
  ];
  return (
    <>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <header className="app-header">
        <p className="brand">
          <img className="app-logo" src="/logo-mark.svg" alt="" />
          Zulemom Care
        </p>
        <nav aria-label="Principal">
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
          {role && (
            <NavLink to="/configuracion" className={({ isActive }) => `role${isActive ? ' active' : ''}`}>
              <Icon name="settings" size={20} /> Configuración
              <span className="role-text"><span className="role-sep" aria-hidden="true">·</span> {roleLabel[role]}</span>
            </NavLink>
          )}
          {displayName && <span className="email">Hola, {displayName}</span>}
          {signOut && (
            <button type="button" className="btn btn-secondary" onClick={signOut}>
              <Icon name="logout" size={20} /> Salir
            </button>
          )}
        </div>
      </header>
      <main id="contenido" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="app-footer">
        <div>
          <p className="credit">Zulemom Care · Aplicación desarrollada con mucho <span role="img" aria-label="amor">❤️</span> por Alejandro Mercado · mercadoalex[at]gmail.com</p>
          <p>Hecha para:</p>
          <ul>
            <li>Cuidadores familiares que atienden a un padre, madre, cónyuge o ser querido en el hogar</li>
            <li>Familiares que viven lejos y no siempre pueden estar presentes en persona</li>
            <li>Hermanos adultos que coordinan entre sí las responsabilidades de cuidado</li>
            <li>Cónyuges y parejas que gestionan la salud de un ser querido en el día a día</li>
          </ul>
        </div>
      </footer>
    </>
  );
}
