import { hhmmMx, minutesOf, mxLocalToUtc, mxNow } from '../../amplify/functions/shared/time';

/**
 * Lógica pura del TIMELINE de /hoy: convierte tomas (DoseEvent, instante UTC) y programas de TV
 * (TvRoutine.scheduledTime "HH:mm" en America/Mexico_City) en una lista ordenada por hora local,
 * y calcula dónde va la línea de "ahora". Sin React ni estado: se puede probar directo.
 */

export type TimelineItem = {
  id: string;
  kind: 'dose' | 'tv';
  title: string;
  detail?: string;
  /** Minutos desde medianoche en America/Mexico_City (0-1439). */
  minutes: number;
  /** Instante UTC ISO del inicio (la dosis trae su hora; la TV se convierte con ymd). */
  startIso: string;
};

export type DoseInput = { id: string; scheduledAt: string };
export type TvInput = {
  id: string;
  phrase: string;
  description?: string | null;
  scheduledTime?: string | null;
  daysOfWeek?: (number | null)[] | null;
  active?: boolean | null;
};

/** Minutos del día (CDMX) de un instante UTC ISO. 15:00Z = 09:00 en CDMX (UTC-6) = 540. */
export function minutesFromIso(iso: string): number {
  return mxNow(new Date(iso)).minutes;
}

/** ¿Aplica este programa de TV hoy? Activo, con hora, y el día está (vacío = todos). */
export function tvDueToday(tv: TvInput, weekday: number): boolean {
  if (tv.active === false || !tv.scheduledTime) return false;
  const days = tv.daysOfWeek ?? [];
  return days.length === 0 || days.includes(weekday);
}

/** Una toma del día, como item del timeline (medicina y dosis las pone quien llama). */
export function doseToItem(
  dose: DoseInput,
  med: { name?: string; dose?: string | null } | undefined,
): TimelineItem {
  return {
    id: dose.id,
    kind: 'dose',
    title: med?.name ?? 'Medicina',
    detail: med?.dose ?? undefined,
    minutes: minutesFromIso(dose.scheduledAt),
    startIso: dose.scheduledAt,
  };
}

/** Un programa de TV de hoy: "07:30" local de CDMX se convierte a instante UTC con el ymd de hoy. */
export function tvToItem(tv: TvInput, ymd: string, weekday: number): TimelineItem | null {
  if (!tvDueToday(tv, weekday)) return null;
  const hhmm = tv.scheduledTime!;
  return {
    id: tv.id,
    kind: 'tv',
    title: tv.description ?? tv.phrase,
    minutes: minutesOf(hhmm),
    startIso: mxLocalToUtc(ymd, hhmm).toISOString(),
  };
}

/** Lista ordenada de menor a mayor hora local; a hora igual, primero la TV (arranca el hábito). */
export function sortTimeline(items: TimelineItem[]): TimelineItem[] {
  return [...items].sort((a, b) => a.minutes - b.minutes || (a.kind === b.kind ? 0 : a.kind === 'tv' ? -1 : 1));
}

/** Índice donde va la línea de "ahora": tras los items cuyo inicio ya pasó, antes del resto. */
export function nowIndex(items: TimelineItem[], now: Date): number {
  const nowMinutes = mxNow(now).minutes;
  return items.filter((i) => i.minutes < nowMinutes).length;
}

/** Etiqueta de la línea: "Ahora 09:42" (24 h en la zona de la casa). */
export function nowLabel(now: Date): string {
  return `Ahora ${hhmmMx(now)}`;
}

export type StatusKey = 'gray' | 'yellow' | 'green' | 'red';
export type ItemStatus = { key: StatusKey; label: string; icon: string };

/** Ventana (min) alrededor de la hora programada: antes = "toca pronto", después = "toca ahora". */
export const STATUS_WINDOW_MIN = 30;

/**
 * Estado de un item del timeline, calculado con la hora de la casa (America/Mexico_City).
 * `record` es el estado guardado de la toma (TAKEN, MISSED, REFUSED, PENDING) o undefined si no hay registro.
 * Gris: faltan más de 30 min. Amarillo: de 30 min antes a 30 min después, sin registro.
 * Verde: TAKEN, o programa de TV cuya hora ya pasó. Rojo: MISSED, REFUSED, o más de 30 min tarde sin registro.
 */
export function itemStatus(item: Pick<TimelineItem, 'kind' | 'minutes'>, record: string | null | undefined, now: Date): ItemStatus {
  const done: ItemStatus = { key: 'green', label: 'Hecho', icon: '✔' };
  const missed: ItemStatus = { key: 'red', label: 'No se hizo', icon: '✖' };
  if (record === 'TAKEN') return done;
  if (record === 'MISSED' || record === 'REFUSED') return missed;
  const diff = mxNow(now).minutes - item.minutes; // > 0: ya pasó la hora
  if (item.kind === 'tv' && diff >= 0) return done;
  if (diff > STATUS_WINDOW_MIN) return missed;
  if (diff > 0) return { key: 'yellow', label: 'Toca ahora', icon: '⏰' };
  if (diff >= -STATUS_WINDOW_MIN) return { key: 'yellow', label: diff === 0 ? 'Toca ahora' : 'Toca pronto', icon: '⏰' };
  return { key: 'gray', label: 'Pendiente', icon: '○' };
}
