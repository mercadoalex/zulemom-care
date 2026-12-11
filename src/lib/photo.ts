/**
 * Prepara una foto antes de subirla: la endereza (orientación del celular), la reduce a 1600 px por el lado largo y la
 * vuelve a guardar como JPEG. Así pesa unos 200-400 KB en lugar de 3-8 MB (carga rápida en la tableta y menos S3), y
 * de paso se quitan los metadatos EXIF, incluida la ubicación GPS de donde se tomó.
 */
export const MAX_SIDE = 1600;

export async function preparePhoto(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  if (!file.type.startsWith('image/')) throw new Error('not-an-image');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-canvas');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('no-blob');
  return { blob, width, height };
}
