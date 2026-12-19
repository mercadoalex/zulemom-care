/**
 * Recordatorios de Alexa (Reminders API). Lógica pura: qué recordatorios deben existir, cuáles crear o borrar
 * y el cuerpo de cada solicitud. Las llamadas a la API viven en alexa-handler (necesitan el token de una
 * solicitud de Alexa). Una skill personalizada NO puede empezar una conversación sola: por eso se usan
 * recordatorios, que Alexa dice en voz alta a la hora de cada toma y piden abrir la skill.
 */
import { pick, type Address } from './address';
import { minutesOf, mxNow, TZ } from './time';

export const REMINDERS_SCOPE = 'alexa::alerts:reminders:skill:readwrite';

/** Horas "HH:mm" únicas y ordenadas de las medicinas activas. */
export function desiredTimes(meds: { schedule?: (string | null)[] | null; active?: boolean | null }[]): string[] {
  const set = new Set<string>();
  for (const m of meds) {
    if (m.active === false) continue;
    for (const h of m.schedule ?? []) if (h && !Number.isNaN(minutesOf(h))) set.add(h);
  }
  return [...set].sort();
}

/** `text`: lo que dice el recordatorio. Los guardados antes de que existiera (o con otro texto) se vuelven a crear. */
export type StoredReminder = { token: string; name: string; text?: string };
export type StoredReminders = Record<string, StoredReminder>;

/** Qué crear y qué borrar. Un recordatorio con otro texto (otro nombre, o una redacción nueva) se borra y se vuelve a crear. */
export function planReminderSync(desired: string[], stored: StoredReminders, name: string, a: Address = 'TU'): { create: string[]; remove: { hhmm: string; token: string }[] } {
  const remove = Object.entries(stored)
    .filter(([hhmm, r]) => !desired.includes(hhmm) || r.name !== name || r.text !== reminderText(name, a))
    .map(([hhmm, r]) => ({ hhmm, token: r.token }));
  const removed = new Set(remove.map((r) => r.hhmm));
  const create = desired.filter((h) => !stored[h] || removed.has(h));
  return { create, remove };
}

export const reminderText = (name: string, a: Address = 'TU'): string => pick(a)(`${name}, es hora de tu pastilla. Di: Alexa, abre mi cuidadora`, `${name}, es hora de su pastilla. Diga: Alexa, abre mi cuidadora`);
export const plannedReminderTexts = (times: string[], name: string, a: Address = 'TU'): string[] => times.map(() => reminderText(name, a));

/** Cuerpo de ReminderRequest: diario, a la hora local de CDMX, empezando en la próxima ocurrencia. */
export function buildReminderRequest(hhmm: string, name: string, now: Date = new Date(), a: Address = 'TU') {
  const { minutes, ymd } = mxNow(now);
  let day = ymd;
  if (minutesOf(hhmm) <= minutes) {
    const [y, m, d] = ymd.split('-').map(Number);
    day = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  }
  return {
    requestTime: now.toISOString(),
    trigger: {
      type: 'SCHEDULED_ABSOLUTE' as const,
      scheduledTime: `${day}T${hhmm}:00`,
      timeZoneId: TZ,
      recurrence: { freq: 'DAILY' as const },
    },
    alertInfo: { spokenInfo: { content: [{ locale: 'es-MX', text: reminderText(name, a) }] } },
    pushNotification: { status: 'ENABLED' as const },
  };
}

export const parseStored = (json?: string | null): StoredReminders => {
  try {
    const v = JSON.parse(json ?? '{}');
    return v && typeof v === 'object' ? (v as StoredReminders) : {};
  } catch {
    return {};
  }
};
