import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, callerSub, isCaller, isListed } from '../shared/auth';
import { circleAdmin } from '../shared/membership';
import { fieldNameOf } from '../shared/appsync';
import { firstError, isFamilyPhotoKey, isFamilyVoiceKey, isMp3, MAX_FAMILY_PHOTOS, MAX_FAMILY_VOICES, PHOTO_LIMITS, PHOTOS_LIMIT_MESSAGE, validatePhoto, validateVoice, VOICE_LIMITS, VOICES_LIMIT_MESSAGE } from '../shared/media-validation';
import { MEMORIAL_FIELDS, memorialOp } from './memorial';

export type MediaDeps = {
  /** URL para ver o escuchar una clave de S3 (en la Lambda, prefirmada por 1 h). */
  signUrl: (key: string) => Promise<string>;
  /** Borra el archivo de S3. */
  deleteObject: (key: string) => Promise<void>;
  /** Copia un archivo de S3 (para el memorial). */
  copyObject?: (from: string, to: string) => Promise<void>;
  /** Tamaño en bytes y primeros bytes del archivo (para revisar que sea un JPEG). Sin esto no se revisa (pruebas viejas). */
  inspectObject?: (key: string) => Promise<{ size: number; head: Uint8Array } | null>;
};

/** Una foto de medicina ya preparada por la app pesa 200-400 KB; 2 MB deja margen sin aceptar cualquier cosa. */
export const MED_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
/** Un JPEG empieza con FF D8 FF. */
const isJpeg = (head: Uint8Array) => head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;

export type PhotoView = {
  id: string;
  url: string;
  caption: string | null;
  uploadedByName: string;
  createdAt: string;
  width: number | null;
  height: number | null;
  /** Quien llama puede borrarla: la subió o es el administrador. */
  canDelete: boolean;
};

/** La clave la escribe el cliente al crear la foto: solo se firma o se borra si es de la carpeta de fotos. */
const PHOTO_PREFIX = 'family-photos/';
const isPhotoKey = (key: string) => key.startsWith(PHOTO_PREFIX) && !key.includes('..');
const isVoiceKey = (key: string) => key.startsWith('family-voices/') && !key.includes('..');
/**
 * Foto de una medicina: `medication-photos/<identityId>/<medicationId>-<uuid>.jpg`. El nombre lleva el id de la medicina
 * y un uuid: nadie puede ligar a su medicina la foto de otra (habría que adivinar los dos ids).
 */
export const isMedPhotoKey = (key: string, medicationId?: string) =>
  /^medication-photos\/[^/]+\/[^/]+\.jpg$/.test(key) && !key.includes('..') && (!medicationId || key.split('/')[2].startsWith(`${medicationId}-`));

/** Foto de la persona: `elder-photos/<identityId>/<elderId>-<uuid>.jpg` (el nombre lleva el id de la persona). */
export const isElderPhotoKey = (key: string, elderId?: string) =>
  /^elder-photos\/[^/]+\/[^/]+\.jpg$/.test(key) && !key.includes('..') && (!elderId || key.split('/')[2].startsWith(`${elderId}-`));

/**
 * Operaciones de media-url. La Lambda entra a Data y a S3 por IAM, así que aquí se comprueba quién llama.
 *  - voiceUrl(voiceId):          URL de una voz de la familia. Miembros del círculo.
 *  - familyPhotos(elderId):      fotos de la persona con su URL, de la más nueva a la más vieja. Miembros del círculo.
 *  - addFamilyPhoto(elderId, s3Key, caption, ...): registra una foto ya subida a S3, tras revisar el archivo. La familia.
 *  - addFamilyVoice(elderId, fields): registra un mensaje de voz ya subido a S3, tras revisar el archivo. La familia.
 *  - removeFamilyPhoto(photoId): borra el registro y el archivo. Quien la subió o el administrador del círculo.
 *  - removeFamilyVoice(voiceId): igual, para un mensaje de voz.
 *  - medicationPhotos(elderId):  { [medicationId]: url } de las fotos de sus medicinas. Miembros del círculo.
 *  - setMedicationPhoto / removeMedicationPhoto(medicationId): la familia pone, cambia o quita la foto de una medicina.
 *  - elderPhoto(elderId): URL de la foto de la persona (o null). Miembros del círculo.
 *  - setElderPhoto / removeElderPhoto(elderId): el administrador del círculo pone, cambia o quita la foto de la persona.
 */
export async function mediaUrl(client: DataClient, deps: MediaDeps, event: AppSyncResolverEvent<Record<string, string>>): Promise<unknown> {
  const field = fieldNameOf(event);
  const a = event.arguments;

  if (field && MEMORIAL_FIELDS.includes(field)) return memorialOp(client, deps, event as never, field);

  if (field === 'voiceUrl') {
    const { data: voice } = must(await client.models.FamilyVoice.get({ id: a.voiceId }), 'FamilyVoice.get');
    if (!voice) throw new Error('Mensaje no encontrado');
    assertMember(voice, event.identity);
    return deps.signUrl(voice.s3Key);
  }

  if (field === 'familyPhotos') {
    const { data: elder } = must(await client.models.Elder.get({ id: a.elderId }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity);
    const { data: circle } = must(await client.models.CareCircle.get({ id: elder.careCircleId }), 'CareCircle.get');
    const admin = circle ? circleAdmin(circle) : null;
    const rows = [];
    let nextToken: string | null | undefined;
    do {
      const res = must(await client.models.FamilyPhoto.listFamilyPhotoByElderId({ elderId: elder.id }, { limit: 200, ...(nextToken ? { nextToken } : {}) }), 'FamilyPhoto');
      rows.push(...res.data);
      nextToken = res.nextToken;
    } while (nextToken);
    const photos = rows.filter((p) => isPhotoKey(p.s3Key)).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return Promise.all(
      photos.map(async (p): Promise<PhotoView> => ({
        id: p.id,
        url: await deps.signUrl(p.s3Key),
        caption: p.caption ?? null,
        uploadedByName: p.uploadedByName,
        createdAt: p.createdAt,
        width: p.width ?? null,
        height: p.height ?? null,
        canDelete: (isCaller(p.uploaderIdentity, event.identity) || isCaller(admin, event.identity)) && isListed([elder.familyMembers], event.identity),
      })),
    );
  }

  if (field === 'removeFamilyPhoto') {
    const { data: photo } = must(await client.models.FamilyPhoto.get({ id: a.photoId }), 'FamilyPhoto.get');
    if (!photo) throw new Error('Foto no encontrada');
    assertMember(photo, event.identity, true);
    const { data: circle } = must(await client.models.CareCircle.get({ id: photo.careCircleId }), 'CareCircle.get');
    if (!isCaller(photo.uploaderIdentity, event.identity) && (!circle || !isCaller(circleAdmin(circle), event.identity))) throw new Error('Solo quien subió la foto o el administrador pueden borrarla.');
    if (!isPhotoKey(photo.s3Key)) throw new Error('Foto no válida');
    // El archivo primero: si falla, el registro sigue y se puede reintentar (no queda un archivo huérfano).
    await deps.deleteObject(photo.s3Key);
    const res = await client.models.FamilyPhoto.delete({ id: photo.id });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    return { id: photo.id, deleted: true };
  }

  if (field === 'medicationPhotos') {
    const { data: elder } = must(await client.models.Elder.get({ id: a.elderId }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity);
    const { data: meds } = must(await client.models.Medication.listMedicationByElderId({ elderId: elder.id }), 'Medication');
    const out: Record<string, string> = {};
    for (const m of meds) if (m.photoKey && isMedPhotoKey(m.photoKey, m.id)) out[m.id] = await deps.signUrl(m.photoKey);
    return out;
  }

  if (field === 'setMedicationPhoto' || field === 'removeMedicationPhoto') {
    const { data: med } = must(await client.models.Medication.get({ id: a.medicationId }), 'Medication.get');
    if (!med) throw new Error('Medicina no encontrada');
    assertMember(med, event.identity, true);
    const next = field === 'setMedicationPhoto' ? a.s3Key : null;
    if (next !== null && !isMedPhotoKey(next, med.id)) throw new Error('Foto no válida');
    // Que el archivo exista, sea de verdad un JPEG y no pese de más (la app lo prepara así; esto cubre a quien la salte).
    if (next !== null && deps.inspectObject) {
      const info = await deps.inspectObject(next);
      if (!info) throw new Error('No se encontró la foto. Vuelva a subirla.');
      const problem = info.size > MED_PHOTO_MAX_BYTES ? 'La foto pesa más de 2 MB.' : !isJpeg(info.head) ? 'La foto no es un JPEG.' : null;
      if (problem) {
        await deps.deleteObject(next).catch((e) => console.error('media-url: no se pudo borrar la foto rechazada', e));
        throw new Error(problem);
      }
    }
    // Primero se guarda la nueva clave y después se borra el archivo anterior: si el borrado falla, la medicina ya
    // muestra la foto correcta (queda un archivo huérfano, no una foto rota).
    const res = await client.models.Medication.update({ id: med.id, photoKey: next });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    if (med.photoKey && med.photoKey !== next && isMedPhotoKey(med.photoKey)) await deps.deleteObject(med.photoKey).catch((e) => console.error('media-url: no se pudo borrar la foto anterior', e));
    return { id: med.id, photoKey: next };
  }

  if (field === 'elderPhoto') {
    const { data: elder } = must(await client.models.Elder.get({ id: a.elderId }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity);
    return elder.photoKey && isElderPhotoKey(elder.photoKey, elder.id) ? deps.signUrl(elder.photoKey) : null;
  }

  if (field === 'setElderPhoto' || field === 'removeElderPhoto') {
    const { data: elder } = must(await client.models.Elder.get({ id: a.elderId }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity, true);
    const { data: circle } = must(await client.models.CareCircle.get({ id: elder.careCircleId }), 'CareCircle.get');
    if (!circle || !isCaller(circleAdmin(circle), event.identity)) throw new Error('Solo el administrador del círculo puede cambiar la foto.');
    const next = field === 'setElderPhoto' ? a.s3Key : null;
    if (next !== null && !isElderPhotoKey(next, elder.id)) throw new Error('Foto no válida');
    if (next !== null && deps.inspectObject) {
      const info = await deps.inspectObject(next);
      if (!info) throw new Error('No se encontró la foto. Vuelva a subirla.');
      const problem = info.size > MED_PHOTO_MAX_BYTES ? 'La foto pesa más de 2 MB.' : !isJpeg(info.head) ? 'La foto no es un JPEG.' : null;
      if (problem) {
        await deps.deleteObject(next).catch((e) => console.error('media-url: no se pudo borrar la foto rechazada', e));
        throw new Error(problem);
      }
    }
    // Primero la clave nueva y después se borra el archivo anterior: si el borrado falla, queda un archivo huérfano, no una foto rota.
    const res = await client.models.Elder.update({ id: elder.id, photoKey: next });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    if (elder.photoKey && elder.photoKey !== next && isElderPhotoKey(elder.photoKey)) await deps.deleteObject(elder.photoKey).catch((e) => console.error('media-url: no se pudo borrar la foto anterior', e));
    return { id: elder.id, photoKey: next };
  }

  if (field === 'addFamilyPhoto') {
    const { data: elder } = must(await client.models.Elder.get({ id: a.elderId }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity, true);
    const bad = firstError(validatePhoto({ caption: a.caption }));
    if (bad) throw new Error(bad);
    const width = Number(a.width) || null;
    const height = Number(a.height) || null;
    if ([width, height].some((n) => n !== null && (!Number.isInteger(n) || n < 1 || n > PHOTO_LIMITS.maxSide))) throw new Error('Medidas de la foto no válidas.');
    if (!isFamilyPhotoKey(a.s3Key ?? '')) throw new Error('Foto no válida');
    const existing = [];
    let nextToken: string | null | undefined;
    do {
      const res = must(await client.models.FamilyPhoto.listFamilyPhotoByElderId({ elderId: elder.id }, { limit: 200, ...(nextToken ? { nextToken } : {}) }), 'FamilyPhoto');
      existing.push(...res.data);
      nextToken = res.nextToken;
    } while (nextToken);
    if (existing.length >= MAX_FAMILY_PHOTOS) throw new Error(PHOTOS_LIMIT_MESSAGE.es);
    if (existing.some((p) => p.s3Key === a.s3Key)) throw new Error('Esa foto ya está registrada.');
    // Que el archivo exista, sea un JPEG y no pese de más (la app lo prepara así; esto cubre a quien la salte).
    if (deps.inspectObject) {
      const info = await deps.inspectObject(a.s3Key);
      if (!info) throw new Error('No se encontró la foto. Vuelva a subirla.');
      const problem = info.size > PHOTO_LIMITS.maxBytes ? 'La foto pesa más de 4 MB.' : !isJpeg(info.head) ? 'La foto no es un JPEG.' : null;
      if (problem) {
        await deps.deleteObject(a.s3Key).catch((e) => console.error('media-url: no se pudo borrar la foto rechazada', e));
        throw new Error(problem);
      }
    }
    const sub = callerSub(event.identity);
    const username = (event.identity as { username?: string } | null)?.username ?? '';
    const res = await client.models.FamilyPhoto.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      s3Key: a.s3Key,
      caption: (a.caption ?? '').trim() || null,
      uploadedByName: (a.uploadedByName ?? '').trim().slice(0, 60) || 'Familia',
      uploaderIdentity: `${sub}::${username}`,
      width,
      height,
      familyMembers: elder.familyMembers ?? [],
      caregiverMembers: elder.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    return { id: res.data.id };
  }

  if (field === 'addFamilyVoice') {
    const { data: elder } = must(await client.models.Elder.get({ id: a.elderId }), 'Elder.get');
    if (!elder) throw new Error('Persona no encontrada');
    assertMember(elder, event.identity, true);
    const raw = (typeof a.fields === 'string' ? JSON.parse(a.fields) : a.fields) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Datos no válidos.');
    const extra = Object.keys(raw).find((k) => !['name', 'relationship', 'message', 'durationSec', 's3Key'].includes(k));
    if (extra) throw new Error(`Campo no permitido: ${extra}`);
    const bad = firstError(validateVoice(raw));
    if (bad) throw new Error(bad);
    const key = typeof raw.s3Key === 'string' ? raw.s3Key : '';
    if (!isFamilyVoiceKey(key)) throw new Error('Audio no válido');
    const existing = [];
    let nextToken: string | null | undefined;
    do {
      const res = must(await client.models.FamilyVoice.listFamilyVoiceByElderId({ elderId: elder.id }, { limit: 200, ...(nextToken ? { nextToken } : {}) }), 'FamilyVoice');
      existing.push(...res.data);
      nextToken = res.nextToken;
    } while (nextToken);
    if (existing.length >= MAX_FAMILY_VOICES) throw new Error(VOICES_LIMIT_MESSAGE.es);
    if (existing.some((v) => v.s3Key === key)) throw new Error('Ese audio ya está registrado.');
    if (deps.inspectObject) {
      const info = await deps.inspectObject(key);
      if (!info) throw new Error('No se encontró el audio. Vuelva a subirlo.');
      const problem = info.size > VOICE_LIMITS.maxBytes ? 'El audio pesa más de 3 MB.' : !isMp3(info.head) ? 'El audio no es un MP3.' : null;
      if (problem) {
        await deps.deleteObject(key).catch((e) => console.error('media-url: no se pudo borrar el audio rechazado', e));
        throw new Error(problem);
      }
    }
    const name = String(raw.name).trim();
    const sub = callerSub(event.identity);
    const username = (event.identity as { username?: string } | null)?.username ?? '';
    const res = await client.models.FamilyVoice.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      title: `Mensaje de ${name}`, // se guarda en español: es dato de la casa (lo oye ella), no texto de pantalla
      recordedByName: name,
      relationship: String(raw.relationship ?? '').trim() || null,
      durationSec: typeof raw.durationSec === 'number' ? Math.round(raw.durationSec) : null,
      s3Key: key,
      message: String(raw.message ?? '').trim() || null,
      uploaderIdentity: `${sub}::${username}`,
      playCount: 0,
      familyMembers: elder.familyMembers ?? [],
      caregiverMembers: elder.caregiverMembers ?? [],
    });
    if (res.errors?.length || !res.data) throw new Error(res.errors?.[0]?.message ?? 'No se pudo guardar.');
    return { id: res.data.id };
  }

  if (field === 'removeFamilyVoice') {
    const { data: voice } = must(await client.models.FamilyVoice.get({ id: a.voiceId }), 'FamilyVoice.get');
    if (!voice) throw new Error('Mensaje no encontrado');
    assertMember(voice, event.identity, true);
    const { data: circle } = must(await client.models.CareCircle.get({ id: voice.careCircleId }), 'CareCircle.get');
    if (!isCaller(voice.uploaderIdentity, event.identity) && (!circle || !isCaller(circleAdmin(circle), event.identity))) throw new Error('Solo quien grabó el mensaje o el administrador pueden borrarlo.');
    // Solo se borra un archivo de la carpeta de voces (nunca otra clave del bucket). Los de ejemplo del demo no viven ahí.
    if (isVoiceKey(voice.s3Key)) await deps.deleteObject(voice.s3Key);
    const res = await client.models.FamilyVoice.delete({ id: voice.id });
    if (res.errors?.length) throw new Error(res.errors[0].message);
    return { id: voice.id, deleted: true };
  }

  throw new Error(`Operación no soportada: ${field}`);
}
