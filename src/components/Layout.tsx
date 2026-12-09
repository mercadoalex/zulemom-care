import { NavLink, Outlet } from 'react-router-dom';
import { useRole } from '../lib/roles';

const links = [
  { to: '/hoy', label: 'Hoy' },
  { to: '/familia', label: 'Familia' },
  { to: '/medicinas', label: 'Medicinas' },
  { to: '/zulemom', label: 'Modo Zulemom' },
];

const roleLabel = { FAMILY: 'Familia', CAREGIVER: 'Cuidador/a', NONE: 'Sin rol asignado' } as const;

type Props = { onSignOut?: () => void; email?: string };

export default function Layout({ onSignOut, email }: Props) {
  const role = useRole();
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
          {email && <span className="email">{email}</span>}
          {onSignOut && (
            <button type="button" className="btn btn-secondary" onClick={onSignOut}>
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
