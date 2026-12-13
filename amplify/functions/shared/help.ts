/**
 * "Necesito ayuda": qué necesita y a quién avisarle. TypeScript puro (voice-brain, alert-notifier, la web y las pruebas).
 *
 * Flujo acordado con la familia:
 *  1. Si dice "necesito ayuda" (sin más), se le pregunta "¿Qué necesitas?": algo práctico, se siente mal o es urgente.
 *     Si ya dijo una señal de alarma, o pide auxilio, NO se pregunta: se avisa de inmediato como urgencia.
 *  2. Si no contesta, o no se le entiende, es URGENTE (ante la duda, avisar de más). "No, nada" cancela.
 *  3. ALGO (la pomada, agua): a la cuidadora de turno; si no contesta en 5 min, o no hay nadie de turno, a la familia.
 *     MAL o URGENTE: a la familia y a la cuidadora de turno, de inmediato.
 * De "usted", como el resto de lo que le dice la voz (la pregunta de la pastilla, URGENCIA).
 */
import { ALARM as ALARM_RE } from '../voice-brain/classify';

export type Need = 'ALGO' | 'MAL' | 'URGENTE';
export type HelpAnswer = Need | 'NADA';

/** Minutos que se espera a la cuidadora antes de avisarle a la familia (solo ALGO). */
export const HELP_ESCALATE_MIN = 5;
/** Segundos que la tableta espera su respuesta a "¿Qué necesitas?" antes de tratarlo como urgente. */
export const HELP_ANSWER_SEC = 20;

export const HELP_QUESTION = '¿Qué necesita? ¿Algo, como su pomada o agua? ¿Se siente mal? ¿O es urgente?';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ').trim();

/** "Necesito ayuda" / "ayuda" sin más: hay que preguntarle qué necesita. "Auxilio", "llama a mi familia": urgente ya. */
export function isPlainHelp(utterance: string): boolean {
  const t = norm(utterance);
  return /\bayuda(me)?\b/.test(t) && !/auxilio|socorro|urgente|emergencia|familia|hij[oa]|niet[oa]|llama|ya ven|rapido/.test(t) && !ALARM_RE.test(t);
}

const URGENT = /urgente|emergencia|auxilio|socorro|rapido|ya ven|no puedo|ayudenme|me estoy/;
const BAD = /(me siento|estoy|ando) (muy )?mal|no me siento bien|me duele|dolor|mareada|mareo|nausea|vomit|fiebre|calentura|escalofrio|me siento rara/;
const NOTHING = /^(no|nada|ya no|no nada|no gracias|nada gracias|no ya|nada nada|ya nada|olvidalo|no es nada)( gracias)?$/;
const PRACTICAL = /\balgo\b|pomada|crema|agua|sed|hambre|comer|comida|cobija|frio|calor|bano|cambi|panal|almohada|lentes|anteojos|control|tele|radio|acomod|voltear|levantar|sentar|medicina|pastilla|telefono|celular|luz|ventana|cortina|te\b|cafe|jugo|galleta|rascar|comezon/;

/** Su respuesta a "¿Qué necesitas?". Lo que no se entiende es URGENTE. Los botones de la tableta mandan "algo", "me siento mal" o "es urgente". */
export function helpAnswer(utterance: string): HelpAnswer {
  const t = norm(utterance);
  if (!t || t === 'sin respuesta') return 'URGENTE';
  if (ALARM_RE.test(t) || URGENT.test(t)) return 'URGENTE';
  if (BAD.test(t)) return 'MAL';
  if (NOTHING.test(t)) return 'NADA';
  if (PRACTICAL.test(t)) return 'ALGO';
  return 'URGENTE';
}

const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

/** Lo que se le dice después de avisar. `onDuty`: nombres de quien está de turno. */
export function helpReply(answer: HelpAnswer, onDuty: string[]): string {
  if (answer === 'NADA') return 'Está bien. Si necesita algo, dígame "necesito ayuda".';
  if (answer === 'ALGO') return onDuty.length ? `Ya le avisé a ${list(onDuty)}. Ahorita viene.` : 'Ya le avisé a su familia. Alguien le va a contestar pronto.';
  if (answer === 'MAL') return `Ya les avisé a ${onDuty.length ? `${list(onDuty)} y a ` : ''}su familia. Quédese tranquila. Si le duele el pecho o le falta el aire, dígamelo.`;
  return 'Ya avisé a su familia ahora mismo. Quédese tranquila y no se levante. Si se siente muy mal, llame al 911.';
}

/** El motivo de la alerta (lo que ve la familia). */
export function helpReason(name: string, answer: Need, utterance: string): string {
  // Lo que dijo, entre comillas; no las frases de los botones de la tableta ni el silencio.
  const said = utterance.trim() && !['sin respuesta', 'necesito algo', 'me siento mal', 'es urgente', 'algo'].includes(norm(utterance)) ? `: "${utterance.trim().slice(0, 120)}"` : '';
  if (answer === 'ALGO') return `${name} necesita algo${said}`;
  if (answer === 'MAL') return `${name} pidió ayuda: se siente mal${said}`;
  return `${name} pidió ayuda urgente${said || ' (no contestó qué necesita)'}`;
}

/** "Rosa ya viene." (lo que se le dice cuando alguien contesta "Ya voy"). */
export const ackSpeech = (name: string) => `${name.split(" ")[0]} ya viene en camino.`;

/** Una alerta de ayuda contestada hace menos de 30 minutos que todavía no se le dijo. */
export const ACK_TELL_MIN = 30;
export function ackToTell<T extends { ackAt?: string | null; ackByName?: string | null; ackTold?: boolean | null }>(alerts: readonly T[], now: Date): T | undefined {
  return alerts
    .filter((a) => a.ackAt && a.ackByName && !a.ackTold && now.getTime() - new Date(a.ackAt).getTime() < ACK_TELL_MIN * 60_000)
    .sort((a, b) => (b.ackAt ?? '').localeCompare(a.ackAt ?? ''))[0];
}
