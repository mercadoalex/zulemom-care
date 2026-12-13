import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, isCaller } from '../shared/auth';
import { circleAdmin, ELDER_MODELS } from '../shared/membership';

export type RemoveElderArgs = { elderId: string };
export type RemoveElderDeps = { deleteObject: (key: string) => Promise<void> };
export type RemoveElderResult = { elderId: string; name: string; deletedRecords: number; deletedFiles: number; done: boolean };

/** Carpetas de S3 cuyos archivos se borran con la persona (fotos y voces). La Lambda solo puede borrar ahí. */
const FILE_PREFIXES = ['family-photos/', 'family-voices/', 'medication-photos/'];
const fileOf = (row: Record<string, unknown>) => {
  // s3Key: fotos y voces; photoKey: foto de una medicina.
  const key = typeof row.s3Key === 'string' ? row.s3Key : typeof row.photoKey === 'string' ? row.photoKey : '';
  return FILE_PREFIXES.some((p) => key.startsWith(p)) && !key.includes('..') ? key : null;
};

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

  const models = (client as unknown as { models: Models }).models;
  let deletedRecords = 0;
  let deletedFiles = 0;
  for (const m of ELDER_MODELS) {
    let nextToken: string | null | undefined;
    do {
      const res = await models[m.model][m.query]({ elderId: elder.id }, { limit: 200, ...(nextToken ? { nextToken } : {}) });
      if (res.errors?.length) throw new Error(`Data error (${m.model}): ${res.errors[0].message}`);
      const rows = res.data ?? [];
      for (let k = 0; k < rows.length; k += 10) {
        await Promise.all(
          rows.slice(k, k + 10).map(async (row) => {
            const key = fileOf(row);
            if (key) {
              await deps.deleteObject(key);
              deletedFiles++;
            }
            const del = await models[m.model].delete({ id: row.id });
            if (del.errors?.length) throw new Error(`Data error (${m.model}.delete): ${del.errors[0].message}`);
            deletedRecords++;
          }),
        );
      }
      nextToken = res.nextToken;
    } while (nextToken);
  }
  const res = await client.models.Elder.delete({ id: elder.id });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { elderId: elder.id, name: elder.displayName || elder.name, deletedRecords: deletedRecords + 1, deletedFiles, done: true };
}
