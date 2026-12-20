/**
 * Quién puede cambiar los datos de la persona y del equipo (circle-write) y las preferencias de aviso de otros.
 * Cliente de Data en memoria: se prueba la lógica de la Lambda, NO las reglas de AppSync. Se llama desde logic-test.ts.
 */
import { cleanFields, ELDER_SPEC, MEMBER_SPEC, renameMe, saveElder, saveMember, transferAdmin } from '../amplify/functions/circle-write/logic';
import { saveNotificationPrefs } from '../amplify/functions/notification-prefs/logic';
import { createFakeClient } from './fake-data-client';
import { fieldNameOf } from '../amplify/functions/shared/appsync';
import { readdirSync, readFileSync } from 'node:fs';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function circleWriteTests(check: Check) {
  // --- cleanFields (puro) ---
  const throws = (f: () => unknown) => {
    try {
      f();
      return false;
    } catch {
      return true;
    }
  };
  check('campos: los permitidos pasan y null borra', JSON.stringify(cleanFields(ELDER_SPEC, { name: 'Zulemom', birthYear: 1940, notes: null, pillbox: true })) === JSON.stringify({ name: 'Zulemom', birthYear: 1940, notes: null, pillbox: true }));
  check('campos: uno desconocido es error (no se ignora): listas de miembros, ids, cognitoSub', throws(() => cleanFields(ELDER_SPEC, { familyMembers: ['x::x'] })) && throws(() => cleanFields(ELDER_SPEC, { careCircleId: 'otro' })) && throws(() => cleanFields(MEMBER_SPEC, { cognitoSub: 'x' })) && throws(() => cleanFields(MEMBER_SPEC, { caregiverMembers: ['x'] })));
  check('campos: tipos incorrectos se rechazan', throws(() => cleanFields(ELDER_SPEC, { birthYear: '1940' })) && throws(() => cleanFields(ELDER_SPEC, { pillbox: 'sí' })) && throws(() => cleanFields(MEMBER_SPEC, { role: 'ADMIN' })) && throws(() => cleanFields(MEMBER_SPEC, { workFrom: '9am' })) && throws(() => cleanFields(MEMBER_SPEC, { workDays: [7] })) && throws(() => cleanFields(ELDER_SPEC, { emergencyContacts: [{ name: 'x' }] })) && throws(() => cleanFields(ELDER_SPEC, { notes: 'x'.repeat(2001) })));
  check('campos: contactos de emergencia y horario válidos pasan', !throws(() => cleanFields(ELDER_SPEC, { emergencyContacts: [{ name: 'Gaby', phone: '+525554352315', relationship: 'hija' }] })) && !throws(() => cleanFields(MEMBER_SPEC, { role: 'CAREGIVER', workDays: [1, 3, 5], workFrom: '09:00', workTo: '16:00' })));

  // --- Quién escribe ---
  const db = createFakeClient();
  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby', ROSA = 'rosa-sub::rosa';
  const F = [ADMIN, GABY], C = [ROSA];
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: F, caregiverMembers: C });
  const m = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = db.seed('Elder', { ...m, name: 'Zulemom', pillbox: false });
  const rosaM = db.seed('CareMember', { ...m, displayName: 'Rosa', role: 'CAREGIVER', cognitoSub: 'rosa-sub', active: true });
  const gabyM = db.seed('CareMember', { ...m, displayName: 'Gaby', role: 'FAMILY', cognitoSub: 'gaby-sub', active: true });
  const asAdmin = { sub: 'ale-sub', username: 'ale' }, asGaby = { sub: 'gaby-sub', username: 'gaby' }, asRosa = { sub: 'rosa-sub', username: 'rosa' }, asOther = { sub: 'x-sub', username: 'x' };
  type Fn = typeof saveElder;
  const run = (fn: Fn, fieldName: string, identity: unknown, args: Record<string, unknown>) =>
    fn(db.client, { arguments: args, identity, info: { fieldName } } as never).then(() => 'ok', (e: Error) => e.message);
  const elderSave = (identity: unknown, fields: unknown, extra: Record<string, unknown> = { elderId: elder.id }) => run(saveElder, 'saveElder', identity, { fields: JSON.stringify(fields), ...extra });
  const memberSave = (identity: unknown, fields: unknown, extra: Record<string, unknown> = { memberId: rosaM.id }) => run(saveMember, 'saveMember', identity, { fields: JSON.stringify(fields), ...extra });
  const elderRow = () => db.rows('Elder').find((e) => e.id === elder.id)!;

  check('persona: el administrador cambia sus datos', (await elderSave(asAdmin, { allergies: 'penicilina', repositionHours: 3 })) === 'ok' && elderRow().allergies === 'penicilina' && elderRow().repositionHours === 3);
  const denied = await elderSave(asGaby, { allergies: 'nada' });
  check('persona: otro miembro de la familia NO puede cambiar los datos', /administrador/.test(denied) && elderRow().allergies === 'penicilina', denied);
  check('persona: la cuidadora y un extraño NO pueden', /administrador/.test(await elderSave(asRosa, { notes: 'x' })) && /administrador/.test(await elderSave(asOther, { notes: 'x' })));
  check('persona: cualquier miembro de la familia puede prender el pastillero', (await elderSave(asGaby, { pillbox: true })) === 'ok' && elderRow().pillbox === true);
  check('persona: la cuidadora y un extraño NO pueden tocar el pastillero', (await elderSave(asRosa, { pillbox: false })) === 'No autorizado' && (await elderSave(asOther, { pillbox: false })) === 'No autorizado' && elderRow().pillbox === true);
  check('persona: pastillero junto con otro dato ya es cosa del administrador', /administrador/.test(await elderSave(asGaby, { pillbox: false, notes: 'x' })) && elderRow().pillbox === true);
  check('persona: nadie reasigna listas de miembros ni el círculo (ni el administrador)', /no permitido/.test(await elderSave(asAdmin, { familyMembers: ['x::x'] })) && /no permitido/.test(await elderSave(asAdmin, { careCircleId: 'otro' })) && JSON.stringify(elderRow().familyMembers) === JSON.stringify(F));
  check('persona: el nombre no queda vacío', /Escriba el nombre/.test(await elderSave(asAdmin, { name: '  ' })));

  const before = db.rows('Elder').length;
  check('persona nueva: solo el administrador del círculo la registra', /administrador/.test(await elderSave(asGaby, { name: 'Otra' }, { careCircleId: circle.id })) && db.rows('Elder').length === before);
  check('persona nueva: el administrador la registra y hereda las listas del círculo', (await elderSave(asAdmin, { name: 'Don Pepe', displayName: 'Pepe' }, { careCircleId: circle.id })) === 'ok' && (() => { const e = db.rows('Elder').find((x) => x.name === 'Don Pepe'); return !!e && JSON.stringify(e.familyMembers) === JSON.stringify(F) && JSON.stringify(e.caregiverMembers) === JSON.stringify(C) && e.careCircleId === circle.id; })());

  check('equipo: el administrador cambia a un miembro (horario de Rosa)', (await memberSave(asAdmin, { workDays: [1, 3, 5], workFrom: '09:00', workTo: '16:00', phoneE164: '+525670003895' })) === 'ok' && JSON.stringify(db.rows('CareMember').find((x) => x.id === rosaM.id)!.workDays) === '[1,3,5]');
  check('equipo: otro miembro de la familia y la cuidadora NO pueden', /administrador/.test(await memberSave(asGaby, { phoneE164: '+520000000000' })) && /administrador/.test(await memberSave(asRosa, { role: 'FAMILY' })) && db.rows('CareMember').find((x) => x.id === rosaM.id)!.phoneE164 === '+525670003895');
  check('equipo: la identidad (cognitoSub) no se cambia por esta vía, ni siquiera el administrador', /cognitoSub/.test(await memberSave(asAdmin, { cognitoSub: 'ale-sub' })) && db.rows('CareMember').find((x) => x.id === rosaM.id)!.cognitoSub === 'rosa-sub');
  check('equipo: agregar a alguien solo lo hace el administrador, y hereda las listas', /administrador/.test(await memberSave(asGaby, { displayName: 'Paco', role: 'FAMILY' }, { careCircleId: circle.id })) && (await memberSave(asAdmin, { displayName: 'Paco', role: 'FAMILY', email: 'paco@x.mx' }, { careCircleId: circle.id })) === 'ok' && (() => { const p = db.rows('CareMember').find((x) => x.displayName === 'Paco'); return !!p && JSON.stringify(p.familyMembers) === JSON.stringify(F) && !p.cognitoSub; })());
  check('equipo: al registrarse, el administrador se liga a sí mismo, y solo a sí mismo', (await memberSave(asAdmin, { displayName: 'Ale', role: 'FAMILY', cognitoSub: 'ale-sub' }, { careCircleId: circle.id })) === 'ok' && db.rows('CareMember').find((x) => x.displayName === 'Ale')?.cognitoSub === 'ale-sub' && /ligarse/.test(await memberSave(asAdmin, { displayName: 'Falso', cognitoSub: 'gaby-sub' }, { careCircleId: circle.id })) && !db.rows('CareMember').some((x) => x.displayName === 'Falso'));
  check('equipo: reactivar a alguien (active) lo hace el administrador', (await memberSave(asAdmin, { active: false })) === 'ok' && (await memberSave(asAdmin, { active: true })) === 'ok');

  const ren = (identity: unknown, name: string) => run(renameMe, 'renameMe', identity, { name });
  check('renameMe: cada quien cambia su nombre, y solo el suyo', (await ren(asGaby, 'Gabriela')) === 'ok' && db.rows('CareMember').find((x) => x.id === gabyM.id)!.displayName === 'Gabriela' && db.rows('CareMember').find((x) => x.id === rosaM.id)!.displayName === 'Rosa');
  check('renameMe: sin nombre o sin sesión, no', /nombre/.test(await ren(asGaby, '  ')) && /autorizado/.test(await ren({}, 'X')));

  // --- Preferencias de aviso: administrador o el propio miembro ---
  const prefs = (identity: unknown, memberId: unknown) =>
    saveNotificationPrefs(db.client, { arguments: { memberId, dailyEmail: true, smsAlerts: false, quietStart: null, quietEnd: null }, identity, info: { fieldName: 'saveNotificationPrefs' } } as never).then(() => 'ok', (e: Error) => e.message);
  const adminM = db.rows('CareMember').find((x) => x.displayName === 'Ale')!;
  db.rows('CareMember').find((x) => x.id === gabyM.id)!.email = 'gaby@x.mx';
  adminM.email = 'ale@x.mx';
  check('avisos: otro miembro de la familia NO activa los de otra persona', (await prefs(asGaby, adminM.id)) === 'No autorizado');
  check('avisos: el administrador sí los cambia a cualquiera', (await prefs(asAdmin, gabyM.id)) === 'ok');
  check('avisos: cada quien cambia los suyos', (await prefs(asGaby, gabyM.id)) === 'ok');

  // --- Ceder el papel de administrador ---
  const transfer = (identity: unknown, memberId: unknown, careCircleId: unknown = circle.id) => run(transferAdmin, 'transferAdmin', identity, { careCircleId, memberId });
  const circleRow = () => db.rows('CareCircle').find((c) => c.id === circle.id)!;
  check('ceder: otro familiar NO puede quedarse con el papel', /administrador/.test(await transfer(asGaby, gabyM.id)) && circleRow().adminIdentity === ADMIN);
  check('ceder: la cuidadora y un extraño tampoco', /administrador/.test(await transfer(asRosa, gabyM.id)) && /administrador/.test(await transfer(asOther, gabyM.id)));
  check('ceder: no se puede ceder a una cuidadora ni a quien no existe', /familia que ya tiene acceso/.test(await transfer(asAdmin, rosaM.id)) && /familia que ya tiene acceso/.test(await transfer(asAdmin, 'no-existe')) && circleRow().adminIdentity === ADMIN);
  const sinCuenta = db.seed('CareMember', { ...m, displayName: 'Paco', role: 'FAMILY', active: true });
  check('ceder: no se puede ceder a quien todavía no tiene cuenta', /familia que ya tiene acceso/.test(await transfer(asAdmin, sinCuenta.id)));
  const aleM = db.rows('CareMember').find((x) => x.cognitoSub === 'ale-sub' && x.role === 'FAMILY');
  check('ceder: no se puede ceder a uno mismo', !!aleM && /ya es el administrador/.test(String(await transfer(asAdmin, aleM.id))));
  const ceded = await transfer(asAdmin, gabyM.id);
  check('ceder: el administrador cede a Gaby (ya se llama Gabriela) y queda anotado', circleRow().adminIdentity === GABY && db.rows('ChangeLog').at(-1)?.text === 'cedió el papel de administrador a Gabriela', JSON.stringify([ceded, circleRow().adminIdentity, db.rows('ChangeLog').at(-1)?.text]));
  check('ceder: ya cedido, el anterior pierde sus permisos y Gaby los gana', /administrador/.test(await elderSave(asAdmin, { notes: 'x' })) && (await elderSave(asGaby, { notes: 'y' })) === 'ok' && /administrador/.test(await transfer(asAdmin, gabyM.id)));

  // --- El nombre de la operación: Amplify Gen 2 lo manda en `fieldName`, sin `info` (así falló "reading 'fieldName'") ---
  check('operación: se lee de fieldName (Gen 2) y de info.fieldName (pruebas)', fieldNameOf({ fieldName: 'saveMember' }) === 'saveMember' && fieldNameOf({ info: { fieldName: 'saveElder' } }) === 'saveElder' && fieldNameOf({}) === undefined);
  const handlers = readdirSync('amplify/functions', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `amplify/functions/${d.name}/handler.ts`).filter((f) => { try { readFileSync(f); return true; } catch { return false; } });
  const bad = handlers.filter((f) => /event\.info\./.test(readFileSync(f, 'utf8')));
  check('operación: ningún handler lee event.info directo (usar fieldNameOf)', bad.length === 0, bad.join(', '));
}
