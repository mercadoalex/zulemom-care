/**
 * Validación de un miembro del equipo de cuidado. Una sola fuente de verdad: la pantalla la usa ANTES de enviar y la
 * Lambda circle-write la vuelve a aplicar al guardar (la pantalla se puede saltar). Textos en español e inglés.
 */
import { minutesOf } from './time';

export const MEMBER_LIMITS = { name: 80, nameMin: 2, relationship: 40, email: 254 } as const;
/** Miembros ACTIVOS por círculo (los inactivos no cuentan). Ver docs/ARCHITECTURE.md. */
export const MAX_ACTIVE_MEMBERS = 30;

export type Bilingual = { es: string; en: string };
export type MemberField = 'displayName' | 'relationship' | 'email' | 'phoneE164' | 'workFrom' | 'workTo';
export type MemberErrors = Partial<Record<MemberField, Bilingual>>;
export type MemberInput = {
  displayName?: unknown; role?: unknown; relationship?: unknown; email?: unknown; phoneE164?: unknown; workFrom?: unknown; workTo?: unknown;
};

/** Letras de cualquier idioma (con acentos), espacios, punto, apóstrofo y guion. Sin números ni símbolos. */
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Quita espacios, guiones, puntos y paréntesis ("+52 55 1234-5678" → "+525512345678"). */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s().-]/g, '');
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * `partial`: al editar solo algunos campos (por ejemplo, reactivar), se revisan únicamente los que vienen.
 * Devuelve un mensaje por campo con error; vacío si todo está bien.
 */
export function validateMember(input: MemberInput, opts: { partial?: boolean } = {}): MemberErrors {
  const e: MemberErrors = {};
  const has = (k: keyof MemberInput) => !opts.partial || k in input;

  if (has('displayName')) {
    const v = text(input.displayName);
    if (!v) e.displayName = { es: 'Escriba el nombre.', en: 'Enter the name.' };
    else if (v.length < MEMBER_LIMITS.nameMin) e.displayName = { es: 'El nombre es muy corto (mínimo 2 letras).', en: 'The name is too short (at least 2 letters).' };
    else if (v.length > MEMBER_LIMITS.name) e.displayName = { es: `El nombre es muy largo (máximo ${MEMBER_LIMITS.name} caracteres).`, en: `The name is too long (at most ${MEMBER_LIMITS.name} characters).` };
    else if (!NAME_RE.test(v)) e.displayName = { es: 'Solo letras, espacios, punto, apóstrofo y guion. Sin números ni símbolos.', en: 'Letters, spaces, period, apostrophe and hyphen only. No numbers or symbols.' };
  }
  if (has('relationship')) {
    const v = text(input.relationship);
    if (v.length > MEMBER_LIMITS.relationship) e.relationship = { es: `Máximo ${MEMBER_LIMITS.relationship} caracteres.`, en: `At most ${MEMBER_LIMITS.relationship} characters.` };
    else if (v && !NAME_RE.test(v)) e.relationship = { es: 'Solo letras y espacios, por ejemplo "hija" o "cuidadora".', en: 'Letters and spaces only, for example "daughter" or "caregiver".' };
  }
  if (has('email')) {
    const v = text(input.email);
    if (!v) e.email = { es: 'Escriba el correo: con él se invita y se entra a la app.', en: 'Enter the email: it is used to invite them and to sign in.' };
    else if (v.length > MEMBER_LIMITS.email) e.email = { es: 'El correo es muy largo.', en: 'The email is too long.' };
    else if (!EMAIL_RE.test(v)) e.email = { es: 'Escriba un correo válido, por ejemplo nombre@correo.com (uno solo).', en: 'Enter a valid email, for example name@mail.com (just one).' };
  }
  if (has('phoneE164')) {
    const v = normalizePhone(text(input.phoneE164));
    if (v && !PHONE_RE.test(v)) e.phoneE164 = { es: 'Escriba el teléfono con + y el código del país, por ejemplo +525512345678.', en: 'Enter the phone with + and the country code, for example +525512345678.' };
  }
  if (input.role === 'CAREGIVER' || opts.partial) {
    const from = text(input.workFrom), to = text(input.workTo);
    if (has('workFrom') && from && !TIME_RE.test(from)) e.workFrom = { es: 'Hora no válida.', en: 'Invalid time.' };
    else if (has('workTo') && to && !TIME_RE.test(to)) e.workTo = { es: 'Hora no válida.', en: 'Invalid time.' };
    else if (!!from !== !!to && (has('workFrom') || has('workTo'))) {
      const bad: Bilingual = { es: 'Escriba las dos horas (llega y se va), o ninguna.', en: 'Enter both times (arrives and leaves), or neither.' };
      if (!from) e.workFrom = bad; else e.workTo = bad;
    } else if (from && to && minutesOf(to) <= minutesOf(from)) e.workTo = { es: 'La hora en que se va debe ser después de la hora en que llega.', en: 'The leaving time must be after the arrival time.' };
  }
  return e;
}

/** El primer error, en español, para mensajes del servidor. */
/** Un miembro del equipo, lo mínimo para comparar correos. */
export type EmailMember = { id: string; displayName: string; email?: string | null; active?: boolean | null };
export const normalizeEmail = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/**
 * ¿Otro miembro del MISMO círculo ya usa ese correo? (sin importar mayúsculas ni espacios; `exceptId` es el que se edita).
 * Dos miembros con el mismo correo compartirían la misma cuenta: al desactivar a uno, el otro perdería el acceso, y los
 * avisos llegarían repetidos. En otro círculo sí se puede repetir (una persona que ayuda a dos familias).
 */
export function findDuplicateEmail(members: readonly EmailMember[], email: unknown, exceptId?: string | null): EmailMember | null {
  const e = normalizeEmail(email);
  if (!e) return null;
  return members.find((m) => m.id !== exceptId && normalizeEmail(m.email) === e) ?? null;
}

/** El mensaje para quien intenta repetir un correo: dice quién lo usa y qué hacer. */
export function duplicateEmailMessage(dup: EmailMember): Bilingual {
  return dup.active === false
    ? { es: `Ese correo ya es de ${dup.displayName}, que está inactivo en el equipo. Reactívelo en lugar de agregarlo otra vez.`, en: `That email already belongs to ${dup.displayName}, who is inactive on the team. Reactivate them instead of adding them again.` }
    : { es: `Ese correo ya lo usa ${dup.displayName} en el equipo. Cada persona necesita su propio correo.`, en: `That email is already used by ${dup.displayName} on the team. Each person needs their own email.` };
}

export function firstMemberError(e: MemberErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}

export const LIMIT_MESSAGE: Bilingual = {
  es: `Este círculo ya tiene ${MAX_ACTIVE_MEMBERS} miembros activos. Desactive a alguien para agregar a otro.`,
  en: `This circle already has ${MAX_ACTIVE_MEMBERS} active members. Deactivate someone to add another.`,
};
