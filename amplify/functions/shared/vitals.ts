/**
 * Signos vitales: presión arterial, pulso y peso. TypeScript puro y determinista: lo usan /hoy, el reporte diario
 * y las pruebas. Horas en America/Mexico_City.
 *
 * Esto NO diagnostica. Solo compara cada lectura con los límites que la familia configuró (los indica su médico)
 * y decide si hay que avisar. Límites por defecto:
 *  - Guía AHA/ACC 2025: objetivo general < 130/80, con metas individuales en personas mayores frágiles o en
 *    cuidados de largo plazo. Por eso el aviso por defecto empieza en 140/90 y el médico lo ajusta en /familia.
 *  - >= 180 o >= 120 de diastólica: presión muy alta (hipertensión grave). Aviso URGENTE.
 *  - < 90 o < 60 de diastólica: presión baja. < 80 de sistólica: muy baja, aviso URGENTE.
 *  - Pulso fuera de 50 a 110 por minuto: avisar.
 *  - Peso: bajar 5 % o más en unos 30 días (criterio habitual de desnutrición) o subir 2 kg o más en una semana
 *    (posible retención de líquidos).
 */
import { mxDayBounds, mxNow } from './time';

export type VitalIn = {
  measuredAt: string;
  systolic?: number | null;
  diastolic?: number | null;
  pulse?: number | null;
  weightKg?: number | null;
  position?: string | null;
  arm?: string | null;
  note?: string | null;
  recordedBy?: string | null;
};

/** Campos de Elder con los límites que configura la familia. Vacíos = valores por defecto. */
export type BpConfig = { bpHighSystolic?: number | null; bpHighDiastolic?: number | null; bpLowSystolic?: number | null; bpLowDiastolic?: number | null };
export type BpLimits = { highSys: number; highDia: number; lowSys: number; lowDia: number };

export const DEFAULT_BP: BpLimits = { highSys: 140, highDia: 90, lowSys: 90, lowDia: 60 };
/** Fijos: no se configuran, porque por encima (o por debajo) siempre es urgente. */
export const CRISIS_SYS = 180;
export const CRISIS_DIA = 120;
export const VERY_LOW_SYS = 80;
export const PULSE_LOW = 50;
export const PULSE_HIGH = 110;
export const WEIGHT_LOSS_PCT = 5;
export const WEIGHT_GAIN_KG_WEEK = 2;
/** Hora (CDMX) a partir de la cual la presión del día cuenta como olvidada. */
export const BP_DUE_HHMM = '12:00';

export const POSITIONS: [string, string][] = [['ACOSTADA', 'Acostada'], ['SENTADA', 'Sentada']];
export const ARMS: [string, string][] = [['IZQUIERDO', 'Brazo izquierdo'], ['DERECHO', 'Brazo derecho']];

const num = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function bpLimits(cfg?: BpConfig | null): BpLimits {
  return {
    highSys: num(cfg?.bpHighSystolic) ? cfg.bpHighSystolic : DEFAULT_BP.highSys,
    highDia: num(cfg?.bpHighDiastolic) ? cfg.bpHighDiastolic : DEFAULT_BP.highDia,
    lowSys: num(cfg?.bpLowSystolic) ? cfg.bpLowSystolic : DEFAULT_BP.lowSys,
    lowDia: num(cfg?.bpLowDiastolic) ? cfg.bpLowDiastolic : DEFAULT_BP.lowDia,
  };
}

/** Revisa que los límites configurados tengan sentido. Devuelve el error en español o null. */
export function validateLimits(l: BpLimits, lang: 'es' | 'en' = 'es'): string | null {
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  if (l.highSys < 100 || l.highSys >= CRISIS_SYS) return x(`La presión alta (sistólica) debe estar entre 100 y ${CRISIS_SYS - 1}.`, `The high blood pressure (systolic) must be between 100 and ${CRISIS_SYS - 1}.`);
  if (l.highDia < 60 || l.highDia >= CRISIS_DIA) return x(`La presión alta (diastólica) debe estar entre 60 y ${CRISIS_DIA - 1}.`, `The high blood pressure (diastolic) must be between 60 and ${CRISIS_DIA - 1}.`);
  if (l.lowSys < VERY_LOW_SYS || l.lowSys >= l.highSys) return x(`La presión baja (sistólica) debe estar entre ${VERY_LOW_SYS} y la alta.`, `The low blood pressure (systolic) must be between ${VERY_LOW_SYS} and the high one.`);
  if (l.lowDia < 40 || l.lowDia >= l.highDia) return x('La presión baja (diastólica) debe estar entre 40 y la alta.', 'The low blood pressure (diastolic) must be between 40 and the high one.');
  return null;
}

export type Tone = 'green' | 'yellow' | 'red';
export type Severity = 'URGENT' | 'DECISION';
export type BpLevel = 'MUY_ALTA' | 'ALTA' | 'NORMAL' | 'BAJA' | 'MUY_BAJA';
export type Finding = { label: string; tone: Tone; severity?: Severity; /** El mismo texto en inglés, para la pantalla. */ labelEn?: string };

const BP_LABEL: Record<BpLevel, string> = { MUY_ALTA: 'Muy alta', ALTA: 'Alta', NORMAL: 'En rango', BAJA: 'Baja', MUY_BAJA: 'Muy baja' };

export function bpLevel(sys: number, dia: number, l: BpLimits): BpLevel {
  if (sys >= CRISIS_SYS || dia >= CRISIS_DIA) return 'MUY_ALTA';
  if (sys < VERY_LOW_SYS) return 'MUY_BAJA';
  if (sys >= l.highSys || dia >= l.highDia) return 'ALTA';
  if (sys < l.lowSys || dia < l.lowDia) return 'BAJA';
  return 'NORMAL';
}

export function classifyBp(sys: number, dia: number, l: BpLimits): Finding & { level: BpLevel } {
  const level = bpLevel(sys, dia, l);
  const severity: Severity | undefined = level === 'MUY_ALTA' || level === 'MUY_BAJA' ? 'URGENT' : level === 'NORMAL' ? undefined : 'DECISION';
  return { level, label: BP_LABEL[level], tone: level === 'NORMAL' ? 'green' : 'red', severity };
}

export function classifyPulse(p: number): Finding {
  if (p < 40 || p > 130) return { label: p < 40 ? 'Pulso muy bajo' : 'Pulso muy alto', labelEn: p < 40 ? 'Pulse very low' : 'Pulse very high', tone: 'red', severity: 'URGENT' };
  if (p < PULSE_LOW || p > PULSE_HIGH) return { label: p < PULSE_LOW ? 'Pulso bajo' : 'Pulso alto', labelEn: p < PULSE_LOW ? 'Pulse low' : 'Pulse high', tone: 'red', severity: 'DECISION' };
  return { label: 'Pulso en rango', labelEn: 'Pulse in range', tone: 'green' };
}

export type VitalField = 'systolic' | 'diastolic' | 'pulse' | 'weightKg' | 'note' | 'form';
/** Una nota se lee en la ficha y en el reporte: sin < > { } y de máximo 200 caracteres. */
export const VITAL_NOTE_MAX = 200;

/**
 * Rangos posibles de un aparato de presión y una báscula, con el campo al que pertenece cada error (para mostrarlo junto
 * al campo). `form` es un error de toda la medición ("escriba algo"). Fuera de estos rangos casi siempre es un error de captura.
 */
export function vitalsFieldErrors(v: Pick<VitalIn, 'systolic' | 'diastolic' | 'pulse' | 'weightKg'> & { note?: string | null }, lang: 'es' | 'en' = 'es'): Partial<Record<VitalField, string>> {
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  const e: Partial<Record<VitalField, string>> = {};
  const hasS = num(v.systolic), hasD = num(v.diastolic);
  if (hasS !== hasD) e[hasS ? 'diastolic' : 'systolic'] = x('Escriba los dos números de la presión (el de arriba y el de abajo).', 'Enter both blood pressure numbers (the top and the bottom one).');
  else if (!hasS && !num(v.pulse) && !num(v.weightKg)) e.form = x('Escriba la presión, el pulso o el peso.', 'Enter the blood pressure, the pulse or the weight.');
  const pair = hasS === hasD;
  if (pair && hasS && (v.systolic! < 50 || v.systolic! > 260)) e.systolic = x('Revise el número de arriba de la presión (sistólica).', 'Check the top blood pressure number (systolic).');
  if (pair && hasD && (v.diastolic! < 30 || v.diastolic! > 160)) e.diastolic = x('Revise el número de abajo de la presión (diastólica).', 'Check the bottom blood pressure number (diastolic).');
  if (hasS && hasD && !e.systolic && !e.diastolic && v.systolic! <= v.diastolic!) e.systolic = x('El número de arriba debe ser mayor que el de abajo. ¿Están al revés?', 'The top number must be higher than the bottom one. Are they swapped?');
  if (num(v.pulse) && (v.pulse < 25 || v.pulse > 220)) e.pulse = x('Revise el pulso.', 'Check the pulse.');
  if (num(v.weightKg) && (v.weightKg < 25 || v.weightKg > 200)) e.weightKg = x('Revise el peso (en kilos).', 'Check the weight (in kilos).');
  const note = (v.note ?? '').trim();
  if (note.length > VITAL_NOTE_MAX) e.note = x(`Máximo ${VITAL_NOTE_MAX} caracteres.`, `At most ${VITAL_NOTE_MAX} characters.`);
  else if (/[<>{}]/.test(note)) e.note = x('No use los símbolos < > { }.', 'Do not use the symbols < > { }.');
  return e;
}

/** El primer error de la medición (en el orden de la pantalla), o null. */
export function validateVitals(v: Pick<VitalIn, 'systolic' | 'diastolic' | 'pulse' | 'weightKg'> & { note?: string | null }, lang: 'es' | 'en' = 'es'): string | null {
  const e = vitalsFieldErrors(v, lang);
  return e.form ?? e.systolic ?? e.diastolic ?? e.pulse ?? e.weightKg ?? e.note ?? null;
}

/** Peso más reciente y cambios respecto a ~7 y ~30 días antes. */
export type WeightTrend = { latest?: { kg: number; at: string }; deltaWeekKg?: number; deltaMonthKg?: number; deltaMonthPct?: number; finding?: Finding };

const DAY = 86_400_000;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function weightTrend(readings: readonly VitalIn[]): WeightTrend {
  const ws = readings.filter((r) => num(r.weightKg)).sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  const last = ws[ws.length - 1];
  if (!last) return {};
  const t = new Date(last.measuredAt).getTime();
  const near = (from: number, to: number) => {
    const c = ws.filter((r) => { const age = (t - new Date(r.measuredAt).getTime()) / DAY; return age >= from && age <= to; });
    return c[c.length - 1]; // la más cercana a la lectura actual dentro de la ventana
  };
  const week = near(5, 10);
  const month = near(21, 45);
  const out: WeightTrend = { latest: { kg: last.weightKg!, at: last.measuredAt } };
  if (week) out.deltaWeekKg = round1(last.weightKg! - week.weightKg!);
  if (month) {
    out.deltaMonthKg = round1(last.weightKg! - month.weightKg!);
    out.deltaMonthPct = round1(((last.weightKg! - month.weightKg!) / month.weightKg!) * 100);
  }
  if (out.deltaMonthPct !== undefined && out.deltaMonthPct <= -WEIGHT_LOSS_PCT)
    out.finding = { label: `Bajó ${Math.abs(out.deltaMonthKg!)} kg en un mes (${Math.abs(out.deltaMonthPct)} %)`, labelEn: `Lost ${Math.abs(out.deltaMonthKg!)} kg in a month (${Math.abs(out.deltaMonthPct)} %)`, tone: 'red', severity: 'DECISION' };
  else if (out.deltaWeekKg !== undefined && out.deltaWeekKg >= WEIGHT_GAIN_KG_WEEK)
    out.finding = { label: `Subió ${out.deltaWeekKg} kg en una semana`, labelEn: `Gained ${out.deltaWeekKg} kg in a week`, tone: 'red', severity: 'DECISION' };
  return out;
}

/** Qué hay que avisar por una lectura nueva (la peor severidad y el texto de la alerta), o null si nada. */
export function vitalsAlert(
  name: string,
  reading: VitalIn,
  limits: BpLimits,
  history: readonly VitalIn[] = [],
): { severity: Severity; reason: string } | null {
  const parts: string[] = [];
  let severity: Severity | undefined;
  const bump = (s?: Severity) => { if (s === 'URGENT' || (s === 'DECISION' && !severity)) severity = s; };
  if (num(reading.systolic) && num(reading.diastolic)) {
    const bp = classifyBp(reading.systolic, reading.diastolic, limits);
    if (bp.severity) {
      bump(bp.severity);
      parts.push(`presión arterial ${bp.label.toLowerCase()} (${reading.systolic}/${reading.diastolic})`);
    }
  }
  if (num(reading.pulse)) {
    const p = classifyPulse(reading.pulse);
    if (p.severity) {
      bump(p.severity);
      parts.push(`${p.label.toLowerCase()} (${reading.pulse} por minuto)`);
    }
  }
  if (num(reading.weightKg)) {
    const w = weightTrend([...history, reading]);
    if (w.finding?.severity) {
      bump(w.finding.severity);
      parts.push(w.finding.label.replace(/^Bajó/, 'bajó de peso:').replace(/^Subió/, 'subió de peso:'));
    }
  }
  if (!severity || parts.length === 0) return null;
  return { severity, reason: `${name}: ${parts.join('; ')}.` };
}

/** Qué decirle a la cuidadora después de guardar, según la lectura. Orientación, no diagnóstico. */
export function vitalsAdvice(reading: VitalIn, limits: BpLimits, lang: 'es' | 'en' = 'es'): string | null {
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  if (!num(reading.systolic) || !num(reading.diastolic)) return null;
  switch (bpLevel(reading.systolic, reading.diastolic, limits)) {
    case 'MUY_ALTA':
      return x('Presión muy alta. Ya se avisó a la familia. Que descanse 5 minutos y vuelva a medir. Si tiene dolor de pecho, falta de aire, confusión, debilidad de un lado o dolor de cabeza fuerte, llame al 911.', 'Blood pressure very high. The family was already notified. Let her rest for 5 minutes and measure again. If she has chest pain, shortness of breath, confusion, weakness on one side or a severe headache, call 911.');
    case 'MUY_BAJA':
      return x('Presión muy baja. Ya se avisó a la familia. Manténgala acostada, no la levante de golpe y vuelva a medir en 5 minutos. Si está confundida, desmayada o muy pálida, llame al 911.', 'Blood pressure very low. The family was already notified. Keep her lying down, do not sit her up suddenly, and measure again in 5 minutes. If she is confused, fainted or very pale, call 911.');
    case 'ALTA':
      return x('Presión alta. Se avisó a la familia. Que descanse 5 minutos y vuelva a medir; anote la segunda lectura.', 'Blood pressure high. The family was notified. Let her rest for 5 minutes and measure again; log the second reading.');
    case 'BAJA':
      return x('Presión baja. Se avisó a la familia. Ofrézcale agua si puede tomarla y vuelva a medir en 5 minutos.', 'Blood pressure low. The family was notified. Offer her water if she can drink it and measure again in 5 minutes.');
    default:
      return null;
  }
}

/** ¿Ya se tomó la presión hoy (CDMX)? Antes de BP_DUE_HHMM falta; después, está olvidada. */
export function bpToday(readings: readonly VitalIn[], now = new Date()): { state: 'DONE' | 'PENDING' | 'MISSED'; reading?: VitalIn } {
  const { ymd, minutes } = mxNow(now);
  const { start, end } = mxDayBounds(ymd);
  const today = readings
    .filter((r) => num(r.systolic) && new Date(r.measuredAt) >= start && new Date(r.measuredAt) < end)
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  if (today[0]) return { state: 'DONE', reading: today[0] };
  const [h, m] = BP_DUE_HHMM.split(':').map(Number);
  return { state: minutes >= h * 60 + m ? 'MISSED' : 'PENDING' };
}

/** "120/80, pulso 72, 58.4 kg" para listas y reportes. */
export function vitalsLabel(r: VitalIn, lang: 'es' | 'en' = 'es', translate: (es: string) => string = (es) => es): string {
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  const parts: string[] = [];
  if (num(r.systolic) && num(r.diastolic)) parts.push(`${x('Presión', 'Blood pressure')} ${r.systolic}/${r.diastolic}`);
  if (num(r.pulse)) parts.push(`${x('pulso', 'pulse')} ${r.pulse}`);
  if (num(r.weightKg)) parts.push(`${x('peso', 'weight')} ${r.weightKg} kg`);
  const pos = POSITIONS.find(([k]) => k === r.position)?.[1];
  const arm = ARMS.find(([k]) => k === r.arm)?.[1];
  const how = [pos && translate(pos).toLowerCase(), arm && translate(arm).toLowerCase()].filter(Boolean).join(', ');
  const s = parts.join(', ');
  return (s.charAt(0).toUpperCase() + s.slice(1)) + (how ? ` (${how})` : '') + (r.note ? ` — ${r.note}` : '');
}
