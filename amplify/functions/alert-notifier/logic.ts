import { elderDisplayName } from '../shared/elder';
import { isE164, prefsFor, type PrefRow } from '../shared/notify';
import { listAll, writeLog, type DataClient } from '../shared/notify-log';
import { alertKind, isRateLimited, rateKey, RATE_LIMIT_MIN, shouldSms, smsDecision, smsText } from '../shared/sms-alert';

export type AlertNotifierDeps = {
  /** Envía un SMS. Lanza si el proveedor falla. */
  sendSms: (msg: { to: string; body: string }) => Promise<void>;
  /** 'SIMULATED' en modo demo. */
  mode?: 'SENT' | 'SIMULATED';
  appUrl?: string;
  now?: Date;
};

export type NotifyResult =
  | { outcome: 'IGNORED'; why: 'NOT_FOUND' | 'INFO' | 'RESOLVED' | 'NO_RECIPIENTS' }
  | { outcome: 'RATE_LIMITED' | 'DONE'; sent: number; failed: number; skipped: number };

const REASON: Record<string, string> = {
  QUIET_HOURS: 'Horas de silencio (solo se envían las urgentes).',
  RATE: `Ya se envió un SMS de este tipo para esta persona hace menos de ${RATE_LIMIT_MIN} minutos.`,
};

/**
 * Envía el SMS de UNA alerta nueva. Reglas:
 *  1. Solo URGENT y DECISION (INFO nunca).
 *  2. Destinatarios: miembros activos con smsAlerts = true y teléfono E.164.
 *  3. Límite: como máximo 1 SMS por severidad+tipo de alerta y persona mayor cada 10 min (los envíos exitosos del
 *     NotificationLog son la memoria). Las alertas limitadas se registran como SKIPPED.
 *  4. Horas de silencio de cada destinatario, salvo URGENT, que siempre sale.
 * Nunca lanza por un fallo de envío: el stream reintentaría y repetiría SMS a quienes ya lo recibieron.
 */
export async function notifyAlert(client: DataClient, alertId: string, deps: AlertNotifierDeps): Promise<NotifyResult> {
  const now = deps.now ?? new Date();
  const alert = (await client.models.Alert.get({ id: alertId })).data;
  if (!alert) return { outcome: 'IGNORED', why: 'NOT_FOUND' };
  if (!shouldSms(alert.severity)) return { outcome: 'IGNORED', why: 'INFO' };
  if (alert.resolved === true) return { outcome: 'IGNORED', why: 'RESOLVED' };

  const [elder, members, prefRows] = await Promise.all([
    client.models.Elder.get({ id: alert.elderId }).then((r) => r.data),
    listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: alert.careCircleId }, { nextToken }), 'CareMember'),
    listAll((nextToken) => client.models.NotificationPreference.listNotificationPreferenceByCareCircleId({ careCircleId: alert.careCircleId }, { nextToken }), 'NotificationPreference'),
  ]);
  const prefs = prefRows as PrefRow[];
  const recipients = members.filter((m) => m.active !== false && isE164(m.phoneE164) && prefsFor(m, prefs).smsAlerts);
  if (recipients.length === 0) return { outcome: 'IGNORED', why: 'NO_RECIPIENTS' };

  const kind = rateKey(alert.severity as string, alertKind(alert.reason));
  const body = smsText({ elder, reason: alert.reason, createdAt: alert.createdAt, appUrl: deps.appUrl });
  const base = { careCircleId: alert.careCircleId, elderId: alert.elderId, familyMembers: alert.familyMembers, channel: 'SMS' as const, kind, severity: alert.severity, alertId: alert.id, text: body };

  // Memoria del límite: envíos exitosos recientes de esta clave (sin contar los saltados ni los fallidos).
  const recent = await listAll(
    (nextToken) => client.models.NotificationLog.listNotificationLogByElderIdAndSentAt({ elderId: alert.elderId, sentAt: { ge: new Date(now.getTime() - RATE_LIMIT_MIN * 60_000).toISOString() } }, { nextToken }),
    'NotificationLog',
  );
  const sentRecently = recent.filter((l) => l.channel === 'SMS' && l.kind === kind && (l.status === 'SENT' || l.status === 'SIMULATED')).map((l) => l.sentAt);
  if (isRateLimited(sentRecently, now)) {
    for (const m of recipients) await writeLog(client, { ...base, memberId: m.id, memberName: m.displayName, to: m.phoneE164, status: 'SKIPPED', detail: REASON.RATE, sentAt: now });
    return { outcome: 'RATE_LIMITED', sent: 0, failed: 0, skipped: recipients.length };
  }

  let sent = 0, failed = 0, skipped = 0;
  for (const m of recipients) {
    const entry = { ...base, memberId: m.id, memberName: m.displayName, to: m.phoneE164, sentAt: now };
    const decision = smsDecision(alert.severity, prefsFor(m, prefs), now);
    if (!decision.send) {
      skipped++;
      await writeLog(client, { ...entry, status: 'SKIPPED', detail: REASON[decision.reason] ?? decision.reason });
      continue;
    }
    try {
      await deps.sendSms({ to: m.phoneE164 as string, body });
      sent++;
      await writeLog(client, { ...entry, status: deps.mode ?? 'SENT' });
    } catch (e) {
      failed++;
      console.error(`alert-notifier: no se pudo enviar el SMS a ${m.id} (${elderDisplayName(elder)})`, e instanceof Error ? e.message : e);
      await writeLog(client, { ...entry, status: 'FAILED', detail: e instanceof Error ? e.message : String(e) });
    }
  }
  console.log(`alert-notifier: alerta ${alert.id} ${alert.severity}: ${sent} enviados, ${skipped} saltados, ${failed} fallidos`);
  return { outcome: 'DONE', sent, failed, skipped };
}
