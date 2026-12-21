/**
 * Cuidados en cama y compañía. TypeScript puro: lo usan /hoy, la Lambda check-doses (aviso de postura),
 * el reporte diario y las pruebas. Horas en America/Mexico_City.
 *
 * Los cuatro pilares para una persona en cama:
 *  1. Cambio de postura cada 2 a 3 horas durante el día (lado derecho, boca arriba, lado izquierdo) para prevenir
 *     úlceras por presión (escaras). Es lo más crítico.
 *  2. Piel limpia e hidratada con crema neutra en las zonas de hueso, y sábanas secas y sin arrugas.
 *  3. Movilización suave: ejercicios pasivos que indique su médico o fisioterapeuta.
 *  4. Comer y beber incorporada (45° a 90°) para evitar atragantamientos.
 * Y el bienestar emocional: compañía, plática, música, llamadas.
 * Y el aseo (kind ASEO; la lógica está en shared/hygiene.ts): cambio de pañal y del protector de cama en cuanto haga
 * falta, aseo íntimo, dentadura, revisión de pies (diabetes), baño, ropa y sábanas, cabello y uñas.
 *
 * Esto NO diagnostica: recuerda, registra y avisa a la familia cuando algo se atrasa o la piel cambia.
 */
import { labelIn } from './labels-en';
import { hhmmMx, mxDayBounds, mxNow } from './time';

export type BedCareKind = 'POSTURA' | 'PIEL' | 'MOVILIZACION' | 'COMPANIA' | 'ASEO';

export type BedCareIn = {
  kind?: string | null;
  doneAt: string;
  position?: string | null;
  areas?: (string | null)[] | null;
  creamApplied?: boolean | null;
  linensOk?: boolean | null;
  skinFinding?: string | null;
  activity?: string | null;
  minutes?: number | null;
  /** ASEO: lo que se notó (HYGIENE_FINDINGS). */
  findings?: (string | null)[] | null;
  note?: string | null;
  recordedBy?: string | null;
};

/** Rotación de postura: después del último lado, el siguiente. Semi-sentada no cuenta para la rotación. */
export const POSITIONS: [string, string][] = [
  ['DERECHO', 'Lado derecho'],
  ['BOCA_ARRIBA', 'Boca arriba'],
  ['IZQUIERDO', 'Lado izquierdo'],
  ['SEMISENTADA', 'Semi-sentada'],
];
const ROTATION = ['DERECHO', 'BOCA_ARRIBA', 'IZQUIERDO'];

/** Zonas de hueso que se apoyan en la cama. */
export const SKIN_AREAS: [string, string][] = [
  ['TALONES', 'Talones'],
  ['CADERAS', 'Caderas'],
  ['ESPALDA_BAJA', 'Espalda baja (sacro)'],
  ['CODOS', 'Codos'],
  ['OMOPLATOS', 'Omóplatos'],
  ['NUCA_OREJAS', 'Nuca y orejas'],
];
export const SKIN_FINDINGS: [string, string][] = [
  ['BIEN', 'Piel bien'],
  ['ENROJECIDA', 'Enrojecida que no se quita al presionar'],
  ['HERIDA', 'Herida, ampolla o piel abierta'],
];
/** Versión corta para listas y reportes ("Piel: bien, crema aplicada"). */
const SKIN_SHORT: Record<string, string> = { BIEN: 'bien', ENROJECIDA: 'enrojecida que no se quita al presionar', HERIDA: 'herida o ampolla' };
export const MOBILITY_PARTS: [string, string][] = [
  ['BRAZOS', 'Brazos'],
  ['MUNECAS', 'Muñecas y manos'],
  ['PIERNAS', 'Piernas'],
  ['TOBILLOS', 'Tobillos y pies'],
];
export const ACTIVITIES: [string, string][] = [
  ['PLATICA', 'Platicamos'],
  ['MUSICA', 'Música'],
  ['LECTURA', 'Le leí'],
  ['LLAMADA', 'Llamada o videollamada'],
  ['VISITA', 'Visita'],
  ['FOTOS', 'Vimos fotos'],
  ['ORACION', 'Rezamos'],
  ['VENTANA', 'Luz y ventana'],
  ['OTRO', 'Otra'],
];

/**
 * Aseo (kind ASEO): lo que se hizo va en `areas` y lo que se notó en `findings`. Pañal, protector y aseo íntimo se
 * cambian juntos casi siempre; por eso el botón rápido de la tableta y de /hoy anota los tres.
 * PIDE_CAMBIO: ella pidió que la cambien (por voz o con el botón de la tableta). No es un cuidado hecho.
 */
export const HYGIENE_TASKS: [string, string][] = [
  ['PANAL', 'Cambio de pañal'],
  ['PROTECTOR', 'Protector de cama'],
  ['ASEO_INTIMO', 'Aseo íntimo'],
  ['DENTADURA', 'Dentadura y boca'],
  ['PIES', 'Revisión de pies'],
  ['BANO', 'Baño completo'],
  ['ROPA', 'Ropa y sábanas limpias'],
  ['CABELLO', 'Cabello'],
  ['UNAS', 'Uñas'],
];
export const HYGIENE_FINDINGS: [string, string][] = [
  ['PIEL_IRRITADA', 'Piel irritada en la zona del pañal'],
  ['ORINA_OLOR', 'Orina con olor fuerte o muy oscura'],
  ['PIES_HERIDA', 'Herida, ampolla o cambio de color en los pies'],
  ['BOCA_LLAGA', 'Llagas, sangrado o dolor en la boca'],
];
export const PIDE_CAMBIO = 'PIDE_CAMBIO';

export const DEFAULT_REPOSITION_HOURS = 2;
/** Fuera de este horario (CDMX) no se cuentan atrasos de postura: de noche se sigue la indicación del médico. */
export const DAY_START = '07:00';
export const DAY_END = '22:00';
/** Minutos de tolerancia después de la hora del cambio: primero "toca" (ámbar), luego "atrasado" (rojo). */
export const LATE_MIN = 30;
/** Minutos de atraso a partir de los cuales se avisa a la familia (una vez por atraso). */
export const ALERT_LATE_MIN = 60;
/** Hora (CDMX) a partir de la cual los cuidados diarios sin registrar cuentan como olvidados. */
export const DAILY_DUE_HHMM = '18:00';

export const label = (table: [string, string][], key?: string | null) => table.find(([k]) => k === key)?.[1];
export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const isDaytime = (now: Date) => {
  const m = mxNow(now).minutes;
  return m >= toMin(DAY_START) && m < toMin(DAY_END);
};

export const repositionHours = (e?: { repositionHours?: number | null } | null): number =>
  e?.repositionHours === 2 || e?.repositionHours === 3 ? e.repositionHours : DEFAULT_REPOSITION_HOURS;

/** Siguiente lado en la rotación derecho → boca arriba → izquierdo, según el último lado registrado. */
export function nextPosition(events: readonly BedCareIn[]): string {
  const last = events
    .filter((e) => e.kind === 'POSTURA' && e.position && ROTATION.includes(e.position))
    .sort((a, b) => b.doneAt.localeCompare(a.doneAt))[0];
  if (!last) return ROTATION[0];
  return ROTATION[(ROTATION.indexOf(last.position!) + 1) % ROTATION.length];
}

export type Tone = 'green' | 'yellow' | 'red' | 'gray';
export type PostureStatus = {
  tone: Tone;
  state: 'SIN_REGISTRO' | 'AL_DIA' | 'TOCA' | 'ATRASADO' | 'NOCHE';
  last?: BedCareIn;
  dueAt?: Date;
  lateMin: number;
  next: string;
};

/** Estado del cambio de postura ahora. */
export function postureStatus(events: readonly BedCareIn[], now: Date, hours = DEFAULT_REPOSITION_HOURS): PostureStatus {
  const last = events.filter((e) => e.kind === 'POSTURA').sort((a, b) => b.doneAt.localeCompare(a.doneAt))[0];
  const next = nextPosition(events);
  if (!last) return { tone: isDaytime(now) ? 'yellow' : 'gray', state: isDaytime(now) ? 'SIN_REGISTRO' : 'NOCHE', lateMin: 0, next };
  const dueAt = new Date(new Date(last.doneAt).getTime() + hours * 3_600_000);
  const lateMin = Math.floor((now.getTime() - dueAt.getTime()) / 60_000);
  if (lateMin < 0) return { tone: 'green', state: 'AL_DIA', last, dueAt, lateMin, next };
  if (!isDaytime(now)) return { tone: 'gray', state: 'NOCHE', last, dueAt, lateMin, next };
  if (lateMin < LATE_MIN) return { tone: 'yellow', state: 'TOCA', last, dueAt, lateMin, next };
  return { tone: 'red', state: 'ATRASADO', last, dueAt, lateMin, next };
}

/** "2 h 15 min" */
export const duration = (min: number): string => {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
export const clock = (iso: string) => hhmmMx(new Date(iso)).replace(/^0/, '');

/**
 * Aviso a la familia por cambio de postura atrasado: de día, si pasaron `hours` + ALERT_LATE_MIN desde el último
 * cambio, y solo si en las últimas 24 h hubo algún registro de postura (si nadie usa el registro, no se avisa).
 */
export function postureAlert(name: string, events: readonly BedCareIn[], now: Date, hours = DEFAULT_REPOSITION_HOURS): { severity: 'DECISION'; reason: string; since: string } | null {
  const s = postureStatus(events, now, hours);
  if (!s.last || !isDaytime(now)) return null;
  if (now.getTime() - new Date(s.last.doneAt).getTime() > 24 * 3_600_000) return null;
  if (s.lateMin < ALERT_LATE_MIN) return null;
  const since = Math.floor((now.getTime() - new Date(s.last.doneAt).getTime()) / 60_000);
  const pos = (label(POSITIONS, s.last.position) ?? 'sin anotar').toLowerCase();
  return {
    severity: 'DECISION',
    reason: `${name}: lleva ${duration(since)} sin cambio de postura (último: ${pos}, ${clock(s.last.doneAt)}).`,
    since: s.last.doneAt,
  };
}

/** Aviso por la piel: enrojecida que no se quita al presionar, o herida. */
export function skinAlert(name: string, e: BedCareIn): { severity: 'DECISION'; reason: string } | null {
  if (e.kind !== 'PIEL' || (e.skinFinding !== 'ENROJECIDA' && e.skinFinding !== 'HERIDA')) return null;
  const where = (e.areas ?? []).map((a) => label(SKIN_AREAS, a)?.toLowerCase()).filter(Boolean) as string[];
  const zone = where.length ? ` en ${joinList(where)}` : '';
  const what = e.skinFinding === 'HERIDA' ? 'herida o ampolla en la piel' : 'piel enrojecida que no se quita al presionar';
  return { severity: 'DECISION', reason: `${name}: ${what}${zone}. Conviene revisarla con su médico o enfermera.` };
}

/** Consejo inmediato a la cuidadora al guardar la piel. Orientación, no diagnóstico. */
export function skinAdvice(e: BedCareIn): string | null {
  if (e.skinFinding === 'ENROJECIDA')
    return 'Se avisó a la familia. No le dé masaje en esa zona y que no se apoye sobre ella: cámbiela de lado y use almohadas para que esa parte quede libre.';
  if (e.skinFinding === 'HERIDA')
    return 'Se avisó a la familia. Cubra la zona con una gasa limpia, que no se apoye sobre ella y pida que la revise su médico o una enfermera.';
  return null;
}

export const joinList = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

/** Resumen del día para /hoy y el reporte. */
export type DayCare = {
  postureChanges: number;
  /** Mayor tiempo sin cambio de postura de día (min), contando hasta `now` si el día no terminó. */
  longestGapMin: number;
  skin?: BedCareIn;
  skinChecks: number;
  mobility: number;
  company: { activity: string; minutes?: number | null; at: string; note?: string | null; by?: string | null }[];
  dailyDue: boolean;
};

export function dayCare(events: readonly BedCareIn[], ymd: string, now = new Date()): DayCare {
  const { start, end } = mxDayBounds(ymd);
  const inDay = events.filter((e) => new Date(e.doneAt) >= start && new Date(e.doneAt) < end).sort((a, b) => a.doneAt.localeCompare(b.doneAt));
  const postures = inDay.filter((e) => e.kind === 'POSTURA');
  // Huecos de día entre cambios (07:00 a 22:00, o hasta ahora si es hoy).
  const dayFrom = new Date(start.getTime() + toMin(DAY_START) * 60_000);
  const dayTo = new Date(Math.min(start.getTime() + toMin(DAY_END) * 60_000, now.getTime(), end.getTime()));
  let longest = 0;
  if (postures.length) {
    const marks = postures.map((p) => new Date(p.doneAt).getTime()).filter((t) => t <= dayTo.getTime());
    let prev = Math.max(marks[0], dayFrom.getTime());
    for (const t of [...marks.slice(1), dayTo.getTime()]) {
      if (t > prev) longest = Math.max(longest, Math.floor((t - prev) / 60_000));
      prev = Math.max(prev, t);
    }
  }
  const skins = inDay.filter((e) => e.kind === 'PIEL');
  const worst = skins.find((e) => e.skinFinding === 'HERIDA') ?? skins.find((e) => e.skinFinding === 'ENROJECIDA') ?? skins[skins.length - 1];
  const isToday = mxNow(now).ymd === ymd;
  return {
    postureChanges: postures.length,
    longestGapMin: longest,
    skin: worst,
    skinChecks: skins.length,
    mobility: inDay.filter((e) => e.kind === 'MOVILIZACION').length,
    company: inDay.filter((e) => e.kind === 'COMPANIA').map((e) => ({ activity: label(ACTIVITIES, e.activity) ?? 'Compañía', minutes: e.minutes, at: e.doneAt, note: e.note, by: e.recordedBy })),
    dailyDue: !isToday || mxNow(now).minutes >= toMin(DAILY_DUE_HHMM),
  };
}

/** Texto legible de un registro, para listas. `lang`: idioma del texto (por defecto español, que usan el correo y las Lambdas). */
export function bedCareLabel(e: BedCareIn, lang: 'es' | 'en' = 'es'): string {
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  const lc = (key: string | null | undefined, table: [string, string][]) => {
    const l = label(table as never, key);
    return l ? labelIn(lang, l).toLowerCase() : undefined;
  };
  const list = (xs: string[]) => (lang === 'en' ? (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`) : joinList(xs));
  switch (e.kind) {
    case 'POSTURA':
      return `${x('Cambio de postura', 'Position change')}: ${lc(e.position, POSITIONS) ?? x('sin anotar', 'not noted')}`;
    case 'PIEL': {
      const short = lang === 'en' ? { BIEN: 'fine', ENROJECIDA: 'red and does not fade when pressed', HERIDA: 'sore or blister' } : SKIN_SHORT;
      const parts = [short[(e.skinFinding ?? '') as keyof typeof short] ?? x('revisada', 'checked')];
      if (e.creamApplied) parts.push(x('crema aplicada', 'cream applied'));
      if (e.linensOk) parts.push(x('sábanas secas y sin arrugas', 'sheets dry and wrinkle-free'));
      const zones = (e.areas ?? []).map((a) => lc(a, SKIN_AREAS)).filter(Boolean) as string[];
      return `${x('Piel', 'Skin')}: ${parts.join(', ')}${zones.length ? ` (${list(zones)})` : ''}`;
    }
    case 'MOVILIZACION': {
      const zones = (e.areas ?? []).map((a) => lc(a, MOBILITY_PARTS)).filter(Boolean) as string[];
      return `${x('Movilización', 'Mobilization')}${zones.length ? `: ${list(zones)}` : ''}`;
    }
    case 'COMPANIA': {
      const act = label(ACTIVITIES, e.activity);
      return `${x('Compañía', 'Company')}: ${act ? labelIn(lang, act) : x('otra', 'other')}${e.minutes ? ` (${e.minutes} min)` : ''}`;
    }
    case 'ASEO': {
      if ((e.findings ?? []).includes(PIDE_CAMBIO)) return x('Pidió que la cambien', 'Asked to be changed');
      const done = (e.areas ?? []).map((a) => lc(a, HYGIENE_TASKS)).filter(Boolean) as string[];
      const seen = (e.findings ?? []).map((f) => lc(f, HYGIENE_FINDINGS)).filter(Boolean) as string[];
      return `${x('Aseo', 'Cleaning')}: ${done.length ? list(done) : x('revisión', 'check')}${seen.length ? ` · ${list(seen)}` : ''}`;
    }
    default:
      return x('Cuidado', 'Care');
  }
}
