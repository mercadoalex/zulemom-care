/** Contactos del teléfono: validación compartida y savePhoneContact en el servidor. Se llama desde logic-test.ts. */
import { savePhoneContact } from '../amplify/functions/circle-write/logic';
import { contactPhoneE164, MAX_PHONE_CONTACTS, validatePhoneContact } from '../amplify/functions/shared/phone-contact-validation';
import { validateSip } from '../src/lib/phone/sipValidation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function phoneContactTests(check: Check) {
  const good = { name: 'Alejandro', relationship: 'hijo', phone: '55 1234 5678' };
  check('contacto: uno válido no tiene errores', Object.keys(validatePhoneContact(good)).length === 0);
  check('contacto: el nombre es obligatorio, sin números y no muy largo', !!validatePhoneContact({ ...good, name: '' }).name && !!validatePhoneContact({ ...good, name: 'Ale123' }).name && !!validatePhoneContact({ ...good, name: 'x'.repeat(81) }).name && !!validatePhoneContact({ ...good, name: 'A' }).name);
  check('contacto: el parentesco es opcional pero solo letras', Object.keys(validatePhoneContact({ ...good, relationship: '' })).length === 0 && !!validatePhoneContact({ ...good, relationship: 'hijo 2' }).relationship);
  check('contacto: teléfono de 10 dígitos o con +país; letras o muy corto no', Object.keys(validatePhoneContact({ ...good, phone: '+1 (305) 555-0100' })).length === 0 && !!validatePhoneContact({ ...good, phone: '' }).phone && !!validatePhoneContact({ ...good, phone: '12345' }).phone && !!validatePhoneContact({ ...good, phone: 'llamar a Ale' }).phone);
  check('contacto: el teléfono se guarda en E.164', contactPhoneE164('55 1234 5678') === '+525512345678' && contactPhoneE164('044 55 1234 5678') === '+525512345678' && contactPhoneE164('abc') === '');
  check('contacto: parcial (lista blanca) solo revisa lo que viene', Object.keys(validatePhoneContact({}, { partial: true })).length === 0 && !!validatePhoneContact({ name: '' }, { partial: true }).name);

  const sip = { wssUrl: 'wss://pbx.casa.example:8089/ws', domain: 'pbx.casa.example', user: 'tablet', password: 'x' };
  check('tableta SIP: una válida no tiene errores', Object.keys(validateSip(sip)).length === 0);
  // nosemgrep: detect-insecure-websocket -- la prueba comprueba que una conexión sin cifrar se rechaza.
  check('tableta SIP: exige wss://, dominio sin http, usuario y contraseña', !!validateSip({ ...sip, wssUrl: 'ws://x.com' }).wssUrl && !!validateSip({ ...sip, wssUrl: '' }).wssUrl && !!validateSip({ ...sip, domain: 'http://pbx' }).domain && !!validateSip({ ...sip, user: 'a b' }).user && !!validateSip({ ...sip, password: '' }).password);

  const db = createFakeClient();
  const FAM = 'fam-sub::fam', CARE = 'care-sub::care';
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: [FAM], caregiverMembers: [CARE] });
  const elder = db.seed('Elder', { careCircleId: circle.id, name: 'Zulemom', familyMembers: [FAM], caregiverMembers: [CARE] });
  const save = (fields: object, contactId?: string, who = { sub: 'fam-sub', username: 'fam' }) =>
    savePhoneContact(db.client, { arguments: { elderId: elder.id, contactId: contactId ?? null, fields: JSON.stringify(fields) }, identity: who, fieldName: 'savePhoneContact' } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un teléfono mal escrito aunque la pantalla se lo salte', /teléfono|dígitos/i.test(await save({ name: 'Ale', phone: '123' })));
  check('servidor: guarda un contacto válido en E.164 y en la lista blanca', (await save(good)) === 'ok' && db.rows('PhoneContact').some((c) => c.phoneE164 === '+525512345678' && c.allowlisted === true && (c.familyMembers as string[])[0] === FAM));
  check('servidor: no repite el mismo número', /ya está/.test(await save({ name: 'Otro', phone: '+525512345678' })));
  const c = db.rows('PhoneContact')[0];
  check('servidor: apagar la lista blanca (solo allowlisted) no revalida lo demás', (await save({ allowlisted: false }, String(c.id))) === 'ok' && db.rows('PhoneContact')[0].allowlisted === false);
  check('servidor: cambiar el número a otro ya usado no se permite', (await save({ name: 'Sofi', phone: '55 8765 4321' })) === 'ok' && /ya está/.test(await save({ phone: '5587654321' }, String(c.id))));
  check('servidor: la cuidadora no puede agregar contactos', (await save({ name: 'Mary', phone: '55 1111 2222' }, undefined, { sub: 'care-sub', username: 'care' })) === 'No autorizado');
  check('servidor: un campo desconocido es error', /no permitido/.test(await save({ name: 'Mary', phone: '55 1111 2222', familyMembers: ['x'] })));
  for (let i = 0; db.rows('PhoneContact').length < MAX_PHONE_CONTACTS; i++) db.seed('PhoneContact', { careCircleId: circle.id, elderId: elder.id, name: `C${i}`, phoneE164: `+52551000${String(1000 + i)}`, familyMembers: [FAM], caregiverMembers: [CARE] });
  check(`servidor: máximo ${MAX_PHONE_CONTACTS} contactos por persona`, /Ya hay/.test(await save({ name: 'Mary', phone: '55 1111 2222' })));
}
