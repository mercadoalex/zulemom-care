/**
 * Validación de una noticia o cumpleaños para Zulemom. Una sola fuente: la pantalla la usa antes de enviar y
 * circle-write (saveNews) la repite al guardar.
 */
import type { Bilingual } from './member-validation';

export const NEWS_LIMITS = { text: 300, name: 60 } as const;
export type NewsField = 'name' | 'text' | 'startDate' | 'endDate';
export type NewsErrors = Partial<Record<NewsField, Bilingual>>;
export type NewsKind = 'CUMPLEANOS' | 'NOTICIA';
export type NewsInput = { kind?: unknown; name?: unknown; text?: unknown; startDate?: unknown; endDate?: unknown };

const NAME_RE = /^[\p{L}][\p{L}\p{M} .'’-]*$/u;
/** El texto se dice en voz alta tal cual: sin < > ni { } (nunca van a ser marcas). */
const FREE_RE = /^[^<>{}]*$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** ¿Es una fecha real "YYYY-MM-DD"? (rechaza 2026-02-31). */
export function isRealDate(v: string): boolean {
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) && Number(m[1]) >= 1900 && Number(m[1]) <= 2100;
}

export function validateNews(input: NewsInput): NewsErrors {
  const e: NewsErrors = {};
  const kind = input.kind === 'CUMPLEANOS' ? 'CUMPLEANOS' : input.kind === 'NOTICIA' ? 'NOTICIA' : null;
  if (!kind) {
    e.text = { es: 'Falta decir si es un cumpleaños o una noticia.', en: 'Say whether it is a birthday or a news item.' };
    return e;
  }
  if (kind === 'CUMPLEANOS') {
    const n = text(input.name);
    if (!n) e.name = { es: 'Escriba quién cumple años.', en: 'Enter whose birthday it is.' };
    else if (n.length > NEWS_LIMITS.name) e.name = { es: `El nombre es muy largo (máximo ${NEWS_LIMITS.name}).`, en: `The name is too long (at most ${NEWS_LIMITS.name}).` };
    else if (!NAME_RE.test(n)) e.name = { es: 'Solo letras, espacios y . \' -', en: "Letters, spaces and . ' - only." };
  }
  const t = text(input.text);
  if (!t) e.text = { es: 'Escriba lo que quiere que le digan.', en: 'Write what she should be told.' };
  else if (t.length > NEWS_LIMITS.text) e.text = { es: `Máximo ${NEWS_LIMITS.text} caracteres.`, en: `At most ${NEWS_LIMITS.text} characters.` };
  else if (!FREE_RE.test(t)) e.text = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };

  const start = text(input.startDate);
  if (!start) e.startDate = { es: 'Escoja la fecha.', en: 'Pick the date.' };
  else if (!isRealDate(start)) e.startDate = { es: 'La fecha no es válida.', en: 'The date is not valid.' };

  const end = text(input.endDate);
  if (end) {
    if (kind === 'CUMPLEANOS') e.endDate = { es: 'Un cumpleaños no lleva último día.', en: 'A birthday has no last day.' };
    else if (!isRealDate(end)) e.endDate = { es: 'La fecha no es válida.', en: 'The date is not valid.' };
    else if (!e.startDate && end < start) e.endDate = { es: 'El último día no puede ser antes del primero.', en: 'The last day cannot be before the first one.' };
  }
  return e;
}

export function firstNewsError(e: NewsErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
