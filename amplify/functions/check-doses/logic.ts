import type { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../data/resource';
import { must } from '../shared/data';
import { elderDisplayName } from '../shared/elder';
import { hhmmMx, minutesOf, mxDayBounds, mxLocalToUtc, mxNow } from '../shared/time';
import { spokenTime } from '../shared/tv';

export type DataClient = ReturnType<typeof generateClient<Schema>>;

const GRACE_MINUTES = 30; // una dosis PENDING pasa a MISSED a los 30 minutos de su hora

/**
 * Cada 15 minutos.
 * 1. Genera los DoseEvent PENDING de hoy a partir de Medication.schedule ("HH:mm" en America/Mexico_City),
 *    guardados en UTC.
 * 2. Marca MISSED las dosis PENDING vencidas y crea una Alert DECISION para la familia.
 * Las horas se interpretan SIEMPRE en America/Mexico_City (shared/time.ts); la comparación de instantes es en UTC.
 */
export async function runCheckDoses(client: DataClient, now: Date = new Date()): Promise<{ created: number; missed: number }> {
  const { ymd } = mxNow(now);
  console.log(`check-doses: ${now.toISOString()} (día local ${ymd})`);
  const created = await generateTodaysDoses(client, ymd);
  const missed = await markMissed(client, now);
  console.log(`check-doses: ${created} dosis creadas, ${missed} marcadas MISSED`);
  return { created, missed };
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

async function markMissed(client: DataClient, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - GRACE_MINUTES * 60_000).toISOString();
  let missed = 0;
  let nextToken: string | null | undefined;
  do {
    const page = must(
      await client.models.DoseEvent.doseEventsByStatus({ status: 'PENDING', scheduledAt: { lt: cutoff } }, { nextToken }),
      'DoseEvent by status',
    );
    nextToken = page.nextToken;
    for (const dose of page.data) {
      // Primero el cambio de estado: así una segunda ejecución no repite la alerta.
      const { errors } = await client.models.DoseEvent.update({ id: dose.id, status: 'MISSED' });
      if (errors?.length) continue;
      const [{ data: med }, { data: elder }] = await Promise.all([
        client.models.Medication.get({ id: dose.medicationId }),
        client.models.Elder.get({ id: dose.elderId }),
      ]);
      const hora = spokenTime(hhmmMx(new Date(dose.scheduledAt)));
      const shown = elderDisplayName(elder);
      await client.models.Alert.create({
        careCircleId: dose.careCircleId,
        elderId: dose.elderId,
        severity: 'DECISION',
        reason: `No se registró la toma de ${med?.name ?? 'una medicina'} de ${hora}${elder ? ` de ${shown}` : ''}.`,
        resolved: false,
        familyMembers: dose.familyMembers,
        caregiverMembers: dose.caregiverMembers,
      });
      missed++;
    }
  } while (nextToken);
  return missed;
}
