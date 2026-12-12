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

// ---- "¿Mañana viene Rosa?" / "¿Hasta cuándo viene la cuidadora?" (voz: tableta y Alexa) ----------------------

const WEEKDAYS_N = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** El día por el que pregunta: hoy, mañana, pasado mañana, un día de la semana (el próximo) o una fecha ISO (Alexa). */
export function askedDay(utterance: string, today: string): string | null {
  const t = strip(utterance);
  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  if (/pasado manana/.test(t)) return addDays(today, 2);
  if (/\bmanana\b/.test(t)) return addDays(today, 1);
  if (/\bhoy\b/.test(t)) return today;
  const wd = WEEKDAYS_N.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
  if (wd >= 0) {
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    return addDays(today, (wd - now + 7) % 7);
  }
  return null;
}

/** "hoy", "mañana", "el jueves" (esta semana) o "el jueves 24". */
function whenText(ymd: string, today: string): string {
  if (ymd === today) return 'hoy';
  if (ymd === addDays(today, 1)) return 'mañana';
  const d = new Date(`${ymd}T12:00:00Z`);
  const day = DAYS[d.getUTCDay()];
  return ymd <= addDays(today, 6) ? `el ${day}` : `el ${day} ${d.getUTCDate()}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Respuesta a "¿mañana viene Rosa?" o "¿hasta cuándo viene la cuidadora?", con lo que la familia anotó en Cuidadora y
 * respaldo. Le hablamos de tú. Si un día queda sin nadie, no se le asusta: "tu familia está viendo quién te acompaña".
 * `caregivers`: nombres de las cuidadoras del equipo (la primera es la de siempre).
 */
export function caregiverReply(o: { utterance: string; caregivers: string[]; entries: readonly CoverageIn[]; now: Date; horizonDays?: number }): string {
  const today = mxNow(o.now).ymd;
  const t = strip(o.utterance);
  const named = o.caregivers.find((c) => t.includes(strip(c.split(' ')[0])));
  const who = named ?? o.caregivers[0];
  if (!who) return 'Todavía no tengo anotada a tu cuidadora. Pregúntale a tu familia.';
  const first = who.split(' ')[0];

  const dayLine = (ymd: string): string => {
    const d = dayCoverage(o.entries, ymd);
    const when = whenText(ymd, today);
    const rests = d.resting.some((r) => strip(r).startsWith(strip(first)));
    if (!rests) return `Sí, ${when} viene ${first}.`;
    if (d.covering.length) return `${cap(when)} ${first} descansa. Te acompaña ${list(d.covering)}.`;
    return `${cap(when)} ${first} descansa. Tu familia está viendo quién te acompaña y te va a avisar.`;
  };

  const day = askedDay(o.utterance, today);
  const untilQ = /hasta cuando|cuando (descansa|regresa|vuelve|se va|le toca descansar)|cuando no viene/.test(t);
  if (!untilQ) return dayLine(day ?? today);

  // "¿Hasta cuándo viene?": el próximo descanso anotado y cuándo regresa.
  const days = nextDays(o.now, o.horizonDays ?? 14);
  const restsOn = (ymd: string) => dayCoverage(o.entries, ymd).resting.some((r) => strip(r).startsWith(strip(first)));
  const i = days.findIndex(restsOn);
  if (i < 0) return `${first} viene todos los días. No tiene descansos anotados en las próximas dos semanas.`;
  let j = i;
  while (j + 1 < days.length && restsOn(days[j + 1])) j++;
  const back = j + 1 < days.length ? ` Regresa ${whenText(days[j + 1], today)}.` : '';
  const until = i > 0 ? `${first} viene hasta ${whenText(days[i - 1], today)}. ` : '';
  if (j === i) return `${until}${dayLine(days[i])}${back}`;
  return `${until}${first} descansa de ${whenText(days[i], today).replace(/^el /, '')} a ${whenText(days[j], today).replace(/^el /, '')}.${back}`;
}
