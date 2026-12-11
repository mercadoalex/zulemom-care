import { useCallback, useEffect, useState } from 'react';
import type { BedCareIn } from '../../amplify/functions/shared/bedcare';
import { getClient } from './client';
import { membersOf, type ElderLite } from './types';

export type BedCareRow = BedCareIn & { id: string };
export type BedCareNew = Omit<BedCareIn, 'doneAt' | 'recordedBy'>;

/** Últimas 24 h de BedCareEvent: alcanzan para la postura (rotación y atraso) y los cuidados de hoy. */
const WINDOW_H = 24;

/** Carga y guarda los cuidados en cama de una persona. Lo usan los cuidados en cama y la compañía de /hoy. */
export function useBedCare(elder: ElderLite, recorder: string) {
  const client = getClient();
  const [events, setEvents] = useState<BedCareRow[]>([]);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - WINDOW_H * 3_600_000).toISOString();
    const { data } = await client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since } });
    setEvents([...data].sort((a, b) => b.doneAt.localeCompare(a.doneAt)) as BedCareRow[]);
  }, [client, elder.id]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Guarda un cuidado (hecho ahora) y, si hay, la alerta para la familia. Devuelve el error o null. */
  const save = useCallback(
    async (row: BedCareNew, alert?: { severity: 'DECISION' | 'URGENT'; reason: string } | null): Promise<string | null> => {
      const now = new Date().toISOString();
      const res = await client.models.BedCareEvent.create({ ...membersOf(elder), ...row, kind: row.kind as 'POSTURA', doneAt: now, recordedBy: recorder, recordedAt: now });
      if (res.errors?.length) return res.errors[0].message;
      if (alert) await client.models.Alert.create({ ...membersOf(elder), severity: alert.severity, reason: alert.reason, resolved: false });
      await load();
      return null;
    },
    [client, elder, recorder, load],
  );

  return { events, save, reload: load };
}
