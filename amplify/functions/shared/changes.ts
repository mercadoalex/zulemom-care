/**
 * Historial de cambios: el texto de cada cambio, sin quién ni cuándo ("cambió la dosis de Losartán: 50 mg → 100 mg").
 * La pantalla le antepone el nombre ("Gaby cambió…") y la hora. Son funciones puras, sin AWS: se prueban en
 * scripts/changes-tests.ts. Los teléfonos, correos y datos de salud no se copian al historial, solo qué se cambió.
 */

type Str = string | null | undefined;
type List = (string | null)[] | null | undefined;

/** JSON con las llaves en orden, para comparar objetos sin que importe cómo vinieron ordenados. */
const stable = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const same = (a: unknown, b: unknown) => stable(a) === stable(b);
const clean = (l: List) => (l ?? []).filter((x): x is string => !!x);
const blank = (s: Str) => !s || !s.trim();

/** ["08:00"] -> "08:00"; ["08:00","21:00"] -> "08:00 y 21:00"; tres o más: "08:00, 14:00 y 21:00". */
export function listText(items: string[]): string {
  if (items.length === 0) return 'sin horario';
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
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
export function medicationAddedText(after: MedLike): string {
  const bits = [!blank(after.dose) ? after.dose!.trim() : '', clean(after.schedule).length ? listText(clean(after.schedule)) : ''].filter(Boolean);
  return `agregó la medicina ${after.name}${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

/** Qué cambió entre dos versiones de una medicina, o null si nada. Varios cambios se separan con punto y coma. */
export function medicationChangeText(before: MedLike, after: MedLike): string | null {
  const n = (after.name ?? before.name ?? '').trim();
  const parts: string[] = [];
  if (before.active !== false && after.active === false) return `dio de baja ${n} (ya no se toma)`;
  if (before.active === false && after.active !== false) parts.push(`reactivó ${n}`);
  if (!blank(before.name) && (after.name ?? '').trim() !== (before.name ?? '').trim()) parts.push(`cambió el nombre de ${before.name!.trim()} a ${n}`);
  if ((before.dose ?? '').trim() !== (after.dose ?? '').trim()) {
    parts.push(`cambió la dosis de ${n}: ${blank(before.dose) ? 'sin dosis' : before.dose!.trim()} → ${blank(after.dose) ? 'sin dosis' : after.dose!.trim()}`);
  }
  if (!same(clean(before.schedule), clean(after.schedule))) parts.push(`cambió el horario de ${n}: ${listText(clean(before.schedule))} → ${listText(clean(after.schedule))}`);
  if ((before.purpose ?? '').trim() !== (after.purpose ?? '').trim()) parts.push(`cambió para qué es ${n}`);
  if ((before.instructions ?? '').trim() !== (after.instructions ?? '').trim()) parts.push(`cambió las indicaciones de ${n}`);
  if (!same(clean(before.compartments), clean(after.compartments)) && same(clean(before.schedule), clean(after.schedule))) parts.push(`cambió el compartimento del pastillero de ${n}`);
  return parts.length ? parts.join('; ') : null;
}

const ELDER_LABELS: Record<string, string> = {
  name: 'el nombre', displayName: 'cómo se le dice', fullName: 'el nombre completo', birthYear: 'el año de nacimiento',
  healthConditions: 'los padecimientos', allergies: 'las alergias', doctorName: 'el médico', doctorPhone: 'el teléfono del médico',
  emergencyContacts: 'los contactos de emergencia', notes: 'las notas', phoneAllowlistOnly: 'quién puede llamarle',
  bpHighSystolic: 'los límites de presión', bpHighDiastolic: 'los límites de presión', bpLowSystolic: 'los límites de presión', bpLowDiastolic: 'los límites de presión',
  repositionHours: 'cada cuánto cambiarle de postura', diaperHours: 'cada cuánto cambiar el pañal', bathEveryDays: 'cada cuánto bañarla',
};

/** Qué campos de la persona cambiaron de verdad (sin los valores). `pillbox` se cuenta aparte. */
export function changedKeys(before: Record<string, unknown>, fields: Record<string, unknown>): string[] {
  return Object.keys(fields).filter((k) => !same(before[k], fields[k]));
}

/** "cambió los datos de Zulemom: las alergias y el médico", "prendió el pastillero"; null si nada cambió. */
export function elderChangeText(name: string, keys: string[], pillbox?: boolean | null): string | null {
  const parts: string[] = [];
  const data = [...new Set(keys.filter((k) => k !== 'pillbox').map((k) => ELDER_LABELS[k] ?? k))];
  if (data.length) parts.push(`cambió los datos de ${name}: ${listText(data)}`);
  if (keys.includes('pillbox')) parts.push(pillbox ? 'prendió el pastillero' : 'apagó el pastillero');
  return parts.length ? parts.join('; ') : null;
}

const MEMBER_LABELS: Record<string, string> = {
  displayName: 'el nombre', role: 'el rol', relationship: 'el parentesco', email: 'el correo', phoneE164: 'el teléfono',
  workDays: 'el horario', workFrom: 'el horario', workTo: 'el horario',
};

/** "agregó a Rosa al equipo (cuidadora)". */
export function memberAddedText(name: string, role?: Str): string {
  return `agregó a ${name} al equipo (${role === 'CAREGIVER' ? 'cuidadora' : 'familia'})`;
}

/** "cambió el teléfono y el horario de Rosa", "desactivó a Rosa", "reactivó a Rosa"; null si nada cambió. */
export function memberChangeText(before: Record<string, unknown>, fields: Record<string, unknown>, name: string): string | null {
  const parts: string[] = [];
  if ('active' in fields && before.active !== false && fields.active === false) parts.push(`desactivó a ${name}`);
  if ('active' in fields && before.active === false && fields.active !== false) parts.push(`reactivó a ${name}`);
  const { active: _active, ...rest } = fields;
  const keys = changedKeys(before, rest);
  const what = [...new Set(keys.filter((k) => k in MEMBER_LABELS).map((k) => MEMBER_LABELS[k]))];
  if (what.length) parts.push(`cambió ${listText(what)} de ${name}`);
  return parts.length ? parts.join('; ') : null;
}
