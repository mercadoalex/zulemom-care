/**
 * Validación de un libro sugerido para el librero de la persona. Una sola fuente: la pantalla la usa antes de enviar y
 * circle-write (saveBookSuggestion) la repite al guardar.
 */
import type { Bilingual } from './member-validation';
import { mentionsAlexa } from './alexa-command';

export const BOOK_LIMITS = { title: 120, titleMin: 2, author: 80, by: 60, byMin: 2, note: 200, description: 400, url: 300 } as const;
/** Libros sugeridos por persona. */
export const MAX_BOOK_SUGGESTIONS = 100;
export const BOOKS_LIMIT_MESSAGE: Bilingual = { es: `Ya hay ${MAX_BOOK_SUGGESTIONS} libros en el librero.`, en: `There are already ${MAX_BOOK_SUGGESTIONS} books on the shelf.` };
export type BookField = 'title' | 'author' | 'by' | 'time' | 'source' | 'note' | 'description' | 'url' | 'owned';
export type BookErrors = Partial<Record<BookField, Bilingual>>;
export type BookInput = { title?: unknown; author?: unknown; by?: unknown; time?: unknown; source?: unknown; note?: unknown; description?: unknown; url?: unknown; owned?: unknown };

/** Enlaces permitidos: solo https y solo las tiendas de Audible y Amazon (el enlace se abre desde la pantalla de la familia). */
const URL_HOST_RE = /(^|\.)(audible\.(com|ca|co\.uk|com\.au|de|fr|it|es|co\.jp|in|com\.br)|amazon\.(com|com\.mx|ca|co\.uk|de|fr|it|es|co\.jp|in|com\.br|com\.au))$/i;

/** null si el enlace es válido (o está vacío: es opcional). */
export function bookUrlError(raw: string): Bilingual | null {
  const v = raw.trim();
  if (!v) return null;
  if (v.length > BOOK_LIMITS.url) return { es: `El enlace es muy largo (máximo ${BOOK_LIMITS.url}).`, en: `The link is too long (at most ${BOOK_LIMITS.url}).` };
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return { es: 'Pegue el enlace completo, empieza con https://', en: 'Paste the full link; it starts with https://' };
  }
  if (u.protocol !== 'https:' || u.username || u.password || !URL_HOST_RE.test(u.hostname)) {
    return { es: 'Solo se aceptan enlaces https de Audible o Amazon.', en: 'Only https links from Audible or Amazon are accepted.' };
  }
  return null;
}

/** Lo que se le dice a Alexa para empezar el libro. Audible: "reproduce … de Audible" (probado en un Echo); libre: "lee …". */
export const bookPhrase = (source: string | null | undefined, title: string) => (source === 'AUDIBLE' ? `Alexa, reproduce ${title} de Audible` : `Alexa, lee ${title}`);

/** Descripción corta para decirla en voz alta: la completa si cabe; si no, la primera frase si cabe; si no, nada. */
export function spokenDescription(desc: string | null | undefined, max = 160): string {
  const d = (desc ?? '').replace(/\s+/g, ' ').trim();
  if (!d) return '';
  if (d.length <= max) return d;
  const first = d.match(/^.+?[.!?](\s|$)/)?.[0].trim() ?? '';
  return first && first.length <= max ? first : '';
}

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
  else if (input.source === 'AUDIBLE' && mentionsAlexa(title)) e.title = { es: 'El título no puede contener la palabra «Alexa»: la tableta lo dice en voz alta y el Echo lo tomaría como una orden. Escríbalo sin esa palabra.', en: 'The title cannot contain the word “Alexa”: the tablet says it out loud and the Echo would take it as a command. Write it without that word.' };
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
  const description = text(input.description);
  if (description.length > BOOK_LIMITS.description) e.description = { es: `Máximo ${BOOK_LIMITS.description} caracteres.`, en: `At most ${BOOK_LIMITS.description} characters.` };
  else if (!FREE_RE.test(description)) e.description = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  // Audible: la familia confirma que el libro ya está en su biblioteca (comprado o incluido en su plan activo). No se puede comprobar desde aquí.
  if (input.source === 'AUDIBLE' && input.owned !== true) e.owned = { es: 'Confirme que el libro ya está en su biblioteca de Audible.', en: 'Confirm that the book is already in your Audible library.' };
  const urlErr = bookUrlError(text(input.url));
  if (urlErr) e.url = urlErr;
  return e;
}

export function firstBookError(e: BookErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
