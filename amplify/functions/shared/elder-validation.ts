/**
 * Validación de los datos de la persona que se cuida (registro y Datos de la persona). Una sola fuente: la pantalla la
 * usa antes de enviar y circle-write la repite al guardar.
 */
import type { Bilingual } from './member-validation';
import { DEFAULT_BP, validateLimits } from './vitals';

export const ELDER_LIMITS = { name: 100, nameMin: 2, displayName: 24, fullName: 100, text: 300, doctorName: 100, notes: 2000, contacts: 20, relationship: 40 } as const;
/** Personas que cuida un mismo círculo. Cada una suma medicinas, tableta, Alexa y revisiones cada 15 minutos. */
export const MAX_ELDERS_PER_CIRCLE = 3;
export const ELDERS_LIMIT_MESSAGE: Bilingual = {
  es: `Este círculo ya cuida a ${MAX_ELDERS_PER_CIRCLE} personas, que es el máximo. Quite a una para agregar a otra.`,
  en: `This circle already cares for ${MAX_ELDERS_PER_CIRCLE} people, which is the maximum. Remove one to add another.`,
};
export type ElderField = 'name' | 'displayName' | 'fullName' | 'birthYear' | 'healthConditions' | 'allergies' | 'doctorName' | 'doctorPhone' | 'notes' | 'contacts' | 'bp';
export type ElderErrors = Partial<Record<ElderField, Bilingual>>;
export type ContactInput = { name?: unknown; phone?: unknown; relationship?: unknown };
export type ElderInput = {
  name?: unknown; displayName?: unknown; fullName?: unknown; birthYear?: unknown; healthConditions?: unknown; allergies?: unknown;
  doctorName?: unknown; doctorPhone?: unknown; notes?: unknown; contacts?: unknown;
  bpHighSystolic?: unknown; bpHighDiastolic?: unknown; bpLowSystolic?: unknown; bpLowDiastolic?: unknown;
};

/** Letras, espacios, punto, apóstrofo, guion y comillas (un apodo: María de la Luz "Zulemom" Mercado). */
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’"“”«»-]*$/u;
const FREE_RE = /^[^<>{}]*$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const phone = (v: unknown) => text(v).replace(/[\s().-]/g, '');
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

const tooLong = (n: number): Bilingual => ({ es: `Máximo ${n} caracteres.`, en: `At most ${n} characters.` });
const badName: Bilingual = { es: 'Solo letras, espacios, punto, apóstrofo, guion y comillas. Sin números ni otros símbolos.', en: 'Letters, spaces, period, apostrophe, hyphen and quotes only. No numbers or other symbols.' };
const badFree: Bilingual = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
const badPhone: Bilingual = { es: 'Escriba el teléfono con + y el código del país, por ejemplo +525512345678.', en: 'Enter the phone with + and the country code, for example +525512345678.' };

export function validateElder(input: ElderInput, opts: { partial?: boolean; nowYear?: number } = {}): ElderErrors {
  const e: ElderErrors = {};
  const has = (k: keyof ElderInput) => !opts.partial || k in input;
  const year = opts.nowYear ?? new Date().getFullYear();

  if (has('name')) {
    const v = text(input.name);
    if (!v) e.name = { es: 'Escriba el nombre de la persona.', en: "Enter the person's name." };
    else if (v.length < ELDER_LIMITS.nameMin) e.name = { es: 'El nombre es muy corto (mínimo 2 letras).', en: 'The name is too short (at least 2 letters).' };
    else if (v.length > ELDER_LIMITS.name) e.name = tooLong(ELDER_LIMITS.name);
    else if (!NAME_RE.test(v)) e.name = badName;
  }
  if (has('displayName')) {
    const v = text(input.displayName);
    // En el registro se puede dejar vacío (se usa el nombre); en Datos de la persona es obligatorio.
    if (opts.partial && !v) e.displayName = { es: 'Escriba cómo la llamamos.', en: 'Enter what we call her.' };
    else if (v.length > ELDER_LIMITS.displayName) e.displayName = tooLong(ELDER_LIMITS.displayName);
    else if (v && !NAME_RE.test(v)) e.displayName = badName;
  }
  if (has('fullName')) {
    const v = text(input.fullName);
    if (v.length > ELDER_LIMITS.fullName) e.fullName = tooLong(ELDER_LIMITS.fullName);
    else if (v && !NAME_RE.test(v)) e.fullName = badName;
  }
  if (has('birthYear')) {
    const raw = input.birthYear;
    if (raw !== null && raw !== undefined && raw !== '') {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < year - 120 || n > year) e.birthYear = { es: `Escriba un año entre ${year - 120} y ${year}, por ejemplo 1940.`, en: `Enter a year between ${year - 120} and ${year}, for example 1940.` };
    }
  }
  for (const k of ['healthConditions', 'allergies'] as const) {
    if (!has(k)) continue;
    const v = text(input[k]);
    if (v.length > ELDER_LIMITS.text) e[k] = tooLong(ELDER_LIMITS.text);
    else if (!FREE_RE.test(v)) e[k] = badFree;
  }
  if (has('doctorName')) {
    const v = text(input.doctorName);
    if (v.length > ELDER_LIMITS.doctorName) e.doctorName = tooLong(ELDER_LIMITS.doctorName);
    else if (v && !NAME_RE.test(v)) e.doctorName = badName;
  }
  if (has('doctorPhone')) {
    const v = phone(input.doctorPhone);
    if (v && !PHONE_RE.test(v)) e.doctorPhone = badPhone;
  }
  if (has('notes')) {
    const v = text(input.notes);
    if (v.length > ELDER_LIMITS.notes) e.notes = tooLong(ELDER_LIMITS.notes);
    else if (!FREE_RE.test(v)) e.notes = badFree;
  }
  if (has('contacts') && Array.isArray(input.contacts)) {
    const list = input.contacts as ContactInput[];
    const used = list.filter((c) => text(c?.name) || phone(c?.phone) || text(c?.relationship));
    if (used.length > ELDER_LIMITS.contacts) e.contacts = { es: `Máximo ${ELDER_LIMITS.contacts} contactos.`, en: `At most ${ELDER_LIMITS.contacts} contacts.` };
    else {
      for (const [i, c] of used.entries()) {
        const n = text(c.name), p = phone(c.phone), r = text(c.relationship);
        const who = { es: `Contacto ${i + 1}: `, en: `Contact ${i + 1}: ` };
        const fail = (es: string, en: string) => (e.contacts ??= { es: who.es + es, en: who.en + en });
        if (!n) fail('falta el nombre.', 'the name is missing.');
        else if (n.length > ELDER_LIMITS.name || !NAME_RE.test(n)) fail('el nombre solo lleva letras y espacios.', 'the name takes letters and spaces only.');
        else if (!p) fail('falta el teléfono.', 'the phone is missing.');
        else if (!PHONE_RE.test(p)) fail('el teléfono va con + y el código del país, por ejemplo +525512345678.', 'the phone needs + and the country code, for example +525512345678.');
        else if (r.length > ELDER_LIMITS.relationship || (r && !NAME_RE.test(r))) fail('el parentesco solo lleva letras y espacios.', 'the relationship takes letters and spaces only.');
        if (e.contacts) break;
      }
    }
  }
  const bpKeys = ['bpHighSystolic', 'bpHighDiastolic', 'bpLowSystolic', 'bpLowDiastolic'] as const;
  if (bpKeys.some((k) => has(k) && k in input)) {
    const vals = bpKeys.map((k) => num(input[k]));
    if (vals.some((v) => v !== null && !Number.isFinite(v))) e.bp = { es: 'Los límites de presión son números.', en: 'The blood pressure limits are numbers.' };
    else {
      const l = { highSys: vals[0] ?? DEFAULT_BP.highSys, highDia: vals[1] ?? DEFAULT_BP.highDia, lowSys: vals[2] ?? DEFAULT_BP.lowSys, lowDia: vals[3] ?? DEFAULT_BP.lowDia };
      const es = validateLimits(l, 'es');
      if (es) e.bp = { es, en: validateLimits(l, 'en') ?? es };
    }
  }
  return e;
}

export function firstElderError(e: ElderErrors): string | null {
  const first = Object.values(e)[0];
  return first ? first.es : null;
}
