/**
 * Convierte un error del servidor en un mensaje que se entienda. Los permisos se explican: "No puede hacer esto porque no
 * tiene permisos de administrador" en vez del texto técnico. Lo desconocido se muestra tal cual.
 */
export function friendlyError(message: string | undefined, t: (es: string, en: string) => string): string {
  const m = message ?? '';
  if (/solo el administrador|administrador del c[ií]rculo|not authorized|unauthorized/i.test(m)) {
    return t('No puede hacer esto porque no tiene permisos de administrador del círculo.', 'You cannot do this because you do not have circle admin permissions.');
  }
  if (/Network|Failed to fetch|timeout/i.test(m)) return t('No hay conexión con el servidor. Revise su internet e inténtelo de nuevo.', 'Cannot reach the server. Check your connection and try again.');
  return m || t('Error desconocido.', 'Unknown error.');
}
