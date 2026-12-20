import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { isCaller, logDenied } from '../shared/auth';
import { CONFIRM_PHRASE, isConfirmed } from '../shared/confirm';
import { circleAdmin } from '../shared/membership';
import { filesOf, purgeElderData, type RemoveElderDeps } from '../remove-elder/logic';

export type DeleteCircleArgs = { careCircleId: string; confirm: string };
export type DeleteCircleDeps = RemoveElderDeps & {
  /** Usuario de Cognito de un sub (o null si ya no existe). */
  usernameBySub: (sub: string) => Promise<string | null>;
  /** Borra un usuario de Cognito; si ya no existe no es error. */
  deleteUser: (username: string) => Promise<void>;
  now: () => number;
  /** Cuánto tiempo trabajar antes de devolver `done: false` (AppSync corta a los 30 s). Por defecto 20 s. */
  budgetMs?: number;
};
export type DeleteCircleResult = {
  done: boolean;
  deletedRecords: number;
  deletedFiles: number;
  deletedAccounts: number;
  /** Cuentas que se conservaron porque su dueño también está en otro círculo. */
  keptAccounts: number;
};

type Row = { id: string } & Record<string, unknown>;
type Page = { data: Row[] | null; errors?: readonly { message: string }[] | null; nextToken?: string | null };
type Model = Record<string, (arg: Record<string, unknown>, opts?: Record<string, unknown>) => Promise<Page>>;
type Models = Record<string, Model>;

/**
 * deleteCircle: elimina el círculo completo: cada persona con todo su historial, el equipo, los avisos, los contactos
 * de respaldo, el historial de cambios, los archivos de S3 (fotos, voces, fotos de medicinas y recetas), las cuentas de
 * las tabletas y las cuentas de acceso de quienes no están en otro círculo. El círculo va al final.
 *
 * Quién: solo el administrador, y solo con la frase "Si entiendo" (se comprueba aquí, no solo en la pantalla).
 * No se puede deshacer. Es idempotente y se corta a los ~20 s (AppSync corta a los 30): devuelve `done: false` y la
 * pantalla vuelve a llamar hasta `done: true`. Si el círculo ya no existe, también devuelve `done: true`.
 *
 * Orden pensado para poder repetir: las cuentas de las tabletas se borran antes que sus registros; las cuentas de las
 * personas, cuando ya no queda nada más que borrar de sus datos pero antes de borrar a los miembros (de ahí salen sus subs).
 */
export async function deleteCircleAndData(client: DataClient, deps: DeleteCircleDeps, event: AppSyncResolverEvent<DeleteCircleArgs>): Promise<DeleteCircleResult> {
  const { careCircleId, confirm } = event.arguments;
  const out: DeleteCircleResult = { done: false, deletedRecords: 0, deletedFiles: 0, deletedAccounts: 0, keptAccounts: 0 };
  if (!isConfirmed(confirm)) throw new Error(`Para eliminar hay que escribir "${CONFIRM_PHRASE}".`);
  if (!careCircleId) throw new Error('Falta el círculo.');

  const { data: circle } = must(await client.models.CareCircle.get({ id: careCircleId }), 'CareCircle.get');
  if (!circle) return { ...out, done: true };
  if (!isCaller(circleAdmin(circle), event.identity)) {
    logDenied('deleteCircle', event.identity, [circle.familyMembers?.length ?? 0, circle.caregiverMembers?.length ?? 0]);
    throw new Error('Solo el administrador del círculo puede eliminar la cuenta.');
  }

  const models = (client as unknown as { models: Models }).models;
  const deadline = deps.now() + (deps.budgetMs ?? 20_000);
  const stop = () => deps.now() > deadline;

  const listPages = async (model: string, query: string, key: Record<string, unknown>, each: (rows: Row[]) => Promise<void>) => {
    let nextToken: string | null | undefined;
    do {
      const res = await models[model][query](key, { limit: 200, ...(nextToken ? { nextToken } : {}) });
      if (res.errors?.length) throw new Error(`Data error (${model}): ${res.errors[0].message}`);
      await each(res.data ?? []);
      nextToken = res.nextToken;
    } while (nextToken);
  };
  const remove = async (model: string, rows: Row[]) => {
    for (let k = 0; k < rows.length; k += 10) {
      await Promise.all(
        rows.slice(k, k + 10).map(async (row) => {
          const del = await models[model].delete({ id: row.id });
          if (del.errors?.length) throw new Error(`Data error (${model}.delete): ${del.errors[0].message}`);
          out.deletedRecords++;
        }),
      );
    }
  };

  // 1. Cada persona: primero las cuentas de sus tabletas, luego todo su historial y archivos, y al final ella.
  const elders: Row[] = [];
  await listPages('Elder', 'listElderByCareCircleId', { careCircleId }, async (rows) => void elders.push(...rows));
  for (const elder of elders) {
    const tablets: Row[] = [];
    await listPages('TabletLink', 'listTabletLinkByElderId', { elderId: elder.id }, async (rows) => void tablets.push(...rows));
    for (const t of tablets) {
      if (typeof t.cognitoUsername === 'string' && t.cognitoUsername) {
        await deps.deleteUser(t.cognitoUsername);
        // Se anota para no contarla ni borrarla otra vez si hay que repetir.
        const upd = await models.TabletLink.update({ id: t.id, cognitoUsername: null, status: 'REVOKED' });
        if (upd.errors?.length) throw new Error(`Data error (TabletLink.update): ${upd.errors[0].message}`);
        out.deletedAccounts++;
      }
    }
    const purged = await purgeElderData(client, deps, elder.id, stop);
    out.deletedRecords += purged.deletedRecords;
    out.deletedFiles += purged.deletedFiles;
    if (!purged.finished) return out;
    for (const key of filesOf(elder)) {
      await deps.deleteObject(key);
      out.deletedFiles++;
    }
    await remove('Elder', [elder]);
  }

  // 1b. Los memoriales viven con el círculo: sus fotos (copias en memorials/) y sus registros se borran con la cuenta.
  await listPages('Memorial', 'listMemorialByCareCircleId', { careCircleId }, async (rows) => {
    for (const m of rows) {
      const keys = [...(Array.isArray(m.photoKeys) ? (m.photoKeys as unknown[]) : []), m.profilePhotoKey].filter((k): k is string => typeof k === 'string' && k.startsWith('memorials/') && !k.includes('..'));
      for (const key of keys) {
        await deps.deleteObject(key);
        out.deletedFiles++;
      }
    }
    await remove('Memorial', rows);
  });
  if (stop()) return out;

  // 2. Lo que cuelga del círculo, menos el equipo (de ahí salen las cuentas, que van después).
  for (const [model, query] of [['NotificationPreference', 'listNotificationPreferenceByCareCircleId'], ['BackupContact', 'listBackupContactByCareCircleId'], ['ChangeLog', 'listChangeLogByCareCircleIdAndAt']] as const) {
    await listPages(model, query, { careCircleId }, (rows) => remove(model, rows));
    if (stop()) return out;
  }

  // 3. Las cuentas de acceso del equipo. Si su dueño también está en otro círculo, la cuenta se conserva.
  const members: Row[] = [];
  await listPages('CareMember', 'listCareMemberByCareCircleId', { careCircleId }, async (rows) => void members.push(...rows));
  const subs = [...new Set(members.map((m) => m.cognitoSub).filter((s): s is string => typeof s === 'string' && !!s))];
  for (const sub of subs) {
    if (stop()) return out;
    const others = await models.CareMember.list({ filter: { cognitoSub: { eq: sub } }, limit: 1000 });
    if (others.errors?.length) throw new Error(`Data error (CareMember): ${others.errors[0].message}`);
    if ((others.data ?? []).some((m) => m.careCircleId !== careCircleId && m.active !== false)) {
      out.keptAccounts++;
      continue;
    }
    const username = await deps.usernameBySub(sub);
    if (username) {
      await deps.deleteUser(username);
      out.deletedAccounts++;
    }
  }

  // 4. El equipo y, al final, el círculo.
  await remove('CareMember', members);
  await remove('CareCircle', [{ id: careCircleId }]);
  return { ...out, done: true };
}
