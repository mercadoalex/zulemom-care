/**
 * Tú o usted (shared/address.ts): cada frase que la persona oye o lee sale en la forma de su ajuste (Elder.address), sin
 * mezclar las dos. Las frases de usted de esta prueba son las que había antes de pasar todo a tú. Se llama desde logic-test.ts.
 */
import { addressOf, pick } from '../amplify/functions/shared/address';
import { decideReply, pillboxQuestionText, questionText, reaskText } from '../amplify/functions/shared/dose-confirm';
import { recallReply } from '../amplify/functions/shared/dose-recall';
import { helpQuestion, helpReply } from '../amplify/functions/shared/help';
import { buildReminderRequest, plannedReminderTexts, planReminderSync, reminderText } from '../amplify/functions/shared/reminders';
import { programLabel, startingText } from '../amplify/functions/shared/tv';
import { respond } from '../amplify/functions/voice-brain/logic';
import { cleanFields, ELDER_SPEC, saveElder } from '../amplify/functions/circle-write/logic';
import { elderChangeText } from '../amplify/functions/shared/changes';
import { hhmmMx, mxLocalToUtc } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

/** Formas de tú que NO deben salir cuando se le habla de usted. */
const TU = /\b(tu|tus|te|ti|contigo|puedes|quieres|tienes|necesitas|sientes|comiste|tomaste|hayas|dime|di|escucha|quédate|toca el)\b/i;
/** Formas de usted que NO deben salir cuando se le habla de tú. */
const USTED = /\b(usted|su|sus|diga|dígame|toque|quédese|se tomó|le toca|se siente|le duele|pida|llame|inténtelo|si quiere|si necesita)\b|(^|[.:?¿] ?)(Puede|Tiene) /i;

export async function addressTests(check: Check) {
  // --- El ajuste ---
  check('ajuste: sin ajuste o con otro valor, de tú; "USTED" de usted', addressOf(null) === 'TU' && addressOf({}) === 'TU' && addressOf({ address: 'TU' }) === 'TU' && addressOf({ address: 'x' }) === 'TU' && addressOf({ address: 'USTED' }) === 'USTED');
  check('ajuste: pick elige la forma', pick('TU')('a', 'b') === 'a' && pick('USTED')('a', 'b') === 'b');

  // --- Las frases de siempre, en las dos formas (usted = las de antes del cambio a tú) ---
  const losartan = [{ name: 'Losartán', purpose: 'la presión' }];
  const two = [{ name: 'Losartán' }, { name: 'Metformina' }];
  check('pregunta de la pastilla: tú', questionText('Doña Lupe', losartan, '09:00') === 'Doña Lupe, ¿ya te tomaste tu pastilla de la presión (Losartán)?' && questionText('Doña Lupe', two, '09:00') === 'Doña Lupe, ¿ya te tomaste tus pastillas de las 9: Losartán y Metformina?');
  check('pregunta de la pastilla: usted', questionText('Doña Lupe', losartan, '09:00', 'USTED') === 'Doña Lupe, ¿ya se tomó su pastilla de la presión (Losartán)?' && questionText('Doña Lupe', two, '09:00', 'USTED') === 'Doña Lupe, ¿ya tomó sus pastillas de las 9: Losartán y Metformina?');
  check('con pastillero: tú y usted', pillboxQuestionText('Zulemom', two, 'tarde', 'jueves') === 'Zulemom, es hora de tus pastillas de la tarde (Losartán y Metformina), en la cajita del jueves. ¿Ya te las tomaste?' && pillboxQuestionText('Zulemom', two, 'tarde', 'jueves', 'USTED') === 'Zulemom, es hora de sus pastillas de la tarde (Losartán y Metformina), en la cajita del jueves. ¿Ya se las tomó?' && pillboxQuestionText('Zulemom', [{ name: 'Losartán' }], 'tarde', 'jueves', 'USTED') === 'Zulemom, es hora de su pastilla de la tarde (Losartán), en la cajita del jueves. ¿Ya se la tomó?');
  check('volver a preguntar: usted', reaskText('Lupe', 'USTED') === 'Perdón, Lupe, no le entendí bien. ¿Ya se tomó su pastilla? Diga sí o no.' && reaskText('Lupe') === 'Perdón, Lupe, no te entendí bien. ¿Ya te tomaste tu pastilla? Di sí o no.');

  const nine = mxLocalToUtc('2026-12-08', '09:00');
  const base = { name: 'Lupe', medNames: ['Losartán'], scheduledAt: nine.toISOString(), now: new Date(nine.getTime() + 60_000), snoozeCount: 0, unclearCount: 0 };
  const dec = (answer: 'TAKEN' | 'REFUSED' | 'SNOOZE' | 'UNCLEAR', extra: Record<string, unknown> = {}) => decideReply({ ...base, answer, ...extra } as never).replyText;
  const outcomes = (address?: 'USTED') => [dec('TAKEN', { address }), dec('REFUSED', { address }), dec('SNOOZE', { address }), dec('SNOOZE', { snoozeCount: 2, address }), dec('UNCLEAR', { address }), dec('UNCLEAR', { unclearCount: 1, address })];
  check('respuestas a la pastilla: usted, como antes', dec('SNOOZE', { address: 'USTED' }) === 'Está bien, Lupe. Le recuerdo en 15 minutos.' && dec('TAKEN', { address: 'USTED' }) === 'Muy bien, Lupe. Ya anoté que se tomó Losartán.' && dec('REFUSED', { address: 'USTED' }) === 'Está bien, no pasa nada. Le aviso a su familia para que lo sepan.');
  check('respuestas a la pastilla: ninguna mezcla las formas', outcomes('USTED').every((t) => !TU.test(t)) && outcomes().every((t) => !USTED.test(t)), JSON.stringify([outcomes('USTED').filter((t) => TU.test(t)), outcomes().filter((t) => USTED.test(t))]));

  // --- Ayuda, recordatorios, tele ---
  check('Necesito ayuda: la pregunta y las respuestas, en las dos formas', helpQuestion() === '¿Qué necesitas? ¿Algo, como tu pomada o agua? ¿Te sientes mal? ¿O es urgente?' && helpQuestion('USTED') === '¿Qué necesita? ¿Algo, como su pomada o agua? ¿Se siente mal? ¿O es urgente?' && helpReply('ALGO', [], 'USTED') === 'Ya le avisé a su familia. Alguien le va a contestar pronto.' && helpReply('MAL', ['Rosa'], 'USTED') === 'Ya les avisé a Rosa y a su familia. Quédese tranquila. Si le duele el pecho o le falta el aire, dígamelo.' && helpReply('MAL', ['Rosa']) === 'Ya les avisé a Rosa y a tu familia. Quédate tranquila. Si te duele el pecho o te falta el aire, dímelo.');
  const helps = (a?: 'USTED') => [helpQuestion(a), helpReply('NADA', [], a), helpReply('ALGO', [], a), helpReply('ALGO', ['Rosa'], a), helpReply('MAL', [], a), helpReply('URGENTE', [], a)];
  check('Necesito ayuda: ninguna mezcla las formas', helps('USTED').every((t) => !TU.test(t)) && helps().every((t) => !USTED.test(t)), JSON.stringify([helps('USTED').filter((t) => TU.test(t)), helps().filter((t) => USTED.test(t))]));
  check('recordatorio de Alexa: tú y usted', reminderText('Doña Lupe') === 'Doña Lupe, es hora de tu pastilla. Di: Alexa, abre mi cuidadora' && reminderText('Doña Lupe', 'USTED') === 'Doña Lupe, es hora de su pastilla. Diga: Alexa, abre mi cuidadora' && buildReminderRequest('09:00', 'Doña Lupe', new Date('2026-12-08T16:00:00Z'), 'USTED').alertInfo.spokenInfo.content[0].text === 'Doña Lupe, es hora de su pastilla. Diga: Alexa, abre mi cuidadora' && plannedReminderTexts(['09:00'], 'X', 'USTED')[0].includes('Diga'));
  const stored = { '09:00': { token: 't9', name: 'Doña Lupe', text: reminderText('Doña Lupe') } };
  const same = planReminderSync(['09:00'], stored, 'Doña Lupe');
  const changed = planReminderSync(['09:00'], stored, 'Doña Lupe', 'USTED');
  check('recordatorios: si cambia el ajuste, se borra y se vuelve a crear el recordatorio', same.create.length === 0 && same.remove.length === 0 && changed.create.join() === '09:00' && changed.remove.map((x) => x.token).join() === 't9');
  check('tele: "tu novela" / "su novela"', programLabel('NOVELA') === 'tu novela' && programLabel('NOVELA', 'USTED') === 'su novela' && programLabel('NEWS', 'USTED') === 'las noticias' && startingText('NOVELA', 'USTED') === 'Ya va a empezar su novela' && startingText('NEWS') === 'Ya van a empezar las noticias');

  // --- Qué se tomó (memoria de tomas) ---
  const meds = [{ id: 'los', name: 'Losartán' }, { id: 'dio', name: 'Diosmina' }];
  const YMD = '2026-12-08';
  const at = (hhmm: string) => mxLocalToUtc(YMD, hhmm).toISOString();
  const doses = [
    { id: 'd1', medicationId: 'dio', scheduledAt: at('08:00'), status: 'TAKEN' as const, recordedAt: at('08:10'), recordedBy: 'm-rosa' },
    { id: 'd2', medicationId: 'dio', scheduledAt: at('12:00'), status: 'PENDING' as const },
    { id: 'd3', medicationId: 'dio', scheduledAt: at('20:00'), status: 'PENDING' as const },
    { id: 'd4', medicationId: 'los', scheduledAt: at('09:00'), status: 'TAKEN' as const, recordedBy: 'voz' },
  ];
  const now = mxLocalToUtc(YMD, '13:00');
  const rr = (u: string, a?: 'USTED') => recallReply(u, meds, doses as never, now, (id) => (id === 'm-rosa' ? 'Rosa' : undefined), a);
  check('"¿ya me tomé…?": usted, como antes', rr('¿ya me tomé la diosmina de las 8?', 'USTED') === 'Sí. Ya se tomó Diosmina de las 8 de la mañana. Quedó anotada a las 8 y 10 de la mañana. La anotó Rosa.' && rr('¿ya me tomé la diosmina de las 8 de la noche?', 'USTED') === 'Todavía no. Diosmina le toca a las 8 de la noche.' && rr('¿ya me tomé el losartán?', 'USTED').endsWith('Usted me lo dijo.') && rr('qué pastillas me he tomado hoy', 'USTED').includes('Hoy ya se tomó:') && rr('qué pastillas me he tomado hoy', 'USTED').includes('Le falta:'));
  const asks = ['¿ya me tomé la diosmina de las 8?', '¿me tomé la Diosmina de las 12?', '¿ya me tomé la diosmina de las 8 de la noche?', '¿me tomé la diosmina de las 3?', '¿ya me tomé el losartán?', 'qué pastillas me he tomado hoy', 'si ya me tomé la diosmina'];
  check('"¿ya me tomé…?": ninguna mezcla las formas', asks.every((q) => !TU.test(rr(q, 'USTED')) && !USTED.test(rr(q))), asks.filter((q) => TU.test(rr(q, 'USTED')) || USTED.test(rr(q))).join(' | '));

  // --- La voz completa (voiceBrain) de una persona de usted y de una de tú ---
  const F = ['fam-sub::fam'], C = ['care-sub::care'];
  const members = { familyMembers: F, caregiverMembers: C };
  const battery = ['¿qué pastilla me toca?', 'estoy aburrida', 'no hay nada que hacer', '¿qué hay hoy en la tele?', 'ya comí', 'necesito ayuda', 'me duele la cabeza', 'hola', 'quiero oír a mis nietas', '¿qué libro me recomendaron?', 'me gustó', 'estoy triste', 'necesito que me cambien', '¿qué hay de nuevo?', 'sigue con mi libro', 'bla bla bla'];
  const run = async (address: 'TU' | 'USTED' | undefined) => {
    const db = createFakeClient();
    const circle = db.seed('CareCircle', { name: 'Casa', ...members });
    const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', ...(address ? { address } : {}), ...members });
    const base = { careCircleId: circle.id as string, elderId: elder.id as string, ...members };
    const med = db.seed('Medication', { ...base, name: 'Losartán', schedule: [], active: true });
    db.seed('DoseEvent', { ...base, medicationId: med.id, scheduledAt: new Date(Date.now() + 5 * 3_600_000).toISOString(), status: 'PENDING' });
    db.seed('FamilyVoice', { ...base, title: 'x', recordedByName: 'Sofi', relationship: 'nieta', s3Key: 'family-voices/x.mp3', playCount: 0 });
    db.seed('BookSuggestion', { ...base, title: 'Cien años de soledad', suggestedByName: 'Alejandro', status: 'SUGGESTED', source: 'FREE' });
    db.seed('TvRoutine', { ...base, phrase: 'Alexa, quiero ver las noticias', category: 'NEWS', scheduledTime: hhmmMx(new Date(Date.now() + 20 * 60_000)), daysOfWeek: [], active: true });
    db.seed('TvRoutine', { ...base, phrase: 'Alexa, quiero ver mi novela', category: 'NOVELA', scheduledTime: hhmmMx(new Date(Date.now() + 25 * 60_000)), daysOfWeek: [], active: true });
    const out: string[] = [];
    for (const u of battery) {
      const r = await respond(db.client, { arguments: { elderId: elder.id, utterance: u, channel: 'web', locale: 'es-MX' }, identity: { sub: 'care-sub', username: 'care-user' }, info: { fieldName: 'voiceBrain' } } as never, { signAudioUrl: async (k) => k });
      out.push(r.replyText);
    }
    return out;
  };
  const usted = await run('USTED');
  const tu = await run('TU');
  const sinAjuste = await run(undefined);
  check('voz de usted: ninguna respuesta usa tú', usted.every((t) => !TU.test(t.replace(/Alexa, /g, ''))), JSON.stringify(usted.filter((t) => TU.test(t.replace(/Alexa, /g, '')))));
  check('voz de tú: ninguna respuesta usa usted', tu.every((t) => !USTED.test(t)), JSON.stringify(tu.filter((t) => USTED.test(t))));
  check('una persona sin ajuste se queda de tú (igual que de tú)', JSON.stringify(sinAjuste) === JSON.stringify(tu));
  check('las dos formas dicen distinto (y de usted no queda vacío)', usted.some((t, i) => t !== tu[i]) && usted.filter((t) => t.length > 0).length >= 12);

  // --- Quién lo cambia, y el historial ---
  check('el ajuste: solo "TU" o "USTED"', JSON.stringify(cleanFields(ELDER_SPEC, { address: 'USTED' })) === '{"address":"USTED"}' && !(() => { try { cleanFields(ELDER_SPEC, { address: 'vos' }); return true; } catch { return false; } })());
  const db = createFakeClient();
  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby';
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: [ADMIN, GABY], caregiverMembers: [] });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: [ADMIN, GABY], caregiverMembers: [] });
  db.seed('CareMember', { careCircleId: circle.id, familyMembers: [ADMIN, GABY], caregiverMembers: [], displayName: 'Alejandro', role: 'FAMILY', cognitoSub: 'ale-sub', active: true });
  const save = (sub: string, fields: unknown) => saveElder(db.client, { arguments: { elderId: elder.id, fields: JSON.stringify(fields) }, identity: { sub, username: sub }, info: { fieldName: 'saveElder' } } as never).then(() => 'ok', (e: Error) => e.message);
  check('el administrador cambia cómo se le habla', (await save('ale-sub', { address: 'USTED' })) === 'ok' && db.rows('Elder').find((e) => e.id === elder.id)!.address === 'USTED');
  check('otro familiar NO lo cambia', /administrador/.test(await save('gaby-sub', { address: 'TU' })) && db.rows('Elder').find((e) => e.id === elder.id)!.address === 'USTED');
  const log = db.rows('ChangeLog').at(-1);
  check('queda en el historial, en los dos idiomas', log?.text === 'cambió los datos de Zulemom: cómo se le habla (de tú o de usted)' && log?.textEn === "changed Zulemom's details: how she is addressed (tú or usted)" && elderChangeText('Zulemom', ['address'], null, 'en') === "changed Zulemom's details: how she is addressed (tú or usted)", JSON.stringify(log));
}
