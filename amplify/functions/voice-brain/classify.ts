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
const WATER = /(tome|bebi|me tome) (un |otro )?(vaso de )?agua|ya tome agua|ya bebi|glucerna/;
const MOOD = /\bestoy (muy |un poco )?(contenta|tranquila|triste|inquieta)\b/;
const CONFIRM = /(ya (me )?(la )?tome|tome mi (pastilla|medicina)|ya (me )?tome (la|mi)|ya me la tome)/;
const MEAL = /(ya )?(comi|desayune|almorce|cene|merende)\b|acabo de comer/;
/** Pide que la cambien (pañal). "Cámbienme de lado" es de postura, no de pañal. */
const CHANGE = /necesito que me cambien|(quiero|necesito|tienen que) (que me cambien|cambiarme)|\b(cambienme|cambiame|me cambien|me cambian)\b|me (hice|ensucie|orine|moje)\b|estoy (toda )?(mojada|sucia)|(cambiar|cambien|cambiame|cambienme) (el |mi )?panal/;
/**
 * "¿Ya me tomé la Diosmina?": pregunta por una toma (se le olvida si ya se la tomó). Sin signos de interrogación (el
 * reconocimiento de voz no siempre los pone) solo cuenta si la frase lo deja claro: "si ya me tomé", "me tomé o no".
 */
const TOOK = /\b(ya )?me (la |lo |las |los )?tome\b|\bya (la |lo )?tome\b/;
const ASK_TOOK = /\b(si|sabes si|no se si|no me acuerdo si|recuerdas si) (ya )?me (la |lo |las |los )?tome|me (la |lo )?tome [a-z ]*o no\b|que (pastillas|medicinas) me (he )?tomado|que me he tomado/;
const ASK = /^¿|\?$|que (pastilla|medicina) me toca|cuando me toca|me toca|como voy|que me falta/;
const DISLIKE = /no me (gusto|gusta|gustaron|encanto|agrado)|me aburrio|no quiero (ese|este) libro|ya no quiero (ese|este) libro/;
const LIKE = /me (gusto|encanto|fascino|gusta|gustaron)|estuvo (muy )?bonito|muy bonito|muy bueno/;
/** "Mi audiolibro" (el libro actual de Audible): la tableta se lo pide al Echo en voz alta. Va antes que RESUME_BOOK. */
const AUDIOBOOK = /\baudio ?libros?\b/;
const PAUSE_AUDIOBOOK = /\b(pausa|pausar|pausale|deten|detener|detenlo|parar|paralo|calla|silencio)\b/;
const PLAY_AUDIOBOOK = /\b(pon|pone|ponme|poner|reproduce|reproducir|quiero (escuchar|oir)|quiero mi|abre|abrir|sigue|seguir|continua|continuar|reanuda|retoma|escuchar)\b/;
const RESUME_BOOK = /(sigue|seguir|sigamos|continua|continuar|retoma) (con|leyendo) (mi|el) (libro|cuento|audiolibro)|donde me quede|sigue leyendo/;
const ASK_BOOK = /(que|cual) (libro|audiolibro|cuento) (me )?(recomendaron|sugirieron|mandaron|dejaron)|libro (nuevo|recomendado)|que me recomendaron/;
const PLAY_VOICE = /(quiero|quisiera|me gustaria) (oir|escuchar) (a |un |el |los |las )?(mi|mis|mensaje|audio|voz|[a-z]+)|\bpon(me|er)? a [a-z]+|que me mandaron|mensajes? de (mi|mis)|(oir|escuchar) (a )?(mi|mis) (nieta|nieto|hij|familia)|(audio|mensaje|voz)(es)? de (mi|mis)/;
const BORED = /(estoy|ando|me siento|me tiene) (muy |tan )?aburrid[ao]|\bme aburro\b|que hago|no hay nada que hacer|nada que hacer|quiero ver (la )?(tele|television)|quiero ver algo|pon(me)? la tele|que (puedo )?(veo|hago)|tengo ganas de hacer algo/;
/** "¿Qué hay de nuevo?", "¿qué noticias hay?": noticias de la familia (no el noticiero de la tele). */
const NEWS = /que (hay|hubo|ha habido|paso|ha pasado) de nuevo|hay (algo|alguna novedad|novedades|noticias)( de)? nuevo|(que|alguna|hay) (noticia|noticias|novedad|novedades)\b|cuentame (las )?(noticias|novedades)|(repite|repiteme|otra vez|dime otra vez) (la |las )?(noticia|noticias)/;
/** "¿Mañana viene Rosa?", "¿quién me cuida el sábado?", "¿hasta cuándo viene la cuidadora?", "¿cuándo descansa Rosa?". */
const DAY_WORD = /\b(hoy|manana|pasado manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/;
const CAREGIVER = /(la |mi )?cuidadora|quien (me )?(viene|cuida|va a cuidar|va a venir|acompana|me acompana)|quien viene|hasta cuando viene|cuando (descansa|regresa|vuelve|le toca descansar)/;
const COMES = /\b(viene|vendra|va a venir|llega|me cuida|descansa)\b/;
const TV_WORDS = /tele|television|noticiero|canal/;
const ASK_TV = /(que|cual) (hay|dan|pasan|ponen|programa)[a-z ]*(tele|television|hoy)|que hay hoy en la tele|a que hora (es|son|empieza|empiezan|sale|salen|me toca|dan|pasan) (mi |el |la |las |los )?(novela|noticias|noticiero|programa|pelicula|musica|tele)|programa de hoy|que me toca ver|mi programa de hoy/;
export const SYMPTOM = /(me duele|dolor|mareo|mareada|nausea|vomit|fiebre|tos |me siento mal|me siento rara|me siento muy|no puedo respirar|me falta el aire|me cai|sangre|desmay)/;
/** Síntomas de alarma: generan Alert URGENT. */
export const ALARM = /((dolor|duele|duelen|duele mucho|opresion|presion)[a-z ]{0,25}(pecho|corazon)|(pecho|corazon)[a-z ]{0,15}(dolor|duele)|no puedo respirar|me falta el aire|me cai|desmay|sangre|no me puedo (mover|levantar)|mareo fuerte|muy mal)/;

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
  if (CHANGE.test(t) && !/de (lado|postura|posicion)/.test(t)) return 'NEED_CHANGE';
  if (REFUSE.test(t)) return 'REFUSE_DOSE';
  if (NEWS.test(t) && !TV_WORDS.test(t)) return 'ASK_NEWS';
  if (!TV_WORDS.test(t) && !/doctor|medico|enfermera/.test(t) && (CAREGIVER.test(t) && (COMES.test(t) || /hasta cuando|cuando/.test(t)) || (DAY_WORD.test(t) && COMES.test(t)))) return 'ASK_CAREGIVER';
  if (BORED.test(t)) return 'BORED_SUGGEST';
  if (ASK_TV.test(t)) return 'ASK_TV_SCHEDULE';
  if (DISLIKE.test(t)) return 'RATE_BOOK';
  if (LIKE.test(t) && !/gusta (el|la|los|las) /.test(t)) return 'RATE_BOOK';
  if (AUDIOBOOK.test(t) && PAUSE_AUDIOBOOK.test(t)) return 'PAUSE_AUDIOBOOK';
  if (AUDIOBOOK.test(t) && PLAY_AUDIOBOOK.test(t)) return 'PLAY_AUDIOBOOK';
  if (RESUME_BOOK.test(t)) return 'RESUME_BOOK';
  if (ASK_BOOK.test(t)) return 'ASK_BOOK_SUGGESTION';
  if (PLAY_VOICE.test(t) && !WATER.test(t)) return 'PLAY_FAMILY_VOICE';
  if (ASK_TOOK.test(t) || ((/^¿|\?$/.test(raw)) && TOOK.test(t))) return 'ASK_DOSE_TAKEN';
  if (ASK.test(raw) || ASK.test(t)) return 'ASK_STATUS';
  if (WATER.test(t)) return 'LOG_WATER';
  if (CONFIRM.test(t) && !MEAL.test(t)) return 'CONFIRM_DOSE';
  if (MEAL.test(t)) return 'LOG_MEAL';
  if (SYMPTOM.test(t)) return 'REPORT_SYMPTOM';
  if (MOOD.test(t)) return 'LOG_MOOD';
  return 'SMALL_TALK';
}

export const isDislike = (utterance: string) => DISLIKE.test(normalize(utterance));

const STOP = new Set(['mi', 'mis', 'la', 'el', 'los', 'las', 'un', 'una', 'familia', 'mensaje', 'mensajes', 'audio', 'audios', 'voz', 'voces', 'algo', 'alguien']);

/**
 * Filtro opcional de "pon a Sofi" / "quiero oír a mis nietas": devuelve el nombre o parentesco
 * en singular y sin acentos, o undefined si no hay filtro ("mi familia").
 */
export function extractVoiceFilter(utterance: string): string | undefined {
  const t = normalize(utterance);
  const m =
    t.match(/(?:pon(?:me|er)?|oir|escuchar|mensajes? de|audios? de|voces? de) a? ?(?:(?:mi|mis|la|el|los|las) )?([a-z]+)/) ??
    t.match(/mandaron (?:mi|mis) ([a-z]+)/);
  const word = m?.[1];
  if (!word || STOP.has(word)) return undefined;
  return word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word;
}
