/**
 * Pruebas de las fotos de la familia (media-url: familyPhotos y removeFamilyPhoto) y del administrador del círculo
 * (circleAdmin). S3 va en memoria. Se llama desde logic-test.ts.
 */
import { isElderPhotoKey, isMedPhotoKey, mediaUrl, type PhotoView } from '../amplify/functions/media-url/logic';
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

  // Mensajes de voz: quien lo grabó o el administrador; nunca se borra un archivo fuera de family-voices/.
  {
    const gv = db.seed('FamilyVoice', { ...e, title: 'Mensaje de Gaby', recordedByName: 'Gaby', s3Key: 'family-voices/g/1.mp3', uploaderIdentity: GABY });
    const pv = db.seed('FamilyVoice', { ...e, title: 'Mensaje de Paco', recordedByName: 'Paco', s3Key: 'family-voices/p/2.mp3', uploaderIdentity: PACO });
    const old = db.seed('FamilyVoice', { ...e, title: 'Viejo', recordedByName: 'Sofi', s3Key: 'prescriptions/x/receta.jpg' });
    deleted.length = 0;
    check('voces: Gaby no borra la de Paco; la cuidadora no borra', /Solo quien grabó/.test(String(await call('removeFamilyVoice', { voiceId: pv.id }, GABY))) && (await call('removeFamilyVoice', { voiceId: gv.id }, ROSA)) === 'No autorizado' && deleted.length === 0);
    const r = await call('removeFamilyVoice', { voiceId: gv.id }, GABY);
    check('voces: Gaby borra la suya (registro y archivo)', (r as { deleted?: boolean }).deleted === true && deleted.join() === 'family-voices/g/1.mp3' && !db.rows('FamilyVoice').some((v) => v.id === gv.id));
    await call('removeFamilyVoice', { voiceId: old.id }, ADMIN);
    check('voces: el administrador borra cualquiera; una clave fuera de family-voices/ no se toca', deleted.length === 1 && !db.rows('FamilyVoice').some((v) => v.id === old.id));
  }


  // Fotos de las medicinas: solo la familia las pone o quita; la clave debe ser de medication-photos/ y llevar el id.
  {
    const med = db.seed('Medication', { ...e, name: 'Atorvastatina', schedule: ['21:00'] });
    const other = db.seed('Medication', { ...e, name: 'Losartán', schedule: ['09:00'] });
    const k1 = `medication-photos/us-east-1:abc/${med.id}-11111111-1111-4111-8111-111111111111.jpg`;
    const k2 = `medication-photos/us-east-1:abc/${med.id}-22222222-2222-4222-8222-222222222222.jpg`;
    check('clave de foto de medicina: carpeta, extensión y id de la medicina', isMedPhotoKey(k1, String(med.id)) && !isMedPhotoKey(k1, String(other.id)) && !isMedPhotoKey('family-photos/x/1.jpg') && !isMedPhotoKey('medication-photos/x/../y.jpg') && !isMedPhotoKey(`medication-photos/x/${med.id}-a.png`));
    deleted.length = 0;
    check('poner foto: la cuidadora no puede; una clave de otra medicina o de otra carpeta, tampoco', (await call('setMedicationPhoto', { medicationId: med.id, s3Key: k1 }, ROSA)) === 'No autorizado' && (await call('setMedicationPhoto', { medicationId: other.id, s3Key: k1 }, GABY)) === 'Foto no válida' && (await call('setMedicationPhoto', { medicationId: med.id, s3Key: 'prescriptions/x/receta.jpg' }, GABY)) === 'Foto no válida');
    await call('setMedicationPhoto', { medicationId: med.id, s3Key: k1 }, GABY);
    const asRosaMeds = (await call('medicationPhotos', { elderId: elder.id }, ROSA)) as Record<string, string>;
    check('la familia la pone y la cuidadora la ve firmada', asRosaMeds[med.id] === `https://s3.test/${k1}?firma` && !asRosaMeds[other.id], JSON.stringify(asRosaMeds));
    await call('setMedicationPhoto', { medicationId: med.id, s3Key: k2 }, PACO);
    check('cambiarla borra el archivo anterior', deleted.join() === k1 && db.rows('Medication').find((m) => m.id === med.id)?.photoKey === k2);
    await call('removeMedicationPhoto', { medicationId: med.id }, ADMIN);
    check('quitarla borra el archivo y la clave', deleted.join() === `${k1},${k2}` && !db.rows('Medication').find((m) => m.id === med.id)?.photoKey);
    // Revisión del archivo en el servidor: debe existir, ser JPEG (FF D8 FF) y pesar 2 MB o menos; si no, se borra.
    {
      const files: Record<string, { size: number; head: Uint8Array }> = {
        [`medication-photos/x/${med.id}-a.jpg`]: { size: 300_000, head: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) },
        [`medication-photos/x/${med.id}-png.jpg`]: { size: 300_000, head: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
        [`medication-photos/x/${med.id}-big.jpg`]: { size: 3 * 1024 * 1024, head: new Uint8Array([0xff, 0xd8, 0xff, 0xe1]) },
      };
      const gone: string[] = [];
      const strict = { ...deps, deleteObject: async (k: string) => void gone.push(k), inspectObject: async (k: string) => files[k] ?? null };
      const set = (key: string) => mediaUrl(db.client, strict, { arguments: { medicationId: med.id, s3Key: key }, identity: as(GABY), fieldName: 'setMedicationPhoto' } as never).then((r) => r, (err: Error) => err.message);
      check('servidor: un PNG con nombre .jpg se rechaza y se borra', (await set(`medication-photos/x/${med.id}-png.jpg`)) === 'La foto no es un JPEG.' && gone.join() === `medication-photos/x/${med.id}-png.jpg`);
      check('servidor: más de 2 MB se rechaza; si no existe, se avisa', (await set(`medication-photos/x/${med.id}-big.jpg`)) === 'La foto pesa más de 2 MB.' && (await set(`medication-photos/x/${med.id}-nada.jpg`)) === 'No se encontró la foto. Vuelva a subirla.');
      const ok = await set(`medication-photos/x/${med.id}-a.jpg`);
      check('servidor: un JPEG de 300 KB se acepta', typeof ok === 'object' && db.rows('Medication').find((m) => m.id === med.id)?.photoKey === `medication-photos/x/${med.id}-a.jpg`, JSON.stringify(ok));
    }
    check('alguien de fuera no ve las fotos de las medicinas', (await call('medicationPhotos', { elderId: elder.id }, 'x-sub::x')) === 'No autorizado');
  }


  // --- Foto de la persona: solo el administrador la pone o la quita; la ve todo el círculo ---
  {
    const key = (n: string) => `elder-photos/us-east-1:abc/${elder.id}-${n}.jpg`;
    check('clave de foto de la persona: carpeta, extensión y su id', isElderPhotoKey(key('1'), String(elder.id)) && !isElderPhotoKey(key('1'), 'otra') && !isElderPhotoKey(`family-photos/x/${elder.id}-1.jpg`) && !isElderPhotoKey(`elder-photos/x/../${elder.id}-1.jpg`));
    const files: Record<string, { size: number; head: Uint8Array }> = {
      [key('ok')]: { size: 200_000, head: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) },
      [key('ok2')]: { size: 200_000, head: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) },
      [key('png')]: { size: 200_000, head: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
    };
    const gone: string[] = [];
    const strict = { ...deps, deleteObject: async (k: string) => void gone.push(k), inspectObject: async (k: string) => files[k] ?? null };
    const run = (field: string, args: Record<string, string>, who: string) => mediaUrl(db.client, strict, { arguments: args, identity: as(who), info: { fieldName: field } } as never).then((r) => r, (err: Error) => err.message);
    check('foto de la persona: la familia que no administra y la cuidadora no pueden', /administrador/.test(String(await run('setElderPhoto', { elderId: elder.id, s3Key: key('ok') }, GABY))) && /administrador|No autorizado/.test(String(await run('setElderPhoto', { elderId: elder.id, s3Key: key('ok') }, ROSA))));
    check('foto de la persona: una clave de otra carpeta o de otra persona se rechaza', (await run('setElderPhoto', { elderId: elder.id, s3Key: `family-photos/x/${elder.id}-1.jpg` }, ADMIN)) === 'Foto no válida' && (await run('setElderPhoto', { elderId: elder.id, s3Key: `elder-photos/x/otra-1.jpg` }, ADMIN)) === 'Foto no válida');
    check('foto de la persona: un PNG con nombre .jpg se rechaza y se borra', (await run('setElderPhoto', { elderId: elder.id, s3Key: key('png') }, ADMIN)) === 'La foto no es un JPEG.' && gone.includes(key('png')));
    await run('setElderPhoto', { elderId: elder.id, s3Key: key('ok') }, ADMIN);
    check('foto de la persona: el administrador la pone y todo el círculo la ve firmada', (await run('elderPhoto', { elderId: elder.id }, ROSA)) === `https://s3.test/${key('ok')}?firma` && (await run('elderPhoto', { elderId: elder.id }, GABY)) === `https://s3.test/${key('ok')}?firma`);
    await run('setElderPhoto', { elderId: elder.id, s3Key: key('ok2') }, ADMIN);
    check('foto de la persona: cambiarla borra el archivo anterior', gone.includes(key('ok')) && db.rows('Elder').find((x) => x.id === elder.id)?.photoKey === key('ok2'));
    await run('removeElderPhoto', { elderId: elder.id }, ADMIN);
    check('foto de la persona: quitarla borra el archivo y la clave; sin foto devuelve null', gone.includes(key('ok2')) && !db.rows('Elder').find((x) => x.id === elder.id)?.photoKey && (await run('elderPhoto', { elderId: elder.id }, GABY)) === null);
    check('foto de la persona: alguien de fuera no la ve', (await run('elderPhoto', { elderId: elder.id }, 'x-sub::x')) === 'No autorizado');
  }
}
