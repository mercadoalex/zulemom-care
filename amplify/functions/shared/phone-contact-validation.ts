/**
 * Validación de un contacto del teléfono de la persona (quien puede llamarle a la tableta). Una sola fuente: la pantalla
 * la usa antes de enviar y circle-write (savePhoneContact) la repite al guardar.
 */
import type { Bilingual } from './member-validation';
import { toE164Mx } from './phone';

export const CONTACT_LIMITS = { name: 80, nameMin: 2, relationship: 40 } as const;
/** Contactos por persona. */
export const MAX_PHONE_CONTACTS = 40;
export const CONTACTS_LIMIT_MESSAGE: Bilingual = {
  es: `Ya hay ${MAX_PHONE_CONTACTS} contactos. Quite alguno para agregar otro.`,
  en: `There are already ${MAX_PHONE_CONTACTS} contacts. Remove one to add another.`,
};
export type ContactField = 'name' | 'relationship' | 'phone';
export type ContactErrors = Partial<Record<ContactField, Bilingual>>;
export type ContactInput = { name?: unknown; relationship?: unknown; phone?: unknown };

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
/** Lo que se acepta al escribir un teléfono: dígitos, + y separadores comunes. */
const PHONE_CHARS_RE = /^[+\d\s().-]+$/;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** El teléfono en E.164 ("55 1234 5678" → "+525512345678"), o '' si no se entiende. */
export function contactPhoneE164(raw: unknown): string {
  const v = text(raw);
  if (!v || !PHONE_CHARS_RE.test(v)) return '';
  const e = toE164Mx(v);
  return PHONE_RE.test(e) ? e : '';
}

export function validatePhoneContact(input: ContactInput, opts: { partial?: boolean } = {}): ContactErrors {
  const e: ContactErrors = {};
  const has = (k: keyof ContactInput) => !opts.partial || k in input;
  if (has('name')) {
    const v = text(input.name);
    if (!v) e.name = { es: 'Escriba el nombre.', en: 'Enter the name.' };
    else if (v.length < CONTACT_LIMITS.nameMin) e.name = { es: 'El nombre es muy corto (mínimo 2 letras).', en: 'The name is too short (at least 2 letters).' };
    else if (v.length > CONTACT_LIMITS.name) e.name = { es: `El nombre es muy largo (máximo ${CONTACT_LIMITS.name} caracteres).`, en: `The name is too long (at most ${CONTACT_LIMITS.name} characters).` };
    else if (!NAME_RE.test(v)) e.name = { es: 'Solo letras, espacios, punto, apóstrofo y guion. Sin números ni símbolos.', en: 'Letters, spaces, period, apostrophe and hyphen only. No numbers or symbols.' };
  }
  if (has('relationship')) {
    const v = text(input.relationship);
    if (v.length > CONTACT_LIMITS.relationship) e.relationship = { es: `Máximo ${CONTACT_LIMITS.relationship} caracteres.`, en: `At most ${CONTACT_LIMITS.relationship} characters.` };
    else if (v && !NAME_RE.test(v)) e.relationship = { es: 'Solo letras y espacios, por ejemplo "hijo" o "vecina".', en: 'Letters and spaces only, for example "son" or "neighbor".' };
  }
  if (has('phone')) {
    const v = text(input.phone);
    if (!v) e.phone = { es: 'Escriba el teléfono.', en: 'Enter the phone number.' };
    else if (!PHONE_CHARS_RE.test(v)) e.phone = { es: 'Solo números, y el + si lleva código de país.', en: 'Digits only, and + if it has a country code.' };
    else if (!contactPhoneE164(v)) e.phone = { es: 'Escriba 10 dígitos (55 1234 5678) o el número con + y el código del país.', en: 'Enter 10 digits (55 1234 5678) or the number with + and the country code.' };
  }
  return e;
}

export function firstContactError(e: ContactErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
