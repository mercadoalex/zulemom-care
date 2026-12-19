import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { listAll } from '../shared/notify-log';
import { must } from '../shared/data';
import { callerSub, isCaller, isListed, logDenied } from '../shared/auth';
import { circleAdmin } from '../shared/membership';

/**
 * Escrituras de la persona (Elder) y del equipo (CareMember) con la comprobación en el servidor.
 *
 * Antes, cualquier miembro de la familia podía editar esos registros llamando a la API directamente (la interfaz solo
 * lo escondía). Ahora las reglas de los modelos dejan a la familia solo leer, y todo cambio pasa por aquí. La Lambda
 * entra a Data por IAM (se salta las reglas por registro), así que las comprobaciones de este archivo son la barrera:
 *  - saveElder / saveMember: solo el administrador del círculo. Excepción: cualquier miembro de la familia puede
 *    prender o apagar el pastillero (`pillbox`), que se usa desde Medicinas.
 *  - renameMe: cada quien, solo su propio nombre.
 * Los campos se validan contra una lista cerrada: nadie puede cambiar las listas de miembros ni la identidad (`cognitoSub`,
 * que solo fija la invitación) por esta vía.
 */

export type CircleAdminArgs = {
  careCircleId?: string;
  elderId?: string | null;
  memberId?: string | null;
  fields?: unknown;
  name?: string;
};
type Event = AppSyncResolverEvent<CircleAdminArgs>;

type Kind = 'string' | 'int' | 'bool' | 'contacts' | 'days' | 'time' | 'role';
type Spec = Record<string, Kind>;
type Fields = Record<string, unknown>;

export const ELDER_SPEC: Spec = {
  name: 'string', displayName: 'string', fullName: 'string', birthYear: 'int', healthConditions: 'string', allergies: 'string',
  doctorName: 'string', doctorPhone: 'string', emergencyContacts: 'contacts', notes: 'string', phoneAllowlistOnly: 'bool',
  bpHighSystolic: 'int', bpHighDiastolic: 'int', bpLowSystolic: 'int', bpLowDiastolic: 'int',
  repositionHours: 'int', diaperHours: 'int', bathEveryDays: 'int', pillbox: 'bool',
};
/** Lo único de la persona que cualquier miembro de la familia puede cambiar (Medicinas). */
export const FAMILY_ELDER_FIELDS = ['pillbox'];

export const MEMBER_SPEC: Spec = {
  displayName: 'string', role: 'role', relationship: 'string', email: 'string', phoneE164: 'string', active: 'bool',
  workDays: 'days', workFrom: 'time', workTo: 'time',
};

const MAX_TEXT = 2000;

/** Convierte lo que llegó (texto JSON u objeto) en un objeto simple. */
function parseFields(raw: unknown): Fields {
  const v = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Datos no válidos.');
  return v as Fields;
}

/** Deja solo campos permitidos y del tipo correcto. `null` borra el valor. Un campo desconocido es un error, no se ignora. */
export function cleanFields(spec: Spec, input: Fields): Fields {
  const out: Fields = {};
  for (const [key, value] of Object.entries(input)) {
    const kind = spec[key];
    if (!kind) throw new Error(`Campo no permitido: ${key}`);
    if (value === null || value === undefined) {
      out[key] = null;
      continue;
    }
    switch (kind) {
      case 'string':
        if (typeof value !== 'string' || value.length > MAX_TEXT) throw new Error(`Texto no válido: ${key}`);
        out[key] = value;
        break;
      case 'int':
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 10_000) throw new Error(`Número no válido: ${key}`);
        out[key] = value;
        break;
      case 'bool':
        if (typeof value !== 'boolean') throw new Error(`Valor no válido: ${key}`);
        out[key] = value;
        break;
      case 'role':
        if (value !== 'FAMILY' && value !== 'CAREGIVER') throw new Error('Rol no válido.');
        out[key] = value;
        break;
      case 'time':
        if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error(`Hora no válida: ${key}`);
        out[key] = value;
        break;
      case 'days':
        if (!Array.isArray(value) || value.length > 7 || !value.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) throw new Error('Días no válidos.');
        out[key] = value;
        break;
      case 'contacts': {
        const ok = Array.isArray(value) && value.length <= 20 && value.every((c) => {
          const x = c as Record<string, unknown>;
          return !!x && typeof x.name === 'string' && typeof x.phone === 'string' && (x.relationship == null || typeof x.relationship === 'string')
            && Object.keys(x).every((k) => ['name', 'phone', 'relationship'].includes(k)) && x.name.length <= 200 && x.phone.length <= 50;
        });
        if (!ok) throw new Error('Contactos de emergencia no válidos.');
        out[key] = value;
        break;
      }
    }
  }
  return out;
}

async function getCircle(client: DataClient, id: string) {
  const { data: circle } = must(await client.models.CareCircle.get({ id }), 'CareCircle.get');
  if (!circle) throw new Error('Círculo no encontrado');
  return circle;
}

function assertAdmin(circle: Parameters<typeof circleAdmin>[0], event: Event, where: string) {
  if (!isCaller(circleAdmin(circle), event.identity)) {
    logDenied(where, event.identity, [circle.familyMembers?.length ?? 0, circle.caregiverMembers?.length ?? 0]);
    throw new Error('Solo el administrador del círculo puede hacer este cambio.');
  }
}

/** Crea o cambia los datos de una persona. */
export async function saveElder(client: DataClient, event: Event) {
  const { elderId } = event.arguments;
  const fields = cleanFields(ELDER_SPEC, parseFields(event.arguments.fields));

  if (!elderId) {
    // Registrar a una persona: solo el administrador del círculo (quien lo creó, o quien lo administra).
    const circleId = event.arguments.careCircleId;
    if (!circleId) throw new Error('Falta el círculo.');
    const circle = await getCircle(client, circleId);
    assertAdmin(circle, event, 'saveElder.create');
    if (typeof fields.name !== 'string' || !fields.name.trim()) throw new Error('Escriba el nombre de la persona.');
    const res = await client.models.Elder.create({
      ...(fields as { name: string }),
      careCircleId: circle.id,
      familyMembers: circle.familyMembers ?? [],
      caregiverMembers: circle.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo registrar a la persona.');
    return { id: res.data.id };
  }

  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if ('name' in fields && (typeof fields.name !== 'string' || !fields.name.trim())) throw new Error('El nombre no puede quedar vacío.');
  const onlyFamilyFields = Object.keys(fields).every((k) => FAMILY_ELDER_FIELDS.includes(k));
  if (onlyFamilyFields) {
    if (!isListed([elder.familyMembers], event.identity)) {
      logDenied('saveElder.family', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
      throw new Error('No autorizado');
    }
  } else {
    assertAdmin(await getCircle(client, elder.careCircleId), event, 'saveElder.update');
  }
  const res = await client.models.Elder.update({ id: elder.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: elder.id };
}

/** Agrega o cambia a un miembro del equipo. Solo el administrador. El acceso a la app lo da la invitación, no esto. */
export async function saveMember(client: DataClient, event: Event) {
  const { memberId } = event.arguments;
  const input = parseFields(event.arguments.fields);
  // Al registrar a la persona, el administrador se liga a sí mismo (su propio sub). Nadie más puede fijar este campo aquí.
  const selfSub = input.cognitoSub;
  delete input.cognitoSub;
  const fields = cleanFields(MEMBER_SPEC, input);

  if (!memberId) {
    const circleId = event.arguments.careCircleId;
    if (!circleId) throw new Error('Falta el círculo.');
    const circle = await getCircle(client, circleId);
    assertAdmin(circle, event, 'saveMember.create');
    if (typeof fields.displayName !== 'string' || !fields.displayName.trim()) throw new Error('Escriba el nombre.');
    if (selfSub !== undefined && selfSub !== null && selfSub !== callerSub(event.identity)) throw new Error('Solo puede ligarse a usted mismo.');
    const res = await client.models.CareMember.create({
      ...(fields as { displayName: string }),
      careCircleId: circle.id,
      familyMembers: circle.familyMembers ?? [],
      caregiverMembers: circle.caregiverMembers ?? [],
      ...(selfSub ? { cognitoSub: String(selfSub) } : {}),
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    return { id: res.data.id };
  }

  if (selfSub !== undefined) throw new Error('Campo no permitido: cognitoSub');
  const { data: member } = must(await client.models.CareMember.get({ id: memberId }), 'CareMember.get');
  if (!member) throw new Error('Miembro no encontrado');
  assertAdmin(await getCircle(client, member.careCircleId), event, 'saveMember.update');
  if ('displayName' in fields && (typeof fields.displayName !== 'string' || !fields.displayName.trim())) throw new Error('El nombre no puede quedar vacío.');
  const res = await client.models.CareMember.update({ id: member.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: member.id };
}

/** Cada quien cambia su propio nombre (en todos los círculos donde está). */
export async function renameMe(client: DataClient, event: Event) {
  const sub = callerSub(event.identity);
  const name = (event.arguments.name ?? '').trim();
  if (!sub) throw new Error('No autorizado');
  if (!name || name.length > 100) throw new Error('Escriba su nombre.');
  const mine = await listAll(
    (nextToken) => client.models.CareMember.list({ filter: { cognitoSub: { eq: sub } }, nextToken }),
    'CareMember',
  );
  let changed = 0;
  for (const m of mine.filter((x) => x.active !== false)) {
    const res = await client.models.CareMember.update({ id: m.id, displayName: name });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    changed++;
  }
  return { changed };
}
