/** Campos del Elder que identifican cómo dirigirse a ella. */
export type ElderNameLike = { displayName?: string | null; name?: string | null };

/**
 * Nombre con el que la app se dirige a la persona mayor: displayName (configurado en /familia) o,
 * si no se configuró, el campo `name`. Usarlo en TODOS los textos de UI, respuestas de voz,
 * avisos, alertas y plantillas de correo/SMS: nunca escribir "Zulemom" a mano (es solo el nombre
 * del producto y de la ruta /zulemom).
 */
export const elderDisplayName = (e?: ElderNameLike | null): string =>
  ((e && (e.displayName ?? e.name)) ?? 'la persona').toString().trim() || 'la persona';
