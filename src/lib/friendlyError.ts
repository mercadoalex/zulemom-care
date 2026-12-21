type T = (es: string, en: string) => string;

/** ¿El mensaje es un rechazo de permisos (del servidor o de AppSync)? */
export const isPermissionError = (message: string | undefined) =>
  /solo (el administrador|quien)|administrador del c[ií]rculo|no autorizado|not authorized|unauthorized|forbidden|access denied/i.test(message ?? '');

/**
 * Convierte un error del servidor en un mensaje que se entienda, sin texto técnico. Los rechazos de permisos dicen
 * qué pasó y qué hacer ("pídaselo a quien administra el círculo"). Lo desconocido se muestra tal cual.
 */
export function friendlyError(message: string | undefined, t: T): string {
  const m = message ?? '';
  // "Solo quien subió la foto o el administrador pueden borrarla."
  if (/solo quien .* o el administrador/i.test(m)) {
    return t('Solo quien lo subió o quien administra el círculo puede quitarlo.', 'Only whoever added it, or whoever manages the circle, can remove it.');
  }
  // "Solo el administrador del círculo puede …", o cualquier rechazo del servidor que nombre al administrador.
  if (/solo el administrador|administrador del c[ií]rculo/i.test(m)) {
    return t('Solo quien administra el círculo puede hacer esto. Pídaselo a esa persona.', 'Only whoever manages the circle can do this. Ask that person.');
  }
  // "No autorizado" (nuestras Lambdas) o "Not Authorized to access … on type Mutation" (AppSync).
  if (isPermissionError(m)) {
    return t('Esta cuenta no tiene permiso para hacer esto. Si cree que debería poder, pídaselo a quien administra el círculo.', 'This account does not have permission to do this. If you think it should, ask whoever manages the circle.');
  }
  if (/Network|Failed to fetch|timeout/i.test(m)) return t('No hay conexión con el servidor. Revise su internet e inténtelo de nuevo.', 'Cannot reach the server. Check your connection and try again.');
  return m || t('Error desconocido.', 'Unknown error.');
}

/** Nombre de quien administra el círculo, buscándolo en el equipo por su `sub` de Cognito. null si no se encuentra. */
export function adminNameOf(members: readonly { displayName: string; cognitoSub?: string | null }[], adminIdentity: string | null): string | null {
  const sub = adminIdentity?.split('::')[0];
  if (!sub) return null;
  return members.find((m) => m.cognitoSub === sub)?.displayName ?? null;
}
