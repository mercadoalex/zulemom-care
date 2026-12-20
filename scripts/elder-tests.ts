/** Validación de los datos de la persona (shared/elder-validation.ts) y su aplicación en el servidor. Se llama desde logic-test.ts. */
import { saveElder } from '../amplify/functions/circle-write/logic';
import { ELDERS_LIMIT_MESSAGE, validateElder } from '../amplify/functions/shared/elder-validation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function elderTests(check: Check) {
  const good = { name: 'María de la Luz Mercado', displayName: 'Zulemom', fullName: 'María de la Luz Mercado Peña', birthYear: 1940, healthConditions: 'diabetes, hipertensión', allergies: 'penicilina', doctorName: "Dr. Juan O'Brien", doctorPhone: '+52 55 1111 2222', notes: 'Le gusta el café.', contacts: [{ name: 'Gaby', phone: '+525554352315', relationship: 'hija' }] };
  check('persona: datos válidos no tienen errores', Object.keys(validateElder(good, { nowYear: 2026 })).length === 0);
  check('persona: "cómo la llamamos" es corto (hasta 24): cabe en la pestaña "Modo …"', !!validateElder({ ...good, displayName: 'Abuela Cleotilde de los Ángeles' }).displayName && !validateElder({ ...good, displayName: 'Abue Cleo' }).displayName);
  check('persona: un apodo entre comillas es válido (datos que ya existen)', Object.keys(validateElder({ ...good, fullName: 'María de la Luz "Zulemom" Mercado' }, { nowYear: 2026 })).length === 0);
  check('persona: el nombre es obligatorio, sin números ni símbolos y con largo máximo', !!validateElder({ ...good, name: '' }).name && !!validateElder({ ...good, name: 'Ana3' }).name && !!validateElder({ ...good, name: '<b>' }).name && !!validateElder({ ...good, name: 'a'.repeat(101) }).name);
  check('persona: año de nacimiento fuera de rango o no entero', !!validateElder({ ...good, birthYear: 1800 }, { nowYear: 2026 }).birthYear && !!validateElder({ ...good, birthYear: 2030 }, { nowYear: 2026 }).birthYear && !!validateElder({ ...good, birthYear: '19x0' }, { nowYear: 2026 }).birthYear && !validateElder({ ...good, birthYear: '' }, { nowYear: 2026 }).birthYear);
  check('persona: padecimientos, alergias y notas con largo y símbolos', !!validateElder({ ...good, healthConditions: 'x'.repeat(301) }).healthConditions && !!validateElder({ ...good, allergies: '<script>' }).allergies && !!validateElder({ ...good, notes: 'x'.repeat(2001) }).notes);
  check('persona: teléfono del doctor con + y país', !!validateElder({ ...good, doctorPhone: '5511112222' }).doctorPhone && !validateElder({ ...good, doctorPhone: '' }).doctorPhone);
  const c = (contacts: unknown) => validateElder({ ...good, contacts }).contacts;
  check('persona: contactos sin nombre, sin teléfono o con teléfono mal escrito', /nombre/.test(c([{ name: '', phone: '+525512345678' }])?.es ?? '') && /teléfono/.test(c([{ name: 'Ana', phone: '' }])?.es ?? '') && /\+/.test(c([{ name: 'Ana', phone: '5512' }])?.es ?? '') && !c([{ name: '', phone: '' }]) && !c([]));
  check('persona: límites de presión incoherentes o no numéricos', !!validateElder({ ...good, bpHighSystolic: 90, bpHighDiastolic: '', bpLowSystolic: '', bpLowDiastolic: '' }).bp && !!validateElder({ ...good, bpHighSystolic: 'abc' }).bp && !validateElder({ ...good, bpHighSystolic: 150, bpHighDiastolic: 95, bpLowSystolic: 95, bpLowDiastolic: 60 }).bp);
  check('persona: parcial (pastillero) solo revisa lo que viene, y "cómo la llamamos" no puede quedar vacío', Object.keys(validateElder({ pillbox: true } as never, { partial: true })).length === 0 && !!validateElder({ displayName: '' }, { partial: true }).displayName);

  const db = createFakeClient();
  const ADMIN = 'ale-sub::ale';
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: [ADMIN], caregiverMembers: [] });
  const save = (fields: object, elderId?: string) =>
    saveElder(db.client, { arguments: { careCircleId: circle.id, elderId: elderId ?? null, fields: JSON.stringify(fields) }, identity: { sub: 'ale-sub', username: 'ale' }, info: { fieldName: 'saveElder' } } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un nombre con símbolos aunque la pantalla se lo salte', /Solo letras/.test(await save({ name: 'Zulemom<x>' })));
  check('servidor: registra a una persona válida', (await save({ name: 'Zulemom', displayName: 'Zulemom', birthYear: 1940 })) === 'ok');
  const elder = db.rows('Elder').find((x) => x.name === 'Zulemom')!;
  check('servidor: rechaza límites de presión incoherentes y teléfono de contacto mal escrito', /presión/.test(await save({ bpHighSystolic: 90 }, String(elder.id))) && /\+/.test(await save({ emergencyContacts: [{ name: 'Gaby', phone: '555' }] }, String(elder.id))));
  for (const n of ['Cleo', 'Lupe']) await save({ name: n, displayName: n });
  check('servidor: llega a 3 personas por círculo', db.rows('Elder').length === 3, String(db.rows('Elder').length));
  check('servidor: la persona 4 se rechaza con un mensaje claro', (await save({ name: 'Extra', displayName: 'Extra' })) === ELDERS_LIMIT_MESSAGE.es && db.rows('Elder').length === 3);
  check('servidor: guarda datos válidos', (await save({ doctorPhone: '+525511112222', healthConditions: 'diabetes' }, String(elder.id))) === 'ok');
}
