import type { Intent } from './types';

/** Minúsculas y sin acentos, para comparar con reglas simples. */
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const HELP = /\b(ayuda|auxilio|socorro)\b|llama(r|le)? a (mi |la )?(familia|hij[oa]s?|nieto|nieta|cuidador)|quiero hablar con (mi )?(familia|hij)/;
const REFUSE = /no (quiero|me quiero|voy a|me voy a) (tomar|la pastilla|la medicina)|no quiero (la |mi )?(pastilla|medicina|medicamento)|no la quiero/;
const WATER = /(tome|bebi|me tome) (un |otro )?(vaso de )?agua|ya tome agua|ya bebi/;
const CONFIRM = /(ya (me )?(la )?tome|tome mi (pastilla|medicina)|ya (me )?tome (la|mi)|ya me la tome)/;
const MEAL = /(ya )?(comi|desayune|almorce|cene|merende)\b|acabo de comer/;
const ASK = /^¿|\?$|que (pastilla|medicina) me toca|cuando me toca|me toca|como voy|que me falta/;
export const SYMPTOM = /(me duele|dolor|mareo|mareada|nausea|vomit|fiebre|tos |me siento mal|me siento rara|me siento muy|no puedo respirar|me falta el aire|me cai|sangre|desmay)/;
/** Síntomas de alarma: generan Alert URGENT. */
export const ALARM = /(dolor de pecho|me duele el pecho|no puedo respirar|me falta el aire|me cai|desmay|sangre|no me puedo (mover|levantar)|mareo fuerte|muy mal)/;

/**
 * Clasificador por reglas (stub).
 * TODO(Bedrock): usar Amazon Nova (Converse) con salida JSON {intent, symptom?, urgent?}
 *   cuando las reglas devuelvan SMALL_TALK, o siempre, con las reglas como respaldo.
 * Limitación conocida: "ya comí" afirmando y "¿ya comí?" preguntando se distinguen solo por
 * la puntuación; el reconocimiento de voz del navegador no siempre la incluye.
 */
export function classify(utterance: string): Intent {
  const raw = utterance.toLowerCase().trim();
  const t = normalize(utterance);
  if (HELP.test(t)) return 'CALL_FAMILY';
  if (ALARM.test(t)) return 'REPORT_SYMPTOM';
  if (REFUSE.test(t)) return 'REFUSE_DOSE';
  if (ASK.test(raw) || ASK.test(t)) return 'ASK_STATUS';
  if (WATER.test(t)) return 'LOG_WATER';
  if (CONFIRM.test(t) && !MEAL.test(t)) return 'CONFIRM_DOSE';
  if (MEAL.test(t)) return 'LOG_MEAL';
  if (SYMPTOM.test(t)) return 'REPORT_SYMPTOM';
  return 'SMALL_TALK';
}
