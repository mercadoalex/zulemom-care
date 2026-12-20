/**
 * Historial de cambios: los textos (shared/changes.ts) y que circle-write anote cada cambio con quién lo hizo.
 * Cliente de Data en memoria. Se llama desde logic-test.ts.
 */
import { adminTransferText, changedKeys, elderChangeText, listText, medicationAddedText, medicationChangeText, memberAddedText, memberChangeText } from '../amplify/functions/shared/changes';
import { renameMe, saveElder, saveMedication, saveMember } from '../amplify/functions/circle-write/logic';
import { CIRCLE_MODELS } from '../amplify/functions/shared/membership';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function changesTests(check: Check) {
  // --- Textos (puro) ---
  check('lista: una, dos y tres hojas', listText([]) === 'sin horario' && listText(['08:00']) === '08:00' && listText(['08:00', '21:00']) === '08:00 y 21:00' && listText(['08:00', '14:00', '21:00']) === '08:00, 14:00 y 21:00');
  const los = { name: 'Losartán', dose: '50 mg', schedule: ['09:00'], purpose: 'la presión', instructions: 'Con agua', active: true };
  check('medicina nueva', medicationAddedText({ ...los, schedule: ['09:00', '21:00'] }) === 'agregó la medicina Losartán (50 mg, 09:00 y 21:00)' && medicationAddedText({ name: 'Gotas' }) === 'agregó la medicina Gotas');
  check('medicina: "Gaby cambió la dosis de Losartán"', medicationChangeText(los, { ...los, dose: '100 mg' }) === 'cambió la dosis de Losartán: 50 mg → 100 mg');
  check('medicina: dosis nueva donde no había, y quitarla', medicationChangeText({ ...los, dose: null }, los) === 'cambió la dosis de Losartán: sin dosis → 50 mg' && medicationChangeText(los, { ...los, dose: '' }) === 'cambió la dosis de Losartán: 50 mg → sin dosis');
  check('medicina: horario', medicationChangeText(los, { ...los, schedule: ['09:00', '21:00'] }) === 'cambió el horario de Losartán: 09:00 → 09:00 y 21:00');
  check('medicina: baja y reactivar', medicationChangeText(los, { ...los, active: false }) === 'dio de baja Losartán (ya no se toma)' && medicationChangeText({ ...los, active: false }, los) === 'reactivó Losartán');
  check('medicina: varios cambios a la vez', medicationChangeText(los, { ...los, dose: '100 mg', purpose: 'el corazón' }) === 'cambió la dosis de Losartán: 50 mg → 100 mg; cambió para qué es Losartán');
  check('medicina: sin cambios (o solo espacios) no anota nada', medicationChangeText(los, { ...los }) === null && medicationChangeText(los, { ...los, dose: ' 50 mg ' }) === null);
  check('medicina: solo el compartimento del pastillero', medicationChangeText({ ...los, compartments: ['MANANA'] }, { ...los, compartments: ['NOCHE'] }) === 'cambió el compartimento del pastillero de Losartán');
  check('persona: qué cambió, sin los valores', elderChangeText('Zulemom', ['allergies', 'doctorName']) === 'cambió los datos de Zulemom: las alergias y el médico' && elderChangeText('Zulemom', ['bpHighSystolic', 'bpLowSystolic']) === 'cambió los datos de Zulemom: los límites de presión');
  check('persona: pastillero', elderChangeText('Zulemom', ['pillbox'], true) === 'prendió el pastillero' && elderChangeText('Zulemom', ['pillbox'], false) === 'apagó el pastillero' && elderChangeText('Zulemom', []) === null);
  check('persona: solo cuentan los campos que de verdad cambiaron', JSON.stringify(changedKeys({ name: 'Z', notes: null, emergencyContacts: [{ name: 'A', phone: '1' }] }, { name: 'Z', notes: '', emergencyContacts: [{ phone: '1', name: 'A' }] })) === '["notes"]');
  check('equipo: agregar', memberAddedText('Rosa', 'CAREGIVER') === 'agregó a Rosa al equipo (cuidadora)' && memberAddedText('Paco', 'FAMILY') === 'agregó a Paco al equipo (familia)');
  check('equipo: el teléfono y el horario se anotan sin el número', memberChangeText({ phoneE164: '+525511111111', workFrom: '09:00', workTo: '16:00', workDays: [1] }, { phoneE164: '+525670003895', workFrom: '10:00', workTo: '16:00', workDays: [1] }, 'Rosa') === 'cambió el teléfono y el horario de Rosa');
  check('equipo: desactivar y reactivar', memberChangeText({ active: true }, { active: false }, 'Rosa') === 'desactivó a Rosa' && memberChangeText({ active: false }, { active: true }, 'Rosa') === 'reactivó a Rosa' && memberChangeText({ active: true, role: 'FAMILY' }, { active: true, role: 'FAMILY' }, 'Rosa') === null);
  // --- Los mismos textos en inglés ---
  check('inglés: lista y medicina nueva', listText(['08:00', '14:00', '21:00'], 'en') === '08:00, 14:00 and 21:00' && listText([], 'en') === 'no schedule' && medicationAddedText({ ...los, schedule: ['09:00', '21:00'] }, 'en') === 'added the medication Losartán (50 mg, 09:00 and 21:00)');
  check('inglés: "Gaby changed the dose of Losartán"', medicationChangeText(los, { ...los, dose: '100 mg' }, 'en') === 'changed the dose of Losartán: 50 mg → 100 mg' && medicationChangeText(los, { ...los, dose: '' }, 'en') === 'changed the dose of Losartán: 50 mg → no dose');
  check('inglés: horario, baja, reactivar y varios cambios', medicationChangeText(los, { ...los, schedule: ['09:00', '21:00'] }, 'en') === 'changed the schedule of Losartán: 09:00 → 09:00 and 21:00' && medicationChangeText(los, { ...los, active: false }, 'en') === 'stopped Losartán (no longer taken)' && medicationChangeText({ ...los, active: false }, los, 'en') === 'restarted Losartán' && medicationChangeText(los, { ...los, dose: '100 mg', purpose: 'x' }, 'en') === 'changed the dose of Losartán: 50 mg → 100 mg; changed what Losartán is for');
  check('inglés: persona, pastillero, equipo y ceder el papel', elderChangeText('Zulemom', ['allergies', 'doctorName'], null, 'en') === "changed Zulemom's details: the allergies and the doctor" && elderChangeText('Zulemom', ['pillbox'], true, 'en') === 'turned the pillbox on' && memberAddedText('Rosa', 'CAREGIVER', 'en') === 'added Rosa to the team (caregiver)' && memberChangeText({ phoneE164: '1', workFrom: '09:00' }, { phoneE164: '2', workFrom: '10:00' }, 'Rosa', 'en') === 'changed the phone and the schedule of Rosa' && memberChangeText({ active: true }, { active: false }, 'Rosa', 'en') === 'deactivated Rosa' && adminTransferText('Gaby', 'en') === 'handed the admin role to Gaby' && adminTransferText('Gaby') === 'cedió el papel de administrador a Gaby');
  check('ChangeLog entra a los cambios de membresía (solo familia)', CIRCLE_MODELS.some((m) => m.model === 'ChangeLog' && m.familyOnly));

  // --- circle-write anota cada cambio, con quién ---
  const db = createFakeClient();
  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby', ROSA = 'rosa-sub::rosa';
  const F = [ADMIN, GABY], C = [ROSA];
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: F, caregiverMembers: C });
  const m = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = db.seed('Elder', { ...m, name: 'Zulemom', displayName: 'Zulemom', pillbox: false });
  db.seed('CareMember', { ...m, displayName: 'Alejandro', role: 'FAMILY', cognitoSub: 'ale-sub', active: true });
  db.seed('CareMember', { ...m, displayName: 'Gaby', role: 'FAMILY', cognitoSub: 'gaby-sub', active: true });
  const rosaM = db.seed('CareMember', { ...m, displayName: 'Rosa', role: 'CAREGIVER', cognitoSub: 'rosa-sub', active: true });
  const asAdmin = { sub: 'ale-sub', username: 'ale' }, asGaby = { sub: 'gaby-sub', username: 'gaby' }, asRosa = { sub: 'rosa-sub', username: 'rosa' };
  const run = (fn: typeof saveElder, fieldName: string, identity: unknown, args: Record<string, unknown>) =>
    fn(db.client, { arguments: args, identity, info: { fieldName } } as never).then((r) => r as { id?: string }, (e: Error) => e.message);
  const med = (identity: unknown, fields: unknown, medicationId?: string) => run(saveMedication, 'saveMedication', identity, { elderId: elder.id, medicationId: medicationId ?? null, fields: JSON.stringify(fields) });
  const logs = () => db.rows('ChangeLog');

  const created = (await med(asGaby, { name: 'Losartán', dose: '50 mg', schedule: ['09:00'], compartments: ['MANANA'], active: true })) as { id: string };
  check('medicina nueva: la familia la agrega, hereda las listas y queda anotada con su nombre', !!created.id && (() => { const r = db.rows('Medication').find((x) => x.id === created.id)!; return JSON.stringify(r.familyMembers) === JSON.stringify(F) && r.elderId === elder.id; })() && logs().length === 1 && logs()[0].actorName === 'Gaby' && logs()[0].text === 'agregó la medicina Losartán (50 mg, 09:00)' && logs()[0].kind === 'MEDICINA' && logs()[0].about === 'Zulemom');
  await med(asGaby, { dose: '100 mg' }, created.id);
  check('el cambio se anota también en inglés', logs()[0].textEn === 'added the medication Losartán (50 mg, 09:00)');
  check('"Gaby cambió la dosis de Losartán": se guarda y se anota', db.rows('Medication').find((x) => x.id === created.id)!.dose === '100 mg' && logs().length === 2 && logs()[1].actorName === 'Gaby' && logs()[1].text === 'cambió la dosis de Losartán: 50 mg → 100 mg' && !!logs()[1].at && JSON.stringify(logs()[1].familyMembers) === JSON.stringify(F));
  await med(asGaby, { dose: '100 mg' }, created.id);
  check('guardar sin cambiar nada no llena el historial', logs().length === 2);
  check('la cuidadora NO puede cambiar medicinas y no deja rastro', (await med(asRosa, { dose: '1 mg' }, created.id)) === 'No autorizado' && db.rows('Medication').find((x) => x.id === created.id)!.dose === '100 mg' && logs().length === 2);
  check('campo desconocido o medicina de otra persona: error', /no permitido/.test(String(await med(asGaby, { familyMembers: ['x'] }, created.id))) && /no encontrada/.test(String(await run(saveMedication, 'saveMedication', asGaby, { elderId: elder.id, medicationId: 'otra', fields: '{}' }))));
  check('horas y compartimentos inválidos se rechazan', /Horas/.test(String(await med(asGaby, { schedule: ['9am'] }, created.id))) && /Compartimentos/.test(String(await med(asGaby, { compartments: ['MESA'] }, created.id))) && /Horas/.test(String(await med(asGaby, { schedule: ['09:00', '09:00'] }, created.id))));
  await med(asGaby, { active: false }, created.id);
  check('baja de una medicina', logs().at(-1)?.text === 'dio de baja Losartán (ya no se toma)');

  await run(saveElder, 'saveElder', asAdmin, { elderId: elder.id, fields: JSON.stringify({ allergies: 'penicilina', pillbox: false }) });
  check('persona: el cambio queda anotado sin el valor (datos de salud)', logs().at(-1)?.actorName === 'Alejandro' && logs().at(-1)?.text === 'cambió los datos de Zulemom: las alergias' && !/penicilina/.test(JSON.stringify(logs())));
  await run(saveElder, 'saveElder', asGaby, { elderId: elder.id, fields: JSON.stringify({ pillbox: true }) });
  check('persona: "Gaby prendió el pastillero"', logs().at(-1)?.actorName === 'Gaby' && logs().at(-1)?.text === 'prendió el pastillero');
  const n0 = logs().length;
  await run(saveElder, 'saveElder', asGaby, { elderId: elder.id, fields: JSON.stringify({ notes: 'x' }) });
  check('un cambio negado no deja rastro', logs().length === n0);

  await run(saveMember, 'saveMember', asAdmin, { memberId: rosaM.id, fields: JSON.stringify({ phoneE164: '+525670003895', workDays: [1, 3, 5] }) });
  check('equipo: se anota sin el teléfono', logs().at(-1)?.text === 'cambió el teléfono y el horario de Rosa' && !/5670003895/.test(JSON.stringify(logs())));
  await run(saveMember, 'saveMember', asAdmin, { careCircleId: circle.id, fields: JSON.stringify({ displayName: 'Paco', role: 'FAMILY', email: 'paco@correo.com' }) });
  check('equipo: agregar a alguien queda anotado', logs().at(-1)?.text === 'agregó a Paco al equipo (familia)');
  const n1 = logs().length;
  await run(saveMember, 'saveMember', asAdmin, { careCircleId: circle.id, fields: JSON.stringify({ displayName: 'Ale', role: 'FAMILY', cognitoSub: 'ale-sub' }) });
  check('equipo: el administrador que se registra a sí mismo no llena el historial', logs().length === n1);

  check('sin registro en el equipo: "Alguien de la familia"', await (async () => {
    await run(saveMedication, 'saveMedication', { sub: 'ale-sub', username: 'x' }, { elderId: elder.id, fields: JSON.stringify({ name: 'Otra' }) });
    for (const x of db.rows('CareMember').filter((r) => r.cognitoSub === 'ale-sub')) x.active = false;
    await run(saveMedication, 'saveMedication', asAdmin, { elderId: elder.id, fields: JSON.stringify({ name: 'Tercera' }) });
    return logs().at(-1)?.actorName === 'Alguien de la familia';
  })());
  await run(renameMe, 'renameMe', asGaby, { name: 'Gabriela' });
  check('renameMe no llena el historial', !logs().some((l) => /Gabriela/.test(String(l.text))));
}
