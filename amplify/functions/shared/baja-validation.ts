/** El texto opcional de "Otro motivo" al dar de baja a una persona. Lo usan la pantalla y removeElder (el servidor lo repite). */
import type { Bilingual } from './member-validation';

export const BAJA_NOTE_MAX = 250;
const FREE_RE = /^[^<>{}]*$/;

/** null si el texto es válido (o está vacío: es opcional). */
export function bajaNoteError(raw: unknown): Bilingual | null {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (!v) return null;
  if (v.length > BAJA_NOTE_MAX) return { es: `Máximo ${BAJA_NOTE_MAX} caracteres.`, en: `At most ${BAJA_NOTE_MAX} characters.` };
  if (!FREE_RE.test(v)) return { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  return null;
}
