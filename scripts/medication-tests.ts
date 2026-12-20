/** Validación de medicinas (shared/medication-validation.ts) y su aplicación en el servidor. Se llama desde logic-test.ts. */
import { saveMedication } from '../amplify/functions/circle-write/logic';
import { validateMedication } from '../amplify/functions/shared/medication-validation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function medicationTests(check: Check) {
  const good = { name: 'Insulina NPH (humana) 100 UI/ml', dose: '10 UI', instructions: 'Con un vaso de agua, después de comer.', purpose: 'la diabetes', schedule: ['08:00', '20:00'] };
  check('medicina: una válida no tiene errores', Object.keys(validateMedication(good)).length === 0);
  check('medicina: el nombre es obligatorio, y no acepta símbolos ni es muy largo', !!validateMedication({ ...good, name: '' }).name && !!validateMedication({ ...good, name: '<script>' }).name && !!validateMedication({ ...good, name: 'x'.repeat(101) }).name && !!validateMedication({ ...good, name: 'A' }).name);
  check('medicina: dosis, indicaciones y para qué respetan largo y caracteres', !!validateMedication({ ...good, dose: 'x'.repeat(41) }).dose && !!validateMedication({ ...good, dose: '50 mg <b>' }).dose && !!validateMedication({ ...good, instructions: 'a'.repeat(201) }).instructions && !!validateMedication({ ...good, instructions: '<img>' }).instructions && !!validateMedication({ ...good, purpose: 'presión 140' }).purpose);
  check('medicina: horas vacías, mal escritas o repetidas', !!validateMedication({ ...good, schedule: ['08:00', ''] }).schedule && !!validateMedication({ ...good, schedule: ['8am'] }).schedule && !!validateMedication({ ...good, schedule: ['08:00', '08:00'] }).schedule && Object.keys(validateMedication({ ...good, schedule: [] })).length === 0);
  check('medicina: parcial (suspender) solo revisa lo que viene', Object.keys(validateMedication({} as never, { partial: true })).length === 0 && !!validateMedication({ name: '' }, { partial: true }).name);

  const db = createFakeClient();
  const FAM = 'ale-sub::ale';
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: FAM, familyMembers: [FAM], caregiverMembers: [] });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: [FAM], caregiverMembers: [] });
  const save = (fields: object, medicationId?: string) =>
    saveMedication(db.client, { arguments: { elderId: elder.id, medicationId: medicationId ?? null, fields: JSON.stringify(fields) }, identity: { sub: 'ale-sub', username: 'ale' }, info: { fieldName: 'saveMedication' } } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un nombre con símbolos aunque la pantalla se lo salte', /Solo letras/.test(await save({ name: 'Losartán<script>', schedule: ['08:00'] })));
  check('servidor: rechaza horas repetidas', /Horas no válidas|repetidas/.test(await save({ name: 'Losartán', schedule: ['08:00', '08:00'] })));
  check('servidor: guarda una medicina válida', (await save({ name: 'Losartán', dose: '50 mg', schedule: ['08:00'] })) === 'ok' && db.rows('Medication').some((m) => m.name === 'Losartán'));
  const med = db.rows('Medication').find((m) => m.name === 'Losartán')!;
  check('servidor: suspenderla (solo active) no vuelve a validar lo demás', (await save({ active: false }, String(med.id))) === 'ok' && db.rows('Medication').find((m) => m.id === med.id)?.active === false);
}
