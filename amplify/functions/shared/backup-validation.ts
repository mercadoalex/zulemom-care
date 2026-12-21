/**
 * Validación de una agencia o suplente de respaldo (BackupContact). Una sola fuente: la pantalla la usa antes de enviar y
 * circle-write (saveBackupContact) la repite al guardar.
 */
import { websiteUrl } from './coverage';
import type { Bilingual } from './member-validation';
import { contactPhoneE164 } from './phone-contact-validation';

export const BACKUP_LIMITS = { name: 80, nameMin: 2, email: 254, website: 200, notes: 200 } as const;
/** Agencias y suplentes por círculo. */
export const MAX_BACKUPS = 30;
export const BACKUPS_LIMIT_MESSAGE: Bilingual = {
  es: `Ya hay ${MAX_BACKUPS} agencias o suplentes. Quite alguno para agregar otro.`,
  en: `There are already ${MAX_BACKUPS} agencies or backups. Remove one to add another.`,
};
export type BackupField = 'name' | 'kind' | 'phone' | 'email' | 'website' | 'notes';
export type BackupErrors = Partial<Record<BackupField, Bilingual>>;
export type BackupInput = { name?: unknown; kind?: unknown; phone?: unknown; email?: unknown; website?: unknown; notes?: unknown };

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
/** Nombre de agencia: letras, números y signos comunes (por ejemplo "Cuidarte & Co. 24h"), sin < > { }. */
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&'’()/+-]*$/u;
const FREE_RE = /^[^<>{}]*$/;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function validateBackup(input: BackupInput, opts: { partial?: boolean } = {}): BackupErrors {
  const e: BackupErrors = {};
  const has = (k: keyof BackupInput) => !opts.partial || k in input;
  if (has('name')) {
    const v = text(input.name);
    if (!v) e.name = { es: 'Escriba el nombre.', en: 'Enter the name.' };
    else if (v.length < BACKUP_LIMITS.nameMin) e.name = { es: 'El nombre es muy corto (mínimo 2 caracteres).', en: 'The name is too short (at least 2 characters).' };
    else if (v.length > BACKUP_LIMITS.name) e.name = { es: `El nombre es muy largo (máximo ${BACKUP_LIMITS.name} caracteres).`, en: `The name is too long (at most ${BACKUP_LIMITS.name} characters).` };
    else if (!NAME_RE.test(v)) e.name = { es: 'Solo letras, números, espacios y . , & \' ( ) / + -', en: "Letters, numbers, spaces and . , & ' ( ) / + - only." };
  }
  if (has('kind') && input.kind !== 'AGENCIA' && input.kind !== 'PERSONA') e.kind = { es: 'Escoja si es una agencia o un suplente.', en: 'Choose agency or backup caregiver.' };
  const phone = text(input.phone);
  const email = text(input.email);
  if (has('phone') && phone && !contactPhoneE164(phone)) e.phone = { es: 'Escriba 10 dígitos (55 1234 5678) o el número con + y el código del país.', en: 'Enter 10 digits (55 1234 5678) or the number with + and the country code.' };
  if (has('email') && email) {
    if (email.length > BACKUP_LIMITS.email) e.email = { es: 'El correo es muy largo.', en: 'The email is too long.' };
    else if (!EMAIL_RE.test(email)) e.email = { es: 'Escriba un correo válido, por ejemplo agencia@correo.com (uno solo).', en: 'Enter a valid email, for example agency@mail.com (just one).' };
  }
  // Con teléfono y correo vacíos no hay cómo pedir el reemplazo. En una edición parcial solo se exige si vienen los dos campos.
  if ((!opts.partial || ('phone' in input && 'email' in input)) && !phone && !email) {
    const m = { es: 'Escriba un teléfono o un correo.', en: 'Enter a phone or an email.' };
    if (!e.phone) e.phone = m;
  }
  if (has('website')) {
    const v = text(input.website);
    if (v.length > BACKUP_LIMITS.website) e.website = { es: `Máximo ${BACKUP_LIMITS.website} caracteres.`, en: `At most ${BACKUP_LIMITS.website} characters.` };
    else if (v && !websiteUrl(v)) e.website = { es: 'Revise el sitio web, por ejemplo cuidarte.mx o https://cuidarte.mx.', en: 'Check the website, for example cuidarte.mx or https://cuidarte.mx.' };
  }
  if (has('notes')) {
    const v = text(input.notes);
    if (v.length > BACKUP_LIMITS.notes) e.notes = { es: `Máximo ${BACKUP_LIMITS.notes} caracteres.`, en: `At most ${BACKUP_LIMITS.notes} characters.` };
    else if (!FREE_RE.test(v)) e.notes = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  }
  return e;
}

export function firstBackupError(e: BackupErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
