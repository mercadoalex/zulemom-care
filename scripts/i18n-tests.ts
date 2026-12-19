/**
 * Inglés: que cada etiqueta que sale de la lógica compartida (registro rápido, cuidados, presión, aseo) tenga su traducción
 * en el diccionario de src/lib/i18n.ts. Si falta una, la pantalla en inglés la mostraría en español. Se llama desde logic-test.ts.
 */
import { label } from '../src/lib/i18n';
import { logLabel } from '../amplify/functions/shared/quicklog';
import * as quicklog from '../amplify/functions/shared/quicklog';
import * as bedcare from '../amplify/functions/shared/bedcare';
import * as vitals from '../amplify/functions/shared/vitals';
import * as hygiene from '../amplify/functions/shared/hygiene';

type Check = (name: string, ok: boolean, detail?: string) => void;

/** Palabras que se escriben igual en inglés. */
const SAME = new Set(['Glucerna', 'Normal', 'Audible', 'Cabeza']);

type Pairs = [string, string][] | readonly (readonly [string, string, ...unknown[]])[];

export function i18nTests(check: Check) {
  const tables: Record<string, Pairs> = {
    MEAL_RATINGS: quicklog.MEAL_RATINGS, MEAL_MOMENTS: quicklog.MEAL_MOMENTS, LIQUID_TYPES: quicklog.LIQUID_TYPES, LIQUID_AMOUNTS: quicklog.LIQUID_AMOUNTS,
    MOODS: quicklog.MOODS, PAIN_LOCATIONS: quicklog.PAIN_LOCATIONS, PAIN_INTENSITIES: quicklog.PAIN_INTENSITIES, SLEEP_HOURS: quicklog.SLEEP_HOURS,
    SLEEP_QUALITY: quicklog.SLEEP_QUALITY, BRISTOL: quicklog.BRISTOL, BLOOD: quicklog.BLOOD, URINE: quicklog.URINE, SIGNS: quicklog.SIGNS,
    POSITIONS: bedcare.POSITIONS, SKIN_AREAS: bedcare.SKIN_AREAS, SKIN_FINDINGS: bedcare.SKIN_FINDINGS, MOBILITY_PARTS: bedcare.MOBILITY_PARTS,
    ACTIVITIES: bedcare.ACTIVITIES, ARMS: vitals.ARMS, VITAL_POSITIONS: vitals.POSITIONS,
    HYGIENE_TASKS: bedcare.HYGIENE_TASKS, HYGIENE_FINDINGS: bedcare.HYGIENE_FINDINGS,
  };
  const missing: string[] = [];
  for (const [name, rows] of Object.entries(tables)) {
    if (!rows) {
      missing.push(`${name}: la tabla no existe`);
      continue;
    }
    for (const row of rows) {
      const es = row[1];
      if (typeof es === 'string' && label('en', es) === es && !SAME.has(es)) missing.push(`${name}: ${es}`);
    }
  }
  check('inglés: toda etiqueta compartida (registro rápido, cuidados, presión) tiene traducción', missing.length === 0, missing.join(' | '));

  const bp = ['Muy alta', 'Alta', 'En rango', 'Baja', 'Muy baja'].filter((x) => label('en', x) === x);
  check('inglés: etiquetas de la presión', bp.length === 0, bp.join());
  void hygiene;

  // La bitácora de Hoy ("Ánimo: Con dolor (Cabeza, poco)") en inglés, con los textos que escribió la familia tal cual.
  const tr = (es: string) => label('en', es);
  const en = (r: Parameters<typeof logLabel>[0]) => logLabel(r, 'en', tr);
  check('bitácora en inglés: ánimo, dolor, comida y líquidos', en({ type: 'MOOD', moodValue: 'DOLOR', painLocation: 'CABEZA', painIntensity: 'POCO' }) === 'Mood: In pain (Head, a little)' && en({ type: 'MEAL', rating: 'BIEN', mealMoment: 'DESAYUNO', text: 'avena' }) === 'Breakfast: Well — avena' && en({ type: 'LIQUID', liquidType: 'GLUCERNA', amount: 'LATA' }) === 'Fluid: Glucerna, 1 can/bottle');
  check('bitácora en inglés: sueño, baño, orina, señales y notas viejas', en({ type: 'SLEEP', sleepHours: 5, sleepQuality: 'MAL' }) === 'Sleep: 4 to 6 h, barely slept' && en({ type: 'BOWEL', bowelType: 4, blood: 'ROJA', strain: true }) === 'Bowel movement: Normal, soft, red blood, with straining' && en({ type: 'URINE', urine: 'OSCURA' }) === 'Urine: little or dark' && en({ type: 'SIGN', sign: 'MAREO' }) === 'Sign: Dizzy' && en({ type: 'WATER', note: 'Un vaso' } as never) === 'Water: Un vaso');
  check('bitácora: en español sigue igual (sin traductor)', logLabel({ type: 'MOOD', moodValue: 'DOLOR', painLocation: 'CABEZA', painIntensity: 'POCO' }) === 'Ánimo: Con dolor (Cabeza, poco)' && logLabel({ type: 'SIGN', sign: 'MAREO' }) === 'Señal: Mareada');

  // Presión y pulso en inglés
  const v = { systolic: 150, diastolic: 88, pulse: 80, weightKg: null, position: 'ACOSTADA', arm: 'IZQUIERDO', note: null, measuredAt: '2026-12-12T15:05:00Z' } as never;
  check('presión en inglés: etiqueta, consejo, errores y límites', vitals.vitalsLabel(v, 'en', tr) === 'Blood pressure 150/88, pulse 80 (lying down, left arm)' && vitals.vitalsLabel(v) === 'Presión 150/88, pulso 80 (acostada, brazo izquierdo)' && /^Blood pressure high\./.test(vitals.vitalsAdvice(v, vitals.bpLimits(null), 'en') ?? '') && vitals.validateVitals({ systolic: 120, diastolic: null, pulse: null, weightKg: null }, 'en') === 'Enter both blood pressure numbers (the top and the bottom one).' && /^The high blood pressure \(systolic\)/.test(vitals.validateLimits({ highSys: 90, highDia: 90, lowSys: 90, lowDia: 60 }, 'en') ?? '') && vitals.classifyPulse(150).labelEn === 'Pulse very high');
}
