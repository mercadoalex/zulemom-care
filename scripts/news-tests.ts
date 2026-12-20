/**
 * Noticias para Zulemom (FamilyNews): qué vale cada día, cumpleaños cada año, el texto, la regla de las 11:30, decirlas
 * una vez al día y repetirlas si pregunta. Se llama desde logic-test.ts.
 */
import { classify } from '../amplify/functions/voice-brain/classify';
import { respond } from '../amplify/functions/voice-brain/logic';
import { appliesOn, birthdayText, newsOn, newsSpeech, newsTime } from '../amplify/functions/shared/news';
import { mxLocalToUtc } from '../amplify/functions/shared/time';
import { saveNews } from '../amplify/functions/circle-write/logic';
import { validateNews } from '../amplify/functions/shared/news-validation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;
const YMD = '2026-12-16';

export async function newsTests(check: Check) {
  const bday = { kind: 'CUMPLEANOS', text: 'x', startDate: '1973-12-16' };
  const range = { kind: 'NOTICIA', text: 'y', startDate: '2026-12-15', endDate: '2026-12-17' };
  const one = { kind: 'NOTICIA', text: 'z', startDate: '2026-12-16' };
  check('cumpleaños: cada año en su mes y día', appliesOn(bday, '2026-12-16') && appliesOn(bday, '2031-12-16') && !appliesOn(bday, '2026-12-15'));
  check('cumpleaños del 29 de febrero: el 28 en años no bisiestos', appliesOn({ ...bday, startDate: '2000-02-29' }, '2027-02-28') && !appliesOn({ ...bday, startDate: '2000-02-29' }, '2028-02-28') && appliesOn({ ...bday, startDate: '2000-02-29' }, '2028-02-29'));
  check('noticia: de startDate a endDate; sin endDate, solo un día', appliesOn(range, '2026-12-15') && appliesOn(range, '2026-12-17') && !appliesOn(range, '2026-12-18') && appliesOn(one, YMD) && !appliesOn(one, '2026-12-17'));
  check('del día: cumpleaños primero', newsOn([one, bday], YMD).map((n) => n.kind).join() === 'CUMPLEANOS,NOTICIA');
  check('texto de cumpleaños, de tú', birthdayText({ name: 'Alejandro', relationship: 'hijo', date: '2026-12-16' }) === 'Hoy, 16 de diciembre, es el cumpleaños de tu hijo Alejandro.' && birthdayText({ name: 'Mary', date: '2026-01-05' }) === 'Hoy, 5 de enero, es el cumpleaños de Mary.');
  check('lo que se dice: una o varias', newsSpeech([{ ...one, text: 'Hoy es el examen de Fernanda' }]) === 'Tengo una noticia de la familia. Hoy es el examen de Fernanda.' && newsSpeech([{ ...one, text: 'A.' }, { ...one, text: 'B!' }]) === 'Tengo noticias de la familia. A. B.' && newsSpeech([]) === '');
  check('hora: desde las 11:30 (CDMX)', !newsTime(mxLocalToUtc(YMD, '11:29')) && newsTime(mxLocalToUtc(YMD, '11:30')));
  check('clasifica: "¿qué hay de nuevo?", "¿qué noticias hay?", "repíteme las noticias"', ['¿Qué hay de nuevo?', 'qué noticias hay', 'hay algo nuevo', 'repíteme las noticias'].every((u) => classify(u) === 'ASK_NEWS'));
  check('clasifica: el noticiero de la tele sigue siendo la tele', classify('¿a qué hora son las noticias?') === 'ASK_TV_SCHEDULE' && classify('qué noticias hay en la tele') !== 'ASK_NEWS');

  // De punta a punta por voiceBrain, con el cliente en memoria.
  const db = createFakeClient();
  const F = ['fam-sub::fam'], C = ['care-sub::care'];
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: F, caregiverMembers: C });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = db.seed('Elder', { ...base, name: 'Zulemom' });
  db.seed('FamilyNews', { ...base, elderId: elder.id, kind: 'CUMPLEANOS', text: 'Hoy, 16 de diciembre, es el cumpleaños de tu hijo Alejandro.', startDate: '1973-12-16' });
  db.seed('FamilyNews', { ...base, elderId: elder.id, kind: 'NOTICIA', text: 'Mañana viene el doctor.', startDate: '2026-12-17' });
  const say = (intentHint: string | undefined, hhmm: string, utterance = 'noticias de hoy', identity: unknown = { sub: 'care-sub', username: 'care' }) =>
    respond(db.client, { arguments: { elderId: elder.id, utterance, channel: 'web', locale: 'es-MX', intentHint }, identity, fieldName: 'voiceBrain' } as never, { signAudioUrl: async (k) => k, now: () => mxLocalToUtc(YMD, hhmm) });

  const early = await say('NEWS_TODAY', '10:00');
  check('primera interacción antes de las 11:30: no dice nada ni la marca', early.intent === 'NEWS_TODAY' && early.replyText === '' && !db.rows('FamilyNews').some((n) => n.toldOn), early.replyText);
  const first = await say('NEWS_TODAY', '11:45');
  check('desde las 11:30: dice solo la de hoy y la marca como dicha', first.replyText === 'Tengo una noticia de la familia. Hoy, 16 de diciembre, es el cumpleaños de tu hijo Alejandro.' && db.rows('FamilyNews').filter((n) => n.toldOn === YMD).length === 1 && first.actions.some((a) => a.type === 'NEWS_TOLD'), first.replyText);
  const again = await say('NEWS_TODAY', '13:00');
  check('una vez al día: la siguiente interacción ya no la repite', again.replyText === '', again.replyText);
  const asked = await say(undefined, '13:05', '¿Qué hay de nuevo?');
  check('si ella pregunta, se repite (y sin noticias, lo dice)', asked.intent === 'ASK_NEWS' && /cumpleaños de tu hijo Alejandro/.test(asked.replyText), asked.replyText);
  const none = await respond(db.client, { elderId: elder.id, utterance: '¿qué hay de nuevo?', channel: 'alexa', locale: 'es-MX' }, { signAudioUrl: async (k) => k, now: () => mxLocalToUtc('2026-12-20', '12:00') });
  check('sin noticias ese día: "Hoy no hay noticias nuevas de la familia."', none.replyText === 'Hoy no hay noticias nuevas de la familia.', none.replyText);
  const forged = await say('CONFIRM_DOSE', '13:10', 'hola');
  check('desde la web solo se acepta la pista de noticias (otra pista se ignora)', forged.intent !== 'CONFIRM_DOSE', forged.intent);

  // Validación (pantalla y servidor comparten las reglas) y saveNews.
  const goodN = { kind: 'NOTICIA', text: 'Hoy es el examen de Fernanda.', startDate: '2026-12-16' };
  const goodB = { kind: 'CUMPLEANOS', name: 'Alejandro', text: 'Hoy es el cumpleaños de tu hijo Alejandro.', startDate: '1973-12-16' };
  check('noticia (validación): válidas sin errores', Object.keys(validateNews(goodN)).length === 0 && Object.keys(validateNews(goodB)).length === 0);
  check('noticia (validación): texto obligatorio, máximo 300 y sin < > { }', !!validateNews({ ...goodN, text: ' ' }).text && !!validateNews({ ...goodN, text: 'a'.repeat(301) }).text && !!validateNews({ ...goodN, text: '<b>hola</b>' }).text);
  check('noticia (validación): fechas reales, y el último día no antes del primero', !!validateNews({ ...goodN, startDate: '2026-02-31' }).startDate && !!validateNews({ ...goodN, startDate: '' }).startDate && !!validateNews({ ...goodN, endDate: '2026-12-15' }).endDate && Object.keys(validateNews({ ...goodN, endDate: '2026-12-18' })).length === 0);
  check('cumpleaños (validación): nombre obligatorio, solo letras, sin último día', !!validateNews({ ...goodB, name: '' }).name && !!validateNews({ ...goodB, name: 'Ale123' }).name && !!validateNews({ ...goodB, endDate: '2026-12-17' }).endDate && Object.keys(validateNews({ ...goodB, name: "María José O'Brien" })).length === 0);
  check('noticia (validación): sin tipo no pasa', !!validateNews({ text: 'x', startDate: '2026-12-16' }).text);

  const db2 = createFakeClient();
  const FAM = 'fam-sub::fam', CARE = 'care-sub::care';
  const c2 = db2.seed('CareCircle', { name: 'Casa', familyMembers: [FAM], caregiverMembers: [CARE] });
  const e2 = db2.seed('Elder', { careCircleId: c2.id, name: 'Zulemom', familyMembers: [FAM], caregiverMembers: [CARE] });
  const save = (fields: object, who = { sub: 'fam-sub', username: 'fam' }) =>
    saveNews(db2.client, { arguments: { elderId: e2.id, fields: JSON.stringify(fields) }, identity: who, fieldName: 'saveNews' } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un texto con símbolos aunque la pantalla se lo salte', /< > \{ \}/.test(await save({ ...goodN, text: '<script>' })));
  check('servidor: rechaza un último día anterior al primero', /antes del primero/.test(await save({ ...goodN, endDate: '2026-12-01' })));
  check('servidor: guarda una noticia de la familia con los miembros de la persona', (await save({ ...goodN, createdByName: 'Gaby' })) === 'ok' && db2.rows('FamilyNews').some((n) => n.text === goodN.text && n.createdByName === 'Gaby' && (n.familyMembers as string[])[0] === FAM && (n.caregiverMembers as string[])[0] === CARE));
  check('servidor: la cuidadora también puede agregar', (await save({ ...goodN, text: 'Mañana viene el doctor.' }, { sub: 'care-sub', username: 'care' })) === 'ok');
  check('servidor: alguien ajeno al círculo no puede', (await save(goodN, { sub: 'otro-sub', username: 'otro' })) === 'No autorizado');
  check('servidor: un cumpleaños no guarda último día', (await save({ ...goodB })) === 'ok' && db2.rows('FamilyNews').find((n) => n.kind === 'CUMPLEANOS')?.endDate == null);
}
