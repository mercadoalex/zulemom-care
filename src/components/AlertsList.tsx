import { useCallback, useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { useSession } from '../lib/session';
import { formatTime } from '../lib/time';
import type { ElderLite } from '../lib/types';

type Alert = { id: string; severity?: string | null; reason: string; resolved?: boolean | null; resolvedBy?: string | null; createdAt: string };
const LABEL: Record<string, string> = { URGENT: 'Urgente', DECISION: 'Decidir', INFO: 'Aviso' };
const ORDER: Record<string, number> = { URGENT: 0, DECISION: 1, INFO: 2 };

/** Unresolved alerts first (urgent, then decisions, then notices), with a "Resolver" action. */
export default function AlertsList({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { displayName } = useSession();
  const [alerts, setAlerts] = useState<Alert[]>([]);

  const load = useCallback(async () => {
    const { data } = await client.models.Alert.listAlertByElderId({ elderId: elder.id });
    setAlerts(data);
  }, [client, elder.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = alerts
    .filter((a) => !a.resolved)
    .sort((a, b) => (ORDER[a.severity ?? 'INFO'] ?? 3) - (ORDER[b.severity ?? 'INFO'] ?? 3) || b.createdAt.localeCompare(a.createdAt));
  const resolved = alerts.length - open.length;

  async function resolve(a: Alert) {
    await client.models.Alert.update({ id: a.id, resolved: true, resolvedBy: displayName ?? 'familia' });
    void load();
  }

  return (
    <div>
      {open.length === 0 && <p className="empty">Sin alertas pendientes.</p>}
      <ul className="alert-list">
        {open.map((a) => (
          <li key={a.id} className={`alert alert-${(a.severity ?? 'INFO').toLowerCase()}`}>
            <p>
              <span className="alert-tag">{LABEL[a.severity ?? 'INFO']}</span> <span className="alert-time">{formatTime(a.createdAt)}</span>
            </p>
            <p className="alert-reason">{a.reason}</p>
            <button type="button" className="btn" onClick={() => void resolve(a)}>
              Resolver
            </button>
          </li>
        ))}
      </ul>
      {resolved > 0 && <p className="help">{resolved === 1 ? '1 alerta resuelta.' : `${resolved} alertas resueltas.`}</p>}
    </div>
  );
}
