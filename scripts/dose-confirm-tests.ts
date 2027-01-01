/**
 * Pruebas de la confirmación de medicinas por voz: ventana y agrupación, texto de la pregunta, interpretación
 * de respuestas (incluidas las delicadas), pospuestas, escalamiento sin alertas duplicadas, voiceBrain de punta
 * a punta y recordatorios de Alexa. Se llama desde logic-test.ts.
 */
import { runCheckDoses } from '../amplify/functions/check-doses/logic';
import { findDoseToAsk } from '../amplify/functions/shared/dose-ask';
import { escalationAction, escalationReason, MAX_SNOOZES, parseAnswer, questionText, selectDosesToAsk, shortTime, snoozeLabel, decideReply, type Answer } from '../amplify/functions/shared/dose-confirm';
import { plannedReminderTexts, buildReminderRequest, desiredTimes, planReminderSync, reminderText, REMINDERS_SCOPE } from '../amplify/functions/shared/reminders';
import { respond } from '../amplify/functions/voice-brain/logic';
import { attributionLabel } from '../src/lib/attribution';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;
const F = 'fam-sub::fam-user';
const C = 'care-sub::care-user';
const members = { familyMembers: [F], caregiverMembers: [C] };
const at = (hhmm: string) => new Date(`2026-12-08T${String(Number(hhmm.slice(0, 2)) + 6).padStart(2, '0')}:${hhmm.slice(3)}:00Z`); // CDMX = UTC-6 en diciembre
const plus = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);
const d = (id: string, hhmm: string, extra: Record<string, unknown> = {}) => ({ id, medicationId: `m-${id}`, scheduledAt: at(hhmm).toISOString(), status: 'PENDING', ...extra });

export async function doseConfirmTests(check: Check, realDeps: Parameters<typeof respond>[2]) {
  let clock = new Date();
  const deps = { ...realDeps, now: () => clock };
  // --- Ventana y agrupación ---
  const nine = at('09:00');
  const one = [d('a', '09:00')];
  check('ventana: 6 min antes no pregunta, 5 min antes sí', !selectDosesToAsk(one, plus(nine, -6)) && !!selectDosesToAsk(one, plus(nine, -5)));
  check('ventana: a +60 min sí, a +61 min no', !!selectDosesToAsk(one, plus(nine, 60)) && !selectDosesToAsk(one, plus(nine, 61)));
  check('ventana: solo PENDING', !selectDosesToAsk([d('a', '09:00', { status: 'TAKEN' }), d('b', '09:00', { status: 'REFUSED' }), d('c', '09:00', { status: 'MISSED' })], nine));
  check('ventana: pospuesta no se pregunta hasta snoozedUntil', !selectDosesToAsk([d('a', '09:00', { snoozedUntil: plus(nine, 15).toISOString() })], plus(nine, 10)) && !!selectDosesToAsk([d('a', '09:00', { snoozedUntil: plus(nine, 15).toISOString() })], plus(nine, 15)));
  const grouped = selectDosesToAsk([d('a', '09:00'), d('b', '09:00'), d('c', '13:00')], plus(nine, 2));
  check('agrupa dosis de la misma hora (y solo esas)', grouped?.doses.map((x) => x.id).join() === 'a,b' && grouped.hhmm === '09:00', JSON.stringify(grouped));
  const two = selectDosesToAsk([d('x', '08:30'), d('a', '09:00')], plus(nine, 2));
  check('con dos horas elegibles pregunta primero por la más antigua', two?.hhmm === '08:30', two?.hhmm);
  check('la ventana se calcula con la hora de CDMX en UTC (09:00 CDMX = 15:00Z)', selectDosesToAsk([{ id: 'u', medicationId: 'm', scheduledAt: '2026-12-08T15:00:00.000Z', status: 'PENDING' }], new Date('2026-12-08T15:03:00Z'))?.hhmm === '09:00');

  // --- Texto de la pregunta ---
  check('pregunta con propósito', questionText('Doña Lupe', [{ name: 'Losartán', purpose: 'la presión' }], '09:00') === 'Doña Lupe, ¿ya te tomaste tu pastilla de la presión (Losartán)?');
  check('propósito con "el": "del azúcar"', questionText('Lupe', [{ name: 'Metformina', purpose: 'el azúcar' }], '09:00') === 'Lupe, ¿ya te tomaste tu pastilla del azúcar (Metformina)?');
  check('pregunta sin propósito', questionText('Doña Lupe', [{ name: 'Losartán' }], '09:00') === 'Doña Lupe, ¿ya te tomaste tu pastilla (Losartán)?');
  check('pregunta agrupada', questionText('Doña Lupe', [{ name: 'Losartán', purpose: 'la presión' }, { name: 'Metformina' }], '09:00') === 'Doña Lupe, ¿ya te tomaste tus pastillas de las 9: Losartán y Metformina?');
  check('pregunta agrupada de tres', questionText('Lupe', [{ name: 'A' }, { name: 'B' }, { name: 'C' }], '13:30') === 'Lupe, ¿ya te tomaste tus pastillas de la 1 y 30: A, B y C?');
  check('shortTime: 21:00 = las 9, 13:00 = la 1', shortTime('21:00') === 'las 9' && shortTime('13:00') === 'la 1' && shortTime('00:00') === 'las 12');

  // --- Interpretación de respuestas ---
  const say = (phrases: string[], want: Answer) => {
    const bad = phrases.filter((p) => parseAnswer(p) !== want).map((p) => `"${p}"=${parseAnswer(p)}`);
    check(`respuesta ${want}: ${phrases.length} frases`, bad.length === 0, bad.join('; '));
  };
  say(['sí', 'Sí.', 'ya', 'ya me la tomé', 'ya la tomé', 'sí, ya me la tomé', 'claro que sí', 'ya me tomé la pastilla', 'ya me la tomé, no se preocupe', 'ya lo hice'], 'TAKEN');
  say(['no', 'todavía no', 'no, todavía no', 'al rato', 'ahorita no', 'más tarde', 'no me la he tomado', 'no me la tomé', 'ahorita me la tomo', 'sí, al rato', 'ya casi', 'ya voy'], 'SNOOZE');
  say(['no quiero', 'no me la voy a tomar', 'no la quiero', 'ya no quiero tomarla', 'no quiero tomar la pastilla', 'no me la quiero tomar'], 'REFUSED');
  say(['no, pero ya me la tomé', 'no, ya me la tomé', 'no sé', 'no me acuerdo', 'tal vez', 'qué hora es', '', 'sí no', 'ya me la tomé pero no estoy segura'], 'UNCLEAR');
  check('delicado: "no, pero ya me la tomé" NO se registra como tomada ni como pospuesta', parseAnswer('no, pero ya me la tomé') === 'UNCLEAR');
  check('delicado: "no quiero ahorita" es pospuesta, no rechazo (no avisa a la familia por nada)', parseAnswer('no quiero ahorita') === 'SNOOZE');

  // --- Decisiones: pospuestas y dudas ---
  const base = { name: 'Lupe', medNames: ['Losartán'], scheduledAt: nine.toISOString(), now: plus(nine, 1) };
  const s1 = decideReply({ ...base, answer: 'SNOOZE', snoozeCount: 0, unclearCount: 0 });
  const s2 = decideReply({ ...base, answer: 'SNOOZE', snoozeCount: 1, unclearCount: 0 });
  const s3 = decideReply({ ...base, answer: 'SNOOZE', snoozeCount: MAX_SNOOZES, unclearCount: 0 });
  check('pospuesta 1 y 2: "te recuerdo en 15 minutos" y snoozedUntil +15 min', s1.outcome === 'SNOOZE' && s1.snoozeCount === 1 && /Te recuerdo en 15 minutos/.test(s1.replyText) && s1.snoozedUntil === plus(nine, 16).toISOString() && s2.snoozeCount === 2, JSON.stringify([s1, s2]));
  check('límite: la tercera pospuesta ya no se agenda ni vuelve a preguntar (cierra a los +60 min)', s3.outcome === 'SNOOZE_LIMIT' && s3.snoozeCount === undefined && s3.snoozedUntil === plus(nine, 60).toISOString(), JSON.stringify(s3));
  const u0 = decideReply({ ...base, answer: 'UNCLEAR', snoozeCount: 0, unclearCount: 0 });
  const u1 = decideReply({ ...base, answer: 'UNCLEAR', snoozeCount: 0, unclearCount: 1 });
  check('no se entiende: pregunta una vez más y luego deja de preguntar', u0.outcome === 'REASK' && u1.outcome === 'GIVE_UP' && u1.snoozedUntil === plus(nine, 60).toISOString());
  check('textos de tú y con el nombre', [s1, s3, u0, u1].every((r) => r.replyText.includes('Lupe') && !/\busted\b|\bpuede\b|\btiene\b|\bdiga\b|\bse tomó\b/i.test(r.replyText)));
  check('etiqueta /hoy: pospuesta 15 min (1/2), solo si sigue pendiente', snoozeLabel({ status: 'PENDING', snoozeCount: 1 }) === 'Pospuesta 15 min (1/2)' && snoozeLabel({ status: 'PENDING', snoozeCount: 2 }) === 'Pospuesta 15 min (2/2)' && snoozeLabel({ status: 'TAKEN', snoozeCount: 1 }) === null && snoozeLabel({ status: 'PENDING' }) === null);

  // --- Escalamiento ---
  const p = d('a', '09:00');
  check('escalamiento: 29 min nada, 30 min alerta, 60 min MISSED', escalationAction(p, plus(nine, 29)) === 'NONE' && escalationAction(p, plus(nine, 30)) === 'ALERT' && escalationAction(p, plus(nine, 60)) === 'MISSED');
  check('escalamiento: con alerta previa a los 45 min no se repite, a los 60 min es MISSED', escalationAction(d('a', '09:00', { escalatedAt: 'x' }), plus(nine, 45)) === 'NONE' && escalationAction(d('a', '09:00', { escalatedAt: 'x' }), plus(nine, 60)) === 'MISSED');
  check('escalamiento: dosis ya tomada no escala', escalationAction(d('a', '09:00', { status: 'TAKEN' }), plus(nine, 40)) === 'NONE');
  check('texto de la alerta', escalationReason('Lupe', '09:00', ['Losartán', 'Metformina']) === 'Lupe no ha confirmado sus pastillas de las 9 (Losartán y Metformina).' && escalationReason('Lupe', '09:00', ['Losartán']).startsWith('Lupe no ha confirmado su pastilla de las 9'));

  const mk = async () => {
    const db = createFakeClient();
    const circle = db.seed('CareCircle', { name: 'Casa', ...members });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', displayName: 'Doña Lupe', ...members });
    const base = { careCircleId: circle.id as string, elderId: elder.id as string, ...members };
    const med1 = db.seed('Medication', { ...base, name: 'Losartán', purpose: 'la presión', schedule: ['09:00'], active: true, createdAt: '2026-12-01T00:00:00.000Z' });
    const med2 = db.seed('Medication', { ...base, name: 'Metformina', schedule: ['09:00'], active: true, createdAt: '2026-12-01T00:00:00.000Z' });
    await runCheckDoses(db.client, plus(nine, -10)); // crea las dosis de hoy
    const say = (utterance: string, doseIds: string[], unclearCount = 0, minute = 1) => {
      clock = plus(nine, minute);
      return respond(db.client, { arguments: { elderId: elder.id, utterance, channel: 'web', locale: 'es-MX', doseIds, unclearCount }, identity: { sub: 'care-sub', username: 'care-user' }, info: { fieldName: 'voiceBrain' } } as never, deps);
    };
    return { db, elder, med1, med2, base, say };
  };
  {
    const { db, elder, say } = await mk();
    const ask = await findDoseToAsk(db.client as never, elder as never, plus(nine, 1));
    check('findDoseToAsk: agrupa Losartán y Metformina con displayName', ask?.doseIds.length === 2 && ask.question === 'Doña Lupe, ¿ya te tomaste tus pastillas de las 9: Losartán y Metformina?', ask?.question);
    check('findDoseToAsk: nada fuera de la ventana', (await findDoseToAsk(db.client as never, elder as never, plus(nine, -30))) === null && (await findDoseToAsk(db.client as never, elder as never, plus(nine, 90))) === null);

    // Sí: ambas TAKEN por voz.
    const r = await say('sí, ya me la tomé', ask!.doseIds);
    const doses = db.rows('DoseEvent');
    check('voz "sí": las dos dosis quedan TAKEN, recordedBy "voz", con respuesta cálida', doses.every((x) => x.status === 'TAKEN' && x.recordedBy === 'voz') && /Doña Lupe/.test(r.replyText) && /Losartán y Metformina/.test(r.replyText), r.replyText);
    check('"Registrado por {name} (por voz)" en /hoy', attributionLabel('voz', String(doses[0].recordedAt), new Map(), 'Doña Lupe').startsWith('Registrado por Doña Lupe (por voz)'));
    const again = await say('sí', ask!.doseIds);
    check('responder otra vez a dosis ya registradas no cambia nada ni alerta', /Ya está anotado/.test(again.replyText) && db.rows('Alert').length === 0);
  }
  {
    // Carrera entre dispositivos: la familia registra la toma justo después de que la tableta leyó las dosis como PENDING.
    const { db, elder } = await mk();
    const ids = (await findDoseToAsk(db.client as never, elder as never, plus(nine, 1)))!.doseIds;
    type Models = Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>;
    const real = (db.client as unknown as { models: Models }).models;
    const racing = { models: new Proxy(real, { get: (t, n: string) => (n !== 'DoseEvent' ? t[n] : new Proxy(t[n], { get: (m, k: string) => (k !== 'get' ? m[k] : async (...args: unknown[]) => {
      for (const row of db.rows('DoseEvent')) Object.assign(row, { status: 'TAKEN', recordedBy: F, recordedAt: '2026-12-08T15:00:30.000Z' });
      return m.get(...args);
    }) })) }) };
    clock = plus(nine, 1);
    await respond(racing as never, { arguments: { elderId: elder.id, utterance: 'sí, ya me la tomé', channel: 'web', locale: 'es-MX', doseIds: ids, unclearCount: 0 }, identity: { sub: 'care-sub', username: 'care-user' }, info: { fieldName: 'voiceBrain' } } as never, deps);
    check('carrera: si la familia ya registró la toma, la voz no la pisa', db.rows('DoseEvent').every((x) => x.status === 'TAKEN' && x.recordedBy === F), db.rows('DoseEvent').map((x) => `${x.status}/${x.recordedBy}`).join());
  }  {
    // Si no se puede leer la dosis antes de escribir, la voz falla (la tableta dice "no pude") y no dice "ya anoté".
    const { db, elder } = await mk();
    const ids = (await findDoseToAsk(db.client as never, elder as never, plus(nine, 1)))!.doseIds;
    type Models = Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>;
    const real = (db.client as unknown as { models: Models }).models;
    const broken = { models: new Proxy(real, { get: (t, n: string) => (n !== 'DoseEvent' ? t[n] : new Proxy(t[n], { get: (m, k: string) => (k !== 'get' ? m[k] : async () => ({ data: null, errors: [{ message: 'red caída' }] })) })) }) };
    clock = plus(nine, 1);
    const out = await respond(broken as never, { arguments: { elderId: elder.id, utterance: 'sí, ya me la tomé', channel: 'web', locale: 'es-MX', doseIds: ids, unclearCount: 0 }, identity: { sub: 'care-sub', username: 'care-user' }, info: { fieldName: 'voiceBrain' } } as never, deps).then((r) => r.replyText, (e: Error) => `ERROR ${e.message}`);
    check('lectura fallida: la voz no confirma y la toma sigue PENDING', out.startsWith('ERROR') && db.rows('DoseEvent').every((x) => x.status === 'PENDING'), out);
  }

  {
    const { db, elder, say } = await mk();
    const ids = (await findDoseToAsk(db.client as never, elder as never, plus(nine, 1)))!.doseIds;
    const r1 = await say('todavía no', ids);
    const st = () => db.rows('DoseEvent').map((x) => `${x.status}/${x.snoozeCount ?? 0}`).join();
    check('voz "todavía no": sigue PENDING con snoozeCount 1 y snoozedUntil', st() === 'PENDING/1,PENDING/1' && !!db.rows('DoseEvent')[0].snoozedUntil && /15 minutos/.test(r1.replyText) && r1.actions.some((a) => a.type === 'DOSE_SNOOZED'), st());
    check('pospuesta: durante 15 min no se pregunta; luego sí, con snoozeCount 1', !(await findDoseToAsk(db.client as never, elder as never, plus(nine, 5))) && (await findDoseToAsk(db.client as never, elder as never, plus(nine, 20)))?.snoozeCount === 1);
    await say('al rato', ids, 0, 20);
    const r3 = await say('no', ids, 0, 36);
    check('tras 2 pospuestas la tercera ya no agenda: cierra con calma, sin alertar a la familia', r3.actions.some((a) => a.type === 'DOSE_CLOSED') && st() === 'PENDING/2,PENDING/2' && db.rows('Alert').length === 0 && !(await findDoseToAsk(db.client as never, elder as never, plus(nine, 40))), r3.replyText);
  }
  {
    const { db, elder, say } = await mk();
    const ids = (await findDoseToAsk(db.client as never, elder as never, plus(nine, 1)))!.doseIds;
    const r1 = await say('no, pero ya me la tomé', ids, 0);
    check('"no, pero ya me la tomé" pregunta otra vez y no registra nada', r1.actions.some((a) => a.type === 'DOSE_REASK') && db.rows('DoseEvent').every((x) => x.status === 'PENDING'), r1.replyText);
    const r2 = await say('mmm', ids, 1);
    check('segunda duda: se deja de preguntar y no se registra', r2.actions.some((a) => a.type === 'DOSE_CLOSED') && db.rows('DoseEvent').every((x) => x.status === 'PENDING') && !(await findDoseToAsk(db.client as never, elder as never, plus(nine, 30))));
    const sym = await say('me duele el pecho', ids);
    check('un síntoma durante la pregunta se atiende primero (alerta URGENT)', sym.intent === 'REPORT_SYMPTOM' && db.rows('Alert').some((a) => a.severity === 'URGENT'));
  }
  {
    const { db, elder, say } = await mk();
    const ids = (await findDoseToAsk(db.client as never, elder as never, plus(nine, 1)))!.doseIds;
    await say('no quiero', ids);
    const alerts = db.rows('Alert');
    check('"no quiero": REFUSED + una alerta DECISION', db.rows('DoseEvent').every((x) => x.status === 'REFUSED') && alerts.length === 1 && alerts[0].severity === 'DECISION' && /Doña Lupe no quiso tomar Losartán y Metformina/.test(String(alerts[0].reason)), JSON.stringify(alerts));
    await runCheckDoses(db.client, plus(nine, 70));
    check('rechazada: check-doses no crea otra alerta ni la marca MISSED', db.rows('Alert').length === 1 && db.rows('DoseEvent').every((x) => x.status === 'REFUSED'));
  }
  {
    const { db } = await mk();
    const alertsAt = async (min: number) => { await runCheckDoses(db.client, plus(nine, min)); return db.rows('Alert').length; };
    check('check-doses a los 20 min: sin alerta', (await alertsAt(20)) === 0);
    const n30 = await alertsAt(31);
    const a = db.rows('Alert')[0];
    check('check-doses a los 31 min: UNA alerta DECISION agrupada, dosis siguen PENDING con escalatedAt', n30 === 1 && a.severity === 'DECISION' && /Doña Lupe no ha confirmado sus pastillas de las 9 \(Losartán y Metformina\)/.test(String(a.reason)) && db.rows('DoseEvent').every((x) => x.status === 'PENDING' && !!x.escalatedAt), String(a?.reason));
    check('otra corrida a los 45 min: sin duplicados', (await alertsAt(45)) === 1);
    const n60 = await alertsAt(61);
    check('a los 61 min: MISSED sin una segunda alerta', n60 === 1 && db.rows('DoseEvent').every((x) => x.status === 'MISSED'));
    check('después: idempotente', (await alertsAt(90)) === 1);
  }
  {
    const { db, say, elder } = await mk();
    const ids = (await findDoseToAsk(db.client as never, elder as never, plus(nine, 1)))!.doseIds;
    await say('todavía no', ids);
    await runCheckDoses(db.client, plus(nine, 31));
    check('pospuesta y sin confirmar: igual avisa a la familia a los 30 min', db.rows('Alert').length === 1);
    await say('sí', ids, 0, 35);
    check('si la confirma después de la alerta queda TAKEN y no hay más alertas', db.rows('DoseEvent').every((x) => x.status === 'TAKEN') && (await (async () => { await runCheckDoses(db.client, plus(nine, 70)); return db.rows('Alert').length; })()) === 1);
  }

  // --- Recordatorios de Alexa (lógica pura) ---
  const meds = [{ schedule: ['09:00', '21:00'], active: true }, { schedule: ['09:00', '14:30'], active: true }, { schedule: ['07:00'], active: false }];
  check('recordatorios: horas únicas y ordenadas, sin medicinas inactivas', desiredTimes(meds).join() === '09:00,14:30,21:00');
  const T = reminderText('Doña Lupe');
  const stored = { '09:00': { token: 't9', name: 'Doña Lupe', text: T }, '07:00': { token: 't7', name: 'Doña Lupe', text: T }, '21:00': { token: 't21', name: 'Lupe', text: reminderText('Lupe') } };
  const plan = planReminderSync(['09:00', '14:30', '21:00'], stored, 'Doña Lupe');
  check('sync: crea las nuevas, borra las que ya no, recrea si cambió el nombre', plan.create.join() === '14:30,21:00' && plan.remove.map((x) => x.token).sort().join() === 't21,t7', JSON.stringify(plan));
  const same = planReminderSync(['09:00'], { '09:00': { token: 't9', name: 'Doña Lupe', text: T } }, 'Doña Lupe');
  check('sync: sin cambios no llama a la API', same.create.length === 0 && same.remove.length === 0);
  const old = planReminderSync(['09:00'], { '09:00': { token: 't9', name: 'Doña Lupe' } }, 'Doña Lupe');
  check('sync: un recordatorio con el texto viejo (de usted) se borra y se vuelve a crear', old.create.join() === '09:00' && old.remove.map((x) => x.token).join() === 't9', JSON.stringify(old));
  const req = buildReminderRequest('09:00', 'Doña Lupe', new Date('2026-12-08T16:00:00Z'));
  check('recordatorio: diario, hora local de CDMX, siguiente ocurrencia y texto con displayName', req.trigger.type === 'SCHEDULED_ABSOLUTE' && req.trigger.recurrence?.freq === 'DAILY' && req.trigger.timeZoneId === 'America/Mexico_City' && req.trigger.scheduledTime === '2026-12-09T09:00:00' && req.alertInfo.spokenInfo.content[0].text === 'Doña Lupe, es hora de tu pastilla. Di: Alexa, abre mi cuidadora' && req.alertInfo.spokenInfo.content[0].locale === 'es-MX', JSON.stringify(req));
  const later = buildReminderRequest('21:00', 'Doña Lupe', new Date('2026-12-08T16:00:00Z'));
  check('recordatorio: si la hora de hoy aún no llega, empieza hoy', later.trigger.scheduledTime === '2026-12-08T21:00:00');
  check('permiso de Alexa', REMINDERS_SCOPE === 'alexa::alerts:reminders:skill:readwrite' && plannedReminderTexts(['09:00'], 'X').length === 1);
}
