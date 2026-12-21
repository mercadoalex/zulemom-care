import { useCallback, useEffect, useMemo, useState } from 'react';
import { composeReport, runDailyReport } from '../../amplify/functions/daily-report/logic';
import { renderEmail, type EmailContent } from '../../amplify/functions/shared/report-email';
import { matchesQuery, paginate } from '../../amplify/functions/shared/list-view';
import { listAll } from '../../amplify/functions/shared/notify-log';
import { mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { longDateIn, useT } from '../lib/i18n';
import { formatTime, TZ } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';

type Row = { id: string; memberName: string; channel?: string | null; status?: string | null; text: string; detail?: string | null; to?: string | null; sentAt: string };

const CHANNEL: Record<string, { es: string; en: string }> = { EMAIL: { es: 'Correo', en: 'Email' }, SMS: { es: 'SMS', en: 'SMS' } };
const STATUS: Record<string, { es: string; en: string }> = {
  SENT: { es: 'Enviado', en: 'Sent' },
  SIMULATED: { es: 'Simulado (demo)', en: 'Simulated (demo)' },
  SKIPPED: { es: 'No se envió', en: 'Not sent' },
  FAILED: { es: 'Falló', en: 'Failed' },
};
/** Cuántas filas se traen como máximo (las más nuevas). Con tres personas y pocos avisos al día, es meses de historia. */
const MAX_ROWS = 1000;
const PAGE_SIZES = [10, 20];

/**
 * "Notificaciones enviadas" (/familia, solo FAMILY): quién recibió qué, por qué canal y cuándo, incluidos los
 * avisos que no se enviaron (horas de silencio, límite de frecuencia, error). En modo demo todo es simulado.
 * La lista se busca (por persona, canal, estado, teléfono o texto) y se muestra de 10 o 20 en 20, las más nuevas primero.
 * "Generar reporte de hoy" muestra una vista previa del correo con los datos de hoy (con el texto de plantilla;
 * el correo real de las 8 p. m. usa IA cuando está disponible). En modo demo también lo "envía".
 */
export default function NotificationsSent({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const [rows, setRows] = useState<Row[]>([]);
  const [preview, setPreview] = useState<EmailContent>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const data = await listAll((nextToken) => client.models.NotificationLog.listNotificationLogByElderIdAndSentAt({ elderId: elder.id }, { nextToken }), 'NotificationLog');
      setRows([...data].sort((a, b) => b.sentAt.localeCompare(a.sentAt)).slice(0, MAX_ROWS));
    } catch (e) {
      setStatus(`${t('No se pudo cargar el registro', 'Could not load the log')}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [client, elder.id, t]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15_000); // los SMS de una alerta nueva llegan segundos después
    return () => window.clearInterval(timer);
  }, [load]);

  const chanName = (c?: string | null) => (c && CHANNEL[c] ? (lang === 'en' ? CHANNEL[c].en : CHANNEL[c].es) : (c ?? ''));
  const statName = (s?: string | null) => (s && STATUS[s] ? (lang === 'en' ? STATUS[s].en : STATUS[s].es) : (s ?? ''));
  const filtered = useMemo(
    () => rows.filter((r) => matchesQuery([r.memberName, chanName(r.channel), statName(r.status), r.to, r.text, r.detail], query)),
    [rows, query, lang], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const view = paginate(filtered, page, size);

  async function generate() {
    setBusy(true);
    setStatus('');
    try {
      const { report, summary, source } = await composeReport(client as never, elder as never, mxNow().ymd, undefined, lang);
      const email = renderEmail(report, { summary, recipientName: 'familia', appUrl: window.location.origin });
      setPreview(email);
      setStatus(t(`Vista previa lista (texto ${source === 'ai' ? 'con IA' : 'de plantilla'}). Nada se ha enviado.`, `Preview ready (${source === 'ai' ? 'AI-written' : 'template'} text). Nothing has been sent.`));
    } catch (e) {
      setStatus(`${t('No se pudo generar el reporte', 'Could not generate the report')}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function sendSimulated() {
    setBusy(true);
    try {
      const res = await runDailyReport(client as never, { mode: 'SIMULATED', sendEmail: async () => undefined, appUrl: window.location.origin });
      setStatus(res.emailsSent ? t(`Simulado: ${res.emailsSent} correo(s) "enviado(s)". Aparecen en el registro.`, `Simulated: ${res.emailsSent} email(s) "sent". They show up in the log.`) : t('Nadie tiene activado el correo diario (con correo en su perfil).', 'Nobody has the daily email turned on (with an email in their profile).'));
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notifs-sent">
      <p>
        <button type="button" className="btn" disabled={busy} onClick={() => void generate()}>
          {t('Generar reporte de hoy', "Generate today's report")}
        </button>{' '}
        {__DEMO__ && (
          <button type="button" className="btn" disabled={busy} onClick={() => void sendSimulated()}>
            {t('Simular el envío de las 8 p. m.', 'Simulate the 8 p.m. send')}
          </button>
        )}{' '}
        <button type="button" className="btn" onClick={() => void load()}>
          {t('Actualizar', 'Refresh')}
        </button>
      </p>
      <p role="status" aria-live="polite">{status}</p>

      {preview && (
        <section aria-labelledby="t-preview">
          <h3 id="t-preview">{t('Vista previa', 'Preview')}: {preview.subject}</h3>
          <iframe title={t(`Vista previa del correo de ${elderName(elder)}`, `Email preview for ${elderName(elder)}`)} sandbox="" srcDoc={preview.html} style={{ width: '100%', minHeight: 420, border: '2px solid #888', borderRadius: 8, background: '#fff' }} />
          <p>
            <button type="button" className="btn" onClick={() => setPreview(undefined)}>
              {t('Cerrar vista previa', 'Close preview')}
            </button>
          </p>
        </section>
      )}

      {rows.length > 0 && (
        <div className="list-tools" role="search">
          <label>
            {t('Buscar', 'Search')}{' '}
            <input
              type="search"
              value={query}
              placeholder={t('Persona, SMS, Falló, texto…', 'Person, SMS, Failed, text…')}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>{' '}
          <label>
            {t('Ver', 'Show')}{' '}
            <select
              value={size}
              onChange={(e) => {
                setSize(Number(e.target.value));
                setPage(1);
              }}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n} {t('por página', 'per page')}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="empty">{t('Todavía no se ha enviado ningún aviso.', 'No notification has been sent yet.')}</p>
      ) : filtered.length === 0 ? (
        <p className="empty">
          {t(`Ningún aviso coincide con “${query}”.`, `No notification matches “${query}”.`)}{' '}
          <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>{t('Borrar la búsqueda', 'Clear the search')}</button>
        </p>
      ) : (
        <>
        <p className="cfg-hint" role="status" aria-live="polite">
          {t(`Mostrando ${view.from}–${view.to} de ${view.total}${view.total !== rows.length ? ` (de ${rows.length} en total)` : ''}.`, `Showing ${view.from}–${view.to} of ${view.total}${view.total !== rows.length ? ` (of ${rows.length} in total)` : ''}.`)}
        </p>
        <ul className="notif-list">
          {view.items.map((r) => (
            <li key={r.id} className="med">
              <p className="dose-head">
                {r.memberName} <span className="tag">{chanName(r.channel)}</span>{' '}
                <span className="tag">{statName(r.status)}</span>
              </p>
              <p className="dose-state">
                {longDateIn(lang, new Date(r.sentAt), TZ)}, {formatTime(r.sentAt)} ({TZ}){r.to ? ` · ${r.to}` : ''}
              </p>
              <p className="notif-text">{r.text.split('\n')[0]}</p>
              {r.detail && <p className="help">{r.detail}</p>}
            </li>
          ))}
        </ul>
        {view.pages > 1 && (
          <nav className="pager" aria-label={t('Páginas de avisos', 'Notification pages')}>
            <button type="button" className="btn" disabled={view.page <= 1} onClick={() => setPage(view.page - 1)}>{t('Anterior', 'Previous')}</button>
            <span> {t(`Página ${view.page} de ${view.pages}`, `Page ${view.page} of ${view.pages}`)} </span>
            <button type="button" className="btn" disabled={view.page >= view.pages} onClick={() => setPage(view.page + 1)}>{t('Siguiente', 'Next')}</button>
          </nav>
        )}
        </>
      )}
    </div>
  );
}
