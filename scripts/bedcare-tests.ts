/**
 * Pruebas de cuidados en cama y compañía (shared/bedcare.ts): rotación y estado de la postura, aviso a la familia
 * (con la Lambda check-doses real y sin repetir), piel, resumen del día, SMS y reporte. Se llama desde logic-test.ts.
 */
import {
  ALERT_LATE_MIN, bedCareLabel, dayCare, duration, nextPosition, postureAlert, postureStatus, repositionHours, skinAdvice, skinAlert, type BedCareIn,
} from '../amplify/functions/shared/bedcare';
import { runCheckDoses } from '../amplify/functions/check-doses/logic';
import { alertKind, smsText } from '../amplify/functions/shared/sms-alert';
import { buildReport, fallbackSummary, type ReportInput } from '../amplify/functions/shared/report';
import { renderEmail } from '../amplify/functions/shared/report-email';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;
const D = '2026-12-08';
const at = (hhmm: string, ymd = D) => mxLocalToUtc(ymd, hhmm);
const turn = (hhmm: string, position: string, ymd = D): BedCareIn => ({ kind: 'POSTURA', position, doneAt: at(hhmm, ymd).toISOString() });

export async function bedcareTests(check: Check) {
  // --- Rotación
  check('postura: sin registros se sugiere lado derecho', nextPosition([]) === 'DERECHO');
  check('postura: derecho -> boca arriba -> izquierdo -> derecho', nextPosition([turn('07:00', 'DERECHO')]) === 'BOCA_ARRIBA' && nextPosition([turn('07:00', 'BOCA_ARRIBA')]) === 'IZQUIERDO' && nextPosition([turn('07:00', 'IZQUIERDO')]) === 'DERECHO');
  check('postura: semi-sentada (para comer) no rompe la rotación', nextPosition([turn('07:00', 'IZQUIERDO'), turn('08:00', 'SEMISENTADA')]) === 'DERECHO');
  check('postura: cada 2 h por defecto; 3 si el médico lo indica; otros valores no', repositionHours(null) === 2 && repositionHours({ repositionHours: 3 }) === 3 && repositionHours({ repositionHours: 5 }) === 2);

  // --- Estado según la hora (CDMX)
  const ev = [turn('09:00', 'DERECHO')];
  check('postura: 10:30 al día, próximo cambio a las 11:00', postureStatus(ev, at('10:30')).state === 'AL_DIA' && postureStatus(ev, at('10:30')).dueAt?.toISOString() === at('11:00').toISOString());
  check('postura: 11:10 toca (ámbar), 11:30 atrasado (rojo)', postureStatus(ev, at('11:10')).tone === 'yellow' && postureStatus(ev, at('11:30')).state === 'ATRASADO' && postureStatus(ev, at('11:30')).tone === 'red');
  check('postura: con 3 h, a las 11:30 sigue al día', postureStatus(ev, at('11:30'), 3).state === 'AL_DIA');
  check('postura: de noche (23:00) no cuenta como atraso', postureStatus([turn('19:00', 'DERECHO')], at('23:00')).state === 'NOCHE');

  // --- Aviso a la familia
  const late = postureAlert('Zulemom', ev, at('12:05'));
  check('postura: a las 12:05 (3 h 5 min) avisa a la familia con el último lado y la hora', late?.severity === 'DECISION' && late.reason === 'Zulemom: lleva 3 h 5 min sin cambio de postura (último: lado derecho, 9:00).', late?.reason);
  check(`postura: antes de ${ALERT_LATE_MIN} min de atraso, de noche, o sin registros en 24 h, no avisa`, postureAlert('Zulemom', ev, at('11:55')) === null && postureAlert('Zulemom', [turn('19:00', 'DERECHO')], at('23:30')) === null && postureAlert('Zulemom', ev, at('12:05', '2026-12-09')) === null && postureAlert('Zulemom', [], at('12:00')) === null);
  check('sms: "sin cambio de postura hace 3 h 5 min"', alertKind(late!.reason) === 'POSTURA' && smsText({ elder: { name: 'Zulemom' }, reason: late!.reason, createdAt: at('12:05') }) === 'Zulemom: sin cambio de postura hace 3 h 5 min 12:05. Abra la app.', smsText({ elder: { name: 'Zulemom' }, reason: late!.reason, createdAt: at('12:05') }));

  // check-doses real: una alerta por atraso, sin repetir en la siguiente ejecución; un cambio nuevo reinicia.
  {
    const db = createFakeClient();
    const m = { familyMembers: ['f::f'], caregiverMembers: ['c::c'] };
    const circle = db.seed('CareCircle', { name: 'Casa', ...m });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...m });
    db.seed('BedCareEvent', { careCircleId: circle.id, elderId: elder.id, ...m, ...turn('09:00', 'DERECHO') });
    const r1 = await runCheckDoses(db.client, at('12:05'));
    const r2 = await runCheckDoses(db.client, at('12:20'));
    const first = db.rows('Alert').filter((a) => /sin cambio de postura/.test(String(a.reason)));
    // El cliente falso pone createdAt con el reloj real; aquí va la hora simulada en que corrió check-doses.
    for (const a of first) a.createdAt = at('12:05').toISOString();
    db.seed('BedCareEvent', { careCircleId: circle.id, elderId: elder.id, ...m, ...turn('12:30', 'BOCA_ARRIBA') });
    const r3 = await runCheckDoses(db.client, at('13:00'));
    const r4 = await runCheckDoses(db.client, at('15:35'));
    const all = db.rows('Alert').filter((a) => /sin cambio de postura/.test(String(a.reason)));
    check('check-doses: avisa una vez por atraso, no repite, y vuelve a avisar en el siguiente atraso', r1.posture === 1 && r2.posture === 0 && first.length === 1 && r3.posture === 0 && r4.posture === 1 && all.length === 2 && all.every((a) => a.severity === 'DECISION' && a.elderId === elder.id), JSON.stringify([r1, r2, r3, r4, all.map((a) => a.reason)]));
  }

  // --- Piel
  const red: BedCareIn = { kind: 'PIEL', doneAt: at('10:00').toISOString(), areas: ['TALONES', 'ESPALDA_BAJA'], creamApplied: true, linensOk: true, skinFinding: 'ENROJECIDA' };
  const skin = skinAlert('Zulemom', red);
  check('piel: enrojecida avisa a la familia con las zonas', skin?.reason === 'Zulemom: piel enrojecida que no se quita al presionar en talones y espalda baja (sacro). Conviene revisarla con su médico o enfermera.', skin?.reason);
  check('piel: herida también avisa; piel bien no', /herida o ampolla/.test(skinAlert('Zulemom', { ...red, skinFinding: 'HERIDA' })?.reason ?? '') && skinAlert('Zulemom', { ...red, skinFinding: 'BIEN' }) === null);
  check('piel: tipo de SMS PIEL y consejo inmediato (sin masaje en la zona)', alertKind(skin!.reason) === 'PIEL' && /No le dé masaje/.test(skinAdvice(red) ?? '') && skinAdvice({ ...red, skinFinding: 'BIEN' }) === null);
  check('piel: etiqueta legible', bedCareLabel(red) === 'Piel: enrojecida que no se quita al presionar, crema aplicada, sábanas secas y sin arrugas (talones y espalda baja (sacro))', bedCareLabel(red));

  // --- Resumen del día
  const day: BedCareIn[] = [
    turn('07:30', 'DERECHO'), turn('09:30', 'BOCA_ARRIBA'), turn('13:00', 'IZQUIERDO'), turn('15:00', 'DERECHO'),
    red,
    { kind: 'MOVILIZACION', doneAt: at('11:00').toISOString(), areas: ['BRAZOS', 'TOBILLOS'] },
    { kind: 'COMPANIA', doneAt: at('17:00').toISOString(), activity: 'MUSICA', minutes: 30 },
    turn('08:00', 'DERECHO', '2026-12-07'), // otro día: no cuenta
  ];
  const dc = dayCare(day, D, at('17:00'));
  check('día: 4 cambios, mayor hueco 3 h 30 min (9:30 a 13:00), piel con la peor revisión, movilización y compañía', dc.postureChanges === 4 && dc.longestGapMin === 210 && dc.skin?.skinFinding === 'ENROJECIDA' && dc.mobility === 1 && dc.company[0]?.activity === 'Música' && duration(210) === '3 h 30 min', JSON.stringify(dc));
  check('día: los cuidados diarios cuentan como olvidados desde las 18:00', !dayCare([], D, at('17:59')).dailyDue && dayCare([], D, at('18:00')).dailyDue);

  // --- Reporte diario
  const input: ReportInput = {
    elder: { name: 'Zulemom' }, ymd: D, members: new Map(), medications: [], contacts: [], doses: [], logs: [], alerts: [], listening: [], calls: [], tvRoutines: [],
    vitals: [{ measuredAt: at('09:00').toISOString(), systolic: 128, diastolic: 78 }], bedcare: day, now: at('20:00'),
  };
  const rep = buildReport(input);
  const summary = fallbackSummary(rep);
  check('reporte: resumen con cambios de postura, el hueco de más de 3 h, la piel, la movilización y la compañía',
    /Cuidados en cama: 4 cambios de postura \(el mayor tiempo sin cambio fue de 5 h\), piel: enrojecida/.test(summary) && /movilización hecha/.test(summary) && /Compañía: música\./.test(summary), summary);
  const mail = renderEmail(rep, { summary, recipientName: 'Gaby' }).text;
  check('reporte: el correo trae "Cuidados en cama" (con el aviso de piel y de más de 3 horas) y "Compañía"', /CUIDADOS EN CAMA\n- Cambios de postura: 4\. Mayor tiempo sin cambio: 5 h \(MÁS DE 3 HORAS\)\.\n- PIEL: enrojecida/.test(mail) && /COMPAÑÍA\n- 17:00: Música \(30 min\)/.test(mail), mail.slice(mail.indexOf('CUIDADOS'), mail.indexOf('CUIDADOS') + 400));
  const empty = fallbackSummary(buildReport({ ...input, bedcare: undefined }));
  check('reporte: sin cuidados registrados no agrega la sección (reportes viejos)', !/Cuidados en cama/.test(empty));
}
