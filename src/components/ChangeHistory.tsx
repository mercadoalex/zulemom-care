import { useCallback, useEffect, useMemo, useState } from 'react';
import { matchesQuery, paginate } from '../../amplify/functions/shared/list-view';
import { listAll } from '../../amplify/functions/shared/notify-log';
import { getClient } from '../lib/client';
import { formatTime, longDate, TZ } from '../lib/time';
import { type ElderLite } from '../lib/types';

type Row = { id: string; actorName: string; kind: string; about?: string | null; text: string; at: string };

const KIND: Record<string, string> = { MEDICINA: 'Medicina', PERSONA: 'Persona', EQUIPO: 'Equipo' };
const MAX_ROWS = 1000;
const PAGE_SIZES = [10, 20];

/**
 * Historial de cambios (/familia/historial): quién cambió qué y cuándo, de las medicinas, los datos de la persona y el
 * equipo. Lo anotan las Lambdas junto con el cambio (ver shared/change-log.ts), así que no depende de la pantalla.
 * Se busca por persona, tipo o texto y se ve de 10 o 20 en 20, lo más nuevo primero.
 */
export default function ChangeHistory({ elder }: { elder: ElderLite }) {
  const client = getClient();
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
      return { error: `No se pudo cargar el historial: ${e instanceof Error ? e.message : String(e)}` };
    }
  }, [client, elder.careCircleId]);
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

  const filtered = useMemo(() => rows.filter((r) => matchesQuery([r.actorName, KIND[r.kind] ?? r.kind, r.about, r.text], query)), [rows, query]);
  const view = paginate(filtered, page, size);

  return (
    <div className="change-history">
      <p className="cfg-hint">Quién cambió qué y cuándo: medicinas, datos de la persona y equipo de cuidado. No incluye teléfonos, correos ni datos de salud, solo qué se cambió.</p>
      <p role="status" aria-live="polite">{status}</p>
      {rows.length > 0 && (
        <div className="list-tools" role="search">
          <label>
            Buscar{' '}
            <input type="search" value={query} placeholder="Persona, medicina, dosis…" onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          </label>{' '}
          <label>
            Ver{' '}
            <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }}>
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n} por página</option>
              ))}
            </select>
          </label>{' '}
          <button type="button" className="btn btn-secondary" onClick={() => void fetchRows().then(apply)}>Actualizar</button>
        </div>
      )}
      {loaded && rows.length === 0 && !status ? (
        <p className="empty">Todavía no hay cambios anotados. Aquí aparecerá, por ejemplo, “Gaby cambió la dosis de Losartán”.</p>
      ) : rows.length > 0 && filtered.length === 0 ? (
        <p className="empty">
          Ningún cambio coincide con “{query}”.{' '}
          <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>Borrar la búsqueda</button>
        </p>
      ) : (
        rows.length > 0 && (
          <>
            <p className="cfg-hint" role="status" aria-live="polite">
              Mostrando {view.from}–{view.to} de {view.total}{view.total !== rows.length ? ` (de ${rows.length} en total)` : ''}.
            </p>
            <ul className="notif-list">
              {view.items.map((r) => (
                <li key={r.id} className="med">
                  <p className="dose-head">
                    <strong>{r.actorName}</strong> {r.text}
                  </p>
                  <p className="dose-state">
                    <span className="tag">{KIND[r.kind] ?? r.kind}</span>
                    {r.about ? <> <span className="tag">{r.about}</span></> : null}{' '}
                    {longDate(new Date(r.at))}, {formatTime(r.at)} ({TZ})
                  </p>
                </li>
              ))}
            </ul>
            {view.pages > 1 && (
              <nav className="pager" aria-label="Páginas del historial">
                <button type="button" className="btn" disabled={view.page <= 1} onClick={() => setPage(view.page - 1)}>Anterior</button>
                <span> Página {view.page} de {view.pages} </span>
                <button type="button" className="btn" disabled={view.page >= view.pages} onClick={() => setPage(view.page + 1)}>Siguiente</button>
              </nav>
            )}
          </>
        )
      )}
    </div>
  );
}
