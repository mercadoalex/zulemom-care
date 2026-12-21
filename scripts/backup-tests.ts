/** Respaldo (agencias y suplentes): validación compartida y saveBackupContact en el servidor. Se llama desde logic-test.ts. */
import { saveBackupContact } from '../amplify/functions/circle-write/logic';
import { MAX_BACKUPS, validateBackup } from '../amplify/functions/shared/backup-validation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function backupTests(check: Check) {
  const good = { name: 'Agencia Cuidarte & Co. 24h', kind: 'AGENCIA', phone: '55 1234 5678', email: 'agencia@correo.com', website: 'cuidarte.mx', notes: 'Avisar con 24 horas.' };
  check('respaldo: uno válido no tiene errores', Object.keys(validateBackup(good)).length === 0);
  check('respaldo: nombre obligatorio, largo y caracteres', !!validateBackup({ ...good, name: '' }).name && !!validateBackup({ ...good, name: 'A' }).name && !!validateBackup({ ...good, name: 'x'.repeat(81) }).name && !!validateBackup({ ...good, name: '<b>x</b>' }).name);
  check('respaldo: el tipo es Agencia o Suplente', !!validateBackup({ ...good, kind: 'OTRO' }).kind && !!validateBackup({ ...good, kind: undefined }).kind);
  check('respaldo: pide teléfono o correo, y revisa su formato', !!validateBackup({ ...good, phone: '', email: '' }).phone && Object.keys(validateBackup({ ...good, phone: '', email: 'a@b.mx' })).length === 0 && !!validateBackup({ ...good, phone: '123' }).phone && !!validateBackup({ ...good, email: 'a@b' }).email && !!validateBackup({ ...good, email: 'a@b.mx, c@d.mx' }).email);
  check('respaldo: sitio web como dirección, notas sin < > { }', !!validateBackup({ ...good, website: 'no es un sitio' }).website && Object.keys(validateBackup({ ...good, website: '' })).length === 0 && !!validateBackup({ ...good, notes: '{x}' }).notes && !!validateBackup({ ...good, notes: 'a'.repeat(201) }).notes);
  check('respaldo: parcial (desactivar) solo revisa lo que viene', Object.keys(validateBackup({}, { partial: true })).length === 0 && !!validateBackup({ name: '' }, { partial: true }).name);

  const db = createFakeClient();
  const FAM = 'fam-sub::fam', CARE = 'care-sub::care';
  const circle = db.seed('CareCircle', { name: 'Casa', familyMembers: [FAM], caregiverMembers: [CARE] });
  const save = (fields: object, backupId?: string, who = { sub: 'fam-sub', username: 'fam' }) =>
    saveBackupContact(db.client, { arguments: { careCircleId: circle.id, backupId: backupId ?? null, fields: JSON.stringify(fields) }, identity: who, fieldName: 'saveBackupContact' } as never).then(() => 'ok', (e: Error) => e.message);
  check('servidor: rechaza un correo mal escrito aunque la pantalla se lo salte', /correo/i.test(await save({ ...good, email: 'x' })));
  check('servidor: guarda con teléfono en E.164 y sitio como URL', (await save(good)) === 'ok' && db.rows('BackupContact').some((b) => b.phoneE164 === '+525512345678' && b.website === 'https://cuidarte.mx/' && b.active === true && (b.familyMembers as string[])[0] === FAM));
  const b = db.rows('BackupContact')[0];
  check('servidor: desactivar (solo active) no revalida lo demás', (await save({ active: false }, String(b.id))) === 'ok' && db.rows('BackupContact')[0].active === false);
  check('servidor: editar cambia el teléfono y vacía lo que se borra', (await save({ ...good, phone: '+14155550100', notes: '', website: '' }, String(b.id))) === 'ok' && db.rows('BackupContact')[0].phoneE164 === '+14155550100' && db.rows('BackupContact')[0].notes == null && db.rows('BackupContact')[0].website == null);
  check('servidor: la cuidadora no puede agregar', (await save(good, undefined, { sub: 'care-sub', username: 'care' })) === 'No autorizado');
  check('servidor: un campo desconocido es error', /no permitido/.test(await save({ ...good, familyMembers: ['x'] })));
  for (let i = 0; db.rows('BackupContact').length < MAX_BACKUPS; i++) db.seed('BackupContact', { careCircleId: circle.id, name: `Agencia ${i}`, kind: 'AGENCIA', email: 'a@b.mx', active: true, familyMembers: [FAM], caregiverMembers: [CARE] });
  check(`servidor: máximo ${MAX_BACKUPS} por círculo`, /Ya hay/.test(await save(good)));
}
