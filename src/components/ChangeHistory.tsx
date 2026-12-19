import { useCallback, useEffect, useMemo, useState } from 'react';
import { matchesQuery, paginate } from '../../amplify/functions/shared/list-view';
import { listAll } from '../../amplify/functions/shared/notify-log';
import { getClient } from '../lib/client';
import { longDateIn, useT } from '../lib/i18n';
import { formatTime, TZ } from '../lib/time';
import { type ElderLite } from '../lib/types';

type Row = { id: string; actorName: string; kind: string; about?: string | null; text: string; textEn?: string | null; at: string };

const KIND: Record<string, { es: string; en: string }> = { MEDICINA: { es: 'Medicina', en: 'Medication' }, PERSONA: { es: 'Persona', en: 'Person' }, EQUIPO: { es: 'Equipo', en: 'Team' } };
const MAX_ROWS = 1000;
const PAGE_SIZES = [10, 20];

/**
 * Historial de cambios (/familia/historial): quién cambió qué y cuándo, de las medicinas, los datos de la persona y el
 * equipo. Lo anotan las Lambdas junto con el cambio (ver shared/change-log.ts), así que no depende de la pantalla.
 * Se busca por persona, tipo o texto y se ve de 10 o 20 en 20, lo más nuevo primero.
 */
export default function ChangeHistory({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);

  // Traer los datos no toca el estado; aplicarlos sí. Así la carga inicial (en el efecto) no cambia el estado de golpe.
  const fetchRows = useCallback(async (): Promise<{ rows?: Row[]; error?: string }> => {
    try {
      const data = await listAll((nextToken) => client.models.ChangeLog.listChangeLogByCareCircleIdAndAt({ careCircleId: elder.careCircleId }, { nextToken }), 'ChangeLog');
      return { rows: [...data].sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_ROWS) };
    } catch (e) {
      return { error: `${t('No se pudo cargar el historial', 'Could not load the history')}: ${e instanceof Error ? e.message : String(e)}` };
    }
  }, [client, elder.careCircleId, t]);
  const apply = (r: { rows?: Row[]; error?: string }) => {
    if (r.rows) setRows(r.rows);
    setStatus(r.error ?? '');
    setLoaded(true);
  };

  useEffect(() => {
    let alive = true;
    void fetchRows().then((r) => alive && apply(r));
    return () => {
      alive = false;
    };
  }, [fetchRows]);

  const kindName = (k: string) => (KIND[k] ? (lang === 'en' ? KIND[k].en : KIND[k].es) : k);
  const textOf = (r: Row) => (lang === 'en' && r.textEn ? r.textEn : r.text);
  const filtered = useMemo(() => rows.filter((r) => matchesQuery([r.actorName, kindName(r.kind), r.about, textOf(r)], query)), [rows, query, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = paginate(filtered, page, size);

  return (
    <div className="change-history">
      <p className="cfg-hint">{t('Quién cambió qué y cuándo: medicinas, datos de la persona y equipo de cuidado. No incluye teléfonos, correos ni datos de salud, solo qué se cambió.', 'Who changed what and when: medications, the person\'s details and the care team. It does not include phones, emails or health details, only what was changed.')}</p>
      <p role="status" aria-live="polite">{status}</p>
      {rows.length > 0 && (
        <div className="list-tools" role="search">
          <label>
            {t('Buscar', 'Search')}{' '}
            <input type="search" value={query} placeholder={t('Persona, medicina, dosis…', 'Person, medication, dose…')} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          </label>{' '}
          <label>
            {t('Ver', 'Show')}{' '}
            <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n} {t('por página', 'per page')}</option>
              ))}
            </select>
          </label>{' '}
          <button type="button" className="btn btn-secondary" onClick={() => void fetchRows().then(apply)}>{t('Actualizar', 'Refresh')}</button>
        </div>
      )}
      {loaded && rows.length === 0 && !status ? (
        <p className="empty">{t('Todavía no hay cambios anotados. Aquí aparecerá, por ejemplo, “Gaby cambió la dosis de Losartán”.', 'No changes logged yet. Here you will see, for example, “Gaby changed the dose of Losartán”.')}</p>
      ) : rows.length > 0 && filtered.length === 0 ? (
        <p className="empty">
          {t(`Ningún cambio coincide con “${query}”.`, `No change matches “${query}”.`)}{' '}
          <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>{t('Borrar la búsqueda', 'Clear the search')}</button>
        </p>
      ) : (
        rows.length > 0 && (
          <>
            <p className="cfg-hint" role="status" aria-live="polite">
              {t(`Mostrando ${view.from}–${view.to} de ${view.total}${view.total !== rows.length ? ` (de ${rows.length} en total)` : ''}.`, `Showing ${view.from}–${view.to} of ${view.total}${view.total !== rows.length ? ` (of ${rows.length} in total)` : ''}.`)}
            </p>
            <ul className="notif-list">
              {view.items.map((r) => (
                <li key={r.id} className="med">
                  <p className="dose-head">
                    <strong>{r.actorName}</strong> {textOf(r)}
                  </p>
                  <p className="dose-state">
                    <span className="tag">{kindName(r.kind)}</span>
                    {r.about ? <> <span className="tag">{r.about}</span></> : null}{' '}
                    {longDateIn(lang, new Date(r.at), TZ)}, {formatTime(r.at)} ({TZ})
                  </p>
                </li>
              ))}
            </ul>
            {view.pages > 1 && (
              <nav className="pager" aria-label={t('Páginas del historial', 'History pages')}>
                <button type="button" className="btn" disabled={view.page <= 1} onClick={() => setPage(view.page - 1)}>{t('Anterior', 'Previous')}</button>
                <span> {t(`Página ${view.page} de ${view.pages}`, `Page ${view.page} of ${view.pages}`)} </span>
                <button type="button" className="btn" disabled={view.page >= view.pages} onClick={() => setPage(view.page + 1)}>{t('Siguiente', 'Next')}</button>
              </nav>
            )}
          </>
        )
      )}
    </div>
  );
}
