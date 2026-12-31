import { Link } from 'react-router-dom';
import { useT } from '../lib/i18n';
import Icon from './Icon';

export type Crumb = { label: string; to?: string };

/**
 * Ruta completa de dónde está la persona: Inicio › Familia › Noticias. Cada tramo menos el último es un enlace; el último
 * es la página actual (aria-current). Se pone encima del título de la página.
 */
export default function Breadcrumb({ items }: { items: Crumb[] }) {
  const { t } = useT();
  return (
    <nav className="crumbs" aria-label={t('Ruta de la página', 'Page path')}>
      <ol>
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${it.label}`}>
              {last || !it.to ? <span aria-current={last ? 'page' : undefined}>{it.label}</span> : <Link to={it.to}>{it.label}</Link>}
              {!last && <Icon name="chevron" size={14} className="crumb-sep" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
