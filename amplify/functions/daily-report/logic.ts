import { elderDisplayName } from '../shared/elder';
import { prefsFor, type PrefRow } from '../shared/notify';
import { listAll, writeLog, type DataClient } from '../shared/notify-log';
import { aiEvents, buildReport, fallbackSummary, type DayReport, type ReportInput } from '../shared/report';
import { renderEmail, type EmailContent } from '../shared/report-email';
import { mxDayBounds, mxNow } from '../shared/time';
import type { BpConfig } from '../shared/vitals';

type ElderRow = { id: string; name: string; displayName?: string | null; careCircleId: string; familyMembers?: (string | null)[] | null } & BpConfig;

export type EmailMessage = EmailContent & { to: string };
export type DailyReportDeps = {
  /** Envía un correo. Lanza si el proveedor falla. */
  sendEmail: (msg: EmailMessage) => Promise<void>;
  /** Texto con IA (dailySummary). Devuelve null/lanza si no está disponible: entonces se usa la plantilla. */
  summarize?: (args: { elderName: string; date: string; events: string; lang: 'es' | 'en' }) => Promise<string | null>;
  /** 'SIMULATED' en modo demo: el registro dice que fue una simulación. */
  mode?: 'SENT' | 'SIMULATED';
  appUrl?: string;
  now?: Date;
  /** Día a reportar (YYYY-MM-DD, CDMX). Por defecto, hoy en CDMX. */
  ymd?: string;
};
export type DailyReportResult = { elders: number; emailsSent: number; emailsFailed: number; aiUsed: number; templateUsed: number };

/** Lee del día todo lo que el reporte necesita. Se usa en la Lambda y en la vista previa de /familia. */
export async function gatherReportInput(client: DataClient, elder: ElderRow, ymd: string): Promise<ReportInput> {
  const { start, end } = mxDayBounds(ymd);
  const between = { between: [start.toISOString(), end.toISOString()] as [string, string] };
  // Peso: ~45 días hacia atrás para la tendencia de un mes (shared/vitals.ts weightTrend).
  const vitalsSince = new Date(start.getTime() - 45 * 86_400_000).toISOString();
  const [members, meds, contacts, doses, logs, alerts, listening, calls, tv, vitals, bedcare] = await Promise.all([
    listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }, { nextToken }), 'CareMember'),
    listAll((nextToken) => client.models.Medication.listMedicationByElderId({ elderId: elder.id }, { nextToken }), 'Medication'),
    listAll((nextToken) => client.models.PhoneContact.listPhoneContactByElderId({ elderId: elder.id }, { nextToken }), 'PhoneContact'),
    listAll((nextToken) => client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({ elderId: elder.id, scheduledAt: between }, { nextToken }), 'DoseEvent'),
    listAll((nextToken) => client.models.CareLog.listCareLogByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: new Date(start.getTime() - 86_400_000).toISOString() } }, nextToken }), 'CareLog'),
    listAll((nextToken) => client.models.Alert.listAlertByElderId({ elderId: elder.id }, { filter: { or: [{ createdAt: between }, { resolved: { ne: true } }] }, nextToken }), 'Alert'),
    listAll((nextToken) => client.models.ListeningSession.listListeningSessionByElderIdAndStartedAt({ elderId: elder.id, startedAt: between }, { nextToken }), 'ListeningSession'),
    listAll((nextToken) => client.models.CallLog.listCallLogByElderIdAndStartedAt({ elderId: elder.id, startedAt: between }, { nextToken }), 'CallLog'),
    listAll((nextToken) => client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }, { nextToken }), 'TvRoutine'),
    listAll((nextToken) => client.models.VitalReading.listVitalReadingByElderIdAndMeasuredAt({ elderId: elder.id, measuredAt: { between: [vitalsSince, end.toISOString()] } }, { nextToken }), 'VitalReading'),
    listAll((nextToken) => client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: between }, { nextToken }), 'BedCareEvent'),
  ]);
  return {
    elder,
    ymd,
    members: new Map(members.map((m) => [m.id, m.displayName])),
    medications: meds.map((m) => ({ id: m.id, name: m.name })),
    contacts: contacts.map((c) => ({ id: c.id, name: c.name })),
    doses: doses as ReportInput['doses'],
    logs: logs as ReportInput['logs'],
    alerts: alerts as ReportInput['alerts'],
    listening: listening as ReportInput['listening'],
    calls: calls as ReportInput['calls'],
    tvRoutines: tv as ReportInput['tvRoutines'],
    vitals: vitals as ReportInput['vitals'],
    bpConfig: elder,
    bedcare: bedcare as ReportInput['bedcare'],
    // Los huecos de postura se cuentan hasta ahora (el correo sale a las 20:00, antes del fin del día).
    now: new Date(),
  };
}

/** El reporte ya armado con los datos leídos + su resumen en un idioma (con IA si hay, plantilla si no). */
export async function composeFromInput(
  input: ReportInput,
  summarize: DailyReportDeps['summarize'],
  lang: 'es' | 'en' = 'es',
): Promise<{ report: DayReport; summary: string; source: 'ai' | 'template' }> {
  const report = buildReport({ ...input, lang });
  let ai: string | null = null;
  if (summarize) {
    try {
      ai = (await summarize({ elderName: report.name, date: input.ymd, events: aiEvents(report), lang }))?.trim() || null;
    } catch (e) {
      console.warn('daily-report: dailySummary no disponible, se usa la plantilla:', e instanceof Error ? e.message : e);
    }
  }
  return { report, summary: ai ?? fallbackSummary(report), source: ai ? 'ai' : 'template' };
}

/** Datos del día + resumen (con IA si hay, plantilla si no), en el idioma pedido (español por omisión). */
export async function composeReport(
  client: DataClient,
  elder: ElderRow,
  ymd: string,
  summarize?: DailyReportDeps['summarize'],
  lang: 'es' | 'en' = 'es',
): Promise<{ report: DayReport; summary: string; source: 'ai' | 'template' }> {
  return composeFromInput(await gatherReportInput(client, elder, ymd), summarize, lang);
}

/**
 * Para cada persona mayor: arma el reporte del día, lo guarda en DailySummary y lo envía por correo a los miembros
 * activos con correo y dailyEmail = true, cada quien en su idioma (NotificationPreference.language; español por omisión;
 * el reporte y el resumen en inglés se arman solo si alguien lo pidió). Un fallo con una persona o un destinatario no detiene a los demás y no
 * lanza (si lanzara, EventBridge Scheduler reintentaría y los demás recibirían el correo repetido).
 */
export async function runDailyReport(client: DataClient, deps: DailyReportDeps): Promise<DailyReportResult> {
  const now = deps.now ?? new Date();
  const ymd = deps.ymd ?? mxNow(now).ymd;
  const result: DailyReportResult = { elders: 0, emailsSent: 0, emailsFailed: 0, aiUsed: 0, templateUsed: 0 };
  const elders = await listAll((nextToken) => client.models.Elder.list({ nextToken }), 'Elder');
  console.log(`daily-report: ${ymd}, ${elders.length} persona(s)`);

  for (const elder of elders) {
    try {
      const input = await gatherReportInput(client, elder, ymd);
      const { report, summary, source } = await composeFromInput(input, deps.summarize, 'es');
      result.elders++;
      result[source === 'ai' ? 'aiUsed' : 'templateUsed']++;

      // Texto plano completo en DailySummary (una fila por persona y día; se actualiza si se vuelve a correr).
      const plain = renderEmail(report, { summary, recipientName: '', appUrl: deps.appUrl }).text;
      const existing = (await client.models.DailySummary.listDailySummaryByElderIdAndDate({ elderId: elder.id, date: { eq: ymd } })).data[0];
      const saved = existing
        ? await client.models.DailySummary.update({ id: existing.id, text: plain })
        : await client.models.DailySummary.create({ careCircleId: elder.careCircleId, elderId: elder.id, date: ymd, text: plain, familyMembers: elder.familyMembers as string[], caregiverMembers: [] });
      if (saved.errors?.length) console.error('DailySummary', saved.errors[0].message);

      const [members, prefRows] = await Promise.all([
        listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId }, { nextToken }), 'CareMember'),
        listAll((nextToken) => client.models.NotificationPreference.listNotificationPreferenceByCareCircleId({ careCircleId: elder.careCircleId }, { nextToken }), 'NotificationPreference'),
      ]);
      const name = elderDisplayName(elder);
      /** Reporte y resumen por idioma: el español ya está; el inglés se arma la primera vez que alguien lo necesita. */
      const composed = new Map<'es' | 'en', { report: DayReport; summary: string }>();
      for (const m of members) {
        if (m.active === false || !m.email) continue;
        if (!prefsFor(m, prefRows as PrefRow[]).dailyEmail) continue;
        const lang = prefsFor(m, prefRows as PrefRow[]).language;
        if (!composed.has(lang)) composed.set(lang, lang === 'es' ? { report, summary } : await composeFromInput(input, deps.summarize, lang));
        const mine = composed.get(lang)!;
        const email = renderEmail(mine.report, { summary: mine.summary, recipientName: m.displayName, appUrl: deps.appUrl });
        const entry = { careCircleId: elder.careCircleId, elderId: elder.id, familyMembers: elder.familyMembers, memberId: m.id, memberName: m.displayName, channel: 'EMAIL' as const, kind: 'DAILY_REPORT', text: `${email.subject}\n\n${mine.summary}`, to: m.email, sentAt: new Date() };
        try {
          await deps.sendEmail({ ...email, to: m.email });
          result.emailsSent++;
          await writeLog(client, { ...entry, status: deps.mode ?? 'SENT' });
        } catch (e) {
          result.emailsFailed++;
          console.error('daily-report: no se pudo enviar a %s (%s)', m.id, name, e instanceof Error ? e.message : e);
          await writeLog(client, { ...entry, status: 'FAILED', detail: e instanceof Error ? e.message : String(e) });
        }
      }
    } catch (e) {
      console.error('daily-report: falló %s', elder.id, e);
    }
  }
  console.log(`daily-report: ${JSON.stringify(result)}`);
  return result;
}
