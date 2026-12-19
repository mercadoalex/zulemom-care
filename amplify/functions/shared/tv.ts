/**
 * Programa de tele de Zulemom (rutinas de Alexa). TypeScript puro: lo usan voice-brain, alexa-handler
 * y la web. Todas las horas se interpretan en America/Mexico_City.
 */
import { type Address } from './address';
import { TZ, minutesOf, mxNow } from './time';
export { TZ, minutesOf, mxNow };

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

const LABEL: Record<TvCategory, [string, string]> = {
  NEWS: ['las noticias', 'las noticias'],
  NOVELA: ['tu novela', 'su novela'],
  MUSIC: ['tu música', 'su música'],
  MOVIE: ['tu película', 'su película'],
  OTHER: ['tu programa', 'su programa'],
};
/** "tu novela" (de tú) o "su novela" (de usted y, para la familia, siempre). */
export const programLabel = (c?: TvCategory | null, a: Address = 'TU'): string => LABEL[c ?? 'OTHER'][a === 'USTED' ? 1 : 0];

/** "Ya va a empezar tu novela" / "Ya van a empezar las noticias". */
export const startingText = (c?: TvCategory | null, a: Address = 'TU'): string =>
  c === 'NEWS' ? 'Ya van a empezar las noticias' : `Ya va a empezar ${programLabel(c, a)}`;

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
