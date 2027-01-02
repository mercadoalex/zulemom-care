/**
 * Pruebas de avisos a la familia: preferencias y horas de silencio, reporte diario, SMS de alertas
 * (filtro por severidad, límite de frecuencia, horas de silencio con excepción URGENT, texto con displayName).
 * Se llama desde logic-test.ts.
 */
import { saveNotificationPrefs } from '../amplify/functions/notification-prefs/logic';
import { inQuietHours, isE164, prefsFor, validatePrefs, type MemberLike, type PrefRow } from '../amplify/functions/shared/notify';
import { notifyAlert } from '../amplify/functions/alert-notifier/logic';
import { alertKind, gsmSafe, isRateLimited, rateKey, shouldSms, smsDecision, smsPhrase, smsText } from '../amplify/functions/shared/sms-alert';
import { runDailyReport } from '../amplify/functions/daily-report/logic';
import { buildReport, fallbackSummary, type ReportInput } from '../amplify/functions/shared/report';
import { renderEmail } from '../amplify/functions/shared/report-email';
import { createFakeClient } from './fake-data-client';
import { mxLocalToUtc } from '../amplify/functions/shared/time';

type Check = (name: string, ok: boolean, detail?: string) => void;
/** Un instante a una hora de CDMX de un día de diciembre de 2026 (UTC-6, sin horario de verano). */
export const cdmx = (hhmm: string, ymd = '2026-12-08') => mxLocalToUtc(ymd, hhmm);

export async function notificationTests(check: Check) {
  // --- Preferencias ---
  const gaby: MemberLike = { id: 'm-gaby', displayName: 'Gaby' };
  const own: PrefRow = { memberId: 'm-gaby', dailyEmail: true, smsAlerts: true, quietStart: '22:00', quietEnd: '07:00', updatedAt: '2026-12-01T00:00:00Z' };
  check('prefs: se leen las del miembro; sin registro todo apagado', prefsFor(gaby, [own]).dailyEmail && !prefsFor(gaby, []).dailyEmail && !prefsFor(gaby, [{ ...own, memberId: 'otro' }]).smsAlerts);
  check('prefs: gana el registro más reciente', prefsFor(gaby, [own, { ...own, dailyEmail: false, updatedAt: '2026-12-05T00:00:00Z' }]).dailyEmail === false);
  check('prefs: horas de silencio incompletas se ignoran; validación', prefsFor(gaby, [{ ...own, quietEnd: null }]).quietStart === null && !!validatePrefs({ quietStart: '22:00' }) && validatePrefs({ quietStart: '22:00', quietEnd: '07:00' }) === null && !!validatePrefs({ quietStart: '25:00', quietEnd: '07:00' }));

  // saveNotificationPrefs: quién puede guardar (la familia a cualquiera; cada quien las suyas; nadie más)
  const db = createFakeClient();
  const F = ['fam-sub::fam'], C = ['care-sub::care'];
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: F, caregiverMembers: C });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const rosaM = db.seed('CareMember', { ...base, displayName: 'Rosa', role: 'CAREGIVER', email: 'rosa@x.mx', phoneE164: '+525599887766', cognitoSub: 'care-sub', active: true });
  const gabyM = db.seed('CareMember', { ...base, displayName: 'Gaby', role: 'FAMILY', email: 'gaby@x.mx', phoneE164: '+525544332211', cognitoSub: 'fam-sub', active: true });
  const sinTel = db.seed('CareMember', { ...base, displayName: 'Paco', role: 'FAMILY', email: 'paco@x.mx', cognitoSub: 'paco-sub', active: true });
  const save = (memberId: string, identity: unknown, over: Record<string, unknown> = {}) =>
    saveNotificationPrefs(db.client, { arguments: { memberId, dailyEmail: true, smsAlerts: true, quietStart: null, quietEnd: null, ...over }, identity, info: { fieldName: 'saveNotificationPrefs' } } as never).then(() => 'ok', (e: Error) => e.message);
  const asCare = { sub: 'care-sub', username: 'care' }, asFam = { sub: 'fam-sub', username: 'fam' };
  check('saveNotificationPrefs: la cuidadora guarda las suyas', (await save(rosaM.id as string, asCare)) === 'ok' && db.rows('NotificationPreference').length === 1);
  check('saveNotificationPrefs: la cuidadora NO puede cambiar las de otro miembro', (await save(gabyM.id as string, asCare)) === 'No autorizado' && db.rows('NotificationPreference').length === 1);
  check('saveNotificationPrefs: la familia cambia las de la cuidadora (actualiza, no duplica)', (await save(rosaM.id as string, asFam, { smsAlerts: false })) === 'ok' && db.rows('NotificationPreference').length === 1 && db.rows('NotificationPreference')[0].smsAlerts === false);
  check('saveNotificationPrefs: un extraño no puede', (await save(gabyM.id as string, { sub: 'x', username: 'x' })) === 'No autorizado');
  check('saveNotificationPrefs: SMS exige teléfono E.164; horas de silencio completas', /teléfono/.test(await save(sinTel.id as string, asFam)) && /silencio/.test(await save(gabyM.id as string, asFam, { quietStart: '22:00' })));
  check('teléfono E.164', isE164('+525512345678') && !isE164('5512345678') && !isE164('+52 55 1234 5678') && !isE164(null));

  // --- Horas de silencio (CDMX), cruzando medianoche ---
  const q = { quietStart: '22:00', quietEnd: '07:00' };
  check('silencio 22:00-07:00: 23:30, 00:00 y 06:59 sí', inQuietHours(q, cdmx('23:30')) && inQuietHours(q, cdmx('00:00')) && inQuietHours(q, cdmx('06:59')));
  check('silencio 22:00-07:00: 07:00 (fin exclusivo), 14:32 y 21:59 no; 22:00 sí', !inQuietHours(q, cdmx('07:00')) && !inQuietHours(q, cdmx('14:32')) && !inQuietHours(q, cdmx('21:59')) && inQuietHours(q, cdmx('22:00')));
  check('silencio en el mismo día (13:00-15:00) y sin horas', inQuietHours({ quietStart: '13:00', quietEnd: '15:00' }, cdmx('14:00')) && !inQuietHours({ quietStart: '13:00', quietEnd: '15:00' }, cdmx('15:00')) && !inQuietHours({ quietStart: null, quietEnd: null }, cdmx('03:00')) && !inQuietHours({ quietStart: '08:00', quietEnd: '08:00' }, cdmx('08:00')));
  // 03:00 UTC del 9 de diciembre = 21:00 del 8 en CDMX: usa la hora de CDMX, no la UTC.
  check('silencio usa la hora de CDMX, no UTC', !inQuietHours(q, new Date('2026-12-09T03:00:00Z')) && inQuietHours(q, new Date('2026-12-09T04:30:00Z')));

  await reportTests(check);
  await smsTests(check);
}

const YMD = '2026-12-08';
const at = (hhmm: string) => cdmx(hhmm, YMD).toISOString();
const NAME = 'Mamá Lupe'; // displayName de prueba: ningún texto debe traer "Zulemom" a mano

function sampleInput(over: Partial<ReportInput> = {}): ReportInput {
  return {
    elder: { name: 'Guadalupe', displayName: NAME },
    ymd: YMD,
    members: new Map([['m-rosa', 'Rosa'], ['m-gaby', 'Gaby']]),
    medications: [{ id: 'med-1', name: 'Losartán' }, { id: 'med-2', name: 'Metformina' }, { id: 'med-3', name: 'Vitamina D' }, { id: 'med-4', name: 'Atorvastatina' }],
    contacts: [{ id: 'c-1', name: 'Alejandro' }],
    doses: [
      { medicationId: 'med-1', scheduledAt: at('08:00'), status: 'TAKEN', recordedBy: 'm-rosa' },
      { medicationId: 'med-2', scheduledAt: at('14:00'), status: 'TAKEN', recordedBy: 'voz', snoozeCount: 1 },
      { medicationId: 'med-3', scheduledAt: at('09:00'), status: 'REFUSED', recordedBy: 'm-gaby' },
      { medicationId: 'med-4', scheduledAt: at('13:00'), status: 'MISSED' },
      { medicationId: 'med-4', scheduledAt: at('21:00'), status: 'PENDING', snoozeCount: 2 },
      { medicationId: 'med-1', scheduledAt: cdmx('08:00', '2026-12-07').toISOString(), status: 'TAKEN' }, // otro día: no cuenta
    ],
    logs: [
      { type: 'MEAL', rating: 'BIEN', mealMoment: 'DESAYUNO', text: 'avena con plátano', recordedBy: 'm-rosa', recordedAt: at('08:30'), createdAt: at('08:30') },
      { type: 'LIQUID', liquidType: 'AGUA', amount: 'VASO', recordedBy: 'm-rosa', recordedAt: at('10:00'), createdAt: at('10:00') },
      { type: 'LIQUID', liquidType: 'GLUCERNA', amount: 'LATA', recordedBy: 'm-rosa', recordedAt: at('11:00'), createdAt: at('11:00') },
      { type: 'LIQUID', liquidType: 'GLUCERNA', recordedBy: 'voz', recordedAt: at('16:00'), createdAt: at('16:00') },
      { type: 'WATER', note: 'Un vaso de agua.', createdAt: at('12:00') },
      { type: 'MOOD', moodValue: 'CONTENTA', text: 'Se rió con Rosa', recordedBy: 'm-gaby', recordedAt: at('12:30'), createdAt: at('12:30') },
      { type: 'MOOD', moodValue: 'DOLOR', painLocation: 'PECHO', painIntensity: 'MUCHO', recordedBy: 'm-rosa', recordedAt: at('14:32'), createdAt: at('14:32') },
      { type: 'MEAL', rating: 'MAL', mealMoment: 'COMIDA', createdAt: cdmx('13:00', '2026-12-07').toISOString() }, // ayer: no cuenta
    ],
    alerts: [
      { severity: 'URGENT', reason: `${NAME} tiene dolor en pecho (mucho).`, resolved: true, resolvedBy: 'm-gaby', createdAt: at('14:33') },
      { severity: 'DECISION', reason: `${NAME} no quiso tomar Vitamina D.`, resolved: false, createdAt: at('09:10') },
      { severity: 'INFO', reason: 'Llamada de un número desconocido.', resolved: true, createdAt: cdmx('10:00', '2026-12-05').toISOString() }, // vieja y resuelta: no sale
      { severity: 'DECISION', reason: 'Pendiente de antes', resolved: false, createdAt: cdmx('10:00', '2026-12-06').toISOString() }, // vieja sin resolver: sale
    ],
    listening: [
      { sourceType: 'FAMILY_VOICE', title: 'Mensaje de Sofi', startedAt: at('10:30'), durationSec: 40 },
      { sourceType: 'BOOK', title: 'Platero y yo', startedAt: at('17:00'), durationSec: 25 * 60 },
    ],
    calls: [
      { direction: 'IN', status: 'ANSWERED', contactId: 'c-1', startedAt: at('11:30'), durationSec: 360 },
      { direction: 'IN', status: 'MISSED', fromNumber: '+525599998888', startedAt: at('15:00'), durationSec: 0 },
    ],
    tvRoutines: [
      { phrase: 'Alexa, quiero ver las noticias', description: 'Prende la tele y pone el noticiero', scheduledTime: '07:30', daysOfWeek: [], active: true },
      { phrase: 'Alexa, la novela', scheduledTime: '19:00', daysOfWeek: [0], active: true }, // solo domingos: hoy es martes
    ],
    ...over,
  };
}

async function reportTests(check: Check) {
  const r = buildReport(sampleInput());
  check('reporte: medicinas tomadas/rechazadas/sin registro/pendientes con quién las registró', r.doses.taken.length === 2 && r.doses.taken[0].by === 'Rosa' && r.doses.taken[1].by === `${NAME} (por voz)` && r.doses.refused[0].by === 'Gaby' && r.doses.missed.length === 1 && r.doses.pending.length === 1 && r.doses.total === 5, JSON.stringify(r.doses));
  check('reporte: pospuestas ("todavía no") aparte', r.doses.snoozed.length === 2 && r.doses.snoozed.some((d) => d.med === 'Metformina' && d.snoozes === 1));
  check('reporte: comida con calificación y texto; los registros de ayer no cuentan', r.meals.length === 1 && r.meals[0].moment === 'Desayuno' && r.meals[0].rating === 'Bien' && r.meals[0].text === 'avena con plátano' && r.meals[0].by === 'Rosa');
  check('reporte: líquidos con la Glucerna aparte (2 Glucerna, 2 otros; el registro viejo WATER cuenta)', r.liquids.total === 4 && r.liquids.glucerna === 2 && r.liquids.other === 2, JSON.stringify(r.liquids));
  check('reporte: ánimo y dolor por separado (dolor de pecho, mucho)', r.moods.length === 1 && r.moods[0].label === 'Contenta' && r.pains.length === 1 && r.pains[0].where === 'pecho' && r.pains[0].intensity === 'mucho' && r.pains[0].time === '14:32');
  check('reporte: alertas del día con resuelta/sin resolver y las viejas sin resolver', r.alerts.length === 3 && r.alerts.find((a) => a.severity === 'URGENT')?.resolved === true && r.alerts.find((a) => a.severity === 'URGENT')?.resolvedBy === 'Gaby' && r.alerts.filter((a) => !a.resolved).length === 2 && r.alerts.filter((a) => a.earlier).length === 1);
  check('reporte: escucha (voces 1 min, libros 25 min, total 26)', r.listening.familyVoiceMin === 1 && r.listening.bookMin === 25 && r.listening.totalMin === 26);
  check('reporte: llamadas (contestada de Alejandro, perdida de número desconocido)', r.calls.total === 2 && r.calls.answered === 1 && r.calls.missed === 1 && r.calls.unknown === 1 && r.calls.lines[0].who === 'Alejandro' && /desconocido/.test(r.calls.lines[1].who));
  check('reporte: tele programada solo de hoy (martes)', r.tv.length === 1 && r.tv[0].time === '7:30');
  check('reporte: horas en CDMX (14:32 CDMX = 20:32 UTC)', at('14:32') === '2026-12-08T20:32:00.000Z' && r.pains[0].time === '14:32');

  const empty = buildReport(sampleInput({ doses: [], logs: [], alerts: [], listening: [], calls: [], tvRoutines: [] }));
  const emptyText = fallbackSummary(empty);
  check('reporte vacío: plantilla sin romperse', /no había medicinas/i.test(emptyText) && /ninguna comida/.test(emptyText) && /No se registraron líquidos/.test(emptyText));

  const text = fallbackSummary(r);
  check('resumen plantilla: empieza por lo que no está resuelto y usa el displayName', text.startsWith('Lo primero: hay 2 alertas') && text.includes(NAME) && !text.includes('Zulemom'), text.slice(0, 120));
  check('resumen plantilla: Glucerna y dolor', /2 de ellas Glucerna/.test(text) && /dolor: pecho \(mucho\)/.test(text), text);
  const mail = renderEmail(r, { summary: text, recipientName: 'Gaby', appUrl: 'https://app.example.mx' });
  check('correo: asunto con displayName y fecha larga en español', mail.subject === `Resumen del día de ${NAME}: martes, 8 de diciembre de 2026`, mail.subject);
  check('correo: HTML accesible (lang es, h1/h2, listas, enlace con texto, sin imágenes) y texto plano equivalente', /<html lang="es">/.test(mail.html) && /<h1[ >]/.test(mail.html) && /<h2[ >]/.test(mail.html) && /<ul/.test(mail.html) && /<a href="https:\/\/app.example.mx"[^>]*>Abrir la app/.test(mail.html) && !/<img/.test(mail.html) && /Hola Gaby,/.test(mail.text) && mail.text.includes('Glucerna: 2') && mail.text.includes('SIN RESOLVER'));
  const xss = renderEmail(buildReport(sampleInput({ alerts: [{ severity: 'INFO', reason: '<script>alert(1)</script>', createdAt: at('10:00') }] })), { summary: 'x', recipientName: 'A&B' });
  // nosemgrep: unknown-value-with-script-tag -- la prueba comprueba que <script> sale escapado en el correo.
  check('correo: escapa HTML', !xss.html.includes('<script>') && xss.html.includes('&lt;script&gt;') && xss.html.includes('A&amp;B'));

  // --- Reporte y correo en inglés: lo que arma la app no trae español; lo que escribió la familia se queda tal cual.
  const rEn = buildReport(sampleInput({ lang: 'en' }));
  const sumEn = fallbackSummary(rEn);
  const emailEn = renderEmail(rEn, { summary: sumEn, recipientName: 'Gaby', appUrl: 'https://app.test' });
  const SPAN = /\b(el|la|los|las|del|para|con|sin|por|que|una|medicinas?|registr[oó]|Resumen|Hola|Alertas|Comidas|Líquidos|Llamadas|Escucha|Ánimo|Dolor|Aseo|Compañía|tomó|quiso|hoy|llamada|programadas?)\b/;
  const own = [sumEn, emailEn.subject, emailEn.text.split('\n').filter((l) => !/^[-]/.test(l)).join('\n')].join('\n');
  check('correo en inglés: asunto, saludo, títulos y resumen sin español', emailEn.subject.startsWith(`${NAME}'s day summary: `), emailEn.subject);
  check('correo en inglés: el resumen de plantilla y los títulos no traen palabras en español', !SPAN.test(own), own.match(SPAN)?.[0]);
  check('correo en inglés: html con lang="en" y enlace en inglés', /<html lang="en">/.test(emailEn.html) && /Open the app to see the details/.test(emailEn.html) && /Hello Gaby,/.test(emailEn.text));
  check('correo en inglés: la persona, las medicinas y las razones de los avisos se quedan como se escribieron', emailEn.text.includes('Metformina') && emailEn.text.includes(NAME));
  const rEs = buildReport(sampleInput());
  check('correo: el español sigue igual (lang es o sin lang)', JSON.stringify(buildReport(sampleInput({ lang: 'es' }))) === JSON.stringify(rEs) && renderEmail(rEs, { summary: 'x', recipientName: 'A' }).subject.startsWith('Resumen del día de '));

  // --- runDailyReport de punta a punta (cliente en memoria)
  const world = () => {
    const db = createFakeClient();
    const F = ['fam-sub::fam'], C = ['care-sub::care'];
    const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: F, caregiverMembers: C });
    const base = { careCircleId: circle.id as string, familyMembers: F, caregiverMembers: C };
    const elder = db.seed('Elder', { ...base, name: 'Guadalupe', displayName: NAME });
    const mk = (displayName: string, email: string | null) => db.seed('CareMember', { ...base, displayName, role: 'FAMILY', email, phoneE164: '+525512345678', active: true });
    const alejandro = mk('Alejandro', 'alejandro@x.mx'), gaby = mk('Gaby', 'gaby@x.mx'), paco = mk('Paco', 'paco@x.mx'), sinCorreo = mk('Tía', null);
    const pref = (m: { id: unknown }, dailyEmail: boolean) => db.seed('NotificationPreference', { ...base, memberId: m.id as string, dailyEmail, smsAlerts: false });
    pref(alejandro, true); pref(gaby, true); pref(paco, false); pref(sinCorreo, true);
    db.seed('CareLog', { ...base, elderId: elder.id as string, type: 'LIQUID', liquidType: 'GLUCERNA', recordedAt: new Date().toISOString(), createdAt: new Date().toISOString() });
    return { db, elder, base, gaby };
  };
  const now = new Date();
  {
    // Cada quien recibe el correo en su idioma; el español queda para quien no eligió; DailySummary siempre en español.
    const { db } = world();
    const gabyId = (db.rows('CareMember').find((m) => m.displayName === 'Gaby') as { id: string }).id;
    const gabyPref = db.rows('NotificationPreference').find((p) => p.memberId === gabyId)!;
    await (db.client as never as { models: { NotificationPreference: { update: (x: object) => Promise<unknown> } } }).models.NotificationPreference.update({ id: gabyPref.id, language: 'en' });
    const sent: { to: string; subject: string; text: string; html: string }[] = [];
    const langs: string[] = [];
    await runDailyReport(db.client, { now, sendEmail: async (m) => void sent.push(m), summarize: async (a) => { langs.push(a.lang); return a.lang === 'en' ? 'A calm day for her.' : 'Un día tranquilo.'; } });
    const ale = sent.find((m) => m.to === 'alejandro@x.mx')!, gaby = sent.find((m) => m.to === 'gaby@x.mx')!;
    check('daily-report por idioma: Alejandro (sin elegir) recibe español y Gaby (en) recibe inglés', /^Resumen del día/.test(ale.subject) && ale.text.includes('Un día tranquilo.') && /day summary/.test(gaby.subject) && gaby.text.includes('A calm day for her.') && /<html lang="en">/.test(gaby.html), `${ale.subject} | ${gaby.subject}`);
    check('daily-report por idioma: el resumen con IA se pide una vez por idioma', langs.sort().join() === 'en,es', langs.join());
    check('daily-report por idioma: DailySummary se guarda en español', db.rows('DailySummary').length === 1 && /Un día tranquilo/.test(String(db.rows('DailySummary')[0].text)) && !/A calm day/.test(String(db.rows('DailySummary')[0].text)));
    const asked: string[] = [];
    const w2 = world();
    await runDailyReport(w2.db.client, { now, sendEmail: async () => undefined, summarize: async (a) => { asked.push(a.lang); return 'x'; } });
    check('daily-report por idioma: si nadie pide inglés, no se arma ni se pide el resumen en inglés', asked.join() === 'es', asked.join());

    const save = (language?: string | null) =>
      saveNotificationPrefs(db.client, { arguments: { memberId: gabyId, dailyEmail: true, smsAlerts: false, quietStart: null, quietEnd: null, ...(language === undefined ? {} : { language }) }, identity: { sub: 'fam-sub', username: 'fam' }, fieldName: 'saveNotificationPrefs' } as never).then(() => 'ok', (e: Error) => e.message);
    check('prefs: un idioma que no es español ni inglés se rechaza', /español o inglés/.test(await save('fr')));
    check('prefs: guardar sin idioma conserva el que tenía; con idioma lo cambia', (await save()) === 'ok' && db.rows('NotificationPreference').find((p) => p.memberId === gabyId)?.language === 'en' && (await save('es')) === 'ok' && db.rows('NotificationPreference').find((p) => p.memberId === gabyId)?.language === 'es');
  }
  {
    const { db, elder } = world();
    const sent: { to: string; subject: string; text: string }[] = [];
    const res = await runDailyReport(db.client, { now, sendEmail: async (m) => void sent.push(m), summarize: async () => 'Resumen con IA: un buen día.' });
    const saved = db.rows('DailySummary');
    check('daily-report: envía solo a quien tiene dailyEmail y correo (Alejandro y Gaby; no Paco ni la tía sin correo)', sent.map((m) => m.to).sort().join() === 'alejandro@x.mx,gaby@x.mx' && res.emailsSent === 2, JSON.stringify(sent.map((m) => m.to)));
    check('daily-report: usa el texto de IA cuando está disponible', res.aiUsed === 1 && sent[0].text.includes('Resumen con IA: un buen día.') && sent[0].text.startsWith('Hola Alejandro,'));
    check('daily-report: guarda el texto en DailySummary (una fila por día, sin duplicar al repetir)', saved.length === 1 && saved[0].elderId === elder.id && String(saved[0].text).includes('Resumen con IA'));
    await runDailyReport(db.client, { now, sendEmail: async () => undefined, summarize: async () => 'Otro texto' });
    check('daily-report: repetir el día actualiza DailySummary', db.rows('DailySummary').length === 1 && String(db.rows('DailySummary')[0].text).includes('Otro texto'));
    const logs = db.rows('NotificationLog');
    check('daily-report: registra cada correo (canal EMAIL, destino enmascarado)', logs.length === 4 && logs.every((l) => l.channel === 'EMAIL' && l.status === 'SENT' && String(l.to).includes('•••') && !String(l.to).includes('alejandro@')), JSON.stringify(logs.map((l) => l.to)));
  }
  {
    const { db } = world();
    const sent: string[] = [];
    const res = await runDailyReport(db.client, { now, sendEmail: async (m) => void sent.push(m.text), summarize: async () => { throw new Error('modelo no disponible'); } });
    check('daily-report: si la IA falla usa la plantilla y el correo SIEMPRE llega', res.templateUsed === 1 && res.emailsSent === 2 && sent.every((t) => t.includes(NAME) && /Glucerna/.test(t) && !t.includes('Zulemom')));
    const res2 = await runDailyReport(db.client, { now, sendEmail: async () => undefined, summarize: async () => '   ' });
    check('daily-report: un texto de IA vacío también cae a la plantilla', res2.templateUsed === 1 && res2.aiUsed === 0);
  }
  {
    const { db } = world();
    let n = 0;
    const res = await runDailyReport(db.client, { now, sendEmail: async () => { if (n++ === 0) throw new Error('SES: dirección no verificada'); } });
    const bad = db.rows('NotificationLog').filter((l) => l.status === 'FAILED');
    check('daily-report: un fallo de SES no detiene a los demás, no lanza y queda en el registro', res.emailsFailed === 1 && res.emailsSent === 1 && bad.length === 1 && /no verificada/.test(String(bad[0].detail)));
    const modeRes = await runDailyReport(db.client, { now, mode: 'SIMULATED', sendEmail: async () => undefined });
    check('daily-report: modo demo registra SIMULATED', modeRes.emailsSent === 2 && db.rows('NotificationLog').filter((l) => l.status === 'SIMULATED').length === 2);
  }
}

const APP = 'https://app.example.mx';
const GSM = /^[\x20-\x7e¿¡ñÑéÉ]*$/;

async function smsTests(check: Check) {
  // --- Severidad ---
  check('SMS: URGENT y DECISION sí; INFO nunca', shouldSms('URGENT') && shouldSms('DECISION') && !shouldSms('INFO') && !shouldSms(null) && !shouldSms(undefined));
  check('SMS: decisión por destinatario (INFO no; apagado no)', !smsDecision('INFO', { smsAlerts: true, quietStart: null, quietEnd: null }, cdmx('12:00')).send && !smsDecision('URGENT', { smsAlerts: false, quietStart: null, quietEnd: null }, cdmx('12:00')).send);
  const quiet = { smsAlerts: true, quietStart: '22:00', quietEnd: '07:00' };
  const dq = smsDecision('DECISION', quiet, cdmx('23:30'));
  check('SMS: DECISION en horas de silencio se salta; fuera de ellas sale', !dq.send && dq.reason === 'QUIET_HOURS' && smsDecision('DECISION', quiet, cdmx('14:00')).send);
  check('SMS: URGENT ignora las horas de silencio (23:30 y 03:00)', smsDecision('URGENT', quiet, cdmx('23:30')).send && smsDecision('URGENT', quiet, cdmx('03:00')).send);

  // --- Límite de frecuencia (función pura) ---
  const t0 = cdmx('14:32');
  const plus = (m: number) => new Date(t0.getTime() + m * 60_000);
  check('límite: 9 min sí limita, 10 min ya no, sin envíos previos no limita', isRateLimited([t0.toISOString()], plus(9)) && !isRateLimited([t0.toISOString()], plus(10)) && !isRateLimited([], plus(1)));
  check('tipos de alerta y clave de límite', alertKind('Mamá dice: "me duele mucho el pecho"') === 'DOLOR' && alertKind('Mamá pidió ayuda: "auxilio"') === 'AYUDA' && alertKind('Mamá no quiso tomar Metformina.') === 'DOSIS' && alertKind('Mamá no ha confirmado su pastilla de las 9') === 'DOSIS' && alertKind('Llamada de un número desconocido') === 'LLAMADA' && alertKind('Mamá dice: "me caí"') === 'CAIDA' && rateKey('URGENT', 'DOLOR') === 'URGENT:DOLOR');

  // --- Texto del mensaje ---
  const reason = `${NAME} tiene dolor en pecho (mucho) (registró Rosa).`;
  const text = smsText({ elder: { name: 'Guadalupe', displayName: NAME }, reason, createdAt: at('14:32'), appUrl: APP });
  check('texto SMS: "{name}: dolor de pecho reportado 14:32. Abra la app: URL" (hora CDMX, displayName, sin acentos GSM)', text === `Mama Lupe: dolor de pecho reportado 14:32. Abra la app: ${APP}`, text);
  check('texto SMS: nunca "Zulemom" a mano; usa name si no hay displayName', !text.includes('Zulemom') && smsText({ elder: { name: 'Doña Chela' }, reason, createdAt: at('09:05'), appUrl: APP }).startsWith('Doña Chela: dolor de pecho reportado 9:05.'));
  check('texto SMS: cabe en 160 caracteres y en GSM-7 aun con nombre larguísimo', smsText({ elder: { name: 'x', displayName: 'María de la Luz Esperanza Guadalupe de los Ángeles Mercado' }, reason, createdAt: at('14:32'), appUrl: APP }).length <= 160 && GSM.test(text) && GSM.test(gsmSafe('Atención: ¿qué pasó? “hola” — mamá…')));
  check('texto SMS: frases por tipo', smsPhrase('x dice: "me duele la cabeza"') === 'dolor de cabeza reportado' && /ayuda/.test(smsPhrase('x pidió ayuda')) && smsPhrase('x no quiso tomar Losartán.') === 'no quiso tomar una medicina' && smsPhrase('algo raro') === 'necesita su atención' && !text.includes('Rosa'));
  check('texto SMS: sin APP_URL no deja un enlace roto', smsText({ elder: { name: 'Lupe' }, reason, createdAt: at('14:32') }) === 'Lupe: dolor de pecho reportado 14:32. Abra la app.');

  // --- notifyAlert de punta a punta ---
  const world = () => {
    const db = createFakeClient();
    const F = ['fam-sub::fam'], C = ['care-sub::care'];
    const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: F, caregiverMembers: C });
    const base = { careCircleId: circle.id as string, familyMembers: F, caregiverMembers: C };
    const elder = db.seed('Elder', { ...base, name: 'Guadalupe', displayName: NAME });
    const other = db.seed('Elder', { ...base, name: 'Otra', displayName: 'Doña Otra' });
    const mk = (displayName: string, phoneE164: string | null, sms: boolean, quiet = false, active = true) => {
      const m = db.seed('CareMember', { ...base, displayName, role: 'FAMILY', email: `${displayName}@x.mx`, phoneE164, active });
      db.seed('NotificationPreference', { ...base, memberId: m.id as string, dailyEmail: false, smsAlerts: sms, quietStart: quiet ? '22:00' : null, quietEnd: quiet ? '07:00' : null });
      return m;
    };
    mk('Alejandro', '+525512345678', true);
    mk('Gaby', '+525544332211', true, true);
    mk('Paco', '+525566778899', false); // SMS apagado
    mk('Tía', '+525500000000', true, false, false); // inactiva
    mk('Sin teléfono', null, true);
    mk('Mal teléfono', '5512345678', true); // no es E.164
    const alert = (e: { id: unknown }, severity: string, reason: string, over: Record<string, unknown> = {}) =>
      db.seed('Alert', { ...base, elderId: e.id as string, severity, reason, resolved: false, createdAt: (over.createdAt as string) ?? new Date().toISOString(), ...over });
    const sms: { to: string; body: string }[] = [];
    const notify = (a: { id: unknown }, now: Date, sendSms = async (m: { to: string; body: string }) => void sms.push(m)) => notifyAlert(db.client, a.id as string, { sendSms, appUrl: APP, now });
    return { db, elder, other, alert, sms, notify };
  };
  const chest = (n: string) => `${n} tiene dolor en pecho (mucho).`;

  {
    const { db, elder, alert, sms, notify } = world();
    const info = alert(elder, 'INFO', `A ${NAME} le gustó un libro.`, { createdAt: t0.toISOString() });
    const r0 = await notify(info, t0);
    check('notifyAlert: INFO nunca va por SMS (ni se registra)', r0.outcome === 'IGNORED' && sms.length === 0 && db.rows('NotificationLog').length === 0);
    const urgent = alert(elder, 'URGENT', chest(NAME), { createdAt: t0.toISOString() });
    const r1 = await notify(urgent, t0);
    check('notifyAlert: URGENT va a quien tiene SMS activo y teléfono E.164 (Alejandro y Gaby; no Paco, la inactiva ni los sin teléfono válido)', r1.outcome === 'DONE' && sms.map((s) => s.to).sort().join() === '+525512345678,+525544332211', JSON.stringify(sms.map((s) => s.to)));
    check('notifyAlert: el SMS lleva el displayName y la hora CDMX', sms[0].body === `Mama Lupe: dolor de pecho reportado 14:32. Abra la app: ${APP}`, sms[0].body);
    check('notifyAlert: queda en el registro (canal SMS, destino enmascarado)', db.rows('NotificationLog').length === 2 && db.rows('NotificationLog').every((l) => l.channel === 'SMS' && l.status === 'SENT' && String(l.to).includes('•••') && l.alertId === urgent.id));

    // Límite: 1 SMS por tipo y persona mayor cada 10 min
    const again = alert(elder, 'URGENT', chest(NAME), { createdAt: plus(5).toISOString() });
    const r2 = await notify(again, plus(5));
    check('límite: el mismo tipo a los 5 min NO se envía (se registra como saltado)', r2.outcome === 'RATE_LIMITED' && sms.length === 2 && db.rows('NotificationLog').filter((l) => l.status === 'SKIPPED' && /minutos/.test(String(l.detail))).length === 2);
    const help = alert(elder, 'URGENT', `${NAME} pidió ayuda: "auxilio"`, { createdAt: plus(6).toISOString() });
    await notify(help, plus(6));
    check('límite: otro tipo de alerta (ayuda) sí se envía a los 6 min', sms.length === 4);
    const decision = alert(elder, 'DECISION', `${NAME} tiene dolor en cabeza.`, { createdAt: plus(7).toISOString() });
    await notify(decision, plus(7));
    check('límite: una DECISION de dolor no frena ni es frenada por la URGENT de dolor (la clave incluye la severidad)', sms.length === 6);
    const later = alert(elder, 'URGENT', chest(NAME), { createdAt: plus(11).toISOString() });
    const r3 = await notify(later, plus(11));
    check('límite: a los 11 min el mismo tipo vuelve a enviarse', r3.outcome === 'DONE' && sms.length === 8);
  }
  {
    const { elder, other, alert, sms, notify } = world();
    await notify(alert(elder, 'URGENT', chest(NAME), { createdAt: t0.toISOString() }), t0);
    await notify(alert(other, 'URGENT', chest('Doña Otra'), { createdAt: plus(1).toISOString() }), plus(1));
    check('límite: es por persona mayor (otra persona mayor no queda limitada)', sms.length === 4 && sms.some((s) => s.body.startsWith('Doña Otra:')));
  }
  {
    // Horas de silencio: 23:30 CDMX. Gaby (22:00-07:00) no recibe DECISION; Alejandro sí. URGENT llega a las dos.
    const night = cdmx('23:30');
    const { db, elder, alert, sms, notify } = world();
    const d = alert(elder, 'DECISION', `${NAME} no quiso tomar Metformina.`, { createdAt: night.toISOString() });
    const r = await notify(d, night);
    check('silencio: DECISION a las 23:30 solo llega a quien no tiene silencio; a Gaby se le registra como saltada', r.outcome === 'DONE' && sms.map((s) => s.to).join() === '+525512345678' && db.rows('NotificationLog').some((l) => l.memberName === 'Gaby' && l.status === 'SKIPPED' && /silencio/i.test(String(l.detail))));
    const u = alert(elder, 'URGENT', `${NAME} pidió ayuda: "auxilio"`, { createdAt: night.toISOString() });
    await notify(u, night);
    check('silencio: URGENT a las 23:30 SIEMPRE sale, también a Gaby', sms.filter((s) => s.to === '+525544332211').length === 1 && sms.length === 3);
  }
  {
    const { db, elder, alert, notify } = world();
    let n = 0;
    const r = await notify(alert(elder, 'URGENT', chest(NAME), { createdAt: t0.toISOString() }), t0, async () => { if (n++ === 0) throw new Error('Destino no verificado (sandbox)'); });
    check('fallo del proveedor: no lanza, los demás sí reciben y queda FAILED en el registro', r.outcome === 'DONE' && r.failed === 1 && r.sent === 1 && db.rows('NotificationLog').some((l) => l.status === 'FAILED' && /sandbox/.test(String(l.detail))));
    // Si TODOS fallan, no hubo ningún envío exitoso y el límite no se activa: el siguiente intento sí sale.
    const rAll = await notify(alert(elder, 'URGENT', `${NAME} pidió ayuda: "auxilio"`, { createdAt: plus(1).toISOString() }), plus(1), async () => { throw new Error('sin cobertura'); });
    const r2 = await notify(alert(elder, 'URGENT', `${NAME} pidió ayuda: "auxilio"`, { createdAt: plus(2).toISOString() }), plus(2));
    check('límite: los envíos fallidos no cuentan (solo los exitosos)', rAll.failed === 2 && r2.outcome === 'DONE' && r2.sent === 2);
    const resolved = alert(elder, 'URGENT', `${NAME} pidió ayuda: "auxilio"`, { resolved: true, createdAt: plus(3).toISOString() });
    check('alerta ya resuelta al llegar: se ignora', (await notify(resolved, plus(3))).outcome === 'IGNORED');
  }
}
