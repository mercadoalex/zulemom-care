import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, isCaller } from '../shared/auth';
import { circleAdmin, ELDER_MODELS } from '../shared/membership';
import { CONFIRM_PHRASE, isConfirmed } from '../shared/confirm';
import { recordChange } from '../shared/change-log';
import { bajaNoteError } from '../shared/baja-validation';

/** Por qué se da de baja a una persona. Queda anotado en el historial (sin más detalle). */
export const BAJA_REASONS = {
  DECEASED: { es: 'falleció', en: 'passed away' },
  RECOVERED: { es: 'se recuperó o ya no necesita ayuda', en: 'recovered or no longer needs help' },
  MOVED_TO_RESIDENCE: { es: 'se mudó a una residencia o casa hogar', en: 'moved to a residence or nursing home' },
  ANOTHER_CAREGIVER: { es: 'ahora la cuida otra persona o familia', en: 'is now cared for by another person or family' },
  // Motivo anterior; ya no se ofrece en la pantalla pero se sigue aceptando (una pestaña abierta con la versión vieja).
  NO_LONGER_NEEDS_CARE: { es: 'ya no necesita cuidado en casa', en: 'no longer needs care at home' },
  OTHER: { es: 'otro motivo', en: 'another reason' },
} as const;
/** Los motivos que ofrece la pantalla, en orden. */
export const BAJA_REASON_CHOICES = ['DECEASED', 'RECOVERED', 'MOVED_TO_RESIDENCE', 'ANOTHER_CAREGIVER', 'OTHER'] as const satisfies readonly (keyof typeof BAJA_REASONS)[];
export type BajaReason = keyof typeof BAJA_REASONS;
export const isBajaReason = (v: unknown): v is BajaReason => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BAJA_REASONS, v);

export type RemoveElderArgs = { elderId: string; reason?: string; note?: string | null; confirm?: string };
export type RemoveElderDeps = { deleteObject: (key: string) => Promise<void> };
export type RemoveElderResult = { elderId: string; name: string; deletedRecords: number; deletedFiles: number; done: boolean };

/** Carpetas de S3 cuyos archivos se borran con la persona (fotos, voces y recetas). La Lambda solo puede borrar ahí. */
export const FILE_PREFIXES = ['family-photos/', 'family-voices/', 'medication-photos/', 'elder-photos/', 'prescriptions/'];
/** Los archivos de S3 de un registro: s3Key (fotos y voces), photoKey (foto de una medicina o de la persona) y sourcePrescriptionKey (la receta). */
export const filesOf = (row: Record<string, unknown>): string[] =>
  ['s3Key', 'photoKey', 'sourcePrescriptionKey']
    .map((k) => row[k])
    .filter((key): key is string => typeof key === 'string' && FILE_PREFIXES.some((p) => key.startsWith(p)) && !key.includes('..'));

type Row = { id: string } & Record<string, unknown>;
type Page = { data: Row[] | null; errors?: readonly { message: string }[] | null; nextToken?: string | null };
type Models = Record<string, Record<string, (arg: Record<string, unknown>, opts?: Record<string, unknown>) => Promise<Page>>>;

/**
 * removeElder: borra a una persona y TODO lo suyo (medicinas, tomas, bitácora, signos, cuidados, alertas, resúmenes,
 * voces, fotos, libros, tele, teléfono, llamadas, avisos enviados, vinculación de Alexa) y los archivos de fotos y voces.
 * El registro de la persona va al final: si se corta (tiempo límite de AppSync), repetir termina el trabajo.
 *
 * Quién puede: solo el administrador del círculo (la Lambda entra por IAM; esta comprobación es la barrera).
 * No se puede quitar a la única persona del círculo. No se puede deshacer: hay que decir el motivo y escribir la frase
 * "Si entiendo" (el servidor la vuelve a comprobar). Queda anotado en el historial: quién, a quién y por qué motivo.
 */
export async function removeElderFromCircle(client: DataClient, deps: RemoveElderDeps, event: AppSyncResolverEvent<RemoveElderArgs>): Promise<RemoveElderResult> {
  const { reason, confirm } = event.arguments;
  if (!isBajaReason(reason)) throw new Error('Diga el motivo de la baja.');
  // El texto opcional solo cuenta con "Otro motivo"; con los demás se ignora.
  const noteBad = reason === 'OTHER' ? bajaNoteError(event.arguments.note) : null;
  if (noteBad) throw new Error(noteBad.es);
  const note = reason === 'OTHER' && typeof event.arguments.note === 'string' ? event.arguments.note.trim() : '';
  if (!isConfirmed(confirm)) throw new Error(`Para dar de baja hay que escribir "${CONFIRM_PHRASE}".`);
  const { data: elder } = must(await client.models.Elder.get({ id: event.arguments.elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  assertMember(elder, event.identity, true);
  const { data: circle } = must(await client.models.CareCircle.get({ id: elder.careCircleId }), 'CareCircle.get');
  if (!circle || !isCaller(circleAdmin(circle), event.identity)) throw new Error('Solo el administrador del círculo puede quitar a una persona.');
  // También se puede dar de baja a la ÚLTIMA persona: el círculo conserva el equipo, el historial y los memoriales, y se puede
  // registrar a otra persona en el mismo círculo. Para cerrarlo todo está "Eliminar la cuenta".

  const purged = await purgeElderData(client, deps, elder.id);
  const deletedRecords = purged.deletedRecords;
  let deletedFiles = purged.deletedFiles;
  // La foto de la persona vive en su propio registro: se borra el archivo antes que el registro.
  for (const key of filesOf(elder as Record<string, unknown>)) {
    await deps.deleteObject(key);
    deletedFiles++;
  }
  const res = await client.models.Elder.delete({ id: elder.id });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  const shown = elder.displayName || elder.name;
  await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: shown, text: `dio de baja a ${shown} (${BAJA_REASONS[reason].es}${note ? `: «${note}»` : ''})`, textEn: `removed ${shown} from the circle (${BAJA_REASONS[reason].en}${note ? `: “${note}”` : ''})` });
  return { elderId: elder.id, name: elder.displayName || elder.name, deletedRecords: deletedRecords + 1, deletedFiles, done: true };
}

/**
 * Borra TODO lo ligado a una persona (cada modelo de ELDER_MODELS) y sus archivos, sin borrar a la persona misma (eso lo
 * hace quien llama, al final). `stop`: si devuelve true se corta entre lotes y `finished` es false; repetir termina el
 * trabajo (borrar es idempotente). Lo usan removeElder y deleteCircle.
 */
export async function purgeElderData(
  client: DataClient,
  deps: RemoveElderDeps,
  elderId: string,
  stop: () => boolean = () => false,
): Promise<{ deletedRecords: number; deletedFiles: number; finished: boolean }> {
  const models = (client as unknown as { models: Models }).models;
  let deletedRecords = 0;
  let deletedFiles = 0;
  for (const m of ELDER_MODELS) {
    let nextToken: string | null | undefined;
    do {
      const res = await models[m.model][m.query]({ elderId }, { limit: 200, ...(nextToken ? { nextToken } : {}) });
      if (res.errors?.length) throw new Error(`Data error (${m.model}): ${res.errors[0].message}`);
      const rows = res.data ?? [];
      for (let k = 0; k < rows.length; k += 10) {
        if (stop()) return { deletedRecords, deletedFiles, finished: false };
        await Promise.all(
          rows.slice(k, k + 10).map(async (row) => {
            for (const key of filesOf(row)) {
              await deps.deleteObject(key);
              deletedFiles++;
            }
            const del = await models[m.model].delete({ id: row.id });
            if (del.errors?.length) throw new Error(`Data error (${m.model}.delete): ${del.errors[0].message}`);
            deletedRecords++;
          }),
        );
      }
      // Se borró esta página: la siguiente consulta (sin token) trae lo que falta.
      nextToken = res.nextToken;
    } while (nextToken);
  }
  return { deletedRecords, deletedFiles, finished: true };
}
