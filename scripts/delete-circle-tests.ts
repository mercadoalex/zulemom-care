/**
 * Eliminar la cuenta (deleteCircle): la frase, quién puede, que se borre TODO el círculo y nada de otro, los archivos, las
 * cuentas de acceso (y las que se conservan), y que se pueda repetir si no alcanzó el tiempo. Cliente de Data en memoria.
 * Se llama desde logic-test.ts.
 */
import { deleteCircleAndData, type DeleteCircleDeps } from '../amplify/functions/delete-circle/logic';
import { CONFIRM_PHRASE, isConfirmed } from '../amplify/functions/shared/confirm';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function deleteCircleTests(check: Check) {
  check('la frase: sin importar mayúsculas, acentos ni espacios de más', isConfirmed('Si entiendo') && isConfirmed('  si   ENTIENDO ') && isConfirmed('Sí entiendo') && CONFIRM_PHRASE === 'Si entiendo');
  check('la frase: lo demás no cuenta', !isConfirmed('') && !isConfirmed('si') && !isConfirmed('Si entiendo.') && !isConfirmed('Si entiendo todo') && !isConfirmed(undefined) && !isConfirmed(null) && !isConfirmed(1));

  const db = createFakeClient();
  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby', ROSA = 'rosa-sub::rosa', OTRO = 'otro-sub::otro';
  const F = [ADMIN, GABY], C = [ROSA];
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: F, caregiverMembers: C });
  const m = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const mom = db.seed('Elder', { ...m, name: 'Zulemom' });
  const dad = db.seed('Elder', { ...m, name: 'Don Pepe' });
  for (const el of [mom, dad]) {
    const e = { ...m, elderId: el.id };
    db.seed('Medication', { ...e, name: 'Losartán', photoKey: `medication-photos/a/${el.name}.jpg`, sourcePrescriptionKey: `prescriptions/a/${el.name}.jpg` });
    db.seed('FamilyPhoto', { ...e, s3Key: `family-photos/a/${el.name}.jpg`, uploadedByName: 'Ale', uploaderIdentity: ADMIN });
    db.seed('FamilyVoice', { ...e, title: 'Hola', recordedByName: 'Ale', s3Key: `family-voices/a/${el.name}.mp3` });
    db.seed('CareLog', { ...e, type: 'NOTE', text: 'x' });
  }
  db.seed('TabletLink', { ...m, elderId: mom.id, code: 'AAAA-1111', expiresAt: '2030-01-01T00:00:00Z', status: 'LINKED', cognitoUsername: 'tablet-1', cognitoSub: 'tab-sub' });
  db.seed('TabletLink', { ...m, elderId: mom.id, code: 'BBBB-2222', expiresAt: '2030-01-01T00:00:00Z', status: 'PENDING' });
  db.seed('CareMember', { ...m, displayName: 'Alejandro', role: 'FAMILY', cognitoSub: 'ale-sub', active: true });
  const gabyM = db.seed('CareMember', { ...m, displayName: 'Gaby', role: 'FAMILY', cognitoSub: 'gaby-sub', active: true });
  db.seed('CareMember', { ...m, displayName: 'Rosa', role: 'CAREGIVER', cognitoSub: 'rosa-sub', active: true });
  db.seed('CareMember', { ...m, displayName: 'Sin cuenta', role: 'FAMILY', active: true });
  db.seed('NotificationPreference', { ...m, memberId: gabyM.id, dailyEmail: true });
  db.seed('BackupContact', { ...m, name: 'Agencia', kind: 'AGENCIA' });
  db.seed('ChangeLog', { careCircleId: circle.id, actorName: 'Gaby', kind: 'MEDICINA', text: 'x', at: '2026-12-01T00:00:00Z', familyMembers: F });
  db.seed('ChangeLog', { careCircleId: circle.id, actorName: 'Gaby', kind: 'MEDICINA', text: 'y', at: '2026-12-02T00:00:00Z', familyMembers: F });

  // Un memorial (de alguien que ya se dio de baja): sus fotos copiadas y su registro se borran con la cuenta.
  db.seed('Memorial', { careCircleId: circle.id, name: 'Abue Cleo', shareToken: 'tok', photoKeys: [`memorials/${circle.id}/f1.jpg`, `memorials/${circle.id}/f2.jpg`], profilePhotoKey: `memorials/${circle.id}/p.jpg`, familyMembers: F });

  // Otra familia en la misma plataforma: no se toca. Gaby también está en ese círculo (su cuenta se conserva).
  const other = db.seed('CareCircle', { name: 'Otra familia', adminIdentity: OTRO, familyMembers: [OTRO, GABY], caregiverMembers: [] });
  const om = { careCircleId: other.id, familyMembers: [OTRO, GABY], caregiverMembers: [] };
  const otherElder = db.seed('Elder', { ...om, name: 'Abuela' });
  db.seed('Medication', { ...om, elderId: otherElder.id, name: 'Otra', photoKey: 'medication-photos/z/otra.jpg' });
  db.seed('CareMember', { ...om, displayName: 'Gaby', role: 'FAMILY', cognitoSub: 'gaby-sub', active: true });
  db.seed('CareMember', { ...om, displayName: 'Otro', role: 'FAMILY', cognitoSub: 'otro-sub', active: true });

  const files: string[] = [];
  const users = new Map<string, string>([['ale-sub', 'u-ale'], ['gaby-sub', 'u-gaby'], ['rosa-sub', 'u-rosa'], ['otro-sub', 'u-otro'], ['tab-sub', 'tablet-1']]);
  const deleted: string[] = [];
  let clock = 0;
  const deps = (over: Partial<DeleteCircleDeps> = {}): DeleteCircleDeps => ({
    deleteObject: async (k) => void files.push(k),
    usernameBySub: async (sub) => users.get(sub) ?? null,
    deleteUser: async (u) => {
      deleted.push(u);
      for (const [k, v] of users) if (v === u) users.delete(k);
    },
    now: () => clock,
    ...over,
  });
  const run = (identity: unknown, confirm: unknown, id: string = circle.id as string, over: Partial<DeleteCircleDeps> = {}) =>
    deleteCircleAndData(db.client, deps(over), { arguments: { careCircleId: id, confirm }, identity, info: { fieldName: 'deleteCircle' } } as never).then((r) => r, (e: Error) => e.message);
  const asAdmin = { sub: 'ale-sub', username: 'ale' }, asGaby = { sub: 'gaby-sub', username: 'gaby' }, asRosa = { sub: 'rosa-sub', username: 'rosa' };
  const count = (model: string, careCircleId = circle.id) => db.rows(model).filter((r) => r.careCircleId === careCircleId).length;
  const MODELS = ['CareCircle', 'Elder', 'CareMember', 'NotificationPreference', 'BackupContact', 'ChangeLog', 'Memorial', 'Medication', 'FamilyPhoto', 'FamilyVoice', 'CareLog', 'TabletLink'];
  const totalBefore = MODELS.reduce((n, mo) => n + (mo === 'CareCircle' ? db.rows(mo).filter((r) => r.id === circle.id).length : count(mo)), 0);

  // --- Lo que NO borra ---
  check('sin la frase (o mal escrita) no borra nada', /Si entiendo/.test(String(await run(asAdmin, ''))) && /Si entiendo/.test(String(await run(asAdmin, 'borrar'))) && count('Elder') === 2 && files.length === 0 && deleted.length === 0);
  check('otro familiar, la cuidadora y un extraño NO pueden, ni con la frase', /administrador/.test(String(await run(asGaby, 'Si entiendo'))) && /administrador/.test(String(await run(asRosa, 'Si entiendo'))) && /administrador/.test(String(await run({ sub: 'x', username: 'x' }, 'Si entiendo'))) && count('Elder') === 2 && files.length === 0);

  // --- Se corta por tiempo y se repite ---
  clock = 1_000;
  const partial = (await run(asAdmin, 'Si entiendo', circle.id as string, { budgetMs: -1 })) as { done: boolean; deletedRecords: number };
  check('si no alcanza el tiempo, devuelve done: false con lo que alcanzó', partial.done === false && db.rows('CareCircle').some((c) => c.id === circle.id));

  // --- Borra todo, repitiendo hasta terminar ---
  let last = partial as unknown as { done: boolean; deletedRecords: number; deletedFiles: number; deletedAccounts: number; keptAccounts: number };
  const totals = { records: partial.deletedRecords, files: 0, accounts: 0, kept: 0 };
  for (let i = 0; i < 5 && !last.done; i++) {
    last = (await run(asAdmin, 'Si entiendo')) as typeof last;
    totals.records += last.deletedRecords;
  }
  check('al repetir termina: done: true', last.done === true);
  check('borró todo lo del círculo, modelo por modelo', MODELS.every((mo) => (mo === 'CareCircle' ? !db.rows(mo).some((r) => r.id === circle.id) : count(mo) === 0)), MODELS.map((mo) => `${mo}:${mo === 'CareCircle' ? db.rows(mo).filter((r) => r.id === circle.id).length : count(mo)}`).join(' '));
  check('contó los registros borrados (todos)', totals.records === totalBefore, `${totals.records} vs ${totalBefore}`);
  check('borró los archivos de las dos personas y los del memorial: fotos, voces, fotos de medicinas y recetas', files.sort().join() === ['family-photos/a/Don Pepe.jpg', 'family-photos/a/Zulemom.jpg', 'family-voices/a/Don Pepe.mp3', 'family-voices/a/Zulemom.mp3', 'medication-photos/a/Don Pepe.jpg', 'medication-photos/a/Zulemom.jpg', `memorials/${circle.id}/f1.jpg`, `memorials/${circle.id}/f2.jpg`, `memorials/${circle.id}/p.jpg`, 'prescriptions/a/Don Pepe.jpg', 'prescriptions/a/Zulemom.jpg'].sort().join(), files.join());
  check('borró las cuentas de la tableta, de Alejandro y de Rosa', ['tablet-1', 'u-ale', 'u-rosa'].every((u) => deleted.includes(u)) && new Set(deleted).size === deleted.length, deleted.join());
  check('conservó la cuenta de Gaby porque también está en otra familia', !deleted.includes('u-gaby') && users.has('gaby-sub'));

  // --- Otra familia intacta ---
  check('la otra familia queda intacta', db.rows('CareCircle').some((c) => c.id === other.id) && count('Elder', other.id as string) === 1 && count('Medication', other.id as string) === 1 && count('CareMember', other.id as string) === 2 && !files.some((f) => f.includes('otra')) && users.has('otro-sub'));

  // --- Repetir sobre un círculo que ya no existe ---
  const again = (await run(asAdmin, 'Si entiendo')) as { done: boolean; deletedRecords: number };
  check('repetir cuando ya no existe: done: true y no hace nada', again.done === true && again.deletedRecords === 0);
}
