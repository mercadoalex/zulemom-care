/**
 * Validación de una medicina. Una sola fuente: la pantalla la usa antes de enviar y circle-write la repite al guardar.
 */
import type { Bilingual } from './member-validation';

export const MED_LIMITS = { name: 100, nameMin: 2, dose: 40, instructions: 200, purpose: 80, times: 12 } as const;
export type MedField = 'name' | 'dose' | 'instructions' | 'purpose' | 'schedule';
export type MedErrors = Partial<Record<MedField, Bilingual>>;
export type MedInput = { name?: unknown; dose?: unknown; instructions?: unknown; purpose?: unknown; schedule?: unknown };

/** Nombre: letras, números, espacios y . , ( ) / + % ' - (por ejemplo "Insulina NPH (humana) 100 UI/ml"). */
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,()/+%'’-]*$/u;
const DOSE_RE = /^[\p{L}\p{M}\p{N} .,/%+-]+$/u;
const PURPOSE_RE = /^[\p{L}\p{M} .,'’-]+$/u;
/** Indicaciones: texto libre, pero sin < > ni { } (nunca van a ser marcas). */
const FREE_RE = /^[^<>{}]*$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function validateMedication(input: MedInput, opts: { partial?: boolean } = {}): MedErrors {
  const e: MedErrors = {};
  const has = (k: keyof MedInput) => !opts.partial || k in input;
  if (has('name')) {
    const v = text(input.name);
    if (!v) e.name = { es: 'Escriba el nombre de la medicina.', en: 'Enter the name of the medication.' };
    else if (v.length < MED_LIMITS.nameMin) e.name = { es: 'El nombre es muy corto (mínimo 2 caracteres).', en: 'The name is too short (at least 2 characters).' };
    else if (v.length > MED_LIMITS.name) e.name = { es: `El nombre es muy largo (máximo ${MED_LIMITS.name}).`, en: `The name is too long (at most ${MED_LIMITS.name}).` };
    else if (!NAME_RE.test(v)) e.name = { es: 'Solo letras, números, espacios y . , ( ) / + % - sin símbolos raros.', en: 'Letters, numbers, spaces and . , ( ) / + % - only.' };
  }
  if (has('dose')) {
    const v = text(input.dose);
    if (v.length > MED_LIMITS.dose) e.dose = { es: `Máximo ${MED_LIMITS.dose} caracteres.`, en: `At most ${MED_LIMITS.dose} characters.` };
    else if (v && !DOSE_RE.test(v)) e.dose = { es: 'Solo letras, números y . , / % + - (por ejemplo "50 mg" o "2 tabletas").', en: 'Letters, numbers and . , / % + - only (for example "50 mg" or "2 tablets").' };
  }
  if (has('instructions')) {
    const v = text(input.instructions);
    if (v.length > MED_LIMITS.instructions) e.instructions = { es: `Máximo ${MED_LIMITS.instructions} caracteres.`, en: `At most ${MED_LIMITS.instructions} characters.` };
    else if (!FREE_RE.test(v)) e.instructions = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  }
  if (has('purpose')) {
    const v = text(input.purpose);
    if (v.length > MED_LIMITS.purpose) e.purpose = { es: `Máximo ${MED_LIMITS.purpose} caracteres.`, en: `At most ${MED_LIMITS.purpose} characters.` };
    else if (v && !PURPOSE_RE.test(v)) e.purpose = { es: 'Solo letras y espacios, por ejemplo "la presión".', en: 'Letters and spaces only, for example "blood pressure".' };
  }
  if (has('schedule') && input.schedule !== undefined && input.schedule !== null) {
    const list = Array.isArray(input.schedule) ? (input.schedule as unknown[]).map((x) => (typeof x === 'string' ? x : '')) : [];
    if (list.length > MED_LIMITS.times) e.schedule = { es: `Máximo ${MED_LIMITS.times} horas.`, en: `At most ${MED_LIMITS.times} times.` };
    else if (list.some((x) => !TIME_RE.test(x))) e.schedule = { es: 'Hay una hora vacía o no válida: escríbala (HH:mm) o quite ese campo.', en: 'A time is empty or invalid: enter it (HH:mm) or remove that field.' };
    else if (new Set(list).size !== list.length) e.schedule = { es: 'Hay horas repetidas.', en: 'Some times are repeated.' };
  }
  return e;
}

export function firstMedError(e: MedErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
