/**
 * Análisis de hábitos: series por día (para las gráficas de /analisis) y observaciones con reglas explícitas.
 * TypeScript puro y determinista. Horas en America/Mexico_City. Fuentes y razones de cada regla: docs/ANALISIS.md.
 *
 * NO diagnostica. Cada observación dice en qué se basa ("según lo registrado") y qué hacer, casi siempre
 * "coméntelo con su médico". Con pocos datos no se concluye nada: cada regla pide un mínimo de registros.
 */
import { dayCare, type BedCareIn } from './bedcare';
import type { LogIn } from './report';
import { mxDayBounds, mxLocalToUtc, mxNow } from './time';
import { bpLevel, weightTrend, type BpLimits, type VitalIn } from './vitals';

export type Tone = 'red' | 'yellow' | 'green';
export type Insight = { id: string; tone: Tone; title: string; detail: string; actions: string[] };

export type DaySeries = {
  ymd: string;
  /** "9 dic" */
  label: string;
  /** El día de hoy (incompleto): se grafica pero no entra en los promedios. */
  partial: boolean;
  logged: boolean;
  sys?: number;
  dia?: number;
  pulse?: number;
  weight?: number;
  postures: number;
  longestGapMin: number;
  meals: number;
  mealsGood: number;
  mealsPoor: number;
  liquidsMl: number;
  sleepHours?: number;
  sleepPoor: boolean;
  bowels: number;
  hardBowels: number;
  blood: 'ROJA' | 'NEGRA' | null;
  strain: boolean;
  urineDark: number;
  signs: string[];
  sad: boolean;
  company: number;
};

export type InsightInput = {
  logs: readonly LogIn[];
  vitals: readonly VitalIn[];
  bedcare: readonly BedCareIn[];
  limits: BpLimits;
  repositionHours: number;
  /** Días a analizar, terminando hoy (CDMX). */
  days: number;
  now: Date;
};

/** Mililitros aproximados por cantidad registrada. Sin cantidad se cuenta un vaso chico. */
export const ML: Record<string, number> = { MEDIO_VASO: 125, VASO: 250, TAZA: 240, LATA: 300 };
export const ML_DEFAULT = 200;
/** Meta orientativa de líquidos al día (salvo que el médico indique restricción). */
export const LIQUID_GOAL_ML = 1500;
export const LIQUID_LOW_ML = 1000;
/** Referencia de sueño para mayores de 65 años (National Sleep Foundation: 7 a 8 h). */
export const SLEEP_REF_H = 7;
const ANEMIA_SIGNS = ['CANSANCIO', 'PALIDEZ', 'MAREO', 'FALTA_AIRE'];
const SIGN_TEXT: Record<string, string> = { CANSANCIO: 'cansancio', PALIDEZ: 'palidez', MAREO: 'mareo', FALTA_AIRE: 'falta de aire', CONFUSION: 'confusión', FIEBRE: 'fiebre' };

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayLabel = (ymd: string) => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Lista de días (YYYY-MM-DD, CDMX) del periodo, del más viejo a hoy. */
export function periodDays(days: number, now: Date): string[] {
  const today = mxNow(now).ymd;
  const noon = mxLocalToUtc(today, '12:00').getTime();
  return Array.from({ length: days }, (_, i) => mxNow(new Date(noon - (days - 1 - i) * 86_400_000)).ymd);
}

export function daySeries(input: InsightInput): DaySeries[] {
  const today = mxNow(input.now).ymd;
  return periodDays(input.days, input.now).map((ymd) => {
    const { start, end } = mxDayBounds(ymd);
    const inDay = (iso: string) => new Date(iso) >= start && new Date(iso) < end;
    const logs = input.logs.filter((l) => inDay(l.recordedAt ?? l.createdAt));
    const vit = input.vitals.filter((v) => inDay(v.measuredAt)).sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
    const bp = vit.filter((v) => v.systolic != null && v.diastolic != null);
    const care = dayCare(input.bedcare, ymd, ymd === today ? input.now : end);
    const meals = logs.filter((l) => l.type === 'MEAL' && l.rating);
    const bowels = logs.filter((l) => l.type === 'BOWEL');
    const sleep = logs.filter((l) => l.type === 'SLEEP' && l.sleepHours != null);
    const blood = bowels.some((b) => b.blood === 'NEGRA') ? 'NEGRA' : bowels.some((b) => b.blood === 'ROJA') ? 'ROJA' : null;
    return {
      ymd,
      label: dayLabel(ymd),
      partial: ymd === today,
      logged: logs.length > 0,
      // Si hubo dos lecturas, cuenta la primera (la de la mañana, la que se compara día con día).
      sys: bp[0]?.systolic ?? undefined,
      dia: bp[0]?.diastolic ?? undefined,
      pulse: vit.find((v) => v.pulse != null)?.pulse ?? undefined,
      weight: [...vit].reverse().find((v) => v.weightKg != null)?.weightKg ?? undefined,
      postures: care.postureChanges,
      longestGapMin: care.longestGapMin,
      meals: meals.length,
      mealsGood: meals.filter((m) => m.rating === 'MUY_BIEN' || m.rating === 'BIEN').length,
      mealsPoor: meals.filter((m) => m.rating === 'MAL' || m.rating === 'NO_COMIO').length,
      liquidsMl: logs.filter((l) => l.type === 'LIQUID' || l.type === 'WATER').reduce((n, l) => n + (ML[l.amount ?? ''] ?? ML_DEFAULT), 0),
      sleepHours: sleep[sleep.length - 1]?.sleepHours ?? undefined,
      sleepPoor: logs.some((l) => l.type === 'SLEEP' && l.sleepQuality === 'MAL'),
      bowels: bowels.length,
      hardBowels: bowels.filter((b) => b.bowelType != null && b.bowelType <= 2).length,
      blood,
      strain: bowels.some((b) => b.strain === true),
      urineDark: logs.filter((l) => l.type === 'URINE' && l.urine === 'OSCURA').length,
      signs: logs.filter((l) => l.type === 'SIGN' && l.sign).map((l) => l.sign!),
      sad: logs.some((l) => l.type === 'MOOD' && (l.moodValue === 'TRISTE' || l.moodValue === 'INQUIETA')),
      company: care.company.length,
    };
  });
}

/** Observaciones del periodo, de la más importante a la menos. */
export function insights(input: InsightInput): Insight[] {
  const all = daySeries({ ...input, days: Math.max(input.days, 14) });
  const period = all.slice(-input.days);
  const done = period.filter((d) => !d.partial);
  const last7 = all.filter((d) => !d.partial).slice(-7);
  const last14 = all.slice(-14);
  const out: Insight[] = [];
  const doctor = 'Coméntelo con su médico.';

  // --- Evacuación: días sin evacuar, sangre, estreñimiento
  const bowelLogs = input.logs.filter((l) => l.type === 'BOWEL').sort((a, b) => (b.recordedAt ?? b.createdAt).localeCompare(a.recordedAt ?? a.createdAt));
  const loggingBowel = last14.some((d) => d.bowels > 0);
  if (loggingBowel) {
    const lastAt = new Date(bowelLogs[0].recordedAt ?? bowelLogs[0].createdAt);
    // Días del calendario (CDMX), no bloques de 24 h: evacuó el lunes y hoy es jueves = 3 días, sin importar la hora.
    const dayNum = (d: Date) => Date.parse(`${mxNow(d).ymd}T00:00:00Z`) / 86_400_000;
    const daysWithout = dayNum(input.now) - dayNum(lastAt);
    if (daysWithout >= 3)
      out.push({
        id: 'sin-evacuar', tone: 'red',
        title: `Lleva ${daysWithout} días sin evacuar`,
        detail: 'Según lo registrado. Tres días o más sin evacuar en una persona en cama es estreñimiento y conviene atenderlo pronto.',
        actions: ['Ofrézcale líquidos a lo largo del día.', 'Alimentos con fibra si los puede comer: papaya, ciruela pasa, avena, frijoles.', 'Movilización suave todos los días.', 'No le dé laxantes ni supositorios sin preguntar a su médico.', doctor],
      });
  } else if (period.some((d) => d.logged)) {
    out.push({ id: 'registrar-bano', tone: 'yellow', title: 'No se ha registrado el baño', detail: 'Sin evacuaciones registradas en las últimas dos semanas no se puede saber si hay estreñimiento.', actions: ['Anote cada evacuación en Hoy > Registro rápido > Baño. Es un toque.'] });
  }
  const black = last14.filter((d) => d.blood === 'NEGRA');
  if (black.length)
    out.push({
      id: 'evacuacion-negra', tone: 'red',
      title: `Evacuación negra (${plural(black.length, 'vez', 'veces')} en 2 semanas)`,
      detail: 'Una evacuación negra, como chapopote, puede ser sangrado del estómago o del intestino. También la causan el hierro y el Pepto-Bismol.',
      actions: ['Avísele hoy a su médico, aunque ella se sienta bien.', 'Si está mareada, pálida, confundida o vomita sangre: 911.'],
    });
  const redDays = last14.filter((d) => d.blood === 'ROJA');
  if (redDays.length) {
    const hard = last14.reduce((n, d) => n + d.hardBowels, 0);
    const strain = last14.some((d) => d.strain);
    out.push({
      id: 'sangre-roja', tone: 'red',
      title: `Sangre roja al evacuar (${plural(redDays.length, 'día', 'días')} en 2 semanas)`,
      detail:
        hard || strain
          ? 'Con heces duras o esfuerzo, esto es típico de hemorroides o de una fisura. Aun así, el sangrado siempre lo debe revisar el médico: no hay que suponer que es por hemorroides.'
          : 'Puede deberse a hemorroides o a una fisura, pero el sangrado siempre lo debe revisar el médico.',
      actions: ['Evite el esfuerzo: líquidos, fibra y movilización ayudan a que las heces salgan suaves.', 'Limpie con suavidad, con agua tibia o toallitas sin alcohol.', doctor],
    });
  }
  const bowelsWeek = last7.reduce((n, d) => n + d.bowels, 0);
  const hard14 = last14.reduce((n, d) => n + d.hardBowels, 0);
  if (loggingBowel && !out.some((i) => i.id === 'sin-evacuar') && (hard14 >= 2 || (last7.length >= 7 && bowelsWeek < 3)))
    out.push({
      id: 'estrenimiento', tone: 'yellow',
      title: 'Posible estreñimiento',
      detail: `En la última semana: ${plural(bowelsWeek, 'evacuación', 'evacuaciones')}${hard14 ? `; ${plural(hard14, 'fue dura', 'fueron duras')} en 2 semanas` : ''}. Menos de 3 por semana o heces duras indican estreñimiento.`,
      actions: ['Líquidos a lo largo del día.', 'Fibra: papaya, ciruela pasa, avena, frijoles.', 'Movilización suave diaria y un horario fijo para el baño, por ejemplo después del desayuno.', doctor],
    });

  // --- Señales que pueden asociarse a anemia (la confirma solo un análisis de sangre)
  const signs14 = last14.flatMap((d) => d.signs).filter((s) => ANEMIA_SIGNS.includes(s));
  if (signs14.length >= 2) {
    const meals14 = last14.reduce((n, d) => n + d.meals, 0);
    const poor14 = last14.reduce((n, d) => n + d.mealsPoor, 0);
    const w = weightTrend(input.vitals);
    const why = [`${[...new Set(signs14)].map((s) => SIGN_TEXT[s]).join(', ')} (${plural(signs14.length, 'vez', 'veces')} en 2 semanas)`];
    if (meals14 >= 5 && poor14 / meals14 >= 0.4) why.push(`comió mal o no comió en ${Math.round((poor14 / meals14) * 100)} % de las comidas`);
    if (w.deltaMonthPct !== undefined && w.deltaMonthPct <= -3) why.push(`bajó ${Math.abs(w.deltaMonthPct)} % de peso en un mes`);
    if (last14.some((d) => d.blood)) why.push('hubo sangre al evacuar');
    out.push({
      id: 'anemia', tone: why.length >= 2 ? 'red' : 'yellow',
      title: 'Señales que pueden tener relación con anemia',
      detail: `Se registró: ${why.join('; ')}. Estas señales tienen muchas causas; la anemia solo se confirma con un análisis de sangre.`,
      actions: ['Pregúntele a su médico si conviene una biometría hemática (análisis de sangre).', 'Lleve a la consulta esta pantalla o el reporte diario.'],
    });
  }

  // --- Líquidos
  // Solo los días con líquidos anotados: un día sin anotar no es un día sin tomar.
  const liquidDays = last7.filter((d) => d.liquidsMl > 0);
  if (liquidDays.length >= 3) {
    const ml = avg(liquidDays.map((d) => d.liquidsMl));
    const dark = last7.reduce((n, d) => n + d.urineDark, 0);
    if (ml < LIQUID_GOAL_ML || dark >= 2)
      out.push({
        id: 'liquidos', tone: ml < LIQUID_LOW_ML ? 'red' : 'yellow',
        title: `Toma pocos líquidos: unos ${round(ml / 100) * 100} ml al día`,
        detail: `Promedio de la última semana según lo registrado (aproximado por vasos y tazas)${dark ? `; orina poca u oscura ${plural(dark, 'vez', 'veces')}` : ''}. Como referencia, una persona mayor necesita alrededor de 1.5 litros al día, salvo que su médico le haya indicado tomar menos (por ejemplo por el corazón o los riñones).`,
        actions: ['Ofrézcale sorbos pequeños cada hora, no solo con las comidas.', 'Gelatina, sopa, fruta con agua (sandía, melón) también cuentan.', 'Anote cada vaso para que el cálculo sea correcto.'],
      });
  }

  // --- Sueño
  const nights = last7.filter((d) => d.sleepHours !== undefined);
  if (nights.length >= 3) {
    const h = avg(nights.map((d) => d.sleepHours!));
    const poor = last7.filter((d) => d.sleepPoor).length;
    if (h < 5 || poor >= 3)
      out.push({
        id: 'sueno', tone: 'yellow',
        title: `Duerme poco: unas ${round(h, 1)} h por noche`,
        detail: `Promedio de ${plural(nights.length, 'noche', 'noches')} registradas${poor ? `; ${plural(poor, 'noche', 'noches')} casi sin dormir` : ''}. Para mayores de 65 años la referencia es de 7 a 8 horas.`,
        actions: ['Luz natural y actividad de día; cuarto oscuro y tranquilo de noche.', 'Siestas cortas, de menos de una hora.', 'Revise si el dolor, la sed o ir al baño la despiertan.', 'Antes de darle algo para dormir, pregúntele a su médico.'],
      });
  }

  // --- Comida
  const meals7 = last7.reduce((n, d) => n + d.meals, 0);
  const poor7 = last7.reduce((n, d) => n + d.mealsPoor, 0);
  if (meals7 >= 5 && poor7 / meals7 >= 0.4) {
    const w = weightTrend(input.vitals);
    const losing = w.deltaMonthPct !== undefined && w.deltaMonthPct <= -3;
    out.push({
      id: 'comida', tone: losing ? 'red' : 'yellow',
      title: `Come poco: ${Math.round((poor7 / meals7) * 100)} % de las comidas mal o nada`,
      detail: `Última semana, ${plural(meals7, 'comida registrada', 'comidas registradas')}${losing ? `, y bajó ${Math.abs(w.deltaMonthPct!)} % de peso en un mes` : ''}.`,
      actions: ['Porciones pequeñas más seguido, con lo que más le guste.', 'Revise si le duele la boca, la dentadura o si le cuesta tragar.', doctor],
    });
  }

  // --- Ánimo y compañía
  const sadDays = last7.filter((d) => d.sad).length;
  if (sadDays >= 3) {
    const companyDays = last7.filter((d) => d.company > 0).length;
    out.push({
      id: 'animo', tone: 'yellow',
      title: `Triste o inquieta ${sadDays} de los últimos 7 días`,
      detail: `${companyDays === 0 ? 'No se registró compañía en la semana. ' : companyDays < 4 ? `Hubo compañía registrada solo ${plural(companyDays, 'día', 'días')}. ` : ''}La tristeza que dura días en una persona mayor es frecuente y se puede tratar.`,
      actions: ['Más ratos de compañía: plática, música, llamadas con los nietos.', 'Pida a la familia que grabe mensajes de voz.', doctor],
    });
  }

  // --- Presión
  const bpDays = done.filter((d) => d.sys !== undefined && d.dia !== undefined);
  if (bpDays.length >= 5) {
    const levels = bpDays.map((d) => bpLevel(d.sys!, d.dia!, input.limits));
    const crisis = levels.filter((l) => l === 'MUY_ALTA' || l === 'MUY_BAJA').length;
    const off = levels.filter((l) => l !== 'NORMAL').length;
    const pct = Math.round((off / levels.length) * 100);
    if (crisis || pct >= 30)
      out.push({
        id: 'presion', tone: crisis ? 'red' : 'yellow',
        title: `Presión fuera de rango ${off} de ${bpDays.length} días`,
        detail: `${crisis ? `${plural(crisis, 'día fue', 'días fueron')} muy alta o muy baja. ` : ''}Límites de aviso: ${input.limits.highSys}/${input.limits.highDia} y ${input.limits.lowSys}/${input.limits.lowDia}.`,
        actions: ['Lleve la gráfica a su médico: puede ajustar el tratamiento o los límites.', 'Tómela a la misma hora, en reposo y en el mismo brazo para comparar.'],
      });
    else out.push({ id: 'presion-ok', tone: 'green', title: `Presión en rango ${levels.length - off} de ${bpDays.length} días`, detail: 'Según las mediciones registradas del periodo.', actions: [] });
  }

  // --- Postura
  const postureDays = done.filter((d) => d.postures > 0);
  if (postureDays.length >= 3) {
    const limit = input.repositionHours * 60 + 60;
    const late = postureDays.filter((d) => d.longestGapMin >= limit).length;
    if (late)
      out.push({
        id: 'postura', tone: late >= 3 ? 'red' : 'yellow',
        title: `${plural(late, 'día', 'días')} con más de ${input.repositionHours + 1} horas sin cambio de postura`,
        detail: `De ${plural(postureDays.length, 'día registrado', 'días registrados')}. Pasar muchas horas en la misma posición es la causa principal de las úlceras por presión.`,
        actions: ['Revise en qué horario se atrasan los cambios y quién puede cubrirlo.', 'Un colchón antiescaras ayuda, pero no sustituye los cambios.'],
      });
    else out.push({ id: 'postura-ok', tone: 'green', title: 'Cambios de postura al día', detail: `En los ${plural(postureDays.length, 'día registrado', 'días registrados')} del periodo.`, actions: [] });
  }

  const order: Record<Tone, number> = { red: 0, yellow: 1, green: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
