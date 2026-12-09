/** Zona horaria de la casa. TODO: guardarla por Elder. México no tiene horario de verano desde 2022. */
export const TZ = 'America/Mexico_City';

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-MX', { timeZone: TZ, ...opts });

/** "03:45 p. m." */
export const formatTime = (iso: string | Date) => fmt({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** "HH:mm" 24 h en la zona de la casa. */
export function hhmm(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return p;
}

/** Día de la semana 0 (domingo) a 6 en la zona de la casa. */
export function weekday(d: Date = new Date()): number {
  const w = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(d);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w);
}

/** Instante ISO (UTC) de la medianoche local de hoy en la zona de la casa. */
export function startOfTodayIso(now: Date = new Date()): string {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now); // YYYY-MM-DD
  const off = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' })
    .formatToParts(now)
    .find((p) => p.type === 'timeZoneName')?.value;
  const m = off?.match(/GMT([+-]\d{2}):(\d{2})/);
  return new Date(`${ymd}T00:00:00${m ? `${m[1]}:${m[2]}` : 'Z'}`).toISOString();
}
