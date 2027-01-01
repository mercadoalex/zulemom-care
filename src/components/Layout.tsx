import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useRole } from '../lib/roles';
import { useMarkVerified } from '../lib/useMarkVerified';
import Icon, { type IconName } from './Icon';
import { useSession } from '../lib/session';
import { elderName } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useT } from '../lib/i18n';
import { LangSwitch } from './LangProvider';
import { useAdmin } from '../lib/useAdmin';

type Item = { to: string; label: string; icon: IconName; mode?: boolean; title?: string };

/**
 * Encabezado de la app.
 *  - Pantalla ancha (52rem o más): una sola fila. Logo, las pestañas del día a día y "Modo <persona>" en el centro; a la
 *    derecha, el idioma y un menú de usuario (Mi cuenta, Configuración, Ayuda, Cerrar sesión).
 *  - Celular y tableta vertical: barra superior con el logo y un botón de menú (hamburguesa) que abre un panel con todo,
 *    y barra inferior con las cuatro pestañas diarias.
 * `Configuración` aparece para el administrador, para quien aún debe registrar a la primera persona y para la familia (a la que se le explica quién administra).
 */
export default function Layout() {
  const role = useRole();
  useMarkVerified();
  const { displayName, signOut } = useSession();
  const { elder } = useElder();
  const { isAdmin, canSetup } = useAdmin();
  const { t } = useT();
  const [menuOpen, setMenuOpen] = useState(false); // panel del celular
  const roleLabel = { FAMILY: t('Familia', 'Family'), CAREGIVER: t('Cuidador/a', 'Caregiver'), TABLET: t('Tableta', 'Tablet'), NONE: t('Sin rol asignado', 'No role assigned') } as const;
  // La ruta sigue siendo /zulemom (nombre del producto), pero la etiqueta usa el nombre de la persona elegida.
  const person = elder ? elderName(elder) : '';
  const tabletMode = elder ? t(`Modo ${person}`, `${person}'s tablet`) : t('Modo de la persona', 'Tablet mode');
  const daily: Item[] = [
    { to: '/hoy', label: t('Hoy', 'Today'), icon: 'home' },
    { to: '/familia', label: t('Familia', 'Family'), icon: 'family' },
    { to: '/medicinas', label: t('Medicinas', 'Medications'), icon: 'pill' },
    { to: '/analisis', label: t('Análisis', 'Insights'), icon: 'chart' },
  ];
  const mode: Item = { to: '/zulemom', label: tabletMode, icon: 'tablet', mode: true, title: tabletMode };
  // La familia sin permisos de administrador también la ve: ahí se le explica quién sí puede cambiar las cosas.
  const showSettings = isAdmin || canSetup || role === 'FAMILY';
  const adminText = role ? (isAdmin ? 'Admin' : roleLabel[role]) : '';

  return (
    <>
      <a className="skip-link" href="#contenido">
        {t('Saltar al contenido', 'Skip to content')}
      </a>
      <header className="topbar">
        <p className="brand">
          <img className="app-logo" src="/logo-mark.png" alt="" />
          <span className="brand-name">Zulemom Care</span>
        </p>

        {/* Pantalla ancha: las pestañas en el centro. */}
        <nav className="topnav" aria-label={t('Principal', 'Main')}>
          <ul>
            {daily.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  <Icon name={l.icon} size={20} /> {l.label}
                </NavLink>
              </li>
            ))}
            <li className="topnav-mode">
              <NavLink to={mode.to} title={mode.title} className={({ isActive }) => `mode-link${isActive ? ' active' : ''}`}>
                <Icon name={mode.icon} size={20} /> <span className="mode-label">{mode.label}</span>
              </NavLink>
            </li>
          </ul>
        </nav>

        <div className="topbar-right">
          <UserMenu name={displayName} adminText={adminText} showSettings={showSettings} onSignOut={signOut} />
          <button type="button" className="menu-btn" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Icon name="menu" size={26} />
            <span className="sr-only">{t('Abrir el menú', 'Open the menu')}</span>
          </button>
        </div>
      </header>

      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} items={[...daily, mode]} showSettings={showSettings} name={displayName} adminText={adminText} onSignOut={signOut} />

      <main id="contenido" tabIndex={-1}>
        <Outlet />
      </main>

      {/* Celular: las cuatro pestañas diarias al alcance del pulgar. */}
      <nav className="bottom-tabs" aria-label={t('Pestañas principales', 'Main tabs')}>
        {daily.map((l) => (
          <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? 'active' : undefined)}>
            <Icon name={l.icon} size={24} />
            <span>{l.label}</span>
          </NavLink>
        ))}
      </nav>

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

/** Menú de usuario (pantalla ancha): Mi cuenta, Configuración, Ayuda y Cerrar sesión. Cierra con Escape o al hacer clic fuera. */
function UserMenu({ name, adminText, showSettings, onSignOut }: { name?: string; adminText: string; showSettings: boolean; onSignOut?: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const first = (name ?? '').split(' ')[0];
  return (
    <div className="usermenu" ref={box}>
      <button ref={btn} type="button" className="usermenu-btn" aria-expanded={open} aria-controls="usermenu-list" onClick={() => setOpen((o) => !o)}>
        <Icon name="user" size={20} />
        <span className="usermenu-name">{first || t('Mi cuenta', 'My account')}</span>
        {adminText && <span className="usermenu-role">{adminText}</span>}
        <Icon name="chevronDown" size={18} />
      </button>
      {open && (
        <ul id="usermenu-list" className="usermenu-list">
          <li><NavLink to="/cuenta" onClick={() => setOpen(false)}><Icon name="user" size={20} /> {t('Mi cuenta', 'My account')}</NavLink></li>
          {showSettings && <li><NavLink to="/configuracion" onClick={() => setOpen(false)}><Icon name="settings" size={20} /> {t('Configuración', 'Settings')}</NavLink></li>}
          <li><NavLink to="/ayuda" onClick={() => setOpen(false)}><Icon name="help" size={20} /> {t('Ayuda', 'Help')}</NavLink></li>
          <li className="usermenu-lang"><span>{t('Idioma', 'Language')}</span> <LangSwitch /></li>
          {onSignOut && <li><button type="button" onClick={() => { setOpen(false); onSignOut(); }}><Icon name="logout" size={20} /> {t('Cerrar sesión', 'Sign out')}</button></li>}
        </ul>
      )}
    </div>
  );
}

/** Panel del celular (elemento <dialog> modal: atrapa el foco y cierra con Escape). */
function MobileMenu({ open, onClose, items, showSettings, name, adminText, onSignOut }: { open: boolean; onClose: () => void; items: Item[]; showSettings: boolean; name?: string; adminText: string; onSignOut?: () => void }) {
  const { t } = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="drawer" aria-label={t('Menú', 'Menu')} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div className="drawer-card">
          <div className="drawer-head">
            <p className="drawer-who">
              <Icon name="user" size={22} /> <span>{name ? `${t('Hola', 'Hi')}, ${name.split(' ')[0]}` : t('Mi cuenta', 'My account')}</span>
              {adminText && <span className="usermenu-role">{adminText}</span>}
            </p>
            <button type="button" className="menu-btn" onClick={onClose} autoFocus>
              <Icon name="close" size={26} />
              <span className="sr-only">{t('Cerrar el menú', 'Close the menu')}</span>
            </button>
          </div>
          <ul className="drawer-list">
            {items.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} onClick={onClose} className={({ isActive }) => `${l.mode ? 'mode-link ' : ''}${isActive ? 'active' : ''}`}>
                  <Icon name={l.icon} size={22} /> <span className="mode-label">{l.label}</span>
                </NavLink>
              </li>
            ))}
            <li className="drawer-sep" aria-hidden="true" />
            {showSettings && <li><NavLink to="/configuracion" onClick={onClose}><Icon name="settings" size={22} /> {t('Configuración', 'Settings')}</NavLink></li>}
            <li><NavLink to="/cuenta" onClick={onClose}><Icon name="user" size={22} /> {t('Mi cuenta', 'My account')}</NavLink></li>
            <li><NavLink to="/ayuda" onClick={onClose}><Icon name="help" size={22} /> {t('Ayuda', 'Help')}</NavLink></li>
          </ul>
          <div className="drawer-foot">
            <LangSwitch />
            {onSignOut && (
              <button type="button" className="btn btn-secondary drawer-out" onClick={onSignOut}>
                <Icon name="logout" size={20} /> {t('Cerrar sesión', 'Sign out')}
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
