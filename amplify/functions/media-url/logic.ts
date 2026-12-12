import type { AppSyncResolverEvent } from 'aws-lambda';
import type { DataClient } from '../shared/notify-log';
import { must } from '../shared/data';
import { assertMember, isCaller, isListed } from '../shared/auth';
import { circleAdmin } from '../shared/membership';
import { fieldNameOf } from '../shared/appsync';

export type MediaDeps = {
  /** URL para ver o escuchar una clave de S3 (en la Lambda, prefirmada por 1 h). */
  signUrl: (key: string) => Promise<string>;
  /** Borra el archivo de S3. */
  deleteObject: (key: string) => Promise<void>;
};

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
 * Operaciones de media-url. La Lambda entra a Data y a S3 por IAM, así que aquí se comprueba quién llama.
 *  - voiceUrl(voiceId):          URL de una voz de la familia. Miembros del círculo.
 *  - familyPhotos(elderId):      fotos de la persona con su URL, de la más nueva a la más vieja. Miembros del círculo.
 *  - removeFamilyPhoto(photoId): borra el registro y el archivo. Quien la subió o el administrador del círculo.
 *  - removeFamilyVoice(voiceId): igual, para un mensaje de voz.
 */
export async function mediaUrl(client: DataClient, deps: MediaDeps, event: AppSyncResolverEvent<Record<string, string>>): Promise<unknown> {
  const field = fieldNameOf(event);
  const a = event.arguments;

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
