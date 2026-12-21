/** Estante de libros y rutinas de tele: validación compartida y saveBookSuggestion / saveTvRoutine. Se llama desde logic-test.ts. */
import { saveBookSuggestion, saveTvRoutine } from '../amplify/functions/circle-write/logic';
import { MAX_BOOK_SUGGESTIONS, validateBook } from '../amplify/functions/shared/book-validation';
import { MAX_TV_ROUTINES, validateTvRoutine } from '../amplify/functions/shared/tv-validation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function bookTvTests(check: Check) {
  const book = { title: 'Cien años de soledad', author: 'Gabriel García Márquez', by: 'Alejandro', time: '16:30', source: 'AUDIBLE', note: 'Mamá, este te va a encantar' };
  check('libro: uno válido no tiene errores; autor, hora y nota son opcionales', Object.keys(validateBook(book)).length === 0 && Object.keys(validateBook({ title: 'Pedro Páramo', by: 'Gaby', source: 'FREE' })).length === 0);
  check('libro: título obligatorio, largo y sin < > { }', !!validateBook({ ...book, title: '' }).title && !!validateBook({ ...book, title: 'x'.repeat(121) }).title && !!validateBook({ ...book, title: '<b>x</b>' }).title);
  check('libro: "de parte de" obligatorio y solo letras', !!validateBook({ ...book, by: '' }).by && !!validateBook({ ...book, by: 'Ale123' }).by && !!validateBook({ ...book, by: 'x'.repeat(61) }).by);
  check('libro: hora HH:mm, origen válido, nota máx. 200', !!validateBook({ ...book, time: '25:00' }).time && !!validateBook({ ...book, time: '4pm' }).time && !!validateBook({ ...book, source: 'OTRO' }).source && !!validateBook({ ...book, note: 'a'.repeat(201) }).note);
  const tv = { phrase: 'Alexa, quiero ver las noticias', description: 'Prende la tele y pone el noticiero', category: 'NEWS', time: '19:00', days: [1, 3, 5] };
  check('tele: una válida no tiene errores; la frase sin "Alexa," también', Object.keys(validateTvRoutine(tv)).length === 0 && Object.keys(validateTvRoutine({ ...tv, phrase: 'quiero ver las noticias', time: '', days: [] })).length === 0);
  check('tele: frase obligatoria, ni muy corta ni muy larga ni con < > { }', !!validateTvRoutine({ ...tv, phrase: '' }).phrase && !!validateTvRoutine({ ...tv, phrase: 'Alexa, ' }).phrase && !!validateTvRoutine({ ...tv, phrase: 'a'.repeat(101) }).phrase && !!validateTvRoutine({ ...tv, phrase: '{x} ver tele' }).phrase);
  check('tele: tipo válido, hora HH:mm, días 0 a 6 sin repetir', !!validateTvRoutine({ ...tv, category: 'X' }).category && !!validateTvRoutine({ ...tv, time: '7pm' }).time && !!validateTvRoutine({ ...tv, days: [7] }).days && !!validateTvRoutine({ ...tv, days: [1, 1] }).days);
  check('tele: parcial (activar o desactivar) solo revisa lo que viene', Object.keys(validateTvRoutine({}, { partial: true })).length === 0 && !!validateTvRoutine({ phrase: '' }, { partial: true }).phrase);

  const db = createFakeClient();
  const FAM = 'fam-sub::fam', CARE = 'care-sub::care';
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: [FAM], caregiverMembers: [CARE] });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: [FAM], caregiverMembers: [CARE] });
  const base = { careCircleId: circle.id, elderId: elder.id, familyMembers: [FAM], caregiverMembers: [CARE] };
  const who = { sub: 'fam-sub', username: 'fam' };
  const saveBook = (fields: object, id = who) => saveBookSuggestion(db.client, { arguments: { elderId: elder.id, fields: JSON.stringify(fields) }, identity: id, fieldName: 'saveBookSuggestion' } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un título con símbolos aunque la pantalla se lo salte', /< > \{ \}/.test(await saveBook({ ...book, title: '<script>' })));
  check('servidor: rechaza un campo desconocido', /no permitido/.test(await saveBook({ ...book, status: 'LIKED' })));
  check('servidor: la cuidadora no puede agregar libros', (await saveBook(book, { sub: 'care-sub', username: 'care' })) === 'No autorizado');
  check('servidor: guarda el libro con su frase de Alexa y estado SUGERIDO', (await saveBook(book)) === 'ok' && db.rows('BookSuggestion').some((b) => b.title === book.title && b.alexaPhrase === 'Alexa, lee Cien años de soledad' && b.status === 'SUGGESTED' && b.suggestedByName === 'Alejandro' && b.suggestedForTime === '16:30'));
  for (let i = 0; db.rows('BookSuggestion').length < MAX_BOOK_SUGGESTIONS; i++) db.seed('BookSuggestion', { ...base, title: `L${i}`, suggestedByName: 'x', source: 'FREE', status: 'SUGGESTED' });
  check(`servidor: máximo ${MAX_BOOK_SUGGESTIONS} libros por persona`, /Ya hay/.test(await saveBook(book)));

  const saveTv = (fields: object, routineId?: string, id = who) => saveTvRoutine(db.client, { arguments: { elderId: elder.id, routineId: routineId ?? null, fields: JSON.stringify(fields) }, identity: id, fieldName: 'saveTvRoutine' } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza una hora mal escrita aunque la pantalla se lo salte', /HH:mm/.test(await saveTv({ ...tv, time: '7pm' })));
  check('servidor: la cuidadora no puede agregar rutinas', (await saveTv(tv, undefined, { sub: 'care-sub', username: 'care' })) === 'No autorizado');
  check('servidor: guarda la rutina; la frase siempre empieza con "Alexa,"', (await saveTv({ ...tv, phrase: 'quiero ver mi novela', days: [5, 1] })) === 'ok' && db.rows('TvRoutine').some((r) => r.phrase === 'Alexa, quiero ver mi novela' && r.active === true && (r.daysOfWeek as number[]).join() === '1,5' && r.scheduledTime === '19:00'));
  const r = db.rows('TvRoutine')[0];
  check('servidor: desactivar (solo active) no revalida lo demás', (await saveTv({ active: false }, String(r.id))) === 'ok' && db.rows('TvRoutine')[0].active === false);
  check('servidor: editar cambia la hora y quita lo que se vacía', (await saveTv({ ...tv, time: '', description: '' }, String(r.id))) === 'ok' && db.rows('TvRoutine')[0].scheduledTime == null && db.rows('TvRoutine')[0].description == null);
  for (let i = 0; db.rows('TvRoutine').length < MAX_TV_ROUTINES; i++) db.seed('TvRoutine', { ...base, phrase: `Alexa, ver ${i}`, category: 'OTHER', active: true });
  check(`servidor: máximo ${MAX_TV_ROUTINES} rutinas por persona`, /Ya hay/.test(await saveTv(tv)));
}
