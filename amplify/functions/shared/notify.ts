/**
 * Preferencias de aviso (correo diario y SMS de alertas) y horas de silencio. TypeScript puro: lo usan las
 * Lambdas daily-report y alert-notifier, la web (/familia) y las pruebas. Las horas son de America/Mexico_City.
 */
import { minutesOf, mxNow } from './time';

export type Prefs = { dailyEmail: boolean; smsAlerts: boolean; quietStart: string | null; quietEnd: string | null };
export const NO_PREFS: Prefs = { dailyEmail: false, smsAlerts: false, quietStart: null, quietEnd: null };

export type PrefRow = {
  id?: string;
  memberId: string;
  owner?: string | null;
  dailyEmail?: boolean | null;
  smsAlerts?: boolean | null;
  quietStart?: string | null;
  quietEnd?: string | null;
  updatedAt?: string | null;
};
export type MemberLike = {
  id: string;
  displayName: string;
  cognitoSub?: string | null;
  active?: boolean | null;
  email?: string | null;
  phoneE164?: string | null;
};

/**
 * ¿Se puede confiar en este registro como preferencia de `member`? Sí si lo escribió el propio miembro
 * (owner empieza con su sub de Cognito) o alguien de la familia del círculo. Un registro de una cuidadora
 * que apunta a OTRO miembro se ignora.
 */
export function trustedPref(member: MemberLike, pref: PrefRow, familyIdentities: readonly (string | null)[]): boolean {
  const owner = pref.owner ?? '';
  if (!owner) return false;
  if (familyIdentities.includes(owner)) return true;
  return !!member.cognitoSub && owner.startsWith(`${member.cognitoSub}::`);
}

/** Preferencias efectivas de un miembro: el registro confiable más reciente, o todo apagado. */
export function prefsFor(member: MemberLike, rows: readonly PrefRow[], familyIdentities: readonly (string | null)[]): Prefs {
  const mine = rows
    .filter((r) => r.memberId === member.id && trustedPref(member, r, familyIdentities))
    .sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))[0];
  if (!mine) return NO_PREFS;
  const valid = (h?: string | null) => (h && !Number.isNaN(minutesOf(h)) ? h : null);
  const start = valid(mine.quietStart);
  const end = valid(mine.quietEnd);
  return { dailyEmail: mine.dailyEmail === true, smsAlerts: mine.smsAlerts === true, quietStart: start && end ? start : null, quietEnd: start && end ? end : null };
}

/** Mensaje de error si las preferencias no son válidas, o null. */
export function validatePrefs(p: { quietStart?: string | null; quietEnd?: string | null }): string | null {
  const s = p.quietStart || null;
  const e = p.quietEnd || null;
  if (!s !== !e) return 'Escriba las dos horas de silencio (desde y hasta), o ninguna.';
  if (s && (Number.isNaN(minutesOf(s)) || minutesOf(s) > 23 * 60 + 59)) return 'La hora de inicio no es válida.';
  if (e && (Number.isNaN(minutesOf(e)) || minutesOf(e) > 23 * 60 + 59)) return 'La hora de fin no es válida.';
  return null;
}

/**
 * ¿`now` cae en las horas de silencio, en hora de CDMX? Cruza la medianoche ("22:00"-"07:00" incluye 23:30 y 06:59).
 * Inicio inclusivo, fin exclusivo. Sin las dos horas, o con inicio = fin, no hay silencio.
 */
export function inQuietHours(p: Pick<Prefs, 'quietStart' | 'quietEnd'>, now: Date): boolean {
  if (!p.quietStart || !p.quietEnd) return false;
  const s = minutesOf(p.quietStart);
  const e = minutesOf(p.quietEnd);
  if (Number.isNaN(s) || Number.isNaN(e) || s === e) return false;
  const m = mxNow(now).minutes;
  return s < e ? m >= s && m < e : m >= s || m < e;
}

/** Teléfono en formato E.164 ("+525512345678"). */
export const isE164 = (v?: string | null): v is string => !!v && /^\+[1-9]\d{7,14}$/.test(v.trim());
