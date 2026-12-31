import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { elderName, type ElderLite } from '../lib/types';
import BookShelf from './BookShelf';
import FreeBooks from './FreeBooks';
import Icon from './Icon';
import ListeningToday from './ListeningToday';
import TvSection from './TvSection';
import { entSubs } from '../lib/entertainment';

/**
 * Entretenimiento: antes eran tres bloques largos en una sola página. Ahora hay una entrada con tarjetas
 * (/familia/entretenimiento) y una pantalla por tema (/familia/entretenimiento/audible, /libros, /tele).
 */
export default function Entretenimiento({ elder, sub }: { elder: ElderLite; sub?: string }) {
  const { t } = useT();
  const name = elderName(elder);
  const subs = entSubs(t, name);
  const current = subs.find((s) => s.id === sub);
  const [info, setInfo] = useState<{ audible: string; libros: string; tele: string } | null>(null);

  // Resumen de cada tarjeta: el libro actual, cuántos libros van empezados y cuántas rutinas hay.
  useEffect(() => {
    if (current) return;
    let alive = true;
    const c = getClient();
    void Promise.all([
      c.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id }),
      c.models.BookProgress.listBookProgressByElderId({ elderId: elder.id }),
      c.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }),
    ]).then(([b, p, r]) => {
      if (!alive) return;
      const audible = b.data.filter((x) => x.source === 'AUDIBLE');
      const cur = audible.find((x) => x.isCurrent);
      const open = p.data.filter((x) => !x.completed).length;
      const act = r.data.filter((x) => x.active !== false).length;
      setInfo({
        audible: cur ? t(`Libro actual: ${cur.title}`, `Current book: ${cur.title}`) : audible.length ? t(`${audible.length} en el estante, sin libro actual`, `${audible.length} on the shelf, no current book`) : t('Todavía no hay libros', 'No books yet'),
        libros: open ? t(`${open} en curso`, `${open} in progress`) : t('Ninguno empezado', 'None started'),
        tele: act ? (act === 1 ? t('1 rutina activa', '1 active routine') : t(`${act} rutinas activas`, `${act} active routines`)) : t('Sin rutinas', 'No routines'),
      });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id, current?.id]);

  if (!current) {
    return (
      <>
        <h3>{t('Hoy', 'Today')}</h3>
        <ListeningToday elder={elder} />
        <h3>{t('¿Qué quiere ver?', 'What do you want to see?')}</h3>
        <ul className="cfg-hub">
          {subs.map((s) => (
            <li key={s.id}>
              <Link className="cfg-tile" to={`/familia/entretenimiento/${s.id}`}>
                <span className="cfg-tile-ico" aria-hidden="true"><Icon name={s.icon} size={28} /></span>
                <span className="cfg-tile-text">
                  <strong>{s.title}</strong>
                  <span>{s.desc}</span>
                  {info && <span className="cfg-badge">{info[s.id]}</span>}
                </span>
                <Icon name="chevron" size={22} className="cfg-tile-go" />
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <nav className="cfg-crumbs" aria-label={t('Partes de Entretenimiento', 'Entertainment parts')}>
        <ul className="cfg-tabs">
          {subs.map((s) => (
            <li key={s.id}>
              <Link to={`/familia/entretenimiento/${s.id}`} aria-current={s.id === current.id ? 'page' : undefined} title={s.title}>
                <Icon name={s.icon} size={20} /> <span>{s.short}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <h3 className="cfg-head-h">
        <span className="cfg-h1-ico" aria-hidden="true"><Icon name={current.icon} size={28} /></span> {current.title}
      </h3>
      {current.id === 'audible' && <BookShelf elder={elder} />}
      {current.id === 'libros' && <FreeBooks elder={elder} />}
      {current.id === 'tele' && <TvSection elder={elder} />}
    </>
  );
}
