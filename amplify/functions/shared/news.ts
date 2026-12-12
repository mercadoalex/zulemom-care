/**
 * Noticias para Zulemom (modelo FamilyNews). TypeScript puro: lo usan la web, voice-brain, Alexa y las pruebas.
 * Fechas "YYYY-MM-DD" en America/Mexico_City.
 *
 * Reglas (acordadas con la familia):
 *  - Se le dicen UNA vez al día, en su primera interacción desde las 11:30 (así sabemos que está despierta).
 *  - Si ella pregunta ("¿qué hay de nuevo?"), se le repiten a cualquier hora.
 *  - La medicina va primero: quien llama revisa antes si hay una toma por preguntar.
 *  - El texto se dice tal como lo escribió la familia, sin IA. Le hablamos de tú.
 */
import { minutesOf, mxNow } from './time';

export const NEWS_FROM_HHMM = '11:30';

export type NewsIn = { id?: string; kind?: string | null; text: string; startDate: string; endDate?: string | null; toldOn?: string | null };

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** ¿La noticia vale el día `ymd`? Un cumpleaños, cada año en su mes y día (el 29 de febrero, el 28 en años no bisiestos). */
export function appliesOn(n: NewsIn, ymd: string): boolean {
  if (n.kind === 'CUMPLEANOS') {
    const md = n.startDate.slice(5);
    if (md === ymd.slice(5)) return true;
    return md === '02-29' && ymd.slice(5) === '02-28' && !isLeap(Number(ymd.slice(0, 4)));
  }
  return n.startDate <= ymd && ymd <= (n.endDate || n.startDate);
}

/** Las noticias del día, cumpleaños primero. */
export const newsOn = <T extends NewsIn>(items: readonly T[], ymd: string): T[] =>
  items.filter((n) => appliesOn(n, ymd)).sort((a, b) => (a.kind === 'CUMPLEANOS' ? 0 : 1) - (b.kind === 'CUMPLEANOS' ? 0 : 1));

/** ¿Ya es hora de decirlas por iniciativa propia? (desde las 11:30, CDMX) */
export const newsTime = (now: Date) => mxNow(now).minutes >= minutesOf(NEWS_FROM_HHMM);

/** Lo que se le dice. Vacío si no hay noticias. */
export function newsSpeech(items: readonly NewsIn[]): string {
  const texts = items.map((n) => n.text.trim().replace(/[.!]*$/, '.')).filter((t) => t.length > 1);
  if (texts.length === 0) return '';
  return texts.length === 1 ? `Tengo una noticia de la familia. ${texts[0]}` : `Tengo noticias de la familia. ${texts.join(' ')}`;
}

/** Texto de un cumpleaños: "Hoy, 16 de diciembre, es el cumpleaños de tu hijo Alejandro." */
export function birthdayText(o: { name: string; relationship?: string; date: string }): string {
  const day = `${Number(o.date.slice(8, 10))} de ${MONTHS[Number(o.date.slice(5, 7)) - 1]}`;
  const rel = o.relationship?.trim();
  return `Hoy, ${day}, es el cumpleaños de ${rel ? `tu ${rel} ` : ''}${o.name.trim()}.`;
}
