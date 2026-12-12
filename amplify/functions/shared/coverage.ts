/**
 * Plan de respaldo: quién cuida cada día. TypeScript puro (web, check-doses y pruebas). Fechas en America/Mexico_City.
 *
 * La cuidadora descansa algunos días y a veces falta. Cada registro de CareCoverage dice, para una fecha,
 * que alguien DESCANSA (o falta) o que alguien la CUBRE. Un día queda SIN CUIDADORA si alguien descansa y nadie lo
 * cubre. Entonces la familia ve el día en rojo, recibe un aviso y puede pedir un reemplazo a sus agencias o suplentes.
 * La app no recomienda agencias ni manda mensajes por su cuenta: arma el mensaje y la familia lo envía.
 */
import { minutesOf, mxLocalToUtc, mxNow } from './time';

export type CoverageIn = { date: string; kind?: string | null; who: string; note?: string | null };
/** `searching`: el día sigue sin cuidadora, pero la familia ya lo marcó "por definir" (está buscando quién la cubra). */
export type DayCoverage = { ymd: string; resting: string[]; covering: string[]; uncovered: boolean; searching: boolean };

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

const ymdOf = (d: Date) => d.toISOString().slice(0, 10);

/** `ymd` movido `n` días: addDays('2026-12-11', -7) = '2026-12-04'. */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return ymdOf(d);
}

/** Primer día del mes de `ymd`, movido `delta` meses: monthStart('2026-12-11', 1) = '2027-01-01'. */
export function monthStart(ymd: string, delta = 0): string {
  const [y, m] = ymd.split('-').map(Number);
  return ymdOf(new Date(Date.UTC(y, m - 1 + delta, 1, 12)));
}

/** Semanas (lunes a domingo) que cubren el mes que empieza en `first`. Los días de otros meses también van. */
export function monthGrid(first: string): string[][] {
  const start = new Date(`${first}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const month = first.slice(0, 7);
  const weeks: string[][] = [];
  const d = new Date(start);
  do {
    weeks.push(Array.from({ length: 7 }, () => {
      const out = ymdOf(d);
      d.setUTCDate(d.getUTCDate() + 1);
      return out;
    }));
  } while (ymdOf(d).slice(0, 7) === month);
  return weeks;
}

/** "diciembre de 2026" */
export const monthName = (first: string) => `${MONTHS[Number(first.slice(5, 7)) - 1]} de ${first.slice(0, 4)}`;

export function dayCoverage(entries: readonly CoverageIn[], ymd: string): DayCoverage {
  const of = (k: string) => [...new Set(entries.filter((e) => e.date === ymd && e.kind === k).map((e) => e.who))];
  const resting = of('DESCANSO');
  const covering = of('CUBRE');
  const uncovered = resting.length > 0 && covering.length === 0;
  return { ymd, resting, covering, uncovered, searching: uncovered && entries.some((e) => e.date === ymd && e.kind === 'PENDIENTE') };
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
      const next = d.searching ? 'Sigue por definir quién la cubre.' : 'Pidan un reemplazo en la app.';
      return { severity: 'DECISION' as const, key, reason: `${name}: ${when} no hay quien la cuide (${key}; descansa ${list(d.resting)}). ${next}` };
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
/**
 * Sitio web escrito a mano ("cuidarte.mx", "https://cuidarte.mx/contacto") como URL https. Solo http(s); null si
 * está vacío o no es una dirección válida.
 */
export function websiteUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && !/\s/.test(s) ? u.toString() : null;
  } catch {
    return null;
  }
}
export const mailUrl = (email: string, subject: string, body: string) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
