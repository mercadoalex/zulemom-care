/**
 * Insignias de la tableta ("1" en un círculo rojo): cuántas fotos y mensajes de voz son nuevos para ella.
 * Lógica pura, para probarla sin pantalla. La tableta guarda en su navegador cuándo vio las fotos por última vez.
 */

/** Fotos subidas después de la última vez que se mostraron. Sin marca previa no hay nada nuevo (no se avisa de todo el archivo). */
export function newPhotoCount(photos: { createdAt: string }[], seenAt: string | null): number {
  if (!seenAt) return 0;
  return photos.filter((p) => p.createdAt > seenAt).length;
}

/** Mensajes de voz que todavía no se han reproducido ni una vez. */
export function unheardVoiceCount(voices: { playCount?: number | null }[]): number {
  return voices.filter((v) => !v.playCount).length;
}

/** Lo que dice la insignia: de 1 a 9 el número; de 10 en adelante "9+"; con 0 no se muestra. */
export function badgeText(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  return n > 9 ? '9+' : String(Math.floor(n));
}
