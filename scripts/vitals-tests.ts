/**
 * Pruebas de signos vitales (shared/vitals.ts): límites, clasificación de presión y pulso, validación de captura,
 * tendencia del peso, texto de la alerta, SMS y reporte diario. Se llama desde logic-test.ts.
 */
import {
  bpLevel, bpLimits, vitalsFieldErrors, VITAL_NOTE_MAX, bpToday, classifyPulse, DEFAULT_BP, validateLimits, validateVitals, vitalsAdvice, vitalsAlert, vitalsLabel, weightTrend, type VitalIn,
} from '../amplify/functions/shared/vitals';
import { alertKind, smsText } from '../amplify/functions/shared/sms-alert';
import { buildReport, fallbackSummary, type ReportInput } from '../amplify/functions/shared/report';
import { renderEmail } from '../amplify/functions/shared/report-email';
import { mxLocalToUtc } from '../amplify/functions/shared/time';

type Check = (name: string, ok: boolean, detail?: string) => void;
const at = (ymd: string, hhmm = '09:00') => mxLocalToUtc(ymd, hhmm).toISOString();

export function vitalsTests(check: Check) {
  const L = bpLimits(null);
  // --- Límites
  check('vitals: sin configurar se usan 140/90 y 90/60', L.highSys === 140 && L.highDia === 90 && L.lowSys === 90 && L.lowDia === 60);
  const custom = bpLimits({ bpHighSystolic: 150, bpHighDiastolic: null, bpLowSystolic: 100 });
  check('vitals: los límites del médico reemplazan solo los campos configurados', custom.highSys === 150 && custom.highDia === DEFAULT_BP.highDia && custom.lowSys === 100, JSON.stringify(custom));
  check('vitals: límites incoherentes se rechazan', !!validateLimits({ ...L, highSys: 190 }) && !!validateLimits({ ...L, lowSys: 145 }) && !!validateLimits({ ...L, lowDia: 95 }) && validateLimits(L) === null);

  // --- Presión
  check('vitals: 128/78 en rango', bpLevel(128, 78, L) === 'NORMAL');
  check('vitals: 140/85 y 130/90 son altas (aviso de decisión)', bpLevel(140, 85, L) === 'ALTA' && bpLevel(130, 90, L) === 'ALTA');
  check('vitals: 180/100 y 150/120 son muy altas (urgente), aunque el médico suba el límite', bpLevel(180, 100, L) === 'MUY_ALTA' && bpLevel(150, 120, L) === 'MUY_ALTA' && bpLevel(181, 95, bpLimits({ bpHighSystolic: 170 })) === 'MUY_ALTA');
  check('vitals: 88/58 es baja y 78/50 muy baja', bpLevel(88, 58, L) === 'BAJA' && bpLevel(78, 50, L) === 'MUY_BAJA');
  check('vitals: con límite del médico 150, 145/85 queda en rango', bpLevel(145, 85, custom) === 'NORMAL');
  check('vitals: pulso 72 en rango, 115 alto (decisión), 35 muy bajo (urgente)', !classifyPulse(72).severity && classifyPulse(115).severity === 'DECISION' && classifyPulse(35).severity === 'URGENT');

  // --- Validación de captura
  check('vitals: falta uno de los dos números de la presión', /dos números/.test(validateVitals({ systolic: 120 }) ?? ''));
  check('vitals: números al revés', /al revés/.test(validateVitals({ systolic: 80, diastolic: 120 }) ?? ''));
  check('vitals: valores imposibles se rechazan', !!validateVitals({ systolic: 300, diastolic: 80 }) && !!validateVitals({ weightKg: 5 }) && !!validateVitals({ pulse: 300 }));
  check('vitals: se puede anotar solo el peso, o solo la presión', validateVitals({ weightKg: 58.4 }) === null && validateVitals({ systolic: 120, diastolic: 80 }) === null);
  check('vitals: vacío pide algún dato', !!validateVitals({}));

  // --- Peso
  const w = (ymd: string, kg: number): VitalIn => ({ measuredAt: at(ymd), weightKg: kg });
  const loss = weightTrend([w('2026-11-08', 60), w('2026-12-01', 57.5), w('2026-12-08', 56.8)]);
  check('vitals: bajar 3.2 kg en un mes (5.3 %) se marca', loss.deltaMonthKg === -3.2 && loss.deltaMonthPct === -5.3 && loss.finding?.severity === 'DECISION' && /Bajó 3.2 kg/.test(loss.finding.label), JSON.stringify(loss));
  const gain = weightTrend([w('2026-12-01', 58), w('2026-12-08', 60.5)]);
  check('vitals: subir 2.5 kg en una semana se marca', gain.deltaWeekKg === 2.5 && /Subió 2.5 kg/.test(gain.finding?.label ?? ''), JSON.stringify(gain));
  const stable = weightTrend([w('2026-11-10', 59), w('2026-12-08', 58.6)]);
  check('vitals: cambios pequeños no se marcan; sin peso no hay tendencia', !stable.finding && stable.deltaMonthKg === -0.4 && weightTrend([{ measuredAt: at('2026-12-08'), systolic: 120, diastolic: 80 }]).latest === undefined);

  // --- Alerta y SMS
  const hi = vitalsAlert('Zulemom', { measuredAt: at('2026-12-08'), systolic: 186, diastolic: 96, pulse: 88 }, L);
  check('vitals: 186/96 crea una alerta URGENT con el valor', hi?.severity === 'URGENT' && hi.reason === 'Zulemom: presión arterial muy alta (186/96).', JSON.stringify(hi));
  const mixed = vitalsAlert('Zulemom', { measuredAt: at('2026-12-08'), systolic: 145, diastolic: 85, pulse: 35 }, L);
  check('vitals: presión alta + pulso muy bajo = URGENT con los dos hallazgos', mixed?.severity === 'URGENT' && /presión arterial alta \(145\/85\); pulso muy bajo \(35 por minuto\)/.test(mixed.reason), mixed?.reason);
  check('vitals: una lectura en rango no crea alerta', vitalsAlert('Zulemom', { measuredAt: at('2026-12-08'), systolic: 125, diastolic: 78, pulse: 70 }, L) === null);
  const wAlert = vitalsAlert('Zulemom', w('2026-12-08', 56.8), L, [w('2026-11-08', 60)]);
  check('vitals: la pérdida de peso crea una alerta de decisión', wAlert?.severity === 'DECISION' && /bajó de peso: 3.2 kg en un mes/.test(wAlert.reason), wAlert?.reason);
  check('sms: las alertas de presión y peso tienen su tipo (y "opresión en el pecho" sigue siendo DOLOR)', alertKind(hi!.reason) === 'PRESION' && alertKind(wAlert!.reason) === 'PESO' && alertKind('Zulemom dijo: siento opresión en el pecho') === 'DOLOR' && alertKind('Zulemom: pulso alto (120 por minuto).') === 'PRESION');
  const sms = smsText({ elder: { name: 'Zulemom' }, reason: hi!.reason, createdAt: '2026-12-08T15:05:00Z', appUrl: 'https://app.example' });
  check('sms: "Zulemom: presion arterial muy alta 186/96 9:05. Abra la app..." (GSM-7, 1 segmento)', sms === 'Zulemom: presion arterial muy alta 186/96 9:05. Abra la app: https://app.example' && sms.length <= 160, sms);
  check('vitals: consejo a la cuidadora solo fuera de rango, con 911 en lo urgente', /911/.test(vitalsAdvice({ measuredAt: '', systolic: 190, diastolic: 100 }, L) ?? '') && vitalsAdvice({ measuredAt: '', systolic: 120, diastolic: 80 }, L) === null && /vuelva a medir/.test(vitalsAdvice({ measuredAt: '', systolic: 145, diastolic: 80 }, L) ?? ''));

  // --- Presión del día
  const r = { measuredAt: at('2026-12-08', '09:10'), systolic: 130, diastolic: 80 };
  check('vitals: presión del día anotada, pendiente antes de las 12:00 y olvidada después (CDMX)',
    bpToday([r], mxLocalToUtc('2026-12-08', '15:00')).state === 'DONE' &&
    bpToday([], mxLocalToUtc('2026-12-08', '11:59')).state === 'PENDING' &&
    bpToday([], mxLocalToUtc('2026-12-08', '12:00')).state === 'MISSED' &&
    bpToday([r], mxLocalToUtc('2026-12-09', '13:00')).state === 'MISSED');
  check('vitals: etiqueta legible', vitalsLabel({ ...r, pulse: 72, weightKg: 58.4, position: 'ACOSTADA', arm: 'IZQUIERDO' }) === 'Presión 130/80, pulso 72, peso 58.4 kg (acostada, brazo izquierdo)', vitalsLabel({ ...r, pulse: 72, weightKg: 58.4, position: 'ACOSTADA', arm: 'IZQUIERDO' }));

  // --- Reporte diario
  const input: ReportInput = {
    elder: { name: 'Zulemom' }, ymd: '2026-12-08', members: new Map([['m-rosa', 'Rosa']]), medications: [], contacts: [], doses: [], logs: [], alerts: [], listening: [], calls: [], tvRoutines: [],
    vitals: [
      { measuredAt: at('2026-11-08'), weightKg: 60 },
      { measuredAt: at('2026-12-08', '09:10'), systolic: 152, diastolic: 84, pulse: 76, weightKg: 56.8, recordedBy: 'm-rosa' },
      { measuredAt: at('2026-12-09', '09:10'), systolic: 120, diastolic: 80 }, // del día siguiente: no cuenta
    ],
  };
  const rep = buildReport(input);
  check('reporte: mediciones del día con quién las tomó, la presión fuera de rango y la tendencia del peso', rep.vitals.bpTaken && rep.vitals.lines.length === 1 && rep.vitals.lines[0].flag === 'presión alta' && rep.vitals.lines[0].by === 'Rosa' && rep.vitals.weight.finding?.severity === 'DECISION', JSON.stringify(rep.vitals));
  const summary = fallbackSummary(rep);
  check('reporte: el resumen menciona la presión y el peso', /Presión: 152\/84, pulso 76 \(presión alta\)\./.test(summary) && /Peso: bajó 3.2 kg/.test(summary), summary);
  const mail = renderEmail(rep, { summary, recipientName: 'Gaby' });
  check('reporte: el correo trae la sección "Presión y peso"', /PRESIÓN Y PESO\n- 9:10: Presión 152\/84, pulso 76, peso 56.8 kg — FUERA DE RANGO: presión alta, registró Rosa/.test(mail.text), mail.text.slice(mail.text.indexOf('PRESIÓN'), mail.text.indexOf('PRESIÓN') + 200));
  const none = fallbackSummary(buildReport({ ...input, vitals: [] }));
  check('reporte: avisa si no se tomó la presión', /No se registró la presión arterial hoy\./.test(none));
  const old = buildReport({ ...input, vitals: undefined });
  check('reporte: sin datos de signos vitales (reporte viejo) no falla', old.vitals.bpTaken === false && old.vitals.lines.length === 0);

  // Errores por campo (se muestran junto a cada campo en /hoy).
  check('vitals por campo: el error sale en el campo que toca', vitalsFieldErrors({ systolic: 120 }).diastolic !== undefined && vitalsFieldErrors({ diastolic: 80 }).systolic !== undefined && vitalsFieldErrors({ systolic: 300, diastolic: 80 }).systolic !== undefined && vitalsFieldErrors({ systolic: 120, diastolic: 300 }).diastolic !== undefined && vitalsFieldErrors({ pulse: 300 }).pulse !== undefined && vitalsFieldErrors({ weightKg: 5 }).weightKg !== undefined);
  check('vitals por campo: números al revés marcan el de arriba; vacío es un error de toda la medición', vitalsFieldErrors({ systolic: 80, diastolic: 120 }).systolic !== undefined && vitalsFieldErrors({}).form !== undefined && Object.keys(vitalsFieldErrors({ systolic: 120, diastolic: 80, pulse: 70, weightKg: 58 })).length === 0);
  check('vitals por campo: la nota, máximo 200 y sin < > { }', vitalsFieldErrors({ weightKg: 58, note: 'x'.repeat(VITAL_NOTE_MAX + 1) }).note !== undefined && vitalsFieldErrors({ weightKg: 58, note: '<b>' }).note !== undefined && vitalsFieldErrors({ weightKg: 58, note: 'estaba nerviosa' }).note === undefined);
  check('vitals por campo: en inglés', /Check the pulse/.test(vitalsFieldErrors({ pulse: 300 }, 'en').pulse ?? '') && /Enter both/.test(vitalsFieldErrors({ systolic: 120 }, 'en').diastolic ?? ''));
}
