/** Cobertura: validación compartida y saveCoverage en el servidor. Se llama desde logic-test.ts. */
import { saveCoverage } from '../amplify/functions/circle-write/logic';
import { validateCoverage } from '../amplify/functions/shared/coverage-validation';
import { addDays } from '../amplify/functions/shared/coverage';
import { mxNow } from '../amplify/functions/shared/time';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function coverageWriteTests(check: Check) {
  const today = mxNow().ymd;
  const good = { date: today, kind: 'CUBRE', who: 'Gaby' };
  check('cobertura: una válida no tiene errores', Object.keys(validateCoverage(good, today)).length === 0);
  check('cobertura: nombre obligatorio, largo y caracteres', !!validateCoverage({ ...good, who: '' }, today).who && !!validateCoverage({ ...good, who: 'x'.repeat(61) }, today).who && !!validateCoverage({ ...good, who: '<b>' }, today).who && !!validateCoverage({ ...good, who: 'G' }, today).who && Object.keys(validateCoverage({ ...good, who: 'Agencia Cuidarte 24h' }, today)).length === 0);
  check('cobertura: fecha real y dentro de la ventana (30 días atrás, ~7 meses adelante)', !!validateCoverage({ ...good, date: '2026-02-31' }, today).date && !!validateCoverage({ ...good, date: addDays(today, -31) }, today).date && !!validateCoverage({ ...good, date: addDays(today, 300) }, today).date && Object.keys(validateCoverage({ ...good, date: addDays(today, -7) }, today)).length === 0 && Object.keys(validateCoverage({ ...good, date: addDays(today, 180) }, today)).length === 0);
  check('cobertura: el tipo debe ser descanso, cubre o por definir', !!validateCoverage({ ...good, kind: 'OTRO' }, today).kind);

  const db = createFakeClient();
  const FAM = 'fam-sub::fam', CARE = 'care-sub::care';
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: [FAM], caregiverMembers: [CARE] });
  const other = db.seed('CareCircle', { name: 'Otra', familyMembers: ['x::x'], caregiverMembers: [] });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: [FAM], caregiverMembers: [CARE] });
  const gaby = db.seed('CareMember', { careCircleId: circle.id, displayName: 'Gaby', role: 'FAMILY', active: true });
  const foreign = db.seed('CareMember', { careCircleId: other.id, displayName: 'Ajena', role: 'FAMILY', active: true });
  const save = (fields: object, who = { sub: 'fam-sub', username: 'fam' }) =>
    saveCoverage(db.client, { arguments: { elderId: elder.id, fields: JSON.stringify(fields) }, identity: who, fieldName: 'saveCoverage' } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un nombre con símbolos aunque la pantalla se lo salte', /Solo letras/.test(await save({ ...good, who: '<script>' })));
  check('servidor: rechaza una fecha fuera de la ventana', /atrás/.test(await save({ ...good, date: addDays(today, -90) })));
  check('servidor: la cuidadora no puede anotar', (await save(good, { sub: 'care-sub', username: 'care' })) === 'No autorizado');
  check('servidor: rechaza un miembro de otro círculo', /no es del equipo/.test(await save({ ...good, memberId: foreign.id })));
  check('servidor: rechaza un campo desconocido', /no permitido/.test(await save({ ...good, familyMembers: ['x'] })));
  check('servidor: guarda un "por definir" con las listas del círculo', (await save({ date: today, kind: 'PENDIENTE', who: 'Por definir' })) === 'ok' && db.rows('CareCoverage').some((c) => c.kind === 'PENDIENTE' && (c.familyMembers as string[])[0] === FAM));
  check('servidor: al anotar quién cubre, el "por definir" de ese día se quita', (await save({ ...good, memberId: gaby.id })) === 'ok' && db.rows('CareCoverage').some((c) => c.kind === 'CUBRE' && c.memberId === gaby.id) && !db.rows('CareCoverage').some((c) => c.kind === 'PENDIENTE'));
}
