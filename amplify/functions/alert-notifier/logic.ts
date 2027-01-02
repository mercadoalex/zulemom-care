import { elderDisplayName } from '../shared/elder';
import { isE164, prefsFor, type PrefRow } from '../shared/notify';
import { listAll, writeLog, type DataClient } from '../shared/notify-log';
import { alertKind, helpSmsText, isRateLimited, rateKey, RATE_LIMIT_MIN, shouldSms, smsDecision, smsText } from '../shared/sms-alert';
import { onDuty, type Shift } from '../shared/coverage';
import { HELP_ESCALATE_MIN } from '../shared/help';
import { mxNow } from '../shared/time';

export type AlertNotifierDeps = {
  /** Envía un SMS. Lanza si el proveedor falla. */
  sendSms: (msg: { to: string; body: string }) => Promise<void>;
  /** 'SIMULATED' en modo demo. */
  mode?: 'SENT' | 'SIMULATED';
  appUrl?: string;
  now?: Date;
  /** Token aleatorio del enlace "Ya voy" (id del NotificationLog). Por defecto, 20 caracteres de crypto. */
  token?: () => string;
  /** Programa la revisión de "nadie contestó" (alerta ALGO). Sin esto (pruebas, demo) no se programa. */
  scheduleEscalation?: (alertId: string, at: Date) => Promise<void>;
};

/** 120 bits aleatorios en base64url: no se puede adivinar. */
export function helpToken(): string {
  const b = new Uint8Array(15);
  crypto.getRandomValues(b);
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  // 15 bytes = 120 bits = 20 caracteres de 6 bits (funciona igual en Lambda y en el navegador del demo).
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += abc[(n >> 18) & 63] + abc[(n >> 12) & 63] + abc[(n >> 6) & 63] + abc[n & 63];
  }
  return out;
}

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
  const subscribed = members.filter((m) => m.active !== false && isE164(m.phoneE164) && prefsFor(m, prefs).smsAlerts);
  if (alert.need && alert.routeTo) return notifyHelp(client, { alert, elder, members, subscribed, prefs, now, deps });
  const recipients = subscribed;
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
      console.error('alert-notifier: no se pudo enviar el SMS a %s (%s)', m.id, elderDisplayName(elder), e instanceof Error ? e.message : e);
      await writeLog(client, { ...entry, status: 'FAILED', detail: e instanceof Error ? e.message : String(e) });
    }
  }
  console.log(`alert-notifier: alerta ${alert.id} ${alert.severity}: ${sent} enviados, ${skipped} saltados, ${failed} fallidos`);
  return { outcome: 'DONE', sent, failed, skipped };
}

type Member = { id: string; displayName: string; role?: string | null; active?: boolean | null; phoneE164?: string | null; workDays?: (number | null)[] | null; workFrom?: string | null; workTo?: string | null };
type AlertRow = { id: string; careCircleId: string; elderId: string; familyMembers?: (string | null)[] | null; severity?: string | null; reason: string; createdAt: string; need?: string | null; routeTo?: string | null; ackAt?: string | null; resolved?: boolean | null };

/** Cuidadoras con teléfono que están de turno ahora (horario y descansos de hoy). */
async function caregiversOnDuty(client: DataClient, elderId: string, members: Member[], now: Date): Promise<Member[]> {
  const cov = (await client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId, date: { eq: mxNow(now).ymd } })).data;
  return members.filter((m) => m.role === 'CAREGIVER' && m.active !== false && isE164(m.phoneE164) && onDuty({ name: m.displayName, workDays: m.workDays, workFrom: m.workFrom, workTo: m.workTo } satisfies Shift, cov, now));
}

/** Manda el SMS de ayuda (con su enlace "Ya voy") a cada destinatario. A la cuidadora de turno, siempre; a la familia, según sus avisos. */
async function sendHelp(client: DataClient, o: { alert: AlertRow; elder: unknown; to: { m: Member; force: boolean }[]; prefs: PrefRow[]; now: Date; deps: AlertNotifierDeps; escalated?: string }) {
  const { alert, now, deps } = o;
  const kind = `${alert.severity}:AYUDA`;
  let sent = 0, failed = 0, skipped = 0;
  for (const { m, force } of o.to) {
    const id = (deps.token ?? helpToken)();
    const ackUrl = deps.appUrl ? `${deps.appUrl.replace(/\/$/, '')}/voy/${id}` : undefined;
    const body = helpSmsText({ elder: o.elder as never, need: alert.need ?? 'URGENTE', reason: alert.reason, createdAt: alert.createdAt, ackUrl, escalated: o.escalated });
    const entry = { id, careCircleId: alert.careCircleId, elderId: alert.elderId, familyMembers: alert.familyMembers, channel: 'SMS' as const, kind, severity: alert.severity, alertId: alert.id, text: body, memberId: m.id, memberName: m.displayName, to: m.phoneE164, sentAt: now };
    const decision = force ? { send: true as const } : smsDecision(alert.severity, prefsFor(m, o.prefs), now);
    if (!decision.send) {
      skipped++;
      await writeLog(client, { ...entry, status: 'SKIPPED', detail: REASON[(decision as { reason: string }).reason] ?? (decision as { reason: string }).reason });
      continue;
    }
    try {
      await deps.sendSms({ to: m.phoneE164 as string, body });
      sent++;
      await writeLog(client, { ...entry, status: deps.mode ?? 'SENT' });
    } catch (e) {
      failed++;
      await writeLog(client, { ...entry, status: 'FAILED', detail: e instanceof Error ? e.message : String(e) });
    }
  }
  return { sent, failed, skipped };
}

/**
 * Alerta de "Necesito ayuda" (shared/help.ts). Sin límite de frecuencia: un pedido de ayuda nunca se calla.
 *  - TURNO (necesita algo): a la cuidadora de turno; se programa la revisión en 5 minutos. Si no hay nadie de turno, a
 *    la familia (según sus avisos).
 *  - TODOS (se siente mal o urgente): a la familia y a la cuidadora de turno.
 */
async function notifyHelp(client: DataClient, o: { alert: AlertRow; elder: unknown; members: Member[]; subscribed: Member[]; prefs: PrefRow[]; now: Date; deps: AlertNotifierDeps }): Promise<NotifyResult> {
  const duty = await caregiversOnDuty(client, o.alert.elderId, o.members, o.now);
  const family = o.subscribed.filter((m) => !duty.some((d) => d.id === m.id));
  const to = o.alert.routeTo === 'TURNO' && duty.length
    ? duty.map((m) => ({ m, force: true }))
    : [...duty.map((m) => ({ m, force: true })), ...family.map((m) => ({ m, force: false }))];
  if (to.length === 0) return { outcome: 'IGNORED', why: 'NO_RECIPIENTS' };
  const r = await sendHelp(client, { ...o, to });
  if (o.alert.routeTo === 'TURNO' && duty.length && o.deps.scheduleEscalation) {
    try {
      await o.deps.scheduleEscalation(o.alert.id, new Date(o.now.getTime() + HELP_ESCALATE_MIN * 60_000));
    } catch (e) {
      // Si no se puede programar, se le avisa a la familia ahora: es mejor de más que nunca.
      console.error('alert-notifier: no se pudo programar la revisión; se avisa a la familia', e);
      const extra = await sendHelp(client, { ...o, to: family.map((m) => ({ m, force: false })) });
      r.sent += extra.sent; r.failed += extra.failed; r.skipped += extra.skipped;
    }
  }
  console.log(`alert-notifier: ayuda ${o.alert.id} ${o.alert.need}/${o.alert.routeTo}: ${r.sent} enviados, ${r.skipped} saltados, ${r.failed} fallidos`);
  return { outcome: 'DONE', ...r };
}

/**
 * Revisión programada a los 5 minutos de una alerta ALGO: si nadie contestó "Ya voy" ni se resolvió, se le avisa a la
 * familia ("Rosa no contestó…"). Se puede repetir sin riesgo: `escalatedAt` evita mandarlo dos veces.
 */
export async function escalateHelp(client: DataClient, alertId: string, deps: AlertNotifierDeps): Promise<NotifyResult> {
  const now = deps.now ?? new Date();
  const alert = (await client.models.Alert.get({ id: alertId })).data as (AlertRow & { escalatedAt?: string | null }) | null;
  if (!alert) return { outcome: 'IGNORED', why: 'NOT_FOUND' };
  if (alert.resolved === true || alert.ackAt || alert.escalatedAt) return { outcome: 'IGNORED', why: 'RESOLVED' };
  const [elder, members, prefRows] = await Promise.all([
    client.models.Elder.get({ id: alert.elderId }).then((r) => r.data),
    listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: alert.careCircleId }, { nextToken }), 'CareMember'),
    listAll((nextToken) => client.models.NotificationPreference.listNotificationPreferenceByCareCircleId({ careCircleId: alert.careCircleId }, { nextToken }), 'NotificationPreference'),
  ]);
  const prefs = prefRows as PrefRow[];
  // A quién se le avisó primero (los SMS de esta alerta): a esas personas no se les repite.
  const logs = await listAll(
    (nextToken) => client.models.NotificationLog.listNotificationLogByElderIdAndSentAt({ elderId: alert.elderId, sentAt: { ge: alert.createdAt } }, { nextToken }),
    'NotificationLog',
  );
  const first = logs.filter((l) => l.alertId === alert.id && (l.status === 'SENT' || l.status === 'SIMULATED'));
  const family = (members as Member[]).filter((m) => m.active !== false && isE164(m.phoneE164) && prefsFor(m, prefs).smsAlerts && !first.some((l) => l.memberId === m.id));
  await client.models.Alert.update({ id: alert.id, escalatedAt: now.toISOString() });
  if (family.length === 0) return { outcome: 'IGNORED', why: 'NO_RECIPIENTS' };
  const who = [...new Set(first.map((l) => l.memberName.split(' ')[0]))].join(' y ') || 'La cuidadora';
  const r = await sendHelp(client, { alert, elder, to: family.map((m) => ({ m, force: false })), prefs, now, deps, escalated: who });
  return { outcome: 'DONE', ...r };
}
