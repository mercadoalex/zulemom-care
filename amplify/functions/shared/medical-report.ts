/**
 * Reporte para la consulta médica (el PDF de /reporte). TypeScript puro: arma el contenido con los registros de un
 * periodo; la web lo dibuja y el navegador lo guarda como PDF. En español o en inglés (`lang`), según el idioma de la pantalla.
 *
 * Es un resumen de lo REGISTRADO para que el médico tenga contexto. No diagnostica ni interpreta: las observaciones
 * son las mismas reglas de /analisis (shared/insights.ts) y siempre remiten al médico.
 */
import { dayHygiene, diaperHours } from './hygiene';
import { bedCareLabel, type BedCareIn } from './bedcare';
import { daySeries, insights, periodDays, type Insight } from './insights';
import { labelIn } from './labels-en';
import { PAIN_LOCATIONS, SIGNS } from './quicklog';
import type { LogIn } from './report';
import { mxDayBounds, mxNow, hhmmMx } from './time';
import { bpLevel, bpLimits, weightTrend, type BpConfig, type VitalIn } from './vitals';

export type ReportMed = { id: string; name: string; dose?: string | null; instructions?: string | null; purpose?: string | null; schedule?: (string | null)[] | null; active?: boolean | null };
export type ReportDose = { medicationId: string; scheduledAt: string; status?: string | null };
export type ReportAlert = { severity?: string | null; reason: string; createdAt: string };
export type ReportElder = BpConfig & {
  name: string;
  displayName?: string | null;
  fullName?: string | null;
  birthYear?: number | null;
  healthConditions?: string | null;
  allergies?: string | null;
  doctorName?: string | null;
  doctorPhone?: string | null;
  repositionHours?: number | null;
  diaperHours?: number | null;
};

export type MedicalReportInput = {
  elder: ReportElder;
  meds: readonly ReportMed[];
  doses: readonly ReportDose[];
  logs: readonly LogIn[];
  vitals: readonly VitalIn[];
  bedcare: readonly BedCareIn[];
  alerts: readonly ReportAlert[];
  /** Días del periodo, terminando hoy (CDMX). 1 = solo hoy. */
  days: number;
  now: Date;
  /** Idioma del reporte (por defecto español). */
  lang?: 'es' | 'en';
};

export type MedRow = { name: string; dose: string; schedule: string; purpose: string; taken: number; refused: number; missed: number; pending: number; adherence?: number };
export type Section = { id: string; title: string; lines: string[] };
export type MedicalReport = {
  name: string;
  period: string;
  generated: string;
  patient: [string, string][];
  meds: MedRow[];
  sections: Section[];
  observations: Insight[];
  alerts: { when: string; severity: string; reason: string }[];
  disclaimer: string;
};

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDay = (ymd: string, lang: 'es' | 'en' = 'es') =>
  lang === 'en' ? `${MONTHS_EN[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(8, 10))}, ${ymd.slice(0, 4)}` : `${Number(ymd.slice(8, 10))} de ${MONTHS[Number(ymd.slice(5, 7)) - 1]} de ${ymd.slice(0, 4)}`;
const shortDay = (ymd: string, lang: 'es' | 'en' = 'es') =>
  lang === 'en' ? `${MONTHS_EN[Number(ymd.slice(5, 7)) - 1].slice(0, 3)} ${Number(ymd.slice(8, 10))}` : `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1].slice(0, 3)}`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const r0 = (n: number) => Math.round(n);
const r1 = (n: number) => Math.round(n * 10) / 10;
const label = (t: [string, string][], k?: string | null) => t.find(([x]) => x === k)?.[1] ?? k ?? '';

export function buildMedicalReport(input: MedicalReportInput): MedicalReport {
  const { elder, now } = input;
  const lang = input.lang ?? 'es';
  /** x(español, inglés): el texto en el idioma pedido. */
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  /** "1 medición" / "3 mediciones" (en inglés: "1 reading" / "3 readings"). */
  const plural = (n: number, one: string, many: string, oneEn: string, manyEn: string) => `${n} ${n === 1 ? x(one, oneEn) : x(many, manyEn)}`;
  const lab = (t: [string, string][], k?: string | null) => labelIn(lang, label(t, k));
  const days = Math.max(1, input.days);
  const ymds = periodDays(days, now);
  const from = mxDayBounds(ymds[0]).start;
  const to = mxDayBounds(ymds[ymds.length - 1]).end;
  const inPeriod = (iso: string) => new Date(iso) >= from && new Date(iso) < to;
  const name = elder.displayName || elder.name;
  const limits = bpLimits(elder);
  const series = daySeries({ logs: input.logs, vitals: input.vitals, bedcare: input.bedcare, limits, repositionHours: elder.repositionHours ?? 2, days, now, lang });
  // Los promedios por día no cuentan hoy (el día no ha terminado), salvo que el reporte sea solo de hoy.
  const full = days === 1 ? series : series.filter((d) => !d.partial);

  // --- Datos de la persona
  const age = elder.birthYear ? Number(mxNow(now).ymd.slice(0, 4)) - elder.birthYear : undefined;
  const patient: [string, string][] = [
    [x('Nombre', 'Name'), elder.fullName || elder.name],
    ...(age ? ([[x('Edad', 'Age'), x(`${age} años`, `${age} years`)]] as [string, string][]) : []),
    [x('Padecimientos', 'Conditions'), elder.healthConditions || x('No registrados', 'Not recorded')],
    [x('Alergias', 'Allergies'), elder.allergies || x('No registradas', 'Not recorded')],
    ...(elder.doctorName ? ([[x('Médico', 'Doctor'), `${elder.doctorName}${elder.doctorPhone ? ` · ${elder.doctorPhone}` : ''}`]] as [string, string][]) : []),
  ];

  // --- Medicinas y apego
  const doses = input.doses.filter((d) => inPeriod(d.scheduledAt));
  const meds: MedRow[] = input.meds
    .filter((m) => m.active !== false || doses.some((d) => d.medicationId === m.id))
    .map((m) => {
      const ds = doses.filter((d) => d.medicationId === m.id);
      const n = (s: string) => ds.filter((d) => d.status === s).length;
      const taken = n('TAKEN'), refused = n('REFUSED'), missed = n('MISSED'), pending = n('PENDING');
      const closed = taken + refused + missed;
      return {
        name: m.name,
        dose: m.dose || '',
        schedule: (m.schedule ?? []).filter(Boolean).join(', '),
        purpose: m.purpose || '',
        taken, refused, missed, pending,
        adherence: closed ? r0((taken / closed) * 100) : undefined,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const sections: Section[] = [];

  // --- Presión, pulso y peso
  const bp = input.vitals.filter((v) => inPeriod(v.measuredAt) && v.systolic != null && v.diastolic != null);
  const vitalsLines: string[] = [];
  if (bp.length) {
    const sys = bp.map((v) => v.systolic!), dia = bp.map((v) => v.diastolic!);
    const levels = bp.map((v) => bpLevel(v.systolic!, v.diastolic!, limits));
    const high = levels.filter((l) => l === 'ALTA' || l === 'MUY_ALTA').length;
    const low = levels.filter((l) => l === 'BAJA' || l === 'MUY_BAJA').length;
    vitalsLines.push(x(
      `Presión: ${plural(bp.length, 'medición', 'mediciones', 'reading', 'readings')}. Promedio ${r0(avg(sys))}/${r0(avg(dia))} mmHg; mínima ${Math.min(...sys)}/${Math.min(...dia)}, máxima ${Math.max(...sys)}/${Math.max(...dia)}.`,
      `Blood pressure: ${plural(bp.length, 'medición', 'mediciones', 'reading', 'readings')}. Average ${r0(avg(sys))}/${r0(avg(dia))} mmHg; lowest ${Math.min(...sys)}/${Math.min(...dia)}, highest ${Math.max(...sys)}/${Math.max(...dia)}.`,
    ));
    vitalsLines.push(x(
      `Fuera de los límites indicados (${limits.highSys}/${limits.highDia} alta, ${limits.lowSys}/${limits.lowDia} baja): ${high} altas y ${low} bajas.`,
      `Outside the indicated limits (${limits.highSys}/${limits.highDia} high, ${limits.lowSys}/${limits.lowDia} low): ${high} high and ${low} low.`,
    ));
  } else vitalsLines.push(x('Presión: sin mediciones en el periodo.', 'Blood pressure: no readings in the period.'));
  const pulses = input.vitals.filter((v) => inPeriod(v.measuredAt) && v.pulse != null).map((v) => v.pulse!);
  if (pulses.length) vitalsLines.push(x(`Pulso: promedio ${r0(avg(pulses))} lpm (mínimo ${Math.min(...pulses)}, máximo ${Math.max(...pulses)}).`, `Pulse: average ${r0(avg(pulses))} bpm (lowest ${Math.min(...pulses)}, highest ${Math.max(...pulses)}).`));
  const w = weightTrend(input.vitals.filter((v) => new Date(v.measuredAt) < to));
  if (w.latest) {
    const d = shortDay(mxNow(new Date(w.latest.at)).ymd, lang);
    const delta = w.deltaMonthKg !== undefined ? `${w.deltaMonthKg > 0 ? '+' : ''}${w.deltaMonthKg} kg${w.deltaMonthPct !== undefined ? ` (${w.deltaMonthPct > 0 ? '+' : ''}${w.deltaMonthPct} %)` : ''}` : '';
    vitalsLines.push(x(`Peso: último ${w.latest.kg} kg (${d})${delta ? `; cambio en un mes: ${delta}` : ''}.`, `Weight: latest ${w.latest.kg} kg (${d})${delta ? `; change over a month: ${delta}` : ''}.`));
  }
  sections.push({ id: 'vitales', title: x('Presión, pulso y peso', 'Blood pressure, pulse and weight'), lines: vitalsLines });

  // --- Alimentación, líquidos y sueño
  const meals = full.reduce((n, d) => n + d.meals, 0);
  const poor = full.reduce((n, d) => n + d.mealsPoor, 0);
  const liquidDays = full.filter((d) => d.liquidsMl > 0);
  const sleepDays = full.filter((d) => d.sleepHours !== undefined);
  const logsIn = input.logs.filter((l) => inPeriod(l.recordedAt ?? l.createdAt));
  const glucerna = logsIn.filter((l) => (l.type === 'LIQUID' || l.type === 'WATER') && l.liquidType === 'GLUCERNA').length;
  const ml = Math.round(avg(liquidDays.map((d) => d.liquidsMl)) / 100) * 100;
  const food: string[] = [
    meals ? x(`Comidas registradas: ${meals}; ${r0((poor / meals) * 100)} % comió mal o no comió.`, `Meals logged: ${meals}; ${r0((poor / meals) * 100)} % ate poorly or did not eat.`) : x('Comidas: sin registros en el periodo.', 'Meals: no records in the period.'),
    liquidDays.length
      ? x(
          `Líquidos: unos ${ml} ml al día en promedio (${plural(liquidDays.length, 'día registrado', 'días registrados', 'day logged', 'days logged')})${glucerna ? `; ${plural(glucerna, 'Glucerna', 'Glucernas', 'Glucerna', 'Glucernas')}` : ''}.`,
          `Fluids: about ${ml} ml a day on average (${plural(liquidDays.length, 'día registrado', 'días registrados', 'day logged', 'days logged')})${glucerna ? `; ${plural(glucerna, 'Glucerna', 'Glucernas', 'Glucerna', 'Glucernas')}` : ''}.`,
        )
      : x('Líquidos: sin registros en el periodo.', 'Fluids: no records in the period.'),
    sleepDays.length
      ? x(
          `Sueño: ${r1(avg(sleepDays.map((d) => d.sleepHours!)))} h por noche en promedio; ${plural(full.filter((d) => d.sleepPoor).length, 'noche mala', 'noches malas', 'bad night', 'bad nights')}.`,
          `Sleep: ${r1(avg(sleepDays.map((d) => d.sleepHours!)))} h a night on average; ${plural(full.filter((d) => d.sleepPoor).length, 'noche mala', 'noches malas', 'bad night', 'bad nights')}.`,
        )
      : x('Sueño: sin registros en el periodo.', 'Sleep: no records in the period.'),
  ];
  sections.push({ id: 'alimentacion', title: x('Alimentación, líquidos y sueño', 'Food, fluids and sleep'), lines: food });

  // --- Baño, orina y señales
  const bowels = series.reduce((n, d) => n + d.bowels, 0);
  const lastBowel = [...series].reverse().find((d) => d.bowels > 0);
  const hard = series.reduce((n, d) => n + d.hardBowels, 0);
  const bloodRed = series.filter((d) => d.blood === 'ROJA').length;
  const bloodBlack = series.filter((d) => d.blood === 'NEGRA').length;
  const dark = series.reduce((n, d) => n + d.urineDark, 0);
  const signCounts = new Map<string, number>();
  for (const d of series) for (const s of d.signs) signCounts.set(s, (signCounts.get(s) ?? 0) + 1);
  const pains = logsIn.filter((l) => l.type === 'MOOD' && l.moodValue === 'DOLOR');
  const painPlaces = new Map<string, number>();
  const noPlace = x('sin anotar', 'not noted');
  for (const p of pains) {
    const place = lab(PAIN_LOCATIONS, p.painLocation) || noPlace;
    painPlaces.set(place, (painPlaces.get(place) ?? 0) + 1);
  }
  const days1 = (n: number) => plural(n, 'día', 'días', 'day', 'days');
  const body: string[] = [
    bowels
      ? x(
          `Evacuaciones: ${bowels} en el periodo; la última el ${lastBowel?.label}.${hard ? ` ${plural(hard, 'dura', 'duras', 'hard', 'hard')} (Bristol 1-2).` : ''}${bloodRed ? ` Sangre roja: ${days1(bloodRed)}.` : ''}${bloodBlack ? ` Negra: ${days1(bloodBlack)}.` : ''}`,
          `Bowel movements: ${bowels} in the period; the last on ${lastBowel?.label}.${hard ? ` ${hard} hard (Bristol 1-2).` : ''}${bloodRed ? ` Red blood: ${days1(bloodRed)}.` : ''}${bloodBlack ? ` Black: ${days1(bloodBlack)}.` : ''}`,
        )
      : x('Evacuaciones: sin registros en el periodo.', 'Bowel movements: no records in the period.'),
    ...(dark ? [x(`Orina oscura o escasa: ${plural(dark, 'vez', 'veces', 'time', 'times')}.`, `Dark or scarce urine: ${plural(dark, 'vez', 'veces', 'time', 'times')}.`)] : []),
    ...(signCounts.size ? [x(`Señales registradas: ${[...signCounts].map(([k, n]) => `${lab(SIGNS, k).toLowerCase()} (${n})`).join(', ')}.`, `Signs logged: ${[...signCounts].map(([k, n]) => `${lab(SIGNS, k).toLowerCase()} (${n})`).join(', ')}.`)] : []),
    ...(pains.length ? [x(`Dolor: ${plural(pains.length, 'registro', 'registros', 'record', 'records')} (${[...painPlaces].map(([k, n]) => `${k.toLowerCase()} ${n}`).join(', ')}).`, `Pain: ${plural(pains.length, 'registro', 'registros', 'record', 'records')} (${[...painPlaces].map(([k, n]) => `${k.toLowerCase()} ${n}`).join(', ')}).`)] : []),
  ];
  sections.push({ id: 'cuerpo', title: x('Baño, orina y señales', 'Bowels, urine and signs'), lines: body });

  // --- Cuidados en cama y aseo
  const care = input.bedcare.filter((e) => inPeriod(e.doneAt));
  const careLines: string[] = [];
  const postureDays = full.filter((d) => d.postures > 0);
  if (postureDays.length) {
    const limitMin = (elder.repositionHours === 3 ? 3 : 2) * 60 + 60;
    const over = postureDays.filter((d) => d.longestGapMin >= limitMin).length;
    careLines.push(x(
      `Cambios de postura: ${r1(avg(postureDays.map((d) => d.postures)))} al día en promedio; ${days1(over)} con más de ${limitMin / 60} h sin cambio.`,
      `Position changes: ${r1(avg(postureDays.map((d) => d.postures)))} a day on average; ${days1(over)} with more than ${limitMin / 60} h without a change.`,
    ));
  }
  const skin = care.filter((e) => e.kind === 'PIEL' && e.skinFinding && e.skinFinding !== 'BIEN');
  const skinPrefix = new RegExp(`^${x('Piel', 'Skin')}: `);
  if (skin.length) careLines.push(`${x('Piel', 'Skin')}: ${skin.map((e) => `${shortDay(mxNow(new Date(e.doneAt)).ymd, lang)}: ${bedCareLabel(e, lang).replace(skinPrefix, '')}`).join('; ')}.`);
  else if (care.some((e) => e.kind === 'PIEL')) careLines.push(x('Piel: sin enrojecimiento ni heridas registradas.', 'Skin: no redness or sores recorded.'));
  const hyg = ymds.map((ymd) => dayHygiene(input.bedcare, ymd, now));
  const hygFull = days === 1 ? hyg : hyg.slice(0, -1);
  if (hyg.some((h) => h.used)) {
    // Promedio solo de los días en que se anotó el pañal (un día con solo el baño no cuenta como "0 cambios").
    const diaperDays = hygFull.filter((h) => h.diaperChanges > 0);
    const todayChanges = hyg[hyg.length - 1].diaperChanges;
    if (diaperDays.length) {
      careLines.push(x(
        `Pañal: ${r1(avg(diaperDays.map((h) => h.diaperChanges)))} cambios al día en promedio (${plural(diaperDays.length, 'día anotado', 'días anotados', 'day logged', 'days logged')}; revisión cada ${diaperHours(elder)} h).`,
        `Diaper: ${r1(avg(diaperDays.map((h) => h.diaperChanges)))} changes a day on average (${plural(diaperDays.length, 'día anotado', 'días anotados', 'day logged', 'days logged')}; check every ${diaperHours(elder)} h).`,
      ));
    } else if (todayChanges) {
      careLines.push(x(`Pañal: ${plural(todayChanges, 'cambio', 'cambios', 'change', 'changes')} hoy (revisión cada ${diaperHours(elder)} h).`, `Diaper: ${plural(todayChanges, 'cambio', 'cambios', 'change', 'changes')} today (check every ${diaperHours(elder)} h).`));
    }
    const found = new Map<string, number>();
    hyg.forEach((h) => h.findings.forEach((f) => found.set(f, (found.get(f) ?? 0) + 1)));
    const FIND: Record<string, [string, string]> = {
      PIEL_IRRITADA: ['piel irritada en la zona del pañal', 'irritated skin in the diaper area'],
      ORINA_OLOR: ['orina con olor fuerte o muy oscura', 'urine with a strong smell or very dark'],
      PIES_HERIDA: ['herida, ampolla o cambio de color en los pies', 'a sore, blister or color change on the feet'],
      BOCA_LLAGA: ['llagas o sangrado en la boca', 'mouth sores or bleeding'],
    };
    if (found.size) {
      const items = [...found].map(([k, n]) => `${FIND[k] ? x(FIND[k][0], FIND[k][1]) : k} (${days1(n)})`).join('; ');
      careLines.push(x(`Al asearla se notó: ${items}.`, `While cleaning her, we noticed: ${items}.`));
    }
    const feetDays = hyg.filter((h) => h.feetChecked).length;
    careLines.push(x(`Pies revisados: ${feetDays} de ${days} ${days === 1 ? 'día' : 'días'}.`, `Feet checked: ${feetDays} of ${days} ${days === 1 ? 'day' : 'days'}.`));
  }
  if (careLines.length) sections.push({ id: 'cuidados', title: x('Cuidados en cama y aseo', 'Bed care and hygiene'), lines: careLines });

  // --- Avisos a la familia
  const alerts = input.alerts
    .filter((a) => inPeriod(a.createdAt) && (a.severity === 'URGENT' || a.severity === 'DECISION'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((a) => ({ when: `${shortDay(mxNow(new Date(a.createdAt)).ymd, lang)} ${hhmmMx(new Date(a.createdAt))}`, severity: a.severity === 'URGENT' ? x('Urgente', 'Urgent') : x('Decisión', 'Decision'), reason: a.reason }));

  const observations = days >= 7 ? insights({ logs: input.logs, vitals: input.vitals, bedcare: input.bedcare, limits, repositionHours: elder.repositionHours ?? 2, days, now, lang }).filter((i) => i.tone !== 'green') : [];

  return {
    name,
    period: days === 1 ? longDay(ymds[0], lang) : x(`Del ${longDay(ymds[0])} al ${longDay(ymds[ymds.length - 1])} (${days} días)`, `From ${longDay(ymds[0], 'en')} to ${longDay(ymds[ymds.length - 1], 'en')} (${days} days)`),
    generated: x(`${longDay(mxNow(now).ymd)}, ${hhmmMx(now)} (hora de la Ciudad de México)`, `${longDay(mxNow(now).ymd, 'en')}, ${hhmmMx(now)} (Mexico City time)`),
    patient,
    meds,
    sections,
    observations,
    alerts,
    disclaimer: x(
      'Resumen de lo que registraron la familia y la cuidadora en ZuleMom Care. No es un diagnóstico ni sustituye la valoración médica. Las cantidades de líquidos son aproximadas.',
      'Summary of what the family and the caregiver logged in ZuleMom Care. It is not a diagnosis and does not replace a medical evaluation. Fluid amounts are approximate.',
    ),
  };
}
