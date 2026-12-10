import { TZ, hhmmMx, longDateMx, mxLocalToUtc, mxNow } from '../../amplify/functions/shared/time';

/**
 * Hora de la casa en la web: se muestra y calcula en America/Mexico_City, se guarda en UTC.
 * La lógica vive en amplify/functions/shared/time.ts (la comparten las Lambdas).
 */
export { TZ };

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-MX', { timeZone: TZ, ...opts });

/** "03:45 p. m." */
export const formatTime = (iso: string | Date) => fmt({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** "HH:mm" 24 h en la zona de la casa. */
export const hhmm = (d: Date = new Date()) => hhmmMx(d);

/** Día de la semana 0 (domingo) a 6 en la zona de la casa. */
export const weekday = (d: Date = new Date()) => mxNow(d).weekday;

/** Fecha larga en la zona de la casa: "miércoles, 9 de diciembre de 2026". */
export const longDate = (d: Date = new Date()) => longDateMx(d);

/** Instante ISO (UTC) de la medianoche local de hoy en la zona de la casa. */
export const startOfTodayIso = (now: Date = new Date()) => mxLocalToUtc(mxNow(now).ymd, '00:00').toISOString();
