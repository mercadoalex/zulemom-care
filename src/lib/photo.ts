/**
 * Prepara una foto antes de subirla: la endereza (orientación del celular), la reduce a 1600 px por el lado largo y la
 * vuelve a guardar como JPEG. Así pesa unos 200-400 KB en lugar de 3-8 MB (carga rápida en la tableta y menos S3), y
 * de paso se quitan los metadatos EXIF, incluida la ubicación GPS de donde se tomó.
 *
 * Se decodifica con <img> (no con createImageBitmap): funciona en todos los navegadores, aplica la orientación EXIF por
 * defecto y, en Safari, también lee las fotos HEIC del iPhone. Chrome y Firefox no leen HEIC: entonces se avisa.
 */
export const MAX_SIDE = 1600;

/** Errores con un código para que la interfaz muestre un mensaje claro. */
export type PhotoErrorCode = 'not-an-image' | 'unsupported-format' | 'too-big' | 'no-canvas';
export class PhotoError extends Error {
  readonly code: PhotoErrorCode;
  constructor(code: PhotoErrorCode) {
    super(code);
    this.code = code;
  }
}

const MAX_BYTES = 40 * 1024 * 1024;
const isHeic = (f: File) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);

function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img
    .decode()
    .then(() => img)
    .catch(() => {
      throw new PhotoError('unsupported-format');
    })
    .finally(() => URL.revokeObjectURL(url));
}

export async function preparePhoto(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  // Algunos navegadores dejan vacío el tipo de las HEIC: se acepta por la extensión.
  if (!file.type.startsWith('image/') && !isHeic(file)) throw new PhotoError('not-an-image');
  if (file.size > MAX_BYTES) throw new PhotoError('too-big');
  const img = await loadImage(file);
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  if (!w0 || !h0) throw new PhotoError('unsupported-format');
  const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
  const width = Math.round(w0 * scale);
  const height = Math.round(h0 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('no-canvas');
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new PhotoError('no-canvas');
  return { blob, width, height };
}
