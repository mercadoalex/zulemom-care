import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { listAll } from '../shared/notify-log';
import { must } from '../shared/data';
import { callerSub, isCaller, isListed, logDenied } from '../shared/auth';
import { circleAdmin } from '../shared/membership';
import { recordChange } from '../shared/change-log';
import { duplicateEmailMessage, findDuplicateEmail, firstMemberError, LIMIT_MESSAGE, MAX_ACTIVE_MEMBERS, normalizeEmail, normalizePhone, validateMember } from '../shared/member-validation';
import { ELDERS_LIMIT_MESSAGE, firstElderError, MAX_ELDERS_PER_CIRCLE, validateElder } from '../shared/elder-validation';
import { firstMedError, validateMedication } from '../shared/medication-validation';
import { mentionsAlexa } from '../shared/alexa-command';
import { BOOKS_LIMIT_MESSAGE, firstBookError, MAX_BOOK_SUGGESTIONS, validateBook, bookPhrase } from '../shared/book-validation';
import { alexaPhrase } from '../shared/tv';
import { firstTvError, MAX_TV_ROUTINES, TV_LIMIT_MESSAGE, validateTvRoutine } from '../shared/tv-validation';
import { firstCoverageError, validateCoverage } from '../shared/coverage-validation';
import { mxNow } from '../shared/time';
import { BACKUPS_LIMIT_MESSAGE, firstBackupError, MAX_BACKUPS, validateBackup } from '../shared/backup-validation';
import { websiteUrl } from '../shared/coverage';
import { CONTACTS_LIMIT_MESSAGE, contactPhoneE164, firstContactError, MAX_PHONE_CONTACTS, validatePhoneContact } from '../shared/phone-contact-validation';
import { firstNewsError, validateNews } from '../shared/news-validation';
import { adminTransferText, changedKeys, elderChangeText, medicationAddedText, medicationChangeText, memberAddedText, memberChangeText } from '../shared/changes';

/**
 * Escrituras de la persona (Elder) y del equipo (CareMember) con la comprobación en el servidor.
 *
 * Antes, cualquier miembro de la familia podía editar esos registros llamando a la API directamente (la interfaz solo
 * lo escondía). Ahora las reglas de los modelos dejan a la familia solo leer, y todo cambio pasa por aquí. La Lambda
 * entra a Data por IAM (se salta las reglas por registro), así que las comprobaciones de este archivo son la barrera:
 *  - saveElder / saveMember: solo el administrador del círculo. Excepción: cualquier miembro de la familia puede
 *    prender o apagar el pastillero (`pillbox`), que se usa desde Medicinas.
 *  - saveMedication: cualquier miembro de la familia (así era antes, desde Medicinas).
 *  - transferAdmin: solo el administrador actual cede el papel (a alguien de la familia con acceso).
 *  - renameMe: cada quien, solo su propio nombre.
 * Cada cambio de la persona, de una medicina o del equipo queda en el historial (ChangeLog), con quién lo hizo.
 * Los campos se validan contra una lista cerrada: nadie puede cambiar las listas de miembros ni la identidad (`cognitoSub`,
 * que solo fija la invitación) por esta vía.
 */

export type CircleAdminArgs = {
  careCircleId?: string;
  elderId?: string | null;
  memberId?: string | null;
  medicationId?: string | null;
  contactId?: string | null;
  backupId?: string | null;
  routineId?: string | null;
  bookId?: string | null;
  current?: boolean | null;
  worked?: boolean | null;
  by?: string | null;
  fields?: unknown;
  name?: string;
};
type Event = AppSyncResolverEvent<CircleAdminArgs>;

type Kind = 'string' | 'int' | 'bool' | 'contacts' | 'days' | 'time' | 'role' | 'times' | 'boxes' | 'address';
type Spec = Record<string, Kind>;
type Fields = Record<string, unknown>;

export const ELDER_SPEC: Spec = {
  name: 'string', displayName: 'string', fullName: 'string', birthYear: 'int', healthConditions: 'string', allergies: 'string',
  doctorName: 'string', doctorPhone: 'string', emergencyContacts: 'contacts', notes: 'string', phoneAllowlistOnly: 'bool',
  bpHighSystolic: 'int', bpHighDiastolic: 'int', bpLowSystolic: 'int', bpLowDiastolic: 'int',
  repositionHours: 'int', diaperHours: 'int', bathEveryDays: 'int', pillbox: 'bool', address: 'address',
};
/** Lo único de la persona que cualquier miembro de la familia puede cambiar (Medicinas). */
export const FAMILY_ELDER_FIELDS = ['pillbox'];

export const MEMBER_SPEC: Spec = {
  displayName: 'string', role: 'role', relationship: 'string', email: 'string', phoneE164: 'string', active: 'bool',
  workDays: 'days', workFrom: 'time', workTo: 'time',
};

export const MEDICATION_SPEC: Spec = {
  name: 'string', dose: 'string', instructions: 'string', purpose: 'string', schedule: 'times', compartments: 'boxes', active: 'bool',
};
const BOXES = ['', 'MANANA', 'TARDE', 'NOCHE', 'FUERA'];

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
      case 'address':
        if (value !== 'TU' && value !== 'USTED') throw new Error('Forma de trato no válida.');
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
      case 'times':
        if (!Array.isArray(value) || value.length > 24 || !value.every((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || new Set(value).size !== value.length) throw new Error(`Horas no válidas: ${key}`);
        out[key] = value;
        break;
      case 'boxes':
        if (!Array.isArray(value) || value.length > 24 || !value.every((c) => typeof c === 'string' && BOXES.includes(c))) throw new Error(`Compartimentos no válidos: ${key}`);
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
    const bad = firstElderError(validateElder({ ...fields, contacts: fields.emergencyContacts }));
    if (bad) throw new Error(bad);
    const already = await listAll((nextToken) => client.models.Elder.listElderByCareCircleId({ careCircleId: circle.id }, { nextToken }), 'Elder');
    if (already.length >= MAX_ELDERS_PER_CIRCLE) throw new Error(ELDERS_LIMIT_MESSAGE.es);
    const res = await client.models.Elder.create({
      ...(fields as { name: string }),
      careCircleId: circle.id,
      familyMembers: circle.familyMembers ?? [],
      caregiverMembers: circle.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo registrar a la persona.');
    await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: String(fields.displayName || fields.name), text: `registró a ${String(fields.displayName || fields.name)}`, textEn: `registered ${String(fields.displayName || fields.name)}` });
    return { id: res.data.id };
  }

  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  const bad = firstElderError(validateElder({ ...fields, contacts: fields.emergencyContacts }, { partial: true }));
  if (bad) throw new Error(bad);
  const circle = await getCircle(client, elder.careCircleId);
  const onlyFamilyFields = Object.keys(fields).every((k) => FAMILY_ELDER_FIELDS.includes(k));
  if (onlyFamilyFields) {
    if (!isListed([elder.familyMembers], event.identity)) {
      logDenied('saveElder.family', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
      throw new Error('No autorizado');
    }
  } else {
    assertAdmin(circle, event, 'saveElder.update');
  }
  const res = await client.models.Elder.update({ id: elder.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  const shown = String(fields.displayName || elder.displayName || elder.name);
  const keys = changedKeys(elder as Record<string, unknown>, fields);
  const pill = fields.pillbox as boolean | null | undefined;
  const text = elderChangeText(shown, keys, pill);
  if (text) await recordChange(client, { circle, identity: event.identity, kind: 'PERSONA', about: shown, text, textEn: elderChangeText(shown, keys, pill, 'en') ?? undefined });
  return { id: elder.id };
}

/** Agrega o cambia una medicina. Cualquier miembro de la familia de la persona; queda anotado en el historial. */
export async function saveMedication(client: DataClient, event: Event) {
  const { elderId, medicationId } = event.arguments;
  if (!elderId) throw new Error('Falta la persona.');
  const fields = cleanFields(MEDICATION_SPEC, parseFields(event.arguments.fields));
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers], event.identity)) {
    logDenied('saveMedication', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const circle = await getCircle(client, elder.careCircleId);
  const shown = elder.displayName || elder.name;

  if (!medicationId) {
    const bad = firstMedError(validateMedication(fields));
    if (bad) throw new Error(bad);
    const res = await client.models.Medication.create({
      ...(fields as { name: string }),
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      familyMembers: elder.familyMembers ?? [],
      caregiverMembers: elder.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    await recordChange(client, { circle, identity: event.identity, kind: 'MEDICINA', about: shown, text: medicationAddedText(res.data), textEn: medicationAddedText(res.data, 'en') });
    return { id: res.data.id };
  }

  const { data: med } = must(await client.models.Medication.get({ id: medicationId }), 'Medication.get');
  if (!med || med.elderId !== elder.id) throw new Error('Medicina no encontrada');
  const bad = firstMedError(validateMedication(fields, { partial: true }));
  if (bad) throw new Error(bad);
  const res = await client.models.Medication.update({ id: med.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  const after = { ...med, ...fields } as typeof med;
  const text = medicationChangeText(med, after);
  if (text) await recordChange(client, { circle, identity: event.identity, kind: 'MEDICINA', about: shown, text, textEn: medicationChangeText(med, after, 'en') ?? undefined });
  return { id: med.id };
}

/**
 * Agrega una noticia o cumpleaños para la persona. Familia o cuidadora de la persona (como antes, desde la pantalla);
 * las mismas reglas que la pantalla se repiten aquí. Borrar sigue siendo solo de la familia, por las reglas del modelo.
 */
export async function saveNews(client: DataClient, event: Event) {
  const { elderId } = event.arguments;
  if (!elderId) throw new Error('Falta la persona.');
  const raw = parseFields(event.arguments.fields);
  const bad = firstNewsError(validateNews(raw));
  if (bad) throw new Error(bad);
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers, elder.caregiverMembers], event.identity)) {
    logDenied('saveNews', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const by = typeof raw.createdByName === 'string' ? raw.createdByName.trim().slice(0, 60) : '';
  const kind = raw.kind === 'CUMPLEANOS' ? 'CUMPLEANOS' : 'NOTICIA';
  const res = await client.models.FamilyNews.create({
    careCircleId: elder.careCircleId,
    elderId: elder.id,
    kind,
    text: String(raw.text).trim(),
    startDate: String(raw.startDate).trim(),
    endDate: kind === 'NOTICIA' && String(raw.endDate ?? '').trim() ? String(raw.endDate).trim() : null,
    createdByName: by || null,
    familyMembers: elder.familyMembers ?? [],
    caregiverMembers: elder.caregiverMembers ?? [],
  });
  if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
  return { id: res.data.id };
}

/**
 * Agrega (`contactId` vacío) o cambia un contacto del teléfono de la persona. Solo la familia de la persona (como antes).
 * El número se guarda en E.164 y no se repite dentro de la misma persona. `allowlisted` solo prende o apaga la lista blanca.
 */
export async function savePhoneContact(client: DataClient, event: Event) {
  const { elderId, contactId } = event.arguments;
  if (!elderId) throw new Error('Falta la persona.');
  const raw = parseFields(event.arguments.fields);
  const known = ['name', 'relationship', 'phone', 'allowlisted'];
  const extra = Object.keys(raw).find((k) => !known.includes(k));
  if (extra) throw new Error(`Campo no permitido: ${extra}`);
  if ('allowlisted' in raw && typeof raw.allowlisted !== 'boolean') throw new Error('Datos no válidos.');
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers], event.identity)) {
    logDenied('savePhoneContact', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const bad = firstContactError(validatePhoneContact(raw, { partial: !!contactId }));
  if (bad) throw new Error(bad);
  const all = await listAll((nextToken) => client.models.PhoneContact.listPhoneContactByElderId({ elderId: elder.id }, { nextToken }), 'PhoneContact');
  const phoneE164 = 'phone' in raw ? contactPhoneE164(raw.phone) : '';
  if (phoneE164 && all.some((c) => c.phoneE164 === phoneE164 && c.id !== contactId)) throw new Error('Ese número ya está en la lista.');
  const fields = {
    ...('name' in raw ? { name: String(raw.name).trim() } : {}),
    ...('relationship' in raw ? { relationship: String(raw.relationship ?? '').trim() || null } : {}),
    ...(phoneE164 ? { phoneE164 } : {}),
    ...('allowlisted' in raw ? { allowlisted: raw.allowlisted as boolean } : {}),
  };
  if (!contactId) {
    if (all.length >= MAX_PHONE_CONTACTS) throw new Error(CONTACTS_LIMIT_MESSAGE.es);
    const res = await client.models.PhoneContact.create({
      name: String(fields.name), phoneE164: String(fields.phoneE164), relationship: fields.relationship ?? null, allowlisted: fields.allowlisted ?? true,
      careCircleId: elder.careCircleId, elderId: elder.id, familyMembers: elder.familyMembers ?? [], caregiverMembers: elder.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    return { id: res.data.id, phoneE164: res.data.phoneE164 };
  }
  const found = all.find((c) => c.id === contactId);
  if (!found) throw new Error('Contacto no encontrado');
  const res = await client.models.PhoneContact.update({ id: found.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: found.id, phoneE164: phoneE164 || found.phoneE164 };
}

/**
 * Agrega (`backupId` vacío) o cambia una agencia o suplente de respaldo del círculo. Solo la familia del círculo (como
 * antes). `active` solo activa o desactiva (validación parcial). Teléfono en E.164, sitio web como URL.
 */
export async function saveBackupContact(client: DataClient, event: Event) {
  const { careCircleId, backupId } = event.arguments;
  if (!careCircleId) throw new Error('Falta el círculo.');
  const raw = parseFields(event.arguments.fields);
  const known = ['name', 'kind', 'phone', 'email', 'website', 'notes', 'active'];
  const extra = Object.keys(raw).find((k) => !known.includes(k));
  if (extra) throw new Error(`Campo no permitido: ${extra}`);
  if ('active' in raw && typeof raw.active !== 'boolean') throw new Error('Datos no válidos.');
  const circle = await getCircle(client, careCircleId);
  if (!isListed([circle.familyMembers], event.identity)) {
    logDenied('saveBackupContact', event.identity, [circle.familyMembers?.length ?? 0, circle.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const bad = firstBackupError(validateBackup(raw, { partial: !!backupId }));
  if (bad) throw new Error(bad);
  const str = (k: string) => (k in raw ? String(raw[k] ?? '').trim() : undefined);
  const fields = {
    ...('name' in raw ? { name: str('name') as string } : {}),
    ...('kind' in raw ? { kind: raw.kind as 'AGENCIA' | 'PERSONA' } : {}),
    ...('phone' in raw ? { phoneE164: contactPhoneE164(raw.phone) || null } : {}),
    ...('email' in raw ? { email: str('email') || null } : {}),
    ...('website' in raw ? { website: websiteUrl(str('website') ?? '') } : {}),
    ...('notes' in raw ? { notes: str('notes') || null } : {}),
    ...('active' in raw ? { active: raw.active as boolean } : {}),
  };
  const all = await listAll((nextToken) => client.models.BackupContact.listBackupContactByCareCircleId({ careCircleId }, { nextToken }), 'BackupContact');
  if (!backupId) {
    if (all.length >= MAX_BACKUPS) throw new Error(BACKUPS_LIMIT_MESSAGE.es);
    const res = await client.models.BackupContact.create({
      ...(fields as { name: string }),
      active: fields.active ?? true,
      careCircleId,
      familyMembers: circle.familyMembers ?? [],
      caregiverMembers: circle.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    return { id: res.data.id };
  }
  const found = all.find((b) => b.id === backupId);
  if (!found) throw new Error('Agencia o suplente no encontrado');
  const res = await client.models.BackupContact.update({ id: found.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: found.id };
}

/** Agrega un libro al librero de la persona (la familia sugiere; Alexa lo lee). Solo la familia de la persona. */
export async function saveBookSuggestion(client: DataClient, event: Event) {
  const { elderId } = event.arguments;
  if (!elderId) throw new Error('Falta la persona.');
  const raw = parseFields(event.arguments.fields);
  const extra = Object.keys(raw).find((k) => !['title', 'author', 'by', 'time', 'source', 'note', 'description', 'url', 'owned'].includes(k));
  if (extra) throw new Error(`Campo no permitido: ${extra}`);
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers], event.identity)) {
    logDenied('saveBookSuggestion', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const bad = firstBookError(validateBook(raw));
  if (bad) throw new Error(bad);
  const all = await listAll((nextToken) => client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id }, { nextToken }), 'BookSuggestion');
  if (all.length >= MAX_BOOK_SUGGESTIONS) throw new Error(BOOKS_LIMIT_MESSAGE.es);
  const str = (k: string) => String(raw[k] ?? '').trim();
  const res = await client.models.BookSuggestion.create({
    careCircleId: elder.careCircleId,
    elderId: elder.id,
    title: str('title'),
    author: str('author') || null,
    suggestedByName: str('by'),
    note: str('note') || null,
    description: str('description') || null,
    url: str('url') || null,
    ownedConfirmed: raw.source === 'AUDIBLE' ? raw.owned === true : null,
    source: raw.source as 'AUDIBLE' | 'FREE',
    status: 'SUGGESTED',
    suggestedForTime: str('time') || null,
    alexaPhrase: bookPhrase(raw.source as string, str('title')),
    familyMembers: elder.familyMembers ?? [],
    caregiverMembers: elder.caregiverMembers ?? [],
  });
  if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
  return { id: res.data.id };
}

/**
 * Marca (o desmarca) el libro de Audible "actual" de la persona: el que la tableta le pide al Echo. Solo uno por persona,
 * solo de Audible y solo si la familia confirmó que ya está en su biblioteca. Solo la familia de la persona.
 */
export async function setCurrentBook(client: DataClient, event: Event) {
  const { elderId, bookId, current } = event.arguments;
  if (!elderId || !bookId || typeof current !== 'boolean') throw new Error('Datos no válidos.');
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers], event.identity)) {
    logDenied('setCurrentBook', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const all = await listAll((nextToken) => client.models.BookSuggestion.listBookSuggestionByElderId({ elderId: elder.id }, { nextToken }), 'BookSuggestion');
  const book = all.find((b) => b.id === bookId);
  if (!book) throw new Error('Libro no encontrado');
  if (current) {
    if (book.source !== 'AUDIBLE') throw new Error('Solo un libro de Audible puede ser el libro actual.');
    if (!book.ownedConfirmed) throw new Error('Primero hay que confirmar que el libro ya está en la biblioteca de Audible.');
    if (mentionsAlexa(book.title)) throw new Error('El título tiene la palabra «Alexa»: cámbielo antes.');
  }
  // Solo uno: se desmarcan los demás antes de marcar este.
  for (const b of all) {
    if (b.id !== book.id && b.isCurrent) {
      const r = await client.models.BookSuggestion.update({ id: b.id, isCurrent: false });
      if (r.errors?.length) throw new Error(r.errors[0].message);
    }
  }
  const res = await client.models.BookSuggestion.update({ id: book.id, isCurrent: current });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: book.id, current };
}

/**
 * Prueba guiada de un libro: la familia dice la frase frente al Echo y confirma si sonó. Solo se guarda cuándo y quién lo
 * declaró; Zulemom no puede comprobar que Audible haya reproducido nada. `worked` falso borra la marca.
 */
export async function markBookTested(client: DataClient, event: Event, now: () => Date = () => new Date()) {
  const { bookId, worked, by } = event.arguments;
  if (!bookId || typeof worked !== 'boolean') throw new Error('Datos no válidos.');
  const { data: book } = must(await client.models.BookSuggestion.get({ id: bookId }), 'BookSuggestion.get');
  if (!book) throw new Error('Libro no encontrado');
  if (!isListed([book.familyMembers], event.identity)) {
    logDenied('markBookTested', event.identity, [book.familyMembers?.length ?? 0, book.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  if (book.source !== 'AUDIBLE') throw new Error('La prueba es solo para libros de Audible.');
  const name = (by ?? '').trim();
  if (worked) {
    const bad = validateBook({ title: 'xx', by: name, source: 'FREE' }).by;
    if (bad) throw new Error(bad.es);
  }
  const res = await client.models.BookSuggestion.update({ id: book.id, testedAt: worked ? now().toISOString() : null, testedByName: worked ? name : null });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: book.id, tested: worked };
}

/**
 * Agrega (`routineId` vacío) o cambia una rutina de tele de la persona. Solo la familia. `active` solo la activa o
 * desactiva (validación parcial). La frase siempre empieza con "Alexa,".
 */
export async function saveTvRoutine(client: DataClient, event: Event) {
  const { elderId, routineId } = event.arguments;
  if (!elderId) throw new Error('Falta la persona.');
  const raw = parseFields(event.arguments.fields);
  const extra = Object.keys(raw).find((k) => !['phrase', 'description', 'category', 'time', 'days', 'active'].includes(k));
  if (extra) throw new Error(`Campo no permitido: ${extra}`);
  if ('active' in raw && typeof raw.active !== 'boolean') throw new Error('Datos no válidos.');
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers], event.identity)) {
    logDenied('saveTvRoutine', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const bad = firstTvError(validateTvRoutine(raw, { partial: !!routineId }));
  if (bad) throw new Error(bad);
  const fields = {
    ...('phrase' in raw ? { phrase: alexaPhrase(String(raw.phrase)) } : {}),
    ...('description' in raw ? { description: String(raw.description ?? '').trim() || null } : {}),
    ...('category' in raw ? { category: raw.category as 'NEWS' | 'NOVELA' | 'MUSIC' | 'MOVIE' | 'OTHER' } : {}),
    ...('time' in raw ? { scheduledTime: String(raw.time ?? '').trim() || null } : {}),
    ...('days' in raw ? { daysOfWeek: ((raw.days as number[] | null) ?? []).slice().sort((a, b) => a - b) } : {}),
    ...('active' in raw ? { active: raw.active as boolean } : {}),
  };
  const all = await listAll((nextToken) => client.models.TvRoutine.listTvRoutineByElderId({ elderId: elder.id }, { nextToken }), 'TvRoutine');
  if (!routineId) {
    if (all.length >= MAX_TV_ROUTINES) throw new Error(TV_LIMIT_MESSAGE.es);
    const res = await client.models.TvRoutine.create({
      ...(fields as { phrase: string }),
      active: fields.active ?? true,
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      familyMembers: elder.familyMembers ?? [],
      caregiverMembers: elder.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    return { id: res.data.id };
  }
  const found = all.find((r) => r.id === routineId);
  if (!found) throw new Error('Rutina no encontrada');
  const res = await client.models.TvRoutine.update({ id: found.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  return { id: found.id };
}

/**
 * Anota que la cuidadora descansa o falta ese día (DESCANSO), quién la cubre (CUBRE) o que se está buscando quién (PENDIENTE).
 * Solo la familia de la persona. `memberId` y `backupId`, si vienen, deben ser del mismo círculo. Al anotar quién cubre un
 * día, el "por definir" de ese día se quita.
 */
export async function saveCoverage(client: DataClient, event: Event) {
  const { elderId } = event.arguments;
  if (!elderId) throw new Error('Falta la persona.');
  const raw = parseFields(event.arguments.fields);
  const extra = Object.keys(raw).find((k) => !['date', 'kind', 'who', 'memberId', 'backupId'].includes(k));
  if (extra) throw new Error(`Campo no permitido: ${extra}`);
  const { data: elder } = must(await client.models.Elder.get({ id: elderId }), 'Elder.get');
  if (!elder) throw new Error('Persona no encontrada');
  if (!isListed([elder.familyMembers], event.identity)) {
    logDenied('saveCoverage', event.identity, [elder.familyMembers?.length ?? 0, elder.caregiverMembers?.length ?? 0]);
    throw new Error('No autorizado');
  }
  const bad = firstCoverageError(validateCoverage(raw, mxNow().ymd));
  if (bad) throw new Error(bad);
  const memberId = typeof raw.memberId === 'string' && raw.memberId ? raw.memberId : null;
  const backupId = typeof raw.backupId === 'string' && raw.backupId ? raw.backupId : null;
  if (memberId) {
    const { data: m } = must(await client.models.CareMember.get({ id: memberId }), 'CareMember.get');
    if (!m || m.careCircleId !== elder.careCircleId) throw new Error('Esa persona no es del equipo.');
  }
  if (backupId) {
    const { data: b } = must(await client.models.BackupContact.get({ id: backupId }), 'BackupContact.get');
    if (!b || b.careCircleId !== elder.careCircleId) throw new Error('Esa agencia no es del círculo.');
  }
  const date = String(raw.date).trim();
  const kind = raw.kind as 'DESCANSO' | 'CUBRE' | 'PENDIENTE';
  const res = await client.models.CareCoverage.create({
    careCircleId: elder.careCircleId,
    elderId: elder.id,
    date,
    kind,
    who: String(raw.who).trim(),
    memberId,
    backupId,
    familyMembers: elder.familyMembers ?? [],
    caregiverMembers: elder.caregiverMembers ?? [],
  });
  if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
  if (kind === 'CUBRE') {
    const all = await listAll((nextToken) => client.models.CareCoverage.listCareCoverageByElderIdAndDate({ elderId: elder.id, date: { eq: date } }, { nextToken }), 'CareCoverage');
    await Promise.all(all.filter((c) => c.kind === 'PENDIENTE').map((c) => client.models.CareCoverage.delete({ id: c.id })));
  }
  return { id: res.data.id };
}

/** Que ningún otro miembro del círculo use ese correo; si viene, también lo deja en minúsculas y sin espacios. */
async function assertEmailFree(client: DataClient, circleId: string, fields: Record<string, unknown>, exceptId?: string) {
  if (typeof fields.email !== 'string') return;
  fields.email = normalizeEmail(fields.email) || null;
  if (!fields.email) return;
  const members = await listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: circleId }, { nextToken }), 'CareMember');
  const dup = findDuplicateEmail(members, fields.email, exceptId);
  if (dup) throw new Error(duplicateEmailMessage(dup).es);
}

/** No más de MAX_ACTIVE_MEMBERS miembros activos por círculo: cada invitación escribe en todos los registros del círculo. */
async function assertRoom(client: DataClient, circleId: string) {
  const members = await listAll((nextToken) => client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: circleId }, { nextToken }), 'CareMember');
  if (members.filter((m) => m.active !== false).length >= MAX_ACTIVE_MEMBERS) throw new Error(LIMIT_MESSAGE.es);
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
    // Quien se registra a sí mismo trae su correo de la sesión: se revisa lo que viene. Una invitación pide todo.
    const bad = firstMemberError(validateMember(fields, { partial: !!selfSub }));
    if (bad) throw new Error(bad);
    if (typeof fields.phoneE164 === 'string') fields.phoneE164 = normalizePhone(fields.phoneE164) || null;
    await assertEmailFree(client, circle.id, fields);
    if (fields.active !== false) await assertRoom(client, circle.id);
    if (selfSub !== undefined && selfSub !== null && selfSub !== callerSub(event.identity)) throw new Error('Solo puede ligarse a usted mismo.');
    const res = await client.models.CareMember.create({
      ...(fields as { displayName: string }),
      careCircleId: circle.id,
      familyMembers: circle.familyMembers ?? [],
      caregiverMembers: circle.caregiverMembers ?? [],
      ...(selfSub ? { cognitoSub: String(selfSub) } : {}),
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    // Al registrarse, el administrador se agrega a sí mismo: eso no es un cambio que valga la pena anotar.
    if (!selfSub) await recordChange(client, { circle, identity: event.identity, kind: 'EQUIPO', text: memberAddedText(String(fields.displayName), fields.role as string | null), textEn: memberAddedText(String(fields.displayName), fields.role as string | null, 'en') });
    return { id: res.data.id };
  }

  if (selfSub !== undefined) throw new Error('Campo no permitido: cognitoSub');
  const { data: member } = must(await client.models.CareMember.get({ id: memberId }), 'CareMember.get');
  if (!member) throw new Error('Miembro no encontrado');
  const circle = await getCircle(client, member.careCircleId);
  assertAdmin(circle, event, 'saveMember.update');
  const bad = firstMemberError(validateMember({ ...fields, role: fields.role ?? member.role }, { partial: true }));
  if (bad) throw new Error(bad);
  if (typeof fields.phoneE164 === 'string') fields.phoneE164 = normalizePhone(fields.phoneE164) || null;
  await assertEmailFree(client, circle.id, fields, member.id);
  if (fields.active === true && member.active === false) await assertRoom(client, circle.id);
  const res = await client.models.CareMember.update({ id: member.id, ...fields });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  const who = String(fields.displayName || member.displayName);
  const text = memberChangeText(member as Record<string, unknown>, fields, who);
  if (text) await recordChange(client, { circle, identity: event.identity, kind: 'EQUIPO', text, textEn: memberChangeText(member as Record<string, unknown>, fields, who, 'en') ?? undefined });
  return { id: member.id };
}

/** Cede el papel de administrador. La identidad nueva sale del propio círculo, no de lo que mande la pantalla. */
export async function transferAdmin(client: DataClient, event: Event) {
  const { careCircleId, memberId } = event.arguments;
  if (!careCircleId || !memberId) throw new Error('Faltan datos.');
  const circle = await getCircle(client, careCircleId);
  assertAdmin(circle, event, 'transferAdmin');
  const { data: member } = must(await client.models.CareMember.get({ id: memberId }), 'CareMember.get');
  if (!member || member.careCircleId !== circle.id || member.role !== 'FAMILY' || member.active === false || !member.cognitoSub) {
    throw new Error('Solo se puede ceder a alguien de la familia que ya tiene acceso.');
  }
  const identity = (circle.familyMembers ?? []).find((x) => !!x && x.startsWith(`${member.cognitoSub}::`));
  if (!identity) throw new Error('Esa persona todavía no tiene acceso al círculo.');
  if (isCaller(identity, event.identity)) throw new Error('Usted ya es el administrador.');
  const res = await client.models.CareCircle.update({ id: circle.id, adminIdentity: identity });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  await recordChange(client, { circle, identity: event.identity, kind: 'EQUIPO', text: adminTransferText(member.displayName), textEn: adminTransferText(member.displayName, 'en') });
  return { adminIdentity: identity };
}

/** Cada quien cambia su propio nombre (en todos los círculos donde está). */
/**
 * La persona que entra a la app marca como verificadas sus propias filas del equipo (las que apuntan a su sub). Solo se
 * escribe `verifiedAt`, solo si estaba vacío y solo en las filas de quien llama: nadie puede verificar a otro.
 */
export async function markVerified(client: DataClient, event: Event, now: () => Date = () => new Date()) {
  const sub = callerSub(event.identity);
  if (!sub) throw new Error('No autorizado');
  const mine = await listAll(
    (nextToken) => client.models.CareMember.list({ filter: { cognitoSub: { eq: sub } }, nextToken }),
    'CareMember',
  );
  let marked = 0;
  for (const m of mine.filter((x) => x.active !== false && !x.verifiedAt)) {
    const res = await client.models.CareMember.update({ id: m.id, verifiedAt: now().toISOString() });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    marked++;
  }
  return { marked };
}

export async function renameMe(client: DataClient, event: Event) {
  const sub = callerSub(event.identity);
  const name = (event.arguments.name ?? '').trim();
  if (!sub) throw new Error('No autorizado');
  const bad = firstMemberError(validateMember({ displayName: name }, { partial: true }));
  if (bad) throw new Error(bad);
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
