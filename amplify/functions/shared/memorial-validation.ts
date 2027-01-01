/** Validación del memorial: la usan la pantalla (antes de enviar) y la Lambda (al guardar). */
import type { Bilingual } from './member-validation';

export const MEMORIAL_LIMITS = { message: 1500, tribute: 500, tributes: 30, photos: 12, name: 80, fullName: 120 } as const;
export type MemorialField = 'deathDate' | 'message' | 'photos' | 'tribute' | 'name' | 'fullName' | 'birthYear';
export type MemorialErrors = Partial<Record<MemorialField, Bilingual>>;
const FREE_RE = /^[^<>{}]*$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Clave de una foto del memorial: `memorials/<circleId>/<uuid>.jpg` (la copia que hace el servidor). */
export const isMemorialKey = (key: string, circleId?: string) =>
  /^memorials\/[^/]+\/[^/]+\.jpg$/.test(key) && !key.includes('..') && (!circleId || key.split('/')[1] === circleId);

export function validateMemorial(input: { deathDate?: unknown; message?: unknown; photoCount?: number; birthYear?: number | null }, today: Date = new Date()): MemorialErrors {
  const e: MemorialErrors = {};
  const d = typeof input.deathDate === 'string' ? input.deathDate.trim() : '';
  if (d) {
    const t = new Date(`${d}T00:00:00Z`);
    if (!DATE_RE.test(d) || Number.isNaN(t.getTime())) e.deathDate = { es: 'Escriba una fecha válida.', en: 'Enter a valid date.' };
    else if (t.getTime() > today.getTime() + 86_400_000) e.deathDate = { es: 'La fecha no puede ser futura.', en: 'The date cannot be in the future.' };
    else if (input.birthYear && t.getUTCFullYear() < input.birthYear) e.deathDate = { es: 'La fecha es anterior a su nacimiento.', en: 'The date is before her birth.' };
  }
  const m = typeof input.message === 'string' ? input.message.trim() : '';
  if (m.length > MEMORIAL_LIMITS.message) e.message = { es: `Máximo ${MEMORIAL_LIMITS.message} caracteres.`, en: `At most ${MEMORIAL_LIMITS.message} characters.` };
  else if (!FREE_RE.test(m)) e.message = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  if ((input.photoCount ?? 0) > MEMORIAL_LIMITS.photos) e.photos = { es: `Elija hasta ${MEMORIAL_LIMITS.photos} fotos.`, en: `Choose up to ${MEMORIAL_LIMITS.photos} photos.` };
  return e;
}

export function validateTribute(text: unknown): Bilingual | null {
  const v = typeof text === 'string' ? text.trim() : '';
  if (!v) return { es: 'Escriba su mensaje.', en: 'Write your message.' };
  if (v.length > MEMORIAL_LIMITS.tribute) return { es: `Máximo ${MEMORIAL_LIMITS.tribute} caracteres.`, en: `At most ${MEMORIAL_LIMITS.tribute} characters.` };
  if (!FREE_RE.test(v)) return { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  return null;
}

export const firstMemorialError = (e: MemorialErrors): string | null => Object.values(e)[0]?.es ?? null;

/** Al editar un memorial ya creado: además de la fecha, el mensaje y las fotos, el nombre, el nombre completo y el año de nacimiento. */
export function validateMemorialEdit(
  input: { name?: unknown; fullName?: unknown; birthYear?: unknown; deathDate?: unknown; message?: unknown; photoCount?: number },
  today: Date = new Date(),
): MemorialErrors {
  const by = input.birthYear === null || input.birthYear === undefined || input.birthYear === '' ? null : Number(input.birthYear);
  const e = validateMemorial({ deathDate: input.deathDate, message: input.message, photoCount: input.photoCount, birthYear: by && Number.isInteger(by) ? by : null }, today);
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) e.name = { es: 'Escriba el nombre.', en: 'Enter the name.' };
  else if (name.length > MEMORIAL_LIMITS.name) e.name = { es: `Máximo ${MEMORIAL_LIMITS.name} caracteres.`, en: `At most ${MEMORIAL_LIMITS.name} characters.` };
  else if (!FREE_RE.test(name)) e.name = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  const full = typeof input.fullName === 'string' ? input.fullName.trim() : '';
  if (full.length > MEMORIAL_LIMITS.fullName) e.fullName = { es: `Máximo ${MEMORIAL_LIMITS.fullName} caracteres.`, en: `At most ${MEMORIAL_LIMITS.fullName} characters.` };
  else if (!FREE_RE.test(full)) e.fullName = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  if (by !== null && (!Number.isInteger(by) || by < 1850 || by > today.getUTCFullYear())) e.birthYear = { es: 'Escriba un año válido (cuatro cifras).', en: 'Enter a valid year (four digits).' };
  return e;
}

/** Firma opcional de una vela (como dar el pésame): nombre y desde dónde. Solo la ve la familia. */
export const CANDLE_LIMITS = { name: 60, place: 60 } as const;
/** Quita caracteres de control y de formato (p. ej. marcas bidireccionales) de la firma de una vela. */
export const cleanCandleText = (v: unknown) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '');
export function validateCandleSign(name: unknown, place: unknown): Bilingual | null {
  for (const [v, max, what] of [[name, CANDLE_LIMITS.name, ['El nombre', 'The name']], [place, CANDLE_LIMITS.place, ['El lugar', 'The place']]] as const) {
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') return { es: 'No se pudo encender la vela.', en: 'Could not light the candle.' };
    const x = v.trim();
    if (x.length > max) return { es: `${what[0]} es muy largo (máximo ${max} caracteres).`, en: `${what[1]} is too long (at most ${max} characters).` };
    if (!FREE_RE.test(x)) return { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  }
  return null;
}
