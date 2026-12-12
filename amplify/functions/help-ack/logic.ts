import type { DataClient } from '../shared/notify-log';
import { elderDisplayName } from '../shared/elder';

/** El enlace vale 24 horas desde que se mandó el SMS. */
export const ACK_LINK_HOURS = 24;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,40}$/;

export type AckView = { elderName: string; need: string; reason: string; createdAt: string; to: string; ackByName: string | null; ackAt: string | null; resolved: boolean };

/**
 * "Ya voy": `confirm` = false solo muestra de qué se trata (GET; los visores de enlaces de los teléfonos abren la página
 * solos y no deben contestar por la persona). `confirm` = true anota quién va (POST). Si ya contestó alguien, no se
 * sobrescribe: se devuelve quién fue.
 */
export async function ackHelp(client: DataClient, token: string, confirm: boolean, now = new Date()): Promise<AckView> {
  if (!TOKEN_RE.test(token)) throw new Error('Enlace no válido');
  const { data: log } = await client.models.NotificationLog.get({ id: token });
  if (!log || !log.alertId || log.channel !== 'SMS') throw new Error('Enlace no válido');
  if (now.getTime() - new Date(log.sentAt).getTime() > ACK_LINK_HOURS * 3_600_000) throw new Error('Este enlace ya venció');
  const { data: alert } = await client.models.Alert.get({ id: log.alertId });
  if (!alert) throw new Error('El aviso ya no existe');
  const { data: elder } = await client.models.Elder.get({ id: alert.elderId });
  let ackByName = alert.ackByName ?? null;
  let ackAt = alert.ackAt ?? null;
  if (confirm && !ackAt && alert.resolved !== true) {
    ackByName = log.memberName;
    ackAt = now.toISOString();
    const res = await client.models.Alert.update({ id: alert.id, ackByName, ackAt, ackTold: false });
    if (res.errors?.length) throw new Error(res.errors[0].message);
  }
  return {
    elderName: elderDisplayName(elder),
    need: alert.need ?? 'URGENTE',
    reason: alert.reason,
    createdAt: alert.createdAt,
    to: log.memberName,
    ackByName,
    ackAt,
    resolved: alert.resolved === true,
  };
}
