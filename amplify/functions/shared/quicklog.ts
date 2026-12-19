import { ALARM, normalize } from '../voice-brain/classify';
import { mxNow } from './time';

/** Registro rápido estructurado (CareLog). Los campos viejos (value, note) siguen funcionando. */
export type MealRating = 'MUY_BIEN' | 'BIEN' | 'MAL' | 'NO_COMIO';
export type MealMoment = 'DESAYUNO' | 'COMIDA' | 'CENA' | 'COLACION';
export type LiquidType = 'AGUA' | 'CAFE' | 'REFRESCO' | 'GLUCERNA' | 'OTRO';
export type LiquidAmount = 'MEDIO_VASO' | 'VASO' | 'TAZA' | 'LATA';
export type MoodValue = 'CONTENTA' | 'TRANQUILA' | 'TRISTE' | 'INQUIETA' | 'DOLOR' | 'OTRO';
export type PainLocation = 'CABEZA' | 'PECHO' | 'ESTOMAGO' | 'ESPALDA' | 'PIERNAS' | 'OTRO';
export type PainIntensity = 'POCO' | 'REGULAR' | 'MUCHO';

export const MEAL_RATINGS: [MealRating, string][] = [['MUY_BIEN', 'Muy bien'], ['BIEN', 'Bien'], ['MAL', 'Mal'], ['NO_COMIO', 'No comió']];
export const MEAL_MOMENTS: [MealMoment, string][] = [['DESAYUNO', 'Desayuno'], ['COMIDA', 'Comida'], ['CENA', 'Cena'], ['COLACION', 'Colación']];
export const LIQUID_TYPES: [LiquidType, string][] = [['AGUA', 'Agua'], ['CAFE', 'Café'], ['REFRESCO', 'Refresco'], ['GLUCERNA', 'Glucerna'], ['OTRO', 'Otro']];
export const LIQUID_AMOUNTS: [LiquidAmount, string][] = [['MEDIO_VASO', '½ vaso'], ['VASO', '1 vaso'], ['TAZA', '1 taza'], ['LATA', '1 lata/botella']];
export const MOODS: [MoodValue, string][] = [['CONTENTA', 'Contenta'], ['TRANQUILA', 'Tranquila'], ['TRISTE', 'Triste'], ['INQUIETA', 'Inquieta'], ['DOLOR', 'Con dolor'], ['OTRO', 'Otro (explica)']];
export const PAIN_LOCATIONS: [PainLocation, string][] = [['CABEZA', 'Cabeza'], ['PECHO', 'Pecho'], ['ESTOMAGO', 'Estómago'], ['ESPALDA', 'Espalda'], ['PIERNAS', 'Piernas'], ['OTRO', 'Otro']];
export const PAIN_INTENSITIES: [PainIntensity, string][] = [['POCO', 'Poco'], ['REGULAR', 'Regular'], ['MUCHO', 'Mucho']];

/** Sueño de anoche: rango de horas (se guarda el punto medio en sleepHours) y cómo durmió. */
export const SLEEP_HOURS: [string, string, number][] = [['MENOS_4', 'Menos de 4 h', 3], ['4_6', '4 a 6 h', 5], ['6_8', '6 a 8 h', 7], ['MAS_8', 'Más de 8 h', 9]];
export const SLEEP_QUALITY: [string, string][] = [['BIEN', 'Durmió bien'], ['INQUIETA', 'Despertó varias veces'], ['MAL', 'Casi no durmió']];
/** Evacuación con la escala de Bristol en palabras sencillas: 1-2 duras (estreñimiento), 3-4 normales, 6-7 diarrea. */
export const BRISTOL: [string, string][] = [['1', 'Bolitas duras'], ['2', 'Dura, con grumos'], ['4', 'Normal, suave'], ['5', 'Pastosa'], ['6', 'Muy blanda'], ['7', 'Líquida']];
export const BLOOD: [string, string][] = [['NO', 'Sin sangre'], ['ROJA', 'Sangre roja'], ['NEGRA', 'Negra, como chapopote']];
export const URINE: [string, string][] = [['NORMAL', 'Normal'], ['OSCURA', 'Poca u oscura'], ['ARDOR', 'Con ardor o mal olor']];
/** Señales que la cuidadora puede notar. No son diagnósticos: se comentan con el médico. */
export const SIGNS: [string, string][] = [['CANSANCIO', 'Muy cansada'], ['PALIDEZ', 'Pálida'], ['MAREO', 'Mareada'], ['FALTA_AIRE', 'Le falta el aire'], ['CONFUSION', 'Confundida'], ['FIEBRE', 'Con fiebre']];

const lbl = <T extends string>(table: [T, string][], key?: string | null): string | undefined => table.find(([k]) => k === key)?.[1];

export type QuickLogFields = {
  type: 'MEAL' | 'LIQUID' | 'MOOD' | 'WATER' | 'SYMPTOM' | 'NOTE' | 'SLEEP' | 'BOWEL' | 'URINE' | 'SIGN';
  value?: string | null;
  note?: string | null;
  rating?: string | null;
  mealMoment?: string | null;
  liquidType?: string | null;
  amount?: string | null;
  moodValue?: string | null;
  painLocation?: string | null;
  painIntensity?: string | null;
  text?: string | null;
  sleepHours?: number | null;
  sleepQuality?: string | null;
  bowelType?: number | null;
  blood?: string | null;
  strain?: boolean | null;
  urine?: string | null;
  sign?: string | null;
};

/** Momento de comida según la hora de CDMX (minutos desde medianoche): 5-11 desayuno, 11-17 comida, 17-21 cena, resto colación. */
export function mealMomentFor(minutes: number = mxNow().minutes): MealMoment {
  const h = minutes / 60;
  if (h >= 5 && h < 11) return 'DESAYUNO';
  if (h >= 11 && h < 17) return 'COMIDA';
  if (h >= 17 && h < 21) return 'CENA';
  return 'COLACION';
}

/** Mismo criterio de alarma que voiceBrain (ALARM): dolor de pecho o intensidad "Mucho" = URGENT; otro dolor = DECISION. */
export function painSeverity(p: { location?: string | null; intensity?: string | null; text?: string | null }): 'URGENT' | 'DECISION' {
  if (p.location === 'PECHO' || p.intensity === 'MUCHO') return 'URGENT';
  return ALARM.test(normalize(`me duele ${p.text ?? ''}`)) ? 'URGENT' : 'DECISION';
}

/**
 * Aviso a la familia por un registro de baño o una señal (el dolor sigue en painSeverity). Orientación, no diagnóstico:
 *  - Evacuación negra (posible sangrado digestivo; también la causan el hierro o el subsalicilato de bismuto): URGENT.
 *  - Sangre roja al evacuar, orina con ardor, confusión nueva o fiebre: DECISION.
 *  - Le falta el aire: URGENT.
 */
export function logAlert(name: string, f: QuickLogFields): { severity: 'URGENT' | 'DECISION'; reason: string } | null {
  if (f.type === 'BOWEL' && f.blood === 'NEGRA') return { severity: 'URGENT', reason: `${name}: evacuación negra, como chapopote (posible sangrado).` };
  if (f.type === 'BOWEL' && f.blood === 'ROJA') return { severity: 'DECISION', reason: `${name}: sangre roja al evacuar${f.strain ? ', con esfuerzo' : ''}.` };
  if (f.type === 'URINE' && f.urine === 'ARDOR') return { severity: 'DECISION', reason: `${name}: orina con ardor o mal olor.` };
  if (f.type === 'SIGN' && f.sign === 'FALTA_AIRE') return { severity: 'URGENT', reason: `${name}: dificultad para respirar (le falta el aire).` };
  if (f.type === 'SIGN' && f.sign === 'CONFUSION') return { severity: 'DECISION', reason: `${name}: está confundida, más de lo habitual.` };
  if (f.type === 'SIGN' && f.sign === 'FIEBRE') return { severity: 'DECISION', reason: `${name}: tiene fiebre.` };
  return null;
}

/** Qué decirle a la cuidadora al guardar. */
export function logAdvice(f: QuickLogFields): string | null {
  if (f.type === 'BOWEL' && f.blood === 'NEGRA') return 'Se avisó a la familia como urgente. Si toma hierro o Pepto-Bismol puede ser por eso, pero debe saberlo su médico hoy. Si está mareada, pálida, confundida o vomita sangre, llame al 911.';
  if (f.type === 'BOWEL' && f.blood === 'ROJA') return 'Se avisó a la familia. Puede deberse a hemorroides o a una fisura por el esfuerzo, pero el sangrado siempre lo debe revisar su médico.';
  if (f.type === 'SIGN' && f.sign === 'FALTA_AIRE') return 'Se avisó a la familia como urgente. Incorpórela. Si tiene los labios morados, dolor de pecho o no puede hablar, llame al 911.';
  if (f.type === 'SIGN' && f.sign === 'CONFUSION') return 'Se avisó a la familia. Una confusión nueva en una persona mayor puede venir de una infección o de falta de líquidos: coméntelo hoy con su médico.';
  if (f.type === 'URINE' && f.urine === 'OSCURA') return 'Ofrézcale líquidos más seguido, a sorbos pequeños.';
  return null;
}

const LEGACY: Record<string, string> = { MEAL: 'Comida', WATER: 'Agua', LIQUID: 'Líquido', MOOD: 'Ánimo', SYMPTOM: 'Síntoma', NOTE: 'Nota' };

/** Texto legible de un registro: "Comida: Bien — sopa y arroz". Registros viejos: "Tipo: nota". */
export function logLabel(l: QuickLogFields, lang: 'es' | 'en' = 'es', tr: (es: string) => string = (es) => es): string {
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  const lb = (table: readonly (readonly [string, string, ...unknown[]])[], key?: string | null) => {
    const v = lbl(table as never, key);
    return v === undefined ? undefined : tr(v);
  };
  const tail = (s: string) => (l.text ? `${s} — ${l.text}` : s);
  if (l.type === 'MEAL' && l.rating) {
    const head = lb(MEAL_MOMENTS, l.mealMoment) ?? x('Comida', 'Meal');
    return `${head}: ${tail(lb(MEAL_RATINGS, l.rating) ?? l.rating)}`;
  }
  if (l.type === 'LIQUID' && l.liquidType) {
    const name = l.liquidType === 'OTRO' && l.text ? l.text : (lb(LIQUID_TYPES, l.liquidType) ?? l.liquidType);
    const amt = lb(LIQUID_AMOUNTS, l.amount);
    return `${x('Líquido', 'Fluid')}: ${name}${amt ? `, ${amt}` : ''}`;
  }
  if (l.type === 'MOOD' && l.moodValue) {
    if (l.moodValue === 'DOLOR') {
      const where = lb(PAIN_LOCATIONS, l.painLocation);
      const how = lb(PAIN_INTENSITIES, l.painIntensity)?.toLowerCase();
      const detail = [where, how].filter(Boolean).join(', ');
      return `${x('Ánimo', 'Mood')}: ${tail(`${tr('Con dolor')}${detail ? ` (${detail})` : ''}`)}`;
    }
    return `${x('Ánimo', 'Mood')}: ${tail(lb(MOODS, l.moodValue)?.replace(' (explica)', '').replace(' (explain)', '') ?? l.moodValue)}`;
  }
  if (l.type === 'SLEEP') {
    const hours = tr(SLEEP_HOURS.find(([, , h]) => h === l.sleepHours)?.[1] ?? '') || (l.sleepHours != null ? `${l.sleepHours} h` : '');
    return `${x('Sueño', 'Sleep')}: ${tail([hours, lb(SLEEP_QUALITY, l.sleepQuality)?.toLowerCase()].filter(Boolean).join(', ') || x('registrado', 'logged'))}`;
  }
  if (l.type === 'BOWEL') {
    const parts = [lb(BRISTOL, l.bowelType != null ? String(l.bowelType) : null) ?? x('Evacuó', 'Had a bowel movement')];
    if (l.blood && l.blood !== 'NO') parts.push(lb(BLOOD, l.blood)!.toLowerCase());
    if (l.strain) parts.push(x('con esfuerzo', 'with straining'));
    return `${x('Evacuación', 'Bowel movement')}: ${tail(parts.join(', '))}`;
  }
  if (l.type === 'URINE') return `${x('Orina', 'Urine')}: ${tail((lb(URINE, l.urine) ?? x('registrada', 'logged')).toLowerCase())}`;
  if (l.type === 'SIGN') return `${x('Señal', 'Sign')}: ${tail(lb(SIGNS, l.sign) ?? x('registrada', 'logged'))}`;
  return `${tr(LEGACY[l.type] ?? 'Nota')}: ${l.note ?? l.value ?? ''}`.trim();
}

/** Voz -> registro estructurado, para las frases fáciles. Devuelve undefined si no reconoce nada. */
export function parseQuickLog(utterance: string, minutes?: number): QuickLogFields | undefined {
  const t = normalize(utterance);
  if (/glucerna/.test(t)) return { type: 'LIQUID', liquidType: 'GLUCERNA', note: utterance };
  if (/(tome|bebi) (un |una |otro |otra )?(vaso de |taza de )?(agua|cafe|refresco)|ya tome agua/.test(t)) {
    const liquidType = /cafe/.test(t) ? 'CAFE' : /refresco/.test(t) ? 'REFRESCO' : 'AGUA';
    return { type: 'LIQUID', liquidType, amount: /taza/.test(t) ? 'TAZA' : /vaso/.test(t) ? 'VASO' : null, note: utterance };
  }
  const pain = t.match(/me duele(?:n)? (?:mucho )?(?:la |el |las |los |mi )?(cabeza|pecho|estomago|panza|espalda|piernas?)/);
  if (pain) {
    const w = pain[1];
    const painLocation = w === 'cabeza' ? 'CABEZA' : w === 'pecho' ? 'PECHO' : w === 'espalda' ? 'ESPALDA' : w.startsWith('pierna') ? 'PIERNAS' : 'ESTOMAGO';
    return { type: 'MOOD', moodValue: 'DOLOR', painLocation, painIntensity: /mucho/.test(t) ? 'MUCHO' : null, note: utterance };
  }
  const mood = t.match(/\bestoy (?:muy |un poco )?(contenta|tranquila|triste|inquieta)\b/);
  if (mood) return { type: 'MOOD', moodValue: mood[1].toUpperCase(), note: utterance };
  if (/\b(comi|desayune|almorce|cene|merende)\b|acabo de comer/.test(t)) {
    const rating: MealRating | undefined = /\bno (he )?comi/.test(t) ? 'NO_COMIO' : /muy bien|riquisimo/.test(t) ? 'MUY_BIEN' : /\bmal\b/.test(t) ? 'MAL' : /\bbien\b/.test(t) ? 'BIEN' : undefined;
    const mealMoment: MealMoment = /desayune/.test(t) ? 'DESAYUNO' : /almorce/.test(t) ? 'COMIDA' : /cene/.test(t) ? 'CENA' : /merende/.test(t) ? 'COLACION' : mealMomentFor(minutes);
    return { type: 'MEAL', value: 'yes', rating: rating ?? null, mealMoment, note: utterance };
  }
  return undefined;
}
