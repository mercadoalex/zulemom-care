/**
 * Plan de respaldo: quién cuida cada día. TypeScript puro (web, check-doses y pruebas). Fechas en America/Mexico_City.
 *
 * Una cuidadora de planta descansa algunos días y a veces falta. Cada registro de CareCoverage dice, para una fecha,
 * que alguien DESCANSA (o falta) o que alguien la CUBRE. Un día queda SIN CUIDADORA si alguien descansa y nadie lo
 * cubre. Entonces la familia ve el día en rojo, recibe un aviso y puede pedir un reemplazo a sus agencias o suplentes.
 * La app no recomienda agencias ni manda mensajes por su cuenta: arma el mensaje y la familia lo envía.
 */
import { minutesOf, mxLocalToUtc, mxNow } from './time';

export type CoverageIn = { date: string; kind?: string | null; who: string; note?: string | null };
export type DayCoverage = { ymd: string; resting: string[]; covering: string[]; uncovered: boolean };

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** A partir de esta hora (CDMX) se avisa de un día sin cuidadora: el de hoy y el de mañana. */
export const COVERAGE_ALERT_HHMM = '08:00';

/** "sábado 13 de diciembre" */
export function dayName(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
}

/** Los próximos `n` días (CDMX), empezando hoy. */
export function nextDays(now: Date, n: number): string[] {
  const noon = mxLocalToUtc(mxNow(now).ymd, '12:00').getTime();
  return Array.from({ length: n }, (_, i) => mxNow(new Date(noon + i * 86_400_000)).ymd);
}

export function dayCoverage(entries: readonly CoverageIn[], ymd: string): DayCoverage {
  const of = (k: string) => [...new Set(entries.filter((e) => e.date === ymd && e.kind === k).map((e) => e.who))];
  const resting = of('DESCANSO');
  const covering = of('CUBRE');
  return { ymd, resting, covering, uncovered: resting.length > 0 && covering.length === 0 };
}

/** Días sin cuidadora en los próximos `n` días. */
export const gaps = (entries: readonly CoverageIn[], now: Date, n = 14) => nextDays(now, n).map((d) => dayCoverage(entries, d)).filter((d) => d.uncovered);

const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

/**
 * Aviso a la familia: hoy o mañana sin cuidadora, desde las 8:00. Uno por fecha (el texto lleva la fecha; check-doses
 * no lo repite si ya existe).
 */
export function coverageAlerts(name: string, entries: readonly CoverageIn[], now: Date): { severity: 'DECISION'; reason: string; key: string }[] {
  if (mxNow(now).minutes < minutesOf(COVERAGE_ALERT_HHMM)) return [];
  const [today, tomorrow] = nextDays(now, 2);
  return [today, tomorrow]
    .map((ymd) => dayCoverage(entries, ymd))
    .filter((d) => d.uncovered)
    .map((d) => {
      const when = d.ymd === today ? 'hoy' : 'mañana';
      const key = `sin cuidadora el ${dayName(d.ymd)}`;
      return { severity: 'DECISION' as const, key, reason: `${name}: ${when} no hay quien la cuide (${key}; descansa ${list(d.resting)}). Pidan un reemplazo en la app.` };
    });
}

/** El mensaje para pedir un reemplazo. Sin datos de salud detallados: la familia agrega lo que quiera antes de enviarlo. */
export function replacementMessage(o: { from?: string; elder: string; age?: number; needs?: string; dates: string[]; hours?: string }): string {
  const who = o.age ? `${o.elder}, de ${o.age} años` : o.elder;
  const when = o.dates.length ? list(o.dates.map(dayName)) : 'los próximos días';
  return [
    `Hola${o.from ? `, soy ${o.from}` : ''}.`,
    `Buscamos una cuidadora para ${who}${o.needs ? ` (${o.needs})` : ''}, para el ${when}${o.hours ? `, de ${o.hours}` : ''}.`,
    '¿Nos pueden apoyar? Les podemos mandar una ficha con sus medicinas y cuidados. Gracias.',
  ].join(' ');
}

/** Enlaces para contactar (los abre el teléfono). WhatsApp necesita el número con código de país, sin "+". */
export const whatsappUrl = (phoneE164: string, text: string) => `https://wa.me/${phoneE164.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
export const telUrl = (phoneE164: string) => `tel:${phoneE164.replace(/[^\d+]/g, '')}`;
export const mailUrl = (email: string, subject: string, body: string) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
