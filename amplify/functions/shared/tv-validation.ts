/**
 * Validación de una rutina de tele (frase de Alexa). Una sola fuente: la pantalla la usa antes de enviar y circle-write
 * (saveTvRoutine) la repite al guardar.
 */
import type { Bilingual } from './member-validation';

export const TV_LIMITS = { phrase: 100, phraseMin: 3, description: 160, days: 7 } as const;
/** Rutinas por persona. */
export const MAX_TV_ROUTINES = 30;
export const TV_LIMIT_MESSAGE: Bilingual = { es: `Ya hay ${MAX_TV_ROUTINES} rutinas. Quite alguna para agregar otra.`, en: `There are already ${MAX_TV_ROUTINES} routines. Remove one to add another.` };
export const TV_CATEGORIES = ['NEWS', 'NOVELA', 'MUSIC', 'MOVIE', 'OTHER'] as const;
export type TvField = 'phrase' | 'description' | 'category' | 'time' | 'days';
export type TvErrors = Partial<Record<TvField, Bilingual>>;
export type TvInput = { phrase?: unknown; description?: unknown; category?: unknown; time?: unknown; days?: unknown };

const FREE_RE = /^[^<>{}]*$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function validateTvRoutine(input: TvInput, opts: { partial?: boolean } = {}): TvErrors {
  const e: TvErrors = {};
  const has = (k: keyof TvInput) => !opts.partial || k in input;
  if (has('phrase')) {
    const v = text(input.phrase).replace(/^alexa[, ]+/i, '').trim();
    if (!v) e.phrase = { es: 'Escriba la frase, por ejemplo "quiero ver las noticias".', en: 'Enter the phrase, for example "quiero ver las noticias".' };
    else if (v.length < TV_LIMITS.phraseMin) e.phrase = { es: 'La frase es muy corta.', en: 'The phrase is too short.' };
    else if (text(input.phrase).length > TV_LIMITS.phrase) e.phrase = { es: `La frase es muy larga (máximo ${TV_LIMITS.phrase}).`, en: `The phrase is too long (at most ${TV_LIMITS.phrase}).` };
    else if (!FREE_RE.test(v)) e.phrase = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  }
  if (has('description')) {
    const v = text(input.description);
    if (v.length > TV_LIMITS.description) e.description = { es: `Máximo ${TV_LIMITS.description} caracteres.`, en: `At most ${TV_LIMITS.description} characters.` };
    else if (!FREE_RE.test(v)) e.description = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  }
  if (has('category') && !(TV_CATEGORIES as readonly unknown[]).includes(input.category)) e.category = { es: 'Escoja el tipo de programa.', en: 'Choose the type of show.' };
  if (has('time')) {
    const v = text(input.time);
    if (v && !TIME_RE.test(v)) e.time = { es: 'Escriba la hora como HH:mm, por ejemplo 19:00.', en: 'Enter the time as HH:mm, for example 19:00.' };
  }
  if (has('days') && input.days !== undefined && input.days !== null) {
    const d = input.days;
    if (!Array.isArray(d) || d.length > TV_LIMITS.days || d.some((x) => !Number.isInteger(x) || x < 0 || x > 6) || new Set(d).size !== d.length) e.days = { es: 'Los días no son válidos.', en: 'The days are not valid.' };
  }
  return e;
}

export function firstTvError(e: TvErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
