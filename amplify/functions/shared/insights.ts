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
  /** Idioma del texto (por defecto español: lo usan el reporte y las Lambdas). La pantalla de Análisis pasa 'en' en inglés. */
  lang?: 'es' | 'en';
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
const SIGN_TEXT_EN: Record<string, string> = { CANSANCIO: 'tiredness', PALIDEZ: 'paleness', MAREO: 'dizziness', FALTA_AIRE: 'shortness of breath', CONFUSION: 'confusion', FIEBRE: 'fever' };

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "9 dic" (español) o "Dec 9" (inglés). */
const dayLabel = (ymd: string, lang: 'es' | 'en' = 'es') =>
  lang === 'en' ? `${MONTHS_EN[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(8, 10))}` : `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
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
      label: dayLabel(ymd, input.lang),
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
  const en = input.lang === 'en';
  /** x(español, inglés): el texto en el idioma pedido. */
  const x = (es: string, enText: string) => (en ? enText : es);
  const all = daySeries({ ...input, days: Math.max(input.days, 14) });
  const period = all.slice(-input.days);
  const done = period.filter((d) => !d.partial);
  const last7 = all.filter((d) => !d.partial).slice(-7);
  const last14 = all.slice(-14);
  const out: Insight[] = [];
  const doctor = x('Coméntelo con su médico.', 'Talk to her doctor about it.');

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
        title: x(`Lleva ${daysWithout} días sin evacuar`, `${daysWithout} days without a bowel movement`),
        detail: x('Según lo registrado. Tres días o más sin evacuar en una persona en cama es estreñimiento y conviene atenderlo pronto.', 'According to the records. Three or more days without a bowel movement in a bedridden person is constipation and should be addressed soon.'),
        actions: [x('Ofrézcale líquidos a lo largo del día.', 'Offer her fluids throughout the day.'), x('Alimentos con fibra si los puede comer: papaya, ciruela pasa, avena, frijoles.', 'Fiber-rich foods if she can eat them: papaya, prunes, oatmeal, beans.'), x('Movilización suave todos los días.', 'Gentle movement every day.'), x('No le dé laxantes ni supositorios sin preguntar a su médico.', "Don't give her laxatives or suppositories without asking her doctor."), doctor],
      });
  } else if (period.some((d) => d.logged)) {
    out.push({ id: 'registrar-bano', tone: 'yellow', title: x('No se ha registrado el baño', 'Bathroom visits have not been logged'), detail: x('Sin evacuaciones registradas en las últimas dos semanas no se puede saber si hay estreñimiento.', 'With no bowel movements logged in the last two weeks, there is no way to know if there is constipation.'), actions: [x('Anote cada evacuación en Hoy > Registro rápido > Baño. Es un toque.', 'Log each bowel movement in Today > Quick log > Bathroom. It is one tap.')] });
  }
  const black = last14.filter((d) => d.blood === 'NEGRA');
  if (black.length)
    out.push({
      id: 'evacuacion-negra', tone: 'red',
      title: x(`Evacuación negra (${plural(black.length, 'vez', 'veces')} en 2 semanas)`, `Black stool (${plural(black.length, 'time', 'times')} in 2 weeks)`),
      detail: x('Una evacuación negra, como chapopote, puede ser sangrado del estómago o del intestino. También la causan el hierro y el Pepto-Bismol.', 'A black, tar-like stool can be bleeding from the stomach or intestine. Iron and Pepto-Bismol can also cause it.'),
      actions: [x('Avísele hoy a su médico, aunque ella se sienta bien.', 'Tell her doctor today, even if she feels fine.'), x('Si está mareada, pálida, confundida o vomita sangre: 911.', 'If she is dizzy, pale, confused or vomits blood: call 911 (in Mexico).')],
    });
  const redDays = last14.filter((d) => d.blood === 'ROJA');
  if (redDays.length) {
    const hard = last14.reduce((n, d) => n + d.hardBowels, 0);
    const strain = last14.some((d) => d.strain);
    out.push({
      id: 'sangre-roja', tone: 'red',
      title: x(`Sangre roja al evacuar (${plural(redDays.length, 'día', 'días')} en 2 semanas)`, `Red blood in the stool (${plural(redDays.length, 'day', 'days')} in 2 weeks)`),
      detail:
        hard || strain
          ? x('Con heces duras o esfuerzo, esto es típico de hemorroides o de una fisura. Aun así, el sangrado siempre lo debe revisar el médico: no hay que suponer que es por hemorroides.', "With hard stools or straining, this is typical of hemorrhoids or a fissure. Even so, a doctor should always check bleeding: don't assume it is hemorrhoids.")
          : x('Puede deberse a hemorroides o a una fisura, pero el sangrado siempre lo debe revisar el médico.', 'It may be hemorrhoids or a fissure, but a doctor should always check bleeding.'),
      actions: [x('Evite el esfuerzo: líquidos, fibra y movilización ayudan a que las heces salgan suaves.', 'Avoid straining: fluids, fiber and movement help keep stools soft.'), x('Limpie con suavidad, con agua tibia o toallitas sin alcohol.', 'Clean gently, with warm water or alcohol-free wipes.'), doctor],
    });
  }
  const bowelsWeek = last7.reduce((n, d) => n + d.bowels, 0);
  const hard14 = last14.reduce((n, d) => n + d.hardBowels, 0);
  if (loggingBowel && !out.some((i) => i.id === 'sin-evacuar') && (hard14 >= 2 || (last7.length >= 7 && bowelsWeek < 3)))
    out.push({
      id: 'estrenimiento', tone: 'yellow',
      title: x('Posible estreñimiento', 'Possible constipation'),
      detail: x(`En la última semana: ${plural(bowelsWeek, 'evacuación', 'evacuaciones')}${hard14 ? `; ${plural(hard14, 'fue dura', 'fueron duras')} en 2 semanas` : ''}. Menos de 3 por semana o heces duras indican estreñimiento.`, `In the last week: ${plural(bowelsWeek, 'bowel movement', 'bowel movements')}${hard14 ? `; ${hard14} ${hard14 === 1 ? 'was' : 'were'} hard in 2 weeks` : ''}. Fewer than 3 a week, or hard stools, point to constipation.`),
      actions: [x('Líquidos a lo largo del día.', 'Fluids throughout the day.'), x('Fibra: papaya, ciruela pasa, avena, frijoles.', 'Fiber: papaya, prunes, oatmeal, beans.'), x('Movilización suave diaria y un horario fijo para el baño, por ejemplo después del desayuno.', 'Gentle daily movement and a fixed bathroom time, for example after breakfast.'), doctor],
    });

  // --- Señales que pueden asociarse a anemia (la confirma solo un análisis de sangre)
  const signs14 = last14.flatMap((d) => d.signs).filter((s) => ANEMIA_SIGNS.includes(s));
  if (signs14.length >= 2) {
    const meals14 = last14.reduce((n, d) => n + d.meals, 0);
    const poor14 = last14.reduce((n, d) => n + d.mealsPoor, 0);
    const w = weightTrend(input.vitals);
    const why = [x(`${[...new Set(signs14)].map((s) => SIGN_TEXT[s]).join(', ')} (${plural(signs14.length, 'vez', 'veces')} en 2 semanas)`, `${[...new Set(signs14)].map((s) => SIGN_TEXT_EN[s]).join(', ')} (${plural(signs14.length, 'time', 'times')} in 2 weeks)`)];
    if (meals14 >= 5 && poor14 / meals14 >= 0.4) why.push(x(`comió mal o no comió en ${Math.round((poor14 / meals14) * 100)} % de las comidas`, `ate poorly or did not eat at ${Math.round((poor14 / meals14) * 100)} % of meals`));
    if (w.deltaMonthPct !== undefined && w.deltaMonthPct <= -3) why.push(x(`bajó ${Math.abs(w.deltaMonthPct)} % de peso en un mes`, `lost ${Math.abs(w.deltaMonthPct)} % of her weight in a month`));
    if (last14.some((d) => d.blood)) why.push(x('hubo sangre al evacuar', 'there was blood in the stool'));
    out.push({
      id: 'anemia', tone: why.length >= 2 ? 'red' : 'yellow',
      title: x('Señales que pueden tener relación con anemia', 'Signs that may be related to anemia'),
      detail: x(`Se registró: ${why.join('; ')}. Estas señales tienen muchas causas; la anemia solo se confirma con un análisis de sangre.`, `Logged: ${why.join('; ')}. These signs have many causes; anemia is only confirmed with a blood test.`),
      actions: [x('Pregúntele a su médico si conviene una biometría hemática (análisis de sangre).', 'Ask her doctor whether a complete blood count (blood test) is advisable.'), x('Lleve a la consulta esta pantalla o el reporte diario.', 'Bring this screen or the daily report to the appointment.')],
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
        title: x(`Toma pocos líquidos: unos ${round(ml / 100) * 100} ml al día`, `Drinks little: about ${round(ml / 100) * 100} ml a day`),
        detail: x(`Promedio de la última semana según lo registrado (aproximado por vasos y tazas)${dark ? `; orina poca u oscura ${plural(dark, 'vez', 'veces')}` : ''}. Como referencia, una persona mayor necesita alrededor de 1.5 litros al día, salvo que su médico le haya indicado tomar menos (por ejemplo por el corazón o los riñones).`, `Last week's average according to the logs (approximated from glasses and cups)${dark ? `; little or dark urine ${plural(dark, 'time', 'times')}` : ''}. As a reference, an older person needs about 1.5 liters a day, unless her doctor told her to drink less (for example because of the heart or kidneys).`),
        actions: [x('Ofrézcale sorbos pequeños cada hora, no solo con las comidas.', 'Offer small sips every hour, not only with meals.'), x('Gelatina, sopa, fruta con agua (sandía, melón) también cuentan.', 'Gelatin, soup and water-rich fruit (watermelon, melon) count too.'), x('Anote cada vaso para que el cálculo sea correcto.', 'Log every glass so the estimate is accurate.')],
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
        title: x(`Duerme poco: unas ${round(h, 1)} h por noche`, `Sleeps little: about ${round(h, 1)} h a night`),
        detail: x(`Promedio de ${plural(nights.length, 'noche', 'noches')} registradas${poor ? `; ${plural(poor, 'noche', 'noches')} casi sin dormir` : ''}. Para mayores de 65 años la referencia es de 7 a 8 horas.`, `Average of ${plural(nights.length, 'night', 'nights')} logged${poor ? `; ${plural(poor, 'night', 'nights')} with barely any sleep` : ''}. For people over 65 the reference is 7 to 8 hours.`),
        actions: [x('Luz natural y actividad de día; cuarto oscuro y tranquilo de noche.', 'Natural light and activity by day; a dark, quiet room at night.'), x('Siestas cortas, de menos de una hora.', 'Short naps, under an hour.'), x('Revise si el dolor, la sed o ir al baño la despiertan.', 'Check whether pain, thirst or needing the bathroom wakes her.'), x('Antes de darle algo para dormir, pregúntele a su médico.', 'Before giving her anything to sleep, ask her doctor.')],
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
      title: x(`Come poco: ${Math.round((poor7 / meals7) * 100)} % de las comidas mal o nada`, `Eats little: ${Math.round((poor7 / meals7) * 100)} % of meals poorly or not at all`),
      detail: x(`Última semana, ${plural(meals7, 'comida registrada', 'comidas registradas')}${losing ? `, y bajó ${Math.abs(w.deltaMonthPct!)} % de peso en un mes` : ''}.`, `Last week, ${plural(meals7, 'meal logged', 'meals logged')}${losing ? `, and she lost ${Math.abs(w.deltaMonthPct!)} % of her weight in a month` : ''}.`),
      actions: [x('Porciones pequeñas más seguido, con lo que más le guste.', 'Small portions more often, of what she likes most.'), x('Revise si le duele la boca, la dentadura o si le cuesta tragar.', 'Check whether her mouth or dentures hurt, or whether she has trouble swallowing.'), doctor],
    });
  }

  // --- Ánimo y compañía
  const sadDays = last7.filter((d) => d.sad).length;
  if (sadDays >= 3) {
    const companyDays = last7.filter((d) => d.company > 0).length;
    out.push({
      id: 'animo', tone: 'yellow',
      title: x(`Triste o inquieta ${sadDays} de los últimos 7 días`, `Sad or restless ${sadDays} of the last 7 days`),
      detail: x(`${companyDays === 0 ? 'No se registró compañía en la semana. ' : companyDays < 4 ? `Hubo compañía registrada solo ${plural(companyDays, 'día', 'días')}. ` : ''}La tristeza que dura días en una persona mayor es frecuente y se puede tratar.`, `${companyDays === 0 ? 'No company was logged this week. ' : companyDays < 4 ? `Company was logged on only ${plural(companyDays, 'day', 'days')}. ` : ''}Sadness that lasts for days is common in older people and can be treated.`),
      actions: [x('Más ratos de compañía: plática, música, llamadas con los nietos.', 'More time with company: conversation, music, calls with the grandchildren.'), x('Pida a la familia que grabe mensajes de voz.', 'Ask the family to record voice messages.'), doctor],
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
        title: x(`Presión fuera de rango ${off} de ${bpDays.length} días`, `Blood pressure out of range ${off} of ${bpDays.length} days`),
        detail: x(`${crisis ? `${plural(crisis, 'día fue', 'días fueron')} muy alta o muy baja. ` : ''}Límites de aviso: ${input.limits.highSys}/${input.limits.highDia} y ${input.limits.lowSys}/${input.limits.lowDia}.`, `${crisis ? `${crisis} ${crisis === 1 ? 'day was' : 'days were'} very high or very low. ` : ''}Alert limits: ${input.limits.highSys}/${input.limits.highDia} and ${input.limits.lowSys}/${input.limits.lowDia}.`),
        actions: [x('Lleve la gráfica a su médico: puede ajustar el tratamiento o los límites.', 'Take the chart to her doctor: they may adjust the treatment or the limits.'), x('Tómela a la misma hora, en reposo y en el mismo brazo para comparar.', 'Take it at the same time, at rest and on the same arm so readings can be compared.')],
      });
    else out.push({ id: 'presion-ok', tone: 'green', title: x(`Presión en rango ${levels.length - off} de ${bpDays.length} días`, `Blood pressure in range ${levels.length - off} of ${bpDays.length} days`), detail: x('Según las mediciones registradas del periodo.', 'According to the readings logged in the period.'), actions: [] });
  }

  // --- Postura
  const postureDays = done.filter((d) => d.postures > 0);
  if (postureDays.length >= 3) {
    const limit = input.repositionHours * 60 + 60;
    const late = postureDays.filter((d) => d.longestGapMin >= limit).length;
    if (late)
      out.push({
        id: 'postura', tone: late >= 3 ? 'red' : 'yellow',
        title: x(`${plural(late, 'día', 'días')} con más de ${input.repositionHours + 1} horas sin cambio de postura`, `${plural(late, 'day', 'days')} with more than ${input.repositionHours + 1} hours without a position change`),
        detail: x(`De ${plural(postureDays.length, 'día registrado', 'días registrados')}. Pasar muchas horas en la misma posición es la causa principal de las úlceras por presión.`, `Out of ${plural(postureDays.length, 'day logged', 'days logged')}. Spending many hours in the same position is the main cause of pressure ulcers.`),
        actions: [x('Revise en qué horario se atrasan los cambios y quién puede cubrirlo.', 'Check what time of day the changes fall behind and who can cover them.'), x('Un colchón antiescaras ayuda, pero no sustituye los cambios.', 'An anti-bedsore mattress helps, but does not replace the position changes.')],
      });
    else out.push({ id: 'postura-ok', tone: 'green', title: x('Cambios de postura al día', 'Position changes on schedule'), detail: x(`En los ${plural(postureDays.length, 'día registrado', 'días registrados')} del periodo.`, `In the ${plural(postureDays.length, 'day logged', 'days logged')} of the period.`), actions: [] });
  }

  const order: Record<Tone, number> = { red: 0, yellow: 1, green: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
