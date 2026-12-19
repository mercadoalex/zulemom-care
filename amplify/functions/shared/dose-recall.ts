/**
 * "¿Ya me tomé la Diosmina de las 12?": la persona mayor pregunta si ya se tomó una medicina y se le contesta con lo
 * que está anotado hoy. Lógica pura (sin AWS), la usan voice-brain (tableta y Alexa) y las pruebas.
 *
 * Regla de seguridad: nunca se le dice que se la tome. Si no hay registro de una toma que ya pasó, se le pide que
 * pregunte a quien la cuida, para no tomarla dos veces.
 */
import { normalize } from '../voice-brain/classify';
import { pick, type Address } from './address';
import { hhmmMx } from './time';
import { spokenTime } from './tv';

export type RecallMed = { id: string; name: string };
export type RecallDose = { id: string; medicationId: string; scheduledAt: string; status?: string | null; recordedAt?: string | null; recordedBy?: string | null };

const NUM: Record<string, number> = { una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };

/** La hora que menciona ("de las 12", "a las 8:30", "de la una"), en horas de 0 a 23 si dice de la tarde o noche. */
export function hourIn(utterance: string): number | undefined {
  const t = normalize(utterance);
  const m = t.match(/(?:de|a)? ?(?:las|la) (\d{1,2}|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)(?::\d{2})?/) ?? t.match(/\b(\d{1,2}):\d{2}\b/);
  if (!m) return undefined;
  let h = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM[m[1]];
  if (h === undefined || h > 23) return undefined;
  if (h < 12 && /(de la tarde|de la noche|en la tarde|en la noche|pm)/.test(t)) h += 12;
  return h;
}

/** Las medicinas que nombra (por la primera palabra de su nombre: "Losartán 50 mg" se reconoce como "losartan"). */
export function medsIn(utterance: string, meds: RecallMed[]): RecallMed[] {
  const t = normalize(utterance);
  return meds.filter((m) => {
    const word = normalize(m.name).split(/[^a-z0-9]+/).find((w) => w.length >= 4);
    return !!word && t.includes(word);
  });
}

const firstWord = (name: string) => name.trim().split(/\s+/)[0];

/**
 * La respuesta. `doses`: las tomas de HOY (día de la Ciudad de México). `nameOf(recordedBy)`: nombre de quien la anotó
 * ("voz" = ella misma, por voz). `now`: para saber si una toma ya pasó.
 */
export function recallReply(utterance: string, meds: RecallMed[], doses: RecallDose[], now: Date, nameOf: (recordedBy: string) => string | undefined, a: Address = 'TU'): string {
  const u = pick(a);
  const named = medsIn(utterance, meds);
  const hour = hourIn(utterance);
  const medName = (id: string) => meds.find((m) => m.id === id)?.name ?? u('tu medicina', 'su medicina');
  const at = (d: RecallDose) => spokenTime(hhmmMx(new Date(d.scheduledAt)));
  const byWhom = (d: RecallDose) => {
    if (!d.recordedBy) return '';
    if (d.recordedBy === 'voz') return u(' Tú me lo dijiste.', ' Usted me lo dijo.');
    const n = nameOf(d.recordedBy);
    return n ? ` La anotó ${n}.` : '';
  };

  // Sin una medicina de su lista en la frase: el resumen del día (sirve también si dice un nombre que no está).
  if (named.length === 0) {
    const taken = doses.filter((d) => d.status === 'TAKEN').sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    const left = doses.filter((d) => d.status === 'PENDING' && new Date(d.scheduledAt).getTime() > now.getTime() - 60 * 60_000).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    if (!doses.length) return u('Hoy no tienes medicinas anotadas.', 'Hoy no tiene medicinas anotadas.');
    const list = (xs: RecallDose[]) => xs.map((d) => `${firstWord(medName(d.medicationId))} de ${at(d)}`).join(', ');
    const parts = [taken.length ? u(`Hoy ya te tomaste: ${list(taken)}.`, `Hoy ya se tomó: ${list(taken)}.`) : 'Hoy todavía no tengo anotada ninguna toma.'];
    if (left.length) parts.push(u(`Te falta: ${list(left)}.`, `Le falta: ${list(left)}.`));
    return parts.join(' ');
  }

  const med = named[0];
  const ofMed = doses.filter((d) => d.medicationId === med.id).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const n = firstWord(med.name);
  if (ofMed.length === 0) return u(`Hoy no te toca ${n}.`, `Hoy no le toca ${n}.`);
  const hourOf = (d: RecallDose) => Number(hhmmMx(new Date(d.scheduledAt)).slice(0, 2));
  // Con hora: la toma de esa hora (o la de 12 horas después, "las 8" puede ser de la noche). Sin hora: la última que ya
  // tocaba, o la siguiente si todavía no toca ninguna.
  let dose: RecallDose | undefined;
  if (hour !== undefined) dose = ofMed.find((d) => hourOf(d) === hour) ?? ofMed.find((d) => hourOf(d) === (hour + 12) % 24);
  if (!dose) {
    const past = ofMed.filter((d) => new Date(d.scheduledAt).getTime() <= now.getTime() + 5 * 60_000);
    dose = past[past.length - 1] ?? ofMed[0];
  }
  if (hour !== undefined && hourOf(dose) !== hour && hourOf(dose) !== (hour + 12) % 24) {
    return u(`A esa hora no te toca ${n}. Hoy te toca a ${ofMed.map(at).join(' y a ')}.`, `A esa hora no le toca ${n}. Hoy le toca a ${ofMed.map(at).join(' y a ')}.`);
  }

  const when = at(dose);
  if (dose.status === 'TAKEN') {
    const took = dose.recordedAt ? ` Quedó anotada a ${spokenTime(hhmmMx(new Date(dose.recordedAt)))}.` : '';
    return `${u(`Sí. Ya te tomaste ${n} de ${when}.`, `Sí. Ya se tomó ${n} de ${when}.`)}${took}${byWhom(dose)}`;
  }
  if (dose.status === 'REFUSED') return `${u(`Tengo anotado que ${n} de ${when} no la quisiste tomar.`, `Tengo anotado que ${n} de ${when} no la quiso tomar.`)}${byWhom(dose)}`;
  if (new Date(dose.scheduledAt).getTime() > now.getTime()) return u(`Todavía no. ${n} te toca a ${when}.`, `Todavía no. ${n} le toca a ${when}.`);
  // Ya pasó la hora y no hay registro (PENDING o MISSED): no se le dice que se la tome.
  return u(`No tengo anotado que te hayas tomado ${n} de ${when}. Antes de tomarla, pregúntale a quien te cuida, para no tomarla dos veces.`, `No tengo anotado que se haya tomado ${n} de ${when}. Antes de tomarla, pregúntele a quien la cuida, para no tomarla dos veces.`);
}
