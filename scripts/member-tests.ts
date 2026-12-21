/** Validación del equipo (shared/member-validation.ts) y su aplicación en el servidor (circle-write). Se llama desde logic-test.ts. */
import { duplicateEmailMessage, findDuplicateEmail, LIMIT_MESSAGE, MAX_ACTIVE_MEMBERS, normalizePhone, validateMember } from '../amplify/functions/shared/member-validation';
import { saveMember } from '../amplify/functions/circle-write/logic';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function memberTests(check: Check) {
  const ok = { displayName: 'María José Pérez-O\'Brien', role: 'FAMILY', relationship: 'hija', email: 'maria@correo.com', phoneE164: '+52 55 1234-5678' };
  check('equipo: un miembro válido (con acentos, guion, apóstrofo y teléfono con espacios) no tiene errores', Object.keys(validateMember(ok)).length === 0);
  check('equipo: el teléfono se normaliza', normalizePhone('+52 (55) 1234-5678') === '+525512345678');
  const e = validateMember({ displayName: '', email: '' });
  check('equipo: nombre y correo obligatorios, en español e inglés', !!e.displayName && !!e.email && /Escriba el nombre/.test(e.displayName.es) && /Enter the name/.test(e.displayName.en));
  check('equipo: nombre con números o símbolos, muy corto o muy largo', !!validateMember({ ...ok, displayName: 'Ana3' }).displayName && !!validateMember({ ...ok, displayName: '<b>Ana</b>' }).displayName && !!validateMember({ ...ok, displayName: 'A' }).displayName && !!validateMember({ ...ok, displayName: 'a'.repeat(81) }).displayName);
  check('equipo: correo inválido o con dos direcciones', !!validateMember({ ...ok, email: 'maria@' }).email && !!validateMember({ ...ok, email: 'a@b.com, c@d.com' }).email && !!validateMember({ ...ok, email: 'sin arroba' }).email);
  check('equipo: teléfono sin + o con letras', !!validateMember({ ...ok, phoneE164: '5512345678' }).phoneE164 && !!validateMember({ ...ok, phoneE164: '+52abc' }).phoneE164 && !validateMember({ ...ok, phoneE164: '' }).phoneE164);
  check('equipo: parentesco con símbolos o largo', !!validateMember({ ...ok, relationship: 'hija!!' }).relationship && !!validateMember({ ...ok, relationship: 'x'.repeat(41) }).relationship);
  const cg = { ...ok, role: 'CAREGIVER' };
  check('equipo: horario de cuidadora: una sola hora, o salida antes de la llegada', !!validateMember({ ...cg, workFrom: '09:00', workTo: '' }).workTo && !!validateMember({ ...cg, workFrom: '16:00', workTo: '09:00' }).workTo && Object.keys(validateMember({ ...cg, workFrom: '09:00', workTo: '16:00' })).length === 0);
  check('equipo: parcial (reactivar) solo revisa lo que viene', Object.keys(validateMember({ displayName: 'Ana' } as never, { partial: true })).length === 0 && Object.keys(validateMember({} as never, { partial: true })).length === 0);

  // --- En el servidor ---
  const db = createFakeClient();
  const ADMIN = 'ale-sub::ale';
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: [ADMIN], caregiverMembers: [] });
  const asAdmin = { sub: 'ale-sub', username: 'ale' };
  const save = (fields: object, memberId?: string) =>
    saveMember(db.client, { arguments: { careCircleId: circle.id, memberId: memberId ?? null, fields: JSON.stringify(fields) }, identity: asAdmin, info: { fieldName: 'saveMember' } } as never).then(() => 'ok', (x: Error) => x.message);
  check('servidor: rechaza un nombre con símbolos aunque la pantalla se lo salte', /Solo letras/.test(await save({ displayName: 'Ana<script>', role: 'FAMILY', email: 'a@b.com' })));
  check('servidor: una invitación sin correo se rechaza', /Escriba el correo/.test(await save({ displayName: 'Ana', role: 'FAMILY' })));
  check('servidor: guarda y normaliza el teléfono', (await save({ displayName: 'Ana', role: 'FAMILY', email: 'ana@b.com', phoneE164: '+52 55 1111 2222' })) === 'ok' && db.rows('CareMember').some((m) => m.displayName === 'Ana' && m.phoneE164 === '+525511112222'));
  for (let i = 0; i < MAX_ACTIVE_MEMBERS - 1; i++) await save({ displayName: `Persona ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, role: 'CAREGIVER', email: `p${i}@b.com` });
  const active = () => db.rows('CareMember').filter((m) => m.active !== false).length;
  check(`servidor: llega a ${MAX_ACTIVE_MEMBERS} miembros activos`, active() === MAX_ACTIVE_MEMBERS, String(active()));
  check('servidor: el miembro 31 se rechaza con un mensaje claro', (await save({ displayName: 'Extra', role: 'FAMILY', email: 'x@b.com' })) === LIMIT_MESSAGE.es && active() === MAX_ACTIVE_MEMBERS);
  const anyone = db.rows('CareMember').find((m) => m.displayName === 'Ana')!;
  await save({ active: false }, String(anyone.id));
  check('servidor: un inactivo no cuenta y deja agregar a otro', (await save({ displayName: 'Extra', role: 'FAMILY', email: 'x@b.com' })) === 'ok');
  check('servidor: reactivar a alguien con el círculo lleno se rechaza', (await save({ active: true }, String(anyone.id))) === LIMIT_MESSAGE.es);

  // --- Correo repetido dentro del círculo ---
  const team = [{ id: 'a', displayName: 'Gaby', email: 'Gaby@Casa.mx', active: true }, { id: 'b', displayName: 'Rosa', email: 'rosa@casa.mx', active: false }];
  check('correo repetido: se compara sin importar mayúsculas ni espacios, y no cuenta el mismo miembro', findDuplicateEmail(team, '  gaby@casa.MX ')?.id === 'a' && findDuplicateEmail(team, 'gaby@casa.mx', 'a') === null && findDuplicateEmail(team, 'nuevo@casa.mx') === null && findDuplicateEmail(team, '') === null);
  check('correo repetido: el mensaje dice quién lo usa; si está inactivo, sugiere reactivarlo (español e inglés)', /Gaby/.test(duplicateEmailMessage(team[0]).es) && /propio correo/.test(duplicateEmailMessage(team[0]).es) && /Reactívelo/.test(duplicateEmailMessage(team[1]).es) && /Reactivate them/.test(duplicateEmailMessage(team[1]).en));
  const db2 = createFakeClient();
  const circle2 = db2.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: [ADMIN], caregiverMembers: [] });
  const save2 = (fields: object, memberId?: string) =>
    saveMember(db2.client, { arguments: { careCircleId: circle2.id, memberId: memberId ?? null, fields: JSON.stringify(fields) }, identity: asAdmin, info: { fieldName: 'saveMember' } } as never).then(() => 'ok', (x: Error) => x.message);
  check('servidor: guarda el primer miembro con el correo en minúsculas y sin espacios', (await save2({ displayName: 'Gaby', role: 'FAMILY', email: ' Gaby@Casa.MX ' })) === 'ok' && db2.rows('CareMember')[0].email === 'gaby@casa.mx');
  check('servidor: rechaza agregar a otro con el mismo correo (aunque cambien mayúsculas)', /ya lo usa Gaby/.test(await save2({ displayName: 'Otra Gaby', role: 'CAREGIVER', email: 'GABY@casa.mx' })) && db2.rows('CareMember').length === 1);
  check('servidor: otro correo sí se puede', (await save2({ displayName: 'Rosa', role: 'CAREGIVER', email: 'rosa@casa.mx' })) === 'ok');
  const rosa = db2.rows('CareMember').find((m) => m.displayName === 'Rosa')!;
  check('servidor: al editar, no se puede quedar con el correo de otro; el propio sí', /ya lo usa Gaby/.test(await save2({ email: 'gaby@casa.mx' }, String(rosa.id))) && (await save2({ email: 'rosa@casa.mx', relationship: 'cuidadora' }, String(rosa.id))) === 'ok');
  await save2({ active: false }, String(rosa.id));
  check('servidor: si el correo es de alguien inactivo, pide reactivarlo en lugar de agregarlo otra vez', /inactivo/.test(await save2({ displayName: 'Rosa Nueva', role: 'CAREGIVER', email: 'rosa@casa.mx' })));
  const circle3 = db2.seed('CareCircle', { name: 'Otra casa', adminIdentity: ADMIN, familyMembers: [ADMIN], caregiverMembers: [] });
  const other = await saveMember(db2.client, { arguments: { careCircleId: circle3.id, memberId: null, fields: JSON.stringify({ displayName: 'Gaby', role: 'FAMILY', email: 'gaby@casa.mx' }) }, identity: asAdmin, info: { fieldName: 'saveMember' } } as never).then(() => 'ok', (x: Error) => x.message);
  check('servidor: el mismo correo en OTRO círculo sí se permite (quien ayuda a dos familias)', other === 'ok');
}
