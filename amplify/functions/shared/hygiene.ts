/**
 * Aseo de una persona en cama (BedCareEvent kind ASEO). TypeScript puro: lo usan /hoy, la tableta, voice-brain,
 * check-doses (aviso de pañal), el reporte diario y las pruebas. Horas en America/Mexico_City.
 *
 * Por qué importa (orientación, no diagnóstico):
 *  - Pañal y protector de cama: si no le da tiempo de ir al baño, la orina y las heces sobre la piel causan irritación,
 *    llagas e infecciones, y huelen mal. Hay que cambiarla en cuanto haga falta y, si no se sabe, cada pocas horas.
 *  - Dentadura y boca: limpiarlas mañana y noche. Una boca sucia en alguien en cama se asocia con neumonía.
 *  - Pies (diabetes): revisarlos todos los días. Una herida pequeña puede no sentirse y complicarse.
 *  - Baño, ropa y sábanas limpias; cabello y uñas (con diabetes, las uñas con cuidado o con un podólogo).
 */
import { labelIn } from './labels-en';
import { ALERT_LATE_MIN, DAILY_DUE_HHMM, HYGIENE_FINDINGS, LATE_MIN, PIDE_CAMBIO, clock, duration, isDaytime, joinList, label, toMin, type BedCareIn, type Tone } from './bedcare';
import { mxDayBounds, mxNow } from './time';

export const DEFAULT_DIAPER_HOURS = 3;
export const DEFAULT_BATH_DAYS = 2;
/** Dentadura: mañana y noche. */
export const DENTURE_TIMES = 2;
/** Una petición de cambio sin atender cuenta durante este tiempo (después ya no se muestra como pendiente). */
const REQUEST_WINDOW_MIN = 180;

/** Cada cuántas horas se cambia el pañal si no se sabe antes (2, 3 o 4; lo indica la familia o su médico). */
export const diaperHours = (e?: { diaperHours?: number | null } | null): number =>
  e?.diaperHours === 2 || e?.diaperHours === 3 || e?.diaperHours === 4 ? e.diaperHours : DEFAULT_DIAPER_HOURS;
/** Cada cuántos días toca el baño completo (1, 2 o 3). */
export const bathEveryDays = (e?: { bathEveryDays?: number | null } | null): number =>
  e?.bathEveryDays === 1 || e?.bathEveryDays === 2 || e?.bathEveryDays === 3 ? e.bathEveryDays : DEFAULT_BATH_DAYS;

const isAseo = (e: BedCareIn) => e.kind === 'ASEO';
const has = (xs: readonly (string | null)[] | null | undefined, k: string) => (xs ?? []).includes(k);
const newestFirst = (xs: BedCareIn[]) => [...xs].sort((a, b) => b.doneAt.localeCompare(a.doneAt));

/** El último registro de aseo que incluye esa tarea (PANAL, BANO, UNAS...). */
export const lastTask = (events: readonly BedCareIn[], task: string) => newestFirst(events.filter((e) => isAseo(e) && has(e.areas, task)))[0];

export type DiaperStatus = {
  tone: Tone;
  /** PIDE: ella pidió que la cambien y nadie lo ha anotado después. Va primero en todo. */
  state: 'PIDE' | 'SIN_REGISTRO' | 'AL_DIA' | 'TOCA' | 'ATRASADO' | 'NOCHE';
  last?: BedCareIn;
  request?: BedCareIn;
  dueAt?: Date;
  lateMin: number;
};

/** Estado del cambio de pañal ahora. Una petición sin atender gana siempre, también de noche. */
export function diaperStatus(events: readonly BedCareIn[], now: Date, hours = DEFAULT_DIAPER_HOURS): DiaperStatus {
  const last = lastTask(events, 'PANAL');
  const request = newestFirst(events.filter((e) => isAseo(e) && has(e.findings, PIDE_CAMBIO)))[0];
  const pending = request && (!last || last.doneAt < request.doneAt) && now.getTime() - new Date(request.doneAt).getTime() <= REQUEST_WINDOW_MIN * 60_000;
  if (pending) return { tone: 'red', state: 'PIDE', last, request, lateMin: 0 };
  if (!last) return { tone: isDaytime(now) ? 'yellow' : 'gray', state: isDaytime(now) ? 'SIN_REGISTRO' : 'NOCHE', lateMin: 0 };
  const dueAt = new Date(new Date(last.doneAt).getTime() + hours * 3_600_000);
  const lateMin = Math.floor((now.getTime() - dueAt.getTime()) / 60_000);
  if (lateMin < 0) return { tone: 'green', state: 'AL_DIA', last, dueAt, lateMin };
  if (!isDaytime(now)) return { tone: 'gray', state: 'NOCHE', last, dueAt, lateMin };
  if (lateMin < LATE_MIN) return { tone: 'yellow', state: 'TOCA', last, dueAt, lateMin };
  return { tone: 'red', state: 'ATRASADO', last, dueAt, lateMin };
}

/**
 * Aviso a la familia por pañal sin cambiar: de día, si pasaron `hours` + ALERT_LATE_MIN desde el último cambio, y solo
 * si hubo algún cambio anotado en las últimas 24 h (si nadie usa el registro, no se avisa). Uno por atraso.
 */
export function diaperAlert(name: string, events: readonly BedCareIn[], now: Date, hours = DEFAULT_DIAPER_HOURS): { severity: 'DECISION'; reason: string; since: string } | null {
  const s = diaperStatus(events, now, hours);
  if (!s.last || s.state === 'PIDE' || !isDaytime(now)) return null;
  if (now.getTime() - new Date(s.last.doneAt).getTime() > 24 * 3_600_000) return null;
  if (s.lateMin < ALERT_LATE_MIN) return null;
  const since = Math.floor((now.getTime() - new Date(s.last.doneAt).getTime()) / 60_000);
  return { severity: 'DECISION', reason: `${name}: lleva ${duration(since)} sin cambio de pañal (último: ${clock(s.last.doneAt)}).`, since: s.last.doneAt };
}

/** Ella pidió que la cambien (voz o botón de la tableta). El texto no repite lo que dijo: es algo íntimo. */
export const requestAlert = (name: string) => ({ severity: 'DECISION' as const, reason: `${name} pide que la cambien.` });

/** Lo que se nota al asearla y conviene que sepa la familia. La piel irritada sola no avisa: se atiende con el consejo. */
const ALERTING: Record<string, string> = {
  PIES_HERIDA: 'herida, ampolla o cambio de color en los pies',
  BOCA_LLAGA: 'llagas o sangrado en la boca',
  ORINA_OLOR: 'orina con olor fuerte o muy oscura',
};
export function hygieneAlert(name: string, e: BedCareIn): { severity: 'DECISION'; reason: string } | null {
  if (!isAseo(e)) return null;
  const items = (e.findings ?? []).map((f) => (f ? ALERTING[f] : undefined)).filter(Boolean) as string[];
  if (!items.length) return null;
  return { severity: 'DECISION', reason: `${name}: ${joinList(items)}. Conviene comentarlo con su médico.` };
}

/** Consejo inmediato a la cuidadora al guardar, en frases (la web las traduce una por una). Orientación, no diagnóstico. */
export const ADVICE_NOTIFIED = 'Se avisó a la familia.';
export function hygieneAdviceParts(e: BedCareIn): string[] {
  const f = e.findings ?? [];
  const out: string[] = [];
  if (f.includes('PIES_HERIDA')) out.push('Pies: no corte ni reviente nada y cubra con una gasa limpia. Con diabetes, una herida en el pie la debe ver su médico pronto.');
  if (f.includes('ORINA_OLOR')) out.push('Orina: ofrézcale líquidos y cámbiela seguido. Si además tiene fiebre, ardor o se ve confundida, avise a su médico ese mismo día.');
  if (f.includes('BOCA_LLAGA')) out.push('Boca: si la dentadura le lastima, déjela fuera un rato y que la revise su dentista.');
  if (f.includes('PIEL_IRRITADA')) out.push('Piel: limpie con agua tibia, seque bien sin tallar y deje la piel al aire unos minutos antes del pañal nuevo. Si no mejora en uno o dos días, coméntelo con su médico.');
  if (!out.length) return [];
  return hygieneAlert('', e) ? [ADVICE_NOTIFIED, ...out] : out;
}
export const hygieneAdvice = (e: BedCareIn): string | null => hygieneAdviceParts(e).join(' ') || null;

/** Días completos (CDMX) entre un registro y hoy: 0 = hoy, 1 = ayer. */
export function daysSince(iso: string, now: Date): number {
  const d = mxNow(new Date(iso)).ymd;
  const today = mxNow(now).ymd;
  return Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${d}T12:00:00Z`)) / 86_400_000);
}

export type DayHygiene = {
  diaperChanges: number;
  protectorChanges: number;
  dentures: number;
  feetChecked: boolean;
  bathed: boolean;
  requests: number;
  /** Lo que se notó en el día (HYGIENE_FINDINGS, sin repetir). */
  findings: string[];
  /** Hay registros de aseo ese día (si nadie lo usa, el reporte no dice "faltó"). */
  used: boolean;
  dailyDue: boolean;
};

export function dayHygiene(events: readonly BedCareIn[], ymd: string, now = new Date()): DayHygiene {
  const { start, end } = mxDayBounds(ymd);
  const inDay = events.filter((e) => isAseo(e) && new Date(e.doneAt) >= start && new Date(e.doneAt) < end);
  const count = (task: string) => inDay.filter((e) => has(e.areas, task)).length;
  const findings = [...new Set(inDay.flatMap((e) => (e.findings ?? []).filter((f): f is string => !!f && f !== PIDE_CAMBIO)))];
  const isToday = mxNow(now).ymd === ymd;
  return {
    diaperChanges: count('PANAL'),
    protectorChanges: count('PROTECTOR'),
    dentures: count('DENTADURA'),
    feetChecked: count('PIES') > 0,
    bathed: count('BANO') > 0,
    requests: inDay.filter((e) => has(e.findings, PIDE_CAMBIO)).length,
    findings,
    used: inDay.length > 0,
    dailyDue: !isToday || mxNow(now).minutes >= toMin(DAILY_DUE_HHMM),
  };
}

/** "piel irritada en la zona del pañal y orina con olor fuerte o muy oscura" */
export const findingsText = (codes: readonly string[], lang: 'es' | 'en' = 'es') => {
  const xs = codes.map((c) => labelIn(lang, label(HYGIENE_FINDINGS, c) ?? c).toLowerCase());
  return lang === 'en' ? (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`) : joinList(xs);
};
