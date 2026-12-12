import type { AppSyncIdentityCognito } from 'aws-lambda';

type WithMembers = { familyMembers?: (string | null)[] | null; caregiverMembers?: (string | null)[] | null };

/** El sub de Cognito de quien llama (sale del token ya verificado por AppSync), o null. */
export function callerSub(identity: unknown): string | null {
  const sub = (identity as AppSyncIdentityCognito | null)?.sub;
  return typeof sub === 'string' && sub ? sub : null;
}

/**
 * ¿La entrada de una lista de miembros ("sub::username", o solo "sub") es de quien llama?
 * Se compara por sub, como lo hacen las reglas ownersDefinedIn de AppSync, que aceptan "sub::username", "sub" o
 * "username". El sub es único e inmutable; el username que llega en `identity` puede venir distinto del guardado.
 */
export function isCaller(entry: string | null | undefined, identity: unknown): boolean {
  const sub = callerSub(identity);
  return !!sub && !!entry && (entry === sub || entry.startsWith(`${sub}::`));
}

/** ¿Quien llama está en alguna de estas listas? */
export function isListed(lists: ((string | null)[] | null | undefined)[], identity: unknown): boolean {
  return lists.some((l) => (l ?? []).some((e) => isCaller(e, identity)));
}

/** Registro mínimo cuando se niega el acceso, sin datos personales: solo qué forma tenía la identidad. */
export function logDenied(where: string, identity: unknown, listSizes: number[]) {
  const i = identity as AppSyncIdentityCognito | null;
  console.warn(JSON.stringify({ msg: 'acceso negado', where, hasSub: !!i?.sub, hasUsername: !!i?.username, usernameIsSub: !!i?.sub && i?.username === i?.sub, listSizes }));
}

/**
 * Las Lambdas acceden a Data por IAM (se saltan las reglas por registro), así que hay que
 * comprobar a mano que quien llama (Cognito) sea miembro del círculo del registro.
 * `familyOnly` exige ser de la familia (no solo cuidador).
 */
export function assertMember(record: WithMembers, identity: unknown, familyOnly = false) {
  const lists = familyOnly ? [record.familyMembers] : [record.familyMembers, record.caregiverMembers];
  if (!isListed(lists, identity)) {
    logDenied('assertMember', identity, lists.map((l) => l?.length ?? 0));
    throw new Error('No autorizado');
  }
}
