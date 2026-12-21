/**
 * Hora de la casa. Regla del proyecto: se GUARDA en UTC (ISO 8601, `a.datetime()`), y se CALCULA y
 * se MUESTRA en America/Mexico_City. Las comparaciones entre instantes no dependen de la zona;
 * la zona solo importa al convertir "HH:mm" (Medication.schedule, TvRoutine) a un instante y al mostrar.
 * TypeScript puro: lo usan Lambdas y la web. México no tiene horario de verano desde 2022; aun así
 * el desfase se calcula con Intl, no se fija a mano.
 * TODO: guardar la zona por Elder.
 */
export const TZ = 'America/Mexico_City';

/** Desfase de la zona respecto de UTC en minutos, en el instante dado (CDMX: -360). */
export function offsetMinutes(d: Date): number {
  const v =
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' })
      .formatToParts(d)
      .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(v);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

/** Minutos desde medianoche, día de la semana (0 = domingo) y fecha YYYY-MM-DD en la zona de la casa. */
export function mxNow(d: Date = new Date()): { minutes: number; weekday: number; ymd: string } {
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  const [h, m] = hm.split(':').map(Number);
  const w = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(d);
  return {
    minutes: h * 60 + m,
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w),
    ymd: new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d),
  };
}

export const minutesOf = (hhmm: string): number => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

/** "HH:mm" 24 h de un instante, en la zona de la casa. */
export function hhmmMx(d: Date): string {
  const { minutes } = mxNow(d);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Instante UTC de una fecha y hora locales de la casa: mxLocalToUtc('2026-12-08', '19:00') = 2026-12-09T01:00Z. */
export function mxLocalToUtc(ymd: string, hhmm: string): Date {
  const [y, mo, d] = ymd.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const first = naive - offsetMinutes(new Date(naive)) * 60_000;
  return new Date(naive - offsetMinutes(new Date(first)) * 60_000); // segunda pasada por cambios de horario
}

/** [inicio, fin) del día local de la casa, como instantes UTC. */
export function mxDayBounds(ymd: string): { start: Date; end: Date } {
  const start = mxLocalToUtc(ymd, '00:00');
  const [y, mo, d] = ymd.split('-').map(Number);
  const next = new Date(Date.UTC(y, mo - 1, d + 1)).toISOString().slice(0, 10);
  return { start, end: mxLocalToUtc(next, '00:00') };
}

/**
 * Fecha larga en español, SIEMPRE en la zona de la casa (America/Mexico_City), sin importar la zona
 * del navegador o del servidor: "miércoles, 9 de diciembre de 2026". Nunca usar `toLocaleDateString`
 * sin zona: cerca de medianoche daría el día (y el día de la semana) de otra zona.
 */
export function longDateMx(d: Date = new Date(), lang: 'es' | 'en' = 'es'): string {
  if (lang === 'en') return new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(d);
  const s = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  return s.charAt(0).toLowerCase() + s.slice(1);
}
