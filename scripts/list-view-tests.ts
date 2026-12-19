/** Búsqueda y páginas de las listas largas (shared/list-view.ts). Se llama desde logic-test.ts. */
import { fold, matchesQuery, paginate } from '../amplify/functions/shared/list-view';

type Check = (name: string, ok: boolean, detail?: string) => void;

export function listViewTests(check: Check) {
  check('fold: sin acentos ni mayúsculas', fold('  Falló ÁÉÍÓÚ Ñandú ') === 'fallo aeiou nandu', fold('  Falló ÁÉÍÓÚ Ñandú '));
  const row = ['Rosa', 'SMS', 'No se envió', 'Zulemom necesita algo: "mi pomada". 10:42', 'Límite de frecuencia'];
  check('búsqueda vacía deja pasar todo', matchesQuery(row, '') && matchesQuery(row, '   '));
  check('búsqueda sin acentos ni mayúsculas', matchesQuery(row, 'ROSA') && matchesQuery(row, 'limite') && matchesQuery(row, 'envio'));
  check('varias palabras: todas deben estar, en cualquier orden', matchesQuery(row, 'pomada rosa') && !matchesQuery(row, 'pomada gaby'));
  check('campos vacíos o nulos no rompen', matchesQuery([null, undefined, 'Gaby'], 'gaby') && !matchesQuery([null, undefined], 'gaby'));

  const rows = Array.from({ length: 25 }, (_, i) => i + 1);
  const p1 = paginate(rows, 1, 10);
  check('página 1 de 25 en 10: 1–10, 3 páginas', p1.items.join() === '1,2,3,4,5,6,7,8,9,10' && p1.pages === 3 && p1.from === 1 && p1.to === 10 && p1.total === 25);
  const p3 = paginate(rows, 3, 10);
  check('última página trae el resto: 21–25', p3.items.join() === '21,22,23,24,25' && p3.from === 21 && p3.to === 25);
  check('página fuera de rango se acomoda (0, 99, NaN)', paginate(rows, 99, 10).page === 3 && paginate(rows, 0, 10).page === 1 && paginate(rows, Number.NaN, 10).page === 1);
  const none = paginate([], 1, 10);
  check('sin filas: una página, "0 de 0"', none.pages === 1 && none.from === 0 && none.to === 0 && none.items.length === 0);
  check('20 por página: 2 páginas para 25', paginate(rows, 1, 20).pages === 2 && paginate(rows, 2, 20).items.length === 5);
}
