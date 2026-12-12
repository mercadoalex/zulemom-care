/**
 * Pastillero semanal: 7 cajitas (una por día, cada una de un color) con 3 compartimentos: mañana, tarde y noche.
 * TypeScript puro: lo usan la web, la pregunta de la pastilla (tableta y Alexa) y las pruebas. Horas "HH:mm" en CDMX.
 *
 * Cada hora de una medicina va en un compartimento. Por omisión sale de la hora (mañana antes de las 12:00, tarde de
 * 12:00 a 18:00, noche desde las 18:00); la familia puede elegir otro o marcarla "fuera del pastillero" (gotas, insulina…).
 * Se guarda en Medication.compartments, en el mismo orden que Medication.schedule ('' = según la hora).
 */
import { minutesOf } from './time';

export type Compartment = 'MANANA' | 'TARDE' | 'NOCHE';
export type CompartmentChoice = Compartment | 'FUERA' | '';

export const COMPARTMENTS: { id: Compartment; label: string; en: string; fromHHMM: string }[] = [
  { id: 'MANANA', label: 'mañana', en: 'morning', fromHHMM: '00:00' },
  { id: 'TARDE', label: 'tarde', en: 'afternoon', fromHHMM: '12:00' },
  { id: 'NOCHE', label: 'noche', en: 'night', fromHHMM: '18:00' },
];

/** Colores del pastillero de la casa (domingo = 0). `ink` es el color de texto legible sobre `bg`. */
export const DAY_COLORS: { day: string; en: string; color: string; colorEn: string; bg: string; ink: string }[] = [
  { day: 'domingo', en: 'Sunday', color: 'rosa', colorEn: 'pink', bg: '#ff4f9a', ink: '#000' },
  { day: 'lunes', en: 'Monday', color: 'naranja', colorEn: 'orange', bg: '#ff8a1f', ink: '#000' },
  { day: 'martes', en: 'Tuesday', color: 'amarilla', colorEn: 'yellow', bg: '#ffd21f', ink: '#000' },
  { day: 'miércoles', en: 'Wednesday', color: 'verde', colorEn: 'green', bg: '#4cc94c', ink: '#000' },
  { day: 'jueves', en: 'Thursday', color: 'azul claro', colorEn: 'light blue', bg: '#4fd0f0', ink: '#000' },
  { day: 'viernes', en: 'Friday', color: 'azul', colorEn: 'blue', bg: '#2f6fe0', ink: '#fff' },
  { day: 'sábado', en: 'Saturday', color: 'morada', colorEn: 'purple', bg: '#8a4fd8', ink: '#fff' },
];

/** El compartimento que le toca a una hora, sin elegir otro. */
export function autoCompartment(hhmm: string): Compartment {
  const m = minutesOf(hhmm);
  if (m >= minutesOf('18:00')) return 'NOCHE';
  if (m >= minutesOf('12:00')) return 'TARDE';
  return 'MANANA';
}

export const compartmentLabel = (c: Compartment) => COMPARTMENTS.find((x) => x.id === c)!.label;

type MedLike = { schedule?: (string | null)[] | null; compartments?: (string | null)[] | null };

/** Dónde va la toma de las `hhmm` de esta medicina: un compartimento, o null si va fuera del pastillero. */
export function compartmentFor(med: MedLike, hhmm: string): Compartment | null {
  const i = (med.schedule ?? []).indexOf(hhmm);
  const choice = (i >= 0 ? med.compartments?.[i] : '') ?? '';
  if (choice === 'FUERA') return null;
  if (choice === 'MANANA' || choice === 'TARDE' || choice === 'NOCHE') return choice;
  return autoCompartment(hhmm);
}

/** "jueves, cajita azul claro, compartimento de la tarde" (weekday: 0 = domingo). */
export function boxText(weekday: number, c: Compartment): string {
  const d = DAY_COLORS[weekday];
  return `${d.day}, cajita ${d.color}, compartimento de la ${compartmentLabel(c)}`;
}

/**
 * Qué va en cada compartimento (igual los 7 días: los horarios son diarios). Para la guía de llenado y la ficha.
 * `outside` son las tomas que van fuera del pastillero.
 */
export function pillboxContents<T extends MedLike & { name: string }>(meds: readonly T[]) {
  const by: Record<Compartment, { med: T; hhmm: string }[]> = { MANANA: [], TARDE: [], NOCHE: [] };
  const outside: { med: T; hhmm: string }[] = [];
  for (const med of meds) {
    for (const hhmm of (med.schedule ?? []).filter((h): h is string => !!h)) {
      const c = compartmentFor(med, hhmm);
      (c ? by[c] : outside).push({ med, hhmm });
    }
  }
  const order = (a: { hhmm: string; med: T }, b: { hhmm: string; med: T }) => a.hhmm.localeCompare(b.hhmm) || a.med.name.localeCompare(b.med.name);
  for (const c of Object.keys(by) as Compartment[]) by[c].sort(order);
  return { by, outside: outside.sort(order) };
}
