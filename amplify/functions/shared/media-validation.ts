/**
 * Validación de las fotos y los mensajes de voz de la familia. Una sola fuente: la pantalla la usa antes de enviar y
 * media-url (addFamilyPhoto, addFamilyVoice) la repite al guardar, junto con la revisión del archivo ya subido a S3.
 */
import type { Bilingual } from './member-validation';

export const PHOTO_LIMITS = { caption: 80, maxBytes: 4 * 1024 * 1024, maxSide: 10000 } as const;
/** Fotos y mensajes de voz por persona. */
export const MAX_FAMILY_PHOTOS = 200;
export const MAX_FAMILY_VOICES = 100;
export const PHOTOS_LIMIT_MESSAGE: Bilingual = { es: `Ya hay ${MAX_FAMILY_PHOTOS} fotos. Quite alguna para subir otra.`, en: `There are already ${MAX_FAMILY_PHOTOS} photos. Remove one to upload another.` };
export const VOICES_LIMIT_MESSAGE: Bilingual = { es: `Ya hay ${MAX_FAMILY_VOICES} mensajes. Borre alguno para grabar otro.`, en: `There are already ${MAX_FAMILY_VOICES} messages. Delete one to record another.` };

/** Mensaje de voz: hasta 120 s (src/lib/audio.ts), MP3 mono 64 kbps ≈ 1 MB; 3 MB deja margen. */
export const VOICE_LIMITS = { name: 60, nameMin: 2, relationship: 40, message: 200, maxSeconds: 120, maxBytes: 3 * 1024 * 1024 } as const;

export type MediaErrors<K extends string> = Partial<Record<K, Bilingual>>;
export type PhotoField = 'caption';
export type VoiceField = 'name' | 'relationship' | 'message' | 'durationSec';

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const FREE_RE = /^[^<>{}]*$/;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Claves de S3: la app escribe `<carpeta>/<identityId>/<uuid>.<ext>`. */
export const isFamilyPhotoKey = (key: string) => /^family-photos\/[^/]+\/[^/]+\.jpg$/.test(key) && !key.includes('..');
export const isFamilyVoiceKey = (key: string) => /^family-voices\/[^/]+\/[^/]+\.mp3$/.test(key) && !key.includes('..');
/** Un MP3 empieza con una etiqueta ID3 o con una cabecera de cuadro (FF Ex / FF Fx). */
export const isMp3 = (head: Uint8Array) =>
  head.length >= 3 && ((head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0));

export function validatePhoto(input: { caption?: unknown; width?: unknown; height?: unknown }): MediaErrors<PhotoField> {
  const e: MediaErrors<PhotoField> = {};
  const v = text(input.caption);
  if (v.length > PHOTO_LIMITS.caption) e.caption = { es: `Máximo ${PHOTO_LIMITS.caption} caracteres.`, en: `At most ${PHOTO_LIMITS.caption} characters.` };
  else if (!FREE_RE.test(v)) e.caption = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  return e;
}

export function validateVoice(input: { name?: unknown; relationship?: unknown; message?: unknown; durationSec?: unknown }): MediaErrors<VoiceField> {
  const e: MediaErrors<VoiceField> = {};
  const n = text(input.name);
  if (!n) e.name = { es: 'Escriba su nombre.', en: 'Enter your name.' };
  else if (n.length < VOICE_LIMITS.nameMin) e.name = { es: 'El nombre es muy corto (mínimo 2 letras).', en: 'The name is too short (at least 2 letters).' };
  else if (n.length > VOICE_LIMITS.name) e.name = { es: `El nombre es muy largo (máximo ${VOICE_LIMITS.name} caracteres).`, en: `The name is too long (at most ${VOICE_LIMITS.name} characters).` };
  else if (!NAME_RE.test(n)) e.name = { es: 'Solo letras, espacios, punto, apóstrofo y guion. Sin números ni símbolos.', en: 'Letters, spaces, period, apostrophe and hyphen only. No numbers or symbols.' };
  const r = text(input.relationship);
  if (r.length > VOICE_LIMITS.relationship) e.relationship = { es: `Máximo ${VOICE_LIMITS.relationship} caracteres.`, en: `At most ${VOICE_LIMITS.relationship} characters.` };
  else if (r && !NAME_RE.test(r)) e.relationship = { es: 'Solo letras y espacios, por ejemplo "nieta" o "hijo".', en: 'Letters and spaces only, for example "granddaughter" or "son".' };
  const m = text(input.message);
  if (m.length > VOICE_LIMITS.message) e.message = { es: `Máximo ${VOICE_LIMITS.message} caracteres.`, en: `At most ${VOICE_LIMITS.message} characters.` };
  else if (!FREE_RE.test(m)) e.message = { es: 'No use los símbolos < > { }.', en: 'Do not use the symbols < > { }.' };
  const d = input.durationSec;
  if (d !== undefined && d !== null && (typeof d !== 'number' || !Number.isFinite(d) || d < 1 || d > VOICE_LIMITS.maxSeconds + 5)) e.durationSec = { es: `El mensaje debe durar entre 1 y ${VOICE_LIMITS.maxSeconds} segundos.`, en: `The message must last between 1 and ${VOICE_LIMITS.maxSeconds} seconds.` };
  return e;
}

export function firstError<K extends string>(e: MediaErrors<K>): string | null {
  const first = Object.values(e)[0] as Bilingual | undefined;
  return first ? first.es : null;
}
