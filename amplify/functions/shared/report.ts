/**
 * Reporte del día de una persona mayor. TypeScript puro y determinista: lo usan la Lambda daily-report y la
 * vista previa de /familia (modo demo). Todas las horas se muestran en America/Mexico_City.
 *
 * buildReport arma los datos del día; fallbackSummary escribe un resumen cálido SIN IA (se usa cuando la
 * generación con Bedrock falla, así el reporte siempre llega); aiEvents arma el JSON que recibe dailySummary.
 */
import { elderDisplayName, type ElderNameLike } from './elder';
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
};

export type DoseLine = { time: string; med: string; by?: string; snoozes: number };
export type ReportAlert = { time: string; severity: 'URGENT' | 'DECISION' | 'INFO'; reason: string; resolved: boolean; resolvedBy?: string; earlier: boolean };
export type DayReport = {
  ymd: string;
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
  const name = elderDisplayName(input.elder);
  const { start, end } = mxDayBounds(input.ymd);
  const inDay = (iso: string) => new Date(iso) >= start && new Date(iso) < end;
  const who = (id?: string | null): string | undefined => (!id ? undefined : id === 'voz' ? `${name} (por voz)` : (input.members.get(id) ?? id));
  const medName = new Map(input.medications.map((m) => [m.id, m.name]));

  // --- Medicinas
  const doseLines = input.doses
    .filter((d) => inDay(d.scheduledAt))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .map((d) => ({ d, line: { time: clock(d.scheduledAt), med: medName.get(d.medicationId) ?? 'una medicina', by: d.status === 'TAKEN' || d.status === 'REFUSED' ? who(d.recordedBy) : undefined, snoozes: d.snoozeCount ?? 0 } as DoseLine }));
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
      moment: label(MEAL_MOMENTS, l.mealMoment) ?? 'Comida',
      rating: label(MEAL_RATINGS, l.rating) ?? (l.note ?? l.value ?? 'registrada'),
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
      label: l.type === 'WATER' && !l.liquidType ? 'Agua' : (label(LIQUID_TYPES, l.liquidType) ?? 'Líquido') + (label(LIQUID_AMOUNTS, l.amount) ? `, ${label(LIQUID_AMOUNTS, l.amount)}` : ''),
      by: who(l.recordedBy),
    })),
  };

  const isPain = (l: LogIn) => l.type === 'MOOD' && l.moodValue === 'DOLOR';
  const moods = logs
    .filter(({ l }) => l.type === 'MOOD' && !isPain(l))
    .map(({ l, at }) => ({ time: clock(at), label: (label(MOODS, l.moodValue) ?? l.moodValue ?? l.value ?? 'registrado').replace(' (explica)', ''), text: l.text || undefined, by: who(l.recordedBy) }));
  const pains = logs
    .filter(({ l }) => isPain(l) || l.type === 'SYMPTOM')
    .map(({ l, at }) => ({
      time: clock(at),
      where: isPain(l) ? (label(PAIN_LOCATIONS, l.painLocation) ?? 'sin precisar').toLowerCase() : (l.text || l.note || l.value || 'síntoma').toString(),
      intensity: label(PAIN_INTENSITIES, l.painIntensity)?.toLowerCase(),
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
        label: logLabel(l as QuickLogFields),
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
    items: sessions.sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map((s) => ({ title: s.title ?? 'sin título', min: minutes(s.durationSec), kind: s.sourceType === 'FAMILY_VOICE' ? 'voz de la familia' : s.sourceType === 'BOOK' ? 'libro' : 'otro' })),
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
      who: (c.contactId && contactName.get(c.contactId)) || (c.fromNumber ? `número desconocido (${c.fromNumber})` : 'número oculto'),
      status: c.status === 'ANSWERED' ? 'contestada' : c.status === 'DECLINED' ? 'rechazada' : 'perdida',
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
        v.systolic != null && v.diastolic != null && classifyBp(v.systolic, v.diastolic, limits).severity ? `presión ${classifyBp(v.systolic, v.diastolic, limits).label.toLowerCase()}` : '',
        v.pulse != null && classifyPulse(v.pulse).severity ? classifyPulse(v.pulse).label.toLowerCase() : '',
      ].filter(Boolean);
      const bp = v.systolic != null && v.diastolic != null ? `${v.systolic}/${v.diastolic}${v.pulse != null ? `, pulso ${v.pulse}` : ''}` : undefined;
      return { time: clock(v.measuredAt), label: vitalsLabel(v), bp, flag: flags.length ? flags.join(', ') : undefined, by: who(v.recordedBy) };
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
    skin: dc.skin ? bedCareLabel(dc.skin).replace(/^Piel: /, '') : undefined,
    skinAlert: !!dc.skin && dc.skin.skinFinding !== 'BIEN',
    mobility: dc.mobility,
    company: careEvents.filter((e) => e.kind === 'COMPANIA').map((e) => ({ time: clock(e.doneAt), label: bedCareLabel(e).replace(/^Compañía: /, '') + (e.note ? `: ${e.note}` : ''), by: who(e.recordedBy) })),
    lines: careEvents.filter((e) => e.kind !== 'COMPANIA' && e.kind !== 'ASEO').map((e) => ({ time: clock(e.doneAt), label: bedCareLabel(e) + (e.note ? ` — ${e.note}` : ''), by: who(e.recordedBy) })),
  };
  const dh = dayHygiene(careEvents, input.ymd, input.now ?? end);
  const hygiene = {
    ...dh,
    alertFindings: dh.findings.filter((f) => f !== 'PIEL_IRRITADA'),
    lines: careEvents.filter((e) => e.kind === 'ASEO').map((e) => ({ time: clock(e.doneAt), label: bedCareLabel(e) + (e.note ? ` — ${e.note}` : ''), by: who(e.recordedBy) })),
  };

  return { ymd: input.ymd, name, doses, meals, liquids, moods, pains, alerts, listening, calls, tv, vitals, body, care, hygiene };
}

// ---- Texto -------------------------------------------------------------------------------------------

const list = (items: string[]): string => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const uniq = (xs: string[]) => [...new Set(xs)];

/** Resumen determinista y cálido, sin IA. Siempre menciona a la persona por su displayName. */
export function fallbackSummary(r: DayReport): string {
  const parts: string[] = [];
  const open = r.alerts.filter((a) => !a.resolved && a.severity !== 'INFO');
  if (open.length > 0) {
    parts.push(`Lo primero: ${open.length === 1 ? 'hay una alerta' : `hay ${open.length} alertas`} de ${r.name} que ${open.length === 1 ? 'sigue' : 'siguen'} sin resolver y ${open.length === 1 ? 'necesita' : 'necesitan'} la atención de la familia.`);
  } else if (r.alerts.some((a) => a.severity !== 'INFO')) {
    parts.push(`Hubo alertas hoy, y todas quedaron resueltas.`);
  }

  const d = r.doses;
  if (d.total === 0) parts.push(`Hoy no había medicinas programadas para ${r.name}.`);
  else {
    const s = `${r.name} tomó ${d.taken.length} de ${plural(d.total, 'medicina programada', 'medicinas programadas')}`;
    const issues: string[] = [];
    if (d.refused.length) issues.push(`no quiso tomar ${list(uniq(d.refused.map((x) => x.med)))}`);
    if (d.missed.length) issues.push(`no se registró la toma de ${list(uniq(d.missed.map((x) => x.med)))}`);
    if (d.pending.length) issues.push(`quedan pendientes ${list(uniq(d.pending.map((x) => x.med)))}`);
    parts.push(`${s}${issues.length ? `; ${issues.join('; ')}` : ''}.`);
  }

  if (r.vitals) {
    const bps = r.vitals.lines.filter((l) => l.bp);
    if (!r.vitals.bpTaken) parts.push('No se registró la presión arterial hoy.');
    else parts.push(`Presión: ${list(bps.map((l) => `${l.bp}${l.flag ? ` (${l.flag})` : ''}`))}.`);
    if (r.vitals.weight.finding) parts.push(`Peso: ${r.vitals.weight.finding.label.toLowerCase()}; conviene comentarlo con su médico.`);
  }

  if (r.care && (r.care.postureChanges || r.care.lines.length || r.care.company.length)) {
    const c = r.care;
    const care: string[] = [`${plural(c.postureChanges, 'cambio de postura', 'cambios de postura')}${c.longestGapMin >= 180 ? ` (el mayor tiempo sin cambio fue de ${duration(c.longestGapMin)})` : ''}`];
    care.push(c.skin ? `piel: ${c.skin.toLowerCase()}` : 'no se registró la revisión de piel');
    care.push(c.mobility ? 'movilización hecha' : 'no se registró la movilización');
    parts.push(`Cuidados en cama: ${list(care)}.`);
    if (c.company.length) parts.push(`Compañía: ${list(uniq(c.company.map((x) => x.label.replace(/ \(.*$/, '').replace(/:.*$/, '').toLowerCase())))}.`);
  }

  if (r.hygiene?.used) {
    const h = r.hygiene;
    const aseo: string[] = [`${plural(h.diaperChanges, 'cambio de pañal', 'cambios de pañal')}${h.protectorChanges ? ` (${plural(h.protectorChanges, 'del protector de cama', 'del protector de cama')})` : ''}`];
    aseo.push(h.dentures ? `dentadura ${h.dentures === 1 ? 'una vez' : `${h.dentures} veces`}` : 'no se registró la dentadura');
    aseo.push(h.feetChecked ? 'pies revisados' : 'no se registró la revisión de pies');
    if (h.bathed) aseo.push('baño completo');
    if (h.requests) aseo.push(`pidió que la cambien ${h.requests === 1 ? 'una vez' : `${h.requests} veces`}`);
    parts.push(`Aseo: ${list(aseo)}.`);
    if (h.findings.length) parts.push(`Al asearla se notó: ${findingsText(h.findings)}${h.alertFindings.length ? '; conviene comentarlo con su médico' : ''}.`);
  }

  if (r.meals.length === 0) parts.push('No se registró ninguna comida.');
  else parts.push(`Comidas registradas: ${list(r.meals.map((m) => `${m.moment.toLowerCase()} (${m.rating.toLowerCase()})`))}.`);

  if (r.liquids.total === 0) parts.push('No se registraron líquidos.');
  else parts.push(`Líquidos registrados: ${r.liquids.total}${r.liquids.glucerna ? `, ${r.liquids.glucerna === 1 ? 'una' : r.liquids.glucerna} de ellas Glucerna` : ''}.`);

  if (r.body?.lines.length) {
    const flagged = r.body.lines.filter((l) => l.flag).map((l) => l.label.toLowerCase());
    if (flagged.length) parts.push(`Para comentar con su médico: ${list(uniq(flagged))}.`);
  }
  if (r.body && r.body.lines.length && !r.body.bowels) parts.push('Hoy no se registró evacuación.');
  if (r.pains.length) parts.push(`Se registró dolor: ${list(uniq(r.pains.map((p) => `${p.where}${p.intensity ? ` (${p.intensity})` : ''}`)))}.`);
  if (r.moods.length) parts.push(`Ánimo registrado: ${list(uniq(r.moods.map((m) => m.label.toLowerCase())))}.`);

  if (r.listening.totalMin > 0) parts.push(`Escuchó ${r.listening.totalMin} min (${[r.listening.familyVoiceMin && `${r.listening.familyVoiceMin} de voces de la familia`, r.listening.bookMin && `${r.listening.bookMin} de libros`, r.listening.otherMin && `${r.listening.otherMin} de otros`].filter(Boolean).join(', ')}).`);
  if (r.calls.total > 0) parts.push(`Tuvo ${plural(r.calls.total, 'llamada', 'llamadas')}${r.calls.missed ? `, ${r.calls.missed} perdida${r.calls.missed === 1 ? '' : 's'}` : ''}.`);
  parts.push(`Gracias por cuidar de ${r.name}. Si algo no cuadra, abra la app para ver el detalle.`);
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
    aseo: r.hygiene?.used ? { cambios_panal: r.hygiene.diaperChanges, cambios_protector: r.hygiene.protectorChanges, dentadura: r.hygiene.dentures, pies_revisados: r.hygiene.feetChecked, bano: r.hygiene.bathed, pidio_cambio: r.hygiene.requests, se_noto: findingsText(r.hygiene.findings) || null } : undefined,
    sueno_bano_senales: r.body ? r.body.lines.map((l) => `${l.time} ${l.label}`) : undefined,
    signos_vitales: r.vitals ? { mediciones: r.vitals.lines.map((l) => `${l.time} ${l.label}${l.flag ? ` [${l.flag}]` : ''}`), presion_tomada: r.vitals.bpTaken, peso: r.vitals.weight.finding?.label ?? null } : undefined,
  });
}
