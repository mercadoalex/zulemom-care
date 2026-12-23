/**
 * Historial de cambios: el texto de cada cambio, sin quién ni cuándo ("cambió la dosis de Losartán: 50 mg → 100 mg").
 * La pantalla le antepone el nombre ("Gaby cambió…") y la hora. Son funciones puras, sin AWS: se prueban en
 * scripts/changes-tests.ts. Los teléfonos, correos y datos de salud no se copian al historial, solo qué se cambió.
 * Cada texto se puede pedir en español (`es`, el de siempre) o en inglés (`en`): el servidor anota los dos y la pantalla
 * muestra el del idioma de quien mira.
 */

export type ChangeLang = 'es' | 'en';
type Str = string | null | undefined;
type List = (string | null)[] | null | undefined;

/** JSON con las llaves en orden, para comparar objetos sin que importe cómo vinieron ordenados. */
const stable = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const same = (a: unknown, b: unknown) => stable(a) === stable(b);
const clean = (l: List) => (l ?? []).filter((x): x is string => !!x);
const blank = (s: Str) => !s || !s.trim();
/** x(es, en)(lang): el texto en el idioma pedido. */
const pick = (lang: ChangeLang) => (es: string, en: string) => (lang === 'en' ? en : es);

/** ["08:00"] -> "08:00"; ["08:00","21:00"] -> "08:00 y 21:00"; tres o más: "08:00, 14:00 y 21:00". */
export function listText(items: string[], lang: ChangeLang = 'es'): string {
  const x = pick(lang);
  if (items.length === 0) return x('sin horario', 'no schedule');
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} ${x('y', 'and')} ${items[items.length - 1]}`;
}

export type MedLike = {
  name?: Str;
  dose?: Str;
  instructions?: Str;
  purpose?: Str;
  schedule?: List;
  compartments?: List;
  active?: boolean | null;
};

/** "agregó la medicina Losartán (50 mg, 08:00 y 21:00)". */
export function medicationAddedText(after: MedLike, lang: ChangeLang = 'es'): string {
  const x = pick(lang);
  const bits = [!blank(after.dose) ? after.dose!.trim() : '', clean(after.schedule).length ? listText(clean(after.schedule), lang) : ''].filter(Boolean);
  return `${x('agregó la medicina', 'added the medication')} ${after.name}${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

/** Qué cambió entre dos versiones de una medicina, o null si nada. Varios cambios se separan con punto y coma. */
export function medicationChangeText(before: MedLike, after: MedLike, lang: ChangeLang = 'es'): string | null {
  const x = pick(lang);
  const n = (after.name ?? before.name ?? '').trim();
  const parts: string[] = [];
  if (before.active !== false && after.active === false) return x(`dio de baja ${n} (ya no se toma)`, `stopped ${n} (no longer taken)`);
  if (before.active === false && after.active !== false) parts.push(x(`reactivó ${n}`, `restarted ${n}`));
  if (!blank(before.name) && (after.name ?? '').trim() !== (before.name ?? '').trim()) parts.push(x(`cambió el nombre de ${before.name!.trim()} a ${n}`, `renamed ${before.name!.trim()} to ${n}`));
  if ((before.dose ?? '').trim() !== (after.dose ?? '').trim()) {
    const none = x('sin dosis', 'no dose');
    parts.push(x(`cambió la dosis de ${n}`, `changed the dose of ${n}`) + `: ${blank(before.dose) ? none : before.dose!.trim()} → ${blank(after.dose) ? none : after.dose!.trim()}`);
  }
  if (!same(clean(before.schedule), clean(after.schedule))) parts.push(x(`cambió el horario de ${n}`, `changed the schedule of ${n}`) + `: ${listText(clean(before.schedule), lang)} → ${listText(clean(after.schedule), lang)}`);
  if ((before.purpose ?? '').trim() !== (after.purpose ?? '').trim()) parts.push(x(`cambió para qué es ${n}`, `changed what ${n} is for`));
  if ((before.instructions ?? '').trim() !== (after.instructions ?? '').trim()) parts.push(x(`cambió las indicaciones de ${n}`, `changed the instructions of ${n}`));
  if (!same(clean(before.compartments), clean(after.compartments)) && same(clean(before.schedule), clean(after.schedule))) parts.push(x(`cambió el compartimento del pastillero de ${n}`, `changed the pillbox compartment of ${n}`));
  return parts.length ? parts.join('; ') : null;
}

const ELDER_LABELS: Record<string, [string, string]> = {
  name: ['el nombre', 'the name'], displayName: ['cómo se le dice', 'what she is called'], fullName: ['el nombre completo', 'the full name'], birthYear: ['el año de nacimiento', 'the birth year'],
  healthConditions: ['los padecimientos', 'the health conditions'], allergies: ['las alergias', 'the allergies'], doctorName: ['el médico', 'the doctor'], doctorPhone: ['el teléfono del médico', "the doctor's phone"],
  emergencyContacts: ['los contactos de emergencia', 'the emergency contacts'], notes: ['las notas', 'the notes'], phoneAllowlistOnly: ['quién puede llamarle', 'who can call her'],
  bpHighSystolic: ['los límites de presión', 'the blood pressure limits'], bpHighDiastolic: ['los límites de presión', 'the blood pressure limits'],
  bpLowSystolic: ['los límites de presión', 'the blood pressure limits'], bpLowDiastolic: ['los límites de presión', 'the blood pressure limits'],
  address: ['cómo se le habla (de tú o de usted)', 'how she is addressed (tú or usted)'],
  repositionHours: ['cada cuánto cambiarle de postura', 'how often to change her position'], diaperHours: ['cada cuánto cambiar el pañal', 'how often to change the diaper'], bathEveryDays: ['cada cuánto bañarla', 'how often to bathe her'],
};

/** Qué campos de la persona cambiaron de verdad (sin los valores). `pillbox` se cuenta aparte. */
export function changedKeys(before: Record<string, unknown>, fields: Record<string, unknown>): string[] {
  return Object.keys(fields).filter((k) => !same(before[k], fields[k]));
}

/** "cambió los datos de Zulemom: las alergias y el médico", "prendió el pastillero"; null si nada cambió. */
export function elderChangeText(name: string, keys: string[], pillbox?: boolean | null, lang: ChangeLang = 'es'): string | null {
  const x = pick(lang);
  const parts: string[] = [];
  const idx = lang === 'en' ? 1 : 0;
  const data = [...new Set(keys.filter((k) => k !== 'pillbox').map((k) => ELDER_LABELS[k]?.[idx] ?? k))];
  if (data.length) parts.push(x(`cambió los datos de ${name}: `, `changed ${name}'s details: `) + listText(data, lang));
  if (keys.includes('pillbox')) parts.push(pillbox ? x('prendió el pastillero', 'turned the pillbox on') : x('apagó el pastillero', 'turned the pillbox off'));
  return parts.length ? parts.join('; ') : null;
}

const MEMBER_LABELS: Record<string, [string, string]> = {
  displayName: ['el nombre', 'the name'], role: ['el rol', 'the role'], relationship: ['el parentesco', 'the relationship'], email: ['el correo', 'the email'], phoneE164: ['el teléfono', 'the phone'],
  workDays: ['el horario', 'the schedule'], workFrom: ['el horario', 'the schedule'], workTo: ['el horario', 'the schedule'],
};

/** "agregó a Rosa al equipo (cuidadora)". */
export function memberAddedText(name: string, role?: Str, lang: ChangeLang = 'es'): string {
  const x = pick(lang);
  const what = role === 'CAREGIVER' ? x('cuidadora', 'caregiver') : x('familia', 'family');
  return x(`agregó a ${name} al equipo (${what})`, `added ${name} to the team (${what})`);
}

/** "cambió el teléfono y el horario de Rosa", "desactivó a Rosa", "reactivó a Rosa"; null si nada cambió. */
export function memberChangeText(before: Record<string, unknown>, fields: Record<string, unknown>, name: string, lang: ChangeLang = 'es'): string | null {
  const x = pick(lang);
  const idx = lang === 'en' ? 1 : 0;
  const parts: string[] = [];
  if ('active' in fields && before.active !== false && fields.active === false) parts.push(x(`desactivó a ${name}`, `deactivated ${name}`));
  if ('active' in fields && before.active === false && fields.active !== false) parts.push(x(`reactivó a ${name}`, `reactivated ${name}`));
  const { active: _active, ...rest } = fields;
  const keys = changedKeys(before, rest);
  const what = [...new Set(keys.filter((k) => k in MEMBER_LABELS).map((k) => MEMBER_LABELS[k][idx]))];
  if (what.length) parts.push(x(`cambió ${listText(what, lang)} de ${name}`, `changed ${listText(what, lang)} of ${name}`));
  return parts.length ? parts.join('; ') : null;
}

/** "eliminó a Rosa del equipo". */
export const memberRemovedText = (name: string, lang: ChangeLang = 'es') => pick(lang)(`eliminó a ${name} del equipo`, `removed ${name} from the team`);

/** "cedió el papel de administrador a Gaby". */
export const adminTransferText = (name: string, lang: ChangeLang = 'es') => pick(lang)(`cedió el papel de administrador a ${name}`, `handed the admin role to ${name}`);
