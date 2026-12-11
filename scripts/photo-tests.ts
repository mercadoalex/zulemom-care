/**
 * Pruebas de las fotos de la familia (media-url: familyPhotos y removeFamilyPhoto) y del administrador del círculo
 * (circleAdmin). S3 va en memoria. Se llama desde logic-test.ts.
 */
import { mediaUrl, type PhotoView } from '../amplify/functions/media-url/logic';
import { circleAdmin } from '../amplify/functions/shared/membership';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;

export async function photoTests(check: Check) {
  check('admin: el campo manda; si falta, es quien registró (familyMembers[0])', circleAdmin({ adminIdentity: 'b::b', familyMembers: ['a::a', 'b::b'] }) === 'b::b' && circleAdmin({ familyMembers: ['a::a', 'b::b'] }) === 'a::a' && circleAdmin({ familyMembers: [] }) === null);

  const ADMIN = 'ale-sub::ale', GABY = 'gaby-sub::gaby', PACO = 'paco-sub::paco', ROSA = 'rosa-sub::rosa';
  const as = (id: string) => ({ sub: id.split('::')[0], username: id.split('::')[1] });
  const F = [ADMIN, GABY, PACO], C = [ROSA];
  const db = createFakeClient();
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: ADMIN, familyMembers: F, caregiverMembers: C });
  const base = { careCircleId: circle.id, familyMembers: F, caregiverMembers: C };
  const elder = db.seed('Elder', { ...base, name: 'Zulemom' });
  const e = { ...base, elderId: elder.id };
  const gabys = db.seed('FamilyPhoto', { ...e, s3Key: 'family-photos/g/1.jpg', caption: 'Sofi', uploadedByName: 'Gaby', uploaderIdentity: GABY, createdAt: '2026-12-10T10:00:00Z' });
  const pacos = db.seed('FamilyPhoto', { ...e, s3Key: 'family-photos/p/2.jpg', caption: 'Navidad', uploadedByName: 'Paco', uploaderIdentity: PACO, createdAt: '2026-12-11T10:00:00Z' });
  // Una "foto" que apunta a una receta: nunca se firma ni se borra.
  const sneaky = db.seed('FamilyPhoto', { ...e, s3Key: 'prescriptions/x/receta.jpg', uploadedByName: 'Paco', uploaderIdentity: PACO, createdAt: '2026-12-11T11:00:00Z' });

  const deleted: string[] = [];
  const deps = { signUrl: async (k: string) => `https://s3.test/${k}?firma`, deleteObject: async (k: string) => void deleted.push(k) };
  const call = (field: string, args: Record<string, string>, who: string) =>
    mediaUrl(db.client, deps, { arguments: args, identity: as(who), info: { fieldName: field } } as never).then((r) => r, (err: Error) => err.message);
  const list = async (who: string) => (await call('familyPhotos', { elderId: elder.id }, who)) as PhotoView[];

  const asGaby = await list(GABY);
  check('fotos: la familia ve las fotos con URL firmada, la más nueva primero', Array.isArray(asGaby) && asGaby.length === 2 && asGaby[0].caption === 'Navidad' && asGaby[0].url.startsWith('https://s3.test/family-photos/'), JSON.stringify(asGaby));
  check('fotos: una clave fuera de family-photos/ no se firma', Array.isArray(asGaby) && !asGaby.some((p) => p.id === sneaky.id));
  check('fotos: Gaby puede borrar la suya, no la de Paco', asGaby.find((p) => p.id === gabys.id)?.canDelete === true && asGaby.find((p) => p.id === pacos.id)?.canDelete === false);
  const asAdmin = await list(ADMIN);
  check('fotos: el administrador puede borrar cualquiera', asAdmin.every((p) => p.canDelete));
  const asRosa = await list(ROSA);
  check('fotos: la cuidadora las ve pero no borra ninguna', asRosa.length === 2 && asRosa.every((p) => !p.canDelete));
  check('fotos: alguien de fuera del círculo no las ve', (await call('familyPhotos', { elderId: elder.id }, 'x-sub::x')) === 'No autorizado');

  check('borrar: Gaby no puede borrar la de Paco', /Solo quien subió/.test(String(await call('removeFamilyPhoto', { photoId: pacos.id }, GABY))) && deleted.length === 0);
  check('borrar: la cuidadora no puede borrar', (await call('removeFamilyPhoto', { photoId: gabys.id }, ROSA)) === 'No autorizado' && deleted.length === 0);
  check('borrar: una clave fuera de family-photos/ no se borra', (await call('removeFamilyPhoto', { photoId: sneaky.id }, PACO)) === 'Foto no válida' && deleted.length === 0);
  const r1 = await call('removeFamilyPhoto', { photoId: gabys.id }, GABY);
  check('borrar: Gaby borra la suya (archivo y registro)', typeof r1 === 'object' && deleted.join() === 'family-photos/g/1.jpg' && !db.rows('FamilyPhoto').some((p) => p.id === gabys.id));
  const r2 = await call('removeFamilyPhoto', { photoId: pacos.id }, ADMIN);
  check('borrar: el administrador borra la de Paco', typeof r2 === 'object' && deleted.length === 2 && !db.rows('FamilyPhoto').some((p) => p.id === pacos.id));

  // Si el archivo no se pudo borrar, el registro se queda (se puede reintentar; no queda un archivo huérfano).
  const again = db.seed('FamilyPhoto', { ...e, s3Key: 'family-photos/g/3.jpg', uploadedByName: 'Gaby', uploaderIdentity: GABY });
  const fail = await mediaUrl(db.client, { ...deps, deleteObject: async () => { throw new Error('S3 caído'); } }, { arguments: { photoId: again.id }, identity: as(GABY), info: { fieldName: 'removeFamilyPhoto' } } as never).then(() => 'ok', (err: Error) => err.message);
  check('borrar: si S3 falla, el registro se queda', fail === 'S3 caído' && db.rows('FamilyPhoto').some((p) => p.id === again.id));
}
