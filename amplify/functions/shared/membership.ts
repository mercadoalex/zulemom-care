/**
 * Membresía de un círculo de cuidado: quién puede ver y editar los datos de la persona mayor.
 *
 * Cada registro lleva sus propias listas `familyMembers` y `caregiverMembers` (identidades "sub::username"; ver
 * amplify/data/resource.ts). Dar o quitar acceso a alguien es, por lo tanto, cambiar esas listas en TODOS los registros
 * del círculo. Este módulo lo hace por IAM (la Lambda se salta las reglas por registro), así que quien lo llame debe
 * comprobar antes que la persona que lo pide tenga derecho.
 *
 * Es idempotente: volver a correrlo con el mismo cambio no toca los registros que ya están bien. Si se corta a la mitad
 * (tiempo límite de AppSync), repetir la invitación termina el trabajo.
 */

export type Lists = { familyMembers?: (string | null)[] | null; caregiverMembers?: (string | null)[] | null };

/**
 * El cambio que se aplica: quitar de las dos listas toda identidad de los `subs` indicados y, si viene `add`, ponerla
 * en la lista de su rol. Quitar por sub (no por la identidad exacta) cubre el cambio de rol y el de cuenta.
 */
export type MembershipChange = { removeSubs: string[]; add?: { identity: string; role: 'FAMILY' | 'CAREGIVER' } };

const clean = (xs: Lists['familyMembers']) => (xs ?? []).filter((x): x is string => typeof x === 'string' && x.length > 0);

/** Las listas nuevas de un registro, o null si ya están bien (no hay que escribir nada). */
export function applyMembership(row: Lists, change: MembershipChange, familyOnly = false): { familyMembers: string[]; caregiverMembers?: string[] } | null {
  const add = change.add;
  const subs = new Set([...change.removeSubs, ...(add ? [add.identity.split('::')[0]] : [])]);
  // Se conserva el orden: la identidad que ya está en su lista se queda donde está; las demás de esos subs se van.
  const keep = (xs: string[], role: 'FAMILY' | 'CAREGIVER') => xs.filter((x) => !subs.has(x.split('::')[0]) || (add?.role === role && x === add.identity));
  const fam = clean(row.familyMembers);
  const care = clean(row.caregiverMembers);
  const nextFam = keep(fam, 'FAMILY');
  const nextCare = keep(care, 'CAREGIVER');
  if (add?.role === 'FAMILY' && !nextFam.includes(add.identity)) nextFam.push(add.identity);
  if (add?.role === 'CAREGIVER' && !familyOnly && !nextCare.includes(add.identity)) nextCare.push(add.identity);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (same(fam, nextFam) && (familyOnly || same(care, nextCare))) return null;
  return familyOnly ? { familyMembers: nextFam } : { familyMembers: nextFam, caregiverMembers: nextCare };
}

type Page = { data: ({ id: string } & Lists)[] | null; errors?: readonly { message: string }[] | null; nextToken?: string | null };
type Model = Record<string, (arg: Record<string, unknown>, opts?: Record<string, unknown>) => Promise<Page>> & {
  update: (arg: Record<string, unknown>) => Promise<Page>;
};
type Models = Record<string, Model>;

/** Modelos ligados a una persona mayor, con su consulta por elderId. `familyOnly`: el modelo no tiene caregiverMembers. */
export const ELDER_MODELS: { model: string; query: string; familyOnly?: boolean }[] = [
  { model: 'Medication', query: 'listMedicationByElderId' },
  { model: 'DoseEvent', query: 'listDoseEventByElderIdAndScheduledAt' },
  { model: 'CareLog', query: 'listCareLogByElderId' },
  { model: 'VitalReading', query: 'listVitalReadingByElderIdAndMeasuredAt' },
  { model: 'BedCareEvent', query: 'listBedCareEventByElderIdAndDoneAt' },
  { model: 'Alert', query: 'listAlertByElderId' },
  { model: 'DailySummary', query: 'listDailySummaryByElderIdAndDate' },
  { model: 'AlexaLink', query: 'listAlexaLinkByElderId' },
  { model: 'FamilyVoice', query: 'listFamilyVoiceByElderId' },
  { model: 'FamilyPhoto', query: 'listFamilyPhotoByElderId' },
  { model: 'CareCoverage', query: 'listCareCoverageByElderIdAndDate' },
  { model: 'FamilyNews', query: 'listFamilyNewsByElderId' },
  { model: 'TabletLink', query: 'listTabletLinkByElderId', familyOnly: true },
  { model: 'ListeningSession', query: 'listListeningSessionByElderIdAndStartedAt' },
  { model: 'BookSuggestion', query: 'listBookSuggestionByElderId' },
  { model: 'BookProgress', query: 'listBookProgressByElderId' },
  { model: 'TvRoutine', query: 'listTvRoutineByElderId' },
  { model: 'PhoneContact', query: 'listPhoneContactByElderId' },
  { model: 'CallLog', query: 'listCallLogByElderIdAndStartedAt' },
  { model: 'NotificationLog', query: 'listNotificationLogByElderIdAndSentAt', familyOnly: true },
];
/** Modelos ligados al círculo (no a una persona), con su consulta por careCircleId. */
export const CIRCLE_MODELS: { model: string; query: string; familyOnly?: boolean }[] = [
  { model: 'Elder', query: 'listElderByCareCircleId' },
  { model: 'CareMember', query: 'listCareMemberByCareCircleId' },
  { model: 'NotificationPreference', query: 'listNotificationPreferenceByCareCircleId' },
  { model: 'BackupContact', query: 'listBackupContactByCareCircleId' },
  { model: 'ChangeLog', query: 'listChangeLogByCareCircleIdAndAt', familyOnly: true },
  { model: 'Memorial', query: 'listMemorialByCareCircleId', familyOnly: true },
];

const fail = (what: string, res: Page) => {
  if (res.errors?.length) throw new Error(`Data error (${what}): ${res.errors.map((e) => e.message).join(' | ')}`);
};

async function listAll(models: Models, model: string, query: string, key: Record<string, string>) {
  const rows: ({ id: string } & Lists)[] = [];
  let nextToken: string | null | undefined;
  do {
    const res = await models[model][query](key, { limit: 500, ...(nextToken ? { nextToken } : {}) });
    fail(`${model}.${query}`, res);
    rows.push(...(res.data ?? []));
    nextToken = res.nextToken;
  } while (nextToken);
  return rows;
}

/** Escribe en grupos de 10 a la vez: rápido sin saturar AppSync. */
async function inBatches<T>(items: T[], fn: (x: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(fn));
}

/**
 * Aplica `change` al círculo y a todos sus registros. Devuelve cuántos registros cambió.
 * `client` es el cliente de Data de la Lambda (por IAM).
 */
export async function syncCircleMembership(client: unknown, careCircleId: string, change: MembershipChange): Promise<number> {
  const models = (client as { models: Models }).models;
  const todo: { model: string; id: string; lists: NonNullable<ReturnType<typeof applyMembership>> }[] = [];
  const consider = (model: string, row: { id: string } & Lists, familyOnly = false) => {
    const lists = applyMembership(row, change, familyOnly);
    if (lists) todo.push({ model, id: row.id, lists });
  };

  const circle = await models.CareCircle.get({ id: careCircleId });
  fail('CareCircle.get', circle);
  const c = circle.data as unknown as ({ id: string } & Lists) | null;
  if (!c) throw new Error('Círculo no encontrado');
  consider('CareCircle', c);

  let elders: { id: string }[] = [];
  for (const m of CIRCLE_MODELS) {
    const rows = await listAll(models, m.model, m.query, { careCircleId });
    if (m.model === 'Elder') elders = rows;
    for (const row of rows) consider(m.model, row, m.familyOnly);
  }
  for (const elder of elders)
    for (const m of ELDER_MODELS) for (const row of await listAll(models, m.model, m.query, { elderId: elder.id })) consider(m.model, row, m.familyOnly);

  await inBatches(todo, async (t) => {
    const res = await models[t.model].update({ id: t.id, ...t.lists });
    fail(`${t.model}.update`, res);
  });
  return todo.length;
}

/**
 * La identidad del administrador del círculo (uno solo). Los círculos creados antes de que existiera el campo no lo
 * tienen: entonces es familyMembers[0], que es quien registró a la persona (RegisterElder crea el círculo con él solo).
 */
export function circleAdmin(circle: { adminIdentity?: string | null } & Lists): string | null {
  return circle.adminIdentity || clean(circle.familyMembers)[0] || null;
}
