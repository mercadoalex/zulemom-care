import type { EventBridgeHandler } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/check-doses';
import type { Schema } from '../../data/resource';
import { hhmmMx, minutesOf, mxDayBounds, mxLocalToUtc, mxNow } from '../shared/time';
import { spokenTime } from '../shared/tv';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
// Autorización por IAM (vía getAmplifyDataClientConfig): la función está declarada con allow.resource(checkDoses).
const client = generateClient<Schema>();

const GRACE_MINUTES = 30; // una dosis PENDING pasa a MISSED a los 30 minutos de su hora

/**
 * Cada 15 minutos.
 * 1. Genera los DoseEvent PENDING de hoy a partir de Medication.schedule ("HH:mm" en America/Mexico_City),
 *    guardados en UTC.
 * 2. Marca MISSED las dosis PENDING vencidas y crea una Alert DECISION para la familia.
 * Las horas se interpretan SIEMPRE en America/Mexico_City (shared/time.ts); la comparación de instantes es en UTC.
 */
export const handler: EventBridgeHandler<'Scheduled Event', null, void> = async () => {
  const now = new Date();
  const { ymd } = mxNow(now);
  console.log(`check-doses: ${now.toISOString()} (día local ${ymd})`);
  const created = await generateTodaysDoses(ymd);
  const missed = await markMissed(now);
  console.log(`check-doses: ${created} dosis creadas, ${missed} marcadas MISSED`);
};

async function generateTodaysDoses(ymd: string): Promise<number> {
  const { start, end } = mxDayBounds(ymd);
  let created = 0;
  let nextToken: string | null | undefined;
  do {
    // TODO(escala): un índice por `active`; hoy se pagina toda la tabla filtrando.
    const page = await client.models.Medication.list({ filter: { active: { eq: true } }, nextToken });
    nextToken = page.nextToken;
    for (const med of page.data) {
      const hours = (med.schedule ?? []).filter((h): h is string => !!h && !Number.isNaN(minutesOf(h)));
      if (hours.length === 0) continue;

      const { data: existing } = await client.models.DoseEvent.listDoseEventByElderIdAndScheduledAt({
        elderId: med.elderId,
        scheduledAt: { between: [start.toISOString(), end.toISOString()] },
      });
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

async function markMissed(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - GRACE_MINUTES * 60_000).toISOString();
  let missed = 0;
  let nextToken: string | null | undefined;
  do {
    const page = await client.models.DoseEvent.doseEventsByStatus(
      { status: 'PENDING', scheduledAt: { lt: cutoff } },
      { nextToken },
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
      await client.models.Alert.create({
        careCircleId: dose.careCircleId,
        elderId: dose.elderId,
        severity: 'DECISION',
        reason: `No se registró la toma de ${med?.name ?? 'una medicina'} de ${hora}${elder ? ` de ${elder.name}` : ''}.`,
        resolved: false,
        familyMembers: dose.familyMembers,
        caregiverMembers: dose.caregiverMembers,
      });
      missed++;
    }
  } while (nextToken);
  return missed;
}
