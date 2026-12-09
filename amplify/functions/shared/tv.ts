/**
 * Programa de tele de Zulemom (rutinas de Alexa). TypeScript puro: lo usan voice-brain, alexa-handler
 * y la web. Todas las horas se interpretan en America/Mexico_City.
 */
export const TZ = 'America/Mexico_City'; // TODO: zona horaria por Elder

export type TvCategory = 'NEWS' | 'NOVELA' | 'MUSIC' | 'MOVIE' | 'OTHER';

export type RoutineLike = {
  id?: string;
  phrase: string;
  description?: string | null;
  category?: TvCategory | null;
  scheduledTime?: string | null; // "HH:mm"
  daysOfWeek?: (number | null)[] | null; // 0 = domingo ... 6 = sábado. Vacío = todos los días
  active?: boolean | null;
};

/** Minutos desde medianoche, día de la semana y fecha (YYYY-MM-DD) en la zona de la casa. */
export function mxNow(d: Date = new Date()): { minutes: number; weekday: number; ymd: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  const [h, m] = parts.split(':').map(Number);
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

export const appliesOn = (r: RoutineLike, weekday: number): boolean => {
  const days = (r.daysOfWeek ?? []).filter((x): x is number => x !== null);
  return days.length === 0 || days.includes(weekday);
};

/** Programa de hoy: rutinas activas con hora que aplican hoy, ordenadas por hora. */
export function todaysProgram<T extends RoutineLike>(routines: T[], d: Date = new Date()): T[] {
  const { weekday } = mxNow(d);
  return routines
    .filter((r) => r.active !== false && !Number.isNaN(minutesOf(r.scheduledTime ?? '')) && appliesOn(r, weekday))
    .sort((a, b) => minutesOf(a.scheduledTime!) - minutesOf(b.scheduledTime!));
}

/**
 * Programas de hoy que empiezan dentro de `withinMin` minutos, o que empezaron hace menos de `graceMin`.
 */
export function upcoming<T extends RoutineLike>(routines: T[], d: Date = new Date(), withinMin = 15, graceMin = 0): T[] {
  const { minutes } = mxNow(d);
  return todaysProgram(routines, d).filter((r) => {
    const delta = minutesOf(r.scheduledTime!) - minutes;
    return delta <= withinMin && delta >= -graceMin;
  });
}

/** La frase siempre empieza con "Alexa,". */
export const alexaPhrase = (phrase: string): string => {
  const p = phrase.trim().replace(/^[¿¡]+/, '');
  return /^alexa[, ]/i.test(p) ? p : `Alexa, ${p}`;
};

const LABEL: Record<TvCategory, string> = {
  NEWS: 'las noticias',
  NOVELA: 'tu novela',
  MUSIC: 'tu música',
  MOVIE: 'tu película',
  OTHER: 'tu programa',
};
export const programLabel = (c?: TvCategory | null): string => LABEL[c ?? 'OTHER'];

/** "Ya va a empezar tu novela" / "Ya van a empezar las noticias". */
export const startingText = (c?: TvCategory | null): string =>
  c === 'NEWS' ? 'Ya van a empezar las noticias' : `Ya va a empezar ${programLabel(c)}`;

/** "19:00" -> "las 7 de la noche", "13:30" -> "la 1 y 30 de la tarde". Pensado para voz. */
export function spokenTime(hhmm: string): string {
  const total = minutesOf(hhmm);
  if (Number.isNaN(total)) return hhmm;
  const h24 = Math.floor(total / 60);
  const min = total % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const period = h24 < 12 ? 'de la mañana' : h24 === 12 ? 'del día' : h24 < 19 ? 'de la tarde' : 'de la noche';
  const article = h12 === 1 ? 'la' : 'las';
  return `${article} ${h12}${min ? ` y ${min}` : ''} ${period}`;
}
