import { NavLink, Outlet } from 'react-router-dom';
import { useRole } from '../lib/roles';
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
  const links = [
    { to: '/hoy', label: 'Hoy' },
    { to: '/familia', label: 'Familia' },
    { to: '/medicinas', label: 'Medicinas' },
    { to: '/zulemom', label: tabletMode },
  ];
  return (
    <>
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      <header className="app-header">
        <p className="brand">zulemom-care</p>
        <nav aria-label="Principal">
          <ul>
            {links.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="session">
          {role && <span className="role">{roleLabel[role]}</span>}
          {displayName && <span className="email">Hola, {displayName}</span>}
          {signOut && (
            <button type="button" className="btn btn-secondary" onClick={signOut}>
              Salir
            </button>
          )}
        </div>
      </header>
      <main id="contenido" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
