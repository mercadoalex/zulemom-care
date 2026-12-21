/**
 * Validación de un libro sugerido para el estante de la persona. Una sola fuente: la pantalla la usa antes de enviar y
 * circle-write (saveBookSuggestion) la repite al guardar.
 */
import type { Bilingual } from './member-validation';

export const BOOK_LIMITS = { title: 120, titleMin: 2, author: 80, by: 60, byMin: 2, note: 200 } as const;
/** Libros sugeridos por persona. */
export const MAX_BOOK_SUGGESTIONS = 100;
export const BOOKS_LIMIT_MESSAGE: Bilingual = { es: `Ya hay ${MAX_BOOK_SUGGESTIONS} libros en el estante.`, en: `There are already ${MAX_BOOK_SUGGESTIONS} books on the shelf.` };
export type BookField = 'title' | 'author' | 'by' | 'time' | 'source' | 'note';
export type BookErrors = Partial<Record<BookField, Bilingual>>;
export type BookInput = { title?: unknown; author?: unknown; by?: unknown; time?: unknown; source?: unknown; note?: unknown };

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
/** Título y nota se dicen en voz alta ("Alexa, lee …"): sin < > { }. */
const FREE_RE = /^[^<>{}]*$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function validateBook(input: BookInput): BookErrors {
  const e: BookErrors = {};
  const title = text(input.title);
  if (!title) e.title = { es: 'Escriba el título.', en: 'Enter the title.' };
  else if (title.length < BOOK_LIMITS.titleMin) e.title = { es: 'El título es muy corto.', en: 'The title is too short.' };
  else if (title.length > BOOK_LIMITS.title) e.title = { es: `El título es muy largo (máximo ${BOOK_LIMITS.title}).`, en: `The title is too long (at most ${BOOK_LIMITS.title}).` };
  else if (!FREE_RE.test(title)) e.title = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  const author = text(input.author);
  if (author.length > BOOK_LIMITS.author) e.author = { es: `Máximo ${BOOK_LIMITS.author} caracteres.`, en: `At most ${BOOK_LIMITS.author} characters.` };
  else if (!FREE_RE.test(author)) e.author = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  const by = text(input.by);
  if (!by) e.by = { es: 'Escriba de parte de quién es.', en: 'Enter who it is from.' };
  else if (by.length < BOOK_LIMITS.byMin) e.by = { es: 'El nombre es muy corto (mínimo 2 letras).', en: 'The name is too short (at least 2 letters).' };
  else if (by.length > BOOK_LIMITS.by) e.by = { es: `El nombre es muy largo (máximo ${BOOK_LIMITS.by}).`, en: `The name is too long (at most ${BOOK_LIMITS.by}).` };
  else if (!NAME_RE.test(by)) e.by = { es: 'Solo letras, espacios, punto, apóstrofo y guion.', en: 'Letters, spaces, period, apostrophe and hyphen only.' };
  const time = text(input.time);
  if (time && !TIME_RE.test(time)) e.time = { es: 'Escriba la hora como HH:mm, por ejemplo 16:30.', en: 'Enter the time as HH:mm, for example 16:30.' };
  if (input.source !== 'AUDIBLE' && input.source !== 'FREE') e.source = { es: 'Escoja el origen del libro.', en: 'Choose where the book is from.' };
  const note = text(input.note);
  if (note.length > BOOK_LIMITS.note) e.note = { es: `Máximo ${BOOK_LIMITS.note} caracteres.`, en: `At most ${BOOK_LIMITS.note} characters.` };
  else if (!FREE_RE.test(note)) e.note = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  return e;
}

export function firstBookError(e: BookErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
