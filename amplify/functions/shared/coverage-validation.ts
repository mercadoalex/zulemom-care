/**
 * Validación de una anotación de cobertura (la cuidadora descansa o falta, quién la cubre, o "por definir"). Una sola
 * fuente: la pantalla la usa antes de enviar y circle-write (saveCoverage) la repite al guardar.
 */
import type { Bilingual } from './member-validation';
import { isRealDate } from './news-validation';

export const COVERAGE_LIMITS = { who: 60, whoMin: 2, daysBack: 30, daysAhead: 220 } as const;
export const COVERAGE_KINDS = ['DESCANSO', 'CUBRE', 'PENDIENTE'] as const;
export type CoverageField = 'date' | 'kind' | 'who';
export type CoverageErrors = Partial<Record<CoverageField, Bilingual>>;
export type CoverageInput = { date?: unknown; kind?: unknown; who?: unknown };

/** Nombre que se muestra: letras, números, espacios y . , & ' ( ) / + - ("Agencia Cuidarte 24h"). */
const WHO_RE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&'’()/+-]*$/u;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

const dayMs = (ymd: string) => Date.parse(`${ymd}T12:00:00Z`);

/** `today`: "YYYY-MM-DD" de hoy en America/Mexico_City. Solo se anota de 30 días atrás a ~7 meses adelante. */
export function validateCoverage(input: CoverageInput, today: string): CoverageErrors {
  const e: CoverageErrors = {};
  const date = text(input.date);
  if (!date) e.date = { es: 'Escoja el día.', en: 'Pick the day.' };
  else if (!isRealDate(date)) e.date = { es: 'La fecha no es válida.', en: 'The date is not valid.' };
  else {
    const diff = Math.round((dayMs(date) - dayMs(today)) / 86_400_000);
    if (diff < -COVERAGE_LIMITS.daysBack) e.date = { es: `Solo se puede anotar hasta ${COVERAGE_LIMITS.daysBack} días atrás.`, en: `You can only log up to ${COVERAGE_LIMITS.daysBack} days back.` };
    else if (diff > COVERAGE_LIMITS.daysAhead) e.date = { es: 'Ese día queda muy lejos: planee hasta unos 7 meses adelante.', en: 'That day is too far ahead: plan up to about 7 months.' };
  }
  if (!(COVERAGE_KINDS as readonly unknown[]).includes(input.kind)) e.kind = { es: 'Escoja qué pasó ese día.', en: 'Choose what happens that day.' };
  const who = text(input.who);
  if (!who) e.who = { es: 'Escriba el nombre.', en: 'Enter the name.' };
  else if (who.length < COVERAGE_LIMITS.whoMin) e.who = { es: 'El nombre es muy corto (mínimo 2 caracteres).', en: 'The name is too short (at least 2 characters).' };
  else if (who.length > COVERAGE_LIMITS.who) e.who = { es: `El nombre es muy largo (máximo ${COVERAGE_LIMITS.who}).`, en: `The name is too long (at most ${COVERAGE_LIMITS.who}).` };
  else if (!WHO_RE.test(who)) e.who = { es: "Solo letras, números, espacios y . , & ' ( ) / + -", en: "Letters, numbers, spaces and . , & ' ( ) / + - only." };
  return e;
}

export function firstCoverageError(e: CoverageErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
