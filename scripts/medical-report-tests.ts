/**
 * Pruebas del reporte para la consulta médica (shared/medical-report.ts): datos de la persona, apego a cada medicina,
 * presión y peso, alimentación, aseo, avisos del periodo y textos fijos. Se llama desde logic-test.ts.
 */
import { buildMedicalReport, type MedicalReportInput } from '../amplify/functions/shared/medical-report';
import { mxLocalToUtc } from '../amplify/functions/shared/time';

type Check = (name: string, ok: boolean, detail?: string) => void;
const at = (ymd: string, hhmm: string) => mxLocalToUtc(ymd, hhmm).toISOString();
const NOW = mxLocalToUtc('2026-12-14', '19:00');

export function medicalReportTests(check: Check) {
  const base: MedicalReportInput = {
    elder: { name: 'Zulemom', fullName: 'Zulema Mercado', birthYear: 1940, healthConditions: 'Diabetes, glaucoma', allergies: 'Penicilina', doctorName: 'Dr. Pérez', doctorPhone: '+525511112222', bpHighSystolic: 140, bpHighDiastolic: 90 },
    meds: [
      { id: 'met', name: 'Metformina', dose: '850 mg', schedule: ['08:00', '20:00'], purpose: 'el azúcar' },
      { id: 'dio', name: 'Diosmina', dose: '450 mg', schedule: ['12:00'] },
      { id: 'old', name: 'Vieja', active: false },
    ],
    doses: [
      { medicationId: 'met', scheduledAt: at('2026-12-13', '08:00'), status: 'TAKEN' },
      { medicationId: 'met', scheduledAt: at('2026-12-13', '20:00'), status: 'REFUSED' },
      { medicationId: 'met', scheduledAt: at('2026-12-14', '08:00'), status: 'TAKEN' },
      { medicationId: 'met', scheduledAt: at('2026-12-14', '20:00'), status: 'PENDING' },
      { medicationId: 'dio', scheduledAt: at('2026-12-13', '12:00'), status: 'MISSED' },
      { medicationId: 'dio', scheduledAt: at('2026-12-14', '12:00'), status: 'TAKEN' },
      { medicationId: 'met', scheduledAt: at('2026-11-01', '08:00'), status: 'MISSED' }, // fuera del periodo
    ],
    logs: [
      { type: 'MEAL', rating: 'BIEN', createdAt: at('2026-12-13', '09:00') },
      { type: 'MEAL', rating: 'NO_COMIO', createdAt: at('2026-12-13', '14:00') },
      { type: 'LIQUID', liquidType: 'GLUCERNA', amount: 'LATA', createdAt: at('2026-12-13', '10:00') },
      { type: 'MOOD', moodValue: 'DOLOR', painLocation: 'CABEZA', createdAt: at('2026-12-13', '16:00') },
    ],
    vitals: [
      { measuredAt: at('2026-12-13', '09:00'), systolic: 150, diastolic: 92, pulse: 80, weightKg: 58.4 },
      { measuredAt: at('2026-12-14', '09:00'), systolic: 130, diastolic: 80, pulse: 76 },
    ],
    bedcare: [
      { kind: 'ASEO', areas: ['PANAL', 'ASEO_INTIMO'], doneAt: at('2026-12-13', '08:00') },
      { kind: 'ASEO', areas: ['PANAL', 'ASEO_INTIMO'], findings: ['ORINA_OLOR'], doneAt: at('2026-12-13', '11:00') },
      { kind: 'ASEO', areas: ['PIES'], doneAt: at('2026-12-13', '12:00') },
    ],
    alerts: [
      { severity: 'DECISION', reason: 'Zulemom no quiso tomar Metformina.', createdAt: at('2026-12-13', '20:10') },
      { severity: 'INFO', reason: 'Le gustó el libro.', createdAt: at('2026-12-13', '18:00') },
      { severity: 'URGENT', reason: 'Viejo.', createdAt: at('2026-11-01', '10:00') },
    ],
    days: 7,
    now: NOW,
  };
  const r = buildMedicalReport(base);
  check('reporte médico: periodo y datos de la persona (nombre completo, edad, padecimientos, alergias, médico)', r.period === 'Del 8 de diciembre de 2026 al 14 de diciembre de 2026 (7 días)' && r.patient.some(([k, v]) => k === 'Edad' && v === '86 años') && r.patient.some(([k, v]) => k === 'Alergias' && v === 'Penicilina') && r.patient.some(([k, v]) => k === 'Médico' && /Dr\. Pérez · \+52/.test(v)), JSON.stringify([r.period, r.patient]));
  const met = r.meds.find((m) => m.name === 'Metformina')!;
  const dio = r.meds.find((m) => m.name === 'Diosmina')!;
  check('reporte médico: apego por medicina (las pendientes no cuentan; fuera del periodo, tampoco); las inactivas sin tomas no salen', met.taken === 2 && met.refused === 1 && met.missed === 0 && met.pending === 1 && met.adherence === 67 && dio.adherence === 50 && met.schedule === '08:00, 20:00' && !r.meds.some((m) => m.name === 'Vieja'), JSON.stringify(r.meds));
  const vit = r.sections.find((s) => s.id === 'vitales')!.lines.join(' ');
  check('reporte médico: presión con promedio, mínimas y máximas y las que salieron altas; pulso y peso', /2 mediciones\. Promedio 140\/86 mmHg; mínima 130\/80, máxima 150\/92\./.test(vit) && /1 altas y 0 bajas/.test(vit) && /Pulso: promedio 78 lpm/.test(vit) && /Peso: último 58\.4 kg/.test(vit), vit);
  const food = r.sections.find((s) => s.id === 'alimentacion')!.lines.join(' ');
  check('reporte médico: comidas (% que comió mal) y Glucerna', /Comidas registradas: 2; 50 % comió mal o no comió\./.test(food) && /1 Glucerna/.test(food), food);
  const body = r.sections.find((s) => s.id === 'cuerpo')!.lines.join(' ');
  check('reporte médico: dolor por lugar', /Dolor: 1 registro \(cabeza 1\)\./.test(body), body);
  const care = r.sections.find((s) => s.id === 'cuidados')?.lines.join(' ') ?? '';
  check('reporte médico: aseo (pañal, lo que se notó y pies revisados)', /Al asearla se notó: orina con olor fuerte o muy oscura \(1 día\)\./.test(care) && /Pies revisados: 1 de 7 días\./.test(care), care);
  check('reporte médico: avisos del periodo, solo urgentes y de decisión', r.alerts.length === 1 && r.alerts[0].severity === 'Decisión' && r.alerts[0].when === '13 dic 20:10', JSON.stringify(r.alerts));
  check('reporte médico: aclara que no es un diagnóstico', /No es un diagnóstico/.test(r.disclaimer));
  const today = buildMedicalReport({ ...base, days: 1 });
  check('reporte médico de hoy: el periodo es la fecha, sin observaciones de periodo; cuentan las tomas de hoy', today.period === '14 de diciembre de 2026' && today.observations.length === 0 && today.meds.find((m) => m.name === 'Metformina')?.taken === 1, JSON.stringify([today.period, today.meds]));
  const empty = buildMedicalReport({ ...base, logs: [], vitals: [], bedcare: [], alerts: [], doses: [] });
  check('reporte médico sin registros: lo dice en vez de inventar', /sin mediciones/.test(empty.sections[0].lines[0]) && !empty.sections.some((s) => s.id === 'cuidados'));
}
