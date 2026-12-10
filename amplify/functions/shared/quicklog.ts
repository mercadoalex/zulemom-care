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

const lbl = <T extends string>(table: [T, string][], key?: string | null): string | undefined => table.find(([k]) => k === key)?.[1];

export type QuickLogFields = {
  type: 'MEAL' | 'LIQUID' | 'MOOD' | 'WATER' | 'SYMPTOM' | 'NOTE';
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

const LEGACY: Record<string, string> = { MEAL: 'Comida', WATER: 'Agua', LIQUID: 'Líquido', MOOD: 'Ánimo', SYMPTOM: 'Síntoma', NOTE: 'Nota' };

/** Texto legible de un registro: "Comida: Bien — sopa y arroz". Registros viejos: "Tipo: nota". */
export function logLabel(l: QuickLogFields): string {
  const tail = (s: string) => (l.text ? `${s} — ${l.text}` : s);
  if (l.type === 'MEAL' && l.rating) {
    const head = lbl(MEAL_MOMENTS, l.mealMoment) ?? 'Comida';
    return `${head}: ${tail(lbl(MEAL_RATINGS, l.rating) ?? l.rating)}`;
  }
  if (l.type === 'LIQUID' && l.liquidType) {
    const name = l.liquidType === 'OTRO' && l.text ? l.text : (lbl(LIQUID_TYPES, l.liquidType) ?? l.liquidType);
    const amt = lbl(LIQUID_AMOUNTS, l.amount);
    return `Líquido: ${name}${amt ? `, ${amt}` : ''}`;
  }
  if (l.type === 'MOOD' && l.moodValue) {
    if (l.moodValue === 'DOLOR') {
      const where = lbl(PAIN_LOCATIONS, l.painLocation);
      const how = lbl(PAIN_INTENSITIES, l.painIntensity)?.toLowerCase();
      const detail = [where, how].filter(Boolean).join(', ');
      return `Ánimo: ${tail(`Con dolor${detail ? ` (${detail})` : ''}`)}`;
    }
    return `Ánimo: ${tail(lbl(MOODS, l.moodValue)?.replace(' (explica)', '') ?? l.moodValue)}`;
  }
  return `${LEGACY[l.type] ?? 'Nota'}: ${l.note ?? l.value ?? ''}`.trim();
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
