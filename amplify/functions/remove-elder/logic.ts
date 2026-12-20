import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, isCaller } from '../shared/auth';
import { circleAdmin, ELDER_MODELS } from '../shared/membership';

export type RemoveElderArgs = { elderId: string };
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
 * No se puede quitar a la única persona del círculo. No se puede deshacer: la interfaz pide confirmarlo escribiendo el nombre.
 */
export async function removeElderFromCircle(client: DataClient, deps: RemoveElderDeps, event: AppSyncResolverEvent<RemoveElderArgs>): Promise<RemoveElderResult> {
  const { data: elder } = must(await client.models.Elder.get({ id: event.arguments.elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  assertMember(elder, event.identity, true);
  const { data: circle } = must(await client.models.CareCircle.get({ id: elder.careCircleId }), 'CareCircle.get');
  if (!circle || !isCaller(circleAdmin(circle), event.identity)) throw new Error('Solo el administrador del círculo puede quitar a una persona.');
  const { data: siblings } = must(await client.models.Elder.listElderByCareCircleId({ careCircleId: elder.careCircleId }), 'Elder');
  if (siblings.filter((e) => e.id !== elder.id).length === 0) throw new Error('Es la única persona del círculo: no se puede quitar.');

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
