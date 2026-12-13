/**
 * Utilidades compartidas por daily-report y alert-notifier: cliente de Data, lectura paginada, destino enmascarado
 * y escritura del registro NotificationLog (el que se ve en /familia).
 */
import type { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';
import { must } from './data';

export type DataClient = ReturnType<typeof generateClient<Schema>>;

/** Recorre todas las páginas de una consulta de Data y devuelve todas las filas. */
export async function listAll<T>(page: (nextToken?: string | null) => Promise<{ data: T[]; nextToken?: string | null; errors?: readonly { message: string }[] | null }>, what: string): Promise<T[]> {
  const rows: T[] = [];
  let nextToken: string | null | undefined;
  do {
    const res = must(await page(nextToken), what);
    rows.push(...res.data);
    nextToken = res.nextToken;
  } while (nextToken);
  return rows;
}

/** "+525512345678" -> "+52•••••5678"; "gaby@mail.com" -> "g•••@mail.com". Para no guardar el dato completo en el registro. */
export function maskDestination(to: string): string {
  if (to.includes('@')) {
    const [u, d] = to.split('@');
    return `${u.slice(0, 1)}•••@${d}`;
  }
  return to.length <= 7 ? '•••' : `${to.slice(0, 3)}•••••${to.slice(-4)}`;
}

export type LogEntry = {
  /** Id del registro. Para los SMS de ayuda es el token del enlace "Ya voy" (aleatorio, ver helpToken). */
  id?: string;
  careCircleId: string;
  elderId: string;
  familyMembers?: (string | null)[] | null;
  memberId?: string | null;
  memberName: string;
  channel: 'EMAIL' | 'SMS';
  status: 'SENT' | 'SIMULATED' | 'SKIPPED' | 'FAILED';
  kind: string;
  severity?: string | null;
  alertId?: string | null;
  text: string;
  to?: string | null;
  detail?: string | null;
  sentAt: Date;
};

/** Guarda una fila de NotificationLog. Nunca lanza: un fallo del registro no debe impedir ni repetir el aviso. */
export async function writeLog(client: DataClient, e: LogEntry): Promise<void> {
  try {
    const { errors } = await client.models.NotificationLog.create({
      ...(e.id ? { id: e.id } : {}),
      careCircleId: e.careCircleId,
      elderId: e.elderId,
      familyMembers: e.familyMembers as string[] | undefined,
      memberId: e.memberId ?? undefined,
      memberName: e.memberName,
      channel: e.channel,
      status: e.status,
      kind: e.kind,
      severity: e.severity ?? undefined,
      alertId: e.alertId ?? undefined,
      text: e.text.slice(0, 4000),
      to: e.to ? maskDestination(e.to) : undefined,
      detail: e.detail?.slice(0, 500),
      sentAt: e.sentAt.toISOString(),
    });
    if (errors?.length) console.error('NotificationLog.create', errors[0].message);
  } catch (err) {
    console.error('NotificationLog.create', err);
  }
}
