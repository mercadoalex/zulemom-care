/** Fotos y voces de la familia: validación compartida y addFamilyPhoto / addFamilyVoice en el servidor. Se llama desde logic-test.ts. */
import { mediaUrl } from '../amplify/functions/media-url/logic';
import { isFamilyPhotoKey, isFamilyVoiceKey, isMp3, MAX_FAMILY_PHOTOS, MAX_FAMILY_VOICES, validatePhoto, validateVoice } from '../amplify/functions/shared/media-validation';
import { createFakeClient } from './fake-data-client';

type Check = (name: string, ok: boolean, detail?: string) => void;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const MP3_ID3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const MP3_FRAME = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

export async function mediaTests(check: Check) {
  check('foto: pie opcional, máximo 80 y sin < > { }', Object.keys(validatePhoto({ caption: '' })).length === 0 && Object.keys(validatePhoto({ caption: 'Sofi, tu nieta, en su graduación' })).length === 0 && !!validatePhoto({ caption: 'x'.repeat(81) }).caption && !!validatePhoto({ caption: '<b>x</b>' }).caption);
  const good = { name: 'Sofi', relationship: 'nieta', message: 'Te quiero mucho.', durationSec: 12 };
  check('voz: una válida no tiene errores', Object.keys(validateVoice(good)).length === 0);
  check('voz: el nombre es obligatorio, sin números y no muy largo', !!validateVoice({ ...good, name: '' }).name && !!validateVoice({ ...good, name: 'Sofi2' }).name && !!validateVoice({ ...good, name: 'x'.repeat(61) }).name && !!validateVoice({ ...good, name: 'S' }).name);
  check('voz: parentesco solo letras, nota sin < > { }, duración entre 1 y 120 s', !!validateVoice({ ...good, relationship: 'nieta 2' }).relationship && !!validateVoice({ ...good, message: '{x}' }).message && !!validateVoice({ ...good, message: 'a'.repeat(201) }).message && !!validateVoice({ ...good, durationSec: 0 }).durationSec && !!validateVoice({ ...good, durationSec: 900 }).durationSec && Object.keys(validateVoice({ name: 'Sofi' })).length === 0);
  check('claves: foto .jpg en family-photos/<id>/, voz .mp3 en family-voices/<id>/, sin ..', isFamilyPhotoKey('family-photos/abc/1.jpg') && !isFamilyPhotoKey('prescriptions/abc/1.jpg') && !isFamilyPhotoKey('family-photos/abc/../x/1.jpg') && !isFamilyPhotoKey('family-photos/abc/1.png') && isFamilyVoiceKey('family-voices/abc/1.mp3') && !isFamilyVoiceKey('family-voices/1.mp3') && !isFamilyVoiceKey('family-photos/abc/1.mp3'));
  check('mp3: etiqueta ID3 o cabecera de cuadro; un JPEG no', isMp3(MP3_ID3) && isMp3(MP3_FRAME) && !isMp3(JPEG) && !isMp3(new Uint8Array()));

  const GABY = 'gaby-sub::gaby', ROSA = 'rosa-sub::rosa';
  const as = (id: string) => ({ sub: id.split('::')[0], username: id.split('::')[1] });
  const db = createFakeClient();
  const circle = db.seed('CareCircle', { name: 'Casa', adminIdentity: GABY, familyMembers: [GABY], caregiverMembers: [ROSA] });
  const base = { careCircleId: circle.id, familyMembers: [GABY], caregiverMembers: [ROSA] };
  const elder = db.seed('Elder', { ...base, name: 'Zulemom' });
  const files = new Map<string, { size: number; head: Uint8Array }>();
  const deleted: string[] = [];
  const deps = { signUrl: async (k: string) => k, deleteObject: async (k: string) => void deleted.push(k), inspectObject: async (k: string) => files.get(k) ?? null };
  const call = (field: string, args: Record<string, unknown>, who = GABY) =>
    mediaUrl(db.client, deps, { arguments: args, identity: as(who), fieldName: field } as never).then(() => 'ok', (e: Error) => e.message);

  files.set('family-photos/g/1.jpg', { size: 300_000, head: JPEG });
  const photo = { elderId: elder.id, s3Key: 'family-photos/g/1.jpg', caption: 'Sofi', uploadedByName: 'Gaby', width: 1200, height: 900 };
  check('servidor: rechaza un pie con símbolos aunque la pantalla se lo salte', /< > \{ \}/.test(await call('addFamilyPhoto', { ...photo, caption: '<script>' })));
  check('servidor: rechaza una clave que no es de family-photos/', /no válida/.test(await call('addFamilyPhoto', { ...photo, s3Key: 'prescriptions/g/1.jpg' })));
  check('servidor: rechaza una foto que no está en S3', /No se encontró/.test(await call('addFamilyPhoto', { ...photo, s3Key: 'family-photos/g/no.jpg' })));
  files.set('family-photos/g/grande.jpg', { size: 5_000_000, head: JPEG });
  check('servidor: rechaza una foto de más de 4 MB y la borra de S3', /4 MB/.test(await call('addFamilyPhoto', { ...photo, s3Key: 'family-photos/g/grande.jpg' })) && deleted.includes('family-photos/g/grande.jpg'));
  files.set('family-photos/g/falsa.jpg', { size: 1000, head: MP3_ID3 });
  check('servidor: rechaza un archivo que no es JPEG y lo borra de S3', /no es un JPEG/.test(await call('addFamilyPhoto', { ...photo, s3Key: 'family-photos/g/falsa.jpg' })) && deleted.includes('family-photos/g/falsa.jpg'));
  check('servidor: la cuidadora no puede subir fotos', (await call('addFamilyPhoto', photo, ROSA)) === 'No autorizado');
  check('servidor: guarda la foto con quién la subió y las listas del círculo', (await call('addFamilyPhoto', photo)) === 'ok' && db.rows('FamilyPhoto').some((p) => p.s3Key === photo.s3Key && p.uploaderIdentity === GABY && p.caption === 'Sofi' && (p.caregiverMembers as string[])[0] === ROSA));
  check('servidor: la misma foto no se registra dos veces', /ya está registrada/.test(await call('addFamilyPhoto', photo)));
  for (let i = 0; db.rows('FamilyPhoto').length < MAX_FAMILY_PHOTOS; i++) db.seed('FamilyPhoto', { ...base, elderId: elder.id, s3Key: `family-photos/g/x${i}.jpg`, uploadedByName: 'Gaby', uploaderIdentity: GABY });
  files.set('family-photos/g/2.jpg', { size: 1000, head: JPEG });
  check(`servidor: máximo ${MAX_FAMILY_PHOTOS} fotos por persona`, /Ya hay/.test(await call('addFamilyPhoto', { ...photo, s3Key: 'family-photos/g/2.jpg' })));

  files.set('family-voices/g/1.mp3', { size: 400_000, head: MP3_FRAME });
  const voice = { elderId: elder.id, fields: JSON.stringify({ ...good, s3Key: 'family-voices/g/1.mp3' }) };
  check('servidor: rechaza un nombre con números aunque la pantalla se lo salte', /letras|Solo/i.test(await call('addFamilyVoice', { elderId: elder.id, fields: JSON.stringify({ ...good, name: 'Sofi2', s3Key: 'family-voices/g/1.mp3' }) })));
  check('servidor: rechaza un campo desconocido', /no permitido/.test(await call('addFamilyVoice', { elderId: elder.id, fields: JSON.stringify({ ...good, s3Key: 'family-voices/g/1.mp3', playCount: 99 }) })));
  check('servidor: rechaza un audio que no es de family-voices/', /no válido/.test(await call('addFamilyVoice', { elderId: elder.id, fields: JSON.stringify({ ...good, s3Key: 'family-photos/g/1.jpg' }) })));
  files.set('family-voices/g/falso.mp3', { size: 1000, head: JPEG });
  check('servidor: rechaza un archivo que no es MP3 y lo borra de S3', /no es un MP3/.test(await call('addFamilyVoice', { elderId: elder.id, fields: JSON.stringify({ ...good, s3Key: 'family-voices/g/falso.mp3' }) })) && deleted.includes('family-voices/g/falso.mp3'));
  files.set('family-voices/g/grande.mp3', { size: 4_000_000, head: MP3_ID3 });
  check('servidor: rechaza un audio de más de 3 MB', /3 MB/.test(await call('addFamilyVoice', { elderId: elder.id, fields: JSON.stringify({ ...good, s3Key: 'family-voices/g/grande.mp3' }) })));
  check('servidor: la cuidadora no puede grabar mensajes', (await call('addFamilyVoice', voice, ROSA)) === 'No autorizado');
  check('servidor: guarda el mensaje con título, quien lo grabó y playCount 0', (await call('addFamilyVoice', voice)) === 'ok' && db.rows('FamilyVoice').some((v) => v.s3Key === 'family-voices/g/1.mp3' && v.title === 'Mensaje de Sofi' && v.uploaderIdentity === GABY && v.playCount === 0 && v.message === 'Te quiero mucho.'));
  check('servidor: el mismo audio no se registra dos veces', /ya está registrado/.test(await call('addFamilyVoice', voice)));
  for (let i = 0; db.rows('FamilyVoice').length < MAX_FAMILY_VOICES; i++) db.seed('FamilyVoice', { ...base, elderId: elder.id, title: `v${i}`, recordedByName: 'x', s3Key: `family-voices/g/x${i}.mp3`, playCount: 0 });
  files.set('family-voices/g/2.mp3', { size: 1000, head: MP3_FRAME });
  check(`servidor: máximo ${MAX_FAMILY_VOICES} mensajes por persona`, /Ya hay/.test(await call('addFamilyVoice', { elderId: elder.id, fields: JSON.stringify({ ...good, s3Key: 'family-voices/g/2.mp3' }) })));
}
