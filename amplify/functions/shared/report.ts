/**
 * Reporte del día de una persona mayor. TypeScript puro y determinista: lo usan la Lambda daily-report y la
 * vista previa de /familia (modo demo). Todas las horas se muestran en America/Mexico_City.
 *
 * buildReport arma los datos del día; fallbackSummary escribe un resumen cálido SIN IA (se usa cuando la
 * generación con Bedrock falla, así el reporte siempre llega); aiEvents arma el JSON que recibe dailySummary.
 */
import { elderDisplayName, type ElderNameLike } from './elder';
import { labelIn } from './labels-en';
import { LIQUID_AMOUNTS, LIQUID_TYPES, MEAL_MOMENTS, MEAL_RATINGS, MOODS, PAIN_INTENSITIES, PAIN_LOCATIONS, logLabel, type QuickLogFields } from './quicklog';
import { appliesOn, type RoutineLike } from './tv';
import { hhmmMx, minutesOf, mxDayBounds, mxNow } from './time';
import { bedCareLabel, dayCare, duration, type BedCareIn } from './bedcare';
import { dayHygiene, findingsText } from './hygiene';
import { bpLimits, classifyBp, classifyPulse, vitalsLabel, weightTrend, type BpConfig, type VitalIn, type WeightTrend } from './vitals';

export type DoseIn = { medicationId: string; scheduledAt: string; status?: string | null; recordedBy?: string | null; snoozeCount?: number | null };
export type LogIn = {
  type?: string | null;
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
  recordedBy?: string | null;
  recordedAt?: string | null;
  createdAt: string;
};
export type AlertIn = { severity?: string | null; reason: string; resolved?: boolean | null; resolvedBy?: string | null; createdAt: string };
export type ListeningIn = { sourceType?: string | null; title?: string | null; startedAt: string; durationSec: number };
export type CallIn = { direction?: string | null; status?: string | null; contactId?: string | null; fromNumber?: string | null; startedAt: string; durationSec?: number | null };

export type ReportInput = {
  elder: ElderNameLike;
  /** Día local YYYY-MM-DD (America/Mexico_City). */
  ymd: string;
  /** CareMember.id -> nombre. */
  members: ReadonlyMap<string, string>;
  medications: { id: string; name: string }[];
  contacts: { id: string; name: string }[];
  doses: DoseIn[];
  logs: LogIn[];
  /** Alertas del elder: las del día, y las anteriores que sigan sin resolver. */
  alerts: AlertIn[];
  listening: ListeningIn[];
  calls: CallIn[];
  tvRoutines: (RoutineLike & { id?: string })[];
  /** Signos vitales de los últimos ~45 días (para la tendencia del peso). Opcional: reportes viejos no lo traen. */
  vitals?: VitalIn[];
  /** Límites de presión de la persona (Elder.bp*). */
  bpConfig?: BpConfig | null;
  /** Cuidados en cama y compañía del día. Opcional: reportes viejos no lo traen. */
  bedcare?: BedCareIn[];
  /** Fin del periodo que cuenta para los huecos de postura (por defecto, el final del día). */
  now?: Date;
  /** Idioma del reporte (por defecto español). Lo que escribió la familia no se traduce. */
  lang?: 'es' | 'en';
};

export type DoseLine = { time: string; med: string; by?: string; snoozes: number };
export type ReportAlert = { time: string; severity: 'URGENT' | 'DECISION' | 'INFO'; reason: string; resolved: boolean; resolvedBy?: string; earlier: boolean };
export type DayReport = {
  ymd: string;
  /** Idioma en que está escrito (los textos fijos); fallbackSummary y el correo lo respetan. */
  lang: 'es' | 'en';
  name: string;
  doses: { taken: DoseLine[]; refused: DoseLine[]; missed: DoseLine[]; pending: DoseLine[]; snoozed: DoseLine[]; total: number };
  meals: { time: string; moment: string; rating: string; text?: string; by?: string }[];
  liquids: { total: number; glucerna: number; other: number; lines: { time: string; label: string; by?: string }[] };
  moods: { time: string; label: string; text?: string; by?: string }[];
  pains: { time: string; where: string; intensity?: string; text?: string; by?: string }[];
  alerts: ReportAlert[];
  listening: { totalMin: number; familyVoiceMin: number; bookMin: number; otherMin: number; items: { title: string; min: number; kind: string }[] };
  calls: { total: number; answered: number; missed: number; declined: number; unknown: number; lines: { time: string; who: string; status: string; min: number }[] };
  tv: { time: string; description: string }[];
  vitals: { lines: { time: string; label: string; bp?: string; flag?: string; by?: string }[]; bpTaken: boolean; weight: WeightTrend };
  body: { lines: { time: string; label: string; flag: boolean; by?: string }[]; bowels: number };
  care: { postureChanges: number; longestGapMin: number; skin?: string; skinAlert: boolean; mobility: number; company: { time: string; label: string; by?: string }[]; lines: { time: string; label: string; by?: string }[] };
  /** Aseo del día (shared/hygiene.ts). `used`: hubo algún registro de aseo; si no, el reporte no dice que faltó. */
  hygiene?: { used: boolean; diaperChanges: number; protectorChanges: number; dentures: number; feetChecked: boolean; bathed: boolean; requests: number; findings: string[]; alertFindings: string[]; lines: { time: string; label: string; by?: string }[] };
};

const label = <T extends string>(table: [T, string][], key?: string | null): string | undefined => table.find(([k]) => k === key)?.[1];
/** "9:05" (24 h, sin cero inicial en la hora) en America/Mexico_City. */
export const clock = (iso: string): string => {
  const [h, m] = hhmmMx(new Date(iso)).split(':');
  return `${Number(h)}:${m}`;
};
const minutes = (sec: number): number => (sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0);

export function buildReport(input: ReportInput): DayReport {
  const lang = input.lang ?? 'es';
  const x = (es: string, en: string) => (lang === 'en' ? en : es);
  /** Etiqueta de una tabla de la lógica compartida, en el idioma del reporte. */
  const lab = <T extends string>(table: [T, string][], key?: string | null): string | undefined => {
    const v = label(table, key);
    return v === undefined ? undefined : labelIn(lang, v);
  };
  const tr = (es: string) => labelIn(lang, es);
  const name = elderDisplayName(input.elder);
  const { start, end } = mxDayBounds(input.ymd);
  const inDay = (iso: string) => new Date(iso) >= start && new Date(iso) < end;
  const who = (id?: string | null): string | undefined => (!id ? undefined : id === 'voz' ? `${name} (${x('por voz', 'by voice')})` : (input.members.get(id) ?? id));
  const medName = new Map(input.medications.map((m) => [m.id, m.name]));

  // --- Medicinas
  const doseLines = input.doses
    .filter((d) => inDay(d.scheduledAt))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .map((d) => ({ d, line: { time: clock(d.scheduledAt), med: medName.get(d.medicationId) ?? x('una medicina', 'a medication'), by: d.status === 'TAKEN' || d.status === 'REFUSED' ? who(d.recordedBy) : undefined, snoozes: d.snoozeCount ?? 0 } as DoseLine }));
  const pick = (s: string) => doseLines.filter(({ d }) => d.status === s).map((x) => x.line);
  const doses = {
    taken: pick('TAKEN'),
    refused: pick('REFUSED'),
    missed: pick('MISSED'),
    pending: doseLines.filter(({ d }) => !d.status || d.status === 'PENDING').map((x) => x.line),
    // "Todavía no": se cuenta aparte aunque después la haya tomado.
    snoozed: doseLines.filter(({ line }) => line.snoozes > 0).map((x) => x.line),
    total: doseLines.length,
  };

  // --- Registros del día (por la hora en que ocurrieron)
  const logs = input.logs
    .map((l) => ({ l, at: l.recordedAt ?? l.createdAt }))
    .filter(({ at }) => inDay(at))
    .sort((a, b) => a.at.localeCompare(b.at));

  const meals = logs
    .filter(({ l }) => l.type === 'MEAL')
    .map(({ l, at }) => ({
      time: clock(at),
      moment: lab(MEAL_MOMENTS, l.mealMoment) ?? x('Comida', 'Meal'),
      rating: lab(MEAL_RATINGS, l.rating) ?? (l.note ?? l.value ?? x('registrada', 'logged')),
      text: l.text || undefined,
      by: who(l.recordedBy),
    }));

  const liquidLogs = logs.filter(({ l }) => l.type === 'LIQUID' || l.type === 'WATER');
  const liquids = {
    total: liquidLogs.length,
    glucerna: liquidLogs.filter(({ l }) => l.liquidType === 'GLUCERNA').length,
    other: liquidLogs.filter(({ l }) => l.liquidType !== 'GLUCERNA').length,
    lines: liquidLogs.map(({ l, at }) => ({
      time: clock(at),
      label: l.type === 'WATER' && !l.liquidType ? tr('Agua') : (lab(LIQUID_TYPES, l.liquidType) ?? x('Líquido', 'Fluid')) + (lab(LIQUID_AMOUNTS, l.amount) ? `, ${lab(LIQUID_AMOUNTS, l.amount)}` : ''),
      by: who(l.recordedBy),
    })),
  };

  const isPain = (l: LogIn) => l.type === 'MOOD' && l.moodValue === 'DOLOR';
  const moods = logs
    .filter(({ l }) => l.type === 'MOOD' && !isPain(l))
    .map(({ l, at }) => ({ time: clock(at), label: (lab(MOODS, l.moodValue) ?? l.moodValue ?? l.value ?? x('registrado', 'logged')).replace(' (explica)', '').replace(' (explain)', ''), text: l.text || undefined, by: who(l.recordedBy) }));
  const pains = logs
    .filter(({ l }) => isPain(l) || l.type === 'SYMPTOM')
    .map(({ l, at }) => ({
      time: clock(at),
      where: isPain(l) ? (lab(PAIN_LOCATIONS, l.painLocation) ?? x('sin precisar', 'unspecified')).toLowerCase() : (l.text || l.note || l.value || x('síntoma', 'symptom')).toString(),
      intensity: lab(PAIN_INTENSITIES, l.painIntensity)?.toLowerCase(),
      text: isPain(l) ? l.text || undefined : undefined,
      by: who(l.recordedBy),
    }));

  // --- Sueño, baño y señales
  const BODY = new Set(['SLEEP', 'BOWEL', 'URINE', 'SIGN']);
  const body = {
    lines: logs
      .filter(({ l }) => BODY.has(l.type ?? ''))
      .map(({ l, at }) => ({
        time: clock(at),
        label: logLabel(l as QuickLogFields, lang, tr),
        flag: (l.type === 'BOWEL' && (l.blood === 'ROJA' || l.blood === 'NEGRA')) || (l.type === 'URINE' && l.urine === 'ARDOR') || l.type === 'SIGN',
        by: who(l.recordedBy),
      })),
    bowels: logs.filter(({ l }) => l.type === 'BOWEL').length,
  };

  // --- Alertas: las del día y las anteriores sin resolver
  const alerts: ReportAlert[] = input.alerts
    .filter((a) => inDay(a.createdAt) || (new Date(a.createdAt) < start && a.resolved !== true))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((a) => ({
      time: clock(a.createdAt),
      severity: a.severity === 'URGENT' || a.severity === 'DECISION' ? a.severity : 'INFO',
      reason: a.reason,
      resolved: a.resolved === true,
      resolvedBy: a.resolved ? who(a.resolvedBy) : undefined,
      earlier: !inDay(a.createdAt),
    }));

  // --- Escucha
  const sessions = input.listening.filter((s) => inDay(s.startedAt));
  const sumMin = (kind: string | null) => minutes(sessions.filter((s) => (kind === null ? s.sourceType !== 'FAMILY_VOICE' && s.sourceType !== 'BOOK' : s.sourceType === kind)).reduce((n, s) => n + s.durationSec, 0));
  const listening = {
    totalMin: minutes(sessions.reduce((n, s) => n + s.durationSec, 0)),
    familyVoiceMin: sumMin('FAMILY_VOICE'),
    bookMin: sumMin('BOOK'),
    otherMin: sumMin(null),
    items: sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map((s) => ({ title: s.title ?? x('sin título', 'untitled'), min: minutes(s.durationSec), kind: s.sourceType === 'FAMILY_VOICE' ? x('voz de la familia', 'family voice') : s.sourceType === 'BOOK' ? x('libro', 'book') : x('otro', 'other') })),
  };

  // --- Llamadas
  const contactName = new Map(input.contacts.map((c) => [c.id, c.name]));
  const dayCalls = input.calls.filter((c) => inDay(c.startedAt)).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const calls = {
    total: dayCalls.length,
    answered: dayCalls.filter((c) => c.status === 'ANSWERED').length,
    missed: dayCalls.filter((c) => c.status === 'MISSED').length,
    declined: dayCalls.filter((c) => c.status === 'DECLINED').length,
    unknown: dayCalls.filter((c) => !c.contactId).length,
    lines: dayCalls.map((c) => ({
      time: clock(c.startedAt),
      who: (c.contactId && contactName.get(c.contactId)) || (c.fromNumber ? x(`número desconocido (${c.fromNumber})`, `unknown number (${c.fromNumber})`) : x('número oculto', 'hidden number')),
      status: c.status === 'ANSWERED' ? x('contestada', 'answered') : c.status === 'DECLINED' ? x('rechazada', 'declined') : x('perdida', 'missed'),
      min: minutes(c.durationSec ?? 0),
    })),
  };

  // --- Tele: la app no sabe qué vio; se informan los programas que tenía programados hoy.
  const weekday = mxNow(start).weekday;
  const tv = input.tvRoutines
    .filter((r) => r.active !== false && !Number.isNaN(minutesOf(r.scheduledTime ?? '')) && appliesOn(r, weekday))
    .sort((a, b) => minutesOf(a.scheduledTime!) - minutesOf(b.scheduledTime!))
    .map((r) => ({ time: (r.scheduledTime ?? '').replace(/^0/, ''), description: r.description || r.phrase }));

  // --- Presión y peso: las mediciones del día, y la tendencia del peso hasta el final del día.
  const limits = bpLimits(input.bpConfig);
  const allVitals = (input.vitals ?? []).filter((v) => new Date(v.measuredAt) < end);
  const dayVitals = allVitals.filter((v) => inDay(v.measuredAt)).sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  const vitals = {
    lines: dayVitals.map((v) => {
      const flags = [
        v.systolic != null && v.diastolic != null && classifyBp(v.systolic, v.diastolic, limits).severity ? `${x('presión', 'blood pressure')} ${tr(classifyBp(v.systolic, v.diastolic, limits).label).toLowerCase()}` : '',
        v.pulse != null && classifyPulse(v.pulse).severity ? (lang === 'en' ? (classifyPulse(v.pulse).labelEn ?? classifyPulse(v.pulse).label) : classifyPulse(v.pulse).label).toLowerCase() : '',
      ].filter(Boolean);
      const bp = v.systolic != null && v.diastolic != null ? `${v.systolic}/${v.diastolic}${v.pulse != null ? `, ${x('pulso', 'pulse')} ${v.pulse}` : ''}` : undefined;
      return { time: clock(v.measuredAt), label: vitalsLabel(v, lang, tr), bp, flag: flags.length ? flags.join(', ') : undefined, by: who(v.recordedBy) };
    }),
    bpTaken: dayVitals.some((v) => v.systolic != null),
    weight: weightTrend(allVitals),
  };

  // --- Cuidados en cama y compañía
  const careEvents = (input.bedcare ?? []).filter((e) => inDay(e.doneAt)).sort((a, b) => a.doneAt.localeCompare(b.doneAt));
  const dc = dayCare(careEvents, input.ymd, input.now ?? end);
  const care = {
    postureChanges: dc.postureChanges,
    longestGapMin: dc.longestGapMin,
    skin: dc.skin ? bedCareLabel(dc.skin, lang).replace(lang === 'en' ? /^Skin: / : /^Piel: /, '') : undefined,
    skinAlert: !!dc.skin && dc.skin.skinFinding !== 'BIEN',
    mobility: dc.mobility,
    company: careEvents.filter((e) => e.kind === 'COMPANIA').map((e) => ({ time: clock(e.doneAt), label: bedCareLabel(e, lang).replace(lang === 'en' ? /^Company: / : /^Compañía: /, '') + (e.note ? `: ${e.note}` : ''), by: who(e.recordedBy) })),
    lines: careEvents.filter((e) => e.kind !== 'COMPANIA' && e.kind !== 'ASEO').map((e) => ({ time: clock(e.doneAt), label: bedCareLabel(e, lang) + (e.note ? ` — ${e.note}` : ''), by: who(e.recordedBy) })),
  };
  const dh = dayHygiene(careEvents, input.ymd, input.now ?? end);
  const hygiene = {
    ...dh,
    alertFindings: dh.findings.filter((f) => f !== 'PIEL_IRRITADA'),
    lines: careEvents.filter((e) => e.kind === 'ASEO').map((e) => ({ time: clock(e.doneAt), label: bedCareLabel(e, lang) + (e.note ? ` — ${e.note}` : ''), by: who(e.recordedBy) })),
  };

  return { ymd: input.ymd, lang, name, doses, meals, liquids, moods, pains, alerts, listening, calls, tv, vitals, body, care, hygiene };
}

// ---- Texto -------------------------------------------------------------------------------------------

const uniq = (xs: string[]) => [...new Set(xs)];

/** Resumen determinista y cálido, sin IA. Siempre menciona a la persona por su displayName. Sale en el idioma del reporte. */
export function fallbackSummary(r: DayReport): string {
  const en = r.lang === 'en';
  const x = (es: string, enText: string) => (en ? enText : es);
  const list = (items: string[]): string => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${x('y', 'and')} ${items[items.length - 1]}`);
  const plural = (n: number, one: string, many: string, oneEn: string, manyEn: string) => `${n} ${n === 1 ? x(one, oneEn) : x(many, manyEn)}`;
  const parts: string[] = [];
  const open = r.alerts.filter((a) => !a.resolved && a.severity !== 'INFO');
  if (open.length > 0) {
    parts.push(x(
      `Lo primero: ${open.length === 1 ? 'hay una alerta' : `hay ${open.length} alertas`} de ${r.name} que ${open.length === 1 ? 'sigue' : 'siguen'} sin resolver y ${open.length === 1 ? 'necesita' : 'necesitan'} la atención de la familia.`,
      `First: there ${open.length === 1 ? 'is one alert' : `are ${open.length} alerts`} for ${r.name} still unresolved and in need of the family's attention.`,
    ));
  } else if (r.alerts.some((a) => a.severity !== 'INFO')) {
    parts.push(x('Hubo alertas hoy, y todas quedaron resueltas.', 'There were alerts today, and all of them were resolved.'));
  }

  const d = r.doses;
  if (d.total === 0) parts.push(x(`Hoy no había medicinas programadas para ${r.name}.`, `There were no medications scheduled for ${r.name} today.`));
  else {
    const s = x(`${r.name} tomó ${d.taken.length} de ${plural(d.total, 'medicina programada', 'medicinas programadas', '', '')}`, `${r.name} took ${d.taken.length} of ${d.total} scheduled ${d.total === 1 ? 'medication' : 'medications'}`);
    const issues: string[] = [];
    if (d.refused.length) issues.push(x(`no quiso tomar ${list(uniq(d.refused.map((v) => v.med)))}`, `refused ${list(uniq(d.refused.map((v) => v.med)))}`));
    if (d.missed.length) issues.push(x(`no se registró la toma de ${list(uniq(d.missed.map((v) => v.med)))}`, `the dose of ${list(uniq(d.missed.map((v) => v.med)))} was not logged`));
    if (d.pending.length) issues.push(x(`quedan pendientes ${list(uniq(d.pending.map((v) => v.med)))}`, `still pending: ${list(uniq(d.pending.map((v) => v.med)))}`));
    parts.push(`${s}${issues.length ? `; ${issues.join('; ')}` : ''}.`);
  }

  if (r.vitals) {
    const bps = r.vitals.lines.filter((l) => l.bp);
    if (!r.vitals.bpTaken) parts.push(x('No se registró la presión arterial hoy.', 'Blood pressure was not logged today.'));
    else parts.push(`${x('Presión', 'Blood pressure')}: ${list(bps.map((l) => `${l.bp}${l.flag ? ` (${l.flag})` : ''}`))}.`);
    if (r.vitals.weight.finding) {
      const f = r.vitals.weight.finding;
      parts.push(x(`Peso: ${f.label.toLowerCase()}; conviene comentarlo con su médico.`, `Weight: ${(f.labelEn ?? f.label).toLowerCase()}; worth discussing with her doctor.`));
    }
  }

  if (r.care && (r.care.postureChanges || r.care.lines.length || r.care.company.length)) {
    const c = r.care;
    const care: string[] = [x(
      `${plural(c.postureChanges, 'cambio de postura', 'cambios de postura', '', '')}${c.longestGapMin >= 180 ? ` (el mayor tiempo sin cambio fue de ${duration(c.longestGapMin)})` : ''}`,
      `${c.postureChanges} position ${c.postureChanges === 1 ? 'change' : 'changes'}${c.longestGapMin >= 180 ? ` (the longest time without a change was ${duration(c.longestGapMin)})` : ''}`,
    )];
    care.push(c.skin ? x(`piel: ${c.skin.toLowerCase()}`, `skin: ${c.skin.toLowerCase()}`) : x('no se registró la revisión de piel', 'the skin check was not logged'));
    care.push(c.mobility ? x('movilización hecha', 'mobilization done') : x('no se registró la movilización', 'mobilization was not logged'));
    parts.push(`${x('Cuidados en cama', 'Bed care')}: ${list(care)}.`);
    if (c.company.length) parts.push(`${x('Compañía', 'Company')}: ${list(uniq(c.company.map((v) => v.label.replace(/ \(.*$/, '').replace(/:.*$/, '').toLowerCase())))}.`);
  }

  if (r.hygiene?.used) {
    const h = r.hygiene;
    const aseo: string[] = [x(
      `${plural(h.diaperChanges, 'cambio de pañal', 'cambios de pañal', '', '')}${h.protectorChanges ? ` (${h.protectorChanges} del protector de cama)` : ''}`,
      `${h.diaperChanges} diaper ${h.diaperChanges === 1 ? 'change' : 'changes'}${h.protectorChanges ? ` (${h.protectorChanges} of the bed protector)` : ''}`,
    )];
    aseo.push(h.dentures ? x(`dentadura ${h.dentures === 1 ? 'una vez' : `${h.dentures} veces`}`, `dentures ${h.dentures === 1 ? 'once' : `${h.dentures} times`}`) : x('no se registró la dentadura', 'the dentures were not logged'));
    aseo.push(h.feetChecked ? x('pies revisados', 'feet checked') : x('no se registró la revisión de pies', 'the feet check was not logged'));
    if (h.bathed) aseo.push(x('baño completo', 'full bath'));
    if (h.requests) aseo.push(x(`pidió que la cambien ${h.requests === 1 ? 'una vez' : `${h.requests} veces`}`, `asked to be changed ${h.requests === 1 ? 'once' : `${h.requests} times`}`));
    parts.push(`${x('Aseo', 'Hygiene')}: ${list(aseo)}.`);
    if (h.findings.length) parts.push(x(`Al asearla se notó: ${findingsText(h.findings)}${h.alertFindings.length ? '; conviene comentarlo con su médico' : ''}.`, `While cleaning her, we noticed: ${findingsText(h.findings, 'en')}${h.alertFindings.length ? '; worth discussing with her doctor' : ''}.`));
  }

  if (r.meals.length === 0) parts.push(x('No se registró ninguna comida.', 'No meals were logged.'));
  else parts.push(`${x('Comidas registradas', 'Meals logged')}: ${list(r.meals.map((m) => `${m.moment.toLowerCase()} (${m.rating.toLowerCase()})`))}.`);

  if (r.liquids.total === 0) parts.push(x('No se registraron líquidos.', 'No fluids were logged.'));
  else parts.push(x(`Líquidos registrados: ${r.liquids.total}${r.liquids.glucerna ? `, ${r.liquids.glucerna === 1 ? 'una' : r.liquids.glucerna} de ellas Glucerna` : ''}.`, `Fluids logged: ${r.liquids.total}${r.liquids.glucerna ? `, ${r.liquids.glucerna} of them Glucerna` : ''}.`));

  if (r.body?.lines.length) {
    const flagged = r.body.lines.filter((l) => l.flag).map((l) => l.label.toLowerCase());
    if (flagged.length) parts.push(`${x('Para comentar con su médico', 'To discuss with her doctor')}: ${list(uniq(flagged))}.`);
  }
  if (r.body && r.body.lines.length && !r.body.bowels) parts.push(x('Hoy no se registró evacuación.', 'No bowel movement was logged today.'));
  if (r.pains.length) parts.push(`${x('Se registró dolor', 'Pain was logged')}: ${list(uniq(r.pains.map((p) => `${p.where}${p.intensity ? ` (${p.intensity})` : ''}`)))}.`);
  if (r.moods.length) parts.push(`${x('Ánimo registrado', 'Mood logged')}: ${list(uniq(r.moods.map((m) => m.label.toLowerCase())))}.`);

  if (r.listening.totalMin > 0) {
    const bits = [r.listening.familyVoiceMin && x(`${r.listening.familyVoiceMin} de voces de la familia`, `${r.listening.familyVoiceMin} of family voices`), r.listening.bookMin && x(`${r.listening.bookMin} de libros`, `${r.listening.bookMin} of books`), r.listening.otherMin && x(`${r.listening.otherMin} de otros`, `${r.listening.otherMin} of other things`)].filter(Boolean).join(', ');
    parts.push(x(`Escuchó ${r.listening.totalMin} min (${bits}).`, `She listened for ${r.listening.totalMin} min (${bits}).`));
  }
  if (r.calls.total > 0) {
    parts.push(x(
      `Tuvo ${plural(r.calls.total, 'llamada', 'llamadas', '', '')}${r.calls.missed ? `, ${r.calls.missed} perdida${r.calls.missed === 1 ? '' : 's'}` : ''}.`,
      `She had ${r.calls.total} ${r.calls.total === 1 ? 'call' : 'calls'}${r.calls.missed ? `, ${r.calls.missed} missed` : ''}.`,
    ));
  }
  parts.push(x(`Gracias por cuidar de ${r.name}. Si algo no cuadra, abra la app para ver el detalle.`, `Thank you for caring for ${r.name}. If something does not add up, open the app to see the details.`));
  return parts.join(' ');
}

/** JSON compacto para la generación dailySummary (Bedrock). Solo datos del día, nada inventado. */
export function aiEvents(r: DayReport): string {
  const t = <T extends { time: string }>(xs: T[]) => xs.slice(0, 30);
  return JSON.stringify({
    medicinas: { tomadas: r.doses.taken.map((x) => `${x.time} ${x.med}${x.by ? ` (${x.by})` : ''}`), rechazadas: r.doses.refused.map((x) => `${x.time} ${x.med}`), sin_registro: r.doses.missed.map((x) => `${x.time} ${x.med}`), pendientes: r.doses.pending.map((x) => `${x.time} ${x.med}`), pospuestas: r.doses.snoozed.length },
    comidas: t(r.meals).map((m) => ({ momento: m.moment, como: m.rating, detalle: m.text })),
    liquidos: { total: r.liquids.total, glucerna: r.liquids.glucerna },
    animo: r.moods.map((m) => m.label),
    dolor: r.pains.map((p) => `${p.where}${p.intensity ? ` ${p.intensity}` : ''}`),
    alertas: r.alerts.map((a) => ({ gravedad: a.severity, texto: a.reason, resuelta: a.resolved })),
    escucha_min: { total: r.listening.totalMin, voces: r.listening.familyVoiceMin, libros: r.listening.bookMin },
    llamadas: { total: r.calls.total, perdidas: r.calls.missed, desconocidas: r.calls.unknown },
    tele_programada: r.tv.map((x) => `${x.time} ${x.description}`),
    cuidados_cama: r.care ? { cambios_postura: r.care.postureChanges, mayor_hueco_min: r.care.longestGapMin, piel: r.care.skin ?? null, movilizacion: r.care.mobility, compania: r.care.company.map((x) => x.label) } : undefined,
    aseo: r.hygiene?.used ? { cambios_panal: r.hygiene.diaperChanges, cambios_protector: r.hygiene.protectorChanges, dentadura: r.hygiene.dentures, pies_revisados: r.hygiene.feetChecked, bano: r.hygiene.bathed, pidio_cambio: r.hygiene.requests, se_noto: findingsText(r.hygiene.findings, r.lang) || null } : undefined,
    sueno_bano_senales: r.body ? r.body.lines.map((l) => `${l.time} ${l.label}`) : undefined,
    signos_vitales: r.vitals ? { mediciones: r.vitals.lines.map((l) => `${l.time} ${l.label}${l.flag ? ` [${l.flag}]` : ''}`), presion_tomada: r.vitals.bpTaken, peso: r.vitals.weight.finding?.label ?? null } : undefined,
  });
}
