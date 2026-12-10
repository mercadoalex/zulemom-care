import { useCallback, useEffect, useState } from 'react';
import { composeReport, runDailyReport } from '../../amplify/functions/daily-report/logic';
import { renderEmail, type EmailContent } from '../../amplify/functions/shared/report-email';
import { mxNow } from '../../amplify/functions/shared/time';
import { getClient } from '../lib/client';
import { formatTime, longDate, TZ } from '../lib/time';
import { elderName, type ElderLite } from '../lib/types';

type Row = { id: string; memberName: string; channel?: string | null; status?: string | null; text: string; detail?: string | null; to?: string | null; sentAt: string };

const CHANNEL: Record<string, string> = { EMAIL: 'Correo', SMS: 'SMS' };
const STATUS: Record<string, string> = { SENT: 'Enviado', SIMULATED: 'Simulado (demo)', SKIPPED: 'No se envió', FAILED: 'Falló' };

/**
 * "Notificaciones enviadas" (/familia, solo FAMILY): quién recibió qué, por qué canal y cuándo, incluidos los
 * avisos que no se enviaron (horas de silencio, límite de frecuencia, error). En modo demo todo es simulado.
 * "Generar reporte de hoy" muestra una vista previa del correo con los datos de hoy (con el texto de plantilla;
 * el correo real de las 8 p. m. usa IA cuando está disponible). En modo demo también lo "envía".
 */
export default function NotificationsSent({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [preview, setPreview] = useState<EmailContent>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const { data, errors } = await client.models.NotificationLog.listNotificationLogByElderIdAndSentAt({ elderId: elder.id });
    if (errors?.length) return setStatus(`No se pudo cargar el registro: ${errors[0].message}`);
    setRows([...data].sort((a, b) => b.sentAt.localeCompare(a.sentAt)).slice(0, 40));
  }, [client, elder.id]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 15_000); // los SMS de una alerta nueva llegan segundos después
    return () => window.clearInterval(t);
  }, [load]);

  async function generate() {
    setBusy(true);
    setStatus('');
    try {
      const { report, summary, source } = await composeReport(client as never, elder as never, mxNow().ymd);
      const email = renderEmail(report, { summary, recipientName: 'familia', appUrl: window.location.origin });
      setPreview(email);
      setStatus(`Vista previa lista (texto ${source === 'ai' ? 'con IA' : 'de plantilla'}). Nada se ha enviado.`);
    } catch (e) {
      setStatus(`No se pudo generar el reporte: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function sendSimulated() {
    setBusy(true);
    try {
      const res = await runDailyReport(client as never, { mode: 'SIMULATED', sendEmail: async () => undefined, appUrl: window.location.origin });
      setStatus(res.emailsSent ? `Simulado: ${res.emailsSent} correo(s) "enviado(s)". Aparecen en el registro.` : 'Nadie tiene activado el correo diario (con correo en su perfil).');
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notifs-sent">
      <p>
        <button type="button" className="btn" disabled={busy} onClick={() => void generate()}>
          Generar reporte de hoy
        </button>{' '}
        {__DEMO__ && (
          <button type="button" className="btn" disabled={busy} onClick={() => void sendSimulated()}>
            Simular el envío de las 8 p. m.
          </button>
        )}{' '}
        <button type="button" className="btn" onClick={() => void load()}>
          Actualizar
        </button>
      </p>
      <p role="status" aria-live="polite">{status}</p>

      {preview && (
        <section aria-labelledby="t-preview">
          <h3 id="t-preview">Vista previa: {preview.subject}</h3>
          <iframe title={`Vista previa del correo de ${elderName(elder)}`} sandbox="" srcDoc={preview.html} style={{ width: '100%', minHeight: 420, border: '2px solid #888', borderRadius: 8, background: '#fff' }} />
          <p>
            <button type="button" className="btn" onClick={() => setPreview(undefined)}>
              Cerrar vista previa
            </button>
          </p>
        </section>
      )}

      {rows.length === 0 ? (
        <p className="empty">Todavía no se ha enviado ningún aviso.</p>
      ) : (
        <ul className="notif-list">
          {rows.map((r) => (
            <li key={r.id} className="med">
              <p className="dose-head">
                {r.memberName} <span className="tag">{CHANNEL[r.channel ?? ''] ?? r.channel}</span>{' '}
                <span className="tag">{STATUS[r.status ?? ''] ?? r.status}</span>
              </p>
              <p className="dose-state">
                {longDate(new Date(r.sentAt))}, {formatTime(r.sentAt)} ({TZ}){r.to ? ` · ${r.to}` : ''}
              </p>
              <p className="notif-text">{r.text.split('\n')[0]}</p>
              {r.detail && <p className="help">{r.detail}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
