import type { AppSyncIdentityCognito } from 'aws-lambda';

type WithMembers = { familyMembers?: (string | null)[] | null; caregiverMembers?: (string | null)[] | null };

/**
 * Las Lambdas acceden a Data por IAM (se saltan las reglas por registro), así que hay que
 * comprobar a mano que quien llama (Cognito) sea miembro del círculo del registro.
 * `familyOnly` exige ser de la familia (no solo cuidador).
 */
export function assertMember(record: WithMembers, identity: unknown, familyOnly = false) {
  const i = identity as AppSyncIdentityCognito | null;
  const id = i?.sub ? `${i.sub}::${i.username}` : '';
  const allowed = familyOnly
    ? (record.familyMembers ?? [])
    : [...(record.familyMembers ?? []), ...(record.caregiverMembers ?? [])];
  if (!id || !allowed.includes(id)) throw new Error('No autorizado');
}
