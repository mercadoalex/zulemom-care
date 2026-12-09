import { useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { formatTime, startOfTodayIso, TZ } from '../lib/time';
import type { ElderLite } from '../lib/types';

const STATUS = { ANSWERED: 'Contestada', DECLINED: 'Rechazada', MISSED: 'Perdida' } as const;

/** Llamadas de hoy, con la hora en America/Mexico_City. */
export default function CallsToday({ elder }: { elder: ElderLite }) {
  const [rows, setRows] = useState<{ id: string; time: string; who: string; status: string; dur: number }[]>([]);

  useEffect(() => {
    const client = getClient();
    (async () => {
      const [{ data: calls }, { data: contacts }] = await Promise.all([
        client.models.CallLog.listCallLogByElderIdAndStartedAt({ elderId: elder.id, startedAt: { ge: startOfTodayIso() } }),
        client.models.PhoneContact.listPhoneContactByElderId({ elderId: elder.id }),
      ]);
      const names = new Map(contacts.map((c) => [c.id, c.name]));
      setRows(
        calls.map((c) => ({
          id: c.id,
          time: formatTime(c.startedAt),
          who: (c.contactId && names.get(c.contactId)) || c.fromNumber || 'Número oculto',
          status: STATUS[c.status ?? 'MISSED'],
          dur: c.durationSec ?? 0,
        })),
      );
    })();
  }, [elder.id]);

  if (rows.length === 0) return <p className="empty">Hoy no hay llamadas ({TZ}).</p>;
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.id}>
          {r.time}: {r.who}, {r.status}{r.dur ? `, ${Math.ceil(r.dur / 60)} min` : ''}
        </li>
      ))}
    </ul>
  );
}
