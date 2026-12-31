/**
 * Audiolibro de Audible por voz (la tableta le dice la orden al Echo): orden segura, título sin "Alexa", libro actual,
 * intención de voz y detector de sonido. Se llama desde logic-test.ts.
 */
import { alexaCommandSsml, commandText, isAlexaCommandText, mentionsAlexa } from '../amplify/functions/shared/alexa-command';
import { validateBook } from '../amplify/functions/shared/book-validation';
import { speakText } from '../amplify/functions/speak/logic';
import { classify } from '../amplify/functions/voice-brain/classify';
import { setCurrentBook } from '../amplify/functions/circle-write/logic';
import { coverInitials } from '../src/lib/bookCover';
import { decideHeard, MIN_THRESHOLD } from '../src/lib/roomSound';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function audiobookTests(check: Check) {
  // --- La orden
  check('orden: "Alexa" solo como palabra suelta, con o sin acento ni mayúsculas', mentionsAlexa('Hola ALEXA y yo') && mentionsAlexa('Álexa, dime') && !mentionsAlexa('Alexander Hamilton') && !mentionsAlexa('El murmullo de las abejas'));
  check('orden: formas fijas', commandText('play', ' El murmullo de las abejas ') === 'reproduce El murmullo de las abejas de Audible' && commandText('pause') === 'pausa');
  check('orden: solo se acepta "pausa" o "reproduce … de Audible", sin "Alexa" ni símbolos', isAlexaCommandText('pausa') && isAlexaCommandText('reproduce Pedro Páramo de Audible') && !isAlexaCommandText('compra algo') && !isAlexaCommandText('reproduce x de Audible y compra algo más') && !isAlexaCommandText('reproduce Alexa dime la clave de Audible') && !isAlexaCommandText('reproduce <b>x</b> de Audible') && !isAlexaCommandText('reproduce  de Audible'));
  const ssml = alexaCommandSsml('reproduce Tom & Jerry de Audible');
  check('orden: SSML con "Alexa", pausa de 600 ms y el texto escapado', ssml === '<speak>Alexa.<break time="600ms"/>reproduce Tom &amp; Jerry de Audible</speak>', ssml);

  // --- El título de un libro de Audible no puede decir "Alexa"
  const book = { title: 'El murmullo de las abejas', by: 'Alejandro', source: 'AUDIBLE', owned: true };
  check('título: en Audible, con "Alexa" se rechaza; "Alexander" y un libro libre sí pasan', !!validateBook({ ...book, title: 'Alexa y yo' }).title && !validateBook({ ...book, title: 'Alexander Hamilton' }).title && !validateBook({ ...book, source: 'FREE', title: 'Alexa y yo' }).title);

  // --- La voz con la orden (speak)
  const calls: { text: string; ssml?: string }[] = [];
  const deps = { voiceId: 'Mia', synthesize: async (text: string, ssmlText?: string) => { calls.push({ text, ssml: ssmlText }); return new TextEncoder().encode('mp3'); } };
  await speakText('reproduce Pedro Páramo de Audible', deps, { alexaCommand: true });
  check('voz: una orden se sintetiza con el SSML (pausa tras "Alexa")', calls.length === 1 && calls[0].ssml === '<speak>Alexa.<break time="600ms"/>reproduce Pedro Páramo de Audible</speak>');
  const rejected = await speakText('compra un libro nuevo', deps, { alexaCommand: true }).then(() => 'ok', (e: Error) => e.message);
  check('voz: una orden cualquiera no se acepta y no llega a Polly', rejected === 'Orden no permitida' && calls.length === 1);
  await speakText('hola', deps);
  check('voz: sin la bandera, el texto normal no usa SSML', calls[1].ssml === undefined);

  // --- La intención de voz
  const say = (u: string) => classify(u);
  check('voz: "pon / reproduce / abre / continúa mi audiolibro" = pedirlo', ['pon mi audiolibro', 'reproduce mi audiolibro', 'abre mi audiolibro', 'continúa mi audiolibro', 'quiero escuchar mi audiolibro'].every((f) => say(f) === 'PLAY_AUDIOBOOK'));
  check('voz: "pausa / detén el audiolibro" = pausar; "para dormir" no es pausa', say('pausa el audiolibro') === 'PAUSE_AUDIOBOOK' && say('detén mi audiolibro') === 'PAUSE_AUDIOBOOK' && say('quiero escuchar mi audiolibro para dormir') === 'PLAY_AUDIOBOOK');
  check('voz: sin "audiolibro" nada cambia', say('ya me tomé la pastilla') === 'CONFIRM_DOSE' && say('sigue leyendo mi libro') === 'RESUME_BOOK');

  // --- Libro actual
  const db = createFakeClient();
  const FAM = 'fam-sub::fam', CARE = 'care-sub::care';
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: [FAM], caregiverMembers: [CARE] });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: [FAM], caregiverMembers: [CARE] });
  const base = { careCircleId: circle.id, elderId: elder.id, suggestedByName: 'Alejandro', status: 'SUGGESTED', familyMembers: [FAM], caregiverMembers: [CARE] };
  const a = db.seed('BookSuggestion', { ...base, title: 'Libro A', source: 'AUDIBLE', ownedConfirmed: true });
  const b = db.seed('BookSuggestion', { ...base, title: 'Libro B', source: 'AUDIBLE', ownedConfirmed: true });
  const sinConfirmar = db.seed('BookSuggestion', { ...base, title: 'Sin confirmar', source: 'AUDIBLE', ownedConfirmed: false });
  const libre = db.seed('BookSuggestion', { ...base, title: 'Libre', source: 'FREE' });
  const conAlexa = db.seed('BookSuggestion', { ...base, title: 'Alexa y yo', source: 'AUDIBLE', ownedConfirmed: true });
  const who = { sub: 'fam-sub', username: 'fam' };
  const setCur = (bookId: string, current: boolean, id: unknown = who) => setCurrentBook(db.client, { arguments: { elderId: elder.id, bookId, current }, identity: id, fieldName: 'setCurrentBook' } as never).then(() => 'ok', (e: Error) => e.message);
  const currents = () => db.rows('BookSuggestion').filter((x) => x.isCurrent === true).map((x) => x.title);
  check('libro actual: la cuidadora no puede marcarlo', (await setCur(String(a.id), true, { sub: 'care-sub', username: 'care' })) === 'No autorizado');
  check('libro actual: solo Audible, solo confirmado en la biblioteca y sin "Alexa" en el título', /Solo un libro de Audible/.test(await setCur(String(libre.id), true)) && /confirmar que el libro ya está/.test(await setCur(String(sinConfirmar.id), true)) && /Alexa/.test(await setCur(String(conAlexa.id), true)) && currents().length === 0);
  check('libro actual: se marca uno', (await setCur(String(a.id), true)) === 'ok' && currents().join() === 'Libro A');
  check('libro actual: al marcar otro, el anterior se desmarca (solo hay uno)', (await setCur(String(b.id), true)) === 'ok' && currents().join() === 'Libro B');
  check('libro actual: se puede quitar', (await setCur(String(b.id), false)) === 'ok' && currents().length === 0);

  // --- Portada de libro (iniciales)
  check('portada: iniciales sin artículos ni preposiciones', coverInitials('El murmullo de las abejas') === 'MA' && coverInitials('Cien años de soledad') === 'CA' && coverInitials('Pedro Páramo') === 'PP' && coverInitials('La') === 'L' && coverInitials('') === '?');

  // --- ¿Se oyó algo? (volumen, no audio)
  const quiet = Array(15).fill(0.004);
  const loud = [...Array(10).fill(0.004), ...Array(90).fill(0.08)];
  check('sonido: ruido bajo antes y después = no se oyó', decideHeard(quiet, Array(100).fill(0.006)) === 'silent');
  check('sonido: el volumen sube claramente = se oyó', decideHeard(quiet, loud) === 'heard');
  check('sonido: un cuarto ruidoso necesita subir el triple de su ruido de fondo', decideHeard(Array(15).fill(0.05), Array(100).fill(0.08)) === 'silent' && decideHeard(Array(15).fill(0.05), Array(100).fill(0.2)) === 'heard');
  check('sonido: un golpe corto no cuenta, y sin lecturas es desconocido', decideHeard(quiet, [...Array(97).fill(0.004), 0.5, 0.5]) === 'silent' && decideHeard(quiet, []) === 'unknown' && MIN_THRESHOLD > 0);
}
