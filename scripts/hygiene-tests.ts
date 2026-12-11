/**
 * Pruebas del aseo (shared/hygiene.ts): reloj del pañal, petición de cambio, aviso a la familia (con check-doses real y
 * sin repetir), lo que se nota al asearla, resumen del día, voz ("necesito que me cambien"), SMS y reporte.
 * Se llama desde logic-test.ts.
 */
import { HYGIENE_TASKS, PIDE_CAMBIO, bedCareLabel, type BedCareIn } from '../amplify/functions/shared/bedcare';
import { bathEveryDays, dayHygiene, daysSince, diaperAlert, diaperHours, diaperStatus, hygieneAdvice, hygieneAlert, requestAlert } from '../amplify/functions/shared/hygiene';
import { runCheckDoses } from '../amplify/functions/check-doses/logic';
import { classify } from '../amplify/functions/voice-brain/classify';
import { respond } from '../amplify/functions/voice-brain/logic';
import { alertKind, smsPhrase } from '../amplify/functions/shared/sms-alert';
import { buildReport, fallbackSummary, type ReportInput } from '../amplify/functions/shared/report';
import { renderEmail } from '../amplify/functions/shared/report-email';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;
const D = '2026-12-08';
const at = (hhmm: string, ymd = D) => mxLocalToUtc(ymd, hhmm);
const aseo = (hhmm: string, areas: string[], findings: string[] = [], ymd = D): BedCareIn => ({ kind: 'ASEO', areas, findings, doneAt: at(hhmm, ymd).toISOString() });
const change = (hhmm: string, ymd = D) => aseo(hhmm, ['PANAL', 'ASEO_INTIMO'], [], ymd);

export async function hygieneTests(check: Check) {
  // --- Configuración
  check('aseo: pañal cada 3 h por defecto; 2, 3 o 4 si se indica; baño cada 2 días por defecto', diaperHours(null) === 3 && diaperHours({ diaperHours: 4 }) === 4 && diaperHours({ diaperHours: 6 }) === 3 && bathEveryDays(null) === 2 && bathEveryDays({ bathEveryDays: 1 }) === 1);

  // --- Reloj del pañal
  const ev = [change('09:00')];
  check('pañal: al día, toca y atrasado (cada 3 h, 30 min de tolerancia)', diaperStatus(ev, at('11:59')).state === 'AL_DIA' && diaperStatus(ev, at('12:10')).state === 'TOCA' && diaperStatus(ev, at('12:30')).state === 'ATRASADO');
  check('pañal: sin registro de día; de noche no se marca atraso', diaperStatus([], at('10:00')).state === 'SIN_REGISTRO' && diaperStatus([change('19:00')], at('23:30')).state === 'NOCHE');
  const req = aseo('10:15', [], [PIDE_CAMBIO]);
  check('pañal: si pide que la cambien, va primero (rojo), también de noche', diaperStatus([...ev, req], at('10:20')).state === 'PIDE' && diaperStatus([...ev, aseo('23:10', [], [PIDE_CAMBIO])], at('23:15')).state === 'PIDE');
  check('pañal: un cambio después de la petición la atiende; una petición vieja (3 h) ya no cuenta', diaperStatus([...ev, req, change('10:25')], at('10:30')).state === 'AL_DIA' && diaperStatus([req], at('13:30')).state !== 'PIDE');

  // --- Aviso a la familia
  check('aviso de pañal: antes de 1 h de atraso no avisa', diaperAlert('Zulemom', ev, at('12:59')) === null);
  check('aviso de pañal: a la hora de atraso avisa con el tiempo sin cambio', diaperAlert('Zulemom', ev, at('13:00'))?.reason === 'Zulemom: lleva 4 h sin cambio de pañal (último: 9:00).', diaperAlert('Zulemom', ev, at('13:00'))?.reason);
  check('aviso de pañal: de noche no; si nadie anota en 24 h, no; si pidió el cambio, no (ya hay aviso)', diaperAlert('Zulemom', [change('17:00')], at('22:30')) === null && diaperAlert('Zulemom', [change('09:00', '2026-12-06')], at('10:00')) === null && diaperAlert('Zulemom', [...ev, aseo('12:50', [], [PIDE_CAMBIO])], at('13:00')) === null);
  check('petición: el aviso no repite lo que dijo', requestAlert('Zulemom').reason === 'Zulemom pide que la cambien.' && requestAlert('Zulemom').severity === 'DECISION');

  {
    const db = createFakeClient();
    const m = { familyMembers: ['f::f'], caregiverMembers: ['c::c'] };
    const circle = db.seed('CareCircle', { name: 'Casa', ...m });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...m });
    db.seed('BedCareEvent', { careCircleId: circle.id, elderId: elder.id, ...m, ...change('09:00') });
    const r1 = await runCheckDoses(db.client, at('13:05'));
    const r2 = await runCheckDoses(db.client, at('13:20'));
    for (const a of db.rows('Alert')) a.createdAt = at('13:05').toISOString();
    db.seed('BedCareEvent', { careCircleId: circle.id, elderId: elder.id, ...m, ...change('13:30') });
    const r3 = await runCheckDoses(db.client, at('14:00'));
    const all = db.rows('Alert').filter((a) => /sin cambio de pañal/.test(String(a.reason)));
    check('check-doses: avisa una vez por pañal atrasado y no repite; un cambio nuevo lo reinicia', r1.diaper === 1 && r2.diaper === 0 && r3.diaper === 0 && all.length === 1 && all[0].severity === 'DECISION', JSON.stringify([r1, r2, r3]));
  }

  // --- Lo que se nota al asearla
  const feet = aseo('10:00', ['PIES'], ['PIES_HERIDA']);
  check('pies con herida: avisa a la familia', hygieneAlert('Zulemom', feet)?.reason === 'Zulemom: herida, ampolla o cambio de color en los pies. Conviene comentarlo con su médico.', hygieneAlert('Zulemom', feet)?.reason);
  check('varios hallazgos van en un aviso; piel irritada sola no avisa (solo el consejo)', /pies y orina con olor fuerte/.test(hygieneAlert('Zulemom', aseo('10:00', ['PANAL'], ['PIES_HERIDA', 'ORINA_OLOR']))?.reason ?? '') && hygieneAlert('Zulemom', aseo('10:00', ['PANAL'], ['PIEL_IRRITADA'])) === null && /seque bien sin tallar/.test(hygieneAdvice(aseo('10:00', ['PANAL'], ['PIEL_IRRITADA'])) ?? ''));
  check('consejo de pies: "Se avisó a la familia" y que lo vea su médico pronto', /^Se avisó a la familia\. Pies: no corte ni reviente nada/.test(hygieneAdvice(feet) ?? '') && /su médico pronto/.test(hygieneAdvice(feet) ?? ''));
  check('etiqueta: "Aseo: cambio de pañal, aseo íntimo y protector de cama"; petición: "Pidió que la cambien"', bedCareLabel(aseo('10:00', ['PANAL', 'ASEO_INTIMO', 'PROTECTOR'])) === 'Aseo: cambio de pañal, aseo íntimo y protector de cama' && bedCareLabel(req) === 'Pidió que la cambien' && HYGIENE_TASKS.length === 9, bedCareLabel(aseo('10:00', ['PANAL', 'ASEO_INTIMO', 'PROTECTOR'])));

  // --- Resumen del día
  const day: BedCareIn[] = [
    change('07:30'), aseo('10:30', ['PANAL', 'ASEO_INTIMO', 'PROTECTOR'], ['ORINA_OLOR']), change('13:30'), req,
    aseo('08:00', ['DENTADURA']), aseo('11:00', ['BANO', 'ROPA']),
    change('20:00', '2026-12-07'), // otro día: no cuenta
  ];
  const dh = dayHygiene(day, D, at('17:00'));
  check('día: 3 cambios, 1 protector, dentadura 1, baño, sin pies, una petición, orina con olor', dh.diaperChanges === 3 && dh.protectorChanges === 1 && dh.dentures === 1 && dh.bathed && !dh.feetChecked && dh.requests === 1 && dh.findings.join() === 'ORINA_OLOR' && dh.used && !dh.dailyDue, JSON.stringify(dh));
  check('días desde: hoy 0, ayer 1 (día de la Ciudad de México)', daysSince(at('09:00').toISOString(), at('23:00')) === 0 && daysSince(at('23:30', '2026-12-07').toISOString(), at('00:30')) === 1);

  // --- Voz: "necesito que me cambien"
  check('voz: "necesito que me cambien", "me hice", "estoy mojada", "cámbienme el pañal" piden cambio', ['Necesito que me cambien', 'me hice', 'estoy mojada', 'cámbienme el pañal'].every((u) => classify(u) === 'NEED_CHANGE'));
  check('voz: "cámbienme de lado" no es pañal; "necesito ayuda" sigue siendo urgencia', classify('cámbienme de lado') !== 'NEED_CHANGE' && classify('necesito ayuda') === 'CALL_FAMILY');
  {
    const db = createFakeClient();
    const F = ['fam-sub::fam'], C = ['care-sub::care'];
    const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: F, caregiverMembers: C });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: F, caregiverMembers: C });
    const say = (now: Date) => respond(db.client, { arguments: { elderId: elder.id, utterance: 'necesito que me cambien', channel: 'web', locale: 'es-MX' }, identity: { sub: 'care-sub', username: 'care' }, info: { fieldName: 'voiceBrain' } } as never, { signAudioUrl: async (k) => k, now: () => now });
    const o1 = await say(new Date());
    const o2 = await say(new Date(Date.now() + 5 * 60_000));
    const reqs = db.rows('BedCareEvent').filter((e) => (e.findings as string[] | undefined)?.includes(PIDE_CAMBIO));
    const alerts = db.rows('Alert').filter((a) => a.reason === 'Zulemom pide que la cambien.');
    check('voz: anota la petición y avisa una vez; si lo repite en 15 min no duplica', o1.intent === 'NEED_CHANGE' && /En un momento la cambian/.test(o1.replyText) && reqs.length === 1 && alerts.length === 1 && alerts[0].severity === 'DECISION' && /ya vienen/.test(o2.replyText), JSON.stringify([o1.replyText, o2.replyText, reqs.length, alerts.length]));
  }

  // --- SMS
  check('SMS: el aseo tiene su propio tipo y frase', alertKind('Zulemom pide que la cambien.') === 'ASEO' && smsPhrase('Zulemom pide que la cambien.') === 'pide que la cambien' && smsPhrase('Zulemom: lleva 4 h sin cambio de pañal (último: 9:00).') === 'sin cambio de pañal hace 4 h' && smsPhrase(hygieneAlert('Zulemom', feet)!.reason) === 'herida en los pies, revisar' && alertKind('Zulemom: lleva 3 h sin cambio de postura (último: lado derecho, 9:00).') === 'POSTURA');

  // --- Reporte diario
  const input: ReportInput = {
    elder: { name: 'Zulemom' }, ymd: D, members: new Map(), medications: [], contacts: [], doses: [], logs: [], alerts: [], listening: [], calls: [], tvRoutines: [],
    bedcare: day, now: at('20:00'),
  };
  const rep = buildReport(input);
  const summary = fallbackSummary(rep);
  check('reporte: resumen del aseo con lo que faltó y lo que se notó', /Aseo: 3 cambios de pañal \(1 del protector de cama\), dentadura una vez, no se registró la revisión de pies, baño completo y pidió que la cambien una vez\./.test(summary) && /Al asearla se notó: orina con olor fuerte o muy oscura; conviene comentarlo con su médico\./.test(summary), summary);
  const mail = renderEmail(rep, { summary, recipientName: 'Gaby' }).text;
  check('reporte: el correo trae la sección "Aseo" con el aviso', /ASEO\n- Cambios de pañal: 3\. Protector de cama: 1\. Dentadura: 1\. Pies revisados: NO\. Baño completo: sí\.\n- SE NOTÓ: orina con olor fuerte o muy oscura/.test(mail), mail.slice(mail.indexOf('ASEO'), mail.indexOf('ASEO') + 300));
  const none = fallbackSummary(buildReport({ ...input, bedcare: [] }));
  check('reporte: si nadie usa el registro de aseo, no dice que faltó', !/Aseo:/.test(none));
}
