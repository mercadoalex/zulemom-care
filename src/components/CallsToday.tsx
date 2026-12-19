import { useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { formatTime, startOfTodayIso, TZ } from '../lib/time';
import type { ElderLite } from '../lib/types';

const STATUS = { ANSWERED: { es: 'Contestada', en: 'Answered' }, DECLINED: { es: 'Rechazada', en: 'Declined' }, MISSED: { es: 'Perdida', en: 'Missed' } } as const;

/** Llamadas de hoy, con la hora en America/Mexico_City. */
export default function CallsToday({ elder }: { elder: ElderLite }) {
  const { t } = useT();
  const [rows, setRows] = useState<{ id: string; time: string; who: string; status: keyof typeof STATUS; dur: number }[]>([]);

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
          who: (c.contactId && names.get(c.contactId)) || c.fromNumber || '',
          status: c.status ?? 'MISSED',
          dur: c.durationSec ?? 0,
        })),
      );
    })();
  }, [elder.id]);

  if (rows.length === 0) return <p className="empty">{t(`Hoy no hay llamadas (${TZ}).`, `No calls today (${TZ}).`)}</p>;
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.id}>
          {r.time}: {r.who || t('Número oculto', 'Hidden number')}, {t(STATUS[r.status].es, STATUS[r.status].en)}{r.dur ? `, ${Math.ceil(r.dur / 60)} min` : ''}
        </li>
      ))}
    </ul>
  );
}
