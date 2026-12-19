/**
 * Confirmación de medicinas por voz. TypeScript puro y sin I/O: lo usan voice-brain, check-doses,
 * alexa-handler y la tableta (/zulemom). Todas las horas se interpretan en America/Mexico_City.
 *
 * Reglas (seguridad): la persona mayor ya se ha saltado dosis, así que se le pregunta con calidez
 * y sin insistir:
 *   - Se pregunta de 5 min antes a 60 min después de la hora (solo dosis PENDING).
 *   - "Todavía no" pospone 15 min, máximo 2 veces; después ya no se le vuelve a preguntar.
 *   - Si no se entiende, se pregunta una vez más y se deja de preguntar.
 *   - A los 30 min sin confirmar: alerta DECISION a la familia (una sola). A los 60 min: MISSED.
 */
import { pick, type Address } from './address';
import { hhmmMx, minutesOf } from './time';

export const ASK_BEFORE_MIN = 5;
export const ASK_AFTER_MIN = 60;
export const SNOOZE_MIN = 15;
export const MAX_SNOOZES = 2;
/** Sin confirmar a los 30 min: alerta a la familia. */
export const ESCALATE_MIN = 30;
/** Sin confirmar a los 60 min: MISSED. */
export const MISSED_MIN = 60;
/** Máximo de veces que se repite la pregunta cuando no se entiende la respuesta. */
export const MAX_UNCLEAR = 1;

const MIN = 60_000;

export type DoseLike = {
  id: string;
  medicationId: string;
  scheduledAt: string;
  status?: string | null;
  snoozeCount?: number | null;
  snoozedUntil?: string | null;
  escalatedAt?: string | null;
};
export type MedLike = { name: string; purpose?: string | null };

export type DoseGroup<D extends DoseLike = DoseLike> = {
  scheduledAt: string;
  /** "HH:mm" en CDMX. */
  hhmm: string;
  doses: D[];
};

/**
 * Dosis por las que preguntar ahora: PENDING, de 5 min antes a 60 min después de su hora y que no estén
 * pospuestas. Se agrupan por hora (misma hora = una sola pregunta). Devuelve el grupo más antiguo.
 */
export function selectDosesToAsk<D extends DoseLike>(doses: D[], now: Date): DoseGroup<D> | null {
  const t = now.getTime();
  const eligible = doses.filter((d) => {
    if (d.status !== 'PENDING') return false;
    const at = new Date(d.scheduledAt).getTime();
    if (t < at - ASK_BEFORE_MIN * MIN || t > at + ASK_AFTER_MIN * MIN) return false;
    if (d.snoozedUntil && new Date(d.snoozedUntil).getTime() > t) return false;
    return true;
  });
  if (eligible.length === 0) return null;
  const first = eligible.map((d) => new Date(d.scheduledAt).getTime()).sort((a, b) => a - b)[0];
  const group = eligible.filter((d) => new Date(d.scheduledAt).getTime() === first);
  return { scheduledAt: new Date(first).toISOString(), hhmm: hhmmMx(new Date(first)), doses: group };
}

/** "09:00" -> "las 9", "13:30" -> "la 1 y 30", "21:15" -> "las 9 y 15". Sin "de la mañana": se usa en "pastillas de las 9". */
export function shortTime(hhmm: string): string {
  const total = minutesOf(hhmm);
  if (Number.isNaN(total)) return hhmm;
  const h12 = Math.floor(total / 60) % 12 === 0 ? 12 : Math.floor(total / 60) % 12;
  const min = total % 60;
  return `${h12 === 1 ? 'la' : 'las'} ${h12}${min ? ` y ${min}` : ''}`;
}

const joinNames = (names: string[]): string =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;

/** "la presión" -> "de la presión"; "el azúcar" -> "del azúcar". */
const withDe = (p: string): string => (/^de(l)? /i.test(p) ? p : /^el /i.test(p) ? `del ${p.slice(3)}` : `de ${p}`);

/**
 * Una dosis: "{name}, ¿ya te tomaste tu pastilla de la presión (Losartán)?" (sin propósito: "tu pastilla (Losartán)").
 * Varias a la misma hora: "{name}, ¿ya te tomaste tus pastillas de las 9: Losartán y Metformina?".
 */
export function questionText(name: string, meds: MedLike[], hhmm: string, a: Address = 'TU'): string {
  const u = pick(a);
  if (meds.length === 1) {
    const m = meds[0];
    const purpose = m.purpose?.trim();
    return `${name}, ${u('¿ya te tomaste tu pastilla', '¿ya se tomó su pastilla')}${purpose ? ` ${withDe(purpose)}` : ''} (${m.name})?`;
  }
  return `${name}, ${u('¿ya te tomaste tus pastillas', '¿ya tomó sus pastillas')} de ${shortTime(hhmm)}: ${joinNames(meds.map((m) => m.name))}?`;
}

/**
 * Con pastillero (todas las pastillas de esa hora en el mismo compartimento):
 * "{name}, es hora de tus pastillas de la tarde (Losartán y Metformina), en la cajita del jueves. ¿Ya te las tomaste?"
 * Una sola: "…es hora de tu pastilla de la tarde (Losartán)… ¿Ya te la tomaste?". `day` es el nombre del día ("jueves").
 */
export function pillboxQuestionText(name: string, meds: MedLike[], label: string, day: string, a: Address = 'TU'): string {
  const u = pick(a);
  const one = meds.length === 1;
  const pills = one ? u('tu pastilla', 'su pastilla') : u('tus pastillas', 'sus pastillas');
  const took = one ? u('¿Ya te la tomaste?', '¿Ya se la tomó?') : u('¿Ya te las tomaste?', '¿Ya se las tomó?');
  return `${name}, es hora de ${pills} de la ${label} (${joinNames(meds.map((m) => m.name))}), en la cajita del ${day}. ${took}`;
}

/** Texto para decir en voz alta y en pantalla cuando hay que preguntar por segunda vez. */
export const reaskText = (name: string, a: Address = 'TU'): string => pick(a)(`Perdón, ${name}, no te entendí bien. ¿Ya te tomaste tu pastilla? Di sí o no.`, `Perdón, ${name}, no le entendí bien. ¿Ya se tomó su pastilla? Diga sí o no.`);

export type Answer = 'TAKEN' | 'SNOOZE' | 'REFUSED' | 'UNCLEAR';

export const normalizeEs = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const REFUSE = /\bno (me )?(la |lo )?(quiero|pienso)\b|\bno (me )?(la |lo )?(voy|va) a (tomar|tomarla|tomarlo)|\bno voy a tomar|\bno la quiero|\bno quiero (tomar|pastilla|medicina|medicamento|nada)|\bya no (la |lo )?(quiero|voy)/;
const LATER = /\b(al rato|ahorita|ahoritita|mas tarde|en un rato|despues|luego|mas al rato|un momento|espere|esperese|ya voy|ya casi|ya mero|todavia|aun|en un ratito|dentro de un rato|rato)\b/;
const UNSURE = /\bno se\b(?! (preocupe|apure|apuren|moleste|ponga))|\bno me acuerdo\b|\bno recuerdo\b|\bnose\b|\bquien sabe\b|\bcreo que\b|\bno estoy segura\b|\bno estoy seguro\b|\bsera\b/;
const NOT_TAKEN = /\bno (me )?(la |lo |las |los )?(he |hemos )?(tomad[oa]s?|tom[eo]|tomo|tome|tome|tomaba)\b/;
const NO_BUT_YA = /\bno\b.*\b(pero|aunque|mas bien|sino)\b.*\bya\b|^no\b.*\bya (me )?(la |lo |las |los )?(tome|tomo|tomado|bebi|trague)\b|\bya (me )?(la |lo |las |los )?(tome|tomado)\b.*\bpero\b.*\bno\b/;
const YES = /^(si|sip|simon|claro|aja|ajam|afirmativo|correcto|ya|yap|ok|okey|listo|lista|ya si|si ya)\b|\b(ya|si) (me )?(la |lo |las |los )?(tome|tomo|tomado|bebi|trague|termine)\b|\bya (esta|quedo)\b|\bya lo hice\b|\bya la (tome|tomo)\b|\bsi (la |me la )?(tome|tomo|tome)\b|\bclaro que si\b/;
const NO = /^(no|nel|nop|nope|nada|negativo|ni modo)\b|\bno\b/;
const FUTURE_TAKE = /\b(ya )?(me )?(la |lo |las |los )?(voy a|voy|ire a|luego) (a )?(tomar|tomarla|tomarlo|tomo)\b|\bahorita (me )?(la |lo )?(tomo|tomare|voy)/;

/**
 * Interpreta lo que dijo la persona mayor al preguntarle si ya se tomó su pastilla.
 * Casos delicados, a propósito conservadores (equivocarse a "ya la tomó" es peligroso, y repetir una
 * dosis también): "no, pero ya me la tomé" y "no sé" NO se registran; se pregunta una vez más.
 *  - sí / ya / ya me la tomé                 -> TAKEN
 *  - no / todavía no / al rato / ahorita     -> SNOOZE
 *  - no quiero / no me la voy a tomar        -> REFUSED
 *  - lo demás o contradictorio               -> UNCLEAR
 */
export function parseAnswer(text: string): Answer {
  // "no se preocupe", "no pasa nada": cortesías que no son un "no" a la pregunta.
  const t = normalizeEs(text).replace(/\bno (se )?(preocupe|apure|apuren|moleste|ponga|hace falta|pasa nada|se preocupen)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return 'UNCLEAR';
  if (REFUSE.test(t)) return LATER.test(t) && !/\bnunca\b/.test(t) ? 'SNOOZE' : 'REFUSED';
  if (UNSURE.test(t)) return 'UNCLEAR';
  if (NO_BUT_YA.test(t)) return 'UNCLEAR';
  if (NOT_TAKEN.test(t)) return 'SNOOZE';
  if (FUTURE_TAKE.test(t)) return 'SNOOZE';
  if (/\b(todavia|aun|ahorita|al rato|mas tarde|ya voy|ya casi|ya mero)\b/.test(t) || (LATER.test(t) && !YES.test(t))) return 'SNOOZE';
  const yes = YES.test(t);
  const no = NO.test(t);
  if (yes && no) return 'UNCLEAR'; // "sí, no" / "no, sí"
  if (yes) return 'TAKEN';
  if (no) return 'SNOOZE';
  return 'UNCLEAR';
}

export type ReplyOutcome = 'TAKEN' | 'SNOOZE' | 'SNOOZE_LIMIT' | 'REFUSED' | 'REASK' | 'GIVE_UP';
export type ReplyDecision = {
  outcome: ReplyOutcome;
  replyText: string;
  /** SNOOZE: nuevo snoozeCount. */
  snoozeCount?: number;
  /** SNOOZE / SNOOZE_LIMIT: hasta cuándo no se vuelve a preguntar. */
  snoozedUntil?: string;
};

/**
 * Qué hacer con una respuesta. `snoozeCount` es el de las dosis del grupo (el mayor), `unclearCount` cuántas
 * veces seguidas no se entendió. Nunca presiona: tras el límite de pospuestas o de dudas, deja de preguntar
 * (la familia se entera por la alerta de los 30 min, no por insistir a la persona).
 */
export function decideReply(args: {
  answer: Answer;
  name: string;
  medNames: string[];
  scheduledAt: string;
  snoozeCount: number;
  unclearCount: number;
  now: Date;
  address?: Address;
}): ReplyDecision {
  const { answer, name, medNames, scheduledAt, snoozeCount, unclearCount, now } = args;
  const a = args.address ?? 'TU';
  const u = pick(a);
  const closeAt = new Date(new Date(scheduledAt).getTime() + ASK_AFTER_MIN * MIN).toISOString();
  switch (answer) {
    case 'TAKEN':
      return { outcome: 'TAKEN', replyText: `Muy bien, ${name}. ${u(`Ya anoté que te tomaste ${joinNames(medNames) || 'tu pastilla'}.`, `Ya anoté que se tomó ${joinNames(medNames) || 'su pastilla'}.`)}` };
    case 'REFUSED':
      return { outcome: 'REFUSED', replyText: u('Está bien, no pasa nada. Le aviso a tu familia para que lo sepan.', 'Está bien, no pasa nada. Le aviso a su familia para que lo sepan.') };
    case 'SNOOZE':
      if (snoozeCount >= MAX_SNOOZES) {
        return {
          outcome: 'SNOOZE_LIMIT',
          replyText: u(`Está bien, ${name}. Cuando te la tomes, avísame con calma.`, `Está bien, ${name}. Cuando se la tome, avíseme con calma.`),
          snoozedUntil: closeAt,
        };
      }
      return {
        outcome: 'SNOOZE',
        replyText: u(`Está bien, ${name}. Te recuerdo en ${SNOOZE_MIN} minutos.`, `Está bien, ${name}. Le recuerdo en ${SNOOZE_MIN} minutos.`),
        snoozeCount: snoozeCount + 1,
        snoozedUntil: new Date(now.getTime() + SNOOZE_MIN * MIN).toISOString(),
      };
    default:
      if (unclearCount < MAX_UNCLEAR) return { outcome: 'REASK', replyText: reaskText(name, a) };
      return {
        outcome: 'GIVE_UP',
        replyText: u(`No pasa nada, ${name}. Cuando te tomes tu pastilla, toca el botón o avísame.`, `No pasa nada, ${name}. Cuando se tome su pastilla, toque el botón o avíseme.`),
        snoozedUntil: closeAt,
      };
  }
}

export type EscalationAction = 'NONE' | 'ALERT' | 'MISSED';

/**
 * Escalamiento por dosis PENDING (lo ejecuta check-doses):
 *  - 30 min sin confirmar y sin aviso previo -> ALERT (una sola vez: se marca escalatedAt).
 *  - 60 min -> MISSED (la alerta del paso anterior ya cubre a la familia: no se repite).
 */
export function escalationAction(dose: DoseLike, now: Date): EscalationAction {
  if (dose.status !== 'PENDING') return 'NONE';
  const late = (now.getTime() - new Date(dose.scheduledAt).getTime()) / MIN;
  if (late >= MISSED_MIN) return 'MISSED';
  if (late >= ESCALATE_MIN && !dose.escalatedAt) return 'ALERT';
  return 'NONE';
}

/** "{name} no ha confirmado su pastilla de las 9" (varias a la misma hora: una sola alerta con los nombres). */
export function escalationReason(name: string, hhmm: string, medNames: string[]): string {
  const what = medNames.length > 1 ? 'sus pastillas' : 'su pastilla';
  return `${name} no ha confirmado ${what} de ${shortTime(hhmm)}${medNames.length ? ` (${joinNames(medNames)})` : ''}.`;
}

/** Etiqueta para /hoy de una dosis pendiente pospuesta: "Pospuesta 15 min (1/2)". */
export function snoozeLabel(dose: Pick<DoseLike, 'status' | 'snoozeCount'>): string | null {
  const n = dose.snoozeCount ?? 0;
  if (dose.status !== 'PENDING' || n <= 0) return null;
  return `Pospuesta ${SNOOZE_MIN} min (${Math.min(n, MAX_SNOOZES)}/${MAX_SNOOZES})`;
}

export { joinNames };
