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
