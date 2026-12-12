import { fetchAuthSession } from 'aws-amplify/auth';
import type { Session } from './session';

/**
 * La identidad que comparan las reglas `ownersDefinedIn` de Data: "sub::username" (ver docs/ARCHITECTURE.md).
 * En la app real sale del ID token de Cognito; en el modo demo viene en la sesión.
 */
export async function myIdentity(session: Session): Promise<string | undefined> {
  if (session.identity) return session.identity;
  const p = (await fetchAuthSession()).tokens?.idToken?.payload;
  return p?.sub ? `${p.sub}::${p['cognito:username']}` : undefined;
}

/**
 * ¿Dos identidades ("sub::username" o solo "sub") son la misma persona? Se compara por sub, igual que las Lambdas
 * (amplify/functions/shared/auth.ts): el username de la sesión puede no coincidir con el guardado.
 */
export const sameUser = (a?: string | null, b?: string | null) => !!a && !!b && a.split('::')[0] === b.split('::')[0];
