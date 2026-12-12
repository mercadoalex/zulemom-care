import type { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';
import { must } from '../shared/data';
import { elderDisplayName } from '../shared/elder';
import { ESCALATE_MIN, escalationAction, escalationReason, joinNames } from '../shared/dose-confirm';
import { hhmmMx, minutesOf, mxDayBounds, mxLocalToUtc, mxNow } from '../shared/time';
import { spokenTime } from '../shared/tv';
import { postureAlert, repositionHours, type BedCareIn } from '../shared/bedcare';
import { diaperAlert, diaperHours } from '../shared/hygiene';
import { coverageAlerts, nextDays } from '../shared/coverage';

export type DataClient = ReturnType<typeof generateClient<Schema>>;

type Dose = {
  id: string;
  elderId: string;
  medicationId: string;
  careCircleId: string;
  scheduledAt: string;
  status?: string | null;
  escalatedAt?: string | null;
  familyMembers?: string[] | null;
  caregiverMembers?: string[] | null;
};

/**
 * Cada 15 minutos.
 * 1. Genera los DoseEvent PENDING de hoy a partir de Medication.schedule ("HH:mm" en America/Mexico_City),
 *    guardados en UTC.
 * 2. A los 30 min sin confirmar avisa a la familia (una alerta); a los 60 min marca MISSED (sin repetir la alerta).
 * Las horas se interpretan SIEMPRE en America/Mexico_City (shared/time.ts); la comparación de instantes es en UTC.
 */
export async function runCheckDoses(client: DataClient, now: Date = new Date()): Promise<{ created: number; missed: number; escalated: number; posture: number; diaper: number; coverage: number }> {
  const { ymd } = mxNow(now);
  console.log(`check-doses: ${now.toISOString()} (día local ${ymd})`);
  const created = await generateTodaysDoses(client, ymd);
  const { missed, escalated } = await markMissed(client, now);
  const posture = await checkPosture(client, now);
  const diaper = await checkDiaper(client, now);
  const coverage = await checkCoverage(client, now);
  console.log(`check-doses: ${created} dosis creadas, ${escalated} alertas, ${missed} marcadas MISSED, ${posture} avisos de postura, ${diaper} de pañal, ${coverage} de cuidadora`);
  return { created, missed, escalated, posture, diaper, coverage };
}

/**
 * 5. Día sin cuidadora (shared/coverage.ts): hoy o mañana alguien descansa y nadie lo cubre. Un aviso por fecha.
 */
async function checkCoverage(client: DataClient, now: Date): Promise<number> {
  let alerts = 0;
  let nextToken: string | null | undefined;
  const [today, tomorrow] = nextDays(now, 2);
  do {
    const page = must(await client.models.Elder.list({ nextToken }), 'Elder.list');
    nextToken = page.nextToken;
    for (const elder of page.data) {
      const { data: entries } = must(await client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId: elder.id, date: { between: [today, tomorrow] } }), 'CareCoverage by elder');
      for (const alert of coverageAlerts(elderDisplayName(elder), entries, now)) {
        const { data: already } = must(await client.models.Alert.listAlertByElderId({ elderId: elder.id }, { filter: { reason: { contains: alert.key } } }), 'Alert by elder');
        if (already.length) continue;
        const { errors } = await client.models.Alert.create({
          careCircleId: elder.careCircleId,
          elderId: elder.id,
          severity: alert.severity,
          reason: alert.reason,
          resolved: false,
          familyMembers: elder.familyMembers,
          caregiverMembers: elder.caregiverMembers,
        });
        if (errors?.length) console.error('No se pudo crear la alerta de cuidadora', errors[0].message);
        else alerts++;
      }
    }
  } while (nextToken);
  return alerts;
}

/**
 * 4. Pañal sin cambiar (shared/hygiene.ts diaperAlert): igual que la postura, una alerta DECISION por atraso, de día y
 * solo si en las últimas 24 h se anotó algún cambio.
 */
async function checkDiaper(client: DataClient, now: Date): Promise<number> {
  let alerts = 0;
  let nextToken: string | null | undefined;
  do {
    const page = must(await client.models.Elder.list({ nextToken }), 'Elder.list');
    nextToken = page.nextToken;
    for (const elder of page.data) {
      const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
      const { data: events } = must(
        await client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since } }, { filter: { kind: { eq: 'ASEO' } } }),
        'BedCareEvent by elder',
      );
      const alert = diaperAlert(elderDisplayName(elder), events as BedCareIn[], now, diaperHours(elder));
      if (!alert) continue;
      const { data: already } = must(
        await client.models.Alert.listAlertByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: alert.since }, reason: { contains: 'sin cambio de pañal' } } }),
        'Alert by elder',
      );
      if (already.length) continue;
      const { errors } = await client.models.Alert.create({
        careCircleId: elder.careCircleId,
        elderId: elder.id,
        severity: alert.severity,
        reason: alert.reason,
        resolved: false,
        familyMembers: elder.familyMembers,
        caregiverMembers: elder.caregiverMembers,
      });
      if (errors?.length) console.error('No se pudo crear la alerta de pañal', errors[0].message);
      else alerts++;
    }
  } while (nextToken);
  return alerts;
}

/**
 * 3. Cambio de postura atrasado (shared/bedcare.ts postureAlert): una alerta DECISION por atraso. Si ya hay una
 * alerta de postura creada después del último cambio, no se repite. Va en esta Lambda (cada 15 min) para no
 * agregar otra programación.
 */
async function checkPosture(client: DataClient, now: Date): Promise<number> {
  let alerts = 0;
  let nextToken: string | null | undefined;
  do {
    const page = must(await client.models.Elder.list({ nextToken }), 'Elder.list');
    nextToken = page.nextToken;
    for (const elder of page.data) {
      const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
      const { data: events } = must(
        await client.models.BedCareEvent.listBedCareEventByElderIdAndDoneAt({ elderId: elder.id, doneAt: { ge: since } }, { filter: { kind: { eq: 'POSTURA' } } }),
        'BedCareEvent by elder',
      );
      const alert = postureAlert(elderDisplayName(elder), events as BedCareIn[], now, repositionHours(elder));
      if (!alert) continue;
      const { data: already } = must(
        await client.models.Alert.listAlertByElderId({ elderId: elder.id }, { filter: { createdAt: { ge: alert.since }, reason: { contains: 'sin cambio de postura' } } }),
        'Alert by elder',
      );
      if (already.length) continue;
      const { errors } = await client.models.Alert.create({
        careCircleId: elder.careCircleId,
        elderId: elder.id,
        severity: alert.severity,
        reason: alert.reason,
        resolved: false,
        familyMembers: elder.familyMembers,
        caregiverMembers: elder.caregiverMembers,
      });
      if (errors?.length) console.error('No se pudo crear la alerta de postura', errors[0].message);
      else alerts++;
    }
  } while (nextToken);
  return alerts;
}

async function generateTodaysDoses(client: DataClient, ymd: string): Promise<number> {
  const { start, end } = mxDayBounds(ymd);
  let created = 0;
  let nextToken: string | null | undefined;
  do {
    // TODO(escala): un índice por `active`; hoy se pagina toda la tabla filtrando.
    const page = must(await client.models.Medication.list({ filter: { active: { eq: true } }, nextToken }), 'Medication.list');
    nextToken = page.nextToken;
    for (const med of page.data) {
      const hours = (med.schedule ?? []).filter((h): h is string => !!h && !Number.isNaN(minutesOf(h)));
      if (hours.length === 0) continue;

      const { data: existing } = must(
        await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({
          elderId: med.elderId,
          scheduledAt: { between: [start.toISOString(), end.toISOString()] },
        }),
        'DoseEvent by elder',
      );
      const have = new Set(existing.filter((d) => d.medicationId === med.id).map((d) => new Date(d.scheduledAt).getTime()));

      for (const h of hours) {
        const at = mxLocalToUtc(ymd, h);
        // No inventar dosis anteriores a la creación de la medicina (evita alertas por horas pasadas).
        if (have.has(at.getTime()) || at.getTime() < new Date(med.createdAt).getTime()) continue;
        const { errors } = await client.models.DoseEvent.create({
          careCircleId: med.careCircleId,
          medicationId: med.id,
          elderId: med.elderId,
          scheduledAt: at.toISOString(),
          status: 'PENDING',
          familyMembers: med.familyMembers,
          caregiverMembers: med.caregiverMembers,
        });
        if (errors?.length) console.error('No se pudo crear la dosis', errors[0].message);
        else created++;
      }
    }
  } while (nextToken);
  return created;
}

/**
 * Escalamiento (reglas en shared/dose-confirm.ts):
 *  - 30 min sin confirmar: UNA alerta DECISION por elder y hora ("{name} no ha confirmado su pastilla de las 9"),
 *    y se marca escalatedAt en las dosis.
 *  - 60 min: MISSED. Si ya se avisó a los 30 min no se crea otra alerta; solo si no hubo aviso previo
 *    (p. ej. la función no corrió en esa ventana) se avisa en ese momento.
 * El estado cambia ANTES de crear la alerta: una segunda ejecución no la repite.
 */
async function markMissed(client: DataClient, now: Date): Promise<{ missed: number; escalated: number }> {
  const cutoff = new Date(now.getTime() - ESCALATE_MIN * 60_000).toISOString();
  const due: Dose[] = [];
  let nextToken: string | null | undefined;
  do {
    const page = must(
      await client.models.DoseEvent.doseEventsByStatus({ status: 'PENDING', scheduledAt: { lt: cutoff } }, { nextToken }),
      'DoseEvent by status',
    );
    nextToken = page.nextToken;
    due.push(...(page.data as Dose[]));
  } while (nextToken);

  let missed = 0;
  let escalated = 0;
  const groups = new Map<string, Dose[]>();
  for (const d of due) groups.set(`${d.elderId}|${d.scheduledAt}`, [...(groups.get(`${d.elderId}|${d.scheduledAt}`) ?? []), d]);

  for (const doses of groups.values()) {
    const toAlert: Dose[] = []; // dosis de este grupo que la familia aún no conoce
    let isMissed = false;
    for (const dose of doses) {
      const action = escalationAction(dose, now);
      if (action === 'NONE') continue;
      const patch = action === 'MISSED' ? { status: 'MISSED' as const } : {};
      const { errors } = await client.models.DoseEvent.update({ id: dose.id, ...patch, ...(dose.escalatedAt ? {} : { escalatedAt: now.toISOString() }) });
      if (errors?.length) continue;
      if (action === 'MISSED') {
        missed++;
        isMissed = true;
      }
      if (!dose.escalatedAt) toAlert.push(dose);
    }
    if (toAlert.length === 0) continue;

    const first = toAlert[0];
    const [{ data: elder }, ...meds] = await Promise.all([
      client.models.Elder.get({ id: first.elderId }),
      ...toAlert.map((d) => client.models.Medication.get({ id: d.medicationId })),
    ]);
    const names = [...new Set(meds.map((m) => m.data?.name ?? 'una medicina'))];
    const hhmm = hhmmMx(new Date(first.scheduledAt));
    const shown = elderDisplayName(elder);
    const reason = isMissed
      ? `No se registró la toma de ${joinNames(names)} de ${spokenTime(hhmm)}${elder ? ` de ${shown}` : ''}.`
      : escalationReason(shown, hhmm, names);
    await client.models.Alert.create({
      careCircleId: first.careCircleId,
      elderId: first.elderId,
      severity: 'DECISION',
      reason,
      resolved: false,
      familyMembers: first.familyMembers,
      caregiverMembers: first.caregiverMembers,
    });
    escalated++;
  }
  return { missed, escalated };
}
