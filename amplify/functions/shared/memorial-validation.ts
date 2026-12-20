/** Validación del memorial: la usan la pantalla (antes de enviar) y la Lambda (al guardar). */
import type { Bilingual } from './member-validation';

export const MEMORIAL_LIMITS = { message: 1500, tribute: 500, tributes: 30, photos: 12 } as const;
export type MemorialField = 'deathDate' | 'message' | 'photos' | 'tribute';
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
