/**
 * Pruebas de LÓGICA de las Lambdas con un cliente de Data en memoria. No usa AWS ni LocalStack.
 * Ejecuta el código real de check-doses y voice-brain. NO valida AppSync, Cognito, autorización por
 * campo, IAM ni Bedrock/Polly: eso solo se prueba con scripts/smoke-sandbox.sh.
 * Uso: npx tsx scripts/logic-test.ts
 */
import { runCheckDoses } from '../amplify/functions/check-doses/logic';
import { respond } from '../amplify/functions/voice-brain/logic';
import { phoneBridge } from '../amplify/functions/phone-bridge/logic';
import { classifyCall } from '../amplify/functions/voice-brain/callIntent';
import { hhmmMx, longDateMx, mxDayBounds, mxLocalToUtc, mxNow } from '../amplify/functions/shared/time';
import { doseToItem, itemStatus, minutesFromIso, nowIndex, nowLabel, sortTimeline, tvToItem, type TimelineItem } from '../src/lib/timeline';
import { attributionLabel, canUndo } from '../src/lib/attribution';
import { logLabel, mealMomentFor, painSeverity, parseQuickLog } from '../amplify/functions/shared/quicklog';
import { createFakeClient } from './fake-data-client';
import { presignGet } from '../amplify/functions/shared/s3';
import { doseConfirmTests } from './dose-confirm-tests';
import { notificationTests } from './notification-tests';
import { vitalsTests } from './vitals-tests';
import { bedcareTests } from './bedcare-tests';
import { insightsTests } from './insights-tests';
import { inviteTests } from './invite-tests';
import { asrEvalTests } from './asr-eval-tests';
import { photoTests } from './photo-tests';
import { removeTests } from './remove-tests';
import { hygieneTests } from './hygiene-tests';
import { medicalReportTests } from './medical-report-tests';
import { coverageTests } from './coverage-tests';
import { doseRecallTests } from './dose-recall-tests';
import { newsTests } from './news-tests';
import { pastilleroTests } from './pastillero-tests';
import { helpTests } from './help-tests';
import { tabletTests } from './tablet-tests';
import { listViewTests } from './list-view-tests';
import { circleWriteTests } from './circle-write-tests';
import { changesTests } from './changes-tests';
import { deleteCircleTests } from './delete-circle-tests';
import { addressTests } from './address-tests';
import { i18nTests } from './i18n-tests';
import { permissionTests } from './permission-tests';
import { exportTests } from './export-tests';
import { badgeTests } from './badge-tests';
import { memberTests } from './member-tests';
import { medicationTests } from './medication-tests';
import { coverageWriteTests } from './coverage-write-tests';
import { bookTvTests } from './book-tv-tests';
import { mediaTests } from './media-tests';
import { backupTests } from './backup-tests';
import { phoneContactTests } from './phone-contact-tests';
import { elderTests } from './elder-tests';
import { memorialTests } from './memorial-tests';
import { speakTests } from './speak-tests';
import { audiobookTests } from './audiobook-tests';

// Firmar es un cálculo local con credenciales ficticias: sirve para comprobar la forma de la URL.
const deps = { signAudioUrl: (key: string) => presignGet('bucket-de-prueba', key) };

// Firmar una URL de S3 es un cálculo local: se usan credenciales ficticias para no tocar ninguna cuenta real.
process.env.AWS_ACCESS_KEY_ID = 'test';
process.env.AWS_SECRET_ACCESS_KEY = 'test';
process.env.AWS_REGION = 'us-east-1';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? `: ${detail}` : ''}`);
};

const F = 'fam-sub::fam-user';
const C = 'care-sub::care-user';
const members = { familyMembers: [F], caregiverMembers: [C] };
const asCaregiver = { sub: 'care-sub', username: 'care-user' };

function world() {
  const db = createFakeClient();
  const circle = db.seed('CareCircle', { name: 'Casa', ...members });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...members });
  return { db, circle, elder, base: { careCircleId: circle.id as string, ...members } };
}
const say = async (db: ReturnType<typeof createFakeClient>, elderId: string, utterance: string, identity: unknown = asCaregiver) =>
  respond(db.client, { arguments: { elderId, utterance, channel: 'web', locale: 'es-MX' }, identity, info: { fieldName: 'voiceBrain' } } as never, deps);

async function main() {
  // 1. Zona horaria: se guarda en UTC, se calcula y se muestra en America/Mexico_City
  check('19:00 CDMX = 01:00 UTC del día siguiente', mxLocalToUtc('2026-12-08', '19:00').toISOString() === '2026-12-09T01:00:00.000Z');
  check('08:30 CDMX en julio = 14:30 UTC (sin horario de verano)', mxLocalToUtc('2026-07-01', '08:30').toISOString() === '2026-07-01T14:30:00.000Z');
  check('El día local de CDMX empieza a las 06:00 UTC', mxDayBounds('2026-12-08').start.toISOString() === '2026-12-08T06:00:00.000Z');
  check('05:59 UTC todavía es el día anterior en CDMX', mxNow(new Date('2026-12-09T05:59:00Z')).ymd === '2026-12-08');
  check('hhmmMx(01:00 UTC) = 19:00', hhmmMx(new Date('2026-12-09T01:00:00Z')) === '19:00');
  // Fecha larga mostrada en /hoy: día, día de la semana y mes SIEMPRE en America/Mexico_City.
  check('longDateMx(9-dic-2026 12:00 CDMX) = "miércoles, 9 de diciembre de 2026" (día y día de la semana correctos)', longDateMx(new Date('2026-12-09T18:00:00Z')) === 'miércoles, 9 de diciembre de 2026', longDateMx(new Date('2026-12-09T18:00:00Z')));
  check('longDateMx(10-dic 05:59 UTC) sigue siendo el 9 de diciembre en CDMX (miércoles)', longDateMx(new Date('2026-12-10T05:59:00Z')) === 'miércoles, 9 de diciembre de 2026', longDateMx(new Date('2026-12-10T05:59:00Z')));
  check('longDateMx(10-dic 06:00 UTC) ya es "jueves, 10 de diciembre de 2026" en CDMX', longDateMx(new Date('2026-12-10T06:00:00Z')) === 'jueves, 10 de diciembre de 2026', longDateMx(new Date('2026-12-10T06:00:00Z')));
  check('mxNow(9-dic-2026 12:00 CDMX) dice weekday 3 (miércoles), no 4 (jueves)', mxNow(new Date('2026-12-09T18:00:00Z')).weekday === 3, String(mxNow(new Date('2026-12-09T18:00:00Z')).weekday));

  // 2. check-doses
  {
    const { db, elder, base } = world();
    const med = db.seed('Medication', { ...base, elderId: elder.id, name: 'Losartán', schedule: ['08:00', '20:00'], active: true, createdAt: '2026-12-08T13:00:00.000Z' });
    const now = new Date('2026-12-08T15:30:00Z'); // 09:30 en CDMX
    const r1 = await runCheckDoses(db.client, now);
    const doses = db.rows('DoseEvent').filter((d) => d.medicationId === med.id).sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)));
    check('check-doses crea 2 dosis a partir de 08:00 y 20:00 de CDMX', r1.created === 2 && doses.length === 2, JSON.stringify(r1));
    check('Las dosis quedan guardadas en UTC (14:00Z y 02:00Z del día siguiente)', doses[0]?.scheduledAt === '2026-12-08T14:00:00.000Z' && doses[1]?.scheduledAt === '2026-12-09T02:00:00.000Z', JSON.stringify(doses.map((d) => d.scheduledAt)));
    check('La dosis de las 08:00 (hace 90 min) pasa a MISSED y la de las 20:00 sigue PENDING', doses[0]?.status === 'MISSED' && doses[1]?.status === 'PENDING', JSON.stringify(doses.map((d) => d.status)));
    const alert = db.rows('Alert')[0];
    check('Se crea una Alert DECISION con la hora hablada en CDMX', alert?.severity === 'DECISION' && /las 8 de la mañana/.test(String(alert?.reason)), String(alert?.reason));
    check('La Alert hereda las listas de miembros', JSON.stringify(alert?.familyMembers) === JSON.stringify([F]) && JSON.stringify(alert?.caregiverMembers) === JSON.stringify([C]));
    const r2 = await runCheckDoses(db.client, now);
    check('Es idempotente: una segunda ejecución no duplica dosis ni alertas', r2.created === 0 && r2.missed === 0 && db.rows('Alert').length === 1, JSON.stringify(r2));
    db.seed('Medication', { ...base, elderId: elder.id, name: 'Nueva', schedule: ['08:00'], active: true, createdAt: '2026-12-08T15:00:00.000Z' });
    const r3 = await runCheckDoses(db.client, now);
    check('No inventa dosis anteriores a la creación de la medicina', r3.created === 0, JSON.stringify(r3));
  }

  // 3. voiceBrain: dosis y alarmas
  {
    const { db, elder, base } = world();
    const med = db.seed('Medication', { ...base, elderId: elder.id, name: 'Losartán', schedule: [], active: true });
    const dose = db.seed('DoseEvent', { ...base, elderId: elder.id, medicationId: med.id, scheduledAt: new Date(Date.now() + 10 * 60_000).toISOString(), status: 'PENDING' });
    const take = await say(db, elder.id as string, 'ya me tomé la pastilla');
    check('"ya me tomé la pastilla" => CONFIRM_DOSE y el DoseEvent queda TAKEN', take.intent === 'CONFIRM_DOSE' && db.rows('DoseEvent').find((d) => d.id === dose.id)?.status === 'TAKEN', take.replyText);
    const pain = await say(db, elder.id as string, 'me duele mucho el pecho');
    const urgent = db.rows('Alert').find((a) => a.severity === 'URGENT');
    check('"me duele mucho el pecho" => REPORT_SYMPTOM con Alert URGENT', pain.intent === 'REPORT_SYMPTOM' && !!urgent, pain.replyText);
    check('La Alert URGENT hereda las listas de miembros del Elder', JSON.stringify(urgent?.familyMembers) === JSON.stringify([F]));
    await say(db, elder.id as string, 'me duele la cabeza');
    check('Un síntoma común crea Alert DECISION (no URGENT)', db.rows('Alert').some((a) => a.severity === 'DECISION'));
    const helpQ = await say(db, elder.id as string, 'necesito ayuda');
    check('"necesito ayuda" primero pregunta qué necesita (sin crear alerta todavía)', helpQ.actions.some((x) => x.type === 'HELP_ASK') && db.rows('Alert').filter((a) => a.severity === 'URGENT').length === 1, helpQ.replyText);
    await say(db, elder.id as string, 'auxilio');
    check('"auxilio" es urgente de inmediato (a la familia y a la cuidadora de turno)', db.rows('Alert').filter((a) => a.severity === 'URGENT' && a.routeTo === 'TODOS').length === 2);
    await say(db, elder.id as string, 'no quiero tomar la pastilla');
    check('Rechazar la dosis crea Alert DECISION', db.rows('Alert').filter((a) => a.severity === 'DECISION').length === 2);
    let denied = false;
    try { await say(db, elder.id as string, 'ya comí', { sub: 'otro', username: 'intruso' }); } catch (e) { denied = /No autorizado/.test(String(e)); }
    check('Un usuario que no es miembro del círculo no puede usar voiceBrain', denied);
  }

  // 4. voiceBrain: hora hablada, tele, aburrimiento y tratamiento de tú
  {
    const { db, elder, base } = world();
    const med = db.seed('Medication', { ...base, elderId: elder.id, name: 'Losartán', schedule: [], active: true });
    db.seed('DoseEvent', { ...base, elderId: elder.id, medicationId: med.id, scheduledAt: '2999-01-01T01:00:00.000Z', status: 'PENDING' });
    const when = new Date(Date.now() + 5 * 3_600_000);
    db.rows('DoseEvent')[0]!.scheduledAt = when.toISOString();
    const st = await say(db, elder.id as string, '¿qué pastilla me toca?');
    check('ASK_STATUS dice la hora en lenguaje hablado de CDMX', /Te toca Losartán a la[s]? \d/.test(st.replyText), st.replyText);

    const soon = hhmmMx(new Date(Date.now() + 20 * 60_000));
    db.seed('FamilyVoice', { ...base, elderId: elder.id, title: 'x', recordedByName: 'Sofi', relationship: 'nieta', s3Key: 'family-voices/x.mp3', playCount: 0 });
    db.seed('TvRoutine', { ...base, elderId: elder.id, phrase: 'Alexa, quiero ver las noticias', category: 'NEWS', scheduledTime: soon, daysOfWeek: [], active: true });
    const b1 = await say(db, elder.id as string, 'estoy aburrida');
    check('BORED_SUGGEST 1: primero la voz de la familia sin escuchar', /Sofi te mandó un mensaje/.test(b1.replyText), b1.replyText);
    check('BORED_SUGGEST registra un CareLog MOOD "aburrida"', db.rows('CareLog').some((l) => l.type === 'MOOD' && l.value === 'aburrida'));
    const b2 = await say(db, elder.id as string, '¿qué hago?');
    check('BORED_SUGGEST 2: rota al programa de tele y termina con la frase exacta', /Puedes decir: Alexa, quiero ver las noticias/.test(b2.replyText), b2.replyText);
    const tv = await say(db, elder.id as string, '¿qué hay hoy en la tele?');
    check('ASK_TV_SCHEDULE responde con el programa de hoy', /Hoy tienes:/.test(tv.replyText), tv.replyText);

    const pv = await say(db, elder.id as string, 'quiero oír a Sofi');
    const play = pv.actions.find((a) => a.type === 'PLAY_AUDIO');
    check('PLAY_FAMILY_VOICE devuelve PLAY_AUDIO con URL HTTPS firmada, token fv: y suma playCount', !!play?.url?.startsWith('https://') && /^fv:/.test(play?.token ?? '') && db.rows('FamilyVoice')[0]?.playCount === 1, JSON.stringify(play));
    check('PLAY_FAMILY_VOICE registra un ListeningSession FAMILY_VOICE', db.rows('ListeningSession').some((l) => l.sourceType === 'FAMILY_VOICE'));
    const battery = ['ya me tomé la pastilla', '¿qué pastilla me toca?', 'estoy aburrida', 'no hay nada que hacer', '¿qué hay hoy en la tele?', 'ya comí', 'necesito ayuda', 'me duele la cabeza', 'hola', 'quiero oír a mis nietas', '¿qué libro me recomendaron?', 'me gustó'];
    const texts: string[] = [];
    for (const u of battery) texts.push((await say(db, elder.id as string, u)).replyText);
    const usted = texts.filter((t) => /\b(usted|su|sus|quiere|puede|diga|toque|tiene|se tomó)\b/i.test(t));
    check('Ninguna respuesta de la batería usa "usted" (todo va de tú)', usted.length === 0, JSON.stringify(usted));
  }

  // 4b. A Data error (for example, an authorization failure) must surface, not look like "nothing found"
  {
    const failing = { models: new Proxy({}, { get: () => new Proxy({}, { get: () => async () => ({ data: null, errors: [{ message: 'Not Authorized' }] }) }) }) } as never;
    let msg = '';
    try { await runCheckDoses(failing, new Date('2026-12-08T15:30:00Z')); } catch (e) { msg = String(e); }
    check('check-doses throws on a Data error instead of reporting 0 doses', /Data error \(Medication.list\): Not Authorized/.test(msg), msg);
    msg = '';
    try { await respond(failing, { elderId: 'x', utterance: 'ya comí', channel: 'alexa', locale: 'es-MX' }, deps); } catch (e) { msg = String(e); }
    check('voiceBrain throws on a Data error instead of "Persona no encontrada"', /Data error \(Elder.get\): Not Authorized/.test(msg), msg);
  }

  // 4c. Telephony bridge (resolveCaller / logCall)
  {
    const { db, elder, base } = world();
    db.seed('PhoneContact', { ...base, elderId: elder.id, name: 'Alejandro', relationship: 'hijo', phoneE164: '+525512345678', allowlisted: true });
    const call = (fieldName: string, args: object, identity: unknown = asCaregiver) =>
      phoneBridge(db.client, { arguments: { elderId: elder.id, ...args }, identity, info: { fieldName } } as never);
    const known = (await call('resolveCaller', { phone: '044 55 1234 5678' })) as { known: boolean; name: string; policy: string };
    check('resolveCaller recognizes Alejandro from a 044 mobile prefix', known.known && known.name === 'Alejandro' && known.policy === 'RING_TABLET');
    const unknown = (await call('resolveCaller', { phone: '5599999999' })) as { policy: string };
    check('resolveCaller marks an unknown number RING_TABLET_UNKNOWN', unknown.policy === 'RING_TABLET_UNKNOWN');
    db.rows('Elder')[0]!.phoneAllowlistOnly = true;
    const divert = (await call('resolveCaller', { phone: '5599999999' })) as { policy: string };
    check('With the allowlist on, an unknown number is DIVERTed', divert.policy === 'DIVERT');
    await call('logCall', { direction: 'IN', fromNumber: '5599999999', status: 'MISSED', durationSec: 0 });
    check('logCall from an unknown number creates a CallLog and an INFO alert', db.rows('CallLog').length === 1 && db.rows('Alert').some((a) => a.severity === 'INFO'));
    const bridge = (await call('resolveCaller', { phone: '5512345678' }, { resolverContext: { bridge: 'true' } })) as { known: boolean };
    check('The Asterisk bridge (Lambda authorizer context) is allowed', bridge.known);
    let denied = false;
    try { await call('resolveCaller', { phone: '5512345678' }, { sub: 'x', username: 'intruder' }); } catch (e) { denied = /No autorizado/.test(String(e)); }
    check('A Cognito user outside the circle is rejected', denied);
  }

  // 5. Llamadas
  check('"contesta" contesta', classifyCall('contesta', 'incoming_call') === 'ANSWER_CALL');
  check('"no quiero contestar" rechaza (el "no" gana)', classifyCall('no quiero contestar', 'incoming_call') === 'DECLINE_CALL');
  check('Una frase larga y ambigua no contesta', classifyCall('qué bonito día hace hoy en la mañana', 'incoming_call') === undefined);
  check('"cuelga" solo cuelga en una frase corta o con "la llamada"', classifyCall('cuelga', 'in_call') === 'HANG_UP' && classifyCall('dile que cuelgue el teléfono cuando termine', 'in_call') === undefined);

  // 6. Nombre parametrizado: el displayName del Elder (no "Zulemom" hardcodeado) aparece en TODO.
  {
    const db = createFakeClient();
    const circle = db.seed('CareCircle', { name: 'Casa', ...members });
    // name = nombre completo; displayName = cómo la app se dirige a ella.
    const lupe = db.seed('Elder', { careCircleId: circle.id, name: 'María Guadalupe', displayName: 'Doña Lupe', ...members });
    const base = { careCircleId: circle.id as string, elderId: lupe.id as string, ...members };
    const med = db.seed('Medication', { ...base, name: 'Losartán', schedule: [], active: true });
    db.seed('DoseEvent', { ...base, medicationId: med.id, scheduledAt: new Date(Date.now() + 10 * 60_000).toISOString(), status: 'PENDING' });
    db.seed('BookSuggestion', { ...base, title: 'Cien años de soledad', author: 'Gabriel García Márquez', description: 'La historia de los Buendía.', suggestedByName: 'Gaby', status: 'SUGGESTED', source: 'AUDIBLE', isCurrent: true });

    const take = await say(db, lupe.id as string, 'ya me tomé la pastilla');
    check('CONFIRM_DOSE la llama por su displayName ("Doña Lupe")', /Doña Lupe\./.test(take.replyText), take.replyText);
    const meal = await say(db, lupe.id as string, 'ya comí');
    check('LOG_MEAL la llama "Doña Lupe"', /Doña Lupe\./.test(meal.replyText), meal.replyText);
    const idle = await say(db, lupe.id as string, 'hola');
    check('SMALL_TALK la llama "Doña Lupe"', /Doña Lupe\./.test(idle.replyText), idle.replyText);
    await say(db, lupe.id as string, 'no quiero tomar la pastilla');
    const refusal = db.rows('Alert').find((a) => String(a.reason).includes('no quiso'));
    check('La Alert del rechazo dice "Doña Lupe", no "Zulemom" ni el nombre completo', /Doña Lupe no quiso/.test(String(refusal?.reason)), String(refusal?.reason));
    db.seed('DoseEvent', { ...base, medicationId: med.id, scheduledAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), status: 'PENDING' });
    await runCheckDoses(db.client);
    const missed = db.rows('Alert').find((a) => String(a.reason).includes('No se registró'));
    check('check-doses escribe "Doña Lupe" en la Alert de toma perdida', /de Doña Lupe/.test(String(missed?.reason)), String(missed?.reason));
    const book = await say(db, lupe.id as string, '¿qué libro me recomendaron?');
    check('ASK_BOOK_SUGGESTION dice el autor, la descripción corta y la frase de Audible', /Cien años de soledad de Gabriel García Márquez\./.test(book.replyText) && /La historia de los Buendía\./.test(book.replyText) && /Alexa, reproduce Cien años de soledad de Audible/.test(book.replyText), book.replyText);
    const play = await say(db, lupe.id as string, 'pon mi audiolibro');
    check('PLAY_AUDIOBOOK: pide el libro actual a la tableta, sin la palabra "Alexa" en lo que dice', play.intent === 'PLAY_AUDIOBOOK' && play.actions.some((a) => a.type === 'ALEXA_COMMAND' && a.detail === 'play' && a.title === 'Cien años de soledad') && !/alexa/i.test(play.replyText), JSON.stringify(play));
    const pause = await say(db, lupe.id as string, 'pausa el audiolibro');
    check('PAUSE_AUDIOBOOK: pide la pausa y tampoco dice "Alexa"', pause.intent === 'PAUSE_AUDIOBOOK' && pause.actions.some((a) => a.type === 'ALEXA_COMMAND' && a.detail === 'pause') && !/alexa/i.test(pause.replyText), JSON.stringify(pause));
    const viaEcho = await respond(db.client, { arguments: { elderId: lupe.id as string, utterance: 'pon mi audiolibro', channel: 'alexa', locale: 'es-MX' }, identity: asCaregiver, info: { fieldName: 'voiceBrain' } } as never, deps);
    check('PLAY_AUDIOBOOK por el Echo: no hay orden para la tableta; se le dice la frase', viaEcho.actions.length === 0 && /Alexa, reproduce Cien años de soledad de Audible/.test(viaEcho.replyText), viaEcho.replyText);
    const texts = [take.replyText, meal.replyText, idle.replyText, String(refusal?.reason), String(missed?.reason), book.replyText, ...db.rows('Alert').map((a) => String(a.reason))];
    check('Con displayName "Doña Lupe" NINGÚN texto de voz o alerta contiene "Zulemom"', texts.every((t) => !/zulemom/i.test(t)), JSON.stringify(texts.filter((t) => /zulemom/i.test(t))));
    // Sin displayName configurado, la app usa el campo `name` del Elder.
    db.rows('Elder')[0]!.displayName = undefined;
    const fallback = await say(db, lupe.id as string, 'ya me tomé la pastilla');
    check('Sin displayName, las respuestas usan el campo name ("María Guadalupe")', /María Guadalupe\./.test(fallback.replyText), fallback.replyText);
  }

  // 7. Timeline de /hoy: orden cronológico, línea de "ahora" y conversión a CDMX.
  {
    // Toma de 09:00 CDMX (15:00Z) y programa de TV a las 07:30; entran desordenados.
    const doseMorning = doseToItem({ id: 'd1', scheduledAt: '2026-12-09T15:00:00Z' }, { name: 'Losartán', dose: '50 mg' });
    const doseNight = doseToItem({ id: 'd2', scheduledAt: '2026-12-10T02:30:00Z' }, { name: 'Atorvastatina', dose: '20 mg' });
    const tvNews = tvToItem(
      { id: 't1', phrase: 'Alexa, quiero ver las noticias', description: 'Noticiero', scheduledTime: '07:30', daysOfWeek: [], active: true },
      '2026-12-09',
      3, // miércoles
    );
    const tvOtherDay = tvToItem(
      { id: 't2', phrase: 'Alexa, cine', scheduledTime: '21:00', daysOfWeek: [5], active: true }, // solo viernes
      '2026-12-09',
      3,
    );
    const tvInactive = tvToItem({ id: 't3', phrase: 'Alexa, música', scheduledTime: '12:00', daysOfWeek: [], active: false }, '2026-12-09', 3);
    const tvNoTime = tvToItem({ id: 't4', phrase: 'Alexa, tele', scheduledTime: null, daysOfWeek: [], active: true }, '2026-12-09', 3);
    check('tvToItem solo acepta rutinas activas, con hora y del día de hoy', tvNews !== null && tvOtherDay === null && tvInactive === null && tvNoTime === null);

    const tl = sortTimeline([doseNight, tvNews!, doseMorning]);
    check('buildTimeline/sortTimeline ordena de menor a mayor hora local', tl.map((i) => i.id).join(',') === 't1,d1,d2' && tl.map((i) => i.minutes).join(',') === '450,540,1230');
    // 09:00 CDMX = 15:00Z (UTC-6): la conversión de instante a minutos CDMX es la base del timeline.
    check('minutesFromIso convierte 15:00Z a 09:00 en America/Mexico_City (UTC-6)', minutesFromIso('2026-12-09T15:00:00Z') === 540 && minutesFromIso('2026-12-09T02:30:00Z') === 1230);

    // "Ahora" 08:15 CDMX: tras las noticias (07:30), antes del Losartán (09:00).
    const now = new Date('2026-12-09T14:15:00Z');
    check('nowIndex mete la línea de "ahora" entre el item pasado y el próximo', nowIndex(tl, now) === 1);
    check('nowIndex la mete al inicio (0) si aún no pasa nada', nowIndex(tl, new Date('2026-12-09T11:00:00Z')) === 0);
    check('nowIndex la mete al final si ya pasó todo', nowIndex(tl, new Date('2026-12-10T04:00:00Z')) === tl.length); // 22:00 CDMX
    check('nowLabel usa la hora de la casa ("Ahora 08:15")', nowLabel(now) === 'Ahora 08:15');

    // Estados (dosis a las 09:00 CDMX = 15:00Z; "ahora" se mueve alrededor).
    const dose9 = { kind: 'dose' as const, minutes: 540 };
    const tv9 = { kind: 'tv' as const, minutes: 540 };
    const at = (hhmm: string) => new Date(`2026-12-09T${String(Number(hhmm.slice(0, 2)) + 6).padStart(2, '0')}:${hhmm.slice(3)}:00Z`);
    const st = (i: typeof dose9, rec: string | undefined, hhmm: string) => itemStatus(i, rec, at(hhmm));
    check('estado: 31 min antes = gris Pendiente', st(dose9, 'PENDING', '08:29').key === 'gray' && st(dose9, 'PENDING', '08:29').label === 'Pendiente');
    check('estado: 30 min antes = amarillo Toca pronto', st(dose9, 'PENDING', '08:30').key === 'yellow' && st(dose9, undefined, '08:30').label === 'Toca pronto');
    check('estado: a la hora y hasta 30 min después = amarillo Toca ahora', st(dose9, 'PENDING', '09:00').label === 'Toca ahora' && st(dose9, 'PENDING', '09:30').key === 'yellow');
    check('estado: más de 30 min tarde sin registro = rojo No se hizo', st(dose9, 'PENDING', '09:31').key === 'red' && st(dose9, undefined, '09:31').label === 'No se hizo');
    check('estado: TAKEN = verde Hecho, aun antes de tiempo', st(dose9, 'TAKEN', '07:00').key === 'green' && st(dose9, 'TAKEN', '07:00').label === 'Hecho');
    check('estado: MISSED y REFUSED = rojo aunque sea temprano', st(dose9, 'MISSED', '08:50').key === 'red' && st(dose9, 'REFUSED', '08:00').key === 'red');
    check('estado: TV pasada de hora = verde; antes = gris o amarillo', st(tv9, undefined, '09:00').key === 'green' && st(tv9, undefined, '12:00').key === 'green' && st(tv9, undefined, '08:45').key === 'yellow' && st(tv9, undefined, '07:00').key === 'gray');
    check('estado: cada estado trae ícono y texto', ['PENDING', 'TAKEN', 'MISSED'].every((r) => { const s = st(dose9, r, '09:00'); return s.icon.length > 0 && s.label.length > 0; }));
  }

  {
    // Atribución y ventana de deshacer (10 min).
    const team = new Map([['m-gaby', 'Gaby'], ['m-rosa', 'Rosa']]);
    const at = '2026-12-09T15:15:00.000Z'; // 09:15 en CDMX (UTC-6)
    check('atribución: miembro + hora CDMX', attributionLabel('m-gaby', at, team, 'Doña Lupe') === 'Registrado por Gaby, 9:15', attributionLabel('m-gaby', at, team, 'Doña Lupe'));
    check('atribución: un id borrado del equipo no se muestra', attributionLabel('0478a478-3071-7080-df15-28ede54890e7', at, team, 'Doña Lupe') === 'Registrado por alguien que ya no está en el equipo, 9:15' && attributionLabel('0478a478-3071-7080-df15-28ede54890e7', at, team, 'Doña Lupe', 'en').includes('someone no longer on the team'));
    check('atribución: voz = "{persona} (por voz)"', attributionLabel('voz', at, team, 'Doña Lupe') === 'Registrado por Doña Lupe (por voz), 9:15');
    check('atribución: nombre viejo sin id se muestra tal cual; sin hora, solo nombre', attributionLabel('Rosa', at, team, 'X') === 'Registrado por Rosa, 9:15' && attributionLabel('m-rosa', null, team, 'X') === 'Registrado por Rosa');
    const rec = (min: number, by = 'm-gaby', status = 'TAKEN') => ({ status, recordedBy: by, recordedAt: new Date(Date.parse(at) - min * 60_000).toISOString() });
    const now = new Date(at);
    check('deshacer: a los 9 min, quien lo registró', canUndo(rec(9), 'm-gaby', now));
    check('deshacer: justo a los 10 min sí; a los 11 no', canUndo(rec(10), 'm-gaby', now) && !canUndo(rec(11), 'm-gaby', now));
    check('deshacer: otra persona, voz o sin sesión no pueden', !canUndo(rec(1), 'm-rosa', now) && !canUndo(rec(1, 'voz'), 'm-gaby', now) && !canUndo(rec(1), undefined, now));
    check('deshacer: solo TAKEN/REFUSED', !canUndo(rec(1, 'm-gaby', 'PENDING'), 'm-gaby', now) && canUndo(rec(1, 'm-gaby', 'REFUSED'), 'm-gaby', now));
  }

  {
    // Registro rápido: severidad de dolor, momento de comida, etiquetas y frases de voz.
    check('dolor de pecho => URGENT', painSeverity({ location: 'PECHO' }) === 'URGENT');
    check('dolor con intensidad Mucho => URGENT', painSeverity({ location: 'CABEZA', intensity: 'MUCHO' }) === 'URGENT');
    check('dolor de cabeza/otro => DECISION', painSeverity({ location: 'CABEZA', intensity: 'POCO' }) === 'DECISION' && painSeverity({ location: 'OTRO', text: 'en el dedo' }) === 'DECISION');
    check('dolor "Otro" que dice pecho en el texto => URGENT (misma regla que voz)', painSeverity({ location: 'OTRO', text: 'dolor en el pecho' }) === 'URGENT');
    const m = (h: number, min = 0) => mealMomentFor(h * 60 + min);
    check('momento de comida por hora CDMX', m(5) === 'DESAYUNO' && m(10, 59) === 'DESAYUNO' && m(11) === 'COMIDA' && m(16, 59) === 'COMIDA' && m(17) === 'CENA' && m(20, 59) === 'CENA' && m(21) === 'COLACION' && m(2) === 'COLACION');
    check('etiqueta: comida con texto', logLabel({ type: 'MEAL', rating: 'BIEN', mealMoment: 'COMIDA', text: 'sopa y arroz' }) === 'Comida: Bien — sopa y arroz', logLabel({ type: 'MEAL', rating: 'BIEN', mealMoment: 'COMIDA', text: 'sopa y arroz' }));
    check('etiqueta: desayuno sin texto, No comió', logLabel({ type: 'MEAL', rating: 'NO_COMIO', mealMoment: 'DESAYUNO' }) === 'Desayuno: No comió');
    check('etiqueta: Glucerna con cantidad; Otro usa el texto', logLabel({ type: 'LIQUID', liquidType: 'GLUCERNA', amount: 'LATA' }) === 'Líquido: Glucerna, 1 lata/botella' && logLabel({ type: 'LIQUID', liquidType: 'OTRO', text: 'atole' }) === 'Líquido: atole');
    check('etiqueta: ánimo y dolor', logLabel({ type: 'MOOD', moodValue: 'TRISTE' }) === 'Ánimo: Triste' && logLabel({ type: 'MOOD', moodValue: 'DOLOR', painLocation: 'PECHO', painIntensity: 'MUCHO' }) === 'Ánimo: Con dolor (Pecho, mucho)');
    check('etiqueta: registros viejos', logLabel({ type: 'WATER', note: 'Un vaso de agua.' }) === 'Agua: Un vaso de agua.' && logLabel({ type: 'MEAL', value: 'yes', note: 'Comió' }) === 'Comida: Comió');
    check('voz: "ya comí bien"', JSON.stringify([parseQuickLog('ya comí bien', 13 * 60)?.type, parseQuickLog('ya comí bien', 13 * 60)?.rating, parseQuickLog('ya comí bien', 13 * 60)?.mealMoment]) === '["MEAL","BIEN","COMIDA"]');
    check('voz: "me tomé una Glucerna"', parseQuickLog('me tomé una Glucerna')?.liquidType === 'GLUCERNA');
    check('voz: "estoy triste" y "me duele la cabeza"', parseQuickLog('estoy triste')?.moodValue === 'TRISTE' && parseQuickLog('me duele la cabeza')?.painLocation === 'CABEZA');
    const { db, elder } = world();
    await say(db, elder.id as string, 'me tomé una Glucerna');
    await say(db, elder.id as string, 'estoy triste');
    await say(db, elder.id as string, 'ya comí bien');
    await say(db, elder.id as string, 'me duele la cabeza');
    const logs = db.rows('CareLog');
    check('voz: se guardan LIQUID/GLUCERNA, MOOD/TRISTE, MEAL/BIEN y dolor de cabeza con recordedBy "voz"',
      logs.some((l) => l.type === 'LIQUID' && l.liquidType === 'GLUCERNA') && logs.some((l) => l.moodValue === 'TRISTE') && logs.some((l) => l.type === 'MEAL' && l.rating === 'BIEN') && logs.some((l) => l.painLocation === 'CABEZA') && logs.every((l) => l.recordedBy === 'voz'), JSON.stringify(logs));
  }

  // 8. Confirmación de medicinas por voz
  await doseConfirmTests(check, deps);

  // 9. Avisos a la familia: preferencias, reporte diario y SMS
  await notificationTests(check);
  await inviteTests(check);
  asrEvalTests(check);
  await photoTests(check);
  await removeTests(check);
  await hygieneTests(check);
  medicalReportTests(check);
  await coverageTests(check);
  await doseRecallTests(check);
  await newsTests(check);
  await pastilleroTests(check);
  await helpTests(check);
  listViewTests(check);
  await circleWriteTests(check);
  await changesTests(check);
  await deleteCircleTests(check);
  await addressTests(check);
  i18nTests(check);
  permissionTests(check);
  exportTests(check);
  badgeTests(check);
  await memberTests(check);
  await medicationTests(check);
  await phoneContactTests(check);
  await mediaTests(check);
  await bookTvTests(check);
  await coverageWriteTests(check);
  await backupTests(check);
  await elderTests(check);
  await memorialTests(check);
  await speakTests(check);
  await audiobookTests(check);
  await tabletTests(check);

  // Presión, pulso y peso
  vitalsTests(check);

  // Cuidados en cama y compañía
  await bedcareTests(check);

  // Análisis de hábitos, baño y señales
  insightsTests(check);

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  console.log('Alcance: lógica de las Lambdas con datos en memoria. NO valida AppSync, Cognito, autorización por campo, IAM, Bedrock ni Polly.');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
